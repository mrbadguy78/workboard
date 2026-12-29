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
}
