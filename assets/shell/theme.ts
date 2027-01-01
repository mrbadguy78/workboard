import { useLayoutEffect, useState } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

// The same key and rule as the static script in templates/base.html.twig.
const KEY = 'workboard.theme';
const DARK = '(prefers-color-scheme: dark)';

/** The stored choice. Anything but one of the three words, and a storage that throws, is the system's. */
function readChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function storeChoice(choice: ThemeChoice) {
  try {
    window.localStorage.setItem(KEY, choice);
  } catch {
    // Blocked storage: the choice still applies until the page closes.
  }
}

function darkQuery(): MediaQueryList | null {
  try {
    return typeof window.matchMedia === 'function' ? window.matchMedia(DARK) : null;
  } catch {
    return null;
  }
}

function resolve(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return darkQuery()?.matches ? 'dark' : 'light';
}

/** The theme choice: applied to the html element at once, stored, and for "system" following the operating system. */
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readChoice);

  useLayoutEffect(() => {
    const apply = () => document.documentElement.setAttribute('data-theme', resolve(choice));
    apply();
    if (choice !== 'system') return;
    const query = darkQuery();
    query?.addEventListener('change', apply);
    return () => query?.removeEventListener('change', apply);
  }, [choice]);

  function choose(next: ThemeChoice) {
    storeChoice(next);
    setChoice(next);
  }

  return { choice, choose };
}
