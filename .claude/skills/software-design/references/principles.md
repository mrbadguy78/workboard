# Principles: SOLID, Clean Code, testability and interface stability

## SOLID (Robert C. Martin)

### S — Single Responsibility Principle
A module should have one reason to change — one actor/stakeholder whose
requirements drive it. Not "does one thing" but "answers to one master".
- Diagnosis: group methods by which constructor dependencies they use.
  Disjoint clusters = multiple responsibilities. A name needing "and" or a
  vague noun (Manager, Processor, Handler as suffix-of-everything) is the
  linguistic symptom.
- Fix: extract each cluster into its own class; the original either
  disappears or becomes a thin composer delegating to the parts.
- Not a size rule: length alone is not a second reason to change. Splitting
  a cohesive class by size produces shallow modules (see smells below).

### O — Open/Closed Principle
Add behavior by adding code, not editing working code. Mechanism: depend on
an abstraction, add a new implementation.
- Legitimate trigger: a switch/if-else on a type code that keeps growing —
  replace with polymorphism or Strategy.
- Overuse trap: making everything "extensible" up front. OCP is applied
  retroactively at the SECOND change of the same kind, not speculatively.

### L — Liskov Substitution Principle
A subtype must be usable wherever its supertype is declared, without the
caller knowing. Violations: strengthened preconditions, weakened
postconditions, thrown "not supported" from an inherited method,
`instanceof` branching in callers.
- The classic tell: Square-extends-Rectangle style hierarchies where
  substitution breaks invariants. Prefer composition when is-a doesn't
  survive behavioral scrutiny.

### I — Interface Segregation Principle
No client should depend on methods it doesn't use. Fat interfaces force
recompilation/re-mocking of unrelated clients and invite LSP violations
("implement 8 methods, throw from 5").
- Fix: several small role interfaces; one class may implement many.
- Diagnosis in existing code: different callers using disjoint subsets of a
  class's API.

### D — Dependency Inversion Principle
High-level policy must not depend on low-level detail; both depend on
abstractions — and the abstraction is OWNED by the high-level side (the
domain defines the port; infrastructure implements it).
- Practical form: domain code declares a Repository/Gateway interface;
  the DB/HTTP adapter implements it; wiring happens at the composition
  root (DI container/config), not inside the classes.

## Clean Code heuristics (condensed)

### Functions
- Small; do one thing at one level of abstraction. Mixed levels (business
  rule next to string formatting) = extract.
- Prefer few parameters; 3+ suggests a missing parameter object or a
  misplaced responsibility. Boolean flag parameters mean the function does
  two things — split it.
- No side effects hidden behind an innocent name; command-query separation
  (a method either changes state or answers a question, not both).
- Early returns / guard clauses over nested conditionals.

### Naming
- Reveal intent: the name says why it exists and what it does; if it needs
  a comment to explain it, rename it.
- One word per concept per codebase (don't mix fetch/get/retrieve for the
  same idea). Semantic variable names from the domain, not `data`,
  `entity`, `result`.

### Comments
- Comments compensate for failure to express in code — prefer extracting a
  well-named function/constant over explaining a block.
- Legitimate comments: WHY (intent, tradeoff, warning, legal), never WHAT
  the code already says. Delete commented-out code; VCS remembers.

### Error handling
- Exceptions over return codes; don't return or pass null when an empty
  collection, Null Object, or explicit Optional/nullable type states the
  contract better.
- Fail fast at boundaries: validate input where it enters the system, then
  trust it inside the domain.

### Boundaries
- Wrap third-party APIs at the edge (Gateway/Adapter) so their types don't
  leak through the codebase.

## Testability

- **The interface is the test surface.** Test through the interface
  callers use, asserting observable behaviour (outputs, state visible
  through the interface, calls across a port) — not private methods, call
  order inside the module, or internal data shapes.
- **Hard to test means wrong interface.** Needing to mock half the world,
  or to expose internals "for testing", is a design signal: the module is
  shallow, does too much, or depends on concrete infrastructure it should
  reach through a port.
- **Fakes at ports, real code inside.** Replace only what the dependency
  categories (architecture.md) say can't run locally; use the real
  in-process collaborators. Prefer a small in-memory fake over a mock that
  re-states the implementation.
- **Replace tests, don't layer them.** When behaviour changes on purpose,
  change or delete the tests that pinned the old behaviour. Piling new
  tests beside obsolete ones leaves contradictory specifications.
  (Exception: during a refactor, a characterization test is frozen — see
  the refactoring skill.)
- Tests are first-class code: one concept per test, F.I.R.S.T (fast,
  independent, repeatable, self-validating, timely). Untested code being
  restructured needs characterization tests first.

## Interface stability

- **Hyrum's Law**: with enough callers, every observable behaviour of an
  interface — ordering, timing, error messages, rounding — will be relied
  on by someone. Treat anything observable as part of the contract.
- **Contract first**: write the interface (signatures, error modes,
  invariants, examples) before the implementation, and review it on its
  own. A contract designed after the code tends to leak the code.
- **Expose the minimum**: every public method, field, or response
  attribute is a future obligation. Default to private / unexported.
- **One version**: don't keep parallel old and new versions of an internal
  interface "for safety" — migrate callers and delete the old one. Versioned
  coexistence is for published APIs with external callers, and then needs
  an explicit deprecation path.
- **Change by expansion**: evolve a published contract by adding (new
  optional field, new endpoint), not by changing meaning; remove only after
  callers have moved.

## Code smells vocabulary (Fowler/Beck)

Use these NAMES when reviewing — shared vocabulary makes reviews precise.

- **Bloaters**: Long Method, Large Class (God class), Primitive Obsession
  (domain concepts as bare strings/ints — introduce Value Objects), Long
  Parameter List, Data Clumps (same fields traveling together — extract an
  object).
- **OO abusers**: Switch Statements on type codes, Refused Bequest
  (subclass ignoring inherited behavior), Temporary Field.
- **Change preventers**: Divergent Change (one class edited for many
  unrelated reasons — SRP violation), Shotgun Surgery (one change touches
  many classes — misplaced responsibility, inverse of divergent change).
- **Dispensables**: Dead Code, Speculative Generality (unused flexibility —
  YAGNI violation, delete it), Lazy Class, Duplicate Code.
- **Couplers**: Feature Envy (method more interested in another class's
  data than its own — move it), Inappropriate Intimacy, Message Chains
  (a.b().c().d() — Law of Demeter), Middle Man (class that only delegates).
- **Shallow structure**: Shallow Module (interface nearly as complex as
  its implementation), Pass-Through Layer (a layer that renames and
  forwards). Apply the deletion test (SKILL.md); these are the usual result
  of splitting by size instead of by reason to change.

Smells are symptoms, not verdicts: a smell in a 20-line utility may be
acceptable (see restraint rules); the same smell in core domain logic
compounds. Judge by rate of change and blast radius, not purity.
