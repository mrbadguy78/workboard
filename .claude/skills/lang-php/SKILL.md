---
name: lang-php
description: "PHP language layer for the agentic workflow: modern PHP idioms, how the generic design rules apply in PHP, which tools sit behind the ENVIRONMENT.md commands (tests, static analysis, architecture rules, formatting, security scanning, mutation testing), PHP-specific security pitfalls, and Laravel/Symfony notes. Use whenever writing, reviewing, testing or setting up PHP code. Project conventions override this skill; this skill overrides the generic skills only where PHP needs it."
---

# PHP language layer

Precedence: project overlay and conventions > this skill > generic skills
(`software-design`, `test-first`, `security`, `container-environment`).
Follow the PHP version, framework and tools the project already uses.
For a new project, use a currently supported PHP version (check
php.net's supported-versions page; do not assume one).

## Idioms and design defaults

- `declare(strict_types=1);` at the top of every file.
- Type everything: parameters, returns, properties. Avoid `mixed` and
  untyped arrays crossing module boundaries; use small value objects or
  DTOs, and PHPDoc generics (`list<Order>`, `array<string, int>`) for
  collections the static analyser can check.
- Classes are `final` unless designed for extension. Extension happens
  through composition and interfaces, not inheritance.
- Value objects: `readonly` properties or classes, validated in the
  constructor (or a named constructor), so an invalid instance cannot
  exist.
- Build objects fully formed through the constructor or named
  constructors; no setters for required state, no fluent setters that
  leave half-built objects.
- Enums instead of string or integer constants for closed sets.
- Money: never `float`. Use integer minor units or a decimal/money
  library, or `bcmath`, with explicit rounding rules.
- Dates: `DateTimeImmutable`; get the current time from an injected
  clock (PSR-20 `ClockInterface`) so tests are deterministic.
- Nullable returns are checked with `!== null`, not by branching on
  concrete types with `instanceof`.
- Exceptions: specific, domain-named exception classes; don't catch
  `\Throwable` or `\Exception` broadly except at the outermost boundary.
- Dependency injection through constructors; no service locator or
  container access inside domain code.
- Repository methods named by intent (`findOverdueInvoicesFor(Customer
  $c)`), not a generic criteria array.
- Interface naming (with or without an `Interface` suffix) follows the
  project's convention.

## Tools behind the command contract

Status: **checked** = maintained per sources read on 15 Dec 2026;
**known** = widely used but not re-checked in that session; verify
before adopting. Pin versions in `composer.json` / lock file.

| Command | Default | Alternatives | Status |
|---|---|---|---|
| test | PHPUnit | Pest (if the project uses it) | checked (PHPUnit) / known (Pest) |
| acceptance | PHPUnit with the framework's HTTP/kernel test client | Behat when non-developers read Gherkin | known |
| lint | PHP-CS-Fixer (`--dry-run --diff`) | PHP_CodeSniffer; Laravel Pint in Laravel projects | checked (PHP-CS-Fixer) / known |
| analyse | PHPStan at the highest level the codebase can hold, with a baseline for legacy code | Psalm | checked |
| analyse (architecture) | PHPat (PHPStan extension) | Deptrac (`deptrac/deptrac`; its docs advise installing the phar or shim, not the main package directly) | checked |
| security | `composer audit`; Psalm taint analysis; Semgrep; secret scanner | — | composer audit: known; Psalm, Semgrep: checked |
| mutate | Infection, on changed files | — | checked |
| upgrades | Rector for automated upgrades and refactors | — | known |

Property-based testing: no maintained PHP library was verified. Until one
is, express properties as data-provider tests over generated or boundary
inputs, and check the status of any PBT library before adding it.

## Testing notes

- Unit tests for domain logic with no framework boot; integration tests
  for adapters against real services in the slot; acceptance tests
  through HTTP or the console kernel.
- Use the framework's database transaction or refresh helpers per test,
  inside the slot's own database.
- Fixtures with fixed, explicit identifiers and values; no reliance on
  auto-increment order.
- Prefer hand-written fakes for ports; use mocking libraries for
  interaction checks only.

## Security pitfalls in PHP

- Passwords: `password_hash()` / `password_verify()` with the default or
  Argon2id algorithm. Never `md5`, `sha1` or plain `hash()` for passwords.
- Randomness: `random_bytes()` / `random_int()`; never `rand()`,
  `mt_rand()` or `uniqid()` for anything security-relevant.
- Queries: prepared statements (PDO) or the ORM's bound parameters. Never
  interpolate input into raw query methods (`DB::raw`, `whereRaw`,
  DQL strings).
- Never `unserialize()` untrusted data; use `json_decode(...,
  flags: JSON_THROW_ON_ERROR)` into validated DTOs.
- No `eval`, no variable `include`/`require` paths, no `extract()` on input.
- Shell: avoid; if unavoidable, pass arguments separately (for example
  Symfony Process with an array) rather than building a command string.
- Files: resolve with `realpath()` and check the prefix against an allowed
  root; never trust client file names or MIME types.
- XML: do not pass `LIBXML_NOENT` (entity substitution) when parsing
  untrusted XML.
- Templates: Twig and Blade escape by default; every raw output (`|raw`,
  `{!! !!}`) needs a reason.
- Mass assignment: whitelist fillable fields (Eloquent `$fillable`) or map
  request DTOs explicitly; never pass the whole request to a model.
- Production config: `display_errors` off, errors logged without secrets.

## Framework notes

- **Laravel**: Eloquent is Active Record. Keep complex business rules in
  domain classes rather than models when the project already does;
  follow the project's existing split. Use form requests or explicit
  validators at the boundary, policies for authorisation, and Larastan
  if PHPStan is used.
- **Symfony**: Doctrine is a data mapper, which suits persistence-ignorant
  entities. Wire services in configuration per the project's style; use
  the Validator at the boundary, voters for authorisation, and the
  Security component's password hashers.
- In both: keep framework types out of the domain layer when the project
  uses a layered or hexagonal structure (see `software-design`).
