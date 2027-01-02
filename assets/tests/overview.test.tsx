import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { App } from '../App';
import {
  LAST_PROJECT_KEY,
  activate,
  chooseFromMenu,
  createIssueTitled,
  createProjectNamed,
  errorBody,
  fakeServer,
  held,
  issueTitleField,
  json,
  menuButton,
  newIssueButton,
  newProjectButton,
  openAt,
  openIssueForm,
  openProjectForm,
  overviewList,
  pressEscape,
  polyfillDialog,
  projectNameField,
  reloadPage,
  resetBrowser,
  rowLink,
  rowNames,
  settled,
  spyOnScrollIntoView,
  status,
  submitForm,
  toast,
  type,
  writes,
} from './support';

const ALPHA = { id: 1, name: 'Alpha' };
const BETA = { id: 2, name: 'Beta' };

const sheets = () => within(overviewList()).getAllByRole('listitem').filter((item) => item.dataset.active === 'true');
const sheetNames = () => sheets().map((item) => item.querySelector('a')?.textContent);
const countOf = (name: string) => rowLink(name).closest('li')!.querySelector('[data-count]')!.textContent;
const iconOf = (name: string) => rowLink(name).closest('li')!.querySelector('svg[data-icon]')!.getAttribute('data-icon');
const form = () => screen.getByRole('form', { name: 'New project' });
// One status region in the page's content, and the toast's outside it.
const expectOneInlineRegion = () => {
  expect(within(screen.getByRole('main')).getAllByRole('status')).toHaveLength(1);
  expect(screen.getAllByRole('status')).toHaveLength(2);
};

beforeAll(polyfillDialog);

afterEach(resetBrowser);

describe('AC-4 one active sheet at a time', () => {
  test('makes the project opened last the sheet, and the others flat rows in list order', async () => {
    localStorage.setItem(LAST_PROJECT_KEY, '1');
    fakeServer({ projects: [ALPHA, BETA] });

    await openAt('/');

    expect(rowNames()).toEqual(['Beta', 'Alpha']);
    expect(sheetNames()).toEqual(['Alpha']);
  });

  test.each([
    ['nothing was opened yet', null],
    ['the opened project is gone', '9'],
    ['the stored value is text', 'Alpha'],
    ['the stored value has a leading zero', '01'],
    ['the stored value is an exponent', '1e3'],
    ['the stored value is too long', '12345678901'],
    ['the stored value is empty', ''],
  ])('makes the first project the sheet when %s', async (_what, stored) => {
    if (stored !== null) localStorage.setItem(LAST_PROJECT_KEY, stored);
    fakeServer({ projects: [ALPHA, BETA] });

    await openAt('/');

    expect(sheetNames()).toEqual(['Beta']);
  });

  test('remembers a project once its page has loaded, and shows it as the sheet on return', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');
    expect(sheetNames()).toEqual(['Beta']);

    await activate(rowLink('Alpha'));
    expect(localStorage.getItem(LAST_PROJECT_KEY)).toBe('1');
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(sheetNames()).toEqual(['Alpha']);
    expect(rowNames()).toEqual(['Beta', 'Alpha']);
    await reloadPage();
    expect(sheetNames()).toEqual(['Alpha']);
  });

  test('does not remember a project whose page did not load', async () => {
    fakeServer({ projects: [ALPHA] });

    await openAt('/projects/7');

    expect(localStorage.getItem(LAST_PROJECT_KEY)).toBeNull();
  });

  test('falls back to the first project after the sheet project is deleted', async () => {
    localStorage.setItem(LAST_PROJECT_KEY, '1');
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');

    await chooseFromMenu('Alpha', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));

    expect(rowNames()).toEqual(['Beta']);
    expect(sheetNames()).toEqual(['Beta']);
  });

  test('gives every project its icon, its name as a link, its count and a menu button', async () => {
    fakeServer({ projects: [ALPHA, BETA], issues: { 1: [{ id: 1, title: 'A' }] } });

    await openAt('/');

    for (const [name, count] of [['Alpha', '1 issue'], ['Beta', '0 issues']]) {
      expect(rowLink(name).getAttribute('href')).toBe(`/projects/${name === 'Alpha' ? 1 : 2}`);
      expect(countOf(name)).toBe(count);
      expect(menuButton(name).getAttribute('aria-haspopup')).toBe('menu');
      expect(rowLink(name).closest('li')!.querySelector('svg[data-icon]')!.getAttribute('aria-hidden')).toBe('true');
    }
  });

  test('shows the overview sheet and rows without a progress bar, totals or any non-goal control', async () => {
    fakeServer({ projects: [ALPHA, BETA], issues: { 1: [{ id: 1, title: 'A' }] } });
    await openAt('/');

    for (const name of [/\bsearch\b/i, /\bfilter\b/i, /\bboard\b/i, /\blist\b/i, /\bcontinue\b/i, /\bpriority\b/i, /\bassign\b/i, /\bstatus\b/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/to do|in progress|done/i)).toBeNull();
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });
});

