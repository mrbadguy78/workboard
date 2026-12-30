# WB-3: Create and list issues in a project

The user's words, unedited (from agentic-kit/WORKBOARD-WB3.md, Product brief):

As a solo developer I want to open a project, capture an issue by title and see that project's issues when I return.

- Open a project from the list and return to the list. Show its name, a clear empty state and one keyboard-accessible create action with inline feedback.
- Trim titles, reject blank input on the server and show the error without losing the user's input. Allow repeated titles.
- Show issues newest first. Persist them in PostgreSQL. Verify reload, project isolation, and that renaming a project keeps its issues. A missing project cannot receive an issue.
- Proposed deletion rule for PRD approval: refuse deletion of a nonempty project with a clear message and keep its data. Preserve existing deletion of empty projects. Flag that issue deletion is outside this story.

Use existing UI, API and migration conventions. No editing or deleting issues, workflow states, boards, accounts, new dependencies or redesign.
