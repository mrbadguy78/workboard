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
        return $this->findBy(['project' => $project], ['number' => 'DESC']);
    }

    /** The issue, with its project, only when it belongs to that project. */
    public function findInProject(int $issueId, int $projectId): ?Issue
    {
        return $this->createQueryBuilder('i')
            ->addSelect('p')
            ->join('i.project', 'p')
            ->where('i.id = :issue AND p.id = :project')
            ->setParameter('issue', $issueId)
            ->setParameter('project', $projectId)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /**
     * Inserts the issue with the next number of its project. Raising the
     * counter locks the project row until the commit, so issues created at the
     * same time get different numbers, and the project cannot be deleted in
     * between.
     *
     * @return bool false when the project is not stored; nothing is inserted then
     */
    public function add(Issue $issue): bool
    {
        $entityManager = $this->getEntityManager();

        return $entityManager->wrapInTransaction(function () use ($entityManager, $issue): bool {
            $project = $issue->getProject();
            $number = $entityManager->getConnection()->fetchOne(
                'UPDATE project SET last_issue_number = last_issue_number + 1 WHERE id = :id RETURNING last_issue_number',
                ['id' => $project->getId()],
            );
            if (false === $number) {
                return false;
            }

            // Loaded here, so that the identifier needs no query after the commit.
            $entityManager->initializeObject($project);
            $issue->assignNumber($number);
            $entityManager->persist($issue);

            return true;
        });
    }

    /** Writes the changed values of loaded issues, and no others. */
    public function saveChanges(): void
    {
        $this->getEntityManager()->flush();
    }
}
