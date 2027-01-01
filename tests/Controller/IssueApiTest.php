<?php

namespace App\Tests\Controller;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\ForeignKeyConstraintViolationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Issues of a project through HTTP. Alpha has id 1, Beta id 2. */
final class IssueApiTest extends WebTestCase
{
    private const NOT_FOUND = [
        'error' => ['code' => 'not_found', 'message' => 'The project does not exist.'],
    ];
    private const TITLE_REQUIRED = [
        'error' => ['code' => 'title_required', 'message' => 'Enter an issue title.'],
    ];
    private const TITLE_TOO_LONG = [
        'error' => ['code' => 'title_too_long', 'message' => 'Use at most 255 characters for the issue title.'],
    ];
    private const UNSUPPORTED = [
        'error' => ['code' => 'unsupported_media_type', 'message' => 'Send the request as application/json.'],
    ];
    private const INVALID = [
        'error' => ['code' => 'invalid_request', 'message' => 'The request body must be a JSON object with a text "title".'],
    ];
    private const TYPE_UNKNOWN = [
        'error' => ['code' => 'type_unknown', 'message' => 'Choose the type epic, story, task or bug.'],
    ];
    private const DESCRIPTION_TOO_LONG = [
        'error' => ['code' => 'description_too_long', 'message' => 'Use at most 10,000 characters for the description.'],
    ];
    private const INVALID_FIELDS = [
        'error' => ['code' => 'invalid_request', 'message' => 'The request body must be a JSON object; "title", "type" and "description" must be text, and an edit needs at least one of them.'],
    ];
    private const NOT_EMPTY = [
        'error' => ['code' => 'project_not_empty', 'message' => 'The project has issues and cannot be deleted.'],
    ];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->connection()->executeStatement('TRUNCATE TABLE issue, project RESTART IDENTITY');
        foreach (['Alpha', 'Beta'] as $name) {
            $this->client->request('POST', '/api/projects', [], [], ['CONTENT_TYPE' => 'application/json'], json_encode(['name' => $name], JSON_THROW_ON_ERROR));
            self::assertResponseStatusCodeSame(201);
        }
    }

    /** @return iterable<string, array{string}> */
    public static function projectPages(): iterable
    {
        yield 'a stored project' => ['/projects/1'];
        yield 'a malformed identifier' => ['/projects/abc'];
    }

    #[DataProvider('projectPages')]
    public function testProjectAddressServesThePageShell(string $path): void
    {
        $this->client->request('GET', $path);

        self::assertResponseStatusCodeSame(200);
        self::assertSelectorExists('#root');
    }

    public function testProjectWithoutIssuesListsNone(): void
    {
        $this->list('1');

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['project' => ['id' => 1, 'name' => 'Alpha'], 'issues' => []], $this->json());
    }

    public function testCreatedIssueIsReturnedStoredAndListed(): void
    {
        $this->create('1', 'Fix login');

        self::assertResponseStatusCodeSame(201);
        $issue = ['id' => 1, 'title' => 'Fix login', 'identifier' => 'AL-1', 'type' => 'task', 'description' => null];
        self::assertSame(['issue' => $issue], $this->json());
        self::assertSame(
            [['id' => 1, 'project_id' => 1, 'title' => 'Fix login', 'number' => 1, 'type' => 'task', 'description' => null]],
            $this->storedRows(),
        );

        $this->list('1');
        self::assertSame([$issue], $this->json()['issues']);
    }

    /** @return iterable<string, array{string, string}> */
    public static function acceptedTitles(): iterable
    {
        yield 'trimmed' => ["  Fix login \t", 'Fix login'];
        yield 'inner whitespace kept' => ['Fix  login', 'Fix  login'];
        yield '255 letters' => [str_repeat('a', 255), str_repeat('a', 255)];
        yield '255 letters with padding' => ['  '.str_repeat('a', 255).'  ', str_repeat('a', 255)];
        yield '255 two-byte characters' => [str_repeat("\u{00E9}", 255), str_repeat("\u{00E9}", 255)];
        yield '255 four-byte characters' => [str_repeat("\u{1F600}", 255), str_repeat("\u{1F600}", 255)];
        yield 'markup' => ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'];
    }

    #[DataProvider('acceptedTitles')]
    public function testAcceptedTitleIsStoredTrimmed(string $input, string $stored): void
    {
        $this->create('1', $input);

        self::assertResponseStatusCodeSame(201);
        self::assertSame(
            ['issue' => ['id' => 1, 'title' => $stored, 'identifier' => 'AL-1', 'type' => 'task', 'description' => null]],
            $this->json(),
        );
        self::assertSame([$stored], array_column($this->storedRows(), 'title'));
    }

    /** @return iterable<string, array{string, array<string, mixed>}> */
    public static function rejectedTitles(): iterable
    {
        yield 'empty' => ['', self::TITLE_REQUIRED];
        yield 'spaces and tab' => [" \t ", self::TITLE_REQUIRED];
        yield '256 letters' => [str_repeat('a', 256), self::TITLE_TOO_LONG];
        yield '255 letters and one two-byte character' => [str_repeat('a', 255)."\u{00E9}", self::TITLE_TOO_LONG];
        yield '256 four-byte characters' => [str_repeat("\u{1F600}", 256), self::TITLE_TOO_LONG];
    }

    /** @param array<string, mixed> $body */
    #[DataProvider('rejectedTitles')]
    public function testRejectedTitleStoresNothing(string $input, array $body): void
    {
        $this->assertRejected(422, $body, fn () => $this->create('1', $input));
    }

    public function testRepeatedTitlesAreStoredSeparately(): void
    {
        $this->create('1', 'Fix login');
        $this->create('1', 'Fix login');
        $this->create('1', 'fix login');

        self::assertResponseStatusCodeSame(201);
        self::assertSame(['Fix login', 'Fix login', 'fix login'], array_column($this->storedRows(), 'title'));
    }

    public function testIssuesAreListedNewestFirstInAFreshRequest(): void
    {
        foreach (['A', 'B', 'C'] as $title) {
            $this->create('1', $title);
        }

        $this->list('1');

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['C', 'B', 'A'], array_column($this->json()['issues'], 'title'));
    }

    public function testEachProjectListsOnlyItsOwnIssues(): void
    {
        $this->create('1', 'Fix login');
        $this->list('2');
        self::assertSame([], $this->json()['issues']);

        $this->create('2', 'Write docs');
        $this->list('1');
        self::assertSame(['Fix login'], array_column($this->json()['issues'], 'title'));
        $this->list('2');
        self::assertSame(['Write docs'], array_column($this->json()['issues'], 'title'));
    }

    public function testRenamedProjectKeepsItsIssues(): void
    {
        $this->create('1', 'A');
        $this->create('1', 'B');

        $this->client->request('PATCH', '/api/projects/1', [], [], ['CONTENT_TYPE' => 'application/json'], '{"name": "Gamma"}');
        self::assertResponseStatusCodeSame(200);

        $this->list('1');
        self::assertSame(['id' => 1, 'name' => 'Gamma'], $this->json()['project']);
        self::assertSame(['B', 'A'], array_column($this->json()['issues'], 'title'));
    }

    public function testDeletedProjectCannotReceiveOrListIssues(): void
    {
        $this->client->request('DELETE', '/api/projects/1');
        self::assertResponseStatusCodeSame(204);

        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->create('1', 'Fix login'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->list('1'));
    }

    /** @return iterable<string, array{string}> */
    public static function unknownIds(): iterable
    {
        yield 'not stored' => ['3'];
        yield 'letters' => ['abc'];
        yield 'zero' => ['0'];
        yield 'negative' => ['-1'];
        yield 'leading zero' => ['01'];
        yield 'above the integer range' => ['2147483648'];
        yield 'twenty digits' => ['99999999999999999999'];
    }

    #[DataProvider('unknownIds')]
    public function testUnknownIdentifierIsNotFoundAndStoresNothing(string $id): void
    {
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->create($id, 'Fix login'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->list($id));
    }

    public function testNonJsonMediaTypeIsRejected(): void
    {
        $this->assertRejected(415, self::UNSUPPORTED, fn () => $this->client->request(
            'POST',
            '/api/projects/1/issues',
            [],
            [],
            ['CONTENT_TYPE' => 'text/plain'],
            '{"title": "Fix login"}',
        ));
    }

    /** @return iterable<string, array{string}> */
    public static function invalidBodies(): iterable
    {
        yield 'not JSON' => ['{'];
        yield 'not an object' => ['"Fix login"'];
        yield 'no title' => ['{"name": "Fix login"}'];
        yield 'title is a number' => ['{"title": 5}'];
        yield 'title is null' => ['{"title": null}'];
        yield 'title with U+0000' => ['{"title": "a\u0000b"}'];
    }

    #[DataProvider('invalidBodies')]
    public function testInvalidBodyIsRejected(string $body): void
    {
        $this->assertRejected(400, self::INVALID, fn () => $this->send('1', $body));
    }

    public function testNonemptyProjectCannotBeDeleted(): void
    {
        $this->create('1', 'Fix login');

        $this->assertRejected(409, self::NOT_EMPTY, fn () => $this->client->request('DELETE', '/api/projects/1'));

        $this->list('1');
        self::assertSame(['Fix login'], array_column($this->json()['issues'], 'title'));
    }

    public function testEmptyProjectIsStillDeletedWhenAnotherHasIssues(): void
    {
        $this->create('1', 'Fix login');

        $this->client->request('DELETE', '/api/projects/2');

        self::assertResponseStatusCodeSame(204);
        self::assertSame(['Alpha'], $this->storedProjects());
    }

    public function testDatabaseRefusesAnIssueWithoutItsProject(): void
    {
        $this->expectException(ForeignKeyConstraintViolationException::class);

        $this->connection()->executeStatement("INSERT INTO issue (project_id, number, type, title) VALUES (3, 1, 'task', 'orphan')");
    }

    public function testDatabaseRefusesToDeleteANonemptyProject(): void
    {
        $this->create('1', 'Fix login');

        $this->expectException(ForeignKeyConstraintViolationException::class);

        $this->connection()->executeStatement('DELETE FROM project WHERE id = 1');
    }

    public function testUntrustedHostIsRejectedAndNothingIsStored(): void
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'attacker.example'];

        $this->client->request('POST', '/api/projects/1/issues', [], [], $server, '{"title": "Fix login"}');
        self::assertResponseStatusCodeSame(400);
        self::assertSame([], $this->storedRows());

        $this->client->request('GET', '/api/projects/1/issues', [], [], ['HTTP_HOST' => 'attacker.example']);
        self::assertResponseStatusCodeSame(400);
    }

    public function testOtherOriginIsNotGrantedAccess(): void
    {
        $origin = ['HTTP_ORIGIN' => 'http://attacker.example'];

        $this->client->request('GET', '/api/projects/1/issues', [], [], $origin);
        self::assertResponseStatusCodeSame(200);
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));

        $this->client->request('POST', '/api/projects/1/issues', [], [], $origin + ['CONTENT_TYPE' => 'application/json'], '{"title": "Fix login"}');
        self::assertResponseStatusCodeSame(201);
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));
    }

    /** AC-3: identifiers survive a rename, and the old name gets another prefix. */
    public function testRenamedProjectKeepsItsIdentifiers(): void
    {
        $this->create('1', 'Write docs');
        $this->create('1', 'Fix login');

        $this->client->request('PATCH', '/api/projects/1', [], [], ['CONTENT_TYPE' => 'application/json'], '{"name": "News"}');
        self::assertSame(['project' => ['id' => 1, 'name' => 'News']], $this->json());
        $this->create('1', 'Later');

        $this->list('1');
        self::assertSame(['AL-3', 'AL-2', 'AL-1'], array_column($this->json()['issues'], 'identifier'));

        $this->client->request('POST', '/api/projects', [], [], ['CONTENT_TYPE' => 'application/json'], '{"name": "Alpha"}');
        self::assertResponseStatusCodeSame(201);
        $this->create('3', 'First');
        self::assertSame('AL2-1', $this->json()['issue']['identifier']);
    }

    public function testEachProjectNumbersItsOwnIssues(): void
    {
        $this->create('1', 'A');
        $this->create('2', 'B');

        self::assertSame('BE-1', $this->json()['issue']['identifier']);
        self::assertSame(2, $this->json()['issue']['id']);
    }

    /** AC-3: newest first is highest number first, whatever the ids say. */
    public function testIssuesAreListedHighestNumberFirst(): void
    {
        $this->create('1', 'A');
        $this->create('1', 'B');
        $this->connection()->executeStatement('UPDATE issue SET number = 10 WHERE id = 1');

        $this->list('1');

        self::assertSame(['A', 'B'], array_column($this->json()['issues'], 'title'));
    }

    /** AC-3: after a rejected create the next number is still higher. */
    public function testNumberAfterARejectedCreateIsHigherThanEveryEarlierOne(): void
    {
        $this->create('1', 'A');
        $this->create('1', ' ');
        self::assertResponseStatusCodeSame(422);

        $this->create('1', 'B');

        self::assertGreaterThan(1, (int) substr($this->json()['issue']['identifier'], 3));
    }

    /** AC-3: a create that fails while saving stores nothing. */
    public function testNumberAfterACreateThatCouldNotBeSavedIsHigherThanEveryEarlierOne(): void
    {
        $this->create('1', 'A');
        $this->connection()->executeStatement("ALTER TABLE issue ADD CONSTRAINT refuse_for_test CHECK (title <> 'refused')");
        try {
            $this->assertRejected(
                503,
                ['error' => ['code' => 'unavailable', 'message' => 'Could not save the issue. Try again.']],
                fn () => $this->create('1', 'refused'),
            );
        } finally {
            $this->connection()->executeStatement('ALTER TABLE issue DROP CONSTRAINT refuse_for_test');
        }

        $this->create('1', 'B');

        self::assertResponseStatusCodeSame(201);
        self::assertGreaterThan(1, (int) substr($this->json()['issue']['identifier'], 3));
    }

    /** @return iterable<string, array{string}> */
    public static function types(): iterable
    {
        yield 'epic' => ['epic'];
        yield 'story' => ['story'];
        yield 'task' => ['task'];
        yield 'bug' => ['bug'];
    }

    #[DataProvider('types')]
    public function testIssueIsCreatedWithItsTypeAndDescription(string $type): void
    {
        $this->send('1', json_encode(['title' => 'Fix login', 'type' => $type, 'description' => "One\nTwo"], JSON_THROW_ON_ERROR));

        self::assertResponseStatusCodeSame(201);
        $issue = ['id' => 1, 'title' => 'Fix login', 'identifier' => 'AL-1', 'type' => $type, 'description' => "One\nTwo"];
        self::assertSame(['issue' => $issue], $this->json());
        $this->list('1');
        self::assertSame([$issue], $this->json()['issues']);
    }

    /** @return iterable<string, array{string, ?string}> entered and stored */
    public static function descriptions(): iterable
    {
        yield 'kept as entered' => ["  - a\n\n\tb  \n", "  - a\n\n\tb  \n"];
        yield 'line endings unified' => ["a\r\nb\rc", "a\nb\nc"];
        yield 'empty' => ['', null];
        yield 'only whitespace' => [" \r\n\t", null];
        yield '10,000 characters' => [str_repeat("\u{00E9}", 10000), str_repeat("\u{00E9}", 10000)];
        yield 'markup' => ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'];
        yield 'SQL fragment' => ["'); DROP TABLE issue;--", "'); DROP TABLE issue;--"];
    }

    /** AC-8 */
    #[DataProvider('descriptions')]
    public function testDescriptionIsStoredByTheRules(string $entered, ?string $stored): void
    {
        $this->send('1', json_encode(['title' => 'Fix login', 'description' => $entered], JSON_THROW_ON_ERROR));

        self::assertResponseStatusCodeSame(201);
        self::assertSame($stored, $this->json()['issue']['description']);
        self::assertSame([$stored], array_column($this->storedRows(), 'description'));
    }

    /** @return iterable<string, array{array<string, string>, array<string, mixed>}> */
    public static function rejectedValues(): iterable
    {
        yield 'another type' => [['title' => 'T', 'type' => 'feature'], self::TYPE_UNKNOWN];
        yield 'type with a capital' => [['title' => 'T', 'type' => 'Task'], self::TYPE_UNKNOWN];
        yield '10,001 characters' => [['title' => 'T', 'description' => str_repeat('a', 10001)], self::DESCRIPTION_TOO_LONG];
        yield 'title first' => [['title' => ' ', 'type' => 'feature', 'description' => str_repeat('a', 10001)], self::TITLE_REQUIRED];
        yield 'long title first' => [['title' => str_repeat('a', 256), 'type' => 'feature'], self::TITLE_TOO_LONG];
        yield 'type before description' => [['title' => 'T', 'type' => 'feature', 'description' => str_repeat('a', 10001)], self::TYPE_UNKNOWN];
    }

    /**
     * AC-12
     *
     * @param array<string, string> $values
     * @param array<string, mixed>  $body
     */
    #[DataProvider('rejectedValues')]
    public function testRejectedValueStoresNothing(array $values, array $body): void
    {
        $this->assertRejected(422, $body, fn () => $this->send('1', json_encode($values, JSON_THROW_ON_ERROR)));
    }

    public function testValuesAreValidatedBeforeTheProjectIsLookedUp(): void
    {
        $this->assertRejected(422, self::TYPE_UNKNOWN, fn () => $this->send('3', '{"title": "T", "type": "feature"}'));
    }

    /** @return iterable<string, array{string}> */
    public static function fieldsThatAreNotText(): iterable
    {
        yield 'type is a number' => ['{"title": "T", "type": 5}'];
        yield 'type is null' => ['{"title": "T", "type": null}'];
        yield 'type with U+0000' => ['{"title": "T", "type": "task\u0000"}'];
        yield 'description is a list' => ['{"title": "T", "description": ["a"]}'];
        yield 'description is null' => ['{"title": "T", "description": null}'];
        yield 'description with U+0000' => ['{"title": "T", "description": "a\u0000b"}'];
    }

    /** AC-12 */
    #[DataProvider('fieldsThatAreNotText')]
    public function testFieldThatIsNotTextIsRejected(string $body): void
    {
        $this->assertRejected(400, self::INVALID_FIELDS, fn () => $this->send('1', $body));
    }

    public function testClientCannotChooseTheIdentifier(): void
    {
        $this->send('1', '{"title": "T", "identifier": "ZZ-9", "number": 9, "id": 99}');

        self::assertResponseStatusCodeSame(201);
        self::assertSame(1, $this->json()['issue']['id']);
        self::assertSame('AL-1', $this->json()['issue']['identifier']);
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
        $before = [$this->storedProjects(), $this->storedRows()];

        $request();

        self::assertResponseStatusCodeSame($status);
        self::assertSame($body, $this->json());
        foreach (['SQLSTATE', 'Exception', 'Doctrine', '#0', '/app/', 'vendor/'] as $fragment) {
            self::assertStringNotContainsString($fragment, (string) $this->client->getResponse()->getContent());
        }
        self::assertSame($before, [$this->storedProjects(), $this->storedRows()]);
    }

    private function create(string $id, string $title): void
    {
        $this->send($id, json_encode(['title' => $title], JSON_THROW_ON_ERROR));
    }

    private function send(string $id, string $body): void
    {
        $this->client->request('POST', "/api/projects/$id/issues", [], [], ['CONTENT_TYPE' => 'application/json'], $body);
    }

    private function list(string $id): void
    {
        $this->client->request('GET', "/api/projects/$id/issues");
    }

    /** @return array<string, mixed> */
    private function json(): array
    {
        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return list<array<string, mixed>> */
    private function storedRows(): array
    {
        return $this->connection()->fetchAllAssociative('SELECT id, project_id, title, number, type, description FROM issue ORDER BY id');
    }

    /** @return list<string> */
    private function storedProjects(): array
    {
        return $this->connection()->fetchFirstColumn('SELECT name FROM project ORDER BY id');
    }

    private function connection(): Connection
    {
        return static::getContainer()->get(Connection::class);
    }
}
