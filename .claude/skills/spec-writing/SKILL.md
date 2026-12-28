---
name: spec-writing
description: "Stage 1 of the agentic workflow: turn an idea into an approved definition of what to build. The Product agent drafts a PRD (for a project or a single feature), the main session grills the user on its assumptions one question at a time, a fresh Spec Critic looks for gaps, and the user approves. Covers acceptance criteria as Given/When/Then scenarios, the glossary, splitting a project into features, and the GO/NO-GO verdict. Use when starting a project or feature, when a request is vague, when the user says 'write a spec / PRD / brief', or when acceptance criteria are missing. Not for design decisions (planning) or implementation."
---

# Spec writing (decide what to build before building)

Goal: a definition of done that a fresh agent, with no memory of this
conversation, can build and verify against, and that says only what the
user decided. Templates: [templates/prd.md](templates/prd.md) for a
project, [templates/brief.md](templates/brief.md) for one feature.

Agents draft; the user decides. A document an agent wrote and nobody read
becomes the law every later agent follows, so the user approves every
line that states a decision.

## Which document

- **Project** (a new product, or an idea that needs more than one
  feature): `docs/work/<project>/prd.md`, split into features. Each
  feature becomes `docs/work/<feature>/brief.md` after approval.
- **Single feature** (one usable change): Product drafts a short
  `docs/work/<slug>/prd.md` with one feature. After approval, step 6
  copies it into `docs/work/<slug>/brief.md` part 1. Product never writes
  `brief.md`: you do, after the gate.
- **Bugfix or small change with a clear request**: a short brief part 1
  written in the main session. Skip the Product agent; keep the criteria
  rules and the gate.

## Steps

1. **Save the idea** in `docs/work/<project>/idea.md`, unedited.
2. **Draft (Product).** One PRD with problem, requirements, non-goals and
   numbered acceptance criteria.
3. **One clarification round.** Ask all material questions together, each
   with options and a recommendation. No open-ended interview. If blocking
   ambiguity remains, stop and return a human decision naming the exact
   missing information. Never fill a gap with an invented requirement.
4. **Spec Critic** only when the spec is ambiguous or high risk.
5. **Gate.** The user approves what to build. The orchestrator records it
   with `pod.py approve-spec`. A later change needs a new approval.

## Acceptance criteria rules

- Each criterion has an ID (`AC-1`, `AC-2` ...) and at least one
  Given/When/Then scenario. In a PRD, IDs are unique across the project
  and keep their ID in the feature brief.
- Observable behaviour only: inputs and outputs at the system's boundary
  (API response, UI state, stored record, emitted event). No class names
  or implementation choices.
- Include the unhappy paths: invalid input, missing permission, dependency
  failure, empty state, limits.
- Include security-relevant behaviour as criteria, not as a footnote: who
  may do this, what must never be exposed or logged.
- Concrete values beat adjectives: "responds within 300 ms at the 95th
  percentile for 50 concurrent users", not "fast". A number the user has
  not given is an assumption with a recommended default, never a fact.
- Every rule with an edge (a threshold, limit, range, rounding or date
  boundary) gives exact example values on both sides of the edge, as
  input and expected output. "10% off orders over $100" is ambiguous;
  "a $100 order costs $100, a $101 order costs $90.90" is not. Without
  examples, an implementer can read the edge one way and write a test
  that agrees with its own reading.
- Use the glossary's terms, one word per concept.
- Each criterion must be checkable by an automated test or, where that is
  impossible, by a named manual check: say exactly what a person checks,
  who performs it, and why it cannot be automated. Mark it `manual` in the
  brief. Manual checks are the exception; agents may not add them later.

## GO / NO-GO

End the PRD or brief part 1 with a verdict:

- **GO**: problem clear, criteria testable, no blocking unknowns.
- **GO WITH SPIKE**: one named unknown could change the design; stage 2
  starts with a time-boxed spike (see `planning`).
- **NO-GO**: not worth building as asked, or blocked. Say why and what
  would change the verdict.

## Size

A feature brief part 1 longer than about two pages is probably several
features: split it. A project should reach a first usable version in its
first feature or two; everything else goes under "Later".
