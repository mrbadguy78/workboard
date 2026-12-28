import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createProject, listProjects, type CreateResult, type Project } from './api';

type LoadState = 'loading' | 'ready' | 'failed';
type Feedback = { text: string; rejected: boolean };

const NO_FEEDBACK: Feedback = { text: '', rejected: false };
const WRAP = { overflowWrap: 'anywhere' } as const;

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

export function ProjectsPanel() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(NO_FEEDBACK);
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef(false);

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
              {project.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
