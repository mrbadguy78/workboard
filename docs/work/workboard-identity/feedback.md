# WB-4: answers and corrections, round 1

The user's words on draft v1, unedited (2027-01-01):

My decisions:
- Q-1: A — creation forms open as active sheets.
- Q-2: A — include real issue counts.
- Accept A-1 and A-3 through A-7.
- A-2: use a small collection of distinct geometric project
  icons assigned deterministically from the project ID.
  No database changes or additional dependencies.

Apply these targeted corrections to the PRD:

1. Preserve visual hierarchy, typography, spacing and identity
   when removing out-of-scope functionality. Adapt composition
   without introducing placeholders or fabricated data.

2. Permit updating obsolete presentation-specific test
   assertions while preserving behavioural, accessibility
   and keyboard-navigation coverage.

3. Ensure issue counts remain correct after project creation,
   renaming and issue creation. Avoid per-project requests.

4. The dock's "+" opens the project overview with the
   creation form active and focused.

5. Remove the mandatory single-ticket restriction. Let the
   Planner assess whether splitting is necessary.

6. Automate applicable browser checks using existing
   capabilities. Preserve visual verification before merge.

Keep the PRD concise. Preserve the chosen prototype unchanged.
Do not introduce new infrastructure or expand business scope.
