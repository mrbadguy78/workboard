<?php

namespace App\Tests\Controller;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class ProjectApiTest extends WebTestCase
{
    private const NAME_REQUIRED = [
        'error' => ['code' => 'name_required', 'message' => 'Enter a project name.'],
    ];
    private const NAME_TAKEN = [
        'error' => ['code' => 'name_taken', 'message' => 'A project with this name already exists.'],
    ];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->connection()->executeStatement('TRUNCATE TABLE issue, project RESTART IDENTITY');
    }

    public function testListIsEmptyWhenNothingIsStored(): void
    {
        $this->client->request('GET', '/api/projects');

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['projects' => []], $this->json());
        self::assertStringStartsWith('application/json', $this->client->getResponse()->headers->get('Content-Type'));
    }

    public function testCreatedProjectIsReturnedAndListed(): void
    {
        $this->post('Alpha');

        self::assertResponseStatusCodeSame(201);
        self::assertSame(['project' => ['id' => 1, 'name' => 'Alpha']], $this->json());

        $this->client->request('GET', '/api/projects');
        self::assertSame(['projects' => [['id' => 1, 'name' => 'Alpha', 'issueCount' => 0]]], $this->json());
    }

    /**
     * AC-15: the list carries each project's issue count, as an integer:
     * 0, 1 and 2 issues, also in a new request after a reboot.
     */
    public function testListCarriesTheIssueCountOfEachProject(): void
    {
        $this->post('Empty');
        $this->post('One');
        $this->post('Two');
        $this->postIssue(2, 'First');
        $this->postIssue(3, 'First');
        $this->postIssue(3, 'Second');

        $expected = [
            'projects' => [
                ['id' => 3, 'name' => 'Two', 'issueCount' => 2],
                ['id' => 2, 'name' => 'One', 'issueCount' => 1],
                ['id' => 1, 'name' => 'Empty', 'issueCount' => 0],
            ],
        ];
        $this->client->request('GET', '/api/projects');
        self::assertSame($expected, $this->json());

        self::ensureKernelShutdown();
        $client = static::createClient();
        $client->request('GET', '/api/projects');
        self::assertSame(
            $expected,
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
    }

    /** @return iterable<string, array{int}> */
    public static function projectCounts(): iterable
    {
        yield 'one project' => [1];
        yield 'five projects' => [5];
    }

    /** AC-15: the list costs one database query, whatever the number of projects. */
    #[DataProvider('projectCounts')]
    public function testListReadsTheProjectsAndTheirCountsWithOneQuery(int $projects): void
    {
        for ($id = 1; $id <= $projects; ++$id) {
            $this->post("Project $id");
            $this->postIssue($id, 'An issue');
        }

        $this->client->request('GET', '/api/projects');

        self::assertResponseStatusCodeSame(200);
        self::assertCount($projects, $this->json()['projects']);
        $holder = static::getContainer()->get('doctrine.debug_data_holder');
        self::assertCount(1, $holder->getData()['default'] ?? []);
    }

    public function testNewAndRenamedProjectsKeepTheirAnswersWithoutACount(): void
    {
        $this->post('Alpha');
        self::assertSame(['project' => ['id' => 1, 'name' => 'Alpha']], $this->json());

        $this->client->request(
            'PATCH',
            '/api/projects/1',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            '{"name": "Beta"}',
        );
        self::assertSame(['project' => ['id' => 1, 'name' => 'Beta']], $this->json());
    }

    /** @return iterable<string, array{string, string}> */
    public static function trimmedNames(): iterable
    {
        yield 'spaces around' => ['  Alpha  ', 'Alpha'];
        yield 'tab and newline around' => ["\tAlpha\n", 'Alpha'];
        yield 'inner space kept' => ['Alpha Beta', 'Alpha Beta'];
        yield 'inner double space kept' => [' Alpha  Beta ', 'Alpha  Beta'];
        yield 'no-break space and ideographic space around' => ["\u{00A0}Alpha\u{3000}", 'Alpha'];
    }

    #[DataProvider('trimmedNames')]
    public function testNameIsStoredTrimmed(string $input, string $stored): void
    {
        $this->post($input);

        self::assertResponseStatusCodeSame(201);
        self::assertSame($stored, $this->json()['project']['name']);
        self::assertSame([$stored], $this->storedNames());
    }

    /** @return iterable<string, array{string}> */
    public static function blankNames(): iterable
    {
        yield 'empty' => [''];
        yield 'spaces' => ['   '];
        yield 'tab and newline' => ["\t\n"];
        yield 'no-break space' => ["\u{00A0}"];
    }

    #[DataProvider('blankNames')]
    public function testBlankNameIsRejectedAndNothingIsCreated(string $input): void
    {
        $this->post('Alpha');
        $this->post($input);

        self::assertResponseStatusCodeSame(422);
        self::assertSame(self::NAME_REQUIRED, $this->json());
        self::assertSame(['Alpha'], $this->storedNames());
    }

    /** @return iterable<string, array{string}> */
    public static function duplicateNames(): iterable
    {
        yield 'same' => ['Alpha'];
        yield 'lower case' => ['alpha'];
        yield 'upper case with spaces' => [' ALPHA '];
    }

    #[DataProvider('duplicateNames')]
    public function testDuplicateNameIsRejectedIgnoringCase(string $input): void
    {
        $this->post('Alpha');
        $this->post($input);

        self::assertResponseStatusCodeSame(409);
        self::assertSame(self::NAME_TAKEN, $this->json());
        self::assertSame(['Alpha'], $this->storedNames());
    }

    /** @return iterable<string, array{string}> */
    public static function distinctNames(): iterable
    {
        yield 'longer' => ['Alpha2'];
        yield 'shorter' => ['Alph'];
    }

    #[DataProvider('distinctNames')]
    public function testDistinctNameIsCreated(string $input): void
    {
        $this->post('Alpha');
        $this->post($input);

        self::assertResponseStatusCodeSame(201);
        self::assertSame($input, $this->json()['project']['name']);
        self::assertCount(2, $this->storedNames());
    }

    public function testNonEnglishCaseVariantIsADuplicate(): void
    {
        $this->post('Ärger');
        $this->post('ärger');

        self::assertResponseStatusCodeSame(409);
        self::assertSame(['Ärger'], $this->storedNames());
    }

    public function testVeryLongNamesAreAcceptedAndStillUnique(): void
    {
        $name = str_repeat('x', 5000);

        $this->post($name);
        self::assertResponseStatusCodeSame(201);

        $this->post(strtoupper($name));
        self::assertResponseStatusCodeSame(409);
    }

    public function testProjectsAreListedNewestFirstInANewRequestAfterReboot(): void
    {
        $this->post('Alpha');
        $this->post('Beta');

        self::ensureKernelShutdown();
        $client = static::createClient();
        $client->request('GET', '/api/projects');

        $body = json_decode($client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame(
            ['projects' => [
                ['id' => 2, 'name' => 'Beta', 'issueCount' => 0],
                ['id' => 1, 'name' => 'Alpha', 'issueCount' => 0],
            ]],
            $body,
        );
    }

    public function testMarkupRoundTripsExactly(): void
    {
        $markup = '<script>alert(1)</script>';

        $this->post($markup);
        self::assertResponseStatusCodeSame(201);
        self::assertSame($markup, $this->json()['project']['name']);

        $this->client->request('GET', '/api/projects');
        self::assertSame([$markup], array_column($this->json()['projects'], 'name'));
    }

    public function testQuotesAndSqlFragmentsAreStoredAsPlainText(): void
    {
        $name = "Robert'); DROP TABLE project;--";

        $this->post($name);

        self::assertResponseStatusCodeSame(201);
        self::assertSame([$name], $this->storedNames());
    }

    public function testDatabaseRejectsADuplicateKeyWhateverTheApplicationDoes(): void
    {
        $this->post('Alpha');
        $key = (string) $this->connection()->fetchOne('SELECT name_key FROM project');

        $this->expectException(UniqueConstraintViolationException::class);

        $this->connection()->executeStatement(
            'INSERT INTO project (name, name_key, prefix) VALUES (:name, :key, :prefix)',
            ['name' => 'Other', 'key' => $key, 'prefix' => 'ZZ'],
        );
    }

    /** @return iterable<string, array{string, string}> */
    public static function firstIdentifiers(): iterable
    {
        yield 'two words' => ['Feed reader', 'FR-1'];
        yield 'one word' => ['Workboard', 'WO-1'];
        yield 'hyphen' => ['Mobile-app', 'MA-1'];
        yield 'apostrophe' => ["Bob's App", 'BA-1'];
        yield 'digit' => ['7', '7-1'];
        yield 'accent' => ['Élan vital', 'ÉV-1'];
        yield 'another script' => ['日本語', '日本-1'];
        yield 'emoji' => ['🚀', 'P-1'];
    }

    /** AC-2 */
    #[DataProvider('firstIdentifiers')]
    public function testFirstIssueOfANewProjectCarriesItsPrefix(string $name, string $identifier): void
    {
        $this->post($name);
        $this->postIssue(1, 'First');

        self::assertSame($identifier, $this->json()['issue']['identifier'] ?? null);
    }

    /** AC-2 */
    public function testTakenPrefixesGetTheNextFreeNumber(): void
    {
        $this->post('Feed reader');
        $this->post('Fast rail');
        $this->post('Free range');
        self::assertSame(['project' => ['id' => 3, 'name' => 'Free range']], $this->json());

        $this->postIssue(3, 'First');

        self::assertSame('FR3-1', $this->json()['issue']['identifier'] ?? null);
    }

    /** @return iterable<string, array{string}> */
    public static function malformedBodies(): iterable
    {
        yield 'not json' => ['not json'];
        yield 'empty body' => [''];
        yield 'empty list' => ['[]'];
        yield 'list of names' => ['["Alpha"]'];
        yield 'scalar' => ['"Alpha"'];
        yield 'empty object' => ['{}'];
        yield 'number name' => ['{"name": 5}'];
        yield 'null name' => ['{"name": null}'];
        yield 'array name' => ['{"name": ["Alpha"]}'];
        yield 'NUL in name' => ['{"name": "a\u0000b"}'];
        yield 'lone surrogate' => ['{"name": "\ud800"}'];
    }

    #[DataProvider('malformedBodies')]
    public function testMalformedBodyIsRejectedAndNothingIsStored(string $body): void
    {
        $this->client->request('POST', '/api/projects', [], [], ['CONTENT_TYPE' => 'application/json'], $body);

        self::assertResponseStatusCodeSame(400);
        self::assertSame('invalid_request', $this->json()['error']['code']);
        self::assertSame([], $this->storedNames());
    }

    public function testJsonContentTypeWithCharsetIsAccepted(): void
    {
        $this->client->request(
            'POST',
            '/api/projects',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json; charset=utf-8'],
            '{"name": "Alpha"}',
        );

        self::assertResponseStatusCodeSame(201);
    }

    /** @return iterable<string, array{?string}> */
    public static function otherContentTypes(): iterable
    {
        yield 'plain text' => ['text/plain'];
        yield 'form' => ['application/x-www-form-urlencoded'];
        yield 'none' => [null];
    }

    #[DataProvider('otherContentTypes')]
    public function testOtherContentTypeIsRejectedAndNothingIsStored(?string $contentType): void
    {
        $server = null === $contentType ? [] : ['CONTENT_TYPE' => $contentType];
        $this->client->request('POST', '/api/projects', [], [], $server, '{"name": "Alpha"}');

        self::assertResponseStatusCodeSame(415);
        self::assertSame('unsupported_media_type', $this->json()['error']['code']);
        self::assertSame([], $this->storedNames());
    }

    public function testResponsesCarryNoCorsHeaders(): void
    {
        $this->client->request('GET', '/api/projects', [], [], ['HTTP_ORIGIN' => 'http://attacker.example']);

        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));
    }

    public function testUntrustedHostIsRejectedAndNothingIsStored(): void
    {
        $this->client->request(
            'POST',
            '/api/projects',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'attacker.example'],
            '{"name": "Alpha"}',
        );

        self::assertResponseStatusCodeSame(400);
        self::assertSame([], $this->storedNames());
    }

    public function testLoopbackAddressHostIsTrusted(): void
    {
        $this->client->request('GET', '/api/projects', [], [], ['HTTP_HOST' => '127.0.0.1:8080']);

        self::assertResponseStatusCodeSame(200);
    }

    public function testUnknownApiPathAnswersWithAFixedJsonError(): void
    {
        $this->client->request('GET', '/api/nothing-here');

        self::assertResponseStatusCodeSame(404);
        self::assertSame('error', $this->json()['error']['code']);
        self::assertStringNotContainsString('nothing-here', (string) $this->client->getResponse()->getContent());
    }

    private function post(string $name): void
    {
        $this->client->request(
            'POST',
            '/api/projects',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            json_encode(['name' => $name], JSON_THROW_ON_ERROR),
        );
    }

    private function postIssue(int $projectId, string $title): void
    {
        $this->client->request(
            'POST',
            "/api/projects/$projectId/issues",
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            json_encode(['title' => $title], JSON_THROW_ON_ERROR),
        );
    }

    /** @return array<string, mixed> */
    private function json(): array
    {
        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return list<string> */
    private function storedNames(): array
    {
        return $this->connection()->fetchFirstColumn('SELECT name FROM project ORDER BY id');
    }

    private function connection(): Connection
    {
        return static::getContainer()->get(Connection::class);
    }
}
