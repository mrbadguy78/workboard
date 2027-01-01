---
status: approved
---

# WB-5: Issue types and details

Status: approved v2 (2027-01-01), with the user's clarifications C-1 (at
approval) and C-2 to C-5 (on the plan)
Project: issue-details
Owner: user
Idea: [idea.md](idea.md). Answers: [feedback.md](feedback.md).

---

## Problem
An issue is only a title. The user, a developer on their own machine, cannot
say what kind of work it is, refer to it by a short name, describe it, or
correct it once it is saved.

## Scope
In scope: issue types, identifiers and descriptions, at creation and by
editing; expansion in place; migration of the existing issues.

Non-goals (excluded by the user): parent-child relationships and hierarchy;
statuses, priorities, labels, Kanban; assignees, avatars, comments,
notifications; search, filtering, issue deletion. A type only classifies an
issue: an Epic contains nothing and behaves like every other issue.

## What exists today
- An issue has an internal id, a project and a title of at most 255
  characters (`src/Entity/Issue.php`, `migrations/Version20261230000000.php`).
  The database refuses to delete a project that has issues.
- The API lists and creates issues and answers with fixed error codes
  (`src/Controller/ProjectController.php`). No request changes an issue.
- The project page shows flat rows with the title only, newest first. A row
  does nothing when clicked. "New issue" opens the create form as the active
  sheet (`assets/projects/ProjectPage.tsx`, `assets/shell/CreateSheet.tsx`).
- Projects have a name of any length and no prefix
  (`src/Entity/Project.php`).

