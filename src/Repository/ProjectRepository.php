<?php

namespace App\Repository;

use App\Entity\Issue;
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

    /**
     * Every project with the number of its issues, newest first, read by one
     * grouped query whatever the number of projects.
     *
     * @return list<array{project: Project, issueCount: int}>
     */
    public function findAllNewestFirstWithIssueCount(): array
    {
        /** @var list<array{project: Project, issueCount: int|string}> $rows */
        $rows = $this->getEntityManager()
            ->createQuery(
                'SELECT p AS project, COUNT(i.id) AS issueCount '
                .'FROM '.Project::class.' p '
                .'LEFT JOIN '.Issue::class.' i WITH i.project = p '
                .'GROUP BY p ORDER BY p.id DESC',
            )
            ->getResult();

        return array_map(
            static fn (array $row): array => ['project' => $row['project'], 'issueCount' => (int) $row['issueCount']],
            $rows,
        );
    }

    /**
     * A reference to the project with this id. No query;
     * {@see IssueRepository::add()} finds out whether it is stored.
     */
    public function reference(int $id): Project
    {
        return $this->getEntityManager()->getReference(Project::class, $id);
    }

    /**
     * Inserts the project with a prefix no other one has. Creates wait for each
     * other on the table lock, which does not block readers, so a unique
     * violation still means the name: its constraint is the only duplicate
     * check (ADR 0001), and a duplicate raises
     * {@see \Doctrine\DBAL\Exception\UniqueConstraintViolationException}.
     */
    public function add(Project $project): void
    {
        $entityManager = $this->getEntityManager();
        $entityManager->wrapInTransaction(static function () use ($entityManager, $project): void {
            $connection = $entityManager->getConnection();
            $connection->executeStatement('LOCK TABLE project IN SHARE ROW EXCLUSIVE MODE');
            $project->assignPrefix($connection->fetchFirstColumn('SELECT prefix FROM project'));
            $entityManager->persist($project);
        });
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
