---
name: software-architecture
description: "System-level architecture decisions: clarifying drivers and constraints, comparing options and trade-offs, choosing module/service boundaries (modular monolith vs services, sync vs async), data ownership, deciding whether to write an ADR, planning incremental migrations, and architecture reviews of an existing system. Use for 'how should we structure / split / integrate / migrate X'. Language- and framework-agnostic. For class-, module- or pattern-level design use software-design; for restructuring existing code use refactoring. Project ADRs and conventions override this skill."
---

# Software Architecture (decisions, not diagrams)

Architecture is the set of decisions that are expensive to reverse. This skill
is about making those decisions deliberately, cheaply and on evidence.
Class, module and pattern design lives in `software-design`; this skill sits
above it.

## Precedence and restraint

1. **Match the existing convention first.** Read the project's ADRs, docs and
   structure before proposing anything. Existing decisions and conventions
   beat this skill; propose changing one only with a named driver.
2. Default to the simplest architecture that meets the stated drivers: a
   modular monolith before services, a queue before a streaming platform, one
   database before polyglot persistence. Each added moving part needs a named
   driver.
3. Prefer reversible decisions; spend analysis in proportion to the cost of
   being wrong, not to how interesting the problem is.
4. Never invent numbers (traffic, latency, team size, cost). Ask, or label
   them as assumptions.

## Process

1. **Glossary** - list the domain terms involved and what they mean here.
   Overloaded or disputed terms usually mark a boundary.
2. **Drivers** - the top three quality attributes (for example correctness,
   auditability, changeability, availability, latency, cost) and the hard
   constraints (team size and skills, deadlines, compliance, existing
   platform). If unknown, ask before designing.
3. **Current state** - read the code, config and ADRs; describe what exists,
   with file evidence. Do not design against an imagined system.
4. **Options** - at least two real options plus "do the minimum / change
   nothing".
5. **Trade-offs** - compare options against the drivers only, in a small
   table. State what each option makes harder, not just what it enables.
6. **Recommendation** - one choice, why, and what evidence would change it
   (a revisit trigger).
7. **Record** - an ADR only if it passes the test below.
8. **Path** - an incremental, individually shippable migration (strangler,
   expand/contract, feature flags), never a big-bang rewrite.

## When to write an ADR

Write one only if all three hold:

1. **Hard to reverse** - undoing it later would be costly.
2. **Surprising without context** - a newcomer would reasonably ask "why on
   earth did they do it this way?".
3. **A real trade-off** - a credible alternative was rejected for a reason.

If any is false, the design section of the brief, a commit message or a code comment is enough, unless the user asks for an ADR. Format: one
short paragraph each for context, decision and consequences (including the
negative ones), plus a revisit trigger. Follow the project's existing ADR
format and numbering if it has one; otherwise use `docs/adr/NNNN-title.md`.

An accepted ADR is not edited to fit later code. If the decision changes,
add a dated amendment at the end (`Amended <YYYY-MM-DD>, <commit>: what
changed and why`) or write a new ADR that supersedes it, and link the two.
Code that conflicts with an ADR is a question for the user, not a
silent fix in either direction.

## Boundary heuristics

- Split along change and ownership, not along technical layers.
- Every piece of data has one owner that writes it; others read via an API
  or events.
- A synchronous call is temporal coupling. Use async messages when the
  caller does not need the answer now and can tolerate eventual consistency.
- Every remote call needs a timeout, a retry policy, idempotency and a
  failure story.
- A database shared between services means they are one service in disguise.
- Cross-cutting concerns (auth, audit, observability) are decided once, early.
- Classify dependencies (in-process, local-substitutable, remote-owned, true
  external) as in software-design before deciding where boundaries go.

## Operational qualities to make explicit

- **Capacity and performance**: state expected load, data volume and
  growth as numbers with units and a source (measured, estimated by whom).
  Turn them into testable targets (for example 95th-percentile latency at
  a given concurrency). Unknown numbers are open questions, not guesses.
- **Backwards compatibility**: for every changed contract (API, event,
  schema, file format), say who consumes it and how they migrate: expand
  then contract, versioning, or a coordinated change. Data migrations
  must work with old and new code running side by side during rollout.
- **Failure and recovery**: for each dependency, what happens when it is
  slow, down or returns garbage (timeouts, retries with backoff,
  idempotency, fallbacks, circuit breaking); how the system recovers
  (replay, reconciliation, manual runbook); and what data can be lost.
- **Observability**: the signals that show the design is working or
  failing in production (metrics, logs, traces, alerts).

## Deployable services

When a decision affects how a service is configured, built, released, run or
scaled, consult
[references/twelve-factor.md](references/twelve-factor.md). Apply it
selectively; project constraints and existing conventions come first.

## Architecture reviews of an existing system

- Start from where change actually happens: use version-control history to
  find recent hot spots (files changed often, files changed together) and
  review those first, rather than auditing everything.
- Report friction with evidence (files, change frequency, incidents), then
  propose the smallest change that removes it.
- Separate findings (facts) from recommendations (judgement).

## Keep architecture honest

- Encode key rules as automated checks (fitness functions): dependency
  direction rules with the language's architecture-test tool, contract tests
  at boundaries. The language skill names the tools.
- Document at C4 level only as far as needed: context and containers;
  components only for the hard part.

## Smells at this level

Distributed monolith, resume-driven technology choices, premature
microservices, a shared mutable database, big-bang rewrites, layers with no
variation behind them, decisions with no recorded alternatives, numbers
nobody measured.

## Output shape

Lead with the recommendation and the one or two facts it rests on; put the
options table and any ADR after. Say plainly which parts are assumptions.
