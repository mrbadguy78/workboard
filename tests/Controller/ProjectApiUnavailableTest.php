<?php

namespace App\Tests\Controller;

use App\EventListener\ApiExceptionListener;
use Doctrine\DBAL\Exception\InvalidArgumentException as DbalException;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;

final class ProjectApiUnavailableTest extends WebTestCase
{
    private const INTERNAL_DETAIL = 'SQLSTATE[08006] SELECT * FROM project in /app/src/leak-marker.php';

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

    #[DataProvider('unreachableDatabases')]
    public function testRenameAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request(
            'PATCH',
            '/api/projects/1',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            '{"name": "Gamma"}',
        );

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not rename the project. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    #[DataProvider('unreachableDatabases')]
    public function testDeleteAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request('DELETE', '/api/projects/1');

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not delete the project. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    #[DataProvider('unreachableDatabases')]
    public function testIssueListAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request('GET', '/api/projects/1/issues');

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not load the issues. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    #[DataProvider('unreachableDatabases')]
    public function testIssueCreateAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request(
            'POST',
            '/api/projects/1/issues',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            '{"title": "Fix login"}',
        );

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not save the issue. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    #[DataProvider('unreachableDatabases')]
    public function testIssueEditAnswersWithAFixedUnavailableError(string $url): void
    {
        $client = $this->clientWithDatabase($url);
        $client->request(
            'PATCH',
            '/api/projects/1/issues/1',
            [],
            [],
            ['CONTENT_TYPE' => 'application/json'],
            '{"title": "Fix login"}',
        );

        self::assertResponseStatusCodeSame(503);
        self::assertSame(
            ['error' => ['code' => 'unavailable', 'message' => 'Could not save the issue. Try again.']],
            json_decode((string) $client->getResponse()->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $client->getResponse()->getContent());
    }

    /**
     * The controller answers its own database failures, so the listener's
     * fallbacks are driven directly: no request above reaches them.
     *
     * @return iterable<string, array{\Throwable, int, string, string}>
     */
    public static function escapedExceptions(): iterable
    {
        yield 'database failure' => [new DbalException(self::INTERNAL_DETAIL), 503, 'unavailable', 'The service is unavailable. Try again.'];
        yield 'any other failure' => [new \RuntimeException(self::INTERNAL_DETAIL), 500, 'error', 'Something went wrong. Try again.'];
    }

    #[DataProvider('escapedExceptions')]
    public function testEscapedExceptionUnderApiAnswersWithAFixedJsonError(\Throwable $throwable, int $status, string $code, string $message): void
    {
        $event = $this->exceptionEvent('/api/projects', $throwable);

        (new ApiExceptionListener())($event);

        $response = $event->getResponse();
        self::assertNotNull($response);
        self::assertSame($status, $response->getStatusCode());
        self::assertSame(
            ['error' => ['code' => $code, 'message' => $message]],
            json_decode((string) $response->getContent(), true, 512, JSON_THROW_ON_ERROR),
        );
        $this->assertNothingInternalLeaks((string) $response->getContent());
        self::assertStringNotContainsString('leak-marker', (string) $response->getContent());
    }

    /** @return iterable<string, array{string}> */
    public static function pathsOutsideApi(): iterable
    {
        yield 'the page' => ['/'];
        yield 'a path that only shares the first letters' => ['/apis'];
    }

    #[DataProvider('pathsOutsideApi')]
    public function testExceptionOutsideApiIsLeftUntouched(string $path): void
    {
        $throwable = new \RuntimeException(self::INTERNAL_DETAIL);
        $event = $this->exceptionEvent($path, $throwable);

        (new ApiExceptionListener())($event);

        self::assertNull($event->getResponse());
        self::assertSame($throwable, $event->getThrowable());
    }

    private function exceptionEvent(string $path, \Throwable $throwable): ExceptionEvent
    {
        return new ExceptionEvent(
            $this->createStub(HttpKernelInterface::class),
            Request::create($path),
            HttpKernelInterface::MAIN_REQUEST,
            $throwable,
        );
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
