// Shared helpers of the WB-4 test files: a small stand-in server for fetch,
// and the page opening and waiting every file needs. Not a test file.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { App } from '../App';

export type Issue = { id: number; title: string; identifier?: string; type?: string; description?: string | null };
export type StoredIssue = Required<Issue>;
export type Stored = { id: number; name: string };
export type Call = { method: string; url: string; body: Record<string, unknown> | null };
type Answer = Response | Promise<Response>;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export const errorBody = (status: number, code: string) => json(status, { error: { code, message: 'server text' } });

export function held() {
  let finish: (response: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  return {
    response,
    async finish(value: Response) {
      await act(async () => finish(value));
    },
  };
}

/**
 * A stand-in server with the answers of the real one. `intercept` sees each call
 * first and may answer it (return undefined to leave it to the stand-in).
 */
/** What the server answers for an issue: the fields a fixture leaves out get plain values. */
export const storedIssue = (issue: Issue): StoredIssue => ({
  identifier: `IS-${issue.id}`,
  type: 'task',
  description: null,
  ...issue,
});

// A blank description counts as none, as on the server.
const storedDescription = (value: unknown) => (String(value ?? '').trim() === '' ? null : String(value));

export function fakeServer(
  seed: { projects?: Stored[]; issues?: Record<number, Issue[]> } = {},
  intercept?: (call: Call) => Answer | undefined,
) {
  // Copies: a rename or a create in one test must not change the fixture of the next.
  const projects: Stored[] = (seed.projects ?? []).map((project) => ({ ...project }));
  const issues: Record<number, StoredIssue[]> = Object.fromEntries(
    Object.entries(seed.issues ?? {}).map(([id, list]) => [id, list.map(storedIssue)]),
  );
  const calls: Call[] = [];
  let nextProject = Math.max(0, ...projects.map((project) => project.id)) + 1;
  let nextIssue = 100;

  const listBody = () => ({
    projects: [...projects]
      .sort((a, b) => b.id - a.id)
      .map((project) => ({ ...project, issueCount: (issues[project.id] ?? []).length })),
  });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    const call = { method, url, body };
    calls.push(call);
    const answer = intercept?.(call);
    if (answer) return answer;

    if (url === '/api/projects' && method === 'GET') return json(200, listBody());
    if (url === '/api/projects' && method === 'POST') {
      const name = String(body?.name ?? '').trim();
      if (name === '') return errorBody(422, 'name_required');
      if (projects.some((project) => project.name.toLowerCase() === name.toLowerCase())) {
        return errorBody(409, 'name_taken');
      }
      const project = { id: nextProject++, name };
      projects.push(project);
      return json(201, { project });
    }
    const edit = /^\/api\/projects\/(\d+)\/issues\/(\d+)$/.exec(url);
    if (edit && method === 'PATCH') {
      const issue = (issues[Number(edit[1])] ?? []).find((candidate) => String(candidate.id) === edit[2]);
      if (!issue) return errorBody(404, 'not_found');
      if (body?.title !== undefined) {
        const title = String(body.title).trim();
        if (title === '') return errorBody(422, 'title_required');
        if (title.length > 255) return errorBody(422, 'title_too_long');
        issue.title = title;
      }
      if (body?.type !== undefined) issue.type = String(body.type);
      if (body?.description !== undefined) issue.description = storedDescription(body.description);
      return json(200, { issue: { ...issue } });
    }
    const one = /^\/api\/projects\/(\d+)$/.exec(url);
    const stored = projects.find((project) => String(project.id) === (one?.[1] ?? /^\/api\/projects\/(\d+)\/issues$/.exec(url)?.[1]));
    if (!stored) return errorBody(404, 'not_found');
    if (one && method === 'PATCH') {
      const name = String(body?.name ?? '').trim();
      if (name === '') return errorBody(422, 'name_required');
      if (projects.some((project) => project.id !== stored.id && project.name.toLowerCase() === name.toLowerCase())) {
        return errorBody(409, 'name_taken');
      }
      stored.name = name;
      return json(200, { project: { ...stored } });
    }
    if (one && method === 'DELETE') {
      if ((issues[stored.id] ?? []).length > 0) return errorBody(409, 'project_not_empty');
      projects.splice(projects.indexOf(stored), 1);
      return new Response(null, { status: 204 });
    }
    if (method === 'GET') return json(200, { project: { ...stored }, issues: issues[stored.id] ?? [] });
    if (method === 'POST') {
      const title = String(body?.title ?? '').trim();
      if (title === '') return errorBody(422, 'title_required');
      if (title.length > 255) return errorBody(422, 'title_too_long');
      const id = nextIssue++;
      const issue = storedIssue({
        id,
        title,
        type: String(body?.type ?? 'task'),
        description: storedDescription(body?.description),
      });
      issues[stored.id] = [issue, ...(issues[stored.id] ?? [])];
      return json(201, { issue });
    }
    throw new Error(`unexpected ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls, projects, issues };
}

export const writes = (calls: Call[]) => calls.filter((call) => call.method !== 'GET');
export const requests = (calls: Call[], method: string, url: string) =>
  calls.filter((call) => call.method === method && call.url === url);

export async function settled() {
  await waitFor(() => {
    expectNoText('Loading projects…');
    expectNoText('Loading issues…');
  });
}

function expectNoText(text: string) {
  if (screen.queryByText(text)) throw new Error(`still shows "${text}"`);
}

export async function openAt(path: string) {
  history.replaceState(null, '', path);
  render(<App />);
  await settled();
}

export function resetBrowser() {
  cleanup();
  history.replaceState(null, '', '/');
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

/** What a reload does: the page again, with the same browser storage and address. */
export async function reloadPage() {
  cleanup();
  render(<App />);
  await settled();
}

export async function activate(element: HTMLElement, init?: MouseEventInit) {
  await act(async () => {
    element.focus();
    fireEvent.click(element, init);
  });
  await settled();
}

export async function submitForm(field: HTMLElement) {
  await act(async () => {
    fireEvent.submit((field as HTMLInputElement).form!);
  });
}

export async function pressEscape(element: HTMLElement) {
  await act(async () => {
    fireEvent.keyDown(element, { key: 'Escape' });
  });
}

// jsdom has no dialog methods or Escape handling for dialogs.
export function polyfillDialog() {
  const prototype = HTMLDialogElement.prototype;
  prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

export async function escapeDialog(dialog: HTMLDialogElement): Promise<boolean> {
  let closes = true;
  await act(async () => {
    closes = dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    if (closes) dialog.close();
  });
  return closes;
}

// jsdom has no scrollIntoView: a spy that records the elements it was called on.
export function spyOnScrollIntoView() {
  const spy = vi.fn();
  Element.prototype.scrollIntoView = spy as unknown as Element['scrollIntoView'];
  return spy;
}

/** Queries inside the overview's list of projects, not the dock. */
export const overviewList = () => screen.getByRole('list', { name: 'Projects' });
export const dock = () => screen.getByRole('navigation', { name: 'Projects' });
export const rowLink = (name: string) => within(overviewList()).getByRole('link', { name }) as HTMLAnchorElement;
export const dockLink = (name: string) => within(dock()).getByRole('link', { name }) as HTMLAnchorElement;
export const rowNames = () => within(overviewList()).queryAllByRole('link').map((link) => link.textContent);
export const menuButton = (name: string) => screen.getByRole('button', { name: `More actions for ${name}` }) as HTMLButtonElement;
/** The page's own status region, where errors, "no longer exists" and "Saving…" stay. */
export const status = () => within(screen.getByRole('main')).getByRole('status');

/** The toast's region: the one status region outside the page's content. */
export function toast() {
  const main = screen.getByRole('main');
  const outside = screen.getAllByRole('status').filter((region) => !main.contains(region));
  if (outside.length !== 1) throw new Error(`${outside.length} status regions outside <main>`);
  return outside[0];
}

/** The success is in the toast and nowhere else: one copy in the page's text, and none in an attribute. */
export function expectSaidOnce(text: string) {
  expect(toast().textContent).toBe(text);
  expect(document.body.textContent!.split(text)).toHaveLength(2);
  const attributes = [...document.querySelectorAll('*')].flatMap((element) => [...element.attributes]);
  expect(attributes.filter((attribute) => attribute.value.includes(text))).toEqual([]);
}

export async function chooseFromMenu(name: string, item: 'Rename' | 'Delete') {
  await activate(menuButton(name));
  await activate(screen.getByRole('menuitem', { name: item }));
}

export const newProjectButton = () =>
  within(screen.getByRole('main')).getByRole('button', { name: 'New project' }) as HTMLButtonElement;
export const newIssueButton = () =>
  within(screen.getByRole('main')).getByRole('button', { name: 'New issue' }) as HTMLButtonElement;
export const dockAdd = () => within(dock()).getByRole('button', { name: 'New project' }) as HTMLButtonElement;
export const projectNameField = () => screen.getByLabelText('Project name') as HTMLInputElement;
export const issueTitleField = () => screen.getByLabelText('Issue title') as HTMLInputElement;

export async function openProjectForm() {
  await activate(newProjectButton());
  return projectNameField();
}

export async function openIssueForm() {
  await activate(newIssueButton());
  return issueTitleField();
}

export function type(field: HTMLInputElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

export async function createProjectNamed(value: string) {
  // A success closes the form: the next one opens it again.
  if (!screen.queryByLabelText('Project name')) await act(async () => void fireEvent.click(newProjectButton()));
  const field = projectNameField();
  type(field, value);
  await submitForm(field);
}

export async function createIssueTitled(value: string) {
  if (!screen.queryByLabelText('Issue title')) await act(async () => void fireEvent.click(newIssueButton()));
  const field = issueTitleField();
  type(field, value);
  await submitForm(field);
}

export function fakeMatchMedia(dark: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const state = { dark };
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query.includes('dark') ? state.dark : false;
    },
    addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
    addListener: (listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeListener: (listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
  }));
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    listeners,
    async change(next: boolean) {
      state.dark = next;
      await act(async () => {
        for (const listener of [...listeners]) listener({ matches: next });
      });
    },
  };
}

export const THEME_KEY = 'workboard.theme';
export const LAST_PROJECT_KEY = 'workboard.lastProject';
