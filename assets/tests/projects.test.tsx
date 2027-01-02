import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../App';
import { toast } from './support';

type Project = { id: number; name: string };

const NAME_REQUIRED = 'Enter a project name.';
const NAME_TAKEN = 'A project with this name already exists.';
const SAVE_FAILED = 'Could not save the project. Try again.';
const LOAD_FAILED = 'Could not load the projects. Reload the page to try again.';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function listBody(projects: Project[]): Response {
  return json(200, { projects: projects.map((project) => ({ ...project, issueCount: 0 })) });
}

function errorBody(status: number, code: string, message = 'server text'): Response {
  return json(status, { error: { code, message } });
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function stubApi(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function posts(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
}

function nameField(): HTMLInputElement {
  return screen.getByLabelText('Project name') as HTMLInputElement;
}

function feedback(): HTMLElement {
  return within(screen.getByRole('main')).getByRole('status');
}

// A row is checked by its link's exact text: it also has a count and a menu.
function listedNames(): string[] {
  const list = screen.queryByRole('list', { name: 'Projects' });
  return list ? within(list).queryAllByRole('link').map((link) => link.textContent ?? '') : [];
}

const newProject = () => within(screen.getByRole('main')).getByRole('button', { name: 'New project' });

async function openForm() {
  await act(async () => {
    newProject().focus();
    fireEvent.click(newProject());
  });
}

// Returns what the field holds after typing: a text input drops line breaks.
async function submit(value: string): Promise<string> {
  // A success closes the form: the next one opens it again.
  if (!screen.queryByLabelText('Project name')) await openForm();
  const field = nameField();
  fireEvent.change(field, { target: { value } });
  const typed = field.value;
  await act(async () => {
    fireEvent.submit(field.form!);
  });
  return typed;
}

// The form is a sheet that "New project" opens.
async function openPage() {
  render(<App />);
  await waitFor(() => expect(screen.queryByText('Loading projects…')).toBeNull());
  await openForm();
}

beforeEach(() => {
  vi.stubGlobal('fetch', undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AC-1 empty state', () => {
  test('shows the empty message, the form and no list items when nothing is stored', async () => {
    stubApi(() => listBody([]));

    await openPage();

    expect(screen.getByText('No projects yet.')).toBeTruthy();
    expect(nameField()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create project' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Projects' })).toBeNull();
  });

  test('shows Loading projects… and no empty state while the list is loading', async () => {
    stubApi(() => new Promise<Response>(() => {}));

    render(<App />);
    await openForm();

    expect(screen.getByText('Loading projects…')).toBeTruthy();
    expect(screen.queryByText('No projects yet.')).toBeNull();
    expect(nameField()).toBeTruthy();
  });

  test('keeps the page heading', async () => {
    stubApi(() => listBody([]));

    await openPage();

    expect(screen.getByRole('heading', { name: 'Workboard' })).toBeTruthy();
  });
});

describe('AC-2 create a project', () => {
  test('lists the new project first, confirms it, closes the form and focuses its link', async () => {
    const fetchMock = stubApi((_url, init) =>
      init?.method === 'POST'
        ? json(201, { project: { id: 2, name: 'Alpha' } })
        : listBody([{ id: 1, name: 'Zed' }]),
    );
    await openPage();

    await submit('Alpha');

    expect(listedNames()).toEqual(['Alpha', 'Zed']);
    expect(toast().textContent).toBe('Project "Alpha" created.');
    expect(feedback().textContent).toBe('');
    expect(screen.queryByLabelText('Project name')).toBeNull();
    expect(document.activeElement).toBe(within(screen.getByRole('list', { name: 'Projects' })).getByRole('link', { name: 'Alpha' }));
    expect(screen.queryByText('No projects yet.')).toBeNull();
    expect(posts(fetchMock)).toHaveLength(1);

    await openForm();
    expect(nameField().value).toBe('');
    expect(nameField().getAttribute('aria-invalid')).toBeNull();
    expect(feedback().textContent).toBe('');
  });

  test('sends the raw field value as JSON and leaves trimming to the server', async () => {
    const fetchMock = stubApi((_url, init) =>
      init?.method === 'POST' ? json(201, { project: { id: 1, name: 'Alpha' } }) : listBody([]),
    );
    await openPage();

    await submit('  Alpha  ');

    const [url, init] = posts(fetchMock)[0];
    expect(url).toBe('/api/projects');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({ name: '  Alpha  ' });
    expect(toast().textContent).toBe('Project "Alpha" created.');
    expect(feedback().textContent).toBe('');
  });

  test('shows the created name as returned by the server', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST' ? json(201, { project: { id: 1, name: 'Alpha Beta' } }) : listBody([]),
    );
    await openPage();

    await submit('  Alpha Beta ');

    expect(toast().textContent).toBe('Project "Alpha Beta" created.');
    expect(feedback().textContent).toBe('');
    expect(listedNames()).toEqual(['Alpha Beta']);
  });

  test('confirms in the toast, which a later rejection inline leaves alone', async () => {
    let next = 1;
    stubApi((_url, init) =>
      init?.method === 'POST'
        ? next === 1
          ? json(201, { project: { id: next++, name: 'Alpha' } })
          : errorBody(409, 'name_taken')
        : listBody([]),
    );
    await openPage();

    await submit('Alpha');
    expect(toast().textContent).toBe('Project "Alpha" created.');
    expect(feedback().textContent).toBe('');

    await submit('alpha');
    expect(feedback().textContent).toBe(NAME_TAKEN);
    expect(toast().textContent).toBe('Project "Alpha" created.');
  });

  test('ignores a second submit while the first create request is pending', async () => {
    let finish: (response: Response) => void = () => {};
    const fetchMock = stubApi((_url, init) =>
      init?.method === 'POST'
        ? new Promise<Response>((resolve) => {
            finish = resolve;
          })
        : listBody([]),
    );
    await openPage();

    await submit('Alpha');
    await submit('Alpha');
    expect(posts(fetchMock)).toHaveLength(1);

    await act(async () => {
      finish(json(201, { project: { id: 1, name: 'Alpha' } }));
    });
    expect(listedNames()).toEqual(['Alpha']);
  });

  test('keeps a project created before the first list response arrives, without duplicating it', async () => {
    let finishList: (response: Response) => void = () => {};
    stubApi((_url, init) =>
      init?.method === 'POST'
        ? json(201, { project: { id: 2, name: 'Beta' } })
        : new Promise<Response>((resolve) => {
            finishList = resolve;
          }),
    );
    render(<App />);
    await openForm();

    await submit('Beta');
    await act(async () => {
      finishList(listBody([{ id: 2, name: 'Beta' }, { id: 1, name: 'Alpha' }]));
    });

    expect(listedNames()).toEqual(['Beta', 'Alpha']);
  });
});

