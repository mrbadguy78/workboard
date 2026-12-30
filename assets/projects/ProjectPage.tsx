import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createIssue, listIssues, type CreateIssueResult, type Issue, type Project } from './api';
import { RouteLink, type Navigate } from './routing';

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
export function ProjectPage({ segment, navigate }: { segment: string; navigate: Navigate }) {
  const [state, setState] = useState<State>({ kind: IDENTIFIER.test(segment) ? 'loading' : 'missing' });
  const [issues, setIssues] = useState<Issue[]>([]);
  const [title, setTitle] = useState('');
  const [feedback, setFeedback] = useState<Feedback>({ text: '', rejected: false });
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);

  useEffect(() => {
    if (!IDENTIFIER.test(segment)) return;
    let current = true;
    void listIssues(segment).then((result) => {
      if (!current) return;
      if (result.kind === 'ok') {
        setIssues(result.issues);
        setState({ kind: 'ready', project: result.project });
      } else {
        setState({ kind: result.kind === 'not_found' ? 'missing' : 'failed' });
      }
    });
    return () => {
      current = false;
    };
  }, [segment]);

  useEffect(() => {
    if (state.kind === 'ready') heading.current?.focus();
    else message.current?.focus();
  }, [state.kind]);

  async function submit(event: FormEvent<HTMLFormElement>, projectId: number) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    const result = await createIssue(projectId, title);
    pending.current = false;

    if (result.kind === 'not_found') {
      setState({ kind: 'missing' });
      return;
    }
    setFeedback(feedbackFor(result));
    if (result.kind === 'created') {
      setIssues((current) => [result.issue, ...current]);
      setTitle('');
    }
    field.current?.focus();
  }

  return (
    <section>
      <RouteLink to="/" navigate={navigate}>
        Back to projects
      </RouteLink>
      {state.kind === 'loading' && <p>Loading issues…</p>}
      {state.kind === 'failed' && (
        <p ref={message} tabIndex={-1}>
          Could not load the issues. Reload the page to try again.
        </p>
      )}
      {state.kind === 'missing' && (
        <p ref={message} tabIndex={-1}>
          {GONE}
        </p>
      )}
      {state.kind === 'ready' && (
        <>
          <h2 ref={heading} tabIndex={-1} style={WRAP}>
            {state.project.name}
          </h2>
          <form onSubmit={(event) => void submit(event, state.project.id)}>
            <label htmlFor="issue-title">Issue title</label>{' '}
            <input
              id="issue-title"
              ref={field}
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-describedby="issue-feedback"
              aria-invalid={feedback.rejected ? 'true' : undefined}
            />{' '}
            <button type="submit">Create issue</button>
            <p id="issue-feedback" role="status" style={WRAP}>
              {feedback.text}
            </p>
          </form>
          {issues.length === 0 ? (
            <p>No issues yet.</p>
          ) : (
            <ul aria-label="Issues">
              {issues.map((issue) => (
                <li key={issue.id} style={WRAP}>
                  {issue.title}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
