import { TypeIcon } from '../shell/icons';
import type { Issue } from './api';
import { TYPE_NAMES } from './issueTypes';

export const issueRowId = (id: number) => `issue-row-${id}`;

/** One issue as a flat row: type icon, identifier and title. Activating it expands the issue. */
export function IssueRow({ issue, disabled, onExpand }: { issue: Issue; disabled: boolean; onExpand: () => void }) {
  return (
    <button
      type="button"
      id={issueRowId(issue.id)}
      className="issue-row"
      aria-expanded="false"
      aria-label={`${TYPE_NAMES[issue.type]} ${issue.identifier} ${issue.title}`}
      aria-disabled={disabled || undefined}
      onClick={onExpand}
    >
      <TypeIcon type={issue.type} />
      <span className="key">{issue.identifier}</span>
      <span className="issue-title">{issue.title}</span>
    </button>
  );
}
