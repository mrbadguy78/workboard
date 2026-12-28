# Patterns: GoF and Enterprise (Fowler)

Format per pattern: intent → the smell/force it resolves → overuse trap.
A pattern earns its place only when the smell actually exists.

## GoF — Creational

- **Factory Method / Abstract Factory**: move object creation behind a
  method/object so callers depend on an interface, not `new ConcreteX`.
  Use when: creation logic varies or is complex. Trap: factories for
  objects with one trivial construction path.
- **Builder**: staged construction of complex objects; replaces telescoping
  constructors. Trap: builders for 3-field DTOs; named constructors or
  promoted parameters usually suffice.
- **Singleton**: one instance, global access. In modern DI codebases this
  is a container-managed service lifetime, NOT a static `getInstance()` —
  hand-rolled singletons are a smell (hidden global state, untestable).
- **Prototype**: create by cloning a configured instance. Rare; mostly for
  expensive-to-build templates.

## GoF — Structural

- **Adapter**: convert one interface to another so incompatible things
  collaborate; the standard wrapper for third-party APIs at boundaries.
- **Facade**: one simple entry point over a complex subsystem. Trap:
  facades that just re-export everything, adding a layer without
  simplifying.
- **Decorator**: layer behavior around an object behind the same interface
  (caching, logging, retry around a client). Composition's answer to
  subclass explosion.
- **Composite**: uniform treatment of items and groups (tree structures).
- **Proxy**: stand-in controlling access (lazy loading, remoting, auth).
  ORMs generate these; know it to recognize it.
- **Bridge / Flyweight**: separating abstraction from implementation
  hierarchies / sharing immutable state at scale. Niche; recognize more
  than reach for.

## GoF — Behavioral

- **Strategy**: a family of interchangeable algorithms behind one
  interface, selected/injected at runtime. THE standard OCP mechanism in
  DI codebases (variant pricing, policies, format handlers). Trap: a
  strategy interface with one strategy forever.
- **Template Method**: skeleton in a base class, steps overridden by
  subclasses. Inheritance-based — modern codebases usually prefer Strategy
  via composition; avoid in final-by-default styles.
- **Observer**: notify subscribers of events. In practice: domain events /
  event dispatchers rather than hand-rolled subject lists.
- **Command**: reify an action as an object (queueable, undoable,
  loggable). Basis of message buses and CQRS commands.
- **Chain of Responsibility**: pass a request along handlers until one
  takes it (middleware pipelines, validation chains).
- **State**: object behavior changes with internal state by swapping state
  objects; replaces sprawling status-switches when transitions are complex.
- **Iterator / Visitor / Mediator / Memento / Interpreter**: language
  iterators cover Iterator; Visitor fits stable structures with growing
  operations (AST traversal) and is otherwise over-engineered; Mediator =
  centralize N-to-N chatter (message bus); recognize the rest on sight.

## Enterprise patterns (Fowler, PoEAA)

- **Repository**: collection-like, domain-focused access to aggregates.
  Interface owned by the domain with intent-revealing methods
  (`findOverdueInvoices()`), not a generic CRUD mirror of the ORM. Trap:
  one-repository-per-table with pass-through methods.
- **Service Layer / application service**: a use-case entry point that
  orchestrates domain objects, transactions, and infrastructure. Thin —
  coordinates, doesn't compute; business rules live below it.
- **Domain Model vs Transaction Script**: rich objects with behavior vs
  procedural steps per use case. Transaction Script is LEGITIMATE for
  simple CRUD-ish logic — don't build a domain model for a form-over-data
  feature. Switch when conditional complexity starts duplicating across
  scripts.
- **Anemic vs rich models**: "anemic domain model" (data classes + logic
  in services) is called an anti-pattern by Fowler, but is a deliberate,
  valid house style in many codebases (thin entities, domain services own
  behavior). Follow the project's choice; consistency wins.
- **Data Mapper vs Active Record**: mapper keeps entities
  persistence-ignorant (Doctrine, Hibernate); Active Record fuses row and
  behavior (Eloquent, Rails). Both fine; know which one the project uses
  and don't fight it.
- **Gateway**: an object encapsulating access to an external system,
  expressed in the domain's terms. The seam where third-party APIs get
  wrapped and mocked.
- **Unit of Work**: track changes, commit atomically (usually the ORM's
  job — flush/transaction; don't hand-roll one beside an ORM).
- **DTO**: a dumb carrier crossing a boundary (API request/response).
  Trap: DTO-mapping layers between every internal layer, tripling every
  change. DTOs earn their keep at real process/serialization boundaries.
- **Null Object / Special Case**: an object representing "nothing" with
  neutral behavior, killing repeated null checks.
- **CQRS (lightweight)**: separate read paths (queries, projections,
  screen-shaped DTOs) from write paths (commands mutating aggregates).
  Valuable when a query needs a very different shape than the write
  model. Trap: full CQRS + event sourcing for an app that needed two
  read models.
