<?php

namespace App\Controller;

use App\Entity\BlankIssueTitle;
use App\Entity\BlankProjectName;
use App\Entity\Issue;
use App\Entity\Project;
use App\Entity\TooLongIssueDescription;
use App\Entity\TooLongIssueTitle;
use App\Entity\UnknownIssueType;
use App\Repository\IssueRepository;
use App\Repository\ProjectRepository;
use Doctrine\DBAL\Exception as DbalException;
use Doctrine\DBAL\Exception\ForeignKeyConstraintViolationException;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class ProjectController
{
    /** The id column is a PostgreSQL integer. */
    private const MAX_ID = 2147483647;

    private const INVALID_ISSUE = 'The request body must be a JSON object; "title", "type" and "description" must be text, and an edit needs at least one of them.';

    public function __construct(
        private readonly ProjectRepository $projects,
        private readonly IssueRepository $issues,
    ) {
    }

    #[Route('/api/projects', name: 'projects_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        try {
            $rows = $this->projects->findAllNewestFirstWithIssueCount();
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not load the projects. Try again.');
        }

        return new JsonResponse([
            'projects' => array_map(
                static fn (array $row): array => self::view($row['project']) + ['issueCount' => $row['issueCount']],
                $rows,
            ),
        ]);
    }

    #[Route('/api/projects', name: 'projects_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        if ('application/json' !== self::mediaType($request)) {
            return self::error(415, 'unsupported_media_type', 'Send the request as application/json.');
        }

        $name = self::textFrom($request->getContent(), 'name');
        if (null === $name) {
            return self::error(400, 'invalid_request', 'The request body must be a JSON object with a text "name".');
        }

        try {
            $project = new Project($name);
            $this->projects->add($project);
        } catch (BlankProjectName) {
            return self::error(422, 'name_required', 'Enter a project name.');
        } catch (UniqueConstraintViolationException) {
            return self::error(409, 'name_taken', 'A project with this name already exists.');
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not save the project. Try again.');
        }

        return new JsonResponse(['project' => self::view($project)], 201);
    }

    // No requirement on {id}: a bad identifier must reach the controller and
    // get the same not_found answer as a missing one.
    #[Route('/api/projects/{id}', name: 'projects_rename', methods: ['PATCH'])]
    public function rename(string $id, Request $request): JsonResponse
    {
        if ('application/json' !== self::mediaType($request)) {
            return self::error(415, 'unsupported_media_type', 'Send the request as application/json.');
        }

        $name = self::textFrom($request->getContent(), 'name');
        if (null === $name) {
            return self::error(400, 'invalid_request', 'The request body must be a JSON object with a text "name".');
        }

        // A failed flush closes the entity manager and leaves the rejected name
        // on the object: every catch answers at once and touches neither.
        try {
            $project = $this->find($id);
            if (null === $project) {
                return self::notFound();
            }
            $project->rename($name);
            $this->projects->saveChanges();
        } catch (BlankProjectName) {
            return self::error(422, 'name_required', 'Enter a project name.');
        } catch (UniqueConstraintViolationException) {
            return self::error(409, 'name_taken', 'A project with this name already exists.');
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not rename the project. Try again.');
        }

        return new JsonResponse(['project' => self::view($project)]);
    }

    #[Route('/api/projects/{id}', name: 'projects_delete', methods: ['DELETE'])]
    public function delete(string $id): Response
    {
        try {
            $project = $this->find($id);
            if (null === $project) {
                return self::notFound();
            }
            $this->projects->remove($project);
        } catch (ForeignKeyConstraintViolationException) {
            // The database decides, so an issue created meanwhile counts too.
            return self::error(409, 'project_not_empty', 'The project has issues and cannot be deleted.');
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not delete the project. Try again.');
        }

        return new Response(status: 204);
    }

    #[Route('/api/projects/{id}/issues', name: 'issues_list', methods: ['GET'])]
    public function listIssues(string $id): JsonResponse
    {
        try {
            $project = $this->find($id);
            if (null === $project) {
                return self::notFound();
            }
            $issues = $this->issues->findNewestFirst($project);
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not load the issues. Try again.');
        }

        return new JsonResponse(['project' => self::view($project), 'issues' => array_map(self::issueView(...), $issues)]);
    }

    #[Route('/api/projects/{id}/issues', name: 'issues_create', methods: ['POST'])]
    public function createIssue(string $id, Request $request): JsonResponse
    {
        if ('application/json' !== self::mediaType($request)) {
            return self::error(415, 'unsupported_media_type', 'Send the request as application/json.');
        }

        $body = self::objectFrom($request->getContent());
        if (!self::isText($body['title'] ?? null)) {
            return self::error(400, 'invalid_request', 'The request body must be a JSON object with a text "title".');
        }
        $values = self::issueValuesIn($body);
        if (null === $values) {
            return self::error(400, 'invalid_request', self::INVALID_ISSUE);
        }

        $projectId = self::identifier($id);
        if (null === $projectId) {
            return self::notFound();
        }

        // The values are checked here, before any database work.
        try {
            $issue = new Issue($this->projects->reference($projectId), ...$values);
            if (!$this->issues->add($issue)) {
                return self::notFound();
            }
        } catch (BlankIssueTitle|TooLongIssueTitle|UnknownIssueType|TooLongIssueDescription $refused) {
            return self::refusedIssueValue($refused);
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not save the issue. Try again.');
        }

        return new JsonResponse(['issue' => self::issueView($issue)], 201);
    }

    // No requirements on the ids, as for a project.
    #[Route('/api/projects/{id}/issues/{issueId}', name: 'issues_edit', methods: ['PATCH'])]
    public function editIssue(string $id, string $issueId, Request $request): JsonResponse
    {
        if ('application/json' !== self::mediaType($request)) {
            return self::error(415, 'unsupported_media_type', 'Send the request as application/json.');
        }

        $values = self::issueValuesIn(self::objectFrom($request->getContent()));
        if (null === $values || [] === $values) {
            return self::error(400, 'invalid_request', self::INVALID_ISSUE);
        }

        $projectNumber = self::identifier($id);
        $issueNumber = self::identifier($issueId);
        if (null === $projectNumber || null === $issueNumber) {
            return self::issueNotFound();
        }

        try {
            // Checked before the issue is looked up; edit() applies the rules again.
            Issue::values(...$values);

            $issue = $this->issues->findInProject($issueNumber, $projectNumber);
            if (null === $issue) {
                return self::issueNotFound();
            }
            $issue->edit(...$values);
            $this->issues->saveChanges();
        } catch (BlankIssueTitle|TooLongIssueTitle|UnknownIssueType|TooLongIssueDescription $refused) {
            return self::refusedIssueValue($refused);
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not save the issue. Try again.');
        }

        return new JsonResponse(['issue' => self::issueView($issue)]);
    }

    /** Anything but the id of a stored project gives null. */
    private function find(string $id): ?Project
    {
        $projectId = self::identifier($id);

        return null === $projectId ? null : $this->projects->find($projectId);
    }

    /** The id in the address, or null when no stored row can have it. */
    private static function identifier(string $id): ?int
    {
        if (1 !== preg_match('/^[1-9][0-9]*\z/', $id) || (int) $id > self::MAX_ID) {
            return null;
        }

        return (int) $id;
    }

    private static function mediaType(Request $request): string
    {
        $header = (string) $request->headers->get('Content-Type');

        return strtolower(trim(explode(';', $header, 2)[0]));
    }

    /** The text field of a JSON object body, or null when the body is not acceptable. */
    private static function textFrom(string $body, string $field): ?string
    {
        $value = self::objectFrom($body)[$field] ?? null;

        return self::isText($value) ? $value : null;
    }

    /** @return array<mixed> the decoded JSON object; empty when the body is none */
    private static function objectFrom(string $body): array
    {
        try {
            $data = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return [];
        }

        return \is_array($data) ? $data : [];
    }

    /** @phpstan-assert-if-true string $value */
    private static function isText(mixed $value): bool
    {
        // PostgreSQL text cannot store U+0000.
        return \is_string($value) && !str_contains($value, "\0");
    }

    /**
     * The values of an issue that the body holds; other fields are ignored.
     *
     * @param array<mixed> $body
     *
     * @return array{title?: string, type?: string, description?: string}|null null when one of them is not text, also when it is null
     */
    private static function issueValuesIn(array $body): ?array
    {
        $values = [];
        foreach (['title', 'type', 'description'] as $field) {
            if (!\array_key_exists($field, $body)) {
                continue;
            }
            if (!self::isText($body[$field])) {
                return null;
            }
            $values[$field] = $body[$field];
        }

        return $values;
    }

    /** @return array{id: int|null, name: string} */
    private static function view(Project $project): array
    {
        return ['id' => $project->getId(), 'name' => $project->getName()];
    }

    /** @return array{id: int|null, title: string, identifier: string, type: string, description: string|null} */
    private static function issueView(Issue $issue): array
    {
        return [
            'id' => $issue->getId(),
            'title' => $issue->getTitle(),
            'identifier' => $issue->getIdentifier(),
            'type' => $issue->getType()->value,
            'description' => $issue->getDescription(),
        ];
    }

    private static function notFound(): JsonResponse
    {
        return self::error(404, 'not_found', 'The project does not exist.');
    }

    private static function issueNotFound(): JsonResponse
    {
        return self::error(404, 'not_found', 'The issue does not exist.');
    }

    private static function refusedIssueValue(BlankIssueTitle|TooLongIssueTitle|UnknownIssueType|TooLongIssueDescription $refused): JsonResponse
    {
        [$code, $message] = match ($refused::class) {
            BlankIssueTitle::class => ['title_required', 'Enter an issue title.'],
            TooLongIssueTitle::class => ['title_too_long', 'Use at most 255 characters for the issue title.'],
            UnknownIssueType::class => ['type_unknown', 'Choose the type epic, story, task or bug.'],
            TooLongIssueDescription::class => ['description_too_long', 'Use at most 10,000 characters for the description.'],
        };

        return self::error(422, $code, $message);
    }

    private static function error(int $status, string $code, string $message): JsonResponse
    {
        return new JsonResponse(['error' => ['code' => $code, 'message' => $message]], $status);
    }
}
