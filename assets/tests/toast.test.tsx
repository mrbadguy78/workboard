import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import {
  activate,
  chooseFromMenu,
  createIssueTitled,
  createProjectNamed,
  errorBody,
  expectSaidOnce,
  fakeServer,
  held,
  issueTitleField,
  json,
  menuButton,
  newProjectButton,
  openAt,
  openIssueForm,
  openProjectForm,
  polyfillDialog,
  pressEscape,
  resetBrowser,
  rowLink,
  status,
  submitForm,
  toast,
  type,
  type Call,
  type Issue,
} from './support';

const ALPHA = { id: 1, name: 'Alpha' };
const FEED = { id: 2, name: 'Feed reader' };
const LOGIN = { id: 2, identifier: 'FR-2', type: 'task', title: 'Fix login', description: null };
const MARKUP = '<img src=x onerror=alert(1)>';
const GONE = 'This project no longer exists.';

beforeAll(polyfillDialog);
afterEach(() => {
  vi.useRealTimers();
  resetBrowser();
});

type Intercept = (call: Call) => Response | Promise<Response> | undefined;

async function openOverview(intercept?: Intercept) {
  const server = fakeServer({ projects: [ALPHA, FEED], issues: { 2: [LOGIN] } }, intercept);
  await openAt('/');
  return server;
}

async function openFeed(intercept?: Intercept, issues: Issue[] = [LOGIN]) {
  const server = fakeServer({ projects: [ALPHA, FEED], issues: { 2: issues } }, intercept);
  await openAt('/projects/2');
  return server;
}

// A click without the waiting of `activate`, which does not work with fake timers.
async function click(element: HTMLElement) {
  await act(async () => {
    element.focus();
    fireEvent.click(element);
  });
}

const button = (name: string) => screen.getByRole('button', { name });
const text = () => toast().textContent;
const state = () => toast().getAttribute('data-state');

async function rename(from: string, to: string) {
  await chooseFromMenu(from, 'Rename');
  type(screen.getByLabelText(`New name for ${from}`) as HTMLInputElement, to);
  await submitForm(screen.getByLabelText(`New name for ${from}`));
}

async function remove(name: string) {
  await chooseFromMenu(name, 'Delete');
  await activate(button('Delete'));
}

async function editLogin() {
  await activate(button('Task FR-2 Fix login'));
  await activate(button('Edit'));
}

const save = () => submitForm(issueTitleField());

// Fake only the two timers the toast uses, after the page has settled.
const stopTheClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

async function createNamed(name: string) {
  if (!screen.queryByLabelText('Project name')) await click(newProjectButton());
  await createProjectNamed(name);
}

describe('AC-1 the five successes show a toast', () => {
  test('a created project, with the field emptied and focused', async () => {
    await openOverview();
    const field = await openProjectForm();

    await createProjectNamed('Gamma');

    expectSaidOnce('Project "Gamma" created.');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('');
  });

  test('a renamed project, with its menu button focused', async () => {
    await openOverview();

    await rename('Alpha', 'Omega');

    expectSaidOnce('Project "Alpha" renamed to "Omega".');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(menuButton('Omega'));
  });

  test('a deleted project, with "New project" focused', async () => {
    await openOverview();

    await remove('Alpha');

    expectSaidOnce('Project "Alpha" deleted.');
    expect(status().textContent).toBe('');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(newProjectButton());
  });

  test('a project deleted while the create form is open, with the create field focused', async () => {
    await openOverview();
    const field = await openProjectForm();

    await remove('Alpha');

    expectSaidOnce('Project "Alpha" deleted.');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(field);
  });

  test('a created issue, with the title field emptied and focused', async () => {
    await openFeed();
    await openIssueForm();

    await createIssueTitled('Fix login');

    expectSaidOnce('Issue "Fix login" created.');
    expect(status().textContent).toBe('');
    expect(issueTitleField().value).toBe('');
    expect(document.activeElement).toBe(issueTitleField());
  });

  test.each([
    ['a changed', 'Fix sign-in'],
    ['an unchanged', 'Fix login'],
  ])('%s save of an issue, at once, with "Edit" focused', async (_what, title) => {
    await openFeed();
    await editLogin();
    type(issueTitleField(), title);

    await save();

    expectSaidOnce('Issue FR-2 saved.');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(button('Edit'));
  });
});

