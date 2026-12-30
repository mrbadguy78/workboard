<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: \App\Repository\IssueRepository::class)]
#[ORM\Table(name: 'issue')]
class Issue
{
    /** In code points, as PostgreSQL counts the characters of the column. */
    private const MAX_TITLE_LENGTH = 255;

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Project::class)]
    #[ORM\JoinColumn(nullable: false)]
    private Project $project;

    #[ORM\Column(length: self::MAX_TITLE_LENGTH)]
    private string $title;

    /**
     * @param string $rawTitle the title as entered, trimmed like a project name
     *
     * @throws BlankIssueTitle   when nothing is left after trimming
     * @throws TooLongIssueTitle when more than 255 characters are left
     */
    public function __construct(Project $project, string $rawTitle)
    {
        $title = SurroundingWhitespace::trim($rawTitle);
        if (null === $title) {
            throw new \InvalidArgumentException('The issue title is not valid UTF-8.');
        }
        if ('' === $title) {
            throw new BlankIssueTitle();
        }
        if (mb_strlen($title, 'UTF-8') > self::MAX_TITLE_LENGTH) {
            throw new TooLongIssueTitle();
        }

        $this->project = $project;
        $this->title = $title;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getTitle(): string
    {
        return $this->title;
    }
}
