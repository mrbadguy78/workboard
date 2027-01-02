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

/** The types of an issue, in the order the picker lists them. */
export const ISSUE_TYPES = ['epic', 'story', 'task', 'bug'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

/** What a form holds, and what a create or an edit sends. */
export type IssueValues = { title: string; type: IssueType; description: string };

export type Issue = { id: number; identifier: string; type: IssueType; title: string; description: string | null };

export type IssueListResult =
  | { kind: 'ok'; project: Project; issues: Issue[] }
  | { kind: 'not_found' }
  | { kind: 'failed' };

export type CreateIssueResult =
  | { kind: 'created'; issue: Issue }
  | { kind: 'title_required' }
  | { kind: 'title_too_long' }
  | { kind: 'description_too_long' }
  | { kind: 'not_found' }
  | { kind: 'failed' };

export type EditIssueResult =
  | { kind: 'saved'; issue: Issue }
  | { kind: 'title_required' }
  | { kind: 'title_too_long' }
  | { kind: 'description_too_long' }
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
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.title === 'string' &&
    typeof candidate.identifier === 'string' &&
    (ISSUE_TYPES as readonly unknown[]).includes(candidate.type) &&
    (candidate.description === null || typeof candidate.description === 'string')
  );
}

const issueFrom = ({ id, identifier, type, title, description }: Issue): Issue => ({
  id,
  identifier,
  type,
  title,
  description,
});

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
      issues: issues.map(issueFrom),
    };
  } catch {
    return FAILED;
  }
}

// The codes by which the server refuses a value of an issue, on a create and on an edit.
const REFUSED_VALUES = ['title_required', 'title_too_long', 'description_too_long'] as const;

type RefusedIssue = { kind: (typeof REFUSED_VALUES)[number] } | { kind: 'not_found' } | { kind: 'failed' };

/** One request that stores an issue. The answer with the stored issue has the status `stored`. Never rejects. */
async function sendIssue(
  url: string,
  method: 'POST' | 'PATCH',
  values: Partial<IssueValues>,
  stored: number,
): Promise<{ kind: 'stored'; issue: Issue } | RefusedIssue> {
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(values),
    });
    const body = await readJson(response);
    if (response.status === stored) {
      const issue = (body as { issue?: unknown } | null)?.issue;
      return isIssue(issue) ? { kind: 'stored', issue: issueFrom(issue) } : FAILED;
    }
    const code = errorCode(body);
    const refused = REFUSED_VALUES.find((value) => value === code);
    if (response.status === 422 && refused) return { kind: refused };
    if (response.status === 404 && code === 'not_found') return { kind: 'not_found' };
    return FAILED;
  } catch {
    return FAILED;
  }
}

/**
 * Sends the raw values: the server alone trims and validates. The type Task and
 * an empty description are the server's defaults and are left out. Never rejects.
 */
export async function createIssue(projectId: number, { title, type, description }: IssueValues): Promise<CreateIssueResult> {
  const values = {
    title,
    ...(type === 'task' ? {} : { type }),
    ...(description === '' ? {} : { description }),
  };
  const result = await sendIssue(`/api/projects/${projectId}/issues`, 'POST', values, 201);
  return result.kind === 'stored' ? { kind: 'created', issue: result.issue } : result;
}

/** Sends the given values only, so that the others stay as stored. Never rejects. */
export async function editIssue(projectId: number, issueId: number, changes: Partial<IssueValues>): Promise<EditIssueResult> {
  const result = await sendIssue(`/api/projects/${projectId}/issues/${issueId}`, 'PATCH', changes, 200);
  return result.kind === 'stored' ? { kind: 'saved', issue: result.issue } : result;
}