describe('AC-4 icons', () => {
  test('come from the id alone: the same on the overview, the page and the dock, after a rename and a remount', async () => {
    fakeServer({ projects: [{ id: 3, name: 'Gamma' }] });
    await openAt('/');
    const icon = iconOf('Gamma');

    await chooseFromMenu('Gamma', 'Rename');
    type(screen.getByLabelText('New name for Gamma') as HTMLInputElement, 'Delta');
    await submitForm(screen.getByLabelText('New name for Gamma'));
    expect(iconOf('Delta')).toBe(icon);

    await reloadPage();
    expect(iconOf('Delta')).toBe(icon);
    expect(within(screen.getByRole('navigation', { name: 'Projects' })).getByRole('link').querySelector('svg')!.getAttribute('data-icon')).toBe(icon);

    await activate(rowLink('Delta'));
    expect(screen.getByRole('heading', { level: 2, name: 'Delta' }).parentElement!.querySelector('svg')!.getAttribute('data-icon')).toBe(icon);
  });

  test('are a small set of distinct icons that repeat with the id', async () => {
    const projects = Array.from({ length: 9 }, (_, index) => ({ id: index + 1, name: `P${index + 1}` }));
    fakeServer({ projects });
    await openAt('/');

    const icons = projects.map((project) => iconOf(project.name));

    expect(new Set(icons.slice(0, 8)).size).toBe(8);
    expect(icons[8]).toBe(icons[0]);
  });
});

