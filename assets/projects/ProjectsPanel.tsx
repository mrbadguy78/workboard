import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CreateSheet } from '../shell/CreateSheet';
import { DotsIcon, PlusIcon, ProjectIcon } from '../shell/icons';
import { MenuButton } from '../shell/Menu';
import { createProject, deleteProject, renameProject, type CreateResult, type ListedProject } from './api';
import { DeleteDialog } from './DeleteDialog';
import { GONE } from './ProjectPage';
import { RenameForm, renameFieldId } from './RenameForm';
import { projectLinkId, projectPath, RouteLink, type Navigate } from './routing';
import { activeProjectId, type ProjectStore } from './useProjects';

type Feedback = { text: string; rejected: boolean };

const NO_FEEDBACK: Feedback = { text: '', rejected: false };
const WRAP = { overflowWrap: 'anywhere' } as const;

const DELETE_FAILED = 'Could not delete the project. Try again.';
const RENAME_ERRORS = {
  name_required: 'Enter a project name.',
  name_taken: 'A project with this name already exists.',
  failed: 'Could not rename the project. Try again.',
} as const;

type Renaming = { id: number; error: string };
type Deleting = { project: ListedProject; error: string };

const menuButtonId = (id: number) => `project-menu-${id}`;

function focusMenuButton(id: number) {
  document.getElementById(menuButtonId(id))?.focus();
}

export const plural = (count: number) => `${count} ${count === 1 ? 'issue' : 'issues'}`;

