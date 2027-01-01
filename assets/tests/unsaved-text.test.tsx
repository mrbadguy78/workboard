import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  activate,
  dock,
  dockAdd,
  dockLink,
  errorBody,
  escapeDialog,
  fakeServer,
  held,
  json,
  newIssueButton,
  openAt,
  openIssueForm,
  polyfillDialog,
  pressEscape,
  resetBrowser,
  status,
  submitForm,
  type,
  writes,
  type Call,
} from './support';

const FEED = { id: 1, name: 'Feed reader' };
const RAIL = { id: 2, name: 'Fast rail' };
const LOGIN = { id: 2, identifier: 'FR-2', type: 'task', title: 'Fix login', description: null };
const DOCS = { id: 1, identifier: 'FR-1', type: 'task', title: 'Write docs', description: null };
const QUESTION = 'Discard your unsaved text?';
const SAVING = 'Saving…';

beforeAll(polyfillDialog);
afterEach(resetBrowser);

async function open(intercept?: (call: Call) => Response | Promise<Response> | undefined) {
  const server = fakeServer({ projects: [FEED, RAIL], issues: { 1: [LOGIN, DOCS] } }, intercept);
  await openAt('/projects/1');
  return server;
}

const row = (name: string) => within(screen.getByRole('list', { name: 'Issues' })).getByRole('button', { name }) as HTMLButtonElement;
const docsRow = () => row('Task FR-1 Write docs');
const titleField = () => screen.getByLabelText('Issue title') as HTMLInputElement;
const descriptionField = () => screen.getByLabelText('Description (optional)') as unknown as HTMLInputElement;
const picker = () => screen.getByRole('button', { name: 'Type' }) as HTMLButtonElement;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const brand = () => screen.getByRole('link', { name: 'Workboard' }) as HTMLAnchorElement;
const back = () => screen.getByRole('link', { name: 'Back to projects' }) as HTMLAnchorElement;
const dialog = () => screen.queryByRole('dialog') as HTMLDialogElement | null;
const heading = () => screen.getByRole('heading', { level: 2 }).textContent;

async function chooseType(name: string) {
  await activate(picker());
  await activate(screen.getByRole('menuitemradio', { name }));
}

/** An edit of FR-2 with a changed title, or a create form with a description. */
const FORMS = {
  edit: {
    name: 'Edit FR-2',
    submit: 'Save',
    async open() {
      await activate(row('Task FR-2 Fix login'));
      await activate(button('Edit'));
    },
    async write() {
      await this.open();
      type(titleField(), 'Typed title');
      titleField().focus();
    },
    text: () => titleField().value,
    typed: 'Typed title',
  },
  create: {
    name: 'New issue',
    submit: 'Create issue',
    async open() {
      await openIssueForm();
    },
    async write() {
      await this.open();
      type(descriptionField(), 'Typed text');
      descriptionField().focus();
    },
    text: () => descriptionField().value,
    typed: 'Typed text',
  },
};
type Kind = keyof typeof FORMS;
const KINDS: Kind[] = ['edit', 'create'];

const gone = () => expect(screen.queryByRole('form')).toBeNull();
const onProject = (name: string) => () => {
  gone();
  expect(heading()).toBe(name);
};
const onOverview = () => {
  gone();
  expect(location.pathname).toBe('/');
  expect(screen.getByRole('heading', { level: 2, name: 'Projects' })).toBeTruthy();
};

