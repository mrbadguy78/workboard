# WB-5: Issue types and details

The user's words, unedited (2027-01-01):

Start WB-5: Issue types and details.

Project slug: issue-details.

Read the previous Workboard PRDs, established application
conventions and the approved visual reference at:
docs/work/workboard-identity/design/index.html

Business requirements:

1. Issue types
   - Epic, Story, Task and Bug.
   - Each type has a distinctive, consistent icon.
   - Task is the default.

2. Issue identifiers
   - Human-readable, project-specific identifiers, e.g. FR-42.
   - Unique, stable and preserved after project renaming.
   - Existing issues receive identifiers through migration.

3. Issue descriptions
   - Optional multiline plain-text descriptions.
   - Preserve formatting and line breaks.

4. Inline expansion
   - Clicking an issue expands its details in place.
   - Only one issue is expanded at a time.
   - Follow the approved active-sheet design, orange tab
     and serif heading.
   - Support keyboard navigation and collapse.

5. Creation and editing
   - Allow choosing the type and entering a description.
   - Keep title-only creation fast.
   - Allow editing title, type and description.
   - Preserve existing validation and newest-first ordering.

Existing issues must survive the migration without data loss.

OUT OF SCOPE
- Parent-child relationships and issue hierarchy.
- Statuses, priorities, labels and Kanban.
- Assignees, avatars, comments and notifications.
- Search, filtering and issue deletion.

DESIGN
Reuse the established Workboard identity, including the
corrected typography and density from PR #11.
Use the approved prototype for visual guidance.
Do not redesign the application or introduce another
visual exploration.

PROCESS
Produce a concise PRD with observable acceptance criteria.
Investigate existing code before proposing changes.
Use the simplest suitable solution.
Avoid speculative abstractions and new dependencies.

Present material questions together with recommended answers.
Let the Planner assess ticket splitting after approval.

Stop after presenting the PRD.
Do not approve, commit, plan or implement yet.

One important distinction: issue types will initially classify issues. Their relationships and hierarchy will come later.
