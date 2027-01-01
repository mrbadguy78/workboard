<?php

namespace App\Tests\Migration;

use App\Entity\Project;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Tester\ApplicationTester;

/**
 * The migration that adds the issue details, run on the old schema with data.
 * It changes the schema, so it uses a database of its own, app_test_migration,
 * which it creates and drops. Every kernel is shut down after one use, because
 * Doctrine freezes the migration objects.
 */
final class IssueDetailsMigrationTest extends WebTestCase
{
    private const OLD_VERSION = 'DoctrineMigrations\Version20261230000000';
    private const DATABASE = 'app_test_migration';

    private const OLD_PROJECTS = 'SELECT id, name, name_key FROM project ORDER BY id';
    private const OLD_ISSUES = 'SELECT id, project_id, title FROM issue ORDER BY id';

    private ?string $originalEnv = null;
    private ?string $originalServer = null;

    protected function setUp(): void
    {
        $this->originalEnv = $_ENV['TEST_TOKEN'] ?? null;
        $this->originalServer = $_SERVER['TEST_TOKEN'] ?? null;
        $_ENV['TEST_TOKEN'] = $_SERVER['TEST_TOKEN'] = '_migration';

        $this->console(['command' => 'doctrine:database:create', '--if-not-exists' => true]);
        $this->execute('DROP SCHEMA public CASCADE');
        $this->execute('CREATE SCHEMA public');
        $this->migrate(self::OLD_VERSION);
        $this->seed();
    }

    protected function tearDown(): void
    {
        try {
            // Never drop anything but the database of this test.
            self::assertSame(self::DATABASE, $this->rows('SELECT current_database() AS name')[0]['name']);
            $this->console(['command' => 'doctrine:database:drop', '--force' => true]);
        } finally {
            $this->restore($_ENV, $this->originalEnv);
            $this->restore($_SERVER, $this->originalServer);
            parent::tearDown();
        }
    }

    /** AC-1 */
    public function testMigrationKeepsEveryIssueAndNumbersThemOldestFirst(): void
    {
        $projects = $this->rows(self::OLD_PROJECTS);
        $issues = $this->rows(self::OLD_ISSUES);

        $this->migrate();

        self::assertSame($projects, $this->rows(self::OLD_PROJECTS));
        self::assertSame($issues, $this->rows(self::OLD_ISSUES));
        self::assertSame(
            [
                ['name' => 'Feed reader', 'prefix' => 'FR', 'last_issue_number' => 3],
                ['name' => 'Fast rail', 'prefix' => 'FR2', 'last_issue_number' => 0],
                ['name' => 'Empty', 'prefix' => 'EM', 'last_issue_number' => 0],
                ['name' => 'Élan vital', 'prefix' => 'ÉV', 'last_issue_number' => 1],
                ['name' => '日本語', 'prefix' => '日本', 'last_issue_number' => 0],
                ['name' => "Bob's App", 'prefix' => 'BA', 'last_issue_number' => 0],
                ['name' => '🚀', 'prefix' => 'P', 'last_issue_number' => 0],
            ],
            $this->rows('SELECT name, prefix, last_issue_number FROM project ORDER BY id'),
        );
        self::assertSame(
            [
                ['title' => 'A', 'number' => 1, 'type' => 'task', 'description' => null],
                ['title' => 'Écrire «la» suite 🚀', 'number' => 1, 'type' => 'task', 'description' => null],
                ['title' => 'B', 'number' => 2, 'type' => 'task', 'description' => null],
                ['title' => 'C', 'number' => 3, 'type' => 'task', 'description' => null],
            ],
            $this->rows('SELECT title, number, type, description FROM issue ORDER BY id'),
        );

        [$code, $output] = $this->console(['command' => 'doctrine:schema:validate']);
        self::assertSame(0, $code, $output);

        self::assertSame(
            [
                ['id' => 7, 'name' => '🚀', 'issueCount' => 0],
                ['id' => 6, 'name' => "Bob's App", 'issueCount' => 0],
                ['id' => 5, 'name' => '日本語', 'issueCount' => 0],
                ['id' => 4, 'name' => 'Élan vital', 'issueCount' => 1],
                ['id' => 3, 'name' => 'Empty', 'issueCount' => 0],
                ['id' => 2, 'name' => 'Fast rail', 'issueCount' => 0],
                ['id' => 1, 'name' => 'Feed reader', 'issueCount' => 3],
            ],
            $this->request('GET', '/api/projects')['projects'],
        );
        $listed = $this->request('GET', '/api/projects/1/issues')['issues'];
        self::assertSame(
            [['C', 'FR-3', 'task', null], ['B', 'FR-2', 'task', null], ['A', 'FR-1', 'task', null]],
            array_map(
                static fn (array $issue): array => [$issue['title'], $issue['identifier'], $issue['type'], $issue['description']],
                $listed,
            ),
        );

        self::assertSame('FR2-1', $this->request('POST', '/api/projects/2/issues', '{"title": "Later"}')['issue']['identifier']);
        self::assertSame('EM-1', $this->request('POST', '/api/projects/3/issues', '{"title": "Later"}')['issue']['identifier']);
        self::assertSame('FR-4', $this->request('POST', '/api/projects/1/issues', '{"title": "Later"}')['issue']['identifier']);
    }

