export type Project = { id: number; name: string };

/** A project of the list, with the number of its issues. */
export type ListedProject = Project & { issueCount: number };

export type ListResult = { kind: 'ok'; projects: ListedProject[] } | { kind: 'failed' };

export type CreateResult =
  | { kind: 'created'; project: Project }
  | { kind: 'name_required' }
  | { kind: 'name_taken' }
  | { kind: 'failed' };

export type RenameResult =
  | { kind: 'renamed'; project: Project }
  | { kind: 'name_required' }
  | { kind: 'name_taken' }
  | { kind: 'not_found' }
  | { kind: 'failed' };

export type DeleteResult = { kind: 'deleted' } | { kind: 'not_found' } | { kind: 'not_empty' } | { kind: 'failed' };

export type Issue = { id: number; title: string };

export type IssueListResult =
  | { kind: 'ok'; project: Project; issues: Issue[] }
  | { kind: 'not_found' }
  | { kind: 'failed' };

export type CreateIssueResult =
  | { kind: 'created'; issue: Issue }
  | { kind: 'title_required' }
  | { kind: 'title_too_long' }
  | { kind: 'not_found' }
  | { kind: 'failed' };

const FAILED = { kind: 'failed' } as const;

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'number' && typeof candidate.name === 'string';
}

function isListed(value: unknown): value is ListedProject {
  if (!isProject(value)) return false;
  const count = (value as Record<string, unknown>).issueCount;
  return typeof count === 'number' && Number.isInteger(count) && count >= 0;
}

function isIssue(value: unknown): value is Issue {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'number' && typeof candidate.title === 'string';
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const error = (body as Record<string, unknown>).error;
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as Record<string, unknown>).code;
  return typeof code === 'string' ? code : null;
}

/** Never rejects: every failure becomes a tagged result. */
export async function listProjects(): Promise<ListResult> {
  try {
    const response = await fetch('/api/projects', { headers: { Accept: 'application/json' } });
    const body = await readJson(response);
    const projects = (body as { projects?: unknown } | null)?.projects;
    if (!response.ok || !Array.isArray(projects) || !projects.every(isListed)) return FAILED;
    return { kind: 'ok', projects: projects.map(({ id, name, issueCount }) => ({ id, name, issueCount })) };
  } catch {
    return FAILED;
  }
}

/** Sends the raw value: the server alone trims and validates. Never rejects. */
export async function createProject(name: string): Promise<CreateResult> {
  try {
    const response = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name }),
    });
    const body = await readJson(response);
    if (response.status === 201) {
      const project = (body as { project?: unknown } | null)?.project;
      return isProject(project) ? { kind: 'created', project: { id: project.id, name: project.name } } : FAILED;
    }
    const code = errorCode(body);
    if (response.status === 422 && code === 'name_required') return { kind: 'name_required' };
    if (response.status === 409 && code === 'name_taken') return { kind: 'name_taken' };
    return FAILED;
  } catch {
    return FAILED;
  }
}

/** Sends the raw value, as createProject does. Never rejects. */
export async function renameProject(id: number, name: string): Promise<RenameResult> {
  try {
    const response = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name }),
    });
    const body = await readJson(response);
    if (response.status === 200) {
      const project = (body as { project?: unknown } | null)?.project;
      return isProject(project) ? { kind: 'renamed', project: { id: project.id, name: project.name } } : FAILED;
    }
    const code = errorCode(body);
    if (response.status === 422 && code === 'name_required') return { kind: 'name_required' };
    if (response.status === 409 && code === 'name_taken') return { kind: 'name_taken' };
    if (response.status === 404 && code === 'not_found') return { kind: 'not_found' };
    return FAILED;
  } catch {
    return FAILED;
  }
}

/** Never rejects. */
export async function deleteProject(id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(`/api/projects/${id}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    if (response.status === 204) return { kind: 'deleted' };
    const code = errorCode(await readJson(response));
    if (response.status === 404 && code === 'not_found') return { kind: 'not_found' };
    if (response.status === 409 && code === 'project_not_empty') return { kind: 'not_empty' };
    return FAILED;
  } catch {
    return FAILED;
  }
}

/** The id is the address segment, digits only; the server decides whether it exists. Never rejects. */
export async function listIssues(projectId: string): Promise<IssueListResult> {
  try {
    const response = await fetch(`/api/projects/${projectId}/issues`, { headers: { Accept: 'application/json' } });
    const body = await readJson(response);
    if (response.status === 404 && errorCode(body) === 'not_found') return { kind: 'not_found' };
    const { project, issues } = (body ?? {}) as { project?: unknown; issues?: unknown };
    if (response.status !== 200 || !isProject(project) || !Array.isArray(issues) || !issues.every(isIssue)) {
      return FAILED;
    }
    return {
      kind: 'ok',
      project: { id: project.id, name: project.name },
      issues: issues.map(({ id, title }) => ({ id, title })),
    };
  } catch {
    return FAILED;
  }
}

/** Sends the raw value: the server alone trims and validates. Never rejects. */
export async function createIssue(projectId: number, title: string): Promise<CreateIssueResult> {
  try {
    const response = await fetch(`/api/projects/${projectId}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ title }),
    });
    const body = await readJson(response);
    if (response.status === 201) {
      const issue = (body as { issue?: unknown } | null)?.issue;
      return isIssue(issue) ? { kind: 'created', issue: { id: issue.id, title: issue.title } } : FAILED;
    }
    const code = errorCode(body);
    if (response.status === 422 && code === 'title_required') return { kind: 'title_required' };
    if (response.status === 422 && code === 'title_too_long') return { kind: 'title_too_long' };
    if (response.status === 404 && code === 'not_found') return { kind: 'not_found' };
    return FAILED;
  } catch {
    return FAILED;
  }
}
