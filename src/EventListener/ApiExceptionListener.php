<?php

namespace App\EventListener;

use Doctrine\DBAL\Exception as DbalException;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Answers every exception that escapes under /api/ with a fixed JSON body, so
 * no message, stack trace, query or class name reaches a client, in debug mode
 * too and also when the failure happens while services are built.
 */
#[AsEventListener(event: KernelEvents::EXCEPTION)]
final class ApiExceptionListener
{
    public function __invoke(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api/')) {
            return;
        }

        $throwable = $event->getThrowable();
        if ($throwable instanceof DbalException) {
            $response = self::error(503, 'unavailable', 'The service is unavailable. Try again.');
        } elseif ($throwable instanceof HttpExceptionInterface) {
            $response = self::error($throwable->getStatusCode(), 'error', 'The request could not be completed.', $throwable->getHeaders());
        } else {
            $response = self::error(500, 'error', 'Something went wrong. Try again.');
        }

        $event->setResponse($response);
    }

    /** @param array<string, string> $headers */
    private static function error(int $status, string $code, string $message, array $headers = []): JsonResponse
    {
        return new JsonResponse(['error' => ['code' => $code, 'message' => $message]], $status, $headers);
    }
}
