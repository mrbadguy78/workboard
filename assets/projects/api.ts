export type Project = { id: number; name: string };

export type ListResult = { kind: 'ok'; projects: Project[] } | { kind: 'failed' };

export type CreateResult =
  | { kind: 'created'; project: Project }
  | { kind: 'name_required' }
  | { kind: 'name_taken' }
  | { kind: 'failed' };

const FAILED = { kind: 'failed' } as const;

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'number' && typeof candidate.name === 'string';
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
    if (!response.ok || !Array.isArray(projects) || !projects.every(isProject)) return FAILED;
    return { kind: 'ok', projects: projects.map(({ id, name }) => ({ id, name })) };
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