describe('AC-15 counts on the overview', () => {
  test('say 0 issues, 1 issue and 2 issues', async () => {
    fakeServer({
      projects: [{ id: 1, name: 'None' }, { id: 2, name: 'One' }, { id: 3, name: 'Two' }],
      issues: { 2: [{ id: 1, title: 'A' }], 3: [{ id: 2, title: 'B' }, { id: 3, title: 'C' }] },
    });

    await openAt('/');

    expect([countOf('None'), countOf('One'), countOf('Two')]).toEqual(['0 issues', '1 issue', '2 issues']);
  });

  test('say 0 issues for a new project, and a renamed project keeps its count', async () => {
    fakeServer({ projects: [ALPHA], issues: { 1: [{ id: 1, title: 'A' }, { id: 2, title: 'B' }] } });
    await openAt('/');

    await openProjectForm();
    await createProjectNamed('Gamma');
    expect(countOf('Gamma')).toBe('0 issues');

    await chooseFromMenu('Alpha', 'Rename');
    type(screen.getByLabelText('New name for Alpha') as HTMLInputElement, 'Omega');
    await submitForm(screen.getByLabelText('New name for Alpha'));
    expect(countOf('Omega')).toBe('2 issues');
  });

  test('go up by one after an issue is created and the user returns without a reload', async () => {
    fakeServer({ projects: [ALPHA, BETA], issues: { 1: [{ id: 1, title: 'Older' }] } });
    await openAt('/');

    await activate(rowLink('Alpha'));
    await openIssueForm();
    await createIssueTitled('New one');
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(countOf('Alpha')).toBe('2 issues');
    expect(countOf('Beta')).toBe('0 issues');
    await reloadPage();
    expect(countOf('Alpha')).toBe('2 issues');
  });

  test.each([
    ['rejected', () => errorBody(422, 'title_required')],
    ['failed', () => errorBody(503, 'unavailable')],
  ])('stay the same after a %s create', async (_how, answer) => {
    fakeServer({ projects: [ALPHA], issues: { 1: [{ id: 1, title: 'Older' }] } }, (call) =>
      call.method === 'POST' ? answer() : undefined,
    );
    await openAt('/');
    await activate(rowLink('Alpha'));
    await openIssueForm();

    await createIssueTitled('   ');
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(countOf('Alpha')).toBe('1 issue');
  });

  test.each([
    ['an early list answer, from before the create', 0],
    ['a late list answer that already has the new issue', 1],
  ])('are not changed by %s, and never counted twice', async (_what, listed) => {
    const list = held();
    let released = false;
    fakeServer({ projects: [ALPHA] }, (call) =>
      call.method === 'GET' && call.url === '/api/projects' && !released ? list.response : undefined,
    );
    history.replaceState(null, '', '/projects/1');
    render(<App />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Alpha' })).toBeTruthy());
    await openIssueForm();
    await createIssueTitled('First');

    released = true;
    await list.finish(json(200, { projects: [{ ...ALPHA, issueCount: listed }] }));
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(countOf('Alpha')).toBe('1 issue');
  });
});

describe('AC-5 create a project', () => {
  test('opens the form as the only sheet, hides "New project" and puts the focus in the field', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');
    expect(sheetNames()).toEqual(['Beta']);

    const field = await openProjectForm();

    expect(document.activeElement).toBe(field);
    expect(within(form()).getByRole('heading', { name: 'New project' })).toBeTruthy();
    expect(screen.getByLabelText('Project name')).toBe(field);
    expect(field.getAttribute('placeholder')).toBeNull();
    expect(field.getAttribute('maxlength')).toBeNull();
    expect(sheets()).toHaveLength(0);
    expect(rowNames()).toEqual(['Beta', 'Alpha']);
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'New project' })).toBeNull();
    expect(within(form()).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(within(form()).getByRole('button', { name: 'Create project' })).toBeTruthy();
    expect(within(form()).getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  test('puts the new project first, shows the message in the sheet, and leaves the form open, empty and focused', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    const field = await openProjectForm();

    await createProjectNamed(' Gamma ');

    expect(rowNames()).toEqual(['Gamma', 'Alpha']);
    expect(toast().textContent).toBe('Project "Gamma" created.');
    expect(status().textContent).toBe('');
    expect(form().contains(status())).toBe(true);
    expectOneInlineRegion();
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(field.getAttribute('aria-describedby')).toBe(status().id);
  });

  test('shows a rejection in the sheet and keeps the text and the focus', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    const field = await openProjectForm();

    await createProjectNamed('alpha');

    expect(status().textContent).toBe('A project with this name already exists.');
    expect(form().contains(status())).toBe(true);
    expect(field.value).toBe('alpha');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    expect(rowNames()).toEqual(['Alpha']);
  });

  test('shows the fixed text when the create cannot be saved', async () => {
    fakeServer({ projects: [ALPHA] }, (call) => (call.method === 'POST' ? errorBody(503, 'unavailable') : undefined));
    await openAt('/');
    const field = await openProjectForm();

    await createProjectNamed('Gamma');

    expect(status().textContent).toBe('Could not save the project. Try again.');
    expect(field.value).toBe('Gamma');
    expect(document.activeElement).toBe(field);
  });

  test.each([
    ['Cancel', () => activate(screen.getByRole('button', { name: 'Cancel' }))],
    ['the close button', () => activate(screen.getByRole('button', { name: 'Close' }))],
    ['Escape in the field', () => pressEscape(projectNameField())],
  ])('%s closes the form, creates nothing, focuses "New project" and restores the active sheet', async (_how, close) => {
    const server = fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');
    const field = await openProjectForm();
    type(field, 'Half typed');

    await close();

    expect(screen.queryByRole('form', { name: 'New project' })).toBeNull();
    expect(document.activeElement).toBe(newProjectButton());
    expect(writes(server.calls)).toHaveLength(0);
    expect(sheetNames()).toEqual(['Beta']);

    expect((await openProjectForm()).value).toBe('');
  });

  test('removes a rejection when the form closes, and leaves the toast alone', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    await openProjectForm();
    await createProjectNamed('alpha');
    await activate(screen.getByRole('button', { name: 'Cancel' }));
    expect(status().textContent).toBe('');
    expectOneInlineRegion();

    await openProjectForm();
    await createProjectNamed('Gamma');
    await activate(screen.getByRole('button', { name: 'Cancel' }));

    expect(toast().textContent).toBe('Project "Gamma" created.');
    expect(status().textContent).toBe('');
    expect(screen.getByRole('main').contains(status())).toBe(true);
    expect(screen.queryByRole('form', { name: 'New project' })).toBeNull();
    expectOneInlineRegion();
  });

  test('has exactly one status region on the overview, in every state', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    expectOneInlineRegion();
    await openProjectForm();
    expectOneInlineRegion();
  });

  test('ignores a second submit, Cancel, the close button and Escape while the create is pending', async () => {
    const request = held();
    const server = fakeServer({ projects: [ALPHA] }, (call) => (call.method === 'POST' ? request.response : undefined));
    await openAt('/');
    const field = await openProjectForm();
    type(field, 'Gamma');
    await submitForm(field);

    await submitForm(field);
    await activate(screen.getByRole('button', { name: 'Cancel' }));
    await activate(screen.getByRole('button', { name: 'Close' }));
    await pressEscape(field);

    expect(screen.getByRole('form', { name: 'New project' })).toBeTruthy();
    expect(field.value).toBe('Gamma');
    expect(writes(server.calls)).toHaveLength(1);

    await request.finish(json(201, { project: { id: 5, name: 'Gamma' } }));
    expect(rowNames()).toEqual(['Gamma', 'Alpha']);
    expect(document.activeElement).toBe(field);
  });

  test('closes an open rename without saving when the form opens', async () => {
    const server = fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');
    await chooseFromMenu('Alpha', 'Rename');
    type(screen.getByLabelText('New name for Alpha') as HTMLInputElement, 'Changed');

    await openProjectForm();

    expect(screen.queryByLabelText(/^New name for /)).toBeNull();
    expect(rowNames()).toEqual(['Beta', 'Alpha']);
    expect(writes(server.calls)).toHaveLength(0);
  });
});

