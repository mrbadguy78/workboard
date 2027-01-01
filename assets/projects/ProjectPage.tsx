import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { PlusIcon, ProjectIcon } from '../shell/icons';
import {
  createIssue,
  editIssue,
  listIssues,
  type CreateIssueResult,
  type EditIssueResult,
  type Issue,
  type IssueValues,
  type Project,
} from './api';
import { DiscardDialog } from './DiscardDialog';
import { IssueForm } from './IssueForm';
import { IssueRow, issueRowId } from './IssueRow';
import { IssueSheet } from './IssueSheet';
import { RouteLink, type Guard, type Navigate } from './routing';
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
/** The one thing that is open: nothing, the create form, or one issue shown or edited. */
type Sheet = { kind: 'none' } | { kind: 'create' } | { kind: 'show' | 'edit'; id: number };
/** A request under way. "saving" has unsaved text with it; "quiet" is a title alone. */
type Pending = 'none' | 'quiet' | 'saving';
type Field = 'title' | 'description';
type Feedback = { text: string; refused?: Field; saved?: boolean };

const NOTHING: Sheet = { kind: 'none' };
const NO_FEEDBACK: Feedback = { text: '' };
const EMPTY_VALUES: IssueValues = { title: '', type: 'task', description: '' };
const SAVE_FAILED = 'Could not save the issue. Try again.';
// Long enough for the status region to be on the page before its text arrives.
const ANNOUNCE_AFTER_MS = 100;

type Refusal = Exclude<CreateIssueResult | EditIssueResult, { kind: 'created' } | { kind: 'saved' } | { kind: 'not_found' }>;

// Fixed texts only: nothing the server sends is shown, except the stored title.
function refusalFor(result: Refusal): Feedback {
  switch (result.kind) {
    case 'title_required':
      return { text: 'Enter an issue title.', refused: 'title' };
    case 'title_too_long':
      return { text: 'Use at most 255 characters for the issue title.', refused: 'title' };
    case 'description_too_long':
      return { text: 'Use at most 10,000 characters for the description.', refused: 'description' };
    case 'failed':
      return { text: SAVE_FAILED, refused: 'title' };
  }
}

const valuesOf = ({ title, type, description }: Issue): IssueValues => ({ title, type, description: description ?? '' });

/** The values of the form that differ from the saved ones. */
function changesTo(issue: Issue, values: IssueValues): Partial<IssueValues> {
  const saved = valuesOf(issue);
  return Object.fromEntries(Object.entries(values).filter(([name, value]) => saved[name as keyof IssueValues] !== value));
}

