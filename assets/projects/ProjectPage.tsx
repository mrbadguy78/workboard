import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CreateSheet } from '../shell/CreateSheet';
import { PlusIcon, ProjectIcon } from '../shell/icons';
import { createIssue, listIssues, type CreateIssueResult, type Issue, type Project } from './api';
import { RouteLink, type Navigate } from './routing';
import type { ProjectStore } from './useProjects';

export const GONE = 'This project no longer exists.';

const WRAP = { overflowWrap: 'anywhere' } as const;
// Anything else in the address cannot be a project: no request is made.
const IDENTIFIER = /^[0-9]{1,10}$/;

type State =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | { kind: 'ready'; project: Project };
type Feedback = { text: string; rejected: boolean };

const NO_FEEDBACK: Feedback = { text: '', rejected: false };

// Fixed texts only: nothing the server sends is shown, except the stored title.
function feedbackFor(result: Exclude<CreateIssueResult, { kind: 'not_found' }>): Feedback {
  switch (result.kind) {
    case 'created':
      return { text: `Issue "${result.issue.title}" created.`, rejected: false };
    case 'title_required':
      return { text: 'Enter an issue title.', rejected: true };
    case 'title_too_long':
      return { text: 'Use at most 255 characters for the issue title.', rejected: true };
    case 'failed':
      return { text: 'Could not save the issue. Try again.', rejected: true };
  }
}

/** The page of one project: its issues and the form that creates one. */
export function ProjectPage({
  segment,
  navigate,
  store,
}: {
  segment: string;
  navigate: Navigate;
  store: ProjectStore;
}) {
  const [state, setState] = useState<State>({ kind: IDENTIFIER.test(segment) ? 'loading' : 'missing' });
  const [issues, setIssues] = useState<Issue[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(NO_FEEDBACK);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const newIssue = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  // The store changes with every render; the request below must use the latest one.
  const latestStore = useRef(store);
  latestStore.current = store;
  const count = useRef(0);

  useEffect(() => {
    if (!IDENTIFIER.test(segment)) {
      // Nothing to ask for, and nothing to keep: a project that cannot exist is not listed.
      return;
    }
    let current = true;
    void listIssues(segment).then((result) => {
      if (!current) return;
      if (result.kind === 'ok') {
        count.current = result.issues.length;
        setIssues(result.issues);
        setState({ kind: 'ready', project: result.project });
        latestStore.current.open(result.project, result.issues.length);
      } else {
        if (result.kind === 'not_found') latestStore.current.remove(Number(segment));
        setState({ kind: result.kind === 'not_found' ? 'missing' : 'failed' });
      }
    });
    return () => {
      current = false;
    };
  }, [segment]);

  // Before paint, so that the focus moves in the same commit as the content it goes to.
  useLayoutEffect(() => {
    if (state.kind === 'ready') heading.current?.focus();
    else message.current?.focus();
  }, [state.kind]);

  function closeForm() {
    flushSync(() => {
      setFormOpen(false);
      setTitle('');
      // A rejection is about the text that is gone; any other message stays.
      setFeedback((current) => (current.rejected ? NO_FEEDBACK : current));
    });
    newIssue.current?.focus();
  }

  async function submit(projectId: number) {
    if (pending.current) return;
    pending.current = true;
    const result = await createIssue(projectId, title);
    pending.current = false;

    if (result.kind === 'not_found') {
      latestStore.current.remove(projectId);
      setState({ kind: 'missing' });
      return;
    }
    setFeedback(feedbackFor(result));
    if (result.kind === 'created') {
      count.current += 1;
      setIssues((current) => [result.issue, ...current]);
      latestStore.current.setCount(projectId, count.current);
      setTitle('');
    }
    field.current?.focus();
  }

  return (
    <section className="page">
      {state.kind === 'loading' && (
        <div className="bar">
          <RouteLink className="back" to="/" navigate={navigate}>
            Back to projects
          </RouteLink>
        </div>
      )}
      {state.kind === 'loading' && <p className="note">Loading issues…</p>}
      {state.kind === 'failed' && (
        <>
          <div className="bar">
            <RouteLink className="back" to="/" navigate={navigate}>
              Back to projects
            </RouteLink>
          </div>
          <p className="note" ref={message} tabIndex={-1}>
            Could not load the issues. Reload the page to try again.
          </p>
        </>
      )}
      {state.kind === 'missing' && (
        <>
          <div className="bar">
            <RouteLink className="back" to="/" navigate={navigate}>
              Back to projects
            </RouteLink>
          </div>
          <p className="note" ref={message} tabIndex={-1}>
            {GONE}
          </p>
        </>
      )}
      {state.kind === 'ready' && (
        <>
          <div className="bar">
            <div className="titles">
              <RouteLink className="back" to="/" navigate={navigate}>
                Back to projects
              </RouteLink>
              <h2 ref={heading} tabIndex={-1} style={WRAP}>
                <ProjectIcon id={state.project.id} className="on" />
                <span>{state.project.name}</span>
              </h2>
            </div>
            {!formOpen && (
              <button
                type="button"
                ref={newIssue}
                className="go"
                onClick={() => {
                  setFormOpen(true);
                }}
              >
                <PlusIcon />
                New issue
              </button>
            )}
          </div>
          {!formOpen && (
            <p
              id="issue-feedback"
              role="status"
              className="msg note"
              data-rejected={feedback.rejected ? 'true' : undefined}
              style={WRAP}
            >
              {feedback.text}
            </p>
          )}
          {formOpen && (
            <div className="list">
              <div className="open new">
                <CreateSheet
                  heading="New issue"
                  fieldLabel="Issue title"
                  submitLabel="Create issue"
                  fieldId="issue-title"
                  messageId="issue-feedback"
                  fieldRef={field}
                  value={title}
                  onChange={setTitle}
                  onSubmit={() => void submit(state.project.id)}
                  onClose={closeForm}
                  isPending={() => pending.current}
                  message={feedback.text}
                  rejected={feedback.rejected}
                />
              </div>
            </div>
          )}
          {issues.length === 0 ? (
            <p className="empty">No issues yet.</p>
          ) : (
            <ul className="list" aria-label="Issues">
              {issues.map((issue) => (
                <li key={issue.id} className="line" style={WRAP}>
                  <p className="issue-row">{issue.title}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
