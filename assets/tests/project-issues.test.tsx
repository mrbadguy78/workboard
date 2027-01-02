import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { App } from '../App';
import { toast } from './support';

type Project = { id: number; name: string };
type Issue = { id: number; title: string; identifier: string; type: string; description: string | null };

const ALPHA = { id: 1, name: 'Alpha' };
const BETA = { id: 2, name: 'Beta' };
const GONE = 'This project no longer exists.';
const LOADING = 'Loading issues…';
const EMPTY = 'No issues yet.';
const BLANK = 'Enter an issue title.';
const TOO_LONG = 'Use at most 255 characters for the issue title.';
const SAVE_FAILED = 'Could not save the issue. Try again.';
const LOAD_FAILED = 'Could not load the issues. Reload the page to try again.';
const NOT_EMPTY = 'Project "Alpha" has issues and cannot be deleted.';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const errorBody = (status: number, code: string) => json(status, { error: { code, message: 'server text' } });
const stored = (id: number, title: string, type = 'task', description: string | null = null): Issue => ({
  id,
  title,
  identifier: `AL-${id}`,
  type,
  description,
});
const created = (id: number, title: string) => json(201, { issue: stored(id, title) });

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/**
 * A stand-in server. `issues` is what a reload reads, newest first, by project
 * id; a POST stores there unless the test gives its own answer.
 */
