---
status: approved
---

# Workboard: create and list projects

Status: approved v1 (user authorised within the brief's scope; Q-1 and Q-2 take the recommended answers)
Project: workboard
Owner: user
Idea: [idea.md](idea.md) (the user's words, unedited)

---

## Problem
A solo developer wants a lightweight issue tracker for software work. The
first need is a place that holds their projects: they name a project once
and find it again when they come back. Today the application shell only
shows a heading, so nothing can be created or kept.

## Users
- Primary: one developer using the application on their own machine. There
  are no accounts and no roles. Anyone who can open the local page can use
  every function.

## What exists today
- `src/Controller/HomeController.php`: `GET /` renders
  `templates/home.html.twig`, which mounts the React app.
- `assets/App.tsx`: renders `<main><h1>Workboard</h1></main>` only.
- `src/Controller/HealthController.php`: `GET /health` checks the database.
- `config/packages/doctrine.yaml`: Doctrine ORM with PostgreSQL, attribute
  mapping in `src/Entity/`. `src/Entity/`, `src/Repository/` and
  `migrations/` are empty.
- Tests: `tests/SmokeTest.php`, `assets/tests/smoke.test.tsx`.

## Scope of the first release
In scope:
- Create a project by name.
- List the projects.
- Keep projects in PostgreSQL so they are still listed after a page reload.
- One page: keyboard accessible, with an empty state, one obvious create
  action, and concise inline feedback.

Non-goals (not in this release):
- Accounts, sign-in or any authentication: the user excluded accounts.
- Boards and tickets: excluded by the user for the first release.
- Integrations with other tools: excluded by the user.
- Deployment or hosting: the application stays local.
- Rename, edit or delete of a project; search; filtering; pagination: not
  requested.

Later (candidates, not planned): boards, tickets, project rename and delete.

## Requirements
- R-1: The user can create a project by entering a name and submitting it
  with one create action.
- R-2: The name is trimmed of leading and trailing whitespace before it is
  checked and stored.
- R-3: A blank name (empty, or whitespace only) is rejected.
- R-4: A name equal to an existing project name, ignoring case, is
  rejected.
- R-5: The page lists all projects. With no projects, it shows an empty
  state.
- R-6: Projects are stored in PostgreSQL and are listed again after a page
  reload and after the application restarts.
- R-7: Every result of a create attempt (success or rejection) is shown as
  short inline feedback on the page.
- R-8: Every function on the page can be used with the keyboard only.
- R-9: The server enforces R-2 to R-4 for every request, whatever the page
  sends.

## Glossary
| Term | Meaning in this project | Not to be confused with |
|---|---|---|
| Project | A named item the user creates. In this release it has only a name. | Board, ticket (not in this release) |
| Name | The text the user enters for a project, after trimming. | The raw input before trimming |
| Project list | The list of all projects shown on the page. | |
| Empty state | What the page shows when there are no projects. | An error |
| Inline feedback | A short message shown on the page next to the create form, not in a pop-up or dialog. | Browser alerts |

## Features
| Order | Feature slug | What the user can do afterwards | Criteria |
|---|---|---|---|
| 1 | project-list | Create projects by name and see them again after reload | AC-1 to AC-10 |

## Acceptance criteria

**AC-1: Empty state** (feature: project-list)
```gherkin
Scenario: No projects exist
  Given no projects are stored
  When the user opens the page
  Then the page shows an empty-state message that says there are no projects yet
  And the page shows the name field and the create button
  And no project list items are shown
```

**AC-2: Create a project** (feature: project-list)
```gherkin
Scenario: Valid name
  Given no project named "Alpha" exists, in any case
  When the user enters "Alpha" and submits
  Then the project list contains "Alpha"
  And inline feedback says the project "Alpha" was created
  And the name field is empty and keeps keyboard focus
  And the empty-state message is no longer shown
```

**AC-3: Name is trimmed** (feature: project-list)
```gherkin
Scenario Outline: Leading and trailing whitespace is removed
  Given no projects are stored
  When the user submits the name <input>
  Then the stored and listed name is <stored>

  Examples:
    | input              | stored         |
    | "  Alpha  "        | "Alpha"        |
    | "\tAlpha\n"        | "Alpha"        |
    | "Alpha Beta"       | "Alpha Beta"   |
    | " Alpha  Beta "    | "Alpha  Beta"  |
```

**AC-4: Blank name is rejected** (feature: project-list)
```gherkin
Scenario Outline: Empty or whitespace-only name
  Given the project list contains "Alpha"
  When the user submits the name <input>
  Then no project is created
  And the project list still contains only "Alpha"
  And inline feedback next to the name field says a name is required
  And the name field keeps keyboard focus

  Examples:
    | input   |
    | ""      |
    | "   "   |
    | "\t\n"  |
```

**AC-5: Duplicate name is rejected, ignoring case** (feature: project-list)
```gherkin
Scenario Outline: Name matches an existing project
  Given the project list contains "Alpha"
  When the user submits the name <input>
  Then the result is <result>

  Examples:
    | input      | result                                    |
    | "Alpha"    | rejected: a project with this name exists |
    | "alpha"    | rejected: a project with this name exists |
    | " ALPHA "  | rejected: a project with this name exists |
    | "Alpha2"   | created as "Alpha2"                       |
    | "Alph"     | created as "Alph"                         |

Scenario: Rejected duplicate keeps the input
  Given the project list contains "Alpha"
  When the user submits "alpha"
  Then no project is created
  And inline feedback next to the name field says a project with this name already exists
  And the name field still contains "alpha"
```

**AC-6: Projects survive reload and restart** (feature: project-list)
```gherkin
Scenario: Reload
  Given the user created "Alpha" and "Beta"
  When the user reloads the page
  Then the project list contains "Alpha" and "Beta"

Scenario: Application restart
  Given the user created "Alpha"
  When the application containers are stopped and started again without removing volumes
  Then the project list contains "Alpha"
```

**AC-7: Keyboard use** (feature: project-list)
```gherkin
Scenario: Create with the keyboard only
  Given the page is open
  When the user moves focus with Tab to the name field, types "Alpha" and presses Enter
  Then "Alpha" is created as in AC-2

Scenario: Accessible structure
  Given the page is open
  Then the name field has a visible label
  And the create button can be reached with Tab and activated with Enter or Space
  And inline feedback is announced to screen readers (a live region, or an error linked to the field)
  And every focusable element shows a visible focus indicator
```

**AC-8: Server-side validation** (feature: project-list)
```gherkin
Scenario: Request that bypasses the page
  Given the project list contains "Alpha"
  When a create request is sent directly to the server with the name "   " or "ALPHA"
  Then the server rejects it with a client-error response and a short reason
  And no project is created

Scenario: Two identical creates at the same time
  Given no project named "Alpha" exists
  When two create requests with "Alpha" and "alpha" arrive at the same time
  Then exactly one project is stored
  And the other request is rejected as a duplicate
```

**AC-9: Names are shown as text** (feature: project-list)
```gherkin
Scenario: Name contains markup
  Given no projects are stored
  When the user creates the project "<script>alert(1)</script>"
  Then the project list shows exactly the characters "<script>alert(1)</script>"
  And no script runs
```

**AC-10: Server or database failure** (feature: project-list)
```gherkin
Scenario: Database unavailable on create
  Given the database cannot be reached
  When the user submits "Alpha"
  Then inline feedback says the project could not be saved and to try again
  And the name field still contains "Alpha"
  And the feedback contains no stack trace, query text, or internal identifier

Scenario: Database unavailable on load
  Given the database cannot be reached
  When the user opens the page
  Then the page says the projects could not be loaded
  And it does not show the empty-state message
  And the message contains no stack trace, query text, or internal identifier
```

## Constraints
- Stack per `CLAUDE.md`: Symfony 7.4, FrankenPHP, PostgreSQL, Doctrine,
  React, TypeScript, Vite. Commands per `ENVIRONMENT.md`.
- Local only. Published ports bind to 127.0.0.1 (`CLAUDE.md`).
- No new infrastructure.

## Security-relevant behaviour
- No authentication. Anyone who can reach the local page may create and
  list projects. This is acceptable only because the application binds to
  127.0.0.1 and is never deployed.
- The server validates every create request (AC-8); the page's checks are
  for convenience only.
- Project names are user input: they are shown as text, never as markup
  (AC-9), and are stored with parameterised queries.
- Errors shown to the user carry no stack traces, queries or internal
  identifiers (AC-10).
- Project names are not personal data; no special logging rules apply
  beyond the above.

## Assumptions (to confirm)
| ID | Assumption | Recommended answer | Why | Status |
|---|---|---|---|---|
| A-1 | Order of the project list | Newest first | The project just created appears at the top, next to its feedback. See Q-2. | accepted |
| A-2 | Maximum name length | No product limit in this release; long names wrap on the page | The user set no limit. See Q-1. | accepted |
| A-3 | What "trim" removes | Leading and trailing whitespace, including tabs, line breaks and other Unicode whitespace. Inner whitespace is kept as entered (AC-3). | Least surprising; does not change what the user typed inside the name. | accepted |
| A-4 | What "ignoring case" means for non-English letters | Unicode case-insensitive comparison, so "Ärger" and "ärger" are duplicates | The user said "ignoring case" without limiting it to A-Z. | accepted |
| A-5 | Feedback wording | Created: `Project "<name>" created.` Blank: `Enter a project name.` Duplicate: `A project with this name already exists.` Failure: `Could not save the project. Try again.` | Short and specific; the exact text is not a user decision so far. | accepted |
| A-6 | Where the create action lives | One name field and one "Create project" button above the project list, on the existing page at `/` | "One obvious create action"; no dialog needed. | accepted |
| A-7 | Success feedback stays visible | Until the next create attempt | Concise and does not need a timer. | accepted |

## Questions for the user (ranked)
1. **Q-1: Should project names have a maximum length?** Options: (a) no
   limit in this release; (b) a limit you choose, for example 100
   characters, with names longer than that rejected. Recommended: (a),
   because you did not ask for a limit. If you choose (b), give the number;
   the criteria will then show exact examples at the limit and one
   character over it.
2. **Q-2: In which order should projects be listed?** Options: (a) newest
   first; (b) oldest first; (c) alphabetical, ignoring case. Recommended:
   (a), because the project you just created appears at the top, next to
   its feedback.

## Risks
- Low. The scope is small and the shell already has the database and the
  page. The only design choice that affects data is how case-insensitive
  uniqueness is enforced (AC-8, A-4); the Planner decides this.

## Verdict
GO: the problem is clear, every criterion can be tested automatically, and
the open questions have safe defaults that do not block the design.