    public function testFailureInTheLastStepLeavesTheOldSchemaRowsAndVersionList(): void
    {
        // Takes the name of the last index, so that creating it fails after
        // every other step has run.
        $this->execute('CREATE INDEX uniq_issue_project_number ON project (id)');
        $before = $this->state();

        [$code, $output] = $this->console(['command' => 'doctrine:migrations:migrate']);

        self::assertNotSame(0, $code);
        self::assertStringContainsString('uniq_issue_project_number', $output);
        self::assertSame($before, $this->state());

        $this->execute('DROP INDEX uniq_issue_project_number');
        $this->migrate();
        self::assertCount(3, $this->state()['versions']);
    }

    public function testRollbackKeepsProjectsAndIssuesAndTheMigrationRunsAgain(): void
    {
        $old = $this->state();
        $this->migrate();
        $this->request('POST', '/api/projects/1/issues', '{"title": "D", "type": "bug", "description": "Lost by the rollback"}');
        $this->request('POST', '/api/projects', '{"name": "Later"}');
        $projects = $this->rows(self::OLD_PROJECTS);
        $issues = $this->rows(self::OLD_ISSUES);
        self::assertCount(8, $projects);
        self::assertCount(5, $issues);

        $this->migrate(self::OLD_VERSION);

        $rolledBack = $this->state();
        self::assertSame($old['columns'], $rolledBack['columns']);
        self::assertSame($old['indexes'], $rolledBack['indexes']);
        self::assertSame($old['versions'], $rolledBack['versions']);
        self::assertSame($projects, $this->rows(self::OLD_PROJECTS));
        self::assertSame($issues, $this->rows(self::OLD_ISSUES));

        $this->migrate();

        self::assertSame($issues, $this->rows(self::OLD_ISSUES));
        self::assertSame(
            [['title' => 'D', 'number' => 4, 'type' => 'task', 'description' => null]],
            $this->rows("SELECT title, number, type, description FROM issue WHERE title = 'D'"),
        );
        [$code, $output] = $this->console(['command' => 'doctrine:schema:validate']);
        self::assertSame(0, $code, $output);
    }

    /**
     * Old rows as the old code wrote them. The ids of the issues have a gap and
     * do not match the numbers they must get.
     */
    private function seed(): void
    {
        foreach (['Feed reader', 'Fast rail', 'Empty', 'Élan vital', '日本語', "Bob's App", '🚀'] as $name) {
            $this->execute(
                'INSERT INTO project (name, name_key) VALUES (:name, :key)',
                ['name' => $name, 'key' => (new Project($name))->getNameKey()],
            );
        }
        foreach ([[1, 'A'], [4, 'Écrire «la» suite 🚀'], [1, 'B'], [1, 'gone'], [1, 'C']] as [$project, $title]) {
            $this->execute('INSERT INTO issue (project_id, title) VALUES (:project, :title)', ['project' => $project, 'title' => $title]);
        }
        $this->execute("DELETE FROM issue WHERE title = 'gone'");
    }

    /** @return array<string, list<array<string, mixed>>> the schema, the rows and the version list */
    private function state(): array
    {
        return [
            'columns' => $this->rows(
                'SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns'
                ." WHERE table_name IN ('project', 'issue') ORDER BY table_name, column_name",
            ),
            'indexes' => $this->rows("SELECT indexname, indexdef FROM pg_indexes WHERE tablename IN ('project', 'issue') ORDER BY indexname"),
            'projects' => $this->rows('SELECT * FROM project ORDER BY id'),
            'issues' => $this->rows('SELECT * FROM issue ORDER BY id'),
            'versions' => $this->rows('SELECT version FROM doctrine_migration_versions ORDER BY version'),
        ];
    }

    private function migrate(?string $version = null): void
    {
        [$code, $output] = $this->console(
            ['command' => 'doctrine:migrations:migrate'] + (null === $version ? [] : ['version' => $version]),
        );

        self::assertSame(0, $code, $output);
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array{int, string} the exit code and the output
     */
    private function console(array $input): array
    {
        $application = new Application(self::bootKernel());
        $application->setAutoExit(false);
        $tester = new ApplicationTester($application);
        $code = $tester->run($input, ['interactive' => false]);
        $this->shutDown();

        return [$code, $tester->getDisplay()];
    }

    /** @return array<string, mixed> the decoded answer */
    private function request(string $method, string $path, string $body = ''): array
    {
        self::ensureKernelShutdown();
        $client = static::createClient();
        $client->request($method, $path, [], [], ['CONTENT_TYPE' => 'application/json'], $body);
        $content = (string) $client->getResponse()->getContent();
        $this->shutDown();

        return json_decode($content, true, 512, JSON_THROW_ON_ERROR);
    }

    /** @param array<string, mixed> $parameters */
    private function execute(string $sql, array $parameters = []): void
    {
        $connection = self::getContainer()->get(Connection::class);
        self::assertSame(self::DATABASE, $connection->fetchOne('SELECT current_database()'));
        $connection->executeStatement($sql, $parameters);
        $this->shutDown();
    }

    /** @return list<array<string, mixed>> */
    private function rows(string $sql): array
    {
        $rows = self::getContainer()->get(Connection::class)->fetchAllAssociative($sql);
        $this->shutDown();

        return $rows;
    }

    /** Closes the connection too: an open one would block dropping the database. */
    private function shutDown(): void
    {
        self::getContainer()->get(Connection::class)->close();
        self::ensureKernelShutdown();
    }

    /** @param array<string, mixed> $target */
    private function restore(array &$target, ?string $value): void
    {
        if (null === $value) {
            unset($target['TEST_TOKEN']);
        } else {
            $target['TEST_TOKEN'] = $value;
        }
    }
}