describe('AC-4 blank name is rejected', () => {
  test.each([[''], ['   '], ['\t\n']])(
    'shows the required message and keeps value and focus for %j',
    async (value) => {
      stubApi((_url, init) =>
        init?.method === 'POST' ? errorBody(422, 'name_required') : listBody([{ id: 1, name: 'Alpha' }]),
      );
      await openPage();

      const typed = await submit(value);

      expect(feedback().textContent).toBe(NAME_REQUIRED);
      expect(nameField().value).toBe(typed);
      expect(document.activeElement).toBe(nameField());
      expect(nameField().getAttribute('aria-invalid')).toBe('true');
      expect(listedNames()).toEqual(['Alpha']);
    },
  );
});

describe('AC-5 duplicate name is rejected', () => {
  test('shows the duplicate message, keeps the typed value and focus, leaves the list alone', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST' ? errorBody(409, 'name_taken') : listBody([{ id: 1, name: 'Alpha' }]),
    );
    await openPage();

    await submit('alpha');

    expect(feedback().textContent).toBe(NAME_TAKEN);
    expect(nameField().value).toBe('alpha');
    expect(document.activeElement).toBe(nameField());
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(listedNames()).toEqual(['Alpha']);
  });

  test('clears the invalid state after a later successful create', async () => {
    let first = true;
    stubApi((_url, init) => {
      if (init?.method !== 'POST') return listBody([]);
      if (first) {
        first = false;
        return errorBody(409, 'name_taken');
      }
      return json(201, { project: { id: 1, name: 'Beta' } });
    });
    await openPage();

    await submit('Alpha');
    expect(nameField().getAttribute('aria-invalid')).toBe('true');

    await submit('Beta');
    expect(screen.queryByLabelText('Project name')).toBeNull();
    expect(toast().textContent).toBe('Project "Beta" created.');
    expect(feedback().textContent).toBe('');
  });
});

describe('AC-6 reload', () => {
  test('lists the stored projects in server order on mount', async () => {
    stubApi(() =>
      listBody([
        { id: 3, name: 'Gamma' },
        { id: 2, name: 'Beta' },
        { id: 1, name: 'Alpha' },
      ]),
    );

    await openPage();

    expect(listedNames()).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(screen.queryByText('No projects yet.')).toBeNull();
    expect(screen.getByRole('list', { name: 'Projects' })).toBeTruthy();
  });
});

