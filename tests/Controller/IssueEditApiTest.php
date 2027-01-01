<?php

namespace App\Tests\Controller;

use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Editing an issue through HTTP. Alpha (project 1) has the issues 1, AL-1
 * "Write docs", and 2, AL-2 "Fix login". Beta (project 2) has the issue 3.
 */
final class IssueEditApiTest extends WebTestCase
{
    private const NOT_FOUND = [
        'error' => ['code' => 'not_found', 'message' => 'The issue does not exist.'],
    ];
    private const TITLE_REQUIRED = [
        'error' => ['code' => 'title_required', 'message' => 'Enter an issue title.'],
    ];
    private const TITLE_TOO_LONG = [
        'error' => ['code' => 'title_too_long', 'message' => 'Use at most 255 characters for the issue title.'],
    ];
    private const TYPE_UNKNOWN = [
        'error' => ['code' => 'type_unknown', 'message' => 'Choose the type epic, story, task or bug.'],
    ];
    private const DESCRIPTION_TOO_LONG = [
        'error' => ['code' => 'description_too_long', 'message' => 'Use at most 10,000 characters for the description.'],
    ];
    private const INVALID = [
        'error' => ['code' => 'invalid_request', 'message' => 'The request body must be a JSON object; "title", "type" and "description" must be text, and an edit needs at least one of them.'],
    ];
    private const UNSUPPORTED = [
        'error' => ['code' => 'unsupported_media_type', 'message' => 'Send the request as application/json.'],
    ];

