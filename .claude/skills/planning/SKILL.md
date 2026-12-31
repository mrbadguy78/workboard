---
name: planning
description: "Turns an approved spec into a short design, a threat model, ADRs where warranted, and small, typed, verifiable work items with dependencies and checks. Also decides when a spike is justified. Use when an approved spec must be planned, when the user asks for a plan, design, task breakdown or spike, or when the Planner agent starts. Not for writing production code."
---

# Planning (design and task slicing)

Input: the approved PRD. Output: one proposal per executable ticket
([templates/ticket.md](templates/ticket.md)), and ADRs only where they pass
the ADR test.

Use with `software-architecture` for system-level choices, `software-design`
for module-level choices, `security` for the threat model, and the
language skill(s) of the stack once known.

## 1. Understand the current system first

- Read the code the feature touches, the project's conventions
  (CLAUDE.md, AGENTS.md, ADRs, overlay skills) and `ENVIRONMENT.md`.
- Write down what exists, with file paths. Never design against an
  imagined system.
- Prefer extending existing structures and conventions over introducing
  new ones; a new pattern needs a named reason.

## 2. Spikes: only for a real unknown

Run a spike only when one specific question could change the design and
cannot be answered by reading docs or code:

- One question, written down before starting, with a time box.
- Throwaway code on a scratch branch (`spike/<slug>-<topic>`); it never
  merges.
- The verdict (answer, evidence, consequences) goes in
  `docs/work/<slug>/spikes/<topic>.md` and is cited in the design.
- Only the dispatcher reserves a spike. Return the question, why it could
  change the design, and the evidence you expect.

## 3. Design notes

Write them under Details in each proposal.

Keep it as short as the change allows. Cover:

- **Approach**: the chosen design, plus rejected alternatives and why.
- **Interfaces and contracts**: new or changed public interfaces, API
  shapes, events, schemas, and their compatibility with existing callers.
- **Data**: schema changes, migrations, backfills, data ownership.
- **Threat model** (`security`): assets, entry points, trust boundaries,
  threats that apply, and the mitigation for each.
- **Testing strategy**: which criteria are tested at which level, where
  property-based or contract tests apply, and any criterion that can
  only be checked manually (named check, who performs it).
- **Environment needs**: services, containers, languages per path, CI
  changes for the Platform Engineer.
  Changes to environment, CI or protected files are separate
  owner-controlled maintenance, not a ticket: name them in your return.
- **Risks and rollout**: what could go wrong, feature flags, migration
  order, rollback.

Write an ADR only for decisions that pass the ADR test in
`software-architecture`. List the ADRs (new and existing) that constrain
a task in its `read_first`, so the Implementer and Reviewer read them.
Name every new ADR in your return.

## 4. Tickets

One proposal per executable leaf in `<repo>-factory/proposals/<ID>.md`, from
`templates/ticket.md`. Epic = project, Story = milestone, Task = part of an
oversized Story. A small Story is executable as it is. Never schedule a
parent and its children. One leaf, one branch, one worktree, one PR.

Split only for independent behaviours, an unresolved boundary, or separately
testable delivery. No mandatory technical subtasks, class-by-class plans,
line limits or speculative design. Use ordinary `depends_on`; no stacks.

**Ready** means: stable id and parent mapping (`epic`, optional `parent`),
approved spec path and digest, goal, exclusions, known constraints, criteria
ids the spec defines, declared paths, dependencies, explicit risk, and
permitted test selectors using the policy's runners. Docs and purely
technical work may give `alternative_evidence` with a reason instead.

**Acceptance**: prefer a reproducible automated check that the available tools
can run. Persistence across a restart, keyboard use and visible focus, for
example, can often be tested in a headless browser. Name a human check only
when no available tool can decide the criterion. State in the ticket what the
person checks and why it cannot be automated. Never drop or replace a manual
check that the approved spec requires.

**UI tickets**: a ticket that adds or changes a screen gets `ui-ux-design` in
`skills`. In `read_first`, name the approved screen it reuses or the two files
of the design that the spec links. The first UI `feature` ticket also lists
`docs/work/<slug>/design` in `touches`, so its PR carries the design; other
tickets that need the design depend on it. Backend tickets get no design
files and no `ui-ux-design`.

**Merge authority**: `pod.py merge` accepts a ticket with `risk: high` or
`security_trigger: true` only after an approving GitHub review by a login in
the policy's `authority.approvers` other than the PR author. Name these
tickets in your return, and say when the policy lists no such approver: a
human must then merge.

Set no state fields: the controller owns them and rejects them. Stop when
every ticket is ready. You get one plan and at most one revision.
