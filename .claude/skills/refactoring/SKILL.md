---
name: refactoring
description: "Process discipline for refactoring existing code in any language or project — splitting God classes, extracting responsibilities, reducing dependencies, restructuring without behavior change. Trigger on: refactor, extract, decompose, split a class, 'too many dependencies', clean up / restructure existing code. Complements project-specific convention skills (this skill owns process; the project owns design taste). Do NOT use for greenfield code or pure bug fixes."
---

# Refactoring (project-agnostic process)

A refactor changes structure, never behavior. Every rule below serves that
definition.

## 0 — Discover conventions before importing your own

Before proposing any design, establish what "good" means HERE:

1. Check for project rules: a convention skill, CLAUDE.md, docs/ standards.
   If one exists, it overrides anything generic — including this skill's
   examples.
2. If none, read 2–3 sibling classes (same directory / same suffix) and
   mirror them: interface usage, DI style, naming, file layout, test layout.
3. Never introduce an abstraction pattern the codebase doesn't already use
   for the same purpose. Generic "best practice" (interfaces everywhere,
   base classes, new frameworks) is a bug when the project does it
   differently.

## 1 — Investigate → design → execute, inside the approved ticket

The approved ticket (goal, `touches`, exclusions, constraints) is the
permission for the whole refactor. Do not stop for approval inside it.

1. Investigate: responsibilities, dependency clusters, call sites, coverage.
2. Record passing characterization on the unchanged production source:
   `runtests.py <ticket> --baseline`. No failing run is needed; do not make
   one up.
3. Extract in small steps. Run the same tests after each one.
4. Commit, then `runtests.py <ticket> --map <mapping.json>`. Return DONE only
   when every permitted selector is green. CI runs the full suite on the PR.

Stop with BLOCKED and the reason when the work needs a file outside
`touches`, changes a public API the ticket does not name, or cannot be
characterized with the permitted selectors. The dispatcher records the stop
and the user decides.

### Investigation rules
- Dependency-to-responsibility clustering is the highest-signal analysis
  for oversized classes: dependencies used by one method group are the
  natural seams; dependencies used everywhere are core state or a hidden
  concept.
- Check for mutable state and call-order coupling (method A must run
  before B). Stateless/pure means extractions are order-free; hidden
  temporal coupling is what turns a "simple extraction" into a week of
  debugging.
- Report only facts from files you actually read. Numbers derived from
  search output alone must be marked "unverified" or omitted — never
  invent counts to satisfy a report format.

## 2 — Untested code gets a characterization test FIRST

If the code under refactor has no tests pinning its observable behavior,
writing that test is step one — not optional, not "alongside".

- Assert the COMPLETE observable output (every field, every branch that
  matters), not a sample. Completeness over elegance.
- Take the expected values from running the unchanged code, never from your
  reading of it: a wrong assertion makes every later step self-consistently
  wrong. The PR reviewer checks them.
- After it passes, the test is frozen: if it fails during refactoring,
  fix the code, never the test. Changing the test mid-refactor is a
  behavior change wearing a disguise.

## 3 — Execute incrementally, behavior-preserving

- One extraction at a time; the characterization tests (factory flow: the
  ticket's selectors) green after each step before the next begins.
- The original class keeps its public API and delegates to the new
  classes. Call-site migration is a separate, later pass — never bundled
  into the extraction.
- Renames and API changes only when the ticket names them; check
  project-specific side effects (instrumentation, serialization, config
  references) before declaring a rename done.
- Prefer boring mechanical steps over clever big-bang rewrites. A
  refactor PR a reviewer can verify section-by-section beats an elegant
  one they must take on faith.
- Split by reason to change, not by size. Before extracting a class, apply
  software-design's deletion test to the result: an extraction that only
  forwards calls creates a shallow module, not a cleaner design.

### Deterministic gates
Where the language has tools for them (the language skill or project
names which), measure complexity, duplication and, if available,
mutation score before the refactor and after each step. A refactor must
not make any of them worse without a stated reason. Use the project's
thresholds if it has them; this skill sets none.

## 4 — Scale the plan to the executor

- A frontier model with large context can take investigation + test +
  extraction in one session.
- A small/local model gets bounded runs: one task per fresh session,
  findings written to files (docs/investigation/*.md) that the next run
  reads, hard line caps on outputs, "work from search results, do not
  open files" where reading isn't needed — and rule 1's "unverified"
  discipline, because bounded context invites confabulation.
- Route precision-critical steps (the characterization test's expected
  values) to the strongest available model.

## 5 — Definition of done

- Characterization test passes unchanged.
- Original public API unchanged (unless the ticket names the change).
- Each new class has one reason to change and a name that needs no "and".
- No abstraction introduced that the project doesn't already use.
- Deterministic gates (complexity, duplication, mutation score) no worse
  than before, where the tools exist.
- Wiring/config updated per project convention; every permitted selector
  green. The full suite runs in PR CI.
