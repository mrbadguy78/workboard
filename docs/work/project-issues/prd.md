---
status: approved
---

# Workboard: create and list issues in a project

Status: approved v2 (user approved the proposed assumptions; AC-5 example
corrected by the user at approval). Q-1 to Q-4 are decided.
Project: project-issues (ticket WB-3, one Story, one PR)
Owner: user
Idea: [idea.md](idea.md) (the user's request, unedited)

---

## Problem
The solo developer can create, list, rename and delete projects (WB-1,
[../projects/prd.md](../projects/prd.md); WB-2,
[../project-actions/prd.md](../project-actions/prd.md)), but a project
holds nothing. They have no place to record the work to do in a project
and find it again later.

## Users
One developer on their own machine. No accounts, no roles: anyone who can
open the local page can use every function, as in WB-1 and WB-2.

## What exists today (observable behaviour)
- One page, the project list, newest first, with create, rename and delete
  (delete asks for confirmation in a dialog and today has no further
  check). No page has its own address yet.
- Project names are trimmed of leading and trailing Unicode whitespace,
  blank names are rejected, and names have **no maximum length** (WB-1
  A-2, accepted). This story does not change project names.
- The project API accepts JSON only and answers with fixed error codes:
  400 `invalid_request`, 404 `not_found` (missing or malformed identifier;
  valid identifiers are 1 to 2147483647), 409 `name_taken`, 415
  `unsupported_media_type`, 422 `name_required`, 503 `unavailable`.
  Requests with a host other than `localhost` or `127.0.0.1` are refused;
  no CORS headers are sent.

## Scope
In scope:
- Open a project on its own page and return to the project list.
- Create an issue in a project by title; list that project's issues.
- Refuse deletion of a project that has issues.

Non-goals (excluded by the user):
- Editing or deleting issues. **Issue deletion is outside this story.**
  Consequence of the Q-1 decision: a project that has an issue cannot be
  deleted until a later story adds issue deletion.
- Workflow states, boards, accounts, new dependencies, a page redesign.

Not requested, so not built: issue description, numbers, dates, search,
sorting options, issue counts in the project list, live updates between
tabs.

## Requirements
- R-1: Each project has its own page at `/projects/<id>`. The user opens it
  from the project list and returns to the list. Reload, bookmark and the
  browser's Back button work. The page shows the project name, its issues,
  a clear empty state and one create action.
- R-2: The user can create an issue by title with the keyboard only and
  sees inline feedback for every result.
- R-3: A title is trimmed like a project name. A blank title is rejected.
  Titles are not unique.
- R-4: A title has at most 255 characters, counted after trimming. A longer
  title is rejected; the page never shortens the input.
- R-5: A rejected title stays in the field.
- R-6: A project's issues are listed newest first, stored in PostgreSQL and
  the same after a reload.
- R-7: Each project shows only its own issues. Renaming a project keeps
  its issues.
- R-8: A project that does not exist cannot receive an issue (404
  `not_found`, as for rename and delete today).
- R-9: Deleting a project that has at least one issue is refused with a
  clear message; the project and its issues are kept. Deleting a project
  with no issues works as in WB-2.
- R-10: The server enforces R-3, R-4, R-8 and R-9 for every request,
  whatever the page sends.

## Glossary
| Term | Meaning | Not to be confused with |
|---|---|---|
| Project, Name, Project list, Empty state, Inline feedback, Rename, Delete, Confirmation | As in the WB-1 and WB-2 PRDs. | |
| Issue | A piece of work the user records in one project. In this story it has only a title. | Ticket (the factory's WB-n work items) |
| Title | The text that names an issue. | Name (of a project) |
| Character | One Unicode code point (A-12). | Byte; UTF-16 code unit |
| Project page | The page of one project at `/projects/<id>`: its name, its issue list and the create issue form. | Project list |
| Issue list | The issues of one project on its project page, newest first. | Project list |
| Nonempty project | A project with at least one stored issue. | |

## Feature
| Order | Feature slug | What the user can do afterwards | Criteria |
|---|---|---|---|
| 1 | project-issues | Open a project, record issues by title and find them again | AC-1 to AC-13 |

## Acceptance criteria
Unless a scenario says otherwise, the project list is "Beta", "Alpha"
(newest first) and neither project has issues. Texts in quotes are the
proposed texts of A-8.

**AC-1: Open a project and return to the list**
```gherkin
Scenario: Open and go back
  When the user activates the project name "Alpha" in the project list
  Then the address is /projects/<id of Alpha>
  And the project page shows the heading "Alpha" with keyboard focus on it
  When the user activates "Back to projects"
  Then the project list "Beta", "Alpha" is shown
  And keyboard focus is on the project name "Alpha" in the list

Scenario: Reload, direct address and browser Back
  Given the project page of "Alpha" is open
  When the user reloads the page
  Then the project page of "Alpha" is still shown
  When the user uses the browser's Back button
  Then the project list is shown
  When the user opens /projects/<id of Alpha> directly in a new tab
  Then the project page of "Alpha" is shown
```

**AC-2: Empty state**
```gherkin
Scenario: Project without issues
  When the user opens "Alpha"
  Then the page shows "No issues yet." and no issue list items
  And it shows one "Issue title" field and one "Create issue" button
```

**AC-3: Create an issue**
```gherkin
Scenario: Create with Enter or the button
  Given the project page of "Alpha" is open
  When the user types "Fix login" in the issue title field and presses Enter (or activates "Create issue")
  Then the issue list shows "Fix login" at the top
  And inline feedback says: Issue "Fix login" created.
  And the issue title field is empty and has keyboard focus
```

**AC-4: Title rules (trim, blank, length, repeats)**
```gherkin
Scenario Outline: Create an issue with <input>
  When the user creates an issue in "Alpha" with <input>
  Then the result is <result>

  Examples:
    | input                        | result                                                  |
    | "  Fix login \t"             | created with the title "Fix login"                      |
    | "Fix  login"                 | created with the title "Fix  login"                     |
    | ""                           | rejected: Enter an issue title.                         |
    | " \t "                       | rejected: Enter an issue title.                         |
    | "a" x 255                    | created, the stored title is "a" x 255                  |
    | "a" x 256                    | rejected: Use at most 255 characters for the issue title. |
    | "  " + "a" x 255 + "  "      | created, the stored title is "a" x 255                  |
    | "a" x 255 + "é"              | rejected: Use at most 255 characters for the issue title. |
    | "é" (U+00E9) x 255           | created                                                 |
    | "😀" (U+1F600) x 255         | created                                                 |
    | "😀" (U+1F600) x 256         | rejected: Use at most 255 characters for the issue title. |

Scenario Outline: A rejected title keeps the input
  When the user creates an issue in "Alpha" with <input>
  Then the issue title field still contains exactly <input> and has keyboard focus
  And no issue is stored

  Examples:
    | input      |
    | "   "      |
    | "a" x 256  |

Scenario: The page never shortens a title
  When the user types or pastes "a" x 300 in the issue title field
  Then the field contains all 300 characters
  And a create attempt is rejected as above, never stored as a shorter title

Scenario: Repeated titles are allowed
  Given "Alpha" has the issue "Fix login"
  When the user creates "Fix login" and then "fix login" in "Alpha"
  Then three issues are stored and listed
```

**AC-5: Newest first, stored after reload**
```gherkin
Scenario: Order and reload
  When the user creates "A", then "B", then "C" in "Alpha"
  Then the issue list is "C", "B", "A"
  When the user reloads the page
  Then the issue list is still "C", "B", "A"
```

**AC-6: Each project has its own issues**
```gherkin
Scenario: Isolation
  Given "Alpha" has the issue "Fix login" and "Beta" has no issues
  When the user opens "Beta"
  Then the page shows "No issues yet."
  When the user creates "Write docs" in "Beta" and opens "Alpha"
  Then the issue list of "Alpha" is "Fix login" only
```

**AC-7: Rename keeps the issues**
```gherkin
Scenario: Rename a project that has issues
  Given "Alpha" has the issues "B", "A" (newest first)
  When the user renames "Alpha" to "Gamma" in the project list and opens "Gamma"
  Then the heading is "Gamma" and the issue list is "B", "A"
```

**AC-8: A missing project cannot receive an issue**
```gherkin
Scenario: Deleted in another tab
  Given the project page of "Alpha" is open and "Alpha" was deleted in another tab
  When the user creates the issue "Fix login"
  Then the page says: This project no longer exists.
  And the create issue form is not shown, and "Back to projects" is shown
  And no issue is stored

Scenario Outline: Address of a project that is not stored
  When the user opens /projects/<id>
  Then the page says: This project no longer exists.
  And "Back to projects" is shown and no create issue form

  Examples:
    | id                       |
    | the id of a deleted one  |
    | abc                      |
    | 0                        |
    | -1                       |
    | 2147483648               |
```

**AC-9: A nonempty project cannot be deleted**
```gherkin
Scenario: Refuse deletion of a nonempty project
  Given "Alpha" has the issue "Fix login"
  When the user deletes "Alpha" and confirms
  Then the dialog stays open and says: Project "Alpha" has issues and cannot be deleted.
  And keyboard focus is inside the dialog
  When the user cancels the dialog and reloads
  Then the project list is "Beta", "Alpha" and "Alpha" still has "Fix login"

Scenario: An empty project is deleted as before
  When the user deletes "Beta" (no issues) and confirms
  Then the WB-2 behaviour holds: Project "Beta" deleted.

Scenario: Delete and create at the same time
  Given "Alpha" has no issues
  When a delete of "Alpha" and the creation of an issue in "Alpha" arrive at the same time
  Then either the delete succeeds, the creation answers 404 not_found and no issue is stored
  Or the issue is stored and the delete is refused
  And there is never a stored issue whose project does not exist
```

**AC-10: The server enforces the rules**
```gherkin
Scenario Outline: Request that bypasses the page
  Given "Alpha" is stored with the issue "Fix login"
  When <request> is sent directly to the server
  Then the server answers <response>
  And the stored projects and issues are unchanged

  Examples:
    | request                                                                    | response                                |
    | create an issue in "Alpha" with the title "  "                             | 422 title_required                      |
    | create an issue in "Alpha" with a title of "a" x 256                       | 422 title_too_long                      |
    | create an issue in "Alpha" with a body that is not application/json        | 415 unsupported_media_type              |
    | create an issue with a body that is not a JSON object with a text "title"  | 400 invalid_request                     |
    | create or list issues of a project id that is not stored, abc, 0, -1 or 2147483648 | 404 not_found                   |
    | delete "Alpha"                                                             | 409 project_not_empty                   |
    | create or list issues with the host "attacker.example"                     | 400                                     |
    | create or list issues with an Origin of another site                       | no Access-Control-Allow-Origin header   |
```

**AC-11: Titles are shown as text**
```gherkin
Scenario: Title with markup
  When the user creates the issue "<img src=x onerror=alert(1)>"
  Then the issue list and the feedback show exactly those characters
  And the stored title is exactly those characters
  And no script runs
```

**AC-12: Server or database failure**
```gherkin
Scenario: Create fails
  Given the database cannot be reached
  When the user creates the issue "Fix login"
  Then the server answers 503 unavailable
  And inline feedback says: Could not save the issue. Try again.
  And the issue title field still contains "Fix login"

Scenario: Load fails
  Given the database cannot be reached
  When the user opens "Alpha"
  Then the page says: Could not load the issues. Reload the page to try again.

Scenario: No internals exposed
  Then no feedback or server answer for issues contains a stack trace, query text, class name or internal identifier
```

**AC-13: Keyboard and accessible structure**
```gherkin
Scenario: Keyboard only
  Then each project name in the list is a link reachable with Tab and activated with Enter
  And "Back to projects", the issue title field and "Create issue" are reachable with Tab
  And the issue title field has the visible label "Issue title"
  And feedback is announced to screen readers, as on the project list
  And every focusable element shows a visible focus indicator
```

## Constraints
- Stack, commands and ports per `CLAUDE.md` and `ENVIRONMENT.md`. No new
  dependencies.
- WB-1 and WB-2 texts and behaviour stay unchanged, except the deletion
  rule (R-9). Project names keep having no length limit.
- The schema change only adds; existing projects are kept unchanged.
- Tests use disposable data only, never the user's real data.

## Security-relevant behaviour
- No authentication, as in WB-1: acceptable only because the application
  binds to 127.0.0.1 and is never deployed.
- The server validates every issue request (AC-10); checks on the page are
  convenience only. Issue requests accept only `application/json`, so a
  cross-site HTML form cannot create an issue. Untrusted hosts are refused
  and no CORS headers are sent.
- The project identifier from the address is validated by the server
  before any query; queries are parameterised. Isolation (AC-6) is
  enforced by the server, not by the page.
- Titles are shown as text, never as markup (AC-11).
- Errors carry no stack traces, queries or internal identifiers (AC-12).
- The deletion rule holds under a race (AC-9): no issue is lost through a
  project delete and no issue is left without its project.

## Decisions and assumptions
| ID | Decision or assumption | Answer | Why | Status |
|---|---|---|---|---|
| A-1 | Deletion of a nonempty project (Q-1) | Refuse with 409 `project_not_empty`; the dialog stays open with the A-8 text; data kept. Empty projects: WB-2 unchanged. | User's answer to Q-1. | confirmed |
| A-2 | Project page address (Q-2) | Each project has its own address, `/projects/<id>`. | User's answer to Q-2. | confirmed |
| A-5 | Title length (Q-3) | At most 255 characters; 256 or more is rejected by the server with 422 `title_too_long`. | User's answer to Q-3. | confirmed |
| A-6 | What an issue shows (Q-4) | The title only. | User's answer to Q-4. | confirmed |
| A-12 | How the length is counted | After trimming (surrounding whitespace never counts, as for the blank rule). One character is one Unicode code point, as PostgreSQL counts characters of a length-limited text column in a UTF-8 database: "é" (U+00E9) and "😀" count as one each; a letter plus a combining accent counts as two. The page does not cut or block input; if it checks before sending, it counts the same way as the server. | Consistent with the trim rule and with how the database counts. The database encoding (UTF-8) is assumed, not verified. | confirmed |
| A-3 | How a project is opened | The project name in each list row becomes a link; Rename and Delete stay as in WB-2. A "Back to projects" link at the top of the project page. | Smallest change to the existing row; no redesign. | confirmed |
| A-4 | Title trim and comparison | Same trim as project names (leading and trailing Unicode whitespace; inner whitespace kept). No case folding, no uniqueness. | User: "trim titles", "allow repeated titles". | confirmed |
| A-8 | Texts | Heading: the project name. Empty: `No issues yet.` Field label: `Issue title`. Button: `Create issue`. Created: `Issue "<title>" created.` Blank: `Enter an issue title.` Too long: `Use at most 255 characters for the issue title.` Failed: `Could not save the issue. Try again.` Load failed: `Could not load the issues. Reload the page to try again.` Missing: `This project no longer exists.` (existing text). Back: `Back to projects`. Nonempty delete: `Project "<name>" has issues and cannot be deleted.` | Fixed texts in the WB-1 style; no server text is shown. | confirmed |
| A-9 | Focus | Opening a project: its heading. After create (success or rejection): the title field. "Back to projects": that project's name link in the list. Refused delete: inside the dialog. | Focus stays where the user works (WB-2 style). | confirmed |
| A-10 | New server error codes | 422 `title_required`, 422 `title_too_long`, 409 `project_not_empty`; all other answers reuse the existing codes. | Same shape and style as the existing codes. | confirmed |
| A-11 | Other tabs | No live update; another tab's changes appear after a reload. A create in a deleted project shows the missing state (AC-8). | Not requested. | confirmed |

A-7 (newest first) was removed: it is the user's own requirement (R-6).

## Questions for the user
None open. Q-1 to Q-4 are answered (A-1, A-2, A-5, A-6).

## Risks
- Medium. First schema change since WB-1 on a table that holds the user's
  data (additive only). It changes approved WB-2 behaviour for nonempty
  projects (R-9), and the refusal must hold under a race (AC-9). It adds
  the first page address and navigation (Back, reload, focus).
- Security trigger areas: untrusted input stored and rendered, database
  queries built from an address identifier. If the ticket has high risk or
  `security_trigger`, `pod.py merge` requires an approving GitHub review of
  the current head by a non-author login listed in `authority.approvers`.
  Workboard's policy lists no approvers, so in that case a human performs
  a supervised merge. A merge flag such as `--approve-risk` does not
  satisfy this rule.
- No Spec Critic needed: Q-1 was answered with the refusal rule.

## Verdict
GO: the request is specific, Q-1 to Q-4 are decided and every criterion
can be tested automatically. The remaining proposed assumptions each have
a safe default and are accepted on approval.
