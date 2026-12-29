---
name: test-first
description: "Test-first development in two loops: BDD-style acceptance scenarios derived from the brief's acceptance criteria (outer loop) and TDD red-green-refactor (inner loop), plus property-based tests for rules with invariants and mutation testing as a check on test strength. Use whenever writing or changing behaviour, fixing a bug, writing tests, or when the Implementer agent works a task. Language-agnostic; the language skill names the tools. Not for refactoring without behaviour change (use refactoring)."
---

# Test-first (outer acceptance loop, inner TDD loop)

## By task type

| Type | Start with | Then |
|---|---|---|
| `feature` | Failing acceptance scenario for each covered criterion | Inner TDD loop until the scenarios pass |
| `bugfix` | Failing regression test that reproduces the defect, at the lowest level that shows it | Smallest fix; the test stays |
| `refactor` | **Passing** characterization tests pinning current behaviour (see `refactoring`) | Behaviour-preserving steps; tests unchanged and green throughout |
| `infrastructure` | A check that fails before the change (for example a check target proved to detect a failure) | Make it pass |
| `spike` | The question | No test obligation; the code never merges |

The rest of this skill describes the `feature` loop; the other types use
the same test qualities.

## Outer loop: acceptance scenarios

1. For each acceptance criterion your task covers, write the scenario as
   an executable test **before** any production code. Keep the
   Given/When/Then structure visible (test names, comments, or a BDD tool).
2. Test through the system's real boundary (HTTP, CLI, message, public
   API), with only true external dependencies faked (see the dependency
   categories in `software-design`).
3. Run it and see it fail for the expected reason. A test that passes
   before the code exists proves nothing.
4. The scenario's wording and assertions must match the approved
   criterion. You may not weaken an assertion to make it pass; if the
   criterion seems wrong, raise a brief issue.

Use a Gherkin tool (Behat, behave/pytest-bdd, godog) only when
non-developers read the scenarios. Otherwise ordinary tests with
Given/When/Then structure are enough.

## Inner loop: red, green, refactor

1. **Red**: write the smallest unit test for the next piece of behaviour;
   watch it fail.
2. **Green**: write the simplest code that passes. No speculative
   generality.
3. **Refactor**: improve names and structure with all tests green. Apply
   `software-design`'s restraint rules.
4. Repeat until the acceptance scenario passes, then run only the ticket's
   permitted selectors. CI runs the full suite on every PR update.

## Examples at the edges

When a criterion has an edge (threshold, limit, range, rounding, date
boundary), take the example values from the brief, input and expected
output on both sides of the edge, and put them in the test as written. If
the brief gives none, raise a brief issue and ask. Do not pick the values
yourself from your reading of the code: that tests your reading, not the
requirement.

## Prove the test can fail

A test that has never failed proves nothing. For new behaviour, you saw
it fail in the red step. When the test was added to code that already
passed it (a characterization or regression test), or the suite went
green on the first run, break the behaviour once on purpose (flip the
comparison, remove the guard, return a constant), run the test, see it
fail, then restore. Report it in one line: `broke <what>, <test> failed`.
This is the language-free check; mutation testing below is the thorough
one.

## Flaky tests are bugs

A test that fails and then passes on a re-run with no change is a defect,
not noise. Never re-run until green and never mark it as allowed to fail.
Find the cause (shared state, clock, ordering, a fixed sleep instead of
waiting for the condition) and fix it; if that is outside your task, stop
and report it as a blocking issue with the failing output. Agents cannot
tell a flake from a real failure, so a flaky suite makes every later check
worthless.

## Critical journey tests

An end-to-end test of a critical user journey (see `planning`) is a
contract: the journey must keep working, and the test is not part of the
implementation. You may rewrite the implementation freely to make it
pass; you may not edit, skip or weaken the test. If you think the test
is wrong, raise a brief issue. Seed its own data, find things the way a
user does (by label, not by CSS path), wait for conditions, not for time,
and run against real services in the slot where possible. Also assert at
two points (for example the confirmation and the order history), so a
hard-coded answer does not pass.

## What good tests look like

- Test behaviour through the interface callers use, not private methods
  or internal call order.
- One behaviour per test; the name states the behaviour and the
  condition.
- Deterministic: no real clock, randomness, network or shared state.
  Inject them (they are true external dependencies).
- Fixed, readable test data; no IDs or values that depend on run order.
- Cover the unhappy paths named in the criteria.
- Fakes over mocks where possible: a small in-memory implementation
  beats a mock that restates the implementation.

## Property-based tests

