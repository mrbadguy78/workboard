<?php

namespace App\Tests\Controller;

use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Requests that really run at the same time, each in its own PHP process. This
 * process holds a database lock until every one of them waits for it, then
 * releases them together, so that the race happens on every run.
 */
final class ConcurrentCreateTest extends WebTestCase
{
    private const TIME_LIMIT_SECONDS = 30;

    /** Lets the children read the tables, but not write to them. */
    private const HOLD_WRITES = 'LOCK TABLE project IN SHARE MODE';

    /** Holds the one project, so that its requests queue in the order started. */
    private const HOLD_PROJECT = 'SELECT id FROM project WHERE id = 1 FOR UPDATE';

    private KernelBrowser $client;

    /** @var list<array{process: resource, output: resource, errors: resource}> */
    private array $children = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->connection()->executeStatement('TRUNCATE TABLE issue, project RESTART IDENTITY');
    }

    protected function tearDown(): void
    {
        $connection = $this->connection();
        if ($connection->isTransactionActive()) {
            $connection->rollBack();
        }
        foreach ($this->children as $child) {
            if (proc_get_status($child['process'])['running']) {
                proc_terminate($child['process'], 9);
            }
            proc_close($child['process']);
        }
        $this->children = [];
        parent::tearDown();
    }

    /** AC-2: same initials, created at the same time. */
    public function testProjectsCreatedTogetherGetDifferentPrefixes(): void
    {
        $answers = $this->together(self::HOLD_WRITES, array_map(
            static fn (string $name): array => ['POST', '/api/projects', ['name' => $name]],
            ['Feed reader', 'Fast rail', 'Free range', 'Fine rope'],
        ));

        self::assertSame([201, 201, 201, 201], array_column($answers, 'status'));

        $identifiers = [];
        foreach ($answers as $answer) {
            $id = $answer['body']['project']['id'];
            $this->send('POST', "/api/projects/$id/issues", ['title' => 'First']);
            $identifiers[] = $this->json()['issue']['identifier'] ?? null;
        }
        self::assertEqualsCanonicalizing(['FR-1', 'FR2-1', 'FR3-1', 'FR4-1'], $identifiers);
    }

    public function testOnlyOneOfTheProjectsWithOneNameIsCreated(): void
    {
        $answers = $this->together(self::HOLD_WRITES, array_map(
            static fn (string $name): array => ['POST', '/api/projects', ['name' => $name]],
            ['Feed reader', 'feed reader', 'FEED READER'],
        ));

        self::assertEqualsCanonicalizing([201, 409, 409], array_column($answers, 'status'));
        foreach ($answers as $answer) {
            if (409 === $answer['status']) {
                self::assertSame('name_taken', $answer['body']['error']['code']);
            }
        }
        self::assertSame(['FR'], $this->connection()->fetchFirstColumn('SELECT prefix FROM project'));
    }

    /** AC-3: every one is stored, with its own number, higher than the earlier ones. */
    public function testIssuesCreatedTogetherGetDifferentRisingNumbers(): void
    {
        $this->send('POST', '/api/projects', ['name' => 'Feed reader']);
        $this->send('POST', '/api/projects/1/issues', ['title' => 'Write docs']);
        $this->send('POST', '/api/projects/1/issues', ['title' => 'Fix login']);

        $answers = $this->together(self::HOLD_WRITES, array_map(
            static fn (int $n): array => ['POST', '/api/projects/1/issues', ['title' => "Parallel $n"]],
            range(1, 5),
        ));

        self::assertSame([201, 201, 201, 201, 201], array_column($answers, 'status'));

        $numbers = [];
        foreach ($answers as $answer) {
            $identifier = $answer['body']['issue']['identifier'] ?? '';
            self::assertMatchesRegularExpression('/^FR-[0-9]+\z/', $identifier);
            $numbers[] = (int) substr($identifier, 3);
        }
        self::assertCount(5, array_unique($numbers));
        self::assertGreaterThan(2, min($numbers));

        $this->send('GET', '/api/projects/1/issues');
        $listed = array_map(
            static fn (array $issue): int => (int) substr($issue['identifier'], 3),
            $this->json()['issues'],
        );
        rsort($numbers);
        self::assertSame([...$numbers, 2, 1], $listed);
    }

    public function testIssueCreatedBeforeItsProjectIsDeletedMakesTheDeleteRefused(): void
    {
        $this->send('POST', '/api/projects', ['name' => 'Feed reader']);

        [$create, $delete] = $this->together(self::HOLD_PROJECT, [
            ['POST', '/api/projects/1/issues', ['title' => 'Fix login']],
            ['DELETE', '/api/projects/1', []],
        ]);

        self::assertSame(201, $create['status']);
        self::assertSame('FR-1', $create['body']['issue']['identifier'] ?? null);
        self::assertSame(409, $delete['status']);
        self::assertSame('project_not_empty', $delete['body']['error']['code']);
        self::assertSame(['Fix login'], $this->connection()->fetchFirstColumn('SELECT title FROM issue'));
    }

    public function testIssueCreatedWhileItsProjectIsDeletedIsNotFoundAndNotStored(): void
    {
        $this->send('POST', '/api/projects', ['name' => 'Feed reader']);

        [$delete, $create] = $this->together(self::HOLD_PROJECT, [
            ['DELETE', '/api/projects/1', []],
            ['POST', '/api/projects/1/issues', ['title' => 'Fix login']],
        ]);

        self::assertSame(204, $delete['status']);
        self::assertSame(404, $create['status']);
        self::assertSame(
            ['error' => ['code' => 'not_found', 'message' => 'The project does not exist.']],
            $create['body'],
        );
        self::assertSame(0, $this->connection()->fetchOne('SELECT COUNT(*) FROM issue'));
        self::assertSame(0, $this->connection()->fetchOne('SELECT COUNT(*) FROM project'));
    }

    /**
     * Takes the lock, starts the requests one after another, each once the one
     * before waits for a lock, then releases the lock.
     *
     * @param list<array{string, string, array<string, string>}> $requests method, path and body
     *
     * @return list<array{status: int, body: mixed}> the answers, in the order of the requests
     */
    private function together(string $lock, array $requests): array
    {
        $connection = $this->connection();
        $connection->beginTransaction();
        $connection->executeStatement($lock);

        foreach ($requests as $index => [$method, $path, $body]) {
            $this->start($method, $path, $body);
            $this->awaitWaiting($connection, $index + 1);
        }

        $connection->commit();

        return array_map($this->answerOf(...), $this->children);
    }

    /** @param array<string, string> $body */
    private function start(string $method, string $path, array $body): void
    {
        $output = tmpfile();
        $errors = tmpfile();
        $process = proc_open(
            [\PHP_BINARY, \dirname(__DIR__).'/Support/handle-request.php', $method, $path, json_encode($body, JSON_THROW_ON_ERROR)],
            [1 => $output, 2 => $errors],
            $pipes,
        );
        self::assertIsResource($process);
        $this->children[] = ['process' => $process, 'output' => $output, 'errors' => $errors];
    }

    private function awaitWaiting(Connection $connection, int $expected): void
    {
        $until = microtime(true) + self::TIME_LIMIT_SECONDS;
        do {
            // pg_stat_activity is otherwise read once per transaction.
            $connection->executeQuery('SELECT pg_stat_clear_snapshot()');
            $waiting = $connection->fetchOne(
                'SELECT COUNT(DISTINCT pid) FROM pg_locks WHERE NOT granted'
                .' AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())',
            );
            if ($expected === $waiting) {
                return;
            }
            $child = $this->children[$expected - 1];
            if (!proc_get_status($child['process'])['running']) {
                self::fail('A request ended without waiting for the lock: '.$this->contents($child['output']).$this->contents($child['errors']));
            }
            usleep(20_000);
        } while (microtime(true) < $until);

        self::fail("Only $waiting of $expected requests reached the lock in time.");
    }

    /**
     * @param array{process: resource, output: resource, errors: resource} $child
     *
     * @return array{status: int, body: mixed}
     */
    private function answerOf(array $child): array
    {
        $until = microtime(true) + self::TIME_LIMIT_SECONDS;
        while (proc_get_status($child['process'])['running']) {
            if (microtime(true) > $until) {
                self::fail('A request did not end in time.');
            }
            usleep(20_000);
        }

        $answer = json_decode($this->contents($child['output']), true);
        self::assertIsArray($answer, 'A request printed no answer: '.$this->contents($child['errors']));

        return $answer;
    }

    /** @param resource $file */
    private function contents($file): string
    {
        rewind($file);

        return (string) stream_get_contents($file);
    }

    /** @param array<string, string> $body */
    private function send(string $method, string $path, array $body = []): void
    {
        $this->client->request($method, $path, [], [], ['CONTENT_TYPE' => 'application/json'], json_encode((object) $body, JSON_THROW_ON_ERROR));
    }

    /** @return array<string, mixed> */
    private function json(): array
    {
        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }

    private function connection(): Connection
    {
        return static::getContainer()->get(Connection::class);
    }
}