describe('AC-7 accessible structure', () => {
  test('labels the field, puts a native submit button in the same form and links the live region', async () => {
    stubApi(() => listBody([]));
    await openPage();

    const field = nameField();
    const button = screen.getByRole('button', { name: 'Create project' }) as HTMLButtonElement;
    const region = feedback();

    expect(field.form).not.toBeNull();
    expect(button.form).toBe(field.form);
    expect(button.type).toBe('submit');
    expect(region.getAttribute('role')).toBe('status');
    expect(region.id).not.toBe('');
    expect(field.getAttribute('aria-describedby')).toBe(region.id);
  });

  test('uses no positive tabindex', async () => {
    stubApi(() => listBody([]));
    await openPage();

    const positive = Array.from(document.querySelectorAll('[tabindex]')).filter(
      (element) => Number(element.getAttribute('tabindex')) > 0,
    );
    expect(positive).toHaveLength(0);
  });

  test('renders the live region before any feedback exists', async () => {
    stubApi(() => listBody([]));
    await openPage();

    expect(feedback().textContent).toBe('');
  });
});

describe('AC-9 names are shown as text', () => {
  const markup = '<script>alert(1)</script>';

  test('shows markup in a created name as exact text and adds no script element', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST' ? json(201, { project: { id: 1, name: markup } }) : listBody([]),
    );
    const { container } = render(<App />);
    await waitFor(() => expect(screen.queryByText('Loading projects…')).toBeNull());
    await openForm();

    await submit(markup);

    expect(listedNames()).toEqual([markup]);
    expect(toast().textContent).toBe(`Project "${markup}" created.`);
    expect(feedback().textContent).toBe('');
    expect(container.querySelector('script')).toBeNull();
  });

  test('shows markup in a listed name as exact text', async () => {
    stubApi(() => listBody([{ id: 1, name: '<img src=x onerror=alert(1)>' }]));
    const { container } = render(<App />);
    await waitFor(() => expect(screen.queryByText('Loading projects…')).toBeNull());

    expect(listedNames()).toEqual(['<img src=x onerror=alert(1)>']);
    expect(container.querySelector('img')).toBeNull();
  });

  test('lets long names wrap', async () => {
    stubApi(() => listBody([{ id: 1, name: 'x'.repeat(300) }]));
    await openPage();

    expect(within(screen.getByRole('main')).getByRole('link', { name: 'x'.repeat(300) }).closest('li')!.style.overflowWrap).toBe('anywhere');
  });
});

describe('AC-10 server or database failure', () => {
  test('shows the save message and keeps the value after a 503', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST'
        ? errorBody(503, 'unavailable', 'SQLSTATE[08006] secret internals')
        : listBody([]),
    );
    await openPage();

    await submit('Alpha');

    expect(feedback().textContent).toBe(SAVE_FAILED);
    expect(document.body.textContent).not.toContain('SQLSTATE');
    expect(nameField().value).toBe('Alpha');
    expect(document.activeElement).toBe(nameField());
  });

  test('shows the save message and keeps the value when the request itself fails', async () => {
    stubApi((_url, init) => {
      if (init?.method === 'POST') throw new TypeError('network down');
      return listBody([]);
    });
    await openPage();

    await submit('Alpha');

    expect(feedback().textContent).toBe(SAVE_FAILED);
    expect(nameField().value).toBe('Alpha');
    expect(document.activeElement).toBe(nameField());
  });

  test('shows the save message when the response body is not JSON', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST' ? new Response('<html>Oops</html>', { status: 500 }) : listBody([]),
    );
    await openPage();

    await submit('Alpha');

    expect(feedback().textContent).toBe(SAVE_FAILED);
    expect(document.body.textContent).not.toContain('Oops');
  });

  test('shows the save message for an unexpected status and never the server text', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST' ? errorBody(400, 'invalid_request', 'Leaky details') : listBody([]),
    );
    await openPage();

    await submit('Alpha');

    expect(feedback().textContent).toBe(SAVE_FAILED);
    expect(document.body.textContent).not.toContain('Leaky');
  });

  test('shows the load message, no empty state and a usable form when the list fails (503)', async () => {
    stubApi(() => errorBody(503, 'unavailable'));

    render(<App />);

    expect(await screen.findByText(LOAD_FAILED)).toBeTruthy();
    await openForm();
    expect(screen.queryByText('No projects yet.')).toBeNull();
    expect(screen.queryByText('Loading projects…')).toBeNull();
    expect(nameField()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create project' })).toBeTruthy();
  });

  test('shows the load message when the list request rejects', async () => {
    stubApi(() => {
      throw new TypeError('network down');
    });

    render(<App />);

    expect(await screen.findByText(LOAD_FAILED)).toBeTruthy();
    expect(screen.queryByText('No projects yet.')).toBeNull();
  });

  test('can still create a project after the list failed to load', async () => {
    stubApi((_url, init) =>
      init?.method === 'POST'
        ? json(201, { project: { id: 1, name: 'Alpha' } })
        : errorBody(503, 'unavailable'),
    );
    render(<App />);
    await screen.findByText(LOAD_FAILED);
    await openForm();

    await submit('Alpha');

    expect(listedNames()).toEqual(['Alpha']);
    expect(toast().textContent).toBe('Project "Alpha" created.');
    expect(feedback().textContent).toBe('');
  });
});
