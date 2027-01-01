import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../App';
import baseTemplate from '../../templates/base.html.twig?raw';
import {
  LAST_PROJECT_KEY,
  THEME_KEY,
  activate,
  errorBody,
  fakeMatchMedia,
  fakeServer,
  openAt,
  reloadPage,
  resetBrowser,
} from './support';

const theme = () => document.documentElement.getAttribute('data-theme');
const themeButton = () => screen.getByRole('button', { name: 'Theme' }) as HTMLButtonElement;
const choice = (name: string) => screen.getByRole('menuitemradio', { name });
const checked = () =>
  screen
    .getAllByRole('menuitemradio')
    .filter((item) => item.getAttribute('aria-checked') === 'true')
    .map((item) => item.textContent);

async function pick(name: string) {
  await activate(themeButton());
  await activate(choice(name));
}

beforeEach(() => {
  fakeServer({ projects: [{ id: 1, name: 'Alpha' }] });
});

afterEach(resetBrowser);

describe('AC-2 header on every page and state', () => {
  test.each([
    ['the overview', '/', undefined],
    ['a project page', '/projects/1', undefined],
    ['a project that does not exist', '/projects/7', undefined],
    ['an address that is not a project', '/projects/abc', undefined],
  ])('shows the logo, the name and the theme control on %s', async (_what, path) => {
    await openAt(path);

    const heading = screen.getByRole('heading', { level: 1, name: 'Workboard' });
    const link = within(heading).getByRole('link', { name: 'Workboard' });
    expect(link.getAttribute('href')).toBe('/');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(themeButton()).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  test('shows the header while the list and the issues are loading, and when they fail', async () => {
    fakeServer({}, () => new Promise<Response>(() => {}));
    history.replaceState(null, '', '/projects/1');
    const view = render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Workboard' })).toBeTruthy();
    view.unmount();

    fakeServer({}, () => errorBody(503, 'unavailable'));
    await openAt('/projects/1');
    expect(screen.getByRole('heading', { level: 1, name: 'Workboard' })).toBeTruthy();
    expect(themeButton()).toBeTruthy();
  });

  test('opens the overview from the logo and the name, without a new history entry on the overview itself', async () => {
    await openAt('/projects/1');

    await activate(screen.getByRole('link', { name: 'Workboard' }));
    expect(location.pathname).toBe('/');

    const entries = history.length;
    await activate(screen.getByRole('link', { name: 'Workboard' }));
    expect(location.pathname).toBe('/');
    expect(history.length).toBe(entries);
  });
});

describe('AC-3 theme choice', () => {
  test('applies Light and Dark at once, marks the choice and keeps it after a reload', async () => {
    fakeMatchMedia(false);
    await openAt('/');
    expect(theme()).toBe('light');

    await pick('Dark');

    expect(theme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    await activate(themeButton());
    expect(checked()).toEqual(['Dark']);
    await activate(choice('Light'));
    expect(theme()).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');

    await pick('Dark');
    await reloadPage();
    expect(theme()).toBe('dark');
    await activate(themeButton());
    expect(checked()).toEqual(['Dark']);
  });

  test.each([
    ['nothing was ever chosen', null, true, 'dark'],
    ['nothing was ever chosen', null, false, 'light'],
    ['System is stored', 'system', true, 'dark'],
    ['System is stored', 'system', false, 'light'],
  ])('follows the operating system when %s (dark: %s)', async (_what, stored, dark, expected) => {
    if (stored) localStorage.setItem(THEME_KEY, stored);
    fakeMatchMedia(dark);

    await openAt('/');

    expect(theme()).toBe(expected);
    await activate(themeButton());
    expect(checked()).toEqual(['System']);
  });

  test('follows the operating system while open, for System only', async () => {
    const media = fakeMatchMedia(false);
    await openAt('/');

    await media.change(true);
    expect(theme()).toBe('dark');
    await media.change(false);
    expect(theme()).toBe('light');

    await pick('Light');
    await media.change(true);
    expect(theme()).toBe('light');

    await pick('System');
    expect(theme()).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('system');
  });

  test('stops listening to the operating system when the page goes', async () => {
    const media = fakeMatchMedia(false);
    await openAt('/');
    expect(media.listeners.size).toBeGreaterThan(0);

    cleanup();

    expect(media.listeners.size).toBe(0);
  });

  test.each([['blue'], [''], ['Dark'], ['__proto__'], ['dark '], ['{"theme":"dark"}']])(
    'uses System for the stored value %j, shows no error and keeps the menu working',
    async (stored) => {
      localStorage.setItem(THEME_KEY, stored);
      fakeMatchMedia(true);

      await openAt('/');

      expect(theme()).toBe('dark');
      expect(screen.queryByRole('alert')).toBeNull();
      await pick('Light');
      expect(theme()).toBe('light');
      expect(localStorage.getItem(THEME_KEY)).toBe('light');
    },
  );

  test('uses System and keeps the menu working when the storage throws', async () => {
    fakeMatchMedia(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    await openAt('/');

    expect(theme()).toBe('dark');
    await pick('Light');
    expect(theme()).toBe('light');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('stores nothing but the choice and the last opened project', async () => {
    await openAt('/projects/1');
    await pick('Dark');

    expect(Object.keys(localStorage).sort()).toEqual([LAST_PROJECT_KEY, THEME_KEY]);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('AC-3 the script in the head, before the first paint', () => {
  // The same table as the application's, run on the template's own script.
  const script = /<script>([\s\S]*?)<\/script>/.exec(baseTemplate)?.[1] ?? '';

  function run() {
    (0, eval)(script);
  }

  test('is static text in the head, before the stylesheet', () => {
    const head = baseTemplate.slice(0, baseTemplate.indexOf('</head>'));
    expect(script).not.toBe('');
    expect(script).not.toMatch(/\{\{|\{%/);
    expect(head.indexOf('<script>')).toBeGreaterThan(-1);
    expect(head.indexOf('<script>')).toBeLessThan(head.indexOf('rel="stylesheet"'));
  });

  test.each([
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['system', true, 'dark'],
    ['system', false, 'light'],
    [null, true, 'dark'],
    [null, false, 'light'],
    ['blue', true, 'dark'],
    ['', false, 'light'],
    ['__proto__', true, 'dark'],
  ])('stored %j, operating system dark %s gives %s', (stored, dark, expected) => {
    if (stored !== null) localStorage.setItem(THEME_KEY, stored);
    fakeMatchMedia(dark);

    run();

    expect(theme()).toBe(expected);
  });

  test('gives the same result as the application when the storage throws', () => {
    fakeMatchMedia(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    run();

    expect(theme()).toBe('dark');
  });

  test('does not fail when matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined);

    expect(run).not.toThrow();
    expect(theme()).toBe('light');
  });
});

describe('AC-11 menu by keyboard', () => {
  test('opens with focus on the checked item and moves with the arrow keys, Home and End', async () => {
    fakeMatchMedia(false);
    localStorage.setItem(THEME_KEY, 'dark');
    await openAt('/');

    await activate(themeButton());

    expect(themeButton().getAttribute('aria-haspopup')).toBe('menu');
    expect(themeButton().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('menu', { name: 'Theme' })).toBeTruthy();
    expect(document.activeElement).toBe(choice('Dark'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(choice('System'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(choice('Light'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(choice('System'));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(choice('Light'));
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(choice('System'));
  });

  test('Escape, Tab, a click outside and a choice close it, and the first two and the choice return the focus', async () => {
    fakeMatchMedia(false);
    await openAt('/');

    await activate(themeButton());
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(themeButton());
    expect(themeButton().getAttribute('aria-expanded')).not.toBe('true');

    await activate(themeButton());
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(themeButton());

    await activate(themeButton());
    await act(async () => {
      fireEvent.pointerDown(document.body);
    });
    expect(screen.queryByRole('menu')).toBeNull();

    await activate(themeButton());
    await activate(choice('Dark'));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(themeButton());
  });

  test('a second activation of the button closes the menu', async () => {
    await openAt('/');

    await activate(themeButton());
    await activate(themeButton());

    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(themeButton()));
  });
});
