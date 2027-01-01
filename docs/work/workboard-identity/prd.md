---
status: approved
---

# WB-4: Workboard visual identity and application shell

Status: approved v2 (2027-01-01), with one clarification by the user at
approval: the "Way back" row in the design table.
Project: workboard-identity
Owner: user
Idea: [idea.md](idea.md). Answers: [feedback.md](feedback.md).

---

## Problem
Workboard works, but it has no visual identity, and no way to go from one
project to another without returning to the list. Its one user, a developer
on their own machine, has chosen a design for it.

## Scope
In scope: name, folded W logo, Geist and Newsreader; header and layout;
overview with the existing project operations and real issue counts;
floating dock; Light, Dark and System theme; the same identity on the
existing issue screen; responsive layout and accessibility.

Non-goals (later tickets, or not in the product): issue descriptions,
inline issue expansion, statuses, priorities, Kanban, assignments, search,
filters, comments, labels, issue keys, editing or deleting issues.

## Design
Source of truth, chosen by the user:
- The interactive prototype, [design/index.html](design/index.html)
  ([notes](design/README.md)): an unchanged copy of
  `design-exploration/wb4-preview/`.
- `projects.png`, `list-light.png`, `list-dark.png`, `new-issue.png`,
  `board-light.png` and `board-dark.png` in
  `../agentic-kit/WORKBOARD-WB4-REFERENCES/`. Where an image and the
  prototype differ, the prototype wins.

Keep:
- The visual hierarchy, typography, proportions, spacing and colours, in
  both themes.
- One **active sheet** at a time: raised, with an orange tab on its left
  edge and its name or title in the serif (Newsreader). It stays
  paper-coloured in dark mode. All other text is Geist.
- The active project's icon in orange.
- Other items as flat rows with hairlines, not cards.
- The dark, rounded, floating dock over a soft fade.

Where a part is out of scope, the rest keeps its text size, alignment and
spacing, and no empty gap, column, divider or bar is left behind:
- **Overview sheet:** icon, serif name, count below it, "•••" on the right.
  It ends after the count, with even space above and below.
- **Issue row:** only the title, starting where the status symbol was.
- **Create sheets:** both are composed like the prototype's "New project"
  form: heading and close button, serif field, one line, then Cancel and
  the orange button on the right.
- **Header and page bar:** theme control and "New" button at the right end.

### Where the prototype and the product differ
The prototype decides how things look. The `projects`, `project-actions`
and `project-issues` PRDs decide how they work, and their texts stay.

| Topic | Prototype | Workboard |
|---|---|---|
| Non-goals, status bar and totals, "Continue" | Drawn | Absent: not disabled, no placeholder, no invented data |
| Order | New items last | Newest first, also in the dock |
| After creating | Opens the new item | Stays on the page, focus in the emptied field |
| Delete | At once, with Undo | Existing confirmation; a project with issues is refused |
| Rename | Saved on leaving the field | Existing Save and Cancel |
| Messages | Disappear after seconds | Stay until the next attempt |
| Way back | Wordmark only | "Back to projects" stays visible, and the wordmark also works (AC-2, AC-7) |
| Long titles | Cut off | Wrap in full; only the dock shortens names |
| Text fields | No visible label or focus mark | Both visible |
| Project icons, header portrait, narrow dock | Sample icons, a portrait, icons without names | A-2, A-4, A-5 |

## Glossary
| Term | Meaning |
|---|---|
| Overview | The page at `/` that lists the projects |
| Project page | The page at `/projects/<id>`: one project and its issues |
| Active sheet | The one raised surface: the active project on the overview or, while a create form is open, that form |

## How it is checked
- **CI:** automated on every pull request, without a browser.
- **Chrome:** automated in the local headless Chrome before the merge, with
  the results recorded in the pull request. CI does not run or enforce
  these. One that cannot run is reported as not done, never as passed.
- **User:** the user's visual check before the merge. Always required.

A line's own mark overrides the mark after the criterion's name.

## Acceptance criteria

**AC-1: Looks like the chosen design** (User)
```gherkin
When the user compares the overview, the project page and both create forms with the prototype, in a wide window (1440) and a narrow one (390), in light and dark
Then every rule under "Design" holds, and the only differences are the ones listed there
```

**AC-2: Header** (CI)
```gherkin
Given any page, also with a missing project or a failed load
Then the header shows the folded W, "Workboard" and the theme control
And the logo and the name open the overview
```

**AC-3: Theme** (CI)
```gherkin
When the user picks Light or Dark
Then the page changes at once, the menu marks the choice, and it is the same after a reload
Given System is chosen, or nothing was ever chosen
Then the page follows the operating system, also while it is open
Given the stored choice is invalid or cannot be read
Then System is used, no error is shown, and the theme menu still works
(Chrome) And a reload never shows the wrong theme first
```

**AC-4: Overview and icons** (CI)
```gherkin
Given the list is "Beta", "Alpha", with "Alpha" opened last and no create form open
Then "Beta" is a flat row and "Alpha", below it, is the active sheet
And each has its icon, its name as a link, its issue count and a project menu
Given no project was opened yet, or the one opened last was deleted
Then the first project in the list is the active sheet
And a project has the same icon on the overview, its page and the dock, also after a reload and a rename
And the name is always shown with it, and screen readers skip the icon
```

**AC-5: Create a project or an issue** (CI)
```gherkin
When the user activates "New project" on the overview or "New issue" on a project page
Then the create form opens as the active sheet above the list, with focus in its field
And on the overview every project is then a flat row, and an open rename closes without saving
When the user submits a valid value
Then the item is first in the list, the message is shown, and the form stays open, empty and focused
When the value is rejected or cannot be saved
Then the existing message is shown in the sheet, and the text and focus stay in the field
When the user activates Cancel or the close button, or presses Escape in the form
Then the form closes, nothing is created, and focus is on "New project" or "New issue"
```