    /** AL-2 as stored before each test. */
    private const LOGIN = ['id' => 2, 'title' => 'Fix login', 'identifier' => 'AL-2', 'type' => 'story', 'description' => "Steps\n  one"];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->connection()->executeStatement('TRUNCATE TABLE issue, project RESTART IDENTITY');
        $this->send('POST', '/api/projects', '{"name": "Alpha"}');
        $this->send('POST', '/api/projects', '{"name": "Beta"}');
        $this->send('POST', '/api/projects/1/issues', '{"title": "Write docs"}');
        $this->send('POST', '/api/projects/1/issues', '{"title": "Fix login", "type": "story", "description": "Steps\n  one"}');
        $this->send('POST', '/api/projects/2/issues', '{"title": "Other"}');
        self::assertResponseStatusCodeSame(201);
    }

    /** @return iterable<string, array{array<string, string>, array<string, mixed>}> */
    public static function edits(): iterable
    {
        yield 'title only, trimmed' => [['title' => '  New title '], ['title' => 'New title']];
        yield 'type only' => [['type' => 'bug'], ['type' => 'bug']];
        yield 'description only' => [['description' => "a\r\nb\rc"], ['description' => "a\nb\nc"]];
        yield 'description removed' => [['description' => ''], ['description' => null]];
        yield 'description blank' => [['description' => " \n "], ['description' => null]];
        yield 'all three' => [
            ['title' => 'New', 'type' => 'epic', 'description' => 'Text'],
            ['title' => 'New', 'type' => 'epic', 'description' => 'Text'],
        ];
        yield 'unchanged values' => [['title' => 'Fix login', 'type' => 'story', 'description' => "Steps\n  one"], []];
        yield 'description kept as entered' => [['description' => "  - a\n\n\tb  \n"], ['description' => "  - a\n\n\tb  \n"]];
        yield '10,000 characters' => [['description' => str_repeat('a', 10000)], ['description' => str_repeat('a', 10000)]];
        yield 'markup' => [['description' => '<img src=x onerror=alert(1)>'], ['description' => '<img src=x onerror=alert(1)>']];
    }

    /**
     * AC-3, AC-8, AC-12: only the values sent change, and the issue keeps its
     * identifier and its place.
     *
     * @param array<string, string> $sent
     * @param array<string, mixed>  $changed
     */
    #[DataProvider('edits')]
    public function testEditChangesOnlyTheSentValues(array $sent, array $changed): void
    {
        $this->edit('1', '2', json_encode($sent, JSON_THROW_ON_ERROR));

        $expected = array_replace(self::LOGIN, $changed);
        self::assertResponseStatusCodeSame(200);
        self::assertSame(['issue' => $expected], $this->json());

        $this->client->request('GET', '/api/projects/1/issues');
        self::assertSame($expected, $this->json()['issues'][0]);
        self::assertSame(['AL-2', 'AL-1'], array_column($this->json()['issues'], 'identifier'));
    }

    public function testEditOfAnOlderIssueKeepsItsPlace(): void
    {
        $this->edit('1', '1', '{"title": "Write more docs"}');

        $this->client->request('GET', '/api/projects/1/issues');
        self::assertSame(['Fix login', 'Write more docs'], array_column($this->json()['issues'], 'title'));
        self::assertSame(['AL-2', 'AL-1'], array_column($this->json()['issues'], 'identifier'));
    }

    public function testClientCannotChangeTheIdentifier(): void
    {
        $this->edit('1', '2', '{"title": "Fix login", "identifier": "ZZ-9", "number": 9, "id": 99, "project_id": 2}');

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['issue' => self::LOGIN], $this->json());
    }

    /** @return iterable<string, array{array<string, string>, array<string, mixed>}> */
    public static function rejectedValues(): iterable
    {
        yield 'blank title' => [['title' => " \t "], self::TITLE_REQUIRED];
        yield 'title too long' => [['title' => str_repeat('a', 256)], self::TITLE_TOO_LONG];
        yield 'another type' => [['type' => 'feature'], self::TYPE_UNKNOWN];
        yield 'type with a capital' => [['type' => 'Task'], self::TYPE_UNKNOWN];
        yield '10,001 characters' => [['description' => str_repeat('a', 10001)], self::DESCRIPTION_TOO_LONG];
        yield 'title first' => [['description' => str_repeat('a', 10001), 'type' => 'feature', 'title' => ''], self::TITLE_REQUIRED];
        yield 'type before description' => [['title' => 'Good', 'type' => 'feature', 'description' => str_repeat('a', 10001)], self::TYPE_UNKNOWN];
        yield 'one wrong value stores none' => [['title' => 'Good', 'type' => 'bug', 'description' => str_repeat('a', 10001)], self::DESCRIPTION_TOO_LONG];
    }

    /**
     * @param array<string, string> $values
     * @param array<string, mixed>  $body
     */
    #[DataProvider('rejectedValues')]
    public function testRejectedValueStoresNothing(array $values, array $body): void
    {
        $this->assertRejected(422, $body, fn () => $this->edit('1', '2', json_encode($values, JSON_THROW_ON_ERROR)));
    }

    /** @return iterable<string, array{string}> */
    public static function invalidBodies(): iterable
    {
        yield 'not JSON' => ['{'];
        yield 'empty body' => [''];
        yield 'not an object' => ['"Fix login"'];
        yield 'a list' => ['["Fix login"]'];
        yield 'empty object' => ['{}'];
        yield 'none of the three' => ['{"identifier": "ZZ-9", "number": 9}'];
        yield 'title is null' => ['{"title": null}'];
        yield 'title is a number' => ['{"title": 5, "type": "bug"}'];
        yield 'type is null' => ['{"title": "T", "type": null}'];
        yield 'description is a list' => ['{"description": ["a"]}'];
        yield 'description is null' => ['{"description": null}'];
        yield 'title with U+0000' => ['{"title": "a\u0000b"}'];
        yield 'type with U+0000' => ['{"type": "bug\u0000"}'];
        yield 'description with U+0000' => ['{"description": "a\u0000b"}'];
    }

    #[DataProvider('invalidBodies')]
    public function testInvalidBodyIsRejected(string $body): void
    {
        $this->assertRejected(400, self::INVALID, fn () => $this->edit('1', '2', $body));
    }

    /** @return iterable<string, array{string, string}> project and issue id */
    public static function unknownAddresses(): iterable
    {
        yield 'issue not stored' => ['1', '99'];
        yield 'issue of another project' => ['1', '3'];
        yield 'issue under another project' => ['2', '2'];
        yield 'project not stored' => ['9', '2'];
        foreach (['abc', '0', '-1', '02', '2147483648', '99999999999999999999'] as $id) {
            yield "issue id $id" => ['1', $id];
            yield "project id $id" => [$id, '2'];
        }
    }

    #[DataProvider('unknownAddresses')]
    public function testUnknownAddressIsNotFoundAndStoresNothing(string $project, string $issue): void
    {
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->edit($project, $issue, '{"title": "Changed"}'));
    }

    /** The order of checks is that of creating an issue (C-3). */
    public function testChecksRunInTheOrderOfCreate(): void
    {
        $this->assertRejected(400, self::INVALID, fn () => $this->edit('1', 'abc', '{}'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->edit('1', 'abc', '{"type": "feature"}'));
        $this->assertRejected(422, self::TYPE_UNKNOWN, fn () => $this->edit('1', '99', '{"type": "feature"}'));
    }

    public function testNonJsonMediaTypeIsRejected(): void
    {
        $this->assertRejected(415, self::UNSUPPORTED, fn () => $this->client->request(
            'PATCH',
            '/api/projects/1/issues/2',
            [],
            [],
            ['CONTENT_TYPE' => 'text/plain'],
            '{"title": "Changed"}',
        ));
    }

    /** Another site can neither use another host name nor get CORS access. */
    public function testOtherSitesAreNotGrantedAccess(): void
    {
        $before = $this->storedRows();
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'attacker.example'];
        $this->client->request('PATCH', '/api/projects/1/issues/2', [], [], $server, '{"title": "Changed"}');
        self::assertResponseStatusCodeSame(400);
        self::assertSame($before, $this->storedRows());

        // The host is given again: a relative address takes it from the request before.
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'localhost', 'HTTP_ORIGIN' => 'http://attacker.example'];
        $this->client->request('PATCH', '/api/projects/1/issues/2', [], [], $server, '{"title": "Changed"}');
        self::assertResponseStatusCodeSame(200);
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));
    }

    /**
     * Runs the request and checks the fixed answer, that nothing internal is in
     * it and that nothing stored has changed.
     *
     * @param array<string, mixed> $body
     * @param callable(): mixed    $request
     */
    private function assertRejected(int $status, array $body, callable $request): void
    {
        $before = $this->storedRows();

        $request();

        self::assertResponseStatusCodeSame($status);
        self::assertSame($body, $this->json());
        foreach (['SQLSTATE', 'Exception', 'Doctrine', '#0', '/app/', 'vendor/'] as $fragment) {
            self::assertStringNotContainsString($fragment, (string) $this->client->getResponse()->getContent());
        }
        self::assertSame($before, $this->storedRows());
    }

    private function edit(string $project, string $issue, string $body): void
    {
        $this->send('PATCH', "/api/projects/$project/issues/$issue", $body);
    }

    private function send(string $method, string $path, string $body): void
    {
        $this->client->request($method, $path, [], [], ['CONTENT_TYPE' => 'application/json'], $body);
    }

    /** @return array<string, mixed> */
    private function json(): array
    {
        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return list<array<string, mixed>> */
    private function storedRows(): array
    {
        return $this->connection()->fetchAllAssociative('SELECT * FROM issue ORDER BY id');
    }

    private function connection(): Connection
    {
        return static::getContainer()->get(Connection::class);
    }
}
