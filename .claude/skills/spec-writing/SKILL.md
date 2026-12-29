---
name: spec-writing
description: "Turns an idea into an approved definition of what to build: a drafted spec with acceptance criteria as Given/When/Then scenarios, a glossary, marked assumptions, questions only the user can answer, and a GO/NO-GO verdict. Use when starting a project or feature, when a request is vague, when the user says 'write a spec / PRD / brief', or when acceptance criteria are missing. Not for design decisions (planning) or implementation."
---

# Spec writing (decide what to build before building)

Goal: a definition of done that a fresh agent, with no memory of this
conversation, can build and verify against, and that says only what the
user decided.
Template: [templates/prd.md](templates/prd.md).

Agents draft; the user decides. A document an agent wrote and nobody read
becomes the law every later agent follows, so the user approves every
line that states a decision.

## Steps

1. **Save the idea** in `docs/work/<project>/idea.md`, unedited.
2. **Draft (Product).** One PRD, `docs/work/<project>/prd.md`, with problem,
   requirements, non-goals and numbered acceptance criteria.
3. **One clarification round.** Ask all material questions together, each
   with options and a recommendation. No open-ended interview. If blocking
   ambiguity remains, stop and return a human decision naming the exact
   missing information. Never fill a gap with an invented requirement.
4. **Spec Critic** only when the spec is ambiguous or high risk.
5. **Gate.** The user approves what to build. The orchestrator records it
   with `pod.py approve-spec`. A later change needs a new approval.

## Acceptance criteria rules

- Each criterion has an ID (`AC-1`, `AC-2` ...) and at least one
  Given/When/Then scenario. In a PRD, IDs are unique across the project.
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
  spec. Manual checks are the exception; agents may not add them later.

## GO / NO-GO

End the spec with a verdict:

- **GO**: problem clear, criteria testable, no blocking unknowns.
- **GO WITH SPIKE**: one named unknown could change the design; planning
  starts with a time-boxed spike (see `planning`).
- **NO-GO**: not worth building as asked, or blocked. Say why and what
  would change the verdict.

## Size

A feature spec longer than about two pages is probably several
features: split it. A project should reach a first usable version in its
first feature or two; everything else goes under "Later".
