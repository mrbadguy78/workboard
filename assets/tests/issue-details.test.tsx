import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  activate,
  errorBody,
  fakeServer,
  json,
  newIssueButton,
  openAt,
  openIssueForm,
  polyfillDialog,
  pressEscape,
  reloadPage,
  requests,
  resetBrowser,
  status,
  submitForm,
  toast,
  type,
  writes,
  type Call,
  type Issue,
} from './support';

const FEED = { id: 1, name: 'Feed reader' };
const LOGIN = { id: 2, identifier: 'FR-2', type: 'task', title: 'Fix login', description: null };
const DOCS = { id: 1, identifier: 'FR-1', type: 'task', title: 'Write docs', description: 'Start with the README.' };
const EDIT_URL = '/api/projects/1/issues/2';
const SAVED = 'Issue FR-2 saved.';
const SAVE_FAILED = 'Could not save the issue. Try again.';

beforeAll(polyfillDialog);
afterEach(resetBrowser);

async function open(issues: Issue[] = [LOGIN, DOCS], intercept?: (call: Call) => Response | Promise<Response> | undefined) {
  const server = fakeServer({ projects: [FEED], issues: { 1: issues } }, intercept);
  await openAt('/projects/1');
  return server;
}

const list = () => screen.getByRole('list', { name: 'Issues' });
const row = (name: string) => within(list()).getByRole('button', { name }) as HTMLButtonElement;
const loginRow = () => row('Task FR-2 Fix login');
const docsRow = () => row('Task FR-1 Write docs');
const collapse = (identifier = 'FR-2') => screen.getByRole('button', { name: `Collapse ${identifier}` }) as HTMLButtonElement;
const editButton = () => screen.getByRole('button', { name: 'Edit' }) as HTMLButtonElement;
const sheets = () => screen.queryAllByRole('article');
const sheet = () => screen.getByRole('article');
const heading = () => within(sheet()).getByRole('heading', { level: 3 });
const description = () => sheet().querySelector<HTMLElement>('.description');
const editForm = () => screen.getByRole('form', { name: 'Edit FR-2' });
const titleField = () => screen.getByLabelText('Issue title') as HTMLInputElement;
const descriptionField = () => screen.getByLabelText('Description (optional)') as HTMLTextAreaElement;
const picker = () => screen.getByRole('button', { name: 'Type' });
const chosenType = () => document.getElementById(picker().getAttribute('aria-describedby')!)!.textContent;
const shape = (element: Element) => element.querySelector('svg[data-type]')!.innerHTML;
const buttonNames = (element: HTMLElement) =>
  within(element)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);

async function chooseType(name: string) {
  await activate(picker());
  await activate(screen.getByRole('menuitemradio', { name }));
}

async function edit() {
  await activate(loginRow());
  await activate(editButton());
}

async function save() {
  await submitForm(titleField());
}

const saved = () =>
  waitFor(() => {
    expect(toast().textContent).toBe(SAVED);
    expect(status().textContent).toBe('');
  });

