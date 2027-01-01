import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { App } from '../App';
import {
  activate,
  chooseFromMenu,
  createIssueTitled,
  createProjectNamed,
  dock,
  dockAdd,
  dockLink,
  errorBody,
  escapeDialog,
  fakeServer,
  held,
  json,
  LAST_PROJECT_KEY,
  newProjectButton,
  openAt,
  openIssueForm,
  openProjectForm,
  overviewList,
  polyfillDialog,
  projectNameField,
  resetBrowser,
  rowLink,
  spyOnScrollIntoView,
  submitForm,
  type,
} from './support';

const ALPHA = { id: 1, name: 'Alpha' };
const BETA = { id: 2, name: 'Beta' };
const GAMMA = { id: 3, name: 'Gamma' };

const dockNames = () => within(dock()).queryAllByRole('link').map((link) => link.textContent);
const current = () =>
  within(dock())
    .queryAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

beforeAll(polyfillDialog);

afterEach(resetBrowser);

describe('AC-8 the dock lists every project on every page', () => {
  test('lists the projects newest first, with links to their pages, and marks none on the overview', async () => {
    fakeServer({ projects: [ALPHA, BETA, GAMMA] });

    await openAt('/');

    expect(dockNames()).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(dockLink('Beta').getAttribute('href')).toBe('/projects/2');
    expect(current()).toEqual([]);
    expect(dock().tagName).toBe('NAV');
    expect(dockAdd()).toBeTruthy();
  });

  test('marks the open project, also for screen readers, and nothing else', async () => {
    fakeServer({ projects: [ALPHA, BETA, GAMMA] });

    await openAt('/projects/2');

    expect(dockNames()).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(current()).toEqual(['Beta']);
    expect(within(dock()).getAllByRole('link', { current: 'page' })).toHaveLength(1);
  });

  describe('the active project on the overview', () => {
    // The dock shows the project of the overview's active sheet in orange: data-active, never aria-current.
    const active = () =>
      within(dock())
        .queryAllByRole('link')
        .filter((link) => link.getAttribute('data-active') === 'true')
        .map((link) => link.textContent);

    test('is the first project when none was opened, and has no aria-current', async () => {
      fakeServer({ projects: [ALPHA, BETA, GAMMA] });

      await openAt('/');

      expect(active()).toEqual(['Gamma']);
      expect(current()).toEqual([]);
    });

    test('is the project opened last, the same one as the sheet', async () => {
      localStorage.setItem(LAST_PROJECT_KEY, '1');
      fakeServer({ projects: [ALPHA, BETA, GAMMA] });

      await openAt('/');

      expect(active()).toEqual(['Alpha']);
      expect(within(overviewList()).getAllByRole('listitem').filter((item) => item.dataset.active === 'true')).toHaveLength(1);
      expect(rowLink('Alpha').closest('li')!.dataset.active).toBe('true');
      expect(current()).toEqual([]);
    });

    test('is none while the create form is open, and the sheet comes back when it closes', async () => {
      fakeServer({ projects: [ALPHA, BETA] });
      await openAt('/');

      await openProjectForm();
      expect(active()).toEqual([]);

      await activate(screen.getByRole('button', { name: 'Close' }));
      expect(active()).toEqual(['Beta']);
    });

    test('is not marked on a project page, where aria-current marks the open project', async () => {
      fakeServer({ projects: [ALPHA, BETA] });

      await openAt('/projects/1');

      expect(active()).toEqual([]);
      expect(current()).toEqual(['Alpha']);
    });
  });

  test('opens a project at its own address, moves the mark, and the browser Back returns', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');

    await activate(dockLink('Alpha'));
    expect(location.pathname).toBe('/projects/1');
    expect(screen.getByRole('heading', { level: 2, name: 'Alpha' })).toBeTruthy();
    expect(current()).toEqual(['Alpha']);

    await activate(dockLink('Beta'));
    expect(location.pathname).toBe('/projects/2');
    expect(current()).toEqual(['Beta']);

    await act(async () => history.back());
    await waitFor(() => expect(location.pathname).toBe('/projects/1'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Alpha' })).toBeTruthy());
    expect(current()).toEqual(['Alpha']);
  });

  test('adds no history entry for the address that is already open', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/projects/1');
    const entries = history.length;

    await activate(dockLink('Alpha'));

    expect(history.length).toBe(entries);
    expect(location.pathname).toBe('/projects/1');
  });

  test('never scrolls the page to keep the open project in view', async () => {
    const scroll = spyOnScrollIntoView();
    fakeServer({ projects: [ALPHA, BETA, GAMMA] });

    await openAt('/projects/1');
    await activate(dockLink('Gamma'));

    expect(scroll).not.toHaveBeenCalled();
  });

  test('brings the open project into view by scrolling the dock list itself', async () => {
    // jsdom has no layout: give the dock list a narrow window and the open link a place beyond it.
    const rect = (left: number, width: number) =>
      ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.tagName === 'UL') return rect(0, 300);
      return this.getAttribute('aria-current') === 'page' ? rect(900, 100) : rect(0, 0);
    });
    Object.defineProperty(HTMLUListElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
    fakeServer({ projects: [ALPHA, BETA, GAMMA] });

    await openAt('/projects/1');

    const list = within(dock()).getByRole('list') as HTMLUListElement;
    expect(list.scrollLeft).toBe(708);
    delete (HTMLUListElement.prototype as { clientWidth?: number }).clientWidth;
  });

  test('shows a created, a renamed and a deleted project at once', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/');

    await openProjectForm();
    await createProjectNamed('Delta');
    expect(dockNames()).toEqual(['Delta', 'Beta', 'Alpha']);

    await chooseFromMenu('Alpha', 'Rename');
    const field = screen.getByLabelText('New name for Alpha') as HTMLInputElement;
    type(field, 'Omega');
    await submitForm(field);
    expect(dockNames()).toEqual(['Delta', 'Beta', 'Omega']);

    await chooseFromMenu('Beta', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));
    expect(dockNames()).toEqual(['Delta', 'Omega']);
  });

  test('shows a project that turned out not to exist as gone from the dock, from any page', async () => {
    fakeServer({ projects: [ALPHA, BETA] }, (call) => (call.method === 'POST' ? errorBody(404, 'not_found') : undefined));
    await openAt('/projects/1');
    await openIssueForm();

    await createIssueTitled('Lost');

    expect(screen.getByText('This project no longer exists.')).toBeTruthy();
    expect(dockNames()).toEqual(['Beta']);
  });

  test('shows the full name to screen readers, and up to 200 characters without spaces, as text', async () => {
    const long = 'w'.repeat(200);
    fakeServer({ projects: [{ id: 1, name: long }] });

    await openAt('/');

    const link = dockLink(long);
    expect(link.textContent).toBe(long);
    expect(link.getAttribute('aria-label')).toBeNull();
  });

  test('shows markup in a name as its characters', async () => {
    const markup = '<img src=x onerror=alert(1)>';
    fakeServer({ projects: [{ id: 1, name: markup }] });

    await openAt('/');

    expect(dockNames()).toEqual([markup]);
    expect(dock().querySelector('img')).toBeNull();
    expect(document.querySelector('script')).toBeNull();
  });
});