function stubApi({ issues = {}, write, read }: { issues?: Record<number, Issue[]>; write?: Handler; read?: () => Response | Promise<Response> } = {}) {
  let nextId = 100;
  const projects: Project[] = [BETA, ALPHA];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const match = /^\/api\/projects\/(\d+)\/issues$/.exec(url);
    if (!init?.method) {
      if (url === '/api/projects') return json(200, { projects: projects.map((project) => ({ ...project, issueCount: 0 })) });
      if (read) return read();
      const project = projects.find((candidate) => String(candidate.id) === match?.[1]);
      return project ? json(200, { project, issues: issues[project.id] ?? [] }) : errorBody(404, 'not_found');
    }
    if (write) return write(url, init);
    if (init.method !== 'POST' || !match) throw new Error(`unexpected ${init.method} ${url}`);
    const sent = JSON.parse(String(init.body)) as { title: string; type?: string; description?: string };
    const issue = stored(nextId++, sent.title, sent.type, sent.description ?? null);
    const id = Number(match[1]);
    issues[id] = [issue, ...(issues[id] ?? [])];
    return json(201, { issue });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function settled() {
  await waitFor(() => {
    expect(screen.queryByText('Loading projects…')).toBeNull();
    expect(screen.queryByText(LOADING)).toBeNull();
  });
}

async function openAt(path: string) {
  history.replaceState(null, '', path);
  render(<App />);
  await settled();
}

async function reload() {
  cleanup();
  render(<App />);
  await settled();
}

async function activate(element: HTMLElement, init?: MouseEventInit) {
  await act(async () => {
    element.focus();
    fireEvent.click(element, init);
  });
  await settled();
}

// A row is checked by its link's exact text, in the overview's list: the dock has the same names.
const projectLink = (name: string) =>
  within(screen.getByRole('list', { name: 'Projects' })).getByRole('link', { name }) as HTMLAnchorElement;
const back = () => screen.getByRole('link', { name: 'Back to projects' });
const heading = (name: string) => screen.getByRole('heading', { level: 2, name });
const titleField = () => screen.getByLabelText('Issue title') as HTMLInputElement;
const createButton = () => screen.getByRole('button', { name: 'Create issue' }) as HTMLButtonElement;
const noForm = () => {
  expect(screen.queryByLabelText('Issue title')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Create issue' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'New issue' })).toBeNull();
};
// The form is a sheet that "New issue" opens.
const newIssue = () => screen.getByRole('button', { name: 'New issue' });
const descriptionField = () => screen.getByLabelText('Description (optional)') as HTMLTextAreaElement;
const picker = () => screen.getByRole('button', { name: 'Type' });
const chosenType = () => document.getElementById(picker().getAttribute('aria-describedby')!)!.textContent;
const rowNames = () =>
  within(screen.getByRole('list', { name: 'Issues' }))
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'));
const posted = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => init!.body);

async function describeAs(value: string) {
  fireEvent.change(descriptionField(), { target: { value } });
}

async function chooseType(name: string) {
  await activate(picker());
  await activate(screen.getByRole('menuitemradio', { name }));
}
async function openForm() {
  await activate(newIssue());
}
const status = () => within(screen.getByRole('main')).getByRole('status');
const issueTitles = () => {
  const list = screen.queryByRole('list', { name: 'Issues' });
  return list ? within(list).getAllByRole('listitem').map((item) => item.querySelector('.issue-title')!.textContent) : [];
};
const projectNames = () =>
  within(screen.getByRole('list', { name: 'Projects' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

function type(value: string) {
  fireEvent.change(titleField(), { target: { value } });
}

// jsdom has no implicit submission: submitting the form is what Enter does.
async function pressEnter() {
  await act(async () => {
    fireEvent.submit(titleField().form!);
  });
}

async function create(value: string) {
  if (!screen.queryByLabelText('Issue title')) await openForm();
  type(value);
  await pressEnter();
}

beforeAll(() => {
  const prototype = HTMLDialogElement.prototype;
  prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AC-1 open a project and return to the list', () => {
  test('opens the project at its address with focus on the heading, and Back returns focus to its name', async () => {
    stubApi();
    await openAt('/');

    await activate(projectLink('Alpha'));

    expect(location.pathname).toBe('/projects/1');
    expect(document.activeElement).toBe(heading('Alpha'));
    expect(screen.getByRole('heading', { level: 1, name: 'Workboard' })).toBeTruthy();

    await activate(back());

    expect(location.pathname).toBe('/');
    expect(projectNames()).toEqual(['Beta', 'Alpha']);
    await waitFor(() => expect(document.activeElement).toBe(projectLink('Alpha')));
  });

  test('keeps the project after a reload, shows it at its direct address and follows browser Back', async () => {
    stubApi();
    await openAt('/');
    await activate(projectLink('Alpha'));

    await reload();
    expect(heading('Alpha')).toBeTruthy();

    await act(async () => history.back());
    await waitFor(() => expect(screen.getByRole('list', { name: 'Projects' })).toBeTruthy());
    expect(location.pathname).toBe('/');
    await waitFor(() => expect(document.activeElement).toBe(projectLink('Alpha')));

    cleanup();
    await openAt('/projects/1');
    expect(heading('Alpha')).toBeTruthy();
  });

  test('leaves a modified click to the browser', async () => {
    stubApi();
    await openAt('/');
    const link = projectLink('Alpha');
    let prevented = true;
    const record = (event: Event) => {
      prevented = event.defaultPrevented;
      event.preventDefault(); // jsdom cannot navigate
    };
    window.addEventListener('click', record);

    fireEvent.click(link, { ctrlKey: true });
    window.removeEventListener('click', record);

    expect(prevented).toBe(false);
    expect(location.pathname).toBe('/');
    expect(link.getAttribute('href')).toBe('/projects/1');
  });
});

describe('AC-2 empty state', () => {
  test('shows the empty text and one "New issue" button, and after it one field and one button', async () => {
    stubApi();
    await openAt('/projects/1');

    expect(screen.getByText(EMPTY)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Issues' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'New issue' })).toHaveLength(1);
    await openForm();
    expect(screen.getAllByLabelText('Issue title')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Create issue' })).toHaveLength(1);
  });
});

describe('AC-3 create an issue', () => {
  test.each([
    ['Enter', () => pressEnter()],
    ['the button', () => activate(createButton())],
  ])('lists and announces the issue created with %s', async (_, submit) => {
    const fetchMock = stubApi({ issues: { 1: [stored(1, 'Older')] } });
    await openAt('/projects/1');
    await openForm();

    type('Fix login');
    await submit();

    expect(issueTitles()).toEqual(['Fix login', 'Older']);
    expect(toast().textContent).toBe('Issue "Fix login" created.');
    expect(status().textContent).toBe('');
    expect(screen.queryByLabelText('Issue title')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Task AL-100 Fix login' }));
    const [url, init] = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST')!;
    expect(url).toBe('/api/projects/1/issues');
    expect(init!.body).toBe(JSON.stringify({ title: 'Fix login' }));
  });

  test('ignores a second submit while a create is pending', async () => {
    let finish: (response: Response) => void = () => {};
    const fetchMock = stubApi({
      write: () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    });
    await openAt('/projects/1');

    await create('Fix login');
    await pressEnter();
    await act(async () => finish(created(1, 'Fix login')));

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    expect(issueTitles()).toEqual(['Fix login']);
  });
});

describe('AC-14 the whole row', () => {
  test('shows the type icon, the identifier and the title, and nothing else', async () => {
    stubApi({ issues: { 1: [stored(2, 'Crash', 'bug', 'Only in the sheet'), stored(1, 'Fix login')] } });
    await openAt('/projects/1');

    expect(rowNames()).toEqual(['Bug AL-2 Crash', 'Task AL-1 Fix login']);
    const items = within(screen.getByRole('list', { name: 'Issues' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['AL-2Crash', 'AL-1Fix login']);
    expect(items.map((item) => item.querySelector('svg')!.getAttribute('data-type'))).toEqual(['bug', 'task']);
  });
});

describe('AC-7 create with type and description', () => {
  test('creates a Task without a description from a title alone', async () => {
    const fetchMock = stubApi();
    await openAt('/projects/1');
    await openForm();
    expect(chosenType()).toBe('Task');
    expect(descriptionField().value).toBe('');

    await create('Fix login');

    expect(posted(fetchMock)).toEqual([JSON.stringify({ title: 'Fix login' })]);
    expect(rowNames()).toEqual(['Task AL-100 Fix login']);
    expect(screen.queryByRole('article')).toBeNull();
  });

  test('sends the type and the description, then closes the form, focuses the new row and reopens it empty', async () => {
    const fetchMock = stubApi();
    await openAt('/projects/1');
    await openForm();
    type('Crash');
    await describeAs('  steps\n');
    await chooseType('Bug');

    await activate(createButton());

    expect(posted(fetchMock)).toEqual([JSON.stringify({ title: 'Crash', type: 'bug', description: '  steps\n' })]);
    expect(rowNames()).toEqual(['Bug AL-100 Crash']);
    expect(screen.queryByRole('article')).toBeNull();
    expect(toast().textContent).toBe('Issue "Crash" created.');
    expect(status().textContent).toBe('');
    expect(screen.queryByLabelText('Issue title')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Bug AL-100 Crash' }));

    await openForm();
    expect(titleField().value).toBe('');
    expect(descriptionField().value).toBe('');
    expect(chosenType()).toBe('Task');
  });

  test.each([
    ['Ctrl+Enter', { ctrlKey: true }],
    ['Cmd+Enter', { metaKey: true }],
  ])('creates the issue with %s in the description, and plain Enter only adds a line', async (_how, modifier) => {
    const fetchMock = stubApi();
    await openAt('/projects/1');
    await openForm();
    type('Fix login');
    await describeAs('one');

    // Not prevented: the browser adds the line.
    expect(fireEvent.keyDown(descriptionField(), { key: 'Enter' })).toBe(true);
    expect(posted(fetchMock)).toEqual([]);

    await act(async () => {
      fireEvent.keyDown(descriptionField(), { key: 'Enter', ...modifier });
    });

    expect(posted(fetchMock)).toEqual([JSON.stringify({ title: 'Fix login', description: 'one' })]);
    expect(issueTitles()).toEqual(['Fix login']);
  });

  test.each([
    ['title_required', BLANK, 'title'],
    ['title_too_long', TOO_LONG, 'title'],
    ['description_too_long', 'Use at most 10,000 characters for the description.', 'description'],
    ['unavailable', SAVE_FAILED, 'title'],
  ])('keeps the title, type and description after %s', async (code, text, field) => {
    stubApi({ write: () => errorBody(code === 'unavailable' ? 503 : 422, code) });
    await openAt('/projects/1');
    await openForm();
    type('Crash');
    await describeAs('steps');
    await chooseType('Story');

    await activate(createButton());

    const marked = field === 'title' ? titleField() : descriptionField();
    expect(status().textContent).toBe(text);
    expect(document.activeElement).toBe(marked);
    expect(marked.getAttribute('aria-invalid')).toBe('true');
    expect(titleField().value).toBe('Crash');
    expect(descriptionField().value).toBe('steps');
    expect(chosenType()).toBe('Story');
    expect(issueTitles()).toEqual([]);
  });
});

describe('AC-4 title rules as the page shows them', () => {
  test('sends the raw value and shows the title the server stored', async () => {
    const fetchMock = stubApi({ write: () => created(1, 'Fix login') });
    await openAt('/projects/1');

    await create('  Fix login ');

    expect(fetchMock.mock.calls.at(-1)![1]!.body).toBe(JSON.stringify({ title: '  Fix login ' }));
    expect(issueTitles()).toEqual(['Fix login']);
    expect(toast().textContent).toBe('Issue "Fix login" created.');
    expect(status().textContent).toBe('');
  });

  test.each([
    ['   ', 'title_required', BLANK],
    ['a'.repeat(256), 'title_too_long', TOO_LONG],
    ['a'.repeat(300), 'title_too_long', TOO_LONG],
  ])('keeps a rejected title in the focused field (%#)', async (value, code, text) => {
    const fetchMock = stubApi({ write: () => errorBody(422, code) });
    await openAt('/projects/1');
    await openForm();
    expect(titleField().getAttribute('maxlength')).toBeNull();

    type(value);
    await activate(createButton());

    expect(status().textContent).toBe(text);
    expect(titleField().value).toBe(value);
    expect(titleField().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(titleField());
    expect(issueTitles()).toEqual([]);
    expect(fetchMock.mock.calls.at(-1)![1]!.body).toBe(JSON.stringify({ title: value }));
  });

  test('lists repeated titles separately', async () => {
    stubApi({ issues: { 1: [stored(1, 'Fix login')] } });
    await openAt('/projects/1');

    await create('Fix login');
    await create('fix login');

    expect(issueTitles()).toEqual(['fix login', 'Fix login', 'Fix login']);
  });
});

describe('AC-5 newest first, the same after a reload', () => {
  test('lists C, B, A before and after a reload', async () => {
    stubApi();
    await openAt('/projects/1');

    for (const title of ['A', 'B', 'C']) await create(title);
    expect(issueTitles()).toEqual(['C', 'B', 'A']);

    await reload();
    expect(issueTitles()).toEqual(['C', 'B', 'A']);
  });
});

describe('AC-6 and AC-7 each project has its own issues', () => {
  test('shows only the issues of the open project', async () => {
    stubApi({ issues: { 1: [stored(1, 'Fix login')] } });
    await openAt('/');

    await activate(projectLink('Beta'));
    expect(screen.getByText(EMPTY)).toBeTruthy();
    await create('Write docs');
    await activate(back());
    await activate(projectLink('Alpha'));

    expect(issueTitles()).toEqual(['Fix login']);
  });

  test('shows the current name of a renamed project with its issues', async () => {
    stubApi({
      read: () => json(200, { project: { id: 1, name: 'Gamma' }, issues: [stored(2, 'B'), stored(1, 'A')] }),
    });
    await openAt('/projects/1');

    expect(heading('Gamma')).toBeTruthy();
    expect(issueTitles()).toEqual(['B', 'A']);
  });
});

describe('AC-8 a project that is not stored', () => {
  test('switches to the missing state when the project was deleted elsewhere', async () => {
    stubApi({ write: () => errorBody(404, 'not_found') });
    await openAt('/projects/1');

    await create('Fix login');

    const message = screen.getByText(GONE);
    expect(document.activeElement).toBe(message);
    noForm();
    expect(back()).toBeTruthy();
  });

  test.each(['abc', '-1', '12345678901'])('shows the missing state for /projects/%s with no issue request', async (segment) => {
    const fetchMock = stubApi();
    await openAt(`/projects/${segment}`);

    expect(document.activeElement).toBe(screen.getByText(GONE));
    noForm();
    expect(back()).toBeTruthy();
    // The list for the dock is the only request.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['/api/projects']);
  });

  test.each(['7', '0', '2147483648'])('asks the server about /projects/%s and shows the missing state', async (segment) => {
    const fetchMock = stubApi();
    await openAt(`/projects/${segment}`);

    const issueRequests = fetchMock.mock.calls.filter(([url]) => String(url).includes('/issues'));
    expect(issueRequests.map(([url]) => url)).toEqual([`/api/projects/${segment}/issues`]);
    expect(document.activeElement).toBe(screen.getByText(GONE));
    noForm();
    expect(back()).toBeTruthy();
  });
});

describe('AC-9 a nonempty project cannot be deleted', () => {
  test('says why inside the open dialog, keeps focus there and keeps the list', async () => {
    stubApi({ write: () => errorBody(409, 'project_not_empty') });
    await openAt('/');

    await activate(screen.getByRole('button', { name: 'More actions for Alpha' }));
    await activate(screen.getByRole('menuitem', { name: 'Delete' }));
    await activate(screen.getByRole('button', { name: 'Delete' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert').textContent).toBe(NOT_EMPTY);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(projectNames()).toEqual(['Beta', 'Alpha']);

    await activate(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More actions for Alpha' }));
    expect(projectNames()).toEqual(['Beta', 'Alpha']);
  });
});

describe('AC-11 titles are shown as text', () => {
  test('shows markup as its characters in the list and the feedback', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    stubApi();
    await openAt('/projects/1');

    await create(markup);

    expect(issueTitles()).toEqual([markup]);
    expect(toast().textContent).toBe(`Issue "${markup}" created.`);
    expect(status().textContent).toBe('');
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('AC-12 server or network failure', () => {
  test.each<[string, () => Response | Promise<Response>]>([
    ['503', () => errorBody(503, 'unavailable')],
    ['a network failure', () => Promise.reject(new TypeError('server text'))],
    ['a body that is not JSON', () => new Response('<h1>server text</h1>', { status: 500 })],
    ['an unexpected body', () => json(201, { issue: { title: 'server text' } })],
    ['an unknown code', () => errorBody(422, 'server_text')],
  ])('keeps the title and shows the fixed text after %s', async (_, write) => {
    stubApi({ write });
    await openAt('/projects/1');

    await create('Fix login');

    expect(status().textContent).toBe(SAVE_FAILED);
    expect(titleField().value).toBe('Fix login');
    expect(titleField().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(titleField());
    expect(document.body.textContent).not.toContain('server text');
  });

  test.each<[string, () => Response | Promise<Response>]>([
    ['503', () => errorBody(503, 'unavailable')],
    ['a network failure', () => Promise.reject(new TypeError('server text'))],
    ['a body that is not JSON', () => new Response('server text', { status: 200 })],
    ['an unexpected body', () => json(200, { project: ALPHA, issues: [{ title: 'server text' }] })],
  ])('shows the load failure text after %s', async (_, read) => {
    stubApi({ read });
    await openAt('/projects/1');

    expect(document.activeElement).toBe(screen.getByText(LOAD_FAILED));
    noForm();
    expect(back()).toBeTruthy();
    expect(document.body.textContent).not.toContain('server text');
  });

  test('says that the issues are loading', async () => {
    stubApi({ read: () => new Promise<Response>(() => {}) });
    history.replaceState(null, '', '/projects/1');

    render(<App />);

    expect(screen.getByText(LOADING)).toBeTruthy();
    expect(back()).toBeTruthy();
  });
});

describe('AC-13 keyboard use and accessible structure', () => {
  test('gives each project name as a link with its address', async () => {
    stubApi();
    await openAt('/');

    for (const [name, href] of [['Beta', '/projects/2'], ['Alpha', '/projects/1']]) {
      expect(projectLink(name).getAttribute('href')).toBe(href);
      expect(projectLink(name).getAttribute('tabindex')).toBeNull();
    }
    expect(projectNames()).toEqual(['Beta', 'Alpha']);
  });

  test('labels the field, links the feedback and keeps the controls in order', async () => {
    stubApi();
    await openAt('/projects/1');
    await openForm();

    expect(titleField().getAttribute('aria-describedby')).toBe(status().id);
    expect(createButton().type).toBe('submit');
    const controls = [...document.querySelectorAll('a[href], input, textarea, button')];
    const dockNav = screen.getByRole('navigation', { name: 'Projects' });
    expect(controls).toEqual([
      screen.getByRole('link', { name: 'Workboard' }),
      screen.getByRole('button', { name: 'Theme' }),
      back(),
      screen.getByRole('button', { name: 'Close' }),
      titleField(),
      descriptionField(),
      picker(),
      screen.getByRole('button', { name: 'Cancel' }),
      createButton(),
      ...within(dockNav).getAllByRole('link'),
      within(dockNav).getByRole('button', { name: 'New project' }),
    ]);
    for (const control of controls) expect(control.getAttribute('tabindex')).toBeNull();
  });
});