**AC-6: Rename and delete** (CI)
```gherkin
When the user opens the "•••" project menu of "Alpha"
Then it offers Rename and Delete; Escape closes it and returns focus to its button
When the user chooses Rename
Then the existing rename field with Save and Cancel replaces the name where it stands, in the row or the active sheet
When the user chooses Delete
Then the existing confirmation opens, and a project with issues is refused with the existing message
And after a rename or a cancel, focus is on that project's menu button
And after a delete, or if the project no longer exists, focus is on "New project", or in the create field if that form is open
```

**AC-7: Project page** (CI)
```gherkin
Given an open project with issues
Then it shows "Back to projects", the name as heading, "New issue", and the issue titles as flat rows, newest first
And an issue row does nothing when clicked
```

**AC-8: Dock** (CI)
```gherkin
Then on every page the dock lists all projects, newest first, and marks the open one, also for screen readers
When the user activates a project in the dock
Then its page opens at its own address, and the browser's Back button returns
When a project is created, renamed or deleted
Then the dock shows it at once
When the user activates "+" on a project page
Then the overview opens at / with the "New project" form active and focused, and Back returns to the project
When the user activates "+" on the overview
Then the form opens; if it is already open, its field gets the focus and keeps its text
And "+" works the same while the list is empty, loading or failed
And when the project list cannot be loaded, the dock says "Projects unavailable" and an open project page stays usable
(Chrome) And with more projects than fit, the dock scrolls sideways, the open project is in view and "+" stays visible
```

**AC-9: The dock never obscures content** (Chrome)
```gherkin
Given a list longer than the window, wide and narrow
Then every row, control and message can be scrolled fully clear of the dock; a row may pass behind it mid-scroll
And an element that gets keyboard focus is never behind the dock
And an open form, menu or dialog can be seen and used in full
And this also holds in a very low window and with text enlarged to 200%
```

**AC-10: States** (CI)
```gherkin
Then loading, empty, load failed, missing project, rejected, save failed and delete failed keep their existing texts and rules
And while a request is pending, a second activation does nothing
And "New issue" appears once the project has loaded
```

**AC-11: Keyboard, contrast and motion** (CI)
```gherkin
Then every function works with the keyboard only, in a logical order
And every control has a name for screen readers; a project's controls include the project name; messages are announced
(Chrome) And every control shows a visible focus mark, in both themes
(Chrome) And text and controls meet WCAG 2.2 AA contrast
(User) And orange is never the only sign of a state
(Chrome) And nothing animates when the operating system asks for reduced motion
```

**AC-12: Narrow windows and long text** (Chrome)
```gherkin
Given a project name and an issue title of 200 characters without spaces
When the window is 320 wide, or text is enlarged to 200%
Then both wrap in full, every control can be reached, and the page never scrolls sideways
(CI) And the dock gives screen readers the full name
```

**AC-13: Local and safe**
```gherkin
(Chrome) Then every page sends requests only to the application, which serves both fonts with their licences
Given a project or an issue named "<img src=x onerror=alert(1)>"
(CI) Then every place that shows it shows exactly those characters, and no script runs
```

**AC-14: Nothing extra, nothing lost** (CI)
```gherkin
Then no page shows a non-goal, and every visible control works
And the behaviour in the three earlier PRDs still holds, except the changes under Constraints
```

**AC-15: Issue counts are correct** (CI)
```gherkin
Then projects with 0, 1 and 2 issues show "0 issues", "1 issue" and "2 issues"
And a new project shows "0 issues", and a renamed project keeps its count
When the user creates an issue and returns to the overview without a reload
Then that project's count is one higher; a rejected or failed create changes no count
And a reload shows the same counts
And the overview's requests and database queries do not grow with the number of projects
```

## Constraints
- Approved behaviour that changes: how create, Rename and Delete are
  reached, and where focus goes afterwards (AC-5, AC-6).
- The only server change is a read-only issue count in the project data the
  API already returns. The Planner decides which answers carry it. No
  database change, new dependency or new infrastructure.
- The Planner decides whether to split the work into tickets. After each
  ticket the application is usable and its behaviour intact.
- Existing tests: assertions about replaced presentation, and exact answers
  that now include the count, may be updated. Every behaviour, accessibility
  and keyboard check stays and is at least as strict.
- Security: the server still checks every request. The browser stores only
  the theme choice and the last opened project's id, and ignores any other
  value.

## Decisions
All confirmed by the user, as are Q-1 (create forms open as sheets) and Q-2
(real issue counts).

| ID | Decision |
|---|---|
| A-1 | The overview sheet is the project opened last, remembered in this browser; otherwise the first in the list. |
| A-2 | Changed by the user: a small set of distinct geometric icons, in the prototype's line style, assigned from the project id alone. Two projects can share one; it has no meaning. |
| A-3 | Rename and Delete move into the "•••" menu. |
| A-4 | A round theme button with a plain symbol replaces the portrait. The choice is stored in this browser. |
| A-5 | In narrow windows the dock shows an icon and a short name for every project. |
| A-6 | In a very low window or with greatly enlarged text, the dock may sit at the end of the page. |
| A-7 | Closing a create form clears its text. |

## Risks
Layout is checked only outside CI. Many existing tests change, so the review
must confirm that each still checks the same behaviour.

## Verdict
GO: the design is chosen and no question is open.