describe('AC-5 create an issue form', () => {
  test('opens as the active sheet on a project page with its own label and the focus in the field', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/projects/1');
    expect(screen.queryByLabelText('Issue title')).toBeNull();

    const field = await openIssueForm();

    expect(document.activeElement).toBe(field);
    expect(within(screen.getByRole('form', { name: 'New issue' })).getByRole('heading', { name: 'New issue' })).toBeTruthy();
    expect(field.getAttribute('placeholder')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New issue' })).toBeNull();
    expect(within(screen.getByRole('form', { name: 'New issue' })).getByRole('button', { name: 'Create issue' })).toBeTruthy();
  });

  test.each([
    ['Cancel', () => activate(screen.getByRole('button', { name: 'Cancel' }))],
    ['the close button', () => activate(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => pressEscape(issueTitleField())],
  ])('%s closes the form, clears the text and focuses "New issue"', async (_how, close) => {
    const server = fakeServer({ projects: [ALPHA] });
    await openAt('/projects/1');
    type(await openIssueForm(), 'Half typed');

    await close();

    expect(screen.queryByLabelText('Issue title')).toBeNull();
    expect(document.activeElement).toBe(newIssueButton());
    expect(writes(server.calls)).toHaveLength(0);
    expect((await openIssueForm()).value).toBe('');
  });

  test('ignores Cancel, close and Escape while the create is pending', async () => {
    const request = held();
    const server = fakeServer({ projects: [ALPHA] }, (call) => (call.method === 'POST' ? request.response : undefined));
    await openAt('/projects/1');
    const field = await openIssueForm();
    await createIssueTitled('First');

    await activate(screen.getByRole('button', { name: 'Cancel' }));
    await activate(screen.getByRole('button', { name: 'Close' }));
    await pressEscape(field);
    await submitForm(field);

    expect(screen.getByLabelText('Issue title')).toBe(field);
    expect(writes(server.calls)).toHaveLength(1);
    await request.finish(json(201, { issue: { id: 1, title: 'First', identifier: 'AL-1', type: 'task', description: null } }));
    expect(screen.getByRole('list', { name: 'Issues' })).toBeTruthy();
  });

  test('keeps exactly one status region: in the sheet while the form is open, below the bar otherwise', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/projects/1');
    expectOneInlineRegion();
    expect(screen.queryByRole('form')).toBeNull();

    await openIssueForm();
    await createIssueTitled('First');
    expectOneInlineRegion();
    expect(screen.getByRole('form', { name: 'New issue' }).contains(status())).toBe(true);
    expect(toast().textContent).toBe('Issue "First" created.');
    expect(status().textContent).toBe('');

    await activate(screen.getByRole('button', { name: 'Cancel' }));
    expectOneInlineRegion();
    expect(toast().textContent).toBe('Issue "First" created.');
    expect(status().textContent).toBe('');
  });

  test('removes a rejection when the form closes', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/projects/1');
    await openIssueForm();
    await createIssueTitled('  ');
    expect(status().textContent).toBe('Enter an issue title.');

    await activate(screen.getByRole('button', { name: 'Cancel' }));

    expect(status().textContent).toBe('');
  });
});

