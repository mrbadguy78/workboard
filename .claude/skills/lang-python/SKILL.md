---
name: lang-python
description: "Python language layer for the agentic workflow: modern Python idioms, how the generic design rules apply in Python, which tools sit behind the ENVIRONMENT.md commands (tests, typing, linting, architecture rules, security scanning, mutation testing, property-based tests), Python-specific security pitfalls, and framework notes. Use whenever writing, reviewing, testing or setting up Python code. Project conventions override this skill; this skill overrides the generic skills only where Python needs it."
---

# Python language layer

Precedence: project overlay and conventions > this skill > generic skills
(`software-design`, `test-first`, `security`, `container-environment`).
Follow the Python version, packaging tool and libraries the project
already uses. For a new project, use a currently supported Python version
(check python.org's release status page; do not assume one).

## Idioms and design defaults

- Type hints on every public function, method and attribute; run the type
  checker in strict mode for new code. `Any` crossing a module boundary
  needs a reason.
- Value objects: `@dataclass(frozen=True, slots=True)` validated in
  `__post_init__`, or the project's validation library at boundaries.
  Validate input once, at the edge, into typed objects.
- Ports as `typing.Protocol` (structural typing). The seam rule from
  `software-design` still applies: no Protocol for an in-process
  collaborator with one implementation.
- Money: `decimal.Decimal` constructed from strings (`Decimal("0.10")`),
  with an explicit rounding mode, or integer minor units. Never `float`.
- Time: timezone-aware `datetime` only; get "now" from an injected clock.
- Errors: specific exception classes; never a bare `except:`; catch
  broadly only at the outermost boundary, and log with context.
- No mutable default arguments; no module-level mutable state used as a
  cache without a reason.
- Modules and packages are the boundaries: keep imports pointing inward,
  avoid circular imports, and keep public API in `__init__.py` small.
- `pathlib` for paths; context managers for resources.
- Async code must not block the event loop: no blocking I/O or CPU-heavy
  work inside coroutines without offloading.

## Tools behind the command contract

Status: **checked** = maintained per sources read on 15 Dec 2026;
**known** = widely used but not re-checked in that session; verify
before adopting. Pin versions in the lock file.

| Command | Default | Alternatives | Status |
|---|---|---|---|
| test | pytest | unittest in projects that use it | known |
| acceptance | pytest with Given/When/Then structure | pytest-bdd or behave when non-developers read Gherkin | known |
| lint | Ruff (`ruff check`, `ruff format --check`) | — | checked |
| analyse (types) | mypy (strict) | pyright; newer checkers such as ty only after checking their maturity | checked (mentioned in current sources) |
| analyse (architecture) | import-linter contracts | — | known |
| security | Bandit or Ruff's `S` rules; pip-audit; Semgrep; secret scanner | — | checked |
| mutate | mutmut, on changed modules | cosmic-ray | checked |
| property tests | Hypothesis | — | known |

Note: mutmut documents support for type checking of mutants with mypy and
pyrefly, not pyright or ty; choose accordingly if mutation testing matters.

## Testing notes

- Plain pytest functions and fixtures; parametrize instead of loops in
  tests; one behaviour per test.
- Hypothesis for invariants (round-trips, idempotence, ordering,
  conservation); keep found counterexamples as explicit regression tests.
- Integration tests against the slot's real services; fakes for true
  external dependencies.
- No network in unit tests; freeze or inject time.

## Security pitfalls in Python

- Never `pickle`, `marshal`, `shelve` or `yaml.load` untrusted data; use
  JSON or `yaml.safe_load`.
- No `eval`, `exec` or `compile` on input.
- `subprocess` with a list of arguments and the default `shell=False`;
  never build shell strings from input.
- SQL: the driver's or ORM's parameter binding; never f-strings or `%`
  formatting into SQL.
- Passwords: a dedicated password-hashing library (Argon2 or bcrypt), not
  `hashlib`. Tokens: the `secrets` module, not `random`.
- XML from untrusted sources: a hardened parser (for example defusedxml),
  not the standard library parsers directly.
- Archives: validate member paths before extracting; on Python versions
  that support it, use `tarfile`'s extraction filters (`filter="data"`).
- HTTP clients: always set timeouts; allow-list outbound hosts built from
  input (SSRF).
- Templates: Jinja2 with autoescape on for HTML; `|safe` / `Markup` needs
  a reason.
- Debug modes and interactive debuggers off outside development.

## Framework notes

- **Django**: use the ORM's parameterisation, forms or serializers at the
  boundary, built-in CSRF protection, and the permission system; keep
  `DEBUG` off and `ALLOWED_HOSTS` set outside development.
- **FastAPI / Flask**: validate request bodies into typed models at the
  boundary; put authorisation in dependencies or decorators that are
  tested per role; set security headers explicitly.
- In all: keep framework types out of the domain layer when the project
  uses a layered or hexagonal structure.
