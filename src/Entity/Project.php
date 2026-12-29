<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/**
 * The name key (ADR 0001) is derived here and has no setter, so no caller can
 * store a key that disagrees with the name.
 */
#[ORM\Entity(repositoryClass: \App\Repository\ProjectRepository::class)]
#[ORM\Table(name: 'project')]
#[ORM\UniqueConstraint(name: 'uniq_project_name_key', columns: ['name_key'])]
class Project
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(type: 'text')]
    private string $name;

    #[ORM\Column(name: 'name_key', length: 64)]
    private string $nameKey;

    /**
     * @param string $rawName the name as entered; leading and trailing Unicode
     *                        whitespace is removed, inner whitespace is kept
     *
     * @throws BlankProjectName when nothing is left after trimming
     */
    public function __construct(string $rawName)
    {
        [$this->name, $this->nameKey] = self::nameAndKey($rawName);
    }

    /**
     * Same rules as the constructor. Nothing changes when the name is rejected.
     *
     * @throws BlankProjectName when nothing is left after trimming
     */
    public function rename(string $rawName): void
    {
        [$this->name, $this->nameKey] = self::nameAndKey($rawName);
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getNameKey(): string
    {
        return $this->nameKey;
    }

    /**
     * @return array{string, string} the trimmed name and its key
     *
     * @throws BlankProjectName when nothing is left after trimming
     */
    private static function nameAndKey(string $rawName): array
    {
        $trimmed = preg_replace('/^[\s\p{Z}]+|[\s\p{Z}]+$/u', '', $rawName);
        if (null === $trimmed) {
            throw new \InvalidArgumentException('The project name is not valid UTF-8.');
        }
        if ('' === $trimmed) {
            throw new BlankProjectName();
        }

        return [$trimmed, hash('sha256', mb_convert_case($trimmed, MB_CASE_FOLD, 'UTF-8'))];
    }
}
