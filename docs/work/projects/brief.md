# Workboard: create and list projects (brief)

Part 1 (what and why) is the approved PRD: [prd.md](prd.md), digest
`613289569c021d1a29da6da2d0cdcaae5ab1cf0dff936943ad9b9cd71b1c7d4e`. This file
holds part 2 only. Ticket: WB-1 (one Story, AC-1 to AC-10).

## Part 2: how (stage 2)

### Current state
- `src/Controller/HomeController.php`: `GET /` renders
  `templates/home.html.twig` (`<div id="root">` plus `/build/app.js`).
- `src/Controller/HealthController.php`: `GET /health`, catches
  `Doctrine\DBAL\Exception` and returns JSON 503. This is the house style for
  database failures.
- `assets/main.tsx` mounts `assets/App.tsx`, which renders
  `<main><h1>Workboard</h1></main>`. No CSS pipeline: the template loads only
  `app.js`.
- `config/packages/doctrine.yaml`: ORM attribute mapping in `src/Entity/`,
  PostgreSQL identity columns. `src/Entity/`, `src/Repository/` and
  `migrations/` hold only `.gitignore` files.
- `config/packages/framework.yaml`: no `trusted_hosts`.
- Installed: Doctrine ORM 3.8, DBAL 4.6, Symfony 7.4, PHPUnit 12.5, React 19,
  Vitest 5, Testing Library (react, dom). Not installed: symfony/validator,
  symfony/serializer, @testing-library/user-event, any browser test tool.
  PHP has `mbstring` and `intl`.
- Tests: `tests/SmokeTest.php` (WebTestCase, `GET /`),
  `assets/tests/smoke.test.tsx` (renders `App`, finds heading "Workboard").
  CI (`.github/workflows/ci.yml`) creates the test database, runs
  migrations, then the full PHPUnit and Vitest suites, `tsc` and `vite build`.

### Approach
One Story, WB-1, delivers the whole PRD as a thin vertical slice:

- **Domain**: `App\Entity\Project` (id, name, name key). Its constructor (or
  a named constructor) takes the raw input, trims it, rejects a blank result
  with a domain exception, and derives the name key. No invalid project can
  be built.
- **Persistence**: `App\Repository\ProjectRepository` (Doctrine service
  repository): all projects newest first (`id DESC`), and add. One migration
  creates the `project` table. Uniqueness: hashed, case-folded key column
  with a plain unique constraint (ADR 0001). The constraint is the only
  duplicate check; there is no read-before-insert.
- **HTTP**: `App\Controller\ProjectController`, JSON only, under
  `/api/projects`. It parses and checks the request shape, calls the entity
  and repository, and maps domain outcomes to status codes.
  `App\EventListener\ApiExceptionListener` (`kernel.exception`, paths
  starting with `/api/`) turns any exception that escapes into a generic JSON
  error, so no stack trace, query or message reaches a client even in debug
  mode or when the failure happens while services are built.
- **UI**: `App.tsx` keeps the heading and renders a projects panel
  (`assets/projects/`): a fetch wrapper that never rejects and returns tagged
  results, and a component with the form, inline feedback and the list. The
  client sends the raw field value; the server is the only place that trims
  and validates (R-9), so PHP and JavaScript whitespace rules cannot drift
  apart. The client maps error codes to the fixed texts of A-5 and never
  shows server-supplied text.
- **Host check**: `framework.trusted_hosts` allows only `localhost` and
  `127.0.0.1`, against DNS-rebinding pages that reach the local port.

Rejected alternatives:
- Unique index on `lower(name)`, `citext`, or an ICU collation: see ADR 0001.
- symfony/validator and symfony/serializer: one string field does not
  justify two new dependencies; hand-written checks are shorter.
- Twig form with full page posts: the stack is React; it would duplicate
  the page and need CSRF tokens.
- Client-side trim and blank check: duplicates server rules in a second
  language with different whitespace semantics; the server answers in one
  local round trip.
- A `created_at` column for ordering: nothing else needs it; the identity
  id increases with every insert.

### Interfaces and contracts
New public HTTP interface, consumed only by `assets/projects/`. All
responses are `application/json`. Error body:
`{"error": {"code": "<code>", "message": "<short reason>"}}`.