describe('AC-8 the plus button', () => {
  test('opens the overview at / with the form active and its field focused, and Back returns to the project', async () => {
    fakeServer({ projects: [ALPHA, BETA] });
    await openAt('/projects/1');

    await activate(dockAdd());

    expect(location.pathname).toBe('/');
    expect(screen.getByRole('form', { name: 'New project' })).toBeTruthy();
    expect(document.activeElement).toBe(projectNameField());
    expect(document.activeElement).not.toBe(rowLink('Alpha'));

    await act(async () => history.back());
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Alpha' })).toBeTruthy());
    expect(location.pathname).toBe('/projects/1');
  });

  test('opens the form on the overview, or focuses the open field and keeps its text', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');

    await activate(dockAdd());
    expect(document.activeElement).toBe(projectNameField());
    type(projectNameField(), 'Half');
    screen.getByRole('button', { name: 'Close' }).focus();
    await activate(dockAdd());

    expect(screen.getAllByLabelText('Project name')).toHaveLength(1);
    expect(projectNameField().value).toBe('Half');
    expect(document.activeElement).toBe(projectNameField());
  });

  test.each([
    ['empty', {}, () => undefined],
    ['loading', {}, () => new Promise<Response>(() => {})],
    ['failed', {}, () => errorBody(503, 'unavailable')],
  ])('works the same while the list is %s', async (_state, seed, answer) => {
    fakeServer(seed, (call) => (call.url === '/api/projects' && call.method === 'GET' ? answer() : undefined));
    history.replaceState(null, '', '/projects/5');
    render(<App />);

    // Not `activate`: it waits for the list, which one of these cases never answers.
    await act(async () => {
      fireEvent.click(dockAdd());
    });

    expect(location.pathname).toBe('/');
    expect(document.activeElement).toBe(projectNameField());
  });

  test('does nothing, and nothing else does, while a rename or a delete is pending on the overview', async () => {
    const request = held();
    fakeServer({ projects: [ALPHA, BETA] }, (call) => (call.method === 'PATCH' ? request.response : undefined));
    await openAt('/');
    await chooseFromMenu('Alpha', 'Rename');
    const field = screen.getByLabelText('New name for Alpha') as HTMLInputElement;
    type(field, 'Omega');
    await submitForm(field);

    await activate(dockAdd());
    await activate(newProjectButton());

    expect(screen.queryByRole('form', { name: 'New project' })).toBeNull();
    await request.finish(json(200, { project: { id: 1, name: 'Omega' } }));
    await activate(dockAdd());
    expect(screen.getByRole('form', { name: 'New project' })).toBeTruthy();
  });

  test('does nothing while a delete is pending', async () => {
    const request = held();
    fakeServer({ projects: [ALPHA] }, (call) => (call.method === 'DELETE' ? request.response : undefined));
    await openAt('/');
    await chooseFromMenu('Alpha', 'Delete');
    await activate(screen.getByRole('button', { name: 'Delete' }));

    await activate(dockAdd());
    await activate(newProjectButton());
    expect(await escapeDialog(screen.getByRole('dialog') as HTMLDialogElement)).toBe(false);

    expect(screen.queryByRole('form', { name: 'New project' })).toBeNull();
    await request.finish(new Response(null, { status: 204 }));
  });
});