describe('AC-2 failures stay inline and show no toast', () => {
  const inline = (role: 'status' | 'alert') => (role === 'status' ? status() : screen.getByRole('alert')).textContent;
  const refuse = (method: string, status_: number, code: string): Intercept => (call) =>
    call.method === method ? errorBody(status_, code) : undefined;
  const createProject = async () => {
    await openProjectForm();
    await createProjectNamed('Gamma');
  };
  const createIssue = async () => {
    await openIssueForm();
    await createIssueTitled('Crash');
  };
  const saveIssue = async () => {
    await editLogin();
    type(issueTitleField(), 'Typed');
    await save();
  };

  test.each([
    ['a rejected create', 'POST', 409, 'name_taken', createProject, 'status', 'A project with this name already exists.'],
    ['a failed create', 'POST', 503, 'unavailable', createProject, 'status', 'Could not save the project. Try again.'],
    ['a rejected rename', 'PATCH', 409, 'name_taken', () => rename('Alpha', 'Omega'), 'alert', 'A project with this name already exists.'],
    ['a failed rename', 'PATCH', 503, 'unavailable', () => rename('Alpha', 'Omega'), 'alert', 'Could not rename the project. Try again.'],
    ['a rename of a gone project', 'PATCH', 404, 'not_found', () => rename('Alpha', 'Omega'), 'status', GONE],
    ['a refused delete', 'DELETE', 409, 'project_not_empty', () => remove('Alpha'), 'alert', 'Project "Alpha" has issues and cannot be deleted.'],
    ['a failed delete', 'DELETE', 503, 'unavailable', () => remove('Alpha'), 'alert', 'Could not delete the project. Try again.'],
    ['a delete of a gone project', 'DELETE', 404, 'not_found', () => remove('Alpha'), 'status', GONE],
  ] as const)('after %s', async (_what, method, code, error, act_, role, message) => {
    await openOverview(refuse(method, code, error));

    await act_();

    expect(inline(role)).toBe(message);
    expect(text()).toBe('');
    expect(state()).toBeNull();
  });

  test.each([
    ['a rejected issue create', 'POST', 422, 'title_required', createIssue, 'Enter an issue title.'],
    ['a failed issue create', 'POST', 503, 'unavailable', createIssue, 'Could not save the issue. Try again.'],
    ['a rejected save', 'PATCH', 422, 'title_required', saveIssue, 'Enter an issue title.'],
    ['a failed save', 'PATCH', 503, 'unavailable', saveIssue, 'Could not save the issue. Try again.'],
    ['a save of a gone issue', 'PATCH', 404, 'not_found', saveIssue, 'This issue no longer exists.'],
  ] as const)('after %s', async (_what, method, code, error, act_, message) => {
    await openFeed(refuse(method, code, error));

    await act_();

    expect(status().textContent).toBe(message);
    expect(text()).toBe('');
    expect(state()).toBeNull();
  });

  test('leaves a toast that is already shown until its own time ends', async () => {
    await openOverview((call) => (call.body?.name === 'alpha' ? errorBody(409, 'name_taken') : undefined));
    await openProjectForm();
    stopTheClock();
    await createProjectNamed('Gamma');
    await wait(1000);

    await createProjectNamed('alpha');

    expect(status().textContent).toBe('A project with this name already exists.');
    expect(text()).toBe('Project "Gamma" created.');
    await wait(1999);
    expect(state()).toBe('shown');
    await wait(1);
    expect(state()).toBe('leaving');
  });

  test('clears an inline "no longer exists" text at the next success', async () => {
    await openOverview((call) => (call.url === '/api/projects/2' ? errorBody(404, 'not_found') : undefined));
    await rename('Feed reader', 'News');
    expect(status().textContent).toBe(GONE);

    await rename('Alpha', 'Omega');

    expect(status().textContent).toBe('');
    expect(text()).toBe('Project "Alpha" renamed to "Omega".');
  });
});

