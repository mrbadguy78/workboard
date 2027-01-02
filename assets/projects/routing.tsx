import { type MouseEvent, type ReactNode } from 'react';

/** Opens a page in place. `create` asks the overview to open its create form. */
export type Navigate = (path: string, options?: { create?: boolean }) => void;

/** Asked before the page is left: it calls `leave` now, later, or not at all. */
export type Guard = (leave: () => void) => void;

export const projectPath = (id: number) => `/projects/${id}`;

export const projectLinkId = (id: number | string) => `open-project-${id}`;

/** The segment of a project page's address, or null for every other path. */
export function projectSegment(path: string): string | null {
  return /^\/projects\/([^/]+)$/.exec(path)?.[1] ?? null;
}

type Props = {
  id?: string;
  className?: string;
  title?: string;
  current?: boolean;
  active?: boolean;
  /** Following it does nothing for now. It keeps the focus and stays a link. */
  disabled?: boolean;
  to: string;
  navigate: Navigate;
  children: ReactNode;
};

/** A real link that changes the page in place on a plain primary click. */
export function RouteLink({ id, className, title, current, active, disabled, to, navigate, children }: Props) {
  function open(event: MouseEvent<HTMLAnchorElement>) {
    // Anything else, such as opening in a new tab, is the browser's.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }

  return (
    <a id={id} className={className} title={title} aria-current={current ? 'page' : undefined} data-active={active ? 'true' : undefined} aria-disabled={disabled || undefined} href={to} onClick={open}>
      {children}
    </a>
  );
}
