import { useCallback, useRef, useState } from 'react';
import { listProjects, type ListedProject, type Project } from './api';

export type ListPhase = 'loading' | 'ready' | 'failed';

export type ProjectStore = {
  projects: ListedProject[];
  phase: ListPhase;
  /** Asks the server for the list again. Only the newest request counts. */
  load: () => void;
  /** A project was created: first in the list, with no issues. */
  add: (project: Project) => void;
  /** A project was renamed: its name changes, its count stays. */
  rename: (project: Project) => void;
  /** A project page loaded: the project is listed with its name and its count of issues. */
  open: (project: Project, issueCount: number) => void;
  /** The count is set, never incremented. The name stays. */
  setCount: (id: number, issueCount: number) => void;
  /** The project was deleted, here or elsewhere. */
  remove: (id: number) => void;
};

type Change = { at: number; gone: boolean };

/**
 * The answer of a list request over what the page changed meanwhile: a change made
 * after the request started wins for its project.
 */
function merge(current: ListedProject[], listed: ListedProject[], started: number, changes: Map<number, Change>) {
  const newer = (id: number) => {
    const change = changes.get(id);
    return change && change.at > started ? change : undefined;
  };
  const known = new Map(current.map((project) => [project.id, project]));
  const fromServer = listed.flatMap((project) => {
    const change = newer(project.id);
    if (change?.gone) return [];
    return [change ? (known.get(project.id) ?? project) : project];
  });
  const listedIds = new Set(listed.map((project) => project.id));
  const notListedYet = current.filter((project) => !listedIds.has(project.id) && newer(project.id));
  return [...notListedYet, ...fromServer];
}

/** The one list of projects that the overview, the project page and the dock share. */
export function useProjects(): ProjectStore {
  const [projects, setProjects] = useState<ListedProject[]>([]);
  const [phase, setPhase] = useState<ListPhase>('loading');
  const clock = useRef(0);
  const changes = useRef(new Map<number, Change>());
  const newest = useRef(0);
  const everLoaded = useRef(false);

  const touch = (id: number, gone = false) => {
    changes.current.set(id, { at: ++clock.current, gone });
  };

  const load = useCallback(() => {
    const request = ++newest.current;
    const started = clock.current;
    if (!everLoaded.current) setPhase('loading');
    void listProjects().then((result) => {
      if (request !== newest.current) return;
      if (result.kind === 'failed') {
        setPhase('failed');
        return;
      }
      everLoaded.current = true;
      setProjects((current) => merge(current, result.projects, started, changes.current));
      setPhase('ready');
    });
  }, []);

  const put = (project: ListedProject) => {
    touch(project.id);
    setProjects((current) => {
      if (current.some((other) => other.id === project.id)) {
        return current.map((other) => (other.id === project.id ? project : other));
      }
      // Newest first: a project goes before the first one with a smaller id.
      const before = current.findIndex((other) => other.id < project.id);
      return before < 0 ? [...current, project] : [...current.slice(0, before), project, ...current.slice(before)];
    });
  };

  return {
    projects,
    phase,
    load,
    add(project) {
      touch(project.id);
      setProjects((current) => [{ ...project, issueCount: 0 }, ...current.filter((other) => other.id !== project.id)]);
    },
    rename(project) {
      touch(project.id);
      setProjects((current) =>
        current.map((other) => (other.id === project.id ? { ...other, name: project.name } : other)),
      );
    },
    open(project, issueCount) {
      put({ id: project.id, name: project.name, issueCount });
    },
    setCount(id, issueCount) {
      touch(id);
      setProjects((current) => current.map((other) => (other.id === id ? { ...other, issueCount } : other)));
    },
    remove(id) {
      touch(id, true);
      setProjects((current) => current.filter((other) => other.id !== id));
    },
  };
}
