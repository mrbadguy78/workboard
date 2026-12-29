# WB-2: Rename and delete projects

The user's words, unedited:

As a solo developer, I want to rename a project or delete it from the existing project list.

- Rename inline. Allow save and cancel. Reuse the server’s existing trimming, blank-name and case-insensitive uniqueness rules. Allow a case-only rename of the same project.
- Ask for confirmation naming the project before permanent deletion. Cancel leaves it untouched. Deleting the last project restores the empty state.
- Keep actions keyboard accessible. Show failures inline. Verify changes persist after reload and other projects remain unchanged.

Keep the PRD and plan short. Reuse existing components and tools. No new dependencies, redesign, soft deletion, unrelated fixes or kit changes. Test only with disposable data.
