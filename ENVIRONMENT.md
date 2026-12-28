# Environment

Everything runs in Docker Compose. There is no host PHP and no Makefile.

## Host tools

The kit tools need Python 3.10+ with PyYAML, from the ignored venv in the main
checkout. Activate it before starting the agent session, also for work in
worktrees:

    source <main checkout>/.venv/bin/activate

## Dependencies in a fresh checkout or worktree

`vendor/`, `node_modules/` and `public/build/` are ignored, so every new
worktree installs its own from the lock files. Run these from its root, once,
and again after a lock file changes:

    docker compose run --rm -T php composer install --no-interaction
    docker compose run --rm -T node npm ci --no-fund
    docker compose run --rm -T php bin/console doctrine:database:create --env=test --if-not-exists
    docker compose run --rm -T php bin/console doctrine:migrations:migrate --env=test --no-interaction --allow-no-migration

Each worktree directory is its own Compose project with its own database.
Rerun the last command after adding a migration. Before removing a worktree:

    docker compose down -v

## Run the app (main checkout)

    docker compose run --rm -T node node_modules/.bin/vite build
    docker compose up -d --wait

Page: http://127.0.0.1:8080/ . Health: http://127.0.0.1:8080/health .
Set `APP_PORT` to use another port. After adding a migration:
`docker compose exec php bin/console doctrine:migrations:migrate`.

## Tests

Agents run only the ticket's selectors, through
`.agentic-kit/tools/runtests.py` (runners in `.agentic-kit/policy.json`):

| Runner | Selector `file` |
|---|---|
| `phpunit` | `tests/.../SomethingTest.php` |
| `vitest` | `assets/.../something.test.ts(x)` |

Frontend type check: `docker compose run --rm -T node node_modules/.bin/tsc --noEmit`.
CI (`backend`, `frontend`) runs the full suites, type check and build.
