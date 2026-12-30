import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { createProject, deleteProject, listProjects, renameProject, type CreateResult, type Project } from './api';
import { DeleteDialog } from './DeleteDialog';
import { GONE } from './ProjectPage';
import { RenameForm, renameFieldId } from './RenameForm';
import { projectLinkId, projectPath, RouteLink, type Navigate } from './routing';

type LoadState = 'loading' | 'ready' | 'failed';
type Feedback = { text: string; rejected: boolean };

const NO_FEEDBACK: Feedback = { text: '', rejected: false };
const WRAP = { overflowWrap: 'anywhere' } as const;
// Spacing by margin: a text node would become part of the row's text.
const ROW_BUTTON = { marginInlineStart: '0.5em' } as const;

const DELETE_FAILED = 'Could not delete the project. Try again.';
const RENAME_ERRORS = {
  name_required: 'Enter a project name.',
  name_taken: 'A project with this name already exists.',
  failed: 'Could not rename the project. Try again.',
} as const;

type Renaming = { id: number; error: string };
type Deleting = { project: Project; error: string };

const rowButtonId = (action: 'rename' | 'delete', id: number) => `${action}-project-${id}`;

function focusRowButton(action: 'rename' | 'delete', id: number) {
  document.getElementById(rowButtonId(action, id))?.focus();
}

// Fixed texts only: nothing the server sends is shown.
function feedbackFor(result: CreateResult): Feedback {
  switch (result.kind) {
    case 'created':
      return { text: `Project "${result.project.name}" created.`, rejected: false };
    case 'name_required':
      return { text: 'Enter a project name.', rejected: true };
    case 'name_taken':
      return { text: 'A project with this name already exists.', rejected: true };
    case 'failed':
      return { text: 'Could not save the project. Try again.', rejected: true };
  }
}

type Props = {
  navigate: Navigate;
  /** The project whose page was just left: its name gets the focus. */
  returnTo: string | null;
};

