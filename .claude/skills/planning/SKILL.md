---
name: planning
description: "Stage 2 of the agentic workflow: turn an approved brief part 1 into a design (brief part 2), a threat model, ADRs where warranted, and a structured task plan (tasks.yaml) of small, typed, verifiable slices with dependencies, languages, skills and verification commands. Also decides when a spike is justified. Use when a brief is approved and work must be planned, when the user asks for a plan, design, task breakdown or spike, or when the Planner agent starts. Not for writing production code."
---

# Planning (design and task slicing)

Input: an approved `brief.md` part 1. Output: `brief.md` part 2,
`tasks.yaml`, and ADRs only where they pass the ADR test. Templates:
[templates/design.md](templates/design.md),
[templates/tasks.yaml](templates/tasks.yaml).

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

## 3. Design (brief part 2)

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
  **Critical journeys**: name one to three user journeys that must never
  break (the ones you would be woken up for: sign-up, log-in, pay), and
  how each is tested end to end with one command. Ask the user to confirm
  the list; the code shows what the app can do, not what the business
  cares about. Cut the first journey test as its own early task, from the
  most complex journey, so seeding, log-in and third-party fakes are
  solved once. List the journey test files in `.agentic-kit/protected-paths`
  after the user approves them; CI runs them on every PR.
- **Environment needs**: services, containers, languages per path, CI
  changes for the Platform Engineer.
- **Risks and rollout**: what could go wrong, feature flags, migration
  order, rollback.

Write an ADR only for decisions that pass the ADR test in
`software-architecture`. List the ADRs (new and existing) that constrain
a task in its `read_first`, so the Implementer and Reviewer read them.
Name every new ADR in the plan summary: the user reads new ADRs at the
plan gate, and a plan with a new ADR always needs the user's approval.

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
permitted test selectors using the policy's runners. Docs, spikes and purely
technical work may give `alternative_evidence` with a reason instead.

**Acceptance**: prefer a reproducible automated check that the available tools
can run. Persistence across a restart, keyboard use and visible focus, for
example, can often be tested in a headless browser. Name a human check only
when no available tool can decide the criterion. State in the ticket what the
person checks and why it cannot be automated. Never drop or replace a manual
check that the approved spec requires.

Set no state fields: the controller owns them and rejects them. Stop when
every ticket is ready. You get one plan and at most one revision.