describe('AC-6 menus', () => {
  test('brings the project menu into view when it opens', async () => {
    const scroll = spyOnScrollIntoView();
    fakeServer({ projects: [ALPHA] });
    await openAt('/');

    await activate(menuButton('Alpha'));

    const menu = screen.getByRole('menu', { name: 'More actions for Alpha' });
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts).toContain(menu);
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Rename', 'Delete']);
  });

  test('closes with Escape and returns the focus to its button', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    await activate(menuButton('Alpha'));

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(menuButton('Alpha'));
  });

  test('puts the rename field where the name stands, and focuses the menu button after a rename', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');

    await chooseFromMenu('Alpha', 'Rename');

    const field = screen.getByLabelText('New name for Alpha') as HTMLInputElement;
    expect(field.closest('li')).toBe(screen.getAllByRole('listitem').find((item) => item.contains(field)));
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('button', { name: 'More actions for Alpha' })).toBeNull();

    type(field, 'Omega');
    await submitForm(field);

    expect(toast().textContent).toBe('Project "Alpha" renamed to "Omega".');
    expect(status().textContent).toBe('');
    expect(rowNames()).toEqual(['Beta', 'Omega']);
    expect(document.activeElement).toBe(menuButton('Omega'));
  });

  test('puts the rename field in the active sheet, too', async () => {
    localStorage.setItem(LAST_PROJECT_KEY, '1');
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');
    expect(sheetNames()).toEqual(['Alpha']);

    await chooseFromMenu('Alpha', 'Rename');

    expect(sheets()[0].contains(screen.getByLabelText('New name for Alpha'))).toBe(true);
  });

  test('focuses the menu button after Cancel of the rename and of the delete', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');

    await chooseFromMenu('Alpha', 'Rename');
    await activate(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(menuButton('Alpha'));

    await chooseFromMenu('Alpha', 'Delete');
    await activate(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(menuButton('Alpha'));
  });

  test('focuses "New project" after a delete, or the create field when the form is open', async () => {
    fakeServer({ projects: [ALPHA, BETA, { id: 3, name: 'Gamma' }] });
    await openAt('/');

    await chooseFromMenu('Alpha', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));
    expect(toast().textContent).toBe('Project "Alpha" deleted.');
    expect(status().textContent).toBe('');
    expect(document.activeElement).toBe(newProjectButton());

    const field = await openProjectForm();
    await chooseFromMenu('Beta', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));
    expect(document.activeElement).toBe(field);
    expect(form().contains(status())).toBe(true);
  });

  test('says that the project is gone, and focuses "New project", when it was deleted elsewhere', async () => {
    fakeServer({ projects: [ALPHA, BETA] }, (call) => (call.method === 'PATCH' ? errorBody(404, 'not_found') : undefined));
    await openAt('/');
    await chooseFromMenu('Beta', 'Rename');

    await submitForm(screen.getByLabelText('New name for Beta'));

    expect(status().textContent).toBe('This project no longer exists.');
    expect(rowNames()).toEqual(['Alpha']);
    expect(document.activeElement).toBe(newProjectButton());
  });

  test('refuses a delete of a project with issues with the existing message', async () => {
    fakeServer({ projects: [ALPHA], issues: { 1: [{ id: 1, title: 'A' }] } });
    await openAt('/');

    await chooseFromMenu('Alpha', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe(
      'Project "Alpha" has issues and cannot be deleted.',
    );
    expect(rowNames()).toEqual(['Alpha']);
  });
});