| Request | Response |
|---|---|
| `GET /api/projects` | 200 `{"projects": [{"id": 2, "name": "Beta"}, {"id": 1, "name": "Alpha"}]}` newest first; `[]` when none |
| `POST /api/projects`, `Content-Type: application/json`, `{"name": "  Alpha  "}` | 201 `{"project": {"id": 1, "name": "Alpha"}}` |
| same, name blank after trim | 422 `name_required`, "Enter a project name." |
| same, folded name exists | 409 `name_taken`, "A project with this name already exists." |
| body not JSON, not an object, `name` missing or not a string, or name contains U+0000 | 400 `invalid_request` |
| `Content-Type` not `application/json` | 415 `unsupported_media_type` |
| database failure (any `Doctrine\DBAL\Exception` other than the unique violation) | 503 `unavailable`, "Could not save the project. Try again." (POST) or "Could not load the projects. Try again." (GET) |
| any other escaped exception under `/api/` | its HTTP status if it is an HTTP exception, else 500; code `error`, fixed message |
| `Host` not `localhost` or `127.0.0.1` | 400 (Symfony's untrusted-host handling) |

UI texts: label "Project name", button "Create project", empty state "No
projects yet.", feedback per A-5, load failure "Could not load the projects.
Reload the page to try again.", while loading "Loading projects…".

### Data
New table `project`: `id` integer identity primary key, `name` `TEXT NOT
NULL` (trimmed, as entered otherwise), `name_key` `VARCHAR(64) NOT NULL`
with unique constraint (SHA-256 hex of `mb_convert_case(name, MB_CASE_FOLD,
'UTF-8')`). One forward migration with a working `down()`. No backfill: the
table is new. The application owns and is the only writer of the table.

### Threat model
No authentication by decision (PRD). Assets: the stored project names and
the integrity of the list. Entry points: `GET` and `POST /api/projects`,
`GET /`. Trust boundary: browser to Symfony; everything in the request body
and headers is untrusted.

| Asset / entry point | Threat | Mitigation | Covered by |
|---|---|---|---|
| `POST /api/projects` | Blank or duplicate names sent past the page | Server trims, rejects blank, unique key in the DB | AC-4, AC-5, AC-8 |
| `POST /api/projects` | Race creates two duplicates | DB unique constraint, no read-before-insert | AC-8 |
| Storage | SQL injection through the name | Doctrine ORM only, parameterised; no SQL built from input | AC-8, review |
| Page | Stored XSS through the name | React text nodes only; no `dangerouslySetInnerHTML`, no HTML built from names | AC-9 |
| Error responses | Stack traces, SQL or internal ids leaked | Controller maps DBAL errors; `/api/` exception listener returns fixed bodies; client shows only fixed texts | AC-10 |
| Local port from a hostile web page | Cross-site request forgery: a page posts to `127.0.0.1:8080` | `POST` requires `Content-Type: application/json`, which forces a CORS preflight; no CORS headers are sent, so the browser blocks it | AC-8 (415 case), WB-1 constraint |
| Local port from a hostile web page | DNS rebinding makes the page same-origin with the app | `trusted_hosts` allows only `localhost` and `127.0.0.1` | WB-1 constraint, test in `ProjectApiTest` |
| `POST /api/projects` | Malformed or huge input | `json_decode` with exceptions; shape check returns 400; NUL rejected (PostgreSQL text cannot store it); hashed key avoids index size errors on long names. Body size limited by PHP defaults (not changed) | AC-8 |

### Testing strategy
| Criterion | Level | Automated or manual | Notes |
|---|---|---|---|
| AC-1 | API functional + component | automated | `ProjectApiTest`, `projects.test.tsx` |
| AC-2 | API functional + component | automated | focus and cleared field in the component test |
| AC-3 | unit + API functional | automated | `ProjectTest` holds the examples, plus Unicode spaces (A-3) |
| AC-4 | unit + API functional + component | automated | |
| AC-5 | unit + API functional + component | automated | Ärger/ärger (A-4) in the unit test |
| AC-6 reload | API functional + component | automated | separate requests with a rebooted kernel; component lists the GET result on mount |
| AC-6 restart | — | manual: user, before merge | `docker compose down` without `-v`, `docker compose up -d --wait`, the list still holds the project. Container lifecycle cannot run inside PHPUnit |
| AC-7 structure | component | automated | label, native submit button in the same form, focus kept, live region and `aria-describedby` |
| AC-7 real keyboard and focus ring | — | manual: user, before merge | Tab, Enter, Space and visible focus in a real browser; jsdom has no keyboard default actions or rendering |
| AC-8 | API functional + DB | automated | direct requests; raw duplicate insert raises a unique violation; 400/415 shape cases; untrusted host |
| AC-9 | unit + API functional + component | automated | exact characters returned and shown; no `script` element in the DOM |
| AC-10 | API functional + component | automated | unreachable database for the API test; failing fetch for the component |

Critical journey (to confirm): "create a project, reload, see it". Covered
end to end by `tests/Controller/ProjectApiTest.php` (server and database)
and `assets/tests/projects.test.tsx` (page against the API contract). There
is no browser end-to-end runner in the project; adding one is
infrastructure work outside this release.

### Environment needs
None. PostgreSQL, the test database and the migration step already exist in
`compose.yaml`, `ENVIRONMENT.md` and CI. No new dependency. After adding the
migration, the worktree reruns the `doctrine:migrations:migrate --env=test`
command from `ENVIRONMENT.md`; the main checkout runs the dev migration
after merge.

### Risks and rollout
- Low data risk: one new table, no existing data. Rollback: migration
  `down()` drops the table.
- The `trusted_hosts` setting rejects any host other than `localhost` and
  `127.0.0.1`. That is everything the 127.0.0.1-only port can receive, but a
  user who adds a hosts-file alias would get 400.
- The test that simulates an unreachable database depends on overriding
  `DATABASE_URL` before the kernel boots (unverified technique; the
  implementer may choose another way that produces a real DBAL connection
  failure).
- No feature flag: nothing existing changes behaviour.

### Spikes and ADRs
- No spike: no unknown changes the design. The exception listener removes the
  one doubt (whether Doctrine connects while services are built).
- docs/adr/0001-project-name-uniqueness-key.md — uniqueness through a hashed,
  case-folded key column with a plain unique constraint (new, needs the
  user's approval).

### Assumptions
- `trusted_hosts` and the JSON content-type requirement are in scope as
  threat mitigations, though no criterion names them.
- Names containing U+0000 are rejected with 400 `invalid_request`.
- Newest first means by insertion order (`id DESC`).
- No browser end-to-end test in this release; AC-6 restart and AC-7 real
  keyboard and focus ring are manual checks by the user.
- Load-failure and loading texts as written above (A-5 does not fix them).
