<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: \App\Repository\IssueRepository::class)]
#[ORM\Table(name: 'issue')]
#[ORM\UniqueConstraint(name: 'uniq_issue_project_number', columns: ['project_id', 'number'])]
class Issue
{
    /** In code points, as PostgreSQL counts the characters of the column. */
    private const MAX_TITLE_LENGTH = 255;

    /** In code points, after line endings are unified. */
    private const MAX_DESCRIPTION_LENGTH = 10000;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Project::class)]
    #[ORM\JoinColumn(nullable: false)]
    private Project $project;

    /** Given when the issue is stored, and permanent. */
    #[ORM\Column(updatable: false)]
    private ?int $number = null;

    #[ORM\Column(length: self::MAX_TITLE_LENGTH)]
    private string $title;

    #[ORM\Column(length: 16, enumType: IssueType::class)]
    private IssueType $type;

    #[ORM\Column(type: 'text', nullable: true)]
    private ?string $description;

    /**
     * The values as entered; {@see self::values()} has the rules.
     *
     * @throws BlankIssueTitle|TooLongIssueTitle|UnknownIssueType|TooLongIssueDescription
     */
    public function __construct(Project $project, string $title, string $type = IssueType::Task->value, ?string $description = null)
    {
        $values = self::values($title, $type, $description);

        $this->project = $project;
        $this->title = $values['title'];
        $this->type = $values['type'];
        $this->description = $values['description'] ?? null;
    }

    /**
     * The rules for the three values. Checks the ones given, in the order title,
     * type, description, and returns them as they are stored. The title is
     * trimmed like a project name. A description is never trimmed: its line
     * endings become "\n", and a blank one is none (null).
     *
     * @return array{title?: string, type?: IssueType, description?: ?string} a value not given has no entry
     *
     * @throws BlankIssueTitle         when nothing is left of the title after trimming
     * @throws TooLongIssueTitle       when more than 255 characters are left
     * @throws UnknownIssueType        when the type is not one of {@see IssueType}
     * @throws TooLongIssueDescription when the description has more than 10,000 characters
     */
    public static function values(?string $title = null, ?string $type = null, ?string $description = null): array
    {
        $values = [];

        if (null !== $title) {
            $title = SurroundingWhitespace::trim($title);
            if (null === $title) {
                throw new \InvalidArgumentException('The issue title is not valid UTF-8.');
            }
            if ('' === $title) {
                throw new BlankIssueTitle();
            }
            if (mb_strlen($title, 'UTF-8') > self::MAX_TITLE_LENGTH) {
                throw new TooLongIssueTitle();
            }
            $values['title'] = $title;
        }

        if (null !== $type) {
            $values['type'] = IssueType::tryFrom($type) ?? throw new UnknownIssueType();
        }

        if (null !== $description) {
            if (!mb_check_encoding($description, 'UTF-8')) {
                throw new \InvalidArgumentException('The issue description is not valid UTF-8.');
            }
            $description = str_replace(["\r\n", "\r"], "\n", $description);
            if (SurroundingWhitespace::isBlank($description)) {
                $description = null;
            } elseif (mb_strlen($description, 'UTF-8') > self::MAX_DESCRIPTION_LENGTH) {
                throw new TooLongIssueDescription();
            }
            $values['description'] = $description;
        }

        return $values;
    }

    /**
     * Changes the values given and keeps the others. All are checked first, so
     * a refused edit changes nothing.
     *
     * @throws BlankIssueTitle|TooLongIssueTitle|UnknownIssueType|TooLongIssueDescription
     */
    public function edit(?string $title = null, ?string $type = null, ?string $description = null): void
    {
        $values = self::values($title, $type, $description);

        $this->title = $values['title'] ?? $this->title;
        $this->type = $values['type'] ?? $this->type;
        if (\array_key_exists('description', $values)) {
            $this->description = $values['description'];
        }
    }

    /** For the repository that stores the issue. */
    public function assignNumber(int $number): void
    {
        $this->number = $number;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getProject(): Project
    {
        return $this->project;
    }

    /** Prefix, hyphen and number, such as FR-42; of a stored issue. */
    public function getIdentifier(): string
    {
        return $this->project->getPrefix().'-'.$this->number;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getType(): IssueType
    {
        return $this->type;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }
}
