<?php

namespace App\Tests\Controller;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Rename and delete through HTTP. Alpha has id 1, Beta id 2. */
final class ProjectActionsApiTest extends WebTestCase
{
    private const NOT_FOUND = [
        'error' => ['code' => 'not_found', 'message' => 'The project does not exist.'],
    ];
    private const NAME_REQUIRED = [
        'error' => ['code' => 'name_required', 'message' => 'Enter a project name.'],
    ];
    private const NAME_TAKEN = [
        'error' => ['code' => 'name_taken', 'message' => 'A project with this name already exists.'],
    ];
    private const UNSUPPORTED = [
        'error' => ['code' => 'unsupported_media_type', 'message' => 'Send the request as application/json.'],
    ];
    private const INVALID = [
        'error' => ['code' => 'invalid_request', 'message' => 'The request body must be a JSON object with a text "name".'],
    ];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->connection()->executeStatement('TRUNCATE TABLE issue, project RESTART IDENTITY');
        $this->create('Alpha');
        $this->create('Beta');
    }

    /** @return iterable<string, array{string, string}> */
    public static function acceptedNames(): iterable
    {
        yield 'trimmed' => ['  Gamma ', 'Gamma'];
        yield 'upper case of the same name' => ['ALPHA', 'ALPHA'];
        yield 'lower case with spaces' => [' alpha ', 'alpha'];
        yield 'unchanged' => ['Alpha', 'Alpha'];
    }

    #[DataProvider('acceptedNames')]
    public function testRenameStoresTheTrimmedNameInTheSamePosition(string $input, string $stored): void
    {
        $beta = $this->storedRows()[1];

        $this->rename('1', $input);

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['project' => ['id' => 1, 'name' => $stored]], $this->json());
        self::assertSame($beta, $this->storedRows()[1]);
        self::assertSame(hash('sha256', strtolower($stored)), $this->storedRows()[0]['name_key']);
        self::assertSame(['Beta', $stored], $this->listedNames());
    }

    /** @return iterable<string, array{string}> */
    public static function blankNames(): iterable
    {
        yield 'empty' => [''];
        yield 'spaces and tab' => [" \t "];
    }

    #[DataProvider('blankNames')]
    public function testBlankRenameIsRejectedAndNothingChanges(string $input): void
    {
        $this->assertRejected(422, self::NAME_REQUIRED, fn () => $this->rename('1', $input));
    }

    /** @return iterable<string, array{string}> */
    public static function takenNames(): iterable
    {
        yield 'lower case' => ['beta'];
        yield 'upper case with spaces' => [' BETA '];
    }

    #[DataProvider('takenNames')]
    public function testRenameToATakenNameIsRejectedAndNothingChanges(string $input): void
    {
        $this->assertRejected(409, self::NAME_TAKEN, fn () => $this->rename('1', $input));
    }

    public function testRenameFreesTheOldName(): void
    {
        $this->rename('1', 'Gamma');

        $this->create('alpha');

        self::assertSame(['alpha', 'Beta', 'Gamma'], $this->listedNames());
    }

    /** @return iterable<string, array{?string}> */
    public static function otherContentTypes(): iterable
    {
        yield 'plain text' => ['text/plain'];
        yield 'form' => ['application/x-www-form-urlencoded'];
        yield 'none' => [null];
    }

    #[DataProvider('otherContentTypes')]
    public function testRenameWithAnotherContentTypeIsRejected(?string $contentType): void
    {
        $this->assertRejected(415, self::UNSUPPORTED, fn () => $this->patch('1', '{"name": "Gamma"}', $contentType));
    }

    /** @return iterable<string, array{string}> */
    public static function malformedBodies(): iterable
    {
        yield 'not json' => ['not json'];
        yield 'empty body' => [''];
        yield 'list of names' => ['["Gamma"]'];
        yield 'scalar' => ['"Gamma"'];
        yield 'empty object' => ['{}'];
        yield 'number name' => ['{"name": 5}'];
        yield 'null name' => ['{"name": null}'];
        yield 'NUL in name' => ['{"name": "a\u0000b"}'];
        yield 'lone surrogate' => ['{"name": "\ud800"}'];
    }

    #[DataProvider('malformedBodies')]
    public function testRenameWithAMalformedBodyIsRejected(string $body): void
    {
        $this->assertRejected(400, self::INVALID, fn () => $this->patch('1', $body));
    }

    public function testRenameChecksMediaTypeThenBodyThenIdentifierThenName(): void
    {
        $this->assertRejected(415, self::UNSUPPORTED, fn () => $this->patch('999', 'not json', 'text/plain'));
        $this->assertRejected(400, self::INVALID, fn () => $this->patch('999', 'not json'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->rename('999', ''));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->rename('999', 'Beta'));
    }

    /** @return iterable<string, array{string}> */
    public static function unknownIdentifiers(): iterable
    {
        yield 'not stored' => ['999'];
        yield 'largest column value' => ['2147483647'];
        yield 'one past the column' => ['2147483648'];
        yield 'twenty digits' => ['99999999999999999999'];
        yield 'zero' => ['0'];
        yield 'negative' => ['-1'];
        yield 'text' => ['abc'];
        yield 'leading zero' => ['01'];
        yield 'leading plus' => ['+1'];
        yield 'decimal' => ['1.0'];
        yield 'trailing space' => ['1%20'];
        yield 'trailing newline' => ['1%0A'];
    }

    #[DataProvider('unknownIdentifiers')]
    public function testUnknownIdentifierIsNotFound(string $id): void
    {
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->rename($id, 'Gamma'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->client->request('DELETE', '/api/projects/'.$id));
    }

    public function testDeleteRemovesTheProjectAndFreesItsName(): void
    {
        $beta = $this->storedRows()[1];

        $this->client->request('DELETE', '/api/projects/1');

        self::assertResponseStatusCodeSame(204);
        self::assertSame('', $this->client->getResponse()->getContent());
        self::assertSame([$beta], $this->storedRows());
        self::assertSame(['Beta'], $this->listedNames());

        $this->create('alpha');
        self::assertSame(['alpha', 'Beta'], $this->listedNames());
    }

    public function testDeletingEveryProjectLeavesAnEmptyList(): void
    {
        $this->client->request('DELETE', '/api/projects/1');
        $this->client->request('DELETE', '/api/projects/2');

        self::assertResponseStatusCodeSame(204);
        self::assertSame([], $this->listedNames());
    }

    public function testADeletedProjectIsNotFound(): void
    {
        $this->client->request('DELETE', '/api/projects/1');
        self::assertResponseStatusCodeSame(204);

        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->rename('1', 'Gamma'));
        $this->assertRejected(404, self::NOT_FOUND, fn () => $this->client->request('DELETE', '/api/projects/1'));
    }

    /** @return iterable<string, array{string, array<string, string>, array<string, string>}> */
    public static function otherMethods(): iterable
    {
        yield 'form post' => ['POST', [], ['CONTENT_TYPE' => 'application/x-www-form-urlencoded']];
        yield 'form post overriding to delete' => ['POST', ['_method' => 'DELETE'], ['CONTENT_TYPE' => 'application/x-www-form-urlencoded']];
        yield 'form post overriding to patch' => ['POST', ['_method' => 'PATCH'], ['CONTENT_TYPE' => 'application/x-www-form-urlencoded']];
        yield 'json post' => ['POST', [], ['CONTENT_TYPE' => 'application/json']];
        yield 'get' => ['GET', [], []];
        yield 'preflight' => ['OPTIONS', [], ['HTTP_ORIGIN' => 'http://attacker.example', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'DELETE']];
    }

    /**
     * @param array<string, string> $parameters
     * @param array<string, string> $server
     */
    #[DataProvider('otherMethods')]
    public function testOtherMethodsOnAProjectAddressChangeNothing(string $method, array $parameters, array $server): void
    {
        $this->assertRejected(
            405,
            ['error' => ['code' => 'error', 'message' => 'The request could not be completed.']],
            fn () => $this->client->request($method, '/api/projects/1', $parameters, [], $server),
        );
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));
    }

    public function testTheDatabaseDecidesBetweenTwoRenamesToTheSameName(): void
    {
        $this->rename('1', 'Gamma');
        self::assertResponseStatusCodeSame(200);

        $this->assertRejected(409, self::NAME_TAKEN, fn () => $this->rename('2', 'gamma'));

        $this->expectException(UniqueConstraintViolationException::class);
        $this->connection()->executeStatement(
            'UPDATE project SET name_key = (SELECT name_key FROM project WHERE id = 1) WHERE id = 2',
        );
    }

    public function testRenameAndDeleteRejectAnUntrustedHost(): void
    {
        $before = $this->storedRows();
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_HOST' => 'attacker.example'];

        $this->client->request('PATCH', '/api/projects/1', [], [], $server, '{"name": "Gamma"}');
        self::assertResponseStatusCodeSame(400);

        $this->client->request('DELETE', '/api/projects/1', [], [], $server);
        self::assertResponseStatusCodeSame(400);

        self::assertSame($before, $this->storedRows());
    }

    public function testRenameAndDeleteCarryNoCorsHeaders(): void
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => 'http://attacker.example'];

        $this->client->request('PATCH', '/api/projects/1', [], [], $server, '{"name": "Gamma"}');
        self::assertResponseStatusCodeSame(200);
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));

        $this->client->request('DELETE', '/api/projects/1', [], [], $server);
        self::assertResponseStatusCodeSame(204);
        self::assertFalse($this->client->getResponse()->headers->has('Access-Control-Allow-Origin'));
    }

    public function testRenameToMarkupRoundTripsExactly(): void
    {
        $markup = '<img src=x onerror=alert(1)>';

        $this->rename('1', $markup);

        self::assertResponseStatusCodeSame(200);
        self::assertSame($markup, $this->json()['project']['name']);
        self::assertSame(['Beta', $markup], $this->listedNames());
    }

    /**
     * A rejection answers with the fixed body, leaks nothing and leaves the
     * stored rows as they were.
     *
     * @param array<string, mixed> $body
     */
    private function assertRejected(int $status, array $body, \Closure $request): void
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

    private function create(string $name): void
    {
        $this->client->request(
            'POST',
            '/api/projects',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            json_encode(['name' => $name], JSON_THROW_ON_ERROR),
        );
        self::assertResponseStatusCodeSame(201);
    }

    private function rename(string $id, string $name): void
    {
        $this->patch($id, json_encode(['name' => $name], JSON_THROW_ON_ERROR));
    }

    private function patch(string $id, string $body, ?string $contentType = 'application/json'): void
    {
        $server = null === $contentType ? [] : ['CONTENT_TYPE' => $contentType];
        $this->client->request('PATCH', '/api/projects/'.$id, [], [], $server, $body);
    }

    /** @return list<string> */
    private function listedNames(): array
    {
        $this->client->request('GET', '/api/projects');

        return array_column($this->json()['projects'], 'name');
    }

    /** @return array<string, mixed> */
    private function json(): array
    {
        return json_decode((string) $this->client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return list<array<string, mixed>> */
    private function storedRows(): array
    {
        return $this->connection()->fetchAllAssociative('SELECT id, name, name_key FROM project ORDER BY id');
    }

    private function connection(): Connection
    {
        return static::getContainer()->get(Connection::class);
    }
}
