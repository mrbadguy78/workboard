import { type MouseEvent, type ReactNode } from 'react';

export type Navigate = (path: string) => void;

export const projectPath = (id: number) => `/projects/${id}`;

export const projectLinkId = (id: number | string) => `open-project-${id}`;

/** The segment of a project page's address, or null for every other path. */
export function projectSegment(path: string): string | null {
  return /^\/projects\/([^/]+)$/.exec(path)?.[1] ?? null;
}

type Props = { id?: string; to: string; navigate: Navigate; children: ReactNode };

/** A real link that changes the page in place on a plain primary click. */
export function RouteLink({ id, to, navigate, children }: Props) {
  function open(event: MouseEvent<HTMLAnchorElement>) {
    // Anything else, such as opening in a new tab, is the browser's.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }

  return (
    <a id={id} href={to} onClick={open}>
      {children}
    </a>
  );
}