Use them where a rule must hold for all inputs, for example: idempotence,
round-trips (encode then decode), ordering, conservation (totals never
change), determinism (same input, same output), or bounds. State the
property in the test name. Keep any failing example the tool finds as a
regular regression test.

## Contracts between components

When a task changes an interface another component or service consumes
(API, event, message schema), add or update a contract test on the
provider side that pins what consumers rely on: fields, types, error
shapes, ordering where it matters. A breaking change needs the
change-by-expansion path in `software-design`, not just a new test.

## Concurrency and idempotency

When a criterion involves concurrent requests, retries or duplicate
messages:

- Test the race directly: run competing operations concurrently against
  real storage in the slot (not mocks), and assert the invariant (no
  double booking, no double charge, totals conserved).
- Test idempotency by repeating the same request or message and asserting
  the observable result and stored state do not change after the first.
- Run the language's race detector or equivalent where one exists.
- A passing concurrency test is weak evidence; repeat it several times in
  the test and say so in your return.

## Legacy code without tests

Before changing behaviour in untested code, pin the current behaviour
around the change with characterization tests, then add the failing test
for the new behaviour. Keep the pinned scope as small as the change needs.

## Criteria that need a manual check

When the brief names a manual check for a criterion (for example visual
layout or a third-party sandbox that cannot be automated), automate
everything around it that you can, and list the manual check in your
return so the reviewer can mark the criterion `MANUAL_REQUIRED`. Never
mark a criterion manual on your own: only the brief or plan can.

## Replace, don't layer

When behaviour changes on purpose, update or delete the tests that pinned
the old behaviour. Do not add new tests beside contradicting old ones.
(During a refactor the opposite holds: characterization tests are frozen.)

## Focused evidence (factory PR flow)

- List the classes, functions and methods your diff adds or changes. Map
  each changed behaviour to a focused test and its criteria. Test private
  behaviour through a public entry point. For a mechanical edit, say why
  behaviour does not change. No artificial tests for generated code or docs.
- New behaviour and bugs: see the test fail first
  (`runtests.py <ticket> --red`, no commit needed). It must fail in a test,
  not in setup or import: add a stub if the code does not exist yet. Then fix
  the production code and leave the test file as it was. Any edit to that file
  voids the earlier failure, so finish the file first, or run `--red` again
  while the fix is absent. A go package counts all its `_test.go` files.
- In a repair, `submit` keeps the earlier failure of code you did not change,
  if you only append to the end of a Python test file: new undecorated
  `test...` functions or methods, or new classes, under names the file does
  not use yet. Put imports inside the new test. New `test_*.py` files are fine
  too. Any other change to test files, helpers or test configuration needs a
  fresh `--red` for every mapped symbol: put the old production code of that
  symbol back, record, restore. Code changed by the repair always needs its own.
  A runner that names no test file cannot prove this: record an exception.
  Cover boundaries and failures. Reuse a
  test that already shows the behaviour, and record that as the exception.
- Refactors: no failing run. Write or choose the characterization test, then
  run `runtests.py <ticket> --baseline` before you touch production code
  (no commit needed; only test files may differ from the ticket's base).
  Leave that test file as it is: any edit voids the baseline. After the
  change, map each changed or removed symbol to a test that has a baseline.
  Test extracted helpers too: a new helper may map to a test you add later,
  or to the characterization test that runs it. Neither `exception` nor
  `no_behaviour_change` replaces the baseline; the second is accepted only
  when a Python file differs in comments or layout alone. If you started too
  early, put the base production source back, record, then reapply the change.
  The baseline shows only what the test asserts. Helpers, fixtures and
  ignored files are not bound to it, so do not change them either.
- Removed and renamed behaviour needs a mapping too: `path::name` for a
  removed or old name (a caller or regression test is enough),
  `path::Class.method` for methods (Go: `path::Receiver.Method`),
  `path::<module>` for code outside any class or function,
  `path::<removed>` for a deleted file, `path::<file>` for languages other than
  Python, Go and PHP (such as TS and TSX), or when the file cannot be analyzed
  or only blank lines changed. `submit` names every missing key in one refusal:
  copy those keys exactly.
  `no_behaviour_change` with a reason is accepted, except as above for
  refactors.
- After committing: `runtests.py <ticket> --map <mapping.json>`. A sentence
  claiming success is not evidence.
- No `make check`, blanket smoke, mutation run or full suite locally. Bounded
  integration, smoke, lint or type checks only as scoped selectors. No safe
  selector for a change: return BLOCKED.

## Never

- Skip, disable or mark as expected-to-fail a test to get green.
- Change a test's expected value to match the code without checking that
  the code is right.
- Leave a selected test red at the end of a task.
