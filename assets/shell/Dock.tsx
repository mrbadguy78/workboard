import { useEffect, useRef } from 'react';
import type { ListedProject } from '../projects/api';
import { projectPath, RouteLink, type Navigate } from '../projects/routing';
import type { ListPhase } from '../projects/useProjects';
import { PlusIcon, ProjectIcon } from './icons';

type Props = {
  projects: ListedProject[];
  phase: ListPhase;
  /** The open project, on a project page. */
  openId: number | null;
  /** On the overview, the project of the active sheet: shown in orange, not marked as the current page. */
  activeId: number | null;
  navigate: Navigate;
  onAdd: () => void;
  /** While the page saves: the links and the "+" do nothing. */
  disabled: boolean;
};

/** The floating dock: every project, newest first, and the "+" that starts a new one. */
export function Dock({ projects, phase, openId, activeId, navigate, onAdd, disabled }: Props) {
  const list = useRef<HTMLUListElement>(null);

  // Keep the open project in view by scrolling the dock's own list, never the page.
  useEffect(() => {
    const strip = list.current;
    const link = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !link) return;
    const where = strip.getBoundingClientRect();
    const at = link.getBoundingClientRect();
    const start = at.left - where.left + strip.scrollLeft;
    const end = start + at.width;
    if (start < strip.scrollLeft) strip.scrollLeft = Math.max(0, start - 8);
    else if (end > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = end - strip.clientWidth + 8;
  }, [openId, projects]);

  return (
    <>
      <div className="fade" aria-hidden="true" />
      <nav className="dock" aria-label="Projects">
        {phase === 'failed' && <span className="dock-note">Projects unavailable</span>}
        {projects.length > 0 && (
          <ul ref={list}>
            {projects.map((project) => (
              <li key={project.id}>
                <RouteLink
                  to={projectPath(project.id)}
                  title={project.name}
                  current={project.id === openId}
                  active={project.id === activeId}
                  disabled={disabled}
                  navigate={navigate}
                >
                  <ProjectIcon id={project.id} />
                  <span>{project.name}</span>
                </RouteLink>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="add" aria-label="New project" title="New project" aria-disabled={disabled || undefined} onClick={onAdd}>
          <PlusIcon />
        </button>
      </nav>
    </>
  );
}