describe('AC-4 types and icons', () => {
  const ONE_OF_EACH = [
    { id: 4, identifier: 'FR-4', type: 'epic', title: 'Offline' },
    { id: 3, identifier: 'FR-3', type: 'story', title: 'Read later' },
    { id: 2, identifier: 'FR-2', type: 'task', title: 'Fix login' },
    { id: 1, identifier: 'FR-1', type: 'bug', title: 'Crash' },
  ];
  const NAMES = ['Epic FR-4 Offline', 'Story FR-3 Read later', 'Task FR-2 Fix login', 'Bug FR-1 Crash'];

  test('announces each row with its type, identifier and title, and gives each type its own icon', async () => {
    await open(ONE_OF_EACH);

    for (const name of NAMES) {
      expect(row(name).type).toBe('button');
      expect(row(name).getAttribute('aria-expanded')).toBe('false');
      expect(row(name).querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    }
    expect(NAMES.map((name) => row(name).querySelector('svg')!.getAttribute('data-type'))).toEqual(['epic', 'story', 'task', 'bug']);
    expect(new Set(NAMES.map((name) => shape(row(name)))).size).toBe(4);
    expect(row(NAMES[0]).querySelector('.key')!.textContent).toBe('FR-4');
    expect(row(NAMES[0]).querySelector('.issue-title')!.textContent).toBe('Offline');
  });

  test.each([
    ['Epic', 'FR-4', 'Epic FR-4 Offline'],
    ['Story', 'FR-3', 'Story FR-3 Read later'],
    ['Task', 'FR-2', 'Task FR-2 Fix login'],
    ['Bug', 'FR-1', 'Bug FR-1 Crash'],
  ])('shows the name %s and the icon of the row in the expanded issue and in the picker', async (name, identifier, rowName) => {
    await open(ONE_OF_EACH);
    const drawn = shape(row(rowName));

    await activate(row(rowName));

    const kind = sheet().querySelector('.issue-type')!;
    expect(kind.textContent).toBe(name);
    expect(shape(kind)).toBe(drawn);
    expect(sheet().querySelector('.key')!.textContent).toBe(identifier);

    await activate(editButton());

    expect(chosenType()).toBe(name);
    expect(shape(picker())).toBe(drawn);
    await activate(picker());
    const choices = within(screen.getByRole('menu', { name: 'Type' })).getAllByRole('menuitemradio');
    expect(choices.map((choice) => choice.textContent)).toEqual(['Epic', 'Story', 'Task', 'Bug']);
    const chosen = choices.filter((choice) => choice.getAttribute('aria-checked') === 'true');
    expect(chosen.map((choice) => choice.textContent)).toEqual([name]);
    expect(shape(chosen[0])).toBe(drawn);
  });
});

describe('AC-5 expand and collapse', () => {
  test('opens with flat rows only', async () => {
    await open();

    expect(sheets()).toHaveLength(0);
    expect(loginRow().getAttribute('aria-expanded')).toBe('false');
    expect(docsRow().getAttribute('aria-expanded')).toBe('false');
  });

  test('turns the row into the sheet in its place, with focus on the collapse button', async () => {
    await open([LOGIN, DOCS]);

    await activate(docsRow());

    const items = within(list()).getAllByRole('listitem');
    expect(items.map((item) => item.contains(sheet()))).toEqual([false, true]);
    expect(items[1].classList.contains('open')).toBe(true);
    expect(sheet().classList.contains('sheet')).toBe(true);
    expect(sheet().querySelector('.key')!.textContent).toBe('FR-1');
    expect(sheet().querySelector('.issue-type')!.textContent).toBe('Task');
    expect(heading().textContent).toBe('Write docs');
    expect(sheet().getAttribute('aria-labelledby')).toBe(heading().id);
    expect(description()!.textContent).toBe('Start with the README.');
    expect(document.activeElement).toBe(collapse('FR-1'));
    expect(collapse('FR-1').getAttribute('aria-expanded')).toBe('true');
    expect(buttonNames(sheet())).toEqual(['Edit', 'Collapse FR-1']);
  });

  test('shows nothing in place of a missing description', async () => {
    await open();

    await activate(loginRow());

    expect(description()).toBeNull();
    expect(sheet().textContent).toBe('FR-2TaskEditFix login');
  });

  test('keeps one issue expanded', async () => {
    await open();
    await activate(loginRow());

    await activate(docsRow());

    expect(sheets()).toHaveLength(1);
    expect(heading().textContent).toBe('Write docs');
    expect(loginRow().getAttribute('aria-expanded')).toBe('false');
  });

  test.each([
    ['the collapse button', () => activate(collapse())],
    ['Escape', () => pressEscape(collapse())],
    ['Escape with focus nowhere', () => pressEscape(document.body)],
  ])('%s makes it a flat row with the focus on it', async (_how, close) => {
    await open();
    await activate(loginRow());

    await close();

    expect(sheets()).toHaveLength(0);
    expect(document.activeElement).toBe(loginRow());
  });

  test('leaves the issue expanded when Escape closes a menu, or was handled already', async () => {
    await open();
    await activate(loginRow());
    await activate(screen.getByRole('button', { name: 'Theme' }));

    await pressEscape(document.activeElement as HTMLElement);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(sheets()).toHaveLength(1);

    const handled = (event: Event) => event.preventDefault();
    document.body.addEventListener('keydown', handled);
    await pressEscape(collapse());
    document.body.removeEventListener('keydown', handled);

    expect(sheets()).toHaveLength(1);
  });

  test('reaches rows and controls with Tab in the order shown', async () => {
    await open([{ ...LOGIN, id: 3, identifier: 'FR-3', title: 'Newest' }, LOGIN, DOCS]);
    await activate(loginRow());

    const controls = [...screen.getByRole('main').querySelectorAll('a[href], button, input, textarea')];

    expect(controls).toEqual([
      screen.getByRole('link', { name: 'Back to projects' }),
      newIssueButton(),
      row('Task FR-3 Newest'),
      editButton(),
      collapse(),
      docsRow(),
    ]);
    for (const control of controls) expect(control.getAttribute('tabindex')).toBeNull();
  });
});

describe('AC-6 one active sheet', () => {
  test('"New issue" collapses the issue, and closing the form leaves none expanded', async () => {
    const server = await open();
    await activate(loginRow());

    await openIssueForm();

    expect(sheets()).toHaveLength(0);
    expect(screen.getByRole('form', { name: 'New issue' })).toBeTruthy();
    expect(loginRow()).toBeTruthy();

    await activate(screen.getByRole('button', { name: 'Close' }));

    expect(sheets()).toHaveLength(0);
    expect(screen.queryByRole('form')).toBeNull();
    expect(document.activeElement).toBe(newIssueButton());
    expect(writes(server.calls)).toHaveLength(0);
  });

  test('expanding an issue closes a create form without unsaved text and creates nothing', async () => {
    const server = await open();
    type(await openIssueForm(), 'Half typed');

    await activate(loginRow());

    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(heading().textContent).toBe('Fix login');
    expect(document.activeElement).toBe(collapse());
    expect(writes(server.calls)).toHaveLength(0);
    expect((await openIssueForm()).value).toBe('');
  });
});

describe('AC-8 description text', () => {
  test('shows markup in a title and a description as its characters, everywhere', async () => {
    const title = '<img src=x onerror=alert(1)>';
    const body = '<script>alert(2)</script>';
    await open([{ ...LOGIN, title, description: body }]);

    await activate(row(`Task FR-2 ${title}`));

    expect(heading().textContent).toBe(title);
    expect(description()!.textContent).toBe(body);

    await activate(editButton());

    expect(titleField().value).toBe(title);
    expect(descriptionField().value).toBe(body);
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
  });

  test('keeps line breaks and indentation, and wraps long lines', async () => {
    const body = '  - a\n\n\tb  \n';
    await open([{ ...LOGIN, description: body }]);

    await activate(loginRow());

    expect(description()!.textContent).toBe(body);
    expect(description()!.style.whiteSpace).toBe('pre-wrap');
    expect(description()!.style.overflowWrap).toBe('anywhere');
    expect(heading().style.overflowWrap).toBe('anywhere');
  });

  test('never shortens what is typed', async () => {
    await open();
    await edit();

    expect(descriptionField().getAttribute('maxlength')).toBeNull();
    type(descriptionField() as unknown as HTMLInputElement, 'a'.repeat(10001));

    expect(descriptionField().value).toHaveLength(10001);
  });
});

describe('AC-9 edit an issue', () => {
  test('opens the form with the saved values and the focus in the title', async () => {
    await open([{ ...LOGIN, type: 'bug', description: 'Steps\nto reproduce' }]);
    await activate(row('Bug FR-2 Fix login'));

    await activate(editButton());

    expect(sheets()).toHaveLength(0);
    expect(within(editForm()).getByRole('heading', { name: 'Edit FR-2' })).toBeTruthy();
    expect(titleField().value).toBe('Fix login');
    expect(descriptionField().value).toBe('Steps\nto reproduce');
    expect(chosenType()).toBe('Bug');
    expect(document.activeElement).toBe(titleField());
    expect(status().textContent).toBe('');
    expect(editForm().contains(status())).toBe(true);
    expect(buttonNames(editForm())).toEqual(['Close', 'Type', 'Cancel', 'Save']);
    expect(newIssueButton()).toBeTruthy();
  });

  test('saves the changed values, announces it and keeps them after a reload', async () => {
    const server = await open();
    await edit();
    type(titleField(), 'Fix sign-in');
    type(descriptionField() as unknown as HTMLInputElement, 'Users cannot sign in.');
    await chooseType('Bug');

    await activate(screen.getByRole('button', { name: 'Save' }));

    await saved();
    expect(requests(server.calls, 'PATCH', EDIT_URL).map((call) => call.body)).toEqual([
      { title: 'Fix sign-in', type: 'bug', description: 'Users cannot sign in.' },
    ]);
    expect(screen.queryByRole('form')).toBeNull();
    expect(heading().textContent).toBe('Fix sign-in');
    expect(description()!.textContent).toBe('Users cannot sign in.');
    expect(sheet().querySelector('.issue-type')!.textContent).toBe('Bug');
    expect(sheet().querySelector('.key')!.textContent).toBe('FR-2');
    expect(document.activeElement).toBe(editButton());
    expect(within(screen.getByRole('main')).getAllByRole('status')).toHaveLength(1);
    expect(screen.getAllByRole('status')).toHaveLength(2);

    await reloadPage();
    await activate(row('Bug FR-2 Fix sign-in'));
    expect(description()!.textContent).toBe('Users cannot sign in.');
  });

  test('puts the message into a status region that is already on the page, so that it is announced', async () => {
    await open();
    await edit();
    type(titleField(), 'Fix sign-in');
    const inserted: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof Element) inserted.push(node.textContent ?? '');
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    await save();
    await saved();
    observer.disconnect();

    expect(inserted.filter((text) => text.includes(SAVED))).toEqual([]);
    expect(toast().textContent).toBe(SAVED);
    expect(status().textContent).toBe('');
  });

  test.each<[string, () => Promise<unknown> | void, Record<string, string>]>([
    ['title', () => type(titleField(), 'New title'), { title: 'New title' }],
    ['type', () => chooseType('Story'), { type: 'story' }],
    ['description', () => type(descriptionField() as unknown as HTMLInputElement, ''), { description: '' }],
  ])('sends only a changed %s', async (_field, change, body) => {
    const server = await open([{ ...LOGIN, description: 'Old' }]);
    await edit();

    await change();
    await save();

    await saved();
    expect(requests(server.calls, 'PATCH', EDIT_URL).map((call) => call.body)).toEqual([body]);
  });

  test.each([
    ['no description', null],
    ['a description with its whitespace', '  - a\n\n\tb  \n'],
  ])('saves an unchanged issue with %s without a request, as after a save', async (_what, body) => {
    const server = await open([{ ...LOGIN, description: body }]);
    await edit();

    await save();

    await saved();
    expect(writes(server.calls)).toHaveLength(0);
    expect(screen.queryByRole('form')).toBeNull();
    expect(document.activeElement).toBe(editButton());
    expect(description()?.textContent ?? null).toBe(body);
  });

  test.each([
    ['title_required', 'Enter an issue title.', 'title'],
    ['title_too_long', 'Use at most 255 characters for the issue title.', 'title'],
    ['description_too_long', 'Use at most 10,000 characters for the description.', 'description'],
  ])('shows the %s message at its field and keeps the values', async (code, text, field) => {
    await open([LOGIN], (call) => (call.method === 'PATCH' ? errorBody(422, code) : undefined));
    await edit();
    type(titleField(), 'Typed title');
    type(descriptionField() as unknown as HTMLInputElement, 'Typed text');

    await activate(screen.getByRole('button', { name: 'Save' }));

    const marked = field === 'title' ? titleField() : descriptionField();
    const other = field === 'title' ? descriptionField() : titleField();
    expect(status().textContent).toBe(text);
    expect(document.activeElement).toBe(marked);
    expect(marked.getAttribute('aria-invalid')).toBe('true');
    expect(marked.getAttribute('aria-describedby')).toBe(status().id);
    expect(other.getAttribute('aria-invalid')).toBeNull();
    expect(titleField().value).toBe('Typed title');
    expect(descriptionField().value).toBe('Typed text');

    await activate(screen.getByRole('button', { name: 'Cancel' }));
    expect(heading().textContent).toBe('Fix login');
    expect(status().textContent).toBe('');
  });

  test.each<[string, () => Response | Promise<Response>]>([
    ['503', () => errorBody(503, 'unavailable')],
    ['a network failure', () => Promise.reject(new TypeError('server text'))],
    ['a body that is not JSON', () => new Response('<h1>server text</h1>', { status: 500 })],
    ['an answer without the new fields', () => json(200, { issue: { id: 2, title: 'server text' } })],
    ['a type the page does not know', () => json(200, { issue: { ...LOGIN, type: 'server text' } })],
    ['a description that is not text', () => json(200, { issue: { ...LOGIN, description: 5 } })],
    ['an unknown code', () => errorBody(422, 'server_text')],
  ])('keeps every value and shows the fixed text after %s', async (_what, answer) => {
    await open([LOGIN], (call) => (call.method === 'PATCH' ? answer() : undefined));
    await edit();
    type(titleField(), 'Typed title');
    type(descriptionField() as unknown as HTMLInputElement, 'Typed text');
    await chooseType('Epic');

    await save();

    expect(status().textContent).toBe(SAVE_FAILED);
    expect(document.activeElement).toBe(titleField());
    expect(titleField().value).toBe('Typed title');
    expect(descriptionField().value).toBe('Typed text');
    expect(chosenType()).toBe('Epic');
    expect(document.body.textContent).not.toContain('server text');
  });

  test.each([
    ['Cancel', () => activate(screen.getByRole('button', { name: 'Cancel' }))],
    ['the close button', () => activate(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => pressEscape(titleField())],
  ])('%s returns to the unchanged details, with the focus on "Edit"', async (_how, close) => {
    const server = await open();
    await edit();

    await close();

    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(heading().textContent).toBe('Fix login');
    expect(document.activeElement).toBe(editButton());
    expect(writes(server.calls)).toHaveLength(0);
  });

  test('clears the saved message when a form opens again', async () => {
    await open();
    await edit();
    await save();
    await saved();

    await openIssueForm();

    expect(status().textContent).toBe('');
  });

  test('says nothing about a save in a form that opens before it was announced', async () => {
    await open();
    await edit();
    await save();

    await activate(editButton());
    // Longer than the wait before the announcement.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 200)));

    expect(editForm().contains(status())).toBe(true);
    expect(status().textContent).toBe('');
  });
});

describe('AC-11 two tabs, and things that are gone', () => {
  test('sends only the type, and shows the title that another tab saved', async () => {
    const server = await open();
    await edit();
    server.issues[1][0].title = 'Fix sign-in';

    await chooseType('Bug');
    await save();

    await saved();
    expect(requests(server.calls, 'PATCH', EDIT_URL).map((call) => call.body)).toEqual([{ type: 'bug' }]);
    expect(heading().textContent).toBe('Fix sign-in');
    await activate(collapse());
    expect(row('Bug FR-2 Fix sign-in')).toBeTruthy();
  });

  test('says in the form that the issue no longer exists, and keeps the text', async () => {
    const server = await open();
    await edit();
    server.issues[1] = [];
    type(titleField(), 'Typed title');

    await act(async () => {
      fireEvent.submit(titleField().form!);
    });

    expect(status().textContent).toBe('This issue no longer exists.');
    expect(editForm().contains(status())).toBe(true);
    expect(titleField().value).toBe('Typed title');
    expect(document.activeElement).toBe(titleField());
  });
});