/** Every way out of a form that asks first, with what must happen after "Discard". */
const WAYS: { way: string; kinds: Kind[]; leave: () => Promise<unknown>; done: Record<Kind, () => void> }[] = [
  {
    way: 'the close button',
    kinds: KINDS,
    leave: () => activate(button('Close')),
    done: {
      edit: () => {
        gone();
        expect(document.activeElement).toBe(button('Edit'));
        expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Fix login');
      },
      create: () => {
        gone();
        expect(screen.queryByRole('article')).toBeNull();
        expect(document.activeElement).toBe(newIssueButton());
      },
    },
  },
  {
    way: 'Escape',
    kinds: KINDS,
    leave: () => pressEscape(document.activeElement as HTMLElement),
    done: {
      edit: () => {
        gone();
        expect(document.activeElement).toBe(button('Edit'));
      },
      create: () => {
        gone();
        expect(document.activeElement).toBe(newIssueButton());
      },
    },
  },
  {
    way: 'another issue',
    kinds: KINDS,
    leave: () => activate(docsRow()),
    done: {
      edit: () => {
        gone();
        expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Write docs');
        expect(document.activeElement).toBe(button('Collapse FR-1'));
      },
      create: () => {
        gone();
        expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Write docs');
      },
    },
  },
  {
    way: '"New issue"',
    kinds: ['edit'],
    leave: () => activate(newIssueButton()),
    done: {
      edit: () => {
        expect(screen.getByRole('form', { name: 'New issue' })).toBeTruthy();
        expect(titleField().value).toBe('');
        expect(document.activeElement).toBe(titleField());
      },
      create: () => {},
    },
  },
  { way: '"Back to projects"', kinds: KINDS, leave: () => activate(back()), done: { edit: onOverview, create: onOverview } },
  { way: 'the Workboard link', kinds: KINDS, leave: () => activate(brand()), done: { edit: onOverview, create: onOverview } },
  {
    way: "another project's dock link",
    kinds: KINDS,
    leave: () => activate(dockLink('Fast rail')),
    done: { edit: onProject('Fast rail'), create: onProject('Fast rail') },
  },
  {
    way: 'the dock\'s "+"',
    kinds: KINDS,
    leave: () => activate(dockAdd()),
    done: {
      edit: () => expect(screen.getByRole('form', { name: 'New project' })).toBeTruthy(),
      create: () => expect(screen.getByRole('form', { name: 'New project' })).toBeTruthy(),
    },
  },
];
const CASES = WAYS.flatMap(({ way, kinds, leave, done }) => kinds.map((kind) => ({ way, kind, leave, done: done[kind] })));

