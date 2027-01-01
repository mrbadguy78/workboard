# WB-5: answers and corrections, round 1

The user's words on draft v1, unedited (2027-01-01):

Resume WB-5 issue-details using the existing
Product clarification round.

My decisions:

- Q-1: A. Automatically generate permanent project prefixes.
- Q-2: A. Confirm before discarding meaningful unsaved
  changes, including the close button. Keep explicit Cancel
  as a deliberate discard action. Avoid persistent drafts
  and complex browser-history interception.

Accept A-1 through A-10 with these corrections:

1. Issue numbers must be unique, stable and monotonically
   increasing within each project. Gaps are acceptable.
   Remove the gapless numbering requirement.

2. Use distinctive issue icons with restrained colours:
   Epic: purple lightning bolt.
   Story: green bookmark.
   Task: blue document.
   Bug: red beetle.
   Preserve accessible contrast in both themes and ensure
   shape and accessible names distinguish every type.
   Reserve orange for Workboard branding and primary actions.

3. Permit updating obsolete presentation-specific test
   assertions, including row text and exact control lists,
   while preserving behavioural, keyboard and accessibility
   coverage.

4. Preserve migration safeguards and existing issue order.

5. Leave ticket splitting to the Planner. Each independently
   merged ticket must leave the application functional.

Preserve the approved visual identity and PR #11 typography.
No additional features, dependencies or design exploration.

Keep the revision concise.

Present the revised PRD and stop before approval, planning,
implementation or commits.

# WB-5: approval

The user's words on draft v2, without the planning instructions (2027-01-01):

I approve WB-5 PRD v2 and its recorded decisions.

One clarification: saving an unchanged issue should complete
locally without sending an empty API update.

# WB-5: decisions on the plan

The user's words, without the workflow instructions (2027-01-01):

I approve the two-ticket split, WB-5 and WB-6, with the
following decisions and corrections:

1. Ignore apostrophes within words when generating project
   prefixes. "Bob's App" becomes BA. Hyphens remain word
   separators. Prefixes remain permanent once assigned.

2. Preserve existing API validation order and error precedence.
   Reject invalid input before unnecessary database operations.

3. Ensure screen readers can identify both the issue type
   picker and its selected value. Leave the exact accessible
   implementation to the Implementer, respecting the PRD.

4. While saving with unsaved changes, temporarily disable
   conflicting actions and display a "Saving…" indicator.
   Restore actions when the request completes. Preserve entered
   values and display an error if saving fails.

5. Narrow WB-6 local test selectors to tests directly covering
   newly created or changed behaviour. Leave unrelated
   regression tests to CI.

And on the PRD wording of decision 2:

C-3 already captures the agreed requirement. Preserve existing
API validation order and error precedence without introducing
new requirements for combined error scenarios.
