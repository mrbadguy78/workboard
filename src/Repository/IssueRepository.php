<?php

namespace App\Repository;

use App\Entity\Issue;
use App\Entity\Project;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<Issue> */
class IssueRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Issue::class);
    }

    /** @return list<Issue> the issues of this project only, newest first */
    public function findNewestFirst(Project $project): array
    {
        return $this->findBy(['project' => $project], ['id' => 'DESC']);
    }

    /**
     * Inserts the issue. A project that is not stored raises
     * {@see \Doctrine\DBAL\Exception\ForeignKeyConstraintViolationException}.
     */
    public function add(Issue $issue): void
    {
        $entityManager = $this->getEntityManager();
        $entityManager->persist($issue);
        $entityManager->flush();
    }
}
