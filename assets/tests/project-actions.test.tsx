import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../App';
import { toast } from './support';

type Project = { id: number; name: string };

const ALPHA = { id: 1, name: 'Alpha' };
const BETA = { id: 2, name: 'Beta' };
const NAME_REQUIRED = 'Enter a project name.';
const NAME_TAKEN = 'A project with this name already exists.';
const RENAME_FAILED = 'Could not rename the project. Try again.';
const DELETE_FAILED = 'Could not delete the project. Try again.';
const GONE = 'This project no longer exists.';
const question = (name: string) => `Delete project "${name}"? This cannot be undone.`;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorBody(status: number, code: string, message = 'server text'): Response {
  return json(status, { error: { code, message } });
}

const renamed = (id: number, name: string) => json(200, { project: { id, name } });
const deleted = () => new Response(null, { status: 204 });

// What GET returns. A test changes it to model what a reload would read.
let stored: Project[];

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function stubApi(handler?: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!init?.method) return json(200, { projects: stored.map((project) => ({ ...project, issueCount: 0 })) });
    if (!handler) throw new Error(`unexpected ${init.method}`);
    return handler(String(input), init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function writes(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method !== undefined);
}

function held() {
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

async function openPage() {
  render(<App />);
  await waitFor(() => expect(screen.queryByText('Loading projects…')).toBeNull());
}

async function reload() {
  cleanup();
  await openPage();
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLInputElement;
const menuButton = (name: string) => button(`More actions for ${name}`) as unknown as HTMLButtonElement;
const newProject = () => within(screen.getByRole('main')).getByRole('button', { name: 'New project' });
const nameField = () => screen.getByLabelText('Project name') as HTMLInputElement;
const renameField = (name: string) => screen.getByLabelText(`New name for ${name}`) as HTMLInputElement;
const renameFields = () => screen.queryAllByLabelText(/^New name for /);
const status = () => within(screen.getByRole('main')).getByRole('status');
const dialog = () => screen.getByRole('dialog') as HTMLDialogElement;
const noDialog = () => expect(screen.queryByRole('dialog')).toBeNull();
// A row is checked by its link's exact text: it also has a count and a menu.
const projectList = () => screen.queryByRole('list', { name: 'Projects' });
const listed = () => (projectList() ? within(projectList()!).queryAllByRole('link').map((link) => link.textContent ?? '') : []);

// Focus then click, as a keyboard or a focusing mouse activation does.
async function activate(element: HTMLElement) {
  await act(async () => {
    element.focus();
    fireEvent.click(element);
  });
}

function type(field: HTMLInputElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

// jsdom has no implicit submission: submitting the form is what Enter does.
async function pressEnter(field: HTMLInputElement) {
  await act(async () => {
    fireEvent.submit(field.form!);
  });
}

async function pressEscape(element: HTMLElement) {
  await act(async () => {
    fireEvent.keyDown(element, { key: 'Escape' });
  });
}

// jsdom has no Escape handling for dialogs: cancel, then close unless prevented.
async function escapeDialog(): Promise<boolean> {
  const element = dialog();
  let closes = true;
  await act(async () => {
    closes = element.dispatchEvent(new Event('cancel', { cancelable: true }));
    if (closes) element.close();
  });
  return closes;
}

// Rename and Delete are in the project's "•••" menu.
async function choose(name: string, item: 'Rename' | 'Delete') {
  await activate(menuButton(name));
  await activate(screen.getByRole('menuitem', { name: item }));
}

async function openRename(name: string, value?: string) {
  await choose(name, 'Rename');
  if (value !== undefined) type(renameField(name), value);
  return renameField(name);
}

async function confirmDelete(name: string) {
  await choose(name, 'Delete');
  await activate(button('Delete'));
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

beforeEach(() => {
  stored = [BETA, ALPHA];
  vi.stubGlobal('fetch', undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AC-9 keyboard use and accessible structure', () => {
  test('gives each row a native menu button named after the project, after the bare name, with Rename and Delete in its menu', async () => {
    stubApi();
    await openPage();

    for (const name of ['Beta', 'Alpha']) {
      const control = menuButton(name);
      expect(control.tagName).toBe('BUTTON');
      expect(control.type).toBe('button');
      expect(control.getAttribute('tabindex')).toBeNull();
      expect(control.disabled).toBe(false);
      expect(control.getAttribute('aria-haspopup')).toBe('menu');
      await activate(control);
      const items = within(screen.getByRole('menu', { name: `More actions for ${name}` })).getAllByRole('menuitem');
      expect(items.map((item) => [item.tagName, item.textContent])).toEqual([['BUTTON', 'Rename'], ['BUTTON', 'Delete']]);
      for (const item of items) expect(item.getAttribute('tabindex')).toBe('-1');
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(document.activeElement).toBe(control);
    }
    expect(listed()).toEqual(['Beta', 'Alpha']);
    expect(within(projectList()!).queryAllByRole('listitem')[0].style.overflowWrap).toBe('anywhere');
    noDialog();
  });
});

describe('AC-1 rename a project', () => {
  test('opens a labelled field with the selected name, focused, with Save and Cancel', async () => {
    stubApi();
    await openPage();

    const field = await openRename('Alpha');

    expect(field.value).toBe('Alpha');
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);
    expect((button('Save') as unknown as HTMLButtonElement).type).toBe('submit');
    expect((button('Save') as unknown as HTMLButtonElement).form).toBe(field.form);
    expect(button('Cancel').type).toBe('button');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('button', { name: 'More actions for Alpha' })).toBeNull();
  });

  test.each([
    ['Enter', (field: HTMLInputElement) => pressEnter(field)],
    ['Save', () => activate(button('Save'))],
  ])('saves with %s: new name in place, message, focus on Rename, kept after a reload', async (_how, save) => {
    const fetchMock = stubApi(() => renamed(1, 'Gamma'));
    await openPage();
    const field = await openRename('Alpha', '  Gamma ');

    await save(field);

    expect(writes(fetchMock)).toHaveLength(1);
    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe('/api/projects/1');
    expect(init?.method).toBe('PATCH');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({ name: '  Gamma ' });
    expect(listed()).toEqual(['Beta', 'Gamma']);
    expect(renameFields()).toHaveLength(0);
    expect(toast().textContent).toBe('Project "Alpha" renamed to "Gamma".');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(menuButton('Gamma'));
    expect(screen.queryByLabelText('Project name')).toBeNull();

    stored = [BETA, { id: 1, name: 'Gamma' }];
    await reload();
    expect(listed()).toEqual(['Beta', 'Gamma']);
  });

  test('accepts an unchanged name and says so', async () => {
    stubApi(() => renamed(1, 'Alpha'));
    await openPage();

    await pressEnter(await openRename('Alpha'));

    expect(toast().textContent).toBe('Project "Alpha" renamed to "Alpha".');
    expect(status().textContent).toBe('');
    expect(renameFields()).toHaveLength(0);
    expect(document.activeElement).toBe(menuButton('Alpha'));
  });
});

describe('AC-2 cancel a rename', () => {
  test.each([
    ['Escape', (field: HTMLInputElement) => pressEscape(field)],
    ['Cancel', () => activate(button('Cancel'))],
  ])('%s closes the field without a request and focuses the menu button', async (_how, cancel) => {
    const fetchMock = stubApi();
    await openPage();
    const field = await openRename('Alpha', 'Gamma');

    await cancel(field);

    expect(renameFields()).toHaveLength(0);
    expect(listed()).toEqual(['Beta', 'Alpha']);
    expect(document.activeElement).toBe(menuButton('Alpha'));
    expect(writes(fetchMock)).toHaveLength(0);
    expect((await openRename('Alpha')).value).toBe('Alpha');

    await reload();
    expect(listed()).toEqual(['Beta', 'Alpha']);
  });

  test('keeps the field open for other keys', async () => {
    stubApi();
    await openPage();
    const field = await openRename('Alpha', 'Gamma');

    fireEvent.keyDown(field, { key: 'a' });

    expect(renameField('Alpha').value).toBe('Gamma');
  });
});

describe('AC-3 rename uses the name rules', () => {
  test.each([
    [' \t ', 422, 'name_required', NAME_REQUIRED],
    ['beta', 409, 'name_taken', NAME_TAKEN],
  ])('shows the rejection of %j in the row and keeps value and focus', async (value, code, error, text) => {
    const fetchMock = stubApi(() => errorBody(code, error));
    await openPage();
    await openRename('Alpha', value);

    await activate(button('Save'));

    const field = renameField('Alpha');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(text);
    expect(field.closest('li')!.contains(alert)).toBe(true);
    expect(alert.id).not.toBe('');
    expect(field.getAttribute('aria-describedby')).toBe(alert.id);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.value).toBe(value);
    expect(document.activeElement).toBe(field);
    expect(status().textContent).toBe('');
    expect(screen.queryByLabelText('Project name')).toBeNull();

    await pressEnter(field);
    expect(writes(fetchMock)).toHaveLength(2);
    expect(screen.getByRole('alert').textContent).toBe(text);

    await reload();
    expect(listed()).toEqual(['Beta', 'Alpha']);
  });

  test('drops the rejection when the rename is opened again', async () => {
    stubApi(() => errorBody(409, 'name_taken'));
    await openPage();
    await pressEnter(await openRename('Alpha', 'beta'));

    await activate(button('Cancel'));
    const field = await openRename('Alpha');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });
});

describe('AC-4 a rename frees the old name', () => {
  test('creates a project with the old name afterwards', async () => {
    stubApi((_url, init) =>
      init.method === 'PATCH' ? renamed(1, 'Gamma') : json(201, { project: { id: 3, name: 'alpha' } }),
    );
    await openPage();
    await pressEnter(await openRename('Alpha', 'Gamma'));

    await activate(newProject());
    type(nameField(), 'alpha');
    await pressEnter(nameField());

    expect(listed()).toEqual(['alpha', 'Beta', 'Gamma']);
    expect(toast().textContent).toBe('Project "alpha" created.');
    expect(status().textContent).toBe('');
  });
});

describe('AC-5 delete asks for confirmation', () => {
  test('opens a modal dialog that names the project, with Cancel focused', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const fetchMock = stubApi();
    await openPage();

    await choose('Alpha', 'Delete');

    expect(screen.getByRole('dialog', { name: question('Alpha') })).toBe(dialog());
    expect(screen.getByText(question('Alpha'))).toBeTruthy();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(showModal.mock.contexts[0]).toBe(dialog());
    expect(document.querySelectorAll('dialog')).toHaveLength(1);
    expect(dialog().contains(button('Delete'))).toBe(true);
    expect(dialog().contains(button('Cancel'))).toBe(true);
    expect(document.activeElement).toBe(button('Cancel'));
    expect(writes(fetchMock)).toHaveLength(0);
  });

  test.each([
    ['Escape', async () => void (await escapeDialog())],
    ['Cancel', () => activate(button('Cancel'))],
  ])('%s closes the dialog, deletes nothing and focuses the menu button', async (_how, cancel) => {
    const fetchMock = stubApi();
    await openPage();
    await choose('Alpha', 'Delete');

    await cancel();

    noDialog();
    expect(listed()).toEqual(['Beta', 'Alpha']);
    expect(document.activeElement).toBe(menuButton('Alpha'));
    expect(writes(fetchMock)).toHaveLength(0);
    expect(status().textContent).toBe('');

    await choose('Beta', 'Delete');
    expect(screen.getByText(question('Beta'))).toBeTruthy();

    await reload();
    expect(listed()).toEqual(['Beta', 'Alpha']);
  });
});

describe('AC-6 delete a project permanently', () => {
  test('removes the row, says so and focuses "New project"', async () => {
    const fetchMock = stubApi(() => deleted());
    await openPage();

    await confirmDelete('Alpha');

    expect(writes(fetchMock)).toHaveLength(1);
    const [url, init] = writes(fetchMock)[0];
    expect(url).toBe('/api/projects/1');
    expect(init?.method).toBe('DELETE');
    noDialog();
    expect(listed()).toEqual(['Beta']);
    expect(toast().textContent).toBe('Project "Alpha" deleted.');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(newProject());
    expect(screen.queryByLabelText('Project name')).toBeNull();

    stored = [BETA];
    await reload();
    expect(listed()).toEqual(['Beta']);
  });
});

describe('AC-7 deleting the last project', () => {
  test('shows the empty state, also after a reload', async () => {
    stored = [ALPHA];
    stubApi(() => deleted());
    await openPage();

    await confirmDelete('Alpha');

    expect(screen.getByText('No projects yet.')).toBeTruthy();
    expect(projectList()).toBeNull();

    stored = [];
    await reload();
    expect(screen.getByText('No projects yet.')).toBeTruthy();
  });
});

describe('AC-8 the project no longer exists', () => {
  test.each([
    ['saving a rename', async () => pressEnter(await openRename('Alpha', 'Gamma'))],
    ['confirming a delete', () => confirmDelete('Alpha')],
  ])('on %s closes, removes the row, says so and focuses "New project"', async (_how, act_) => {
    stubApi(() => errorBody(404, 'not_found'));
    await openPage();

    await act_();

    noDialog();
    expect(renameFields()).toHaveLength(0);
    expect(listed()).toEqual(['Beta']);
    expect(status().textContent).toBe(GONE);
    expect(document.activeElement).toBe(newProject());
    expect(screen.queryByLabelText('Project name')).toBeNull();
  });
});

describe('AC-11 names are shown as text', () => {
  const markup = '<img src=x onerror=alert(1)>';

  test('shows markup as exact text in the list, the message and the confirmation', async () => {
    stubApi(() => renamed(1, markup));
    await openPage();

    await pressEnter(await openRename('Alpha', markup));

    expect(listed()).toEqual(['Beta', markup]);
    expect(toast().textContent).toBe(`Project "Alpha" renamed to "${markup}".`);
    expect(status().textContent).toBe('');
    await choose(markup, 'Delete');
    expect(screen.getByText(question(markup))).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });
});

const failures: [string, () => Response][] = [
  ['a 503', () => errorBody(503, 'unavailable', 'SQLSTATE[08006] internals')],
  ['a network failure', () => {
    throw new TypeError('SQLSTATE network down');
  }],
  ['a body that is not JSON', () => new Response('<html>SQLSTATE</html>', { status: 500 })],
  ['another status', () => errorBody(405, 'error', 'SQLSTATE leak')],
  ['a 404 that does not say not_found', () => errorBody(404, 'error', 'SQLSTATE leak')],
  ['an unexpected success body', () => json(200, { project: 'SQLSTATE' })],
];

describe('AC-12 server or database failure', () => {
  test.each(failures)('keeps the rename open after %s', async (_what, fail) => {
    stubApi(fail);
    await openPage();
    await openRename('Alpha', 'Gamma');

    await activate(button('Save'));

    const field = renameField('Alpha');
    expect(screen.getByRole('alert').textContent).toBe(RENAME_FAILED);
    expect(field.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    expect(field.value).toBe('Gamma');
    expect(document.activeElement).toBe(field);
    expect(document.body.textContent).not.toContain('SQLSTATE');
    expect(status().textContent).toBe('');
  });

  test.each(failures)('keeps the confirmation open after %s', async (_what, fail) => {
    stubApi(fail);
    await openPage();

    await confirmDelete('Alpha');

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(DELETE_FAILED);
    expect(dialog().contains(alert)).toBe(true);
    expect(dialog().contains(document.activeElement)).toBe(true);
    expect(listed()).toEqual(['Beta', 'Alpha']);
    expect(document.body.textContent).not.toContain('SQLSTATE');
    expect(status().textContent).toBe('');
  });

  test('can confirm again after a failure, and a later confirmation starts clean', async () => {
    let fail = true;
    const fetchMock = stubApi(() => (fail ? errorBody(503, 'unavailable') : deleted()));
    await openPage();
    await confirmDelete('Alpha');
    await activate(button('Cancel'));
    expect(document.activeElement).toBe(menuButton('Alpha'));

    await choose('Alpha', 'Delete');
    expect(screen.queryByRole('alert')).toBeNull();
    fail = false;
    await activate(button('Delete'));

    noDialog();
    expect(listed()).toEqual(['Beta']);
    expect(writes(fetchMock)).toHaveLength(2);
  });
});

describe('A-8 one open action at a time', () => {
  test('opening another rename closes the first without saving', async () => {
    const fetchMock = stubApi();
    await openPage();
    await openRename('Alpha', 'Gamma');

    const field = await openRename('Beta');

    expect(renameFields()).toEqual([field]);
    expect(document.activeElement).toBe(field);
    expect(listed()).toContain('Alpha');
    expect(listed()).not.toContain('Gamma');
    expect(writes(fetchMock)).toHaveLength(0);
  });

  test('opening a delete closes the open rename without saving', async () => {
    const fetchMock = stubApi();
    await openPage();
    await openRename('Alpha', 'Gamma');

    await choose('Beta', 'Delete');

    expect(renameFields()).toHaveLength(0);
    expect(screen.getByText(question('Beta'))).toBeTruthy();
    expect(writes(fetchMock)).toHaveLength(0);
  });

  test('ignores every further activation while a rename is pending', async () => {
    const request = held();
    const fetchMock = stubApi(() => request.response);
    await openPage();
    const field = await openRename('Alpha', 'Gamma');
    await pressEnter(field);

    await pressEnter(field);
    await activate(button('Save'));
    await activate(button('Cancel'));
    await pressEscape(field);
    await choose('Beta', 'Rename');
    await choose('Beta', 'Delete');

    expect(writes(fetchMock)).toHaveLength(1);
    expect(renameFields()).toEqual([field]);
    expect(field.disabled).toBe(false);
    expect(button('Save').disabled).toBe(false);
    noDialog();

    await request.finish(renamed(1, 'Gamma'));
    expect(listed()).toEqual(['Beta', 'Gamma']);
    await choose('Beta', 'Delete');
    expect(dialog()).toBeTruthy();
  });

  test('ignores confirm, Cancel and Escape while a delete is pending', async () => {
    const request = held();
    const fetchMock = stubApi(() => request.response);
    await openPage();
    await confirmDelete('Alpha');

    await activate(button('Delete'));
    await activate(button('Cancel'));
    expect(await escapeDialog()).toBe(false);

    expect(writes(fetchMock)).toHaveLength(1);
    expect(screen.getByText(question('Alpha'))).toBeTruthy();
    expect(button('Delete').disabled).toBe(false);
    expect(button('Cancel').disabled).toBe(false);

    await request.finish(deleted());
    noDialog();
    expect(listed()).toEqual(['Beta']);
  });

  // A browser may close a modal dialog on a repeated Escape without a cancelable event.
  test('reopens a dialog the browser closed while the delete is pending', async () => {
    const request = held();
    stubApi(() => request.response);
    await openPage();
    await confirmDelete('Alpha');

    await act(async () => dialog().close());

    expect(screen.getByText(question('Alpha'))).toBeTruthy();
    expect(dialog().contains(document.activeElement)).toBe(true);

    await request.finish(errorBody(503, 'unavailable'));
    expect(screen.getByRole('alert').textContent).toBe(DELETE_FAILED);
  });
});