/** The page of one project: its issues, one of them expanded or edited, and the form that creates one. */
export function ProjectPage({
  segment,
  navigate,
  store,
  leaveGuard,
  onSaving,
}: {
  segment: string;
  navigate: Navigate;
  store: ProjectStore;
  /** Where this page registers what to ask before a link or the dock's "+" leaves it. */
  leaveGuard: RefObject<Guard | null>;
  /** Tells the shell to disable its links while a save is under way. */
  onSaving: (saving: boolean) => void;
}) {
  const [state, setState] = useState<State>({ kind: IDENTIFIER.test(segment) ? 'loading' : 'missing' });
  const [issues, setIssues] = useState<Issue[]>([]);
  const [sheet, setSheet] = useState<Sheet>(NOTHING);
  const [values, setValues] = useState<IssueValues>(EMPTY_VALUES);
  const [feedback, setFeedback] = useState<Feedback>(NO_FEEDBACK);
  const [request, setRequest] = useState<Pending>('none');
  // What to do if the user discards the unsaved text; null while nothing is asked.
  const [asking, setAsking] = useState<{ leave: () => void } | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const descriptionField = useRef<HTMLTextAreaElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  // The field or picker of the open form that had the focus last.
  const lastField = useRef<HTMLElement | null>(null);
  // The wait before "saved" is announced.
  const announcement = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const newIssue = useRef<HTMLButtonElement>(null);
  // Read at once, before the next render: it stops a second submit.
  const pending = useRef<Pending>('none');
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

  const edited = sheet.kind === 'edit' ? issues.find((issue) => issue.id === sheet.id) : undefined;
  const unsaved =
    sheet.kind === 'create'
      ? values.description.trim() !== ''
      : edited !== undefined && Object.keys(changesTo(edited, values)).length > 0;
  const saving = request === 'saving';
  const shown = sheet.kind === 'show' ? sheet.id : null;

  /** Every way out of a form goes through here. */
  function guard(leave: () => void) {
    if (pending.current === 'saving') return;
    if (unsaved) setAsking({ leave });
    else leave();
  }

  /** The ways out on this page also wait for a title alone to be stored; links do not. */
  function guardOnPage(leave: () => void) {
    if (pending.current === 'none') guard(leave);
  }

  useLayoutEffect(() => {
    leaveGuard.current = guard;
    return () => {
      leaveGuard.current = null;
    };
  });

  useEffect(() => {
    onSaving(saving);
    return () => onSaving(false);
  }, [saving]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Escape collapses, unless a menu or anything else has used it.
  useEffect(() => {
    if (shown === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) collapse(shown);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shown]);

  function startRequest(kind: Pending) {
    pending.current = kind;
    setRequest(kind);
  }

  /** Puts another sheet on the page. A refusal is about the text that is gone; any other message stays. */
  function open(next: Sheet) {
    flushSync(() => {
      setSheet(next);
      setFeedback((current) => (current.refused ? NO_FEEDBACK : current));
    });
  }

  function expand(id: number) {
    open({ kind: 'show', id });
    collapseButton.current?.focus();
    // The whole sheet if it fits, else its top. Missing in some environments, such as jsdom.
    collapseButton.current?.closest('.open')?.scrollIntoView?.({ block: 'nearest' });
  }

  function collapse(id: number) {
    open(NOTHING);
    document.getElementById(issueRowId(id))?.focus();
  }

  function openCreate() {
    clearTimeout(announcement.current);
    setValues(EMPTY_VALUES);
    setFeedback((current) => (current.saved ? NO_FEEDBACK : current));
    open({ kind: 'create' });
  }

  function closeCreate() {
    open(NOTHING);
    newIssue.current?.focus();
  }

  function openEdit(issue: Issue) {
    clearTimeout(announcement.current);
    setValues(valuesOf(issue));
    setFeedback(NO_FEEDBACK);
    open({ kind: 'edit', id: issue.id });
  }

  function closeEdit(id: number) {
    open({ kind: 'show', id });
    editButton.current?.focus();
  }

  function focusField(refused: Field | undefined) {
    (refused === 'description' ? descriptionField : titleField).current?.focus();
  }

  async function create(projectId: number) {
    if (pending.current !== 'none') return;
    startRequest(values.description.trim() === '' ? 'quiet' : 'saving');
    const result = await createIssue(projectId, values);
    startRequest('none');

    if (result.kind === 'not_found') {
      latestStore.current.remove(projectId);
      setSheet(NOTHING);
      setState({ kind: 'missing' });
      return;
    }
    if (result.kind !== 'created') {
      const refusal = refusalFor(result);
      setFeedback(refusal);
      focusField(refusal.refused);
      return;
    }
    count.current += 1;
    setIssues((current) => [result.issue, ...current]);
    latestStore.current.setCount(projectId, count.current);
    setValues(EMPTY_VALUES);
    setFeedback({ text: `Issue "${result.issue.title}" created.` });
    focusField(undefined);
  }

  /** The details again, and then the message, so that the status region is there before its text. */
  function finishEdit(issue: Issue) {
    setFeedback(NO_FEEDBACK);
    closeEdit(issue.id);
    clearTimeout(announcement.current);
    announcement.current = setTimeout(
      () => setFeedback({ text: `Issue ${issue.identifier} saved.`, saved: true }),
      ANNOUNCE_AFTER_MS,
    );
  }

  async function save(projectId: number, issue: Issue) {
    if (pending.current !== 'none') return;
    const changes = changesTo(issue, values);
    // Nothing to store: no request.
    if (Object.keys(changes).length === 0) {
      finishEdit(issue);
      return;
    }
    startRequest('saving');
    const result = await editIssue(projectId, issue.id, changes);
    startRequest('none');

    if (result.kind === 'saved') {
      // The whole issue as stored, which may hold what another tab saved.
      setIssues((current) => current.map((item) => (item.id === issue.id ? result.issue : item)));
      finishEdit(result.issue);
      return;
    }
    const refusal: Feedback =
      result.kind === 'not_found' ? { text: 'This issue no longer exists.', refused: 'title' } : refusalFor(result);
    setFeedback(refusal);
    focusField(refusal.refused);
  }

  function rememberField(event: FocusEvent<HTMLElement>) {
    if (event.target.matches('input, textarea, [aria-haspopup]')) lastField.current = event.target;
  }

  function keepEditing() {
    setAsking(null);
    lastField.current?.focus();
  }

  function discard() {
    const leave = asking!.leave;
    flushSync(() => setAsking(null));
    leave();
  }

  // What both forms are given.
  const formProps = {
    values,
    onChange: setValues,
    isPending: () => pending.current !== 'none',
    busy: request !== 'none',
    saving,
    message: saving ? 'Saving…' : feedback.text,
    refused: saving ? undefined : feedback.refused,
    titleRef: titleField,
    descriptionRef: descriptionField,
  };
  const formOpen = sheet.kind === 'create' || edited !== undefined;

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
              <RouteLink className="back" to="/" navigate={navigate} disabled={saving}>
                Back to projects
              </RouteLink>
              <h2 ref={heading} tabIndex={-1} style={WRAP}>
                <ProjectIcon id={state.project.id} className="on" />
                <span>{state.project.name}</span>
              </h2>
            </div>
            {sheet.kind !== 'create' && (
              <button
                type="button"
                ref={newIssue}
                className="go"
                aria-disabled={saving || undefined}
                onClick={() => guardOnPage(openCreate)}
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
              data-rejected={feedback.refused ? 'true' : undefined}
              style={WRAP}
            >
              {feedback.text}
            </p>
          )}
          {sheet.kind === 'create' && (
            <div className="list">
              <div className="open new" onFocus={rememberField}>
                <IssueForm
                  {...formProps}
                  heading="New issue"
                  submitLabel="Create issue"
                  onSubmit={() => void create(state.project.id)}
                  onClose={() => guard(closeCreate)}
                  onCancel={closeCreate}
                />
              </div>
            </div>
          )}
          {issues.length === 0 ? (
            <p className="empty">No issues yet.</p>
          ) : (
            <ul className="list" aria-label="Issues">
              {issues.map((issue) => {
                const active = (sheet.kind === 'show' || sheet.kind === 'edit') && sheet.id === issue.id;
                return (
                  <li
                    key={issue.id}
                    className={active ? 'open' : 'line'}
                    style={WRAP}
                    onFocus={active ? rememberField : undefined}
                  >
                    {!active ? (
                      <IssueRow issue={issue} disabled={saving} onExpand={() => guardOnPage(() => expand(issue.id))} />
                    ) : sheet.kind === 'edit' ? (
                      <IssueForm
                        {...formProps}
                        heading={`Edit ${issue.identifier}`}
                        submitLabel="Save"
                        onSubmit={() => void save(state.project.id, issue)}
                        onClose={() => guard(() => closeEdit(issue.id))}
                        onCancel={() => closeEdit(issue.id)}
                      />
                    ) : (
                      <IssueSheet
                        issue={issue}
                        editRef={editButton}
                        collapseRef={collapseButton}
                        onEdit={() => openEdit(issue)}
                        onCollapse={() => collapse(issue.id)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {asking && <DiscardDialog onKeep={keepEditing} onDiscard={discard} />}
        </>
      )}
    </section>
  );
}