## Design
Reused: the shipped project page, create sheet, menus, dialog and Rename
form, and from the approved
[prototype](../workboard-identity/design/index.html)
([notes](../workboard-identity/design/README.md)) the issue row, the expanded
issue sheet and the "New issue" form with its description and pickers.
Where the prototype and the shipped `assets/app.css` (PR #11) differ, such as
in sizes and spacing, `app.css` wins. The "Design" rules of the
[WB-4 PRD](../workboard-identity/prd.md) still hold.

- **Row:** type icon in the place of the status symbol, identifier, title.
- **Expanded issue:** the active sheet with the orange tab. Top line:
  identifier, type icon and type name, "Edit", collapse button. Below: the
  title in the serif, then the description.
- **Type icons:** Epic is a purple lightning bolt, Story a green bookmark,
  Task a blue document, Bug a red beetle. The colours are restrained, and the
  line style is that of the existing icons. Colour alone never shows the type.
- **Orange:** the approved WB-4 uses stay (branding, primary actions, the
  active sheet's tab, the active project's icon). No type icon or other new
  element uses it.
- **Forms:** the create sheet gains a description field under the title and a
  type picker at the lower left. Editing uses the same form in the place of
  the expanded issue.

The prototype also draws the following. **Do not build it**, and leave no gap,
placeholder or disabled control:

| Drawn in the prototype | In WB-5 |
|---|---|
| Status symbols and picker, priority bars and picker, label tag | Absent |
| Portraits, "Assign", comments, reply | Absent |
| "•••" on an issue, with "Delete issue" and "Move to" | Absent; "Edit" stands there |
| List/Board switch, board, filter, search | Absent |
| "Continue" with an identifier on the overview | Absent |
| New issue opens after creation; "Undo" messages | Existing behaviour stays (AC-7) |
| An unfinished new issue is kept as a draft | Absent; Workboard asks before discarding (AC-10) |
| Long titles cut off; identifiers in a monospaced font | Titles wrap in full; identifiers in Geist (WB-4 rules) |

## Glossary
| Term | Meaning |
|---|---|
| Issue, Title, Character, Project page; Active sheet | As in the [WB-3](../project-issues/prd.md) and WB-4 PRDs |
| Type | Epic, Story, Task or Bug. Classifies an issue, nothing more |
| Identifier | Prefix, hyphen and number, such as FR-42 |
| Prefix | The short code of a project, such as FR |
| Description | Optional plain text of an issue, with line breaks |
| Unsaved text | In the edit form: any value that differs from the saved one. In the create form: a description that is not blank |

## Acceptance criteria
Checked as in WB-4: **CI** on every pull request; **Chrome** automated in local
headless Chrome, recorded in the pull request; **User** by eye before the
merge, because looks cannot be automated. A line's own mark overrides the
criterion's. Unless stated otherwise, "Feed reader" has the
prefix FR and the Task issues FR-2 "Fix login" and FR-1 "Write docs", and no
create has failed: after a failed one, a next number may be higher than shown.

**AC-1: Migration keeps every issue** (CI)
```gherkin
Given projects created in the order "Feed reader", "Fast rail", "Empty",
  and "Feed reader" has the issues "A", then "B", then "C"
When the migration runs
Then "C", "B", "A" are FR-3, FR-2, FR-1, each a Task without a description
And titles, order, project names, project addresses and counts are unchanged
And the first issues created later in "Fast rail" and "Empty" are FR2-1 and EM-1
```

**AC-2: Prefix of a project** (CI)
```gherkin
Given no other project uses the prefix
When a project with this name is created
Then its first issue has this identifier
  | Feed reader | FR-1   |
  | Workboard   | WO-1   |
  | Mobile-app  | MA-1   |
  | Bob's App   | BA-1   |
  | 7           | 7-1    |
  | Élan vital  | ÉV-1   |
  | 日本語       | 日本-1 |
  | 🚀          | P-1    |

Given prefixes FR and FR2 are in use
When "Free range" is created
Then its first issue is FR3-1

When two projects that would get the same prefix are created at the same time
Then both are created, with different prefixes
```

**AC-3: Identifiers are unique and stable** (CI)
```gherkin
When "Feed reader" is renamed to "News" and an issue is created
Then the earlier issues are still FR-2 and FR-1, and the new one is FR-3
And a new project named "Feed reader" gets another prefix

When two issues are created in one project at the same time
Then both are stored, with different numbers, each higher than every earlier one
When a create is rejected or cannot be saved, and a later one succeeds
Then the new issue's number is higher than every earlier one in the project; a gap is allowed
And newest first is always highest number first
And changing an issue's title, type or description keeps its identifier and its place in the list
```

**AC-4: Types and icons** (CI)
```gherkin
Then each type has its own icon, with the same shape in rows, the expanded issue and the picker
And screen readers get the type as a word: the row is announced as "Task FR-2 Fix login"
And the expanded issue and the picker show the type name beside the icon
(User) And the icons have the shapes and colours listed under "Design", can be told apart by shape alone, and fit the existing icons
```

**AC-5: Expand and collapse** (CI)
```gherkin
Given a project page that just opened or was reloaded
Then every issue is a flat row
When the user clicks FR-2, or presses Enter or Space on it
Then it becomes the active sheet in its place, with identifier, type, title and description
And focus is on its collapse button, which tells screen readers that the issue is expanded
And an issue without a description shows no placeholder for it
When the user expands FR-1
Then FR-2 is a flat row again
When the user activates the collapse button, or presses Escape with no form, menu or dialog open
Then the issue is a flat row with focus on it
And rows and controls are reached with Tab, in the order shown
(Chrome) And the top of the expanded issue and the focused control are in view, not behind the dock
(User) And it matches the prototype's active sheet in both themes, wide (1440) and narrow (390)
```

**AC-6: One active sheet** (CI)
```gherkin
Given an expanded issue
When the user activates "New issue"
Then the issue collapses and the create form is the active sheet
When the user closes the form, after the AC-10 dialog if there is unsaved text to discard
Then no issue is expanded and focus is on "New issue"
Given the create form is open without unsaved text
When the user expands an issue
Then the form closes, creates nothing, and the issue is the active sheet
```

**AC-7: Create with type and description** (CI)
```gherkin
When the user opens "New issue", types a title and presses Enter
Then a Task without a description is created, with no further step
When the user also picks Bug, enters a description and activates "Create issue"
Then the issue has that type and description
And in both cases it is first in the list as a flat row, with the existing message,
  and the form stays open and empty, with Task chosen and focus in the title
And Enter in the description adds a line; Ctrl+Enter or Cmd+Enter creates the issue
When a value is rejected or the issue cannot be saved
Then the message is shown, the form keeps the title, type and description, and nothing is stored
And while a create with unsaved text is pending, "Saving…" is shown and the same actions do nothing as in AC-9
```

**AC-8: Description text** (CI)
```gherkin
When a description is saved at creation or by an edit
Then it is stored as follows
  | entered                        | stored                                       |
  | "  - a\n\n\tb  \n"             | exactly as entered                           |
  | "a\r\nb\rc"                    | "a\nb\nc"                                    |
  | "", or only whitespace         | no description                               |
  | 10,000 characters              | exactly as entered                           |
  | 10,001 characters              | rejected: Use at most 10,000 characters for the description. |
  | "<img src=x onerror=alert(1)>" | exactly as entered, shown as text, no script runs |
And a length is counted in characters after line endings become "\n"; the page never shortens the input
And opening the edit form and saving without a change leaves the description identical
(Chrome) And the expanded issue shows line breaks, blank lines and indentation, and long lines wrap
```

**AC-9: Edit an issue** (CI)
```gherkin
Given FR-2 is expanded
When the user activates "Edit"
Then the form "Edit FR-2" replaces the details, with the saved title, type and description, and focus in the title
When the user changes them and activates "Save", or presses Enter in the title
Then the sheet shows the new values, "Issue FR-2 saved." is announced, and focus is on "Edit"
And the values are the same after a reload
When the user saves without having changed a value
Then the form closes in the same way, and no request is sent to the server
When the title is blank or longer than 255 characters, or the description is too long
Then the existing title message or the AC-8 message is shown, focus is in that field, and nothing is stored
When the issue cannot be saved
Then "Could not save the issue. Try again." is shown and the form keeps every value
And while a save is pending, "Saving…" is shown, and a second Save, Cancel, the close button, Escape, another issue,
  "New issue", a Workboard link and the dock's "+" do nothing
And when the request ends, "Saving…" is gone and these actions work again
When the user activates Cancel, or without unsaved text activates the close button or presses Escape
Then the details return unchanged, with focus on "Edit"
```

**AC-10: Unsaved text is not lost by accident** (CI)
```gherkin
Given the edit or create form has unsaved text
When the user activates its close button, presses Escape in it, activates another issue or "New issue", or goes to another page with a Workboard link or the dock's "+"
Then a dialog asks "Discard your unsaved text?" with "Keep editing" (focused) and "Discard"
When the user chooses "Keep editing" or presses Escape
Then the form is still open with its text and focus
When the user chooses "Discard"
Then the text is gone and the requested action happens
And Cancel discards at once, without the dialog
(Chrome) And on reload or closing the tab, the browser shows its own warning
```
Known limit: the browser's Back button inside Workboard discards without
asking. Browser history is not intercepted, and no draft is stored.

**AC-11: Two tabs, and things that are gone** (CI)
```gherkin
Given FR-2 is open in two tabs
When tab 1 saves a new title, and tab 2, not reloaded, saves only a new type
Then FR-2 has the new title and the new type
When both tabs save a different title
Then the last save wins
When the issue being edited is not stored any more
Then "This issue no longer exists." is shown in the form, which keeps its text
```

**AC-12: The server enforces the rules** (CI)
```gherkin
When one of these requests is sent directly to the server
Then it answers as listed, and a refused request changes nothing stored
  | create with only a title, as today's page does          | 201: a Task without a description |
  | create or edit with type "feature" or "Task"            | 422 type_unknown                  |
  | create or edit with a description of 10,001 characters  | 422 description_too_long          |
  | create or edit with a title that is blank or too long   | 422 title_required, title_too_long |
  | type, description or title is not text, or has U+0000   | 400 invalid_request               |
  | edit with none of title, type and description           | 400 invalid_request               |
  | edit an unknown or malformed issue or project id        | 404 not_found                     |
  | edit an issue under the address of another project      | 404 not_found                     |
  | edit that is not application/json                       | 415 unsupported_media_type        |
  | edit with the host "attacker.example"                   | 400                               |
  | create or edit while the database is unreachable        | 503 unavailable                   |
And accepted types are exactly epic, story, task and bug
And an edit changes only the values it contains
And a client cannot choose or change an identifier
And no answer contains a stack trace, query or class name
```

**AC-13: Narrow windows, contrast and motion** (Chrome)
```gherkin
Given a title of 200 characters and a description line of 1,000 characters, both without spaces
When the window is 320 wide, or text is enlarged to 200%
Then rows, the expanded issue and both forms wrap, every control can be reached, and the page never scrolls sideways
And new text and controls meet WCAG 2.2 AA contrast and show a visible focus mark, in both themes
And every type icon has at least 3:1 contrast (WCAG 2.2 AA) with each background it appears on, in both themes,
  including the active sheet, which stays paper-coloured in dark mode
And nothing animates when the operating system asks for reduced motion
```

**AC-14: Nothing extra, nothing lost** (CI)
```gherkin
Then no page shows a non-goal, and the overview, the dock and the project API answers are unchanged
And the behaviour in the earlier PRDs still holds, except that an issue row now expands (WB-4 AC-7)
  and that closing a create form with unsaved text asks first (WB-4 AC-5)
```

## Constraints
- No new dependency. The migration changes no existing value; if it fails,
  the database stays as it was.
- The issue answers keep `id` and `title` and add the identifier, type and
  description. The list answer contains the descriptions, so expanding needs
  no request and has no loading or failure state.
- Existing tests: presentation-specific assertions that WB-5 makes obsolete may
  be updated, including row text, exact control lists and inert rows, as may
  exact issue answers and stored rows. Behavioural, keyboard and accessibility
  coverage stays and is at least as strict.
- The Planner decides whether to split the work into tickets. Each
  independently merged ticket leaves the application functional.

## Security-relevant behaviour
- No accounts: acceptable only because Workboard binds to 127.0.0.1.
- The server validates every create and edit, also that the issue belongs to
  the project in the address (AC-12). Edits need `application/json`, and no
  CORS headers are sent, so another site cannot send one.
- Titles and descriptions are never rendered as markup (AC-8) or logged.

## Decisions
All decided by the user.

| ID | Decision | Status |
|---|---|---|
| Q-1 | Workboard derives the prefix when a project is created. It is unique across projects and permanent, also after a rename. | Confirmed: option A |
| Q-2 | Workboard asks before discarding an edit or a typed description, also from the close button. Cancel closes the form at once, and so does leaving a new issue that has only a title. | Option A, extended by the user: the close button asks too |
| A-1 | Prefix, in capitals: the first letter or digit of each of the first two words, or the first two of a single word. Letters of any script count. No letter or digit gives P. If taken, the lowest free number from 2 is added: FR2. At migration the oldest project goes first. | Confirmed |
| A-2 | Numbers start at 1 in each project. They are unique, stable and always increasing; gaps are allowed. Existing issues are numbered oldest first, which keeps today's order. | Changed: gaps allowed |
| A-3 | A description has at most 10,000 characters; longer is rejected, never cut. | Confirmed |
| A-4 | Whitespace in a description is kept as entered. Only line endings are unified, and a blank description counts as none. The title's trim rule does not apply. | Confirmed |
| A-5 | An "Edit" button opens one form with Save and Cancel. Nothing is saved on leaving a field. | Confirmed |
| A-6 | With two tabs, only changed values are sent. For the same value the last save wins, without a warning. | Confirmed |
| A-7 | The page address does not show the expanded issue; a reload shows flat rows. | Confirmed |
| A-8 | After creating, the form stays open with the type back to Task; the new issue is not expanded. | Confirmed |
| A-9 | Icons: shapes and colours as under "Design". | Changed: coloured, not in the text colour |
| A-10 | Texts and error codes as written in AC-8 to AC-12. Field labels: "Issue title", "Description (optional)"; picker name: "Type". If several values are wrong, the first of title, type, description is reported. | Confirmed |
| C-1 | Saving an unchanged issue completes in the page, without an API request. The server still refuses an edit without values (AC-12). | Clarified at approval |
| C-2 | Prefix: apostrophes are ignored, so "Bob's App" gives BA. Hyphens still separate words. Adds to A-1. | Decided on the plan |
| C-3 | The order of checks and errors of today's API stays. Invalid input is refused before any unnecessary database work. | Decided on the plan |
| C-4 | While a save with unsaved text is pending, conflicting actions are disabled and "Saving…" is shown (AC-7, AC-9). A failed save keeps the values and shows the error. | Decided on the plan |
| C-5 | Screen readers can identify both the type picker and its chosen value. The Implementer chooses how. | Decided on the plan |

## Risks
- The migration touches the user's real issues. Take a database backup first;
  the plan names the command and the way back.
- A later ticket that adds issue deletion must not give a number out again.
- Security triggers: untrusted text stored and shown, and a new request that
  changes data.

## Verdict
GO: every criterion can be checked and no question is open. Approved by the
user on 2027-01-01.
