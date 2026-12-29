---
name: software-design
description: "Language-agnostic software design judgement: SOLID, Clean Code, design patterns, DDD, hexagonal/clean architecture, deep modules and seams, testable and stable interfaces, with strict rules against over-applying them. Use when designing or reviewing classes, modules or domain models, deciding where logic belongs, naming abstractions, or before introducing any interface, base class, pattern or layer. For system-level decisions use software-architecture. Project conventions override this skill."
---

# Software Design (canonical principles, applied with restraint)

Distilled from the classic literature: Robert C. Martin (Clean Code, SOLID,
Clean Architecture), Martin Fowler (Refactoring, Patterns of Enterprise
Application Architecture), the Gang of Four (Design Patterns), Eric Evans and
Vaughn Vernon (Domain-Driven Design), Alistair Cockburn (Hexagonal
Architecture), Kent Beck (Simple Design, TDD), John Ousterhout (A Philosophy
of Software Design: deep modules). Language- and framework-agnostic: a
language skill supplies idioms and tooling; a project overlay supplies house
rules.

## Precedence — read this first

1. **Project conventions beat this skill.** If a CLAUDE.md, project skill, or
   the surrounding code establishes a convention, follow it even where it
   contradicts the literature. Consistency within a codebase outranks
   textbook correctness. Order: project overlay > language skill > this skill.
2. **This skill supplies vocabulary and judgment, not mandates.** Nothing
   below is "always do X". Every pattern has a cost; the default is the
   simplest thing that works.
3. **No numeric limits here.** Line counts, method counts, complexity or
   duplication thresholds belong in a project's own constraints, enforced by
   tools, not in this skill.

## The restraint rules (always apply)

The most common AI design failure is over-application of this very
literature. Hard rules:

- **YAGNI**: build for known requirements, not imagined ones. No
  "flexibility" for variation that doesn't exist yet.
- **Rule of Three**: don't extract an abstraction until the third
  occurrence. Twice is coincidence; duplication is cheaper than the wrong
  abstraction.
- **DRY is about knowledge, not look-alike code**: when two callers must
  agree on a business rule, reuse its one authoritative source from the second
  caller on (project creation and rename sharing name validation). The Rule of
  Three does not ask you to copy it. Similar-looking code that changes
  independently can stay separate. No speculative abstraction and no
  unrelated cleanup in the name of DRY.
- **Seam rule — one implementation is a hypothetical seam, two make a real
  one.** Don't introduce an interface (port) for variation that doesn't
  exist. A single implementation still justifies an interface when:
  - **the dependency rule needs it**: inner code (domain, application)
    must not import infrastructure, so the inside owns the port and the
    outside implements it, even with one adapter (a repository over the
    database is the usual case);
  - the dependency is a true external system or remote and not yours;
  - it is a published API with external callers;
  - a test double is needed because the real dependency can't run in a
    fast local test (see the dependency categories in
    references/architecture.md).
  What it never justifies: an interface over in-process code in the same
  layer "for testability" or "for flexibility". An interface is a promise
  of variation or of a boundary — don't promise what doesn't exist.
- **No pattern for its own sake**: a pattern is the *name of a solution you
  arrived at*, not a starting point. If removing the pattern makes the code
  shorter and no requirement suffers, remove it.
- **Beck's Simple Design, in priority order**: passes the tests → reveals
  intent → no duplication → fewest elements. When rules conflict, the
  earlier one wins.
- Match the abstraction level of the surrounding code. A meticulously
  layered module inside a pragmatic codebase is a foreign body, not an
  improvement.

## Always-relevant core

- **Single Responsibility**: one reason to change per module. Detected by
  names needing "and", constructor dependencies clustering into unrelated
  groups, or different callers using disjoint parts of the API. Split on
  those signals, never on length alone: a long class with one reason to
  change is fine; several tiny classes that always change together are one
  responsibility scattered.
- **Deep modules over shallow ones**: a good module hides a lot of
  behaviour behind a small interface. The interface is everything a caller
  must know — signatures, preconditions, error modes, ordering, side
  effects, performance — not just the method list.
  **Deletion test**: imagine deleting the module and inlining it into its
  callers. If complexity spreads to the callers, the module earns its
  place; if nothing is lost, it was a pass-through (Middle Man, Lazy Class)
  — remove it.
- **High cohesion, low coupling**: things that change together live
  together; things that change separately are separated.
- **Dependencies point inward**: domain logic depends on nothing about
  delivery (HTTP, CLI) or infrastructure (DB, queues). The dependency rule
  is the load-bearing idea shared by hexagonal, onion, and clean
  architecture — the rest is naming.
- **Tell, don't ask**: prefer telling an object to do work over
  interrogating its state and deciding outside it. Chains of getters
  (`a.getB().getC().doX()`) signal misplaced behavior.
- **Names carry design**: a class you can't name without "Manager",
  "Helper", "Util", or "and" is usually a responsibility problem, not a
  naming problem.
- **Composition over inheritance**: inheritance is the strongest coupling
  available; reserve it for true is-a substitutability (LSP), prefer
  injecting collaborators.
- **The interface is the test surface**: test behaviour through the same
  interface callers use. If a design is only testable by reaching into its
  internals, the interface is wrong, not the test.
- **Interfaces outlive implementations (Hyrum's Law)**: with enough
  callers, every observable behaviour — ordering, timing, error text — is
  depended on by someone. Decide the contract before the implementation,
  expose as little as possible, and keep one version of an internal
  interface rather than parallel old and new ones.

## Vocabulary

Ports and adapters is the primary vocabulary: a **port** is an interface
owned by the inside; an **adapter** implements it at the edge. A **seam**
is any place where behaviour could be swapped without editing the caller —
a seam becomes a port only under the seam rule above.

## Reference files — read when relevant

- **references/principles.md** — SOLID in depth, Clean Code heuristics
  (functions, naming, comments, error handling), testability and interface
  stability, code smells vocabulary. Read when: reviewing code quality,
  splitting classes, judging method/class design, designing tests or a
  public interface.
- **references/patterns.md** — GoF patterns and Fowler's enterprise patterns
  (Repository, Service Layer, Gateway, Unit of Work...), each with intent,
  the smell it fixes, and its overuse trap. Read when: choosing/evaluating a
  pattern, or recognizing one in existing code.
- **references/architecture.md** — DDD building blocks (entities, value
  objects, aggregates, domain services, bounded contexts),
  hexagonal/clean architecture structure, and the four dependency
  categories that decide when a port is justified. Read when: structuring a
  domain model, deciding where logic belongs, designing module boundaries,
  deciding whether to introduce a port, or reviewing architecture.

Read at most the file(s) the current task needs — not all three by default.