describe('AC-3 three seconds, one at a time', () => {
  test('is shown at 2,999 ms, leaves from 3,000 ms and is off the page by 3,200 ms', async () => {
    await openOverview();
    await openProjectForm();
    stopTheClock();

    await createProjectNamed('Gamma');

    await wait(2999);
    expect([state(), text()]).toEqual(['shown', 'Project "Gamma" created.']);
    await wait(1);
    expect([state(), text()]).toEqual(['leaving', 'Project "Gamma" created.']);
    await wait(200);
    expect([state(), text()]).toEqual([null, '']);
    expect(toast().children).toHaveLength(1);
  });

  test('is replaced at once by the next success, which has its own three seconds', async () => {
    await openOverview();
    await openProjectForm();
    stopTheClock();
    await createProjectNamed('Gamma');
    await wait(2000);

    await createProjectNamed('Delta');

    expectSaidOnce('Project "Delta" created.');
    expect(document.body.textContent).not.toContain('Project "Gamma" created.');
    await wait(2999);
    expect([state(), text()]).toEqual(['shown', 'Project "Delta" created.']);
    await wait(1);
    expect(state()).toBe('leaving');
  });

  test('comes back at once when a success arrives while it is leaving', async () => {
    await openOverview();
    await openProjectForm();
    stopTheClock();
    await createProjectNamed('Gamma');
    await wait(3050);

    await createNamed('Delta');

    expect([state(), text()]).toEqual(['shown', 'Project "Delta" created.']);
    await wait(200);
    expect(state()).toBe('shown');
  });

  test('inserts the same text again and restarts its time', async () => {
    await openFeed();
    await editLogin();
    stopTheClock();
    await save();
    const first = toast().querySelector('span')!.firstChild;
    await wait(2000);

    await click(button('Edit'));
    await save();

    const second = toast().querySelector('span')!.firstChild;
    expect(second!.textContent).toBe('Issue FR-2 saved.');
    expect(second).not.toBe(first);
    expect(first!.isConnected).toBe(false);
    await wait(2999);
    expect(state()).toBe('shown');
    await wait(1);
    expect(state()).toBe('leaving');
  });

  test('is gone on another Workboard page, and does not come back', async () => {
    await openOverview();
    await openProjectForm();
    await createProjectNamed('Gamma');

    await activate(rowLink('Alpha'));
    expect([state(), text()]).toEqual([null, '']);

    await activate(screen.getByRole('link', { name: 'Back to projects' }));
    expect([state(), text()]).toEqual([null, '']);
  });

  test('stays when the dock\'s "+" opens the form on the same page', async () => {
    await openOverview();
    await rename('Alpha', 'Omega');

    await activate(within(screen.getByRole('navigation', { name: 'Projects' })).getByRole('button', { name: 'New project' }));

    expect(screen.getByLabelText('Project name')).toBeTruthy();
    expect(text()).toBe('Project "Alpha" renamed to "Omega".');
  });

  test('says nothing about a request that finishes after its page was left', async () => {
    const request = held();
    await openFeed((call) => (call.method === 'POST' ? request.response : undefined));
    await openIssueForm();
    await createIssueTitled('Crash');
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    await request.finish(json(201, { issue: { ...LOGIN, id: 9, identifier: 'FR-3', title: 'Crash' } }));

    expect([state(), text()]).toEqual([null, '']);
  });
});

describe('AC-4 announced, never focused', () => {
  test('puts only text into a polite status region that is on the page from the start', async () => {
    await openFeed();
    const region = toast();
    const holder = region.querySelector('span')!;
    expect(region.getAttribute('role')).toBe('status');
    expect(region.textContent).toBe('');
    expect(screen.getByRole('main').contains(region)).toBe(false);
    await openIssueForm();
    const inserted: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof Element) inserted.push(node.textContent ?? '');
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    await createIssueTitled('Crash');
    observer.disconnect();

    expect(toast()).toBe(region);
    expect(region.querySelector('span')).toBe(holder);
    expect(holder.textContent).toBe('Issue "Crash" created.');
    expect(inserted.filter((added) => added.includes('Issue "Crash" created.'))).toEqual([]);
    expect(region.hasAttribute('hidden')).toBe(false);
    expect(region.getAttribute('aria-hidden')).toBeNull();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(0);
  });

  test('hides the checkmark and holds nothing that can be focused', async () => {
    await openOverview();

    await rename('Alpha', 'Omega');

    const icon = toast().querySelector('svg')!;
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(toast().querySelectorAll('a, button, input, textarea, select, [tabindex], [contenteditable]')).toHaveLength(0);
    expect(toast().getAttribute('tabindex')).toBeNull();
    expect(toast().contains(document.activeElement)).toBe(false);
  });

  test('leaves Escape to the open menu and to the expanded issue', async () => {
    await openFeed();
    await editLogin();
    await save();
    expect(text()).toBe('Issue FR-2 saved.');

    await activate(button('Edit'));
    await pressEscape(issueTitleField());
    expect(screen.queryByRole('form')).toBeNull();
    await act(async () => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    });

    expect(screen.queryByRole('article')).toBeNull();
    expect(document.activeElement).toBe(button('Task FR-2 Fix login'));
    expect(text()).toBe('Issue FR-2 saved.');
  });
});

