# <Project title>

Status: draft v<n> | approved
Project: <project-slug>
Owner: <user>
Idea: [idea.md](idea.md) (the user's words, unedited)

---

## Problem
<Who has the problem, what it costs them today, how they cope now.
Facts from research cite a source in research/notes.md.>

## Users
<Primary and secondary users, their situation, their permissions.>

## Goals and success metrics
| Goal | Metric | Target | Source of the number |
|---|---|---|---|
| <outcome> | <how it is measured> | <value with unit> | <user decision / ASSUMPTION A-n> |

## Scope of the first usable version (MVP)
In scope:
- ...

Non-goals (not in this project, with the reason):
- ...

Later (candidate follow-ups, not planned):
- ...

## Requirements
- R-1: <what the product must do; each is covered by acceptance criteria>

## Design
<Leave out for backend-only work. The existing screen whose approved pattern is
reused, or the approved design: [prototype](design/index.html),
[notes](design/README.md). The dispatcher adds that link before approval,
and a few observable visual requirements to the acceptance criteria.>

## Glossary
| Term | Meaning in this project | Not to be confused with |
|---|---|---|

## Features
Each feature delivers something a user can use on its own. Features are
built in this order.

| Order | Feature slug | What the user can do afterwards | Criteria |
|---|---|---|---|
| 1 | <slug> | <outcome> | AC-1, AC-2 |

## Acceptance criteria

**AC-1: <short name>** (feature: <slug>)
```gherkin
Scenario: <happy path>
  Given <state>
  When <action>
  Then <observable outcome>

Scenario: <unhappy path>
  Given <state>
  When <action>
  Then <observable outcome>
```

## Constraints
- <compatibility, data, compliance, performance numbers with units>

## Security-relevant behaviour
- <who may do what; what must never be exposed, stored or logged>

## Assumptions (to confirm)
Each assumption is something the user has not decided yet. The draft
uses the recommended answer until the user confirms or changes it.

| ID | Assumption | Recommended answer | Why | Status |
|---|---|---|---|---|
| A-1 | <what is assumed> | <recommendation> | <evidence or reasoning> | open / confirmed / changed |

## Questions for the user (ranked)
Decisions only the user can make, most consequential first.

1. **Q-1: <question>** Options: (a) ... (b) ... Recommended: (a), because ...

## Risks
- <what could make this the wrong thing to build, and how we would notice>

## Verdict
GO | GO WITH SPIKE (<unknown>) | NO-GO (<reason>)