describe('AC-8 when the projects cannot be loaded', () => {
  test('says "Projects unavailable" in the dock and keeps an open project page usable', async () => {
    fakeServer({ projects: [ALPHA] }, (call) => (call.url === '/api/projects' && call.method === 'GET' ? errorBody(503, 'unavailable') : undefined));

    await openAt('/projects/1');

    expect(within(dock()).getByText('Projects unavailable')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Alpha' })).toBeTruthy();
    expect(dockNames()).toEqual(['Alpha']);
    expect(current()).toEqual(['Alpha']);
    await openIssueForm();
    await createIssueTitled('Still works');
    expect(screen.getByRole('list', { name: 'Issues' })).toBeTruthy();
    expect(within(dock()).getByText('Projects unavailable')).toBeTruthy();
    expect(document.body.textContent).not.toContain('server text');
  });

  test('says nothing of it while the list is loading or after it loaded', async () => {
    fakeServer({ projects: [ALPHA] });
    await openAt('/');
    expect(within(dock()).queryByText('Projects unavailable')).toBeNull();
  });
});

describe('AC-8 focus moves in the same commit as the content it goes to', () => {
  const GONE = 'This project no longer exists.';

  test.each([
    ['a missing project page', '/projects/7', () => screen.getByText(GONE), () => screen.queryByText(GONE)],
    [
      'a loaded project page',
      '/projects/1',
      () => screen.getByRole('heading', { level: 2, name: 'Alpha' }),
      () => screen.queryByRole('heading', { level: 2, name: 'Alpha' }),
    ],
  ])('%s has the focus on its message or heading when that first appears', async (_name, path, target, shown) => {
    fakeServer({ projects: [ALPHA] });
    let focusWhenShown: Element | null | undefined;
    const observer = new MutationObserver(() => {
      if (focusWhenShown === undefined && shown()) focusWhenShown = document.activeElement;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    try {
      await openAt(path);
    } finally {
      observer.disconnect();
    }

    expect(focusWhenShown).toBe(target());
  });
});
