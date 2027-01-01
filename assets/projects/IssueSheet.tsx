import type { RefObject } from 'react';
import { ChevronUpIcon, TypeIcon } from '../shell/icons';
import type { Issue } from './api';
import { TYPE_NAMES } from './issueTypes';

// Line breaks, indentation and long words of a description are shown as entered.
const AS_TYPED = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } as const;

type Props = {
  issue: Issue;
  editRef: RefObject<HTMLButtonElement | null>;
  collapseRef: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onCollapse: () => void;
};

/** The expanded issue, drawn as the page's active sheet. */
export function IssueSheet({ issue, editRef, collapseRef, onEdit, onCollapse }: Props) {
  const titleId = `issue-${issue.id}-title`;

  return (
    <article className="sheet issue" aria-labelledby={titleId}>
      <div className="issue-head">
        <span className="key">{issue.identifier}</span>
        <span className="issue-type">
          <TypeIcon type={issue.type} />
          {TYPE_NAMES[issue.type]}
        </span>
        <button type="button" ref={editRef} className="quiet" onClick={onEdit}>
          Edit
        </button>
        <button
          type="button"
          ref={collapseRef}
          className="ic collapse"
          aria-label={`Collapse ${issue.identifier}`}
          aria-expanded="true"
          onClick={onCollapse}
        >
          <ChevronUpIcon />
        </button>
      </div>
      <h3 id={titleId} className="title" style={{ overflowWrap: 'anywhere' }}>
        {issue.title}
      </h3>
      {issue.description !== null && (
        <p className="description" style={AS_TYPED}>
          {issue.description}
        </p>
      )}
    </article>
  );
}