// Fixed texts only: nothing the server sends is shown. A success goes to the toast instead.
function refusalFor(result: Exclude<CreateResult, { kind: 'created' }>): Feedback {
  switch (result.kind) {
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
  store: ProjectStore;
  /** The project whose page was just left: its name gets the focus. */
  returnTo: string | null;
  /** Counts the requests to open the create form, from the dock's "+". Zero: none. */
  createRequest: number;
  /** Tells the page whether the create form is open: then no project is active. */
  onFormOpen: (open: boolean) => void;
  /** Confirms a create, rename or delete. */
  onSuccess: (text: string) => void;
};

/** The overview: the projects as one active sheet and flat rows, and the form that creates a project. */
export function ProjectsPanel({ navigate, store, returnTo, createRequest, onFormOpen, onSuccess }: Props) {
  const { projects, phase } = store;
  const [formOpen, setFormOpen] = useState(createRequest > 0);
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(NO_FEEDBACK);
  const field = useRef<HTMLInputElement>(null);
  const newProject = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [renaming, setRenaming] = useState<Renaming | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  // One rename or delete request at a time; other activations are ignored.
  const actionPending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  // False once a delete is settled, so that closing the dialog is no cancel.
  const cancellable = useRef(false);
  const handledRequest = useRef(createRequest);

  // The sheet is the project opened last, otherwise the first; while the form is open, the form is.
  const sheetId = formOpen ? null : activeProjectId(projects, store.lastOpened);

  useEffect(() => {
    onFormOpen(formOpen);
    return () => onFormOpen(false);
  }, [formOpen]);

  // Once, when the list is known: a project no longer listed gets no focus.
  useEffect(() => {
    if (phase === 'ready' && returnTo !== null && createRequest === 0) {
      document.getElementById(projectLinkId(returnTo))?.focus();
    }
  }, [phase, returnTo]);

  /** "New project" and the dock's "+": open the form, or focus its field. Nothing while a rename or delete is pending. */
  function requestForm() {
    if (actionPending.current) return;
    if (formOpen) {
      field.current?.focus();
      return;
    }
    setRenaming(null);
    setFormOpen(true);
  }

  // A new request from the dock is the only trigger.
  useEffect(() => {
    if (createRequest === handledRequest.current) return;
    handledRequest.current = createRequest;
    if (createRequest > 0) requestForm();
  }, [createRequest]);

  function closeForm() {
    flushSync(() => {
      setFormOpen(false);
      setName('');
      // A rejection is about the text that is gone; any other message stays.
      setFeedback((current) => (current.rejected ? NO_FEEDBACK : current));
    });
    newProject.current?.focus();
  }

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    try {
      const result = await createProject(name);
      if (result.kind === 'created') {
        setFeedback(NO_FEEDBACK);
        store.add(result.project);
        setName('');
        onSuccess(`Project "${result.project.name}" created.`);
      } else {
        setFeedback(refusalFor(result));
      }
    } finally {
      pending.current = false;
      field.current?.focus();
    }
  }

  /** Takes a project that was deleted, here or elsewhere, off the page; `text` is what stays inline. */
  function removeProject(id: number, text: string) {
    flushSync(() => {
      setRenaming(null);
      setDeleting(null);
      store.remove(id);
      setFeedback({ text, rejected: false });
    });
    (formOpen ? field.current : newProject.current)?.focus();
  }

  function openRename(id: number) {
    if (actionPending.current) return;
    setRenaming({ id, error: '' });
  }

  function cancelRename(id: number) {
    if (actionPending.current) return;
    flushSync(() => setRenaming(null));
    focusMenuButton(id);
  }

  async function saveRename(project: ListedProject, value: string) {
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
          store.rename(result.project);
          setFeedback(NO_FEEDBACK);
        });
        focusMenuButton(id);
        onSuccess(`Project "${project.name}" renamed to "${newName}".`);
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

  function openDelete(project: ListedProject) {
    if (actionPending.current) return;
    cancellable.current = true;
    setRenaming(null);
    setDeleting({ project, error: '' });
  }

  function cancelDelete(id: number) {
    if (!cancellable.current) return;
    setDeleting(null);
    focusMenuButton(id);
  }

  async function confirmDelete(project: ListedProject) {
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
    removeProject(project.id, result.kind === 'deleted' ? '' : GONE);
    if (result.kind === 'deleted') onSuccess(`Project "${project.name}" deleted.`);
  }

  return (
    <section className="projects">
      <div className="bar">
        <h2>Projects</h2>
        {!formOpen && (
          <button type="button" ref={newProject} className="go" onClick={requestForm}>
            <PlusIcon />
            New project
          </button>
        )}
      </div>
      {!formOpen && (
        <p
          id="project-feedback"
          role="status"
          className="msg note"
          data-rejected={feedback.rejected ? 'true' : undefined}
          style={WRAP}
        >
          {feedback.text}
        </p>
      )}
      {formOpen && (
        <div className="shelf new">
          <div className="open new">
            <CreateSheet
              heading="New project"
              fieldLabel="Project name"
              submitLabel="Create project"
              fieldId="project-name"
              messageId="project-feedback"
              fieldRef={field}
              value={name}
              onChange={setName}
              onSubmit={() => void submit()}
              onClose={closeForm}
              isPending={() => pending.current}
              message={feedback.text}
              rejected={feedback.rejected}
            />
          </div>
        </div>
      )}
      {phase === 'loading' && projects.length === 0 && <p className="note">Loading projects…</p>}
      {phase === 'failed' && <p className="note">Could not load the projects. Reload the page to try again.</p>}
      {phase === 'ready' && projects.length === 0 && <p className="empty">No projects yet.</p>}
      {projects.length > 0 && (
        <ul className="shelf" aria-label="Projects">
          {projects.map((project) => {
            const active = project.id === sheetId;
            const renamingThis = renaming?.id === project.id;
            return (
              <li
                key={project.id}
                className={active ? 'open' : 'line'}
                data-active={active ? 'true' : undefined}
                style={WRAP}
              >
                <div className={active ? 'sheet proj entry' : 'pline entry'}>
                  <ProjectIcon id={project.id} className={active ? 'on' : undefined} />
                  {renamingThis ? (
                    <RenameForm
                      id={project.id}
                      name={project.name}
                      error={renaming.error}
                      onSave={(value) => void saveRename(project, value)}
                      onCancel={() => cancelRename(project.id)}
                    />
                  ) : (
                    <RouteLink
                      id={projectLinkId(project.id)}
                      className="name"
                      to={projectPath(project.id)}
                      navigate={navigate}
                    >
                      {project.name}
                    </RouteLink>
                  )}
                  <p className="count" data-count>
                    {plural(project.issueCount)}
                  </p>
                  {!renamingThis && (
                    <MenuButton
                      buttonId={menuButtonId(project.id)}
                      buttonClassName="ic more"
                      label={`More actions for ${project.name}`}
                      items={[
                        { label: 'Rename', onSelect: () => openRename(project.id) },
                        { label: 'Delete', danger: true, onSelect: () => openDelete(project) },
                      ]}
                    >
                      <DotsIcon />
                    </MenuButton>
                  )}
                </div>
              </li>
            );
          })}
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
