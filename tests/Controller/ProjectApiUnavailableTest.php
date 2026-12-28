<?php

namespace App\Tests\Controller;

use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class ProjectApiUnavailableTest extends WebTestCase
{
    private ?string $originalEnv = null;
    private ?string $originalServer = null;

    protected function setUp(): void
    {
        $this->originalEnv = $_ENV['DATABASE_URL'] ?? null;
        $this->originalServer = $_SERVER['DATABASE_URL'] ?? null;
    }

    protected function tearDown(): void
    {
        $this->restore($_ENV, $this->originalEnv);
        $this->restore($_SERVER, $this->originalServer);
        parent::tearDown();
    }

    /** @return iterable<string, array{string}> */
    public static function unreachableDatabases(): iterable
    {
        // Port 1 on loopback refuses connections at once. Without a server
        // version the failure happens while the connection is built.
        yield 'known server version' => ['postgresql://app@127.0.0.1:1/app?serverVersion=16&charset=utf8'];
        yield 'unknown server version' => ['postgresql://app@127.0.0.1:1/app?charset=utf8'];
    }

    #[DataProvider('unreachableDatabases')]
    public function testListAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request('GET', '/api/projects');

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not load the projects. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    #[DataProvider('unreachableDatabases')]
    public function testCreateAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request(
            'POST',
            '/api/projects',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            '{"name": "Alpha"}',
        );

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not save the project. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    private function clientWithDatabase(string $url): \Symfony\Bundle\FrameworkBundle\KernelBrowser
    {
        $_ENV['DATABASE_URL'] = $url;
        $_SERVER['DATABASE_URL'] = $url;

        return static::createClient();
    }

    private function assertNothingInternalLeaks(string $body): void
    {
        foreach (['SQLSTATE', 'Exception', 'Doctrine', '#0', '/app/', 'vendor/', '127.0.0.1', 'app_test'] as $fragment) {
            self::assertStringNotContainsString($fragment, $body);
        }
    }

    /** @param array<string, mixed> $target */
    private function restore(array &$target, ?string $value): void
    {
        if (null === $value) {
            unset($target['DATABASE_URL']);
        } else {
            $target['DATABASE_URL'] = $value;
        }
    }
}
