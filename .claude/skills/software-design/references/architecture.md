# Architecture: DDD, Hexagonal/Clean, and when a port is justified

## Domain-Driven Design (Evans, Vernon)

### Strategic design (do this before tactical patterns)
- **Ubiquitous language**: class/method/variable names use the business's
  own vocabulary, consistently, in code and conversation. If the business
  says "reservation", the code doesn't say "booking slot config".
- **Glossary first**: when a domain is new to you, write down its key terms
  and their meanings before modelling; ambiguous or overloaded terms are
  usually where the boundaries are.
- **Bounded context**: a boundary within which a model and its language
  are consistent. "Product" may legitimately mean different things in
  Catalogue vs Shipping — model them separately rather than one
  mega-entity serving both.
- **Context mapping**: name the relationships between contexts —
  upstream/downstream, anti-corruption layer (translate a foreign model at
  the boundary instead of letting it leak in), shared kernel, conformist.
  The ACL is the one to reach for when integrating a legacy or third-party
  model.

### Tactical building blocks
- **Entity**: identity that persists through state changes (an Order is
  the same order after it ships). Equality by ID.
- **Value Object**: defined entirely by its attributes; immutable;
  equality by value. Money, DateRange, EmailAddress, Quantity. The
  cure for Primitive Obsession; validate in the constructor so an invalid
  instance cannot exist. Cheapest, highest-value DDD pattern — use freely.
- **Aggregate**: a cluster of entities/VOs treated as one consistency unit
  with a single root; outside code references only the root; one aggregate
  per transaction as the default. Keep aggregates SMALL — model true
  invariants, not object-graph convenience. Cross-aggregate consistency is
  eventual, via domain events.
- **Domain service**: an operation that belongs to the domain but not to
  any single entity/VO (spans several, or is naturally a process:
  eligibility checks, calculators, allocators). Stateless. Named after the
  domain activity, not "XManager".
- **Application service**: orchestrates a use case — load aggregate, call
  domain behavior, persist, dispatch events. No business rules of its own.
- **Repository**: persistence-abstracting collection for AGGREGATE ROOTS
  only (not every entity). Domain owns the interface. Methods named by
  intent, not a generic criteria API mirroring the ORM.
- **Domain events**: record that something meaningful happened
  (OrderShipped), in past tense, carrying the facts. Decouples reactions
  (notifications, projections) from the deciding code.
- **Factory**: encapsulates creation of complex aggregates when a
  constructor isn't enough.

### DDD restraint
Tactical DDD is for domains with real behavioral complexity and invariants.
A CRUD app gains nothing from aggregates and events except ceremony —
strategic design (language, boundaries) applies everywhere; tactical
patterns only where complexity lives. Value Objects are the exception:
nearly always worth it.

## Hexagonal / Ports & Adapters (Cockburn) and Clean Architecture (Martin)

Same core idea, different diagrams. Onion architecture likewise.

- **The Dependency Rule**: source dependencies point only inward —
  domain at the center, application around it, infrastructure/delivery
  outside. Inner circles know nothing of outer ones. Framework, DB, and
  transport are DETAILS, replaceable at the edge.
- **Ports**: interfaces defined by the inside describing what it needs
  (driven ports: repository, clock, mailer, payment gateway) or offers
  (driving ports: the use-case API).
- **Adapters**: outside implementations of ports — HTTP controller,
  console command, and queue consumer all drive the same use-case port;
  ORM and HTTP-client classes implement the driven ports.
- **Composition root**: the one place (DI config/container, or `main`)
  where concrete adapters are wired to ports. Explicit wiring keeps the
  dependency graph inspectable.
- Practical tells the rule is broken: ORM annotations/entities leaking
  into API responses, domain classes importing framework namespaces,
  business logic in controllers, or tests needing a DB to check a business
  rule.
- **Testing consequence**: domain and application layers test with fakes
  for ports (fast, no infrastructure); adapters get narrow integration
  tests; a handful of end-to-end tests cover wiring.

### Layering restraint
The dependency rule is cheap and nearly always worth enforcing. The full
ceremony (interfaces for every port, per-layer DTOs, use-case classes for
every endpoint) is not — scale ceremony to the module's complexity and the
project's existing style. A pragmatic MVC app that keeps business logic
out of controllers and framework types out of the domain has captured most
of the value.

## Dependency categories — when is a port justified?

Classify each dependency before deciding whether it sits behind a port.
This is what the seam rule in SKILL.md refers to.

| Category | Examples | Port? | How to test |
|---|---|---|---|
| **In-process** | Pure functions, value objects, domain services, your own libraries | No. Call it directly | Use the real thing |
| **Local, substitutable** | Database, filesystem, cache — runnable locally (often in a container) | Yes when inner code would otherwise import infrastructure (the repository port is owned by the domain); no for code that already lives in the infrastructure layer | Adapter: real instance in integration tests. Domain: in-memory fake of the port where speed demands |
| **Remote, owned** | Another service your team or organisation runs | Yes, at the boundary, with a contract | Contract tests; fake adapter in unit tests |
| **True external** | Payment provider, email, third-party APIs, the clock, randomness | Yes, always | Fake adapter in tests; narrow integration test against a sandbox |

Rules of thumb:
- In-process dependencies in the same layer never need an interface "for
  testing" — that is a hypothetical seam. Crossing inward-to-outward is
  different: the dependency rule, not testing, justifies the port.
- The clock and randomness are true external dependencies even though they
  are in-process: anything non-deterministic belongs behind a port so tests
  stay repeatable.
- If a "local, substitutable" dependency can run in the test environment,
  prefer running it over faking it; a fake that drifts from the real
  behaviour gives false confidence.

## Choosing where logic lives (quick router)

- Invariant over one object's own data → entity/VO method.
- Rule spanning several domain objects → domain service.
- Sequencing a use case (load, call, save, notify) → application service.
- Translation to/from the outside world → adapter (controller, mapper,
  gateway).
- Reaction to something that happened → event listener, not bolted into
  the deciding service.
