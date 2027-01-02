import type { IssueType } from './api';

/** The word for each type: shown beside its icon, and said by screen readers. */
export const TYPE_NAMES: Record<IssueType, string> = { epic: 'Epic', story: 'Story', task: 'Task', bug: 'Bug' };
