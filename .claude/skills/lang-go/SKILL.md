---
name: lang-go
description: "Go language layer for the agentic workflow: Go idioms, how the generic design rules apply in Go (consumer-side interfaces, packages as boundaries, errors as values), which tools sit behind the ENVIRONMENT.md commands (tests, race detector, fuzzing, vet, staticcheck, golangci-lint, govulncheck, gosec, mutation testing), and Go-specific security pitfalls. Use whenever writing, reviewing, testing or setting up Go code. Project conventions override this skill; this skill overrides the generic skills only where Go needs it."
---

# Go language layer

Precedence: project overlay and conventions > this skill > generic skills
(`software-design`, `test-first`, `security`, `container-environment`).
Follow the Go version in `go.mod`. For a new project, use a currently
supported Go release (check go.dev's release history; do not assume one).

## Idioms and design defaults

- **Accept interfaces, return concrete types.** Define small interfaces at
  the consumer, where they are used, not next to the implementation. This
  is the seam rule in Go form: no interface until a consumer needs to swap
  the implementation.
- **Packages are the boundaries.** Organise by domain or feature, not by
  layer names; avoid `util`, `common` and `helpers` packages. Use
  `internal/` to make boundaries enforceable by the compiler.
- **Errors are values.** Return them; wrap with `fmt.Errorf("...: %w",
  err)` to add context; check with `errors.Is` / `errors.As`. Panic only
  for programmer errors, never for expected failures.
- `context.Context` is the first parameter of anything that does I/O or
  may block; respect cancellation and deadlines.
- Make the zero value useful where possible; use a constructor
  (`NewThing(...) (*Thing, error)`) when invariants must hold.
- Concurrency: never start a goroutine without knowing how it stops;
  prefer passing ownership over sharing memory; protect shared state.
- Money: integer minor units or a decimal library with explicit
  rounding. Never `float64`.
- Time: inject a clock or a `now func() time.Time` at the edges so tests
  are deterministic.
- Generics only when they remove real duplication across types.
- Keep `main` thin: it is the composition root that wires concrete
  adapters to the interfaces consumers declare.

## Tools behind the command contract

Status: **checked** = maintained per sources read on 15 Dec 2026;
**known** = widely used or part of the Go toolchain but not re-checked
in that session; verify before adopting. Pin tool versions (for example
with `go tool` dependencies in `go.mod`, or pinned `go install` versions).

| Command | Default | Alternatives | Status |
|---|---|---|---|
| test | `go test ./...` with `-race` | — | known (toolchain) |
| acceptance | `go test` against the running slot (HTTP via `net/http/httptest` or the real server) | godog when non-developers read Gherkin | known |
| lint | `gofmt -l` (fail if output), golangci-lint v2 | — | checked (golangci-lint v2) |
| analyse | `go vet`, staticcheck (also available inside golangci-lint) | — | checked (as reviewed in current sources) |
| analyse (architecture) | `internal/` packages; import rules via golangci-lint's dependency linters | dedicated architecture-check tools (verify first) | known |
| security | govulncheck; gosec (directly or via golangci-lint); Semgrep; secret scanner | — | checked |
| property tests | native fuzzing (`go test -fuzz`) | property-testing libraries (verify first) | known (toolchain) |
| mutate | optional: Gremlins or a maintained go-mutesting fork | — | tools exist, maintenance varies; check activity before adopting |

## Testing notes

- Table-driven tests with `t.Run` subtests; `t.Helper()` in helpers;
  `t.Parallel()` only when tests share no state.
- Always run with `-race` in `test`.
- Fuzz parsers, decoders and anything taking untrusted input; commit the
  interesting corpus entries the fuzzer finds.
- Use `httptest` for HTTP handlers and fake servers for true external
  dependencies; real services from the slot for integration tests.
- Golden files only for large, stable outputs, with an explicit update
  flag.

## Security pitfalls in Go

- SQL: `database/sql` placeholders or the query builder's parameters;
  never `fmt.Sprintf` into queries.
- Commands: `exec.Command(name, args...)` with separate arguments; never
  `sh -c` with input.
- HTML: `html/template` (context-aware escaping), never `text/template`,
  for anything rendered to a browser.
- Randomness: `crypto/rand` for tokens and keys; `math/rand` is not for
  security.
- HTTP servers: set `ReadHeaderTimeout` and other timeouts (the defaults
  are no timeout); limit request bodies with `http.MaxBytesReader`.
- HTTP clients: always set a timeout; allow-list outbound hosts built from
  input (SSRF).
- Files: never join untrusted names into paths without checking the
  result stays under the allowed root; on Go versions that provide it,
  prefer `os.Root` for traversal-resistant access (verify your version).
- Passwords: bcrypt or Argon2 from `golang.org/x/crypto`; never a plain
  hash.
- TLS: never set `InsecureSkipVerify` outside tests.
- Logging: structured logging (`log/slog`) without secrets or personal data.