describe('AC-10 unsaved text is not lost by accident', () => {
  test.each(CASES)('$kind form, $way: asks, keeps the text and the focus, and on "Discard" goes on', async ({ kind, leave, done }) => {
    const server = await open();
    const form = FORMS[kind];
    await form.write();
    const field = document.activeElement;

    for (const keep of [
      () => activate(within(dialog()!).getByRole('button', { name: 'Keep editing' })),
      () => escapeDialog(dialog()!),
    ]) {
      await leave();

      expect(dialog()!.textContent).toContain(QUESTION);
      expect(dialog()!.closest('form')).toBeNull();
      expect(within(dialog()!).getAllByRole('button').map((item) => item.textContent)).toEqual(['Keep editing', 'Discard']);
      expect(document.activeElement).toBe(within(dialog()!).getByRole('button', { name: 'Keep editing' }));

      await keep();

      expect(dialog()).toBeNull();
      expect(screen.getByRole('form', { name: form.name })).toBeTruthy();
      expect(form.text()).toBe(form.typed);
      expect(document.activeElement).toBe(field);
      expect(location.pathname).toBe('/projects/1');
    }

    await leave();
    await activate(within(dialog()!).getByRole('button', { name: 'Discard' }));

    expect(dialog()).toBeNull();
    done();
    expect(writes(server.calls)).toHaveLength(0);
  });

  test.each(CASES)('$kind form without unsaved text, $way: goes on without a question', async ({ kind, leave, done }) => {
    await open();
    await FORMS[kind].open();
    if (kind === 'create') {
      // A title alone, and a blank description, are not kept.
      type(titleField(), 'Half typed');
      type(descriptionField(), ' \n\t ');
    }

    await leave();

    expect(dialog()).toBeNull();
    done();
  });

  test.each(KINDS)('%s form: "Cancel" discards at once', async (kind) => {
    await open();
    await FORMS[kind].write();

    await activate(button('Cancel'));

    expect(dialog()).toBeNull();
    gone();
    expect(document.activeElement).toBe(kind === 'edit' ? button('Edit') : newIssueButton());
    await FORMS.create.open();
    expect(descriptionField().value).toBe('');
  });

  test('asks about a changed type alone in the edit form, and returns the focus to the picker', async () => {
    await open();
    await FORMS.edit.open();
    await chooseType('Bug');
    expect(document.activeElement).toBe(picker());

    await activate(docsRow());
    await activate(within(dialog()!).getByRole('button', { name: 'Keep editing' }));

    expect(document.activeElement).toBe(picker());
  });

  test('returns the focus to the description that had it last', async () => {
    await open();
    await FORMS.edit.write();
    descriptionField().focus();

    await activate(button('Close'));
    await activate(within(dialog()!).getByRole('button', { name: 'Keep editing' }));

    expect(document.activeElement).toBe(descriptionField());
  });

  test.each(KINDS)('%s form: stops the Escape it handles', async (kind) => {
    await open();
    await FORMS[kind].write();
    let reached = false;
    const record = () => {
      reached = true;
    };
    document.addEventListener('keydown', record);
    let unprevented = true;
    await act(async () => {
      unprevented = fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    });
    document.removeEventListener('keydown', record);

    // Prevented, so that the browser does not close the dialog the key just opened.
    expect(unprevented).toBe(false);
    expect(reached).toBe(false);
    expect(dialog()).not.toBeNull();
  });

  test('does not ask for the link of the page that is open, a click with a modifier key, or the Back button', async () => {
    await open();
    await activate(brand());
    await activate(dockLink('Feed reader'));
    await FORMS.create.write();

    await activate(dockLink('Feed reader'));
    const leaveToBrowser = (event: Event) => event.preventDefault(); // jsdom cannot navigate
    window.addEventListener('click', leaveToBrowser);
    fireEvent.click(brand(), { ctrlKey: true });
    window.removeEventListener('click', leaveToBrowser);

    expect(dialog()).toBeNull();
    expect(descriptionField().value).toBe('Typed text');

    await act(async () => history.back());
    await waitFor(() => expect(location.pathname).toBe('/'));

    expect(dialog()).toBeNull();
    gone();
  });

  test.each(KINDS)('%s form: warns on reload and closing only while there is unsaved text', async (kind) => {
    await open();
    const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(warns()).toBe(false);

    await FORMS[kind].open();
    expect(warns()).toBe(false);
    type(descriptionField(), 'Typed text');
    expect(warns()).toBe(true);

    await activate(button('Cancel'));
    expect(warns()).toBe(false);
  });
});

/** What AC-9 lists, besides Escape: none of them has an effect while a save is pending. */
const actions = (kind: Kind) => [
  button(FORMS[kind].submit),
  button('Cancel'),
  button('Close'),
  picker(),
  docsRow(),
  ...(kind === 'edit' ? [newIssueButton()] : []),
  brand(),
  back(),
  dockLink('Fast rail'),
  dockAdd(),
];

