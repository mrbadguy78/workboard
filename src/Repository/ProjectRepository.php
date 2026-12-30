<?php

namespace App\Repository;

use App\Entity\Project;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Project> */
class ProjectRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Project::class);
    }

    /** @return list<Project> newest first */
    public function findAllNewestFirst(): array
    {
        return $this->findBy([], ['id' => 'DESC']);
    }

    /**
     * A reference to the project with this id. No query; an unknown id fails at
     * flush with
     * {@see \Doctrine\DBAL\Exception\ForeignKeyConstraintViolationException}.
     */
    public function reference(int $id): Project
    {
        return $this->getEntityManager()->getReference(Project::class, $id);
    }

    /**
     * Inserts the project. The unique constraint on the name key is the only
     * duplicate check (ADR 0001): a duplicate raises
     * {@see \Doctrine\DBAL\Exception\UniqueConstraintViolationException}.
     */
    public function add(Project $project): void
    {
        $entityManager = $this->getEntityManager();
        $entityManager->persist($project);
        $entityManager->flush();
    }

    /**
     * Writes the changes made to loaded projects. A duplicate name raises
     * {@see \Doctrine\DBAL\Exception\UniqueConstraintViolationException}, as
     * in {@see self::add()}.
     */
    public function saveChanges(): void
    {
        $this->getEntityManager()->flush();
    }

    public function remove(Project $project): void
    {
        $entityManager = $this->getEntityManager();
        $entityManager->remove($project);
        $entityManager->flush();
    }
}
