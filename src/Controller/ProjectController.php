<?php

namespace App\Controller;

use App\Entity\BlankProjectName;
use App\Entity\Project;
use App\Repository\ProjectRepository;
use Doctrine\DBAL\Exception as DbalException;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class ProjectController
{
    /** The id column is a PostgreSQL integer. */
    private const MAX_ID = 2147483647;

    public function __construct(private readonly ProjectRepository $projects)
    {
    }

    #[Route('/api/projects', name: 'projects_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        try {
            $projects = $this->projects->findAllNewestFirst();
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not load the projects. Try again.');
        }

        return new JsonResponse(['projects' => array_map(self::view(...), $projects)]);
    }

    #[Route('/api/projects', name: 'projects_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        if ('application/json' !== self::mediaType($request)) {
            return self::error(415, 'unsupported_media_type', 'Send the request as application/json.');
        }

        $name = self::nameFrom($request->getContent());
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

        $name = self::nameFrom($request->getContent());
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
        } catch (DbalException) {
            return self::error(503, 'unavailable', 'Could not delete the project. Try again.');
        }

        return new Response(status: 204);
    }

    /** Anything but the id of a stored project gives null. */
    private function find(string $id): ?Project
    {
        if (1 !== preg_match('/^[1-9][0-9]*\z/', $id) || (int) $id > self::MAX_ID) {
            return null;
        }

        return $this->projects->find((int) $id);
    }

    private static function mediaType(Request $request): string
    {
        $header = (string) $request->headers->get('Content-Type');

        return strtolower(trim(explode(';', $header, 2)[0]));
    }

    /** The name from a JSON object body, or null when the body is not acceptable. */
    private static function nameFrom(string $body): ?string
    {
        try {
            $data = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }

        // PostgreSQL text cannot store U+0000.
        if (!\is_array($data) || !isset($data['name']) || !\is_string($data['name']) || str_contains($data['name'], "\0")) {
            return null;
        }

        return $data['name'];
    }

    /** @return array{id: int|null, name: string} */
    private static function view(Project $project): array
    {
        return ['id' => $project->getId(), 'name' => $project->getName()];
    }

    private static function notFound(): JsonResponse
    {
        return self::error(404, 'not_found', 'The project does not exist.');
    }

    private static function error(int $status, string $code, string $message): JsonResponse
    {
        return new JsonResponse(['error' => ['code' => $code, 'message' => $message]], $status);
    }
}