describe('AC-7 and AC-9 while a save with unsaved text is pending', () => {
  const ANSWERS = {
    edit: { method: 'PATCH', success: () => json(200, { issue: { ...LOGIN, title: 'Typed title' } }) },
    create: { method: 'POST', success: () => json(201, { issue: { ...LOGIN, id: 9, identifier: 'FR-3', title: 'New' } }) },
  };

  test.each(
    KINDS.flatMap((kind) => [
      { kind, result: 'success' },
      { kind, result: 'failure' },
    ]),
  )('$kind form: says "Saving…", ignores every listed action and restores them after $result', async ({ kind, result }) => {
    const request = held();
    const server = await open((call) => (call.method === ANSWERS[kind].method ? request.response : undefined));
    const form = FORMS[kind];
    await form.write();
    type(titleField(), 'Typed title');

    await activate(button(form.submit));

    const sheet = screen.getByRole('form', { name: form.name });
    expect(sheet.contains(status())).toBe(true);
    expect(status().textContent).toBe(SAVING);
    expect(status().classList.contains('err')).toBe(false);
    expect(titleField().readOnly).toBe(true);
    expect((descriptionField() as unknown as HTMLTextAreaElement).readOnly).toBe(true);
    const focused = document.activeElement;

    for (const control of actions(kind)) {
      expect(control.getAttribute('aria-disabled'), control.textContent || control.ariaLabel!).toBe('true');
      expect((control as HTMLButtonElement).disabled ?? false).toBe(false);
      await act(async () => {
        fireEvent.click(control);
      });
    }
    await submitForm(titleField());
    await pressEscape(titleField());

    expect(screen.queryByRole('menu')).toBeNull();
    expect(dialog()).toBeNull();
    expect(location.pathname).toBe('/projects/1');
    expect(screen.getByRole('form', { name: form.name })).toBe(sheet);
    expect(titleField().value).toBe('Typed title');
    expect(writes(server.calls)).toHaveLength(1);
    expect(document.activeElement).toBe(focused);

    await request.finish(result === 'success' ? ANSWERS[kind].success() : errorBody(503, 'unavailable'));

    expect(screen.queryByText(SAVING)).toBeNull();
    expect(document.querySelectorAll('[aria-disabled]')).toHaveLength(0);
    if (screen.queryByRole('form')) {
      expect(titleField().readOnly).toBe(false);
      expect((descriptionField() as unknown as HTMLTextAreaElement).readOnly).toBe(false);
    }
    await activate(brand());
    if (dialog()) await activate(within(dialog()!).getByRole('button', { name: 'Discard' }));
    onOverview();
  });

  test('creates a title alone as before: no "Saving…", links work, and closing and other issues do nothing', async () => {
    const request = held();
    await open((call) => (call.method === 'POST' ? request.response : undefined));
    const field = await openIssueForm();
    type(field, 'First');
    await submitForm(field);

    expect(screen.queryByText(SAVING)).toBeNull();
    expect(titleField().readOnly).toBe(true);
    expect((descriptionField() as unknown as HTMLTextAreaElement).readOnly).toBe(true);
    for (const control of [brand(), back(), dockLink('Fast rail'), dockAdd(), docsRow()]) {
      expect(control.getAttribute('aria-disabled')).toBeNull();
    }

    await activate(picker());
    await activate(button('Cancel'));
    await activate(button('Close'));
    await pressEscape(titleField());
    await activate(docsRow());

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
    expect(screen.getByRole('form', { name: 'New issue' })).toBeTruthy();

    await activate(back());

    onOverview();
  });

  test('frees the header and the dock when the page is left with Back', async () => {
    const request = held();
    const server = fakeServer({ projects: [FEED, RAIL], issues: { 1: [LOGIN, DOCS] } }, (call) =>
      call.method === 'PATCH' ? request.response : undefined,
    );
    await openAt('/');
    await activate(dockLink('Feed reader'));
    await FORMS.edit.write();
    await activate(button('Save'));
    expect(dockAdd().getAttribute('aria-disabled')).toBe('true');

    await act(async () => history.back());
    await waitFor(() => expect(location.pathname).toBe('/'));

    for (const control of [brand(), dockAdd(), dockLink('Fast rail'), ...within(dock()).getAllByRole('link')]) {
      expect(control.getAttribute('aria-disabled')).toBeNull();
    }
    await request.finish(json(200, { issue: { ...LOGIN, title: 'Typed title' } }));
    await activate(dockLink('Fast rail'));
    expect(heading()).toBe('Fast rail');
    expect(writes(server.calls)).toHaveLength(1);
  });
});