describe('AC-5 names are text', () => {
  test.each([
    ['created', `Project "${MARKUP}" created.`, async () => {
      await openProjectForm();
      await createProjectNamed(MARKUP);
    }],
    ['renamed', `Project "Alpha" renamed to "${MARKUP}".`, () => rename('Alpha', MARKUP)],
    ['deleted', `Project "${MARKUP}" deleted.`, async () => {
      await rename('Alpha', MARKUP);
      await remove(MARKUP);
    }],
  ])('shows a %s project name literally and builds no element from it', async (_what, message, act_) => {
    await openOverview();

    await act_();

    expect(text()).toBe(message);
    expect(document.querySelector('img, script')).toBeNull();
    expect(toast().querySelectorAll('*')).toHaveLength(3);
    expect(toast().querySelector('span')!.children).toHaveLength(0);
  });

  test('shows a created issue title literally, and the identifier after its save', async () => {
    await openFeed(undefined, []);
    await openIssueForm();

    await createIssueTitled(MARKUP);

    expect(text()).toBe(`Issue "${MARKUP}" created.`);
    expect(document.querySelector('img, script')).toBeNull();

    await activate(button('Cancel'));
    await activate(button(`Task IS-100 ${MARKUP}`));
    await activate(button('Edit'));
    await save();

    expect(text()).toBe('Issue IS-100 saved.');
  });
});

// jsdom shows no layout, colour or motion: these read what app.css declares. Chrome checks the rest.
// Read from disk, since Vitest empties imported styles; `as string`, since there are no Node types.
const { readFileSync } = await import('node:fs' as string);
const css: string = readFileSync('assets/app.css', 'utf8');
const toastRules = css.split('\n').filter((line) => line.includes('.toast')).join('\n');
const shortWindow = /@media \(max-height: 30em\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';

describe('AC-6 place and size', () => {
  test('keeps the whole of a 255-character title in the one text element', async () => {
    const title = 'T'.repeat(255);
    await openFeed();
    await openIssueForm();

    await createIssueTitled(title);

    expect(toast().querySelector('span')!.textContent).toBe(`Issue "${title}" created.`);
    expect(toast().querySelector('span')!.classList.contains('toast-text')).toBe(true);
  });

  test('declares two lines with an ellipsis, the width limit, no pointer target and the top of a short window', () => {
    expect(toastRules).toContain('-webkit-line-clamp: 2');
    expect(toastRules).toContain('overflow: hidden');
    expect(toastRules).toContain('overflow-wrap: anywhere');
    expect(toastRules).toContain('max-width: min(48rem, calc(100vw - 2.4rem))');
    expect(toastRules).toContain('pointer-events: none');
    expect(shortWindow).toMatch(/\.toast \{ top: 1\.2rem; bottom: auto; \}/);
  });
});

describe('AC-7 look in both themes', () => {
  test('uses no red and no orange, and a checkmark colour with a value for each theme', () => {
    expect(toastRules).not.toMatch(/--danger|--orange|\bred\b/);
    expect(toastRules).toContain('color: var(--success)');
    expect(css.match(/--success: #[0-9a-f]{6}/g)).toEqual(['--success: #2f7a4b', '--success: #74bf8f']);
  });
});

describe('AC-8 motion', () => {
  test('declares a 160 ms entrance and exit, which the reduced-motion rule turns off', () => {
    expect(toastRules).toContain('animation: toast-in .16s var(--ease)');
    expect(toastRules).toContain('transition: opacity .16s var(--ease)');
    expect(css).toContain('@keyframes toast-in { from { opacity: 0; translate: 0 .8rem } }');
    expect(css).toContain('@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition: none !important; } }');
  });
});