describe('AC-10 list states', () => {
  test('shows the loading text only while no list is known, and the empty text for an empty list', async () => {
    fakeServer({}, (call) => (call.url === '/api/projects' ? new Promise<Response>(() => {}) : undefined));
    history.replaceState(null, '', '/');
    render(<App />);
    expect(screen.getByText('Loading projects…')).toBeTruthy();
    expect(screen.queryByText('No projects yet.')).toBeNull();
    cleanup();

    fakeServer();
    await openAt('/');
    expect(screen.getByText('No projects yet.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Projects' })).toBeNull();
  });

  test('keeps the known list, without the loading text, while a later load runs', async () => {
    const later = held();
    let served = 0;
    fakeServer({ projects: [ALPHA] }, (call) => (call.url === '/api/projects' && ++served > 1 ? later.response : undefined));
    await openAt('/');
    await activate(rowLink('Alpha'));

    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(screen.queryByText('Loading projects…')).toBeNull();
    expect(rowNames()).toEqual(['Alpha']);
    await later.finish(json(200, { projects: [{ ...ALPHA, issueCount: 0 }, { ...BETA, issueCount: 0 }] }));
    expect(rowNames()).toEqual(['Alpha', 'Beta']);
  });

  test('shows the existing message, followed by the projects already known, after a failed load', async () => {
    let served = 0;
    fakeServer({ projects: [ALPHA] }, (call) => (call.url === '/api/projects' && ++served > 1 ? errorBody(503, 'unavailable') : undefined));
    await openAt('/');
    await activate(rowLink('Alpha'));
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    const message = await screen.findByText('Could not load the projects. Reload the page to try again.');

    expect(message).toBeTruthy();
    expect(rowNames()).toEqual(['Alpha']);
    expect(screen.queryByText('No projects yet.')).toBeNull();
    expect(document.body.textContent).not.toContain('server text');
    expect(newProjectButton()).toBeTruthy();
  });

  test('can create a project after the list failed to load', async () => {
    fakeServer({}, (call) => (call.method === 'GET' && call.url === '/api/projects' ? errorBody(503, 'unavailable') : undefined));
    await openAt('/');
    await screen.findByText('Could not load the projects. Reload the page to try again.');

    await openProjectForm();
    await createProjectNamed('Alpha');

    expect(rowNames()).toEqual(['Alpha']);
  });
});

describe('AC-13 names are shown as text', () => {
  const markup = '<img src=x onerror=alert(1)>';

  test('shows markup in a name, in the sheet, in a row, in the menu and in the confirmation as its characters', async () => {
    localStorage.setItem(LAST_PROJECT_KEY, '1');
    fakeServer({ projects: [{ id: 1, name: markup }, { id: 2, name: '<script>alert(1)</script>' }] });

    await openAt('/');

    expect(rowNames()).toEqual(['<script>alert(1)</script>', markup]);
    expect(sheetNames()).toEqual([markup]);
    await activate(menuButton(markup));
    expect(screen.getByRole('menu', { name: `More actions for ${markup}` })).toBeTruthy();
    await activate(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByText(`Delete project "${markup}"? This cannot be undone.`)).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
  });

  test('wraps long names in the list', async () => {
    fakeServer({ projects: [{ id: 1, name: 'x'.repeat(300) }] });
    await openAt('/');

    expect(within(overviewList()).getByRole('listitem').style.overflowWrap).toBe('anywhere');
    expect(rowLink('x'.repeat(300))).toBeTruthy();
  });
});

describe('AC-14 the overview shows no request for the page bar', () => {
  test('makes one list request on the first visit and one more on each later visit', async () => {
    const server = fakeServer({ projects: [ALPHA] });
    await openAt('/');
    expect(server.calls.filter((call) => call.url === '/api/projects')).toHaveLength(1);

    await activate(rowLink('Alpha'));
    await activate(screen.getByRole('link', { name: 'Back to projects' }));

    expect(server.calls.filter((call) => call.url === '/api/projects')).toHaveLength(2);
    await settled();
  });
});