export function ProjectsPanel({ navigate, returnTo }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(NO_FEEDBACK);
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [renaming, setRenaming] = useState<Renaming | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  // One rename or delete request at a time; other activations are ignored.
  const actionPending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  // False once a delete is settled, so that closing the dialog is no cancel.
  const cancellable = useRef(false);

  useEffect(() => {
    let current = true;
    void listProjects().then((result) => {
      if (!current) return;
      if (result.kind === 'failed') {
        setLoadState('failed');
        return;
      }
      // A project created while the list was loading is already in state.
      setProjects((created) => [
        ...created.filter((project) => !result.projects.some((loaded) => loaded.id === project.id)),
        ...result.projects,
      ]);
      setLoadState('ready');
    });
    return () => {
      current = false;
    };
  }, []);

  // Once, when the list has loaded: a project no longer listed gets no focus.
  useEffect(() => {
    if (loadState === 'ready' && returnTo !== null) document.getElementById(projectLinkId(returnTo))?.focus();
  }, [loadState, returnTo]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    try {
      const result = await createProject(name);
      setFeedback(feedbackFor(result));
      if (result.kind === 'created') {
        const created = result.project;
        setProjects((current) => [created, ...current.filter((project) => project.id !== created.id)]);
        setName('');
      }
    } finally {
      pending.current = false;
      field.current?.focus();
    }
  }

  /** Takes a project that was deleted, here or elsewhere, off the page. */
  function removeProject(id: number, text: string) {
    flushSync(() => {
      setRenaming(null);
      setDeleting(null);
      setProjects((current) => current.filter((project) => project.id !== id));
      setFeedback({ text, rejected: false });
    });
    field.current?.focus();
  }

  function openRename(id: number) {
    if (actionPending.current) return;
    setRenaming({ id, error: '' });
  }

  function cancelRename(id: number) {
    if (actionPending.current) return;
    flushSync(() => setRenaming(null));
    focusRowButton('rename', id);
  }

  async function saveRename(project: Project, value: string) {
    if (actionPending.current) return;
    actionPending.current = true;
    const { id } = project;
    // Cleared first, so that a repeated error is announced again.
    setRenaming({ id, error: '' });
    const result = await renameProject(id, value);
    actionPending.current = false;

    switch (result.kind) {
      case 'renamed': {
        const { name: newName } = result.project;
        flushSync(() => {
          setRenaming(null);
          setProjects((current) => current.map((other) => (other.id === id ? result.project : other)));
          setFeedback({ text: `Project "${project.name}" renamed to "${newName}".`, rejected: false });
        });
        focusRowButton('rename', id);
        return;
      }
      case 'not_found':
        removeProject(id, GONE);
        return;
      default:
        setRenaming({ id, error: RENAME_ERRORS[result.kind] });
        document.getElementById(renameFieldId(id))?.focus();
    }
  }

  function openDelete(project: Project) {
    if (actionPending.current) return;
    cancellable.current = true;
    setRenaming(null);
    setDeleting({ project, error: '' });
  }

  function cancelDelete(id: number) {
    if (!cancellable.current) return;
    setDeleting(null);
    focusRowButton('delete', id);
  }

  async function confirmDelete(project: Project) {
    if (actionPending.current) return;
    actionPending.current = true;
    // Cleared first, so that a repeated error is announced again.
    setDeleting({ project, error: '' });
    const result = await deleteProject(project.id);
    actionPending.current = false;

    if (result.kind === 'failed') {
      setDeleting({ project, error: DELETE_FAILED });
      return;
    }
    if (result.kind === 'not_empty') {
      setDeleting({ project, error: `Project "${project.name}" has issues and cannot be deleted.` });
      return;
    }
    cancellable.current = false;
    dialog.current?.close();
    removeProject(project.id, result.kind === 'deleted' ? `Project "${project.name}" deleted.` : GONE);
  }

  return (
    <section>
      <form onSubmit={submit}>
        <label htmlFor="project-name">Project name</label>{' '}
        <input
          id="project-name"
          ref={field}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-describedby="project-feedback"
          aria-invalid={feedback.rejected ? 'true' : undefined}
        />{' '}
        <button type="submit">Create project</button>
        <p id="project-feedback" role="status" style={WRAP}>
          {feedback.text}
        </p>
      </form>
      {loadState === 'loading' && <p>Loading projects…</p>}
      {loadState === 'failed' && <p>Could not load the projects. Reload the page to try again.</p>}
      {loadState === 'ready' && projects.length === 0 && <p>No projects yet.</p>}
      {projects.length > 0 && (
        <ul aria-label="Projects">
          {projects.map((project) => (
            <li key={project.id} style={WRAP}>
              {renaming?.id === project.id ? (
                <RenameForm
                  id={project.id}
                  name={project.name}
                  error={renaming.error}
                  onSave={(value) => void saveRename(project, value)}
                  onCancel={() => cancelRename(project.id)}
                />
              ) : (
                <>
                  <RouteLink id={projectLinkId(project.id)} to={projectPath(project.id)} navigate={navigate}>
                    {project.name}
                  </RouteLink>
                  <input
                    type="button"
                    id={rowButtonId('rename', project.id)}
                    value="Rename"
                    aria-label={`Rename ${project.name}`}
                    style={ROW_BUTTON}
                    onClick={() => openRename(project.id)}
                  />
                  <input
                    type="button"
                    id={rowButtonId('delete', project.id)}
                    value="Delete"
                    aria-label={`Delete ${project.name}`}
                    style={ROW_BUTTON}
                    onClick={() => openDelete(project)}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <DeleteDialog
          ref={dialog}
          name={deleting.project.name}
          error={deleting.error}
          isPending={() => actionPending.current}
          onConfirm={() => void confirmDelete(deleting.project)}
          onCancelled={() => cancelDelete(deleting.project.id)}
        />
      )}
    </section>
  );
}
