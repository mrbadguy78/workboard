<?php

// Handles one API request in its own process, so that ConcurrentCreateTest can
// run several at once. Arguments: method, path, body. Prints the answer as
// {"status": ..., "body": ...}.

use App\Kernel;
use Symfony\Component\HttpFoundation\Request;

$_SERVER['APP_ENV'] = $_ENV['APP_ENV'] = 'test';
$_SERVER['SHELL_VERBOSITY'] = $_ENV['SHELL_VERBOSITY'] = '-1';

require dirname(__DIR__).'/bootstrap.php';

[, $method, $path, $body] = $argv;

$kernel = new Kernel('test', (bool) $_SERVER['APP_DEBUG']);
$response = $kernel->handle(Request::create($path, $method, server: ['CONTENT_TYPE' => 'application/json'], content: $body));

echo json_encode(
    ['status' => $response->getStatusCode(), 'body' => json_decode((string) $response->getContent())],
    JSON_THROW_ON_ERROR,
);
