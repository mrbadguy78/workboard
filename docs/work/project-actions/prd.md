---
status: approved
---

# Workboard: rename and delete projects

Status: approved v2 (user approved all assumption defaults; Q-1 answered (b), modal dialog)
Project: project-actions (ticket WB-2, one Story, one PR)
Owner: user
Idea: [idea.md](idea.md) (the user's request, unedited; saved by the orchestrator)

---

## Problem
The solo developer can create and list projects (WB-1,
[../projects/prd.md](../projects/prd.md)) but cannot fix a wrong name or
remove a project they no longer need. Today the only way out is to edit the
database by hand.

## Users
One developer on their own machine. No accounts, no roles: anyone who can
open the local page can use every function (as in WB-1).

## What exists today
- `src/Entity/Project.php`: trims the name, rejects a blank name
  (`BlankProjectName`), derives `name_key` (Unicode case folding, SHA-256)
  in the constructor only. Uniqueness is the unique constraint on
  `name_key` ([ADR 0001](../../adr/0001-project-name-uniqueness-key.md)).
- `src/Controller/ProjectController.php`: `GET` and `POST /api/projects`,
  JSON only (415 otherwise), fixed error codes `name_required` (422),
  `name_taken` (409), `unavailable` (503).
- `src/EventListener/ApiExceptionListener.php`: fixed JSON bodies for every
  exception under `/api/`.
- `assets/projects/ProjectsPanel.tsx` and `assets/projects/api.ts`: create
  form, status region `#project-feedback`, project list newest first, empty
  state `No projects yet.`; fixed feedback texts only.
- Tests: `tests/Controller/ProjectApiTest.php`,
  `tests/Controller/ProjectApiUnavailableTest.php`,
  `tests/Entity/ProjectTest.php`, `assets/tests/projects.test.tsx`.

## Scope
In scope:
- Rename a project inline in the project list, with save and cancel.
- Delete a project permanently after a confirmation that names it.

Non-goals:
- Soft deletion, undo, trash or archive: excluded by the user.
- Redesign of the page, new dependencies, unrelated fixes, kit changes:
  excluded by the user.
- Bulk actions, a name length limit, reordering: not requested.

## Requirements
- R-1: The user can rename a project inline in the project list and save
  or cancel the change.
- R-2: A rename follows the WB-1 name rules: trimming, blank names
  rejected, names unique ignoring case. Changing only the case of the same
  project's name is allowed.
- R-3: The user can delete a project after a confirmation that names it.
  Cancel leaves the project unchanged. Deletion is permanent.
- R-4: Deleting the last project shows the empty state.
- R-5: Rename and delete can be used with the keyboard only.
- R-6: Every failure is shown as inline feedback.
- R-7: Changes persist after a page reload; other projects do not change.
- R-8: The server enforces R-2 and R-3 for every request, whatever the page
  sends.

## Glossary
| Term | Meaning | Not to be confused with |
|---|---|---|
| Project, Name, Project list, Empty state, Inline feedback | As in the WB-1 PRD. | |
| Rename | Change the name of an existing project, in its row of the project list. | Create |
| Rename field | The text field that replaces the name in the row while the user renames. | The create name field |
| Delete | Remove a project and its name permanently. | Soft deletion (not built) |
| Confirmation | A modal dialog over the page that names the project and asks the user to confirm or cancel the delete. | The browser's built-in confirm box |

## Feature
| Order | Feature slug | What the user can do afterwards | Criteria |
|---|---|---|---|
| 1 | project-actions | Rename and delete projects from the project list | AC-1 to AC-12 |

## Acceptance criteria
Unless a scenario says otherwise, the project list is "Beta", "Alpha"
(newest first). "The other project is unchanged" means its name, position
and stored record are the same after a reload.

**AC-1: Rename a project**
```gherkin
Scenario: Save with Enter or the Save button
  When the user activates "Rename" for "Alpha"
  Then the row shows a rename field that contains "Alpha" and has keyboard focus, with Save and Cancel buttons
  When the user replaces the text with "Gamma" and presses Enter (or activates Save)
  Then the row shows "Gamma" in the position "Alpha" had
  And inline feedback says: Project "Alpha" renamed to "Gamma".
  And keyboard focus is on the "Rename" button of "Gamma"
  When the user reloads the page
  Then the project list is "Beta", "Gamma"
```

**AC-2: Cancel a rename**
```gherkin
Scenario: Cancel with Escape or the Cancel button
  Given the rename field for "Alpha" contains "Gamma"
  When the user presses Escape (or activates Cancel)
  Then the row shows "Alpha" and no rename field
  And keyboard focus is on the "Rename" button of "Alpha"
  And after a reload the project list is "Beta", "Alpha"
```

**AC-3: Rename uses the name rules**
```gherkin
Scenario Outline: Rename "Alpha" to <input>
  When the user saves the rename of "Alpha" with <input>
  Then the result is <result>
  And "Beta" is unchanged

  Examples:
    | input      | result                                                        |
    | "  Gamma " | renamed to "Gamma"                                            |
    | "ALPHA"    | renamed to "ALPHA" (case-only change of the same project)     |
    | " alpha "  | renamed to "alpha"                                            |
    | "Alpha"    | saved, name stays "Alpha"                                     |
    | ""         | rejected: Enter a project name.                               |
    | " \t "     | rejected: Enter a project name.                               |
    | "beta"     | rejected: A project with this name already exists.            |
    | " BETA "   | rejected: A project with this name already exists.            |

Scenario: A rejected rename keeps the input
  When the user saves the rename of "Alpha" with "beta"
  Then the rename field stays open, contains "beta" and keeps keyboard focus
  And the feedback is shown next to the rename field
  And after a reload the project list is "Beta", "Alpha"
```

**AC-4: A rename frees the old name**
```gherkin
Scenario: Old name can be used again
  Given the user renamed "Alpha" to "Gamma"
  When the user creates a project "alpha"
  Then the project "alpha" is created
```

**AC-5: Delete asks for confirmation**
```gherkin
Scenario: Confirmation names the project
  When the user activates "Delete" for "Alpha"
  Then a modal dialog over the page says: Delete project "Alpha"? This cannot be undone.
  And it shows a "Delete" button and a "Cancel" button, and the "Cancel" button has keyboard focus

Scenario: Focus stays inside the open dialog
  Given the confirmation for "Alpha" is shown
  When the user presses Tab or Shift+Tab repeatedly
  Then keyboard focus moves only between the dialog's buttons
  And the rest of the page cannot be reached or activated until the dialog closes

Scenario: Cancel the delete with Escape or the Cancel button
  Given the confirmation for "Alpha" is shown
  When the user presses Escape (or activates Cancel)
  Then the dialog closes and "Alpha" is still listed
  And keyboard focus is on the "Delete" button of "Alpha"
  And after a reload the project list is "Beta", "Alpha"
```

**AC-6: Delete a project permanently**
```gherkin
Scenario: Confirm the delete
  Given the confirmation for "Alpha" is shown
  When the user activates its "Delete" button
  Then the dialog closes
  And "Alpha" is no longer listed and "Beta" is unchanged
  And inline feedback says: Project "Alpha" deleted.
  And keyboard focus is on the create name field
  And after a reload the project list is "Beta"
  And the user can then create a project "alpha"
```

**AC-7: Deleting the last project shows the empty state**
```gherkin
Scenario: Last project
  Given the project list is "Alpha"
  When the user deletes "Alpha" and confirms
  Then the page shows "No projects yet." and no project list items
  And after a reload the page still shows "No projects yet."
```

**AC-8: The project no longer exists**
```gherkin
Scenario Outline: Project was deleted in another tab
  Given "Alpha" is listed but was deleted in another browser tab
  When the user <action>
  Then the rename field or the dialog closes
  And "Alpha" is removed from the project list and "Beta" is unchanged
  And the page status region says: This project no longer exists.

  Examples:
    | action                                    |
    | saves the rename of "Alpha" with "Gamma"  |
    | confirms the delete of "Alpha"            |
```

**AC-9: Keyboard use and accessible structure**
```gherkin
Scenario: Keyboard only
  Given the page is open with "Beta" and "Alpha"
  Then each row's "Rename" and "Delete" buttons can be reached with Tab and activated with Enter or Space
  And each button's accessible name includes the project name, for example "Rename Alpha" and "Delete Alpha"
  And the rename field has a label that includes the project name
  And feedback is announced to screen readers (a live region, or an error linked to the field)
  And every focusable element shows a visible focus indicator
```

**AC-10: The server enforces the rules**
```gherkin
Scenario Outline: Request that bypasses the page
  Given the projects "Alpha" and "Beta" are stored
  When <request> is sent directly to the server
  Then the server answers <response> with a short reason
  And the stored projects are unchanged

  Examples:
    | request                                                  | response                       |
    | a rename of "Alpha" to "   "                             | client error, name required    |
    | a rename of "Alpha" to "BETA"                            | client error, name taken       |
    | a rename of "Alpha" whose body is not application/json   | client error, unsupported type |
    | a rename or delete of an identifier that is not stored   | client error, not found        |
    | a rename or delete of the identifier "abc" or "-1"       | client error, not found        |
    | a form-encoded POST to the delete address of "Alpha"     | client error, nothing deleted  |

Scenario: Two renames to the same name at the same time
  Given the projects "Alpha" and "Beta" are stored
  When a rename of "Alpha" to "Gamma" and a rename of "Beta" to "gamma" arrive at the same time
  Then exactly one of them succeeds
  And the other is rejected as name taken
```

**AC-11: Names are shown as text**
```gherkin
Scenario: Rename to markup
  When the user renames "Alpha" to "<img src=x onerror=alert(1)>"
  Then the list, the feedback and a later delete confirmation show exactly those characters
  And no script runs
```

**AC-12: Server or database failure**
```gherkin
Scenario: Rename fails
  Given the database cannot be reached
  When the user saves the rename of "Alpha" with "Gamma"
  Then feedback next to the rename field says: Could not rename the project. Try again.
  And the rename field stays open and contains "Gamma"

Scenario: Delete fails
  Given the database cannot be reached
  When the user confirms the delete of "Alpha"
  Then feedback inside the dialog says: Could not delete the project. Try again.
  And the dialog stays open, with keyboard focus inside it
  And "Alpha" is still listed

Scenario: No internals exposed
  Then no feedback or server answer for rename or delete contains a stack trace, query text, class name or internal identifier
```

## Constraints
- Stack, commands and ports per `CLAUDE.md` and `ENVIRONMENT.md`. No new
  dependencies: the dialog uses the native HTML `dialog` element.
- Reuse the existing entity, controller, error listener, API client and
  panel; keep the WB-1 texts and behaviour unchanged.
- Tests use disposable data only: the test database (truncated per test,
  as in `ProjectApiTest.php`) and stubbed fetch in component tests. Any
  manual check uses throwaway projects, never the user's real data.
- "After a reload" is checked by a server test that lists the projects
  after the change and by a component test that mounts the page again.

## Security-relevant behaviour
- No authentication, as in WB-1: acceptable only because the application
  binds to 127.0.0.1 and is never deployed.
- The server validates every rename and delete (AC-10); page checks are
  convenience only.
- A page on another site that the user visits must not be able to rename
  or delete a project: rename accepts only `application/json`, and delete
  cannot be triggered by a cross-site HTML form (AC-10, A-9).
- Names are shown as text, never as markup (AC-11). Queries are
  parameterised.
- Errors carry no stack traces, queries or internal identifiers (AC-12).

## Assumptions
| ID | Assumption | Answer | Why | Status |
|---|---|---|---|---|
| A-1 | Focus after each action | Rename opens: rename field, text selected. Save succeeded or Cancel: that row's "Rename" button. Dialog opens: its "Cancel" button; while open, focus stays inside the dialog. Delete cancelled: that row's "Delete" button. Delete succeeded, or the project no longer exists: the create name field. Delete failed: focus stays inside the dialog. | Focus stays where the user was; Cancel is the safe default for a permanent action; the create field always exists, also in the empty state. | accepted |
| A-2 | Escape | Escape in the rename field or the dialog cancels it (AC-2, AC-5). | Common keyboard convention. | accepted |
| A-3 | Form of the confirmation | A modal dialog over the page, with "Delete" and "Cancel" buttons, built on the native HTML `dialog` element (no new dependency). Keyboard focus stays inside while it is open. | User decision (Q-1). | changed |
| A-4 | Feedback texts | Renamed: `Project "<old>" renamed to "<new>".` Deleted: `Project "<name>" deleted.` Confirmation: `Delete project "<name>"? This cannot be undone.` Blank and duplicate: the WB-1 texts. Gone: `This project no longer exists.` Rename failed: `Could not rename the project. Try again.` Delete failed: `Could not delete the project. Try again.` | Short, fixed texts as in WB-1; nothing from the server is shown. | accepted |
| A-5 | Where feedback appears | Rename failures: in the row, next to the rename field. Delete failure: inside the dialog, which stays open. Success and "no longer exists": the existing page status region (the rename field or dialog closes). | The row is gone after a delete, so its result needs a place outside the row. | accepted |
| A-6 | Saving an unchanged name | Succeeds, closes the rename field, name stays the same (AC-3). | Not an error the user needs to fix. | accepted |
| A-7 | Position after rename | The project keeps its place; the list stays newest first by creation. | Rename does not change when the project was created. | accepted |
| A-8 | One open action at a time | Opening rename or delete closes any other open rename without saving; the modal dialog blocks the rest of the page while open. While a save or delete is in progress, a second activation is ignored. | Avoids two open forms with ambiguous focus; the create form already ignores double submits. | accepted |
| A-9 | Protection against cross-site requests | Rename requires `application/json` (as create does); delete uses a request method a cross-site HTML form cannot send. | Delete is permanent and the app has no authentication; this costs no new code beyond the WB-1 pattern. | accepted |
| A-10 | Name length | No limit, as in WB-1 A-2. | Not requested. | accepted |

## Questions for the user
1. **Q-1: How should the delete confirmation look?** Answered: (b), a
   modal dialog over the page (A-3).

## Risks
- Low. The rename must recompute the name key so that uniqueness still
  holds (ADR 0001); AC-3, AC-4 and AC-10 cover this.

## Verdict
GO: the request is specific, every criterion can be tested automatically,
and every open choice is decided.
