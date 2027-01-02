import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './app.css';
import { ProjectPage } from './projects/ProjectPage';
import { ProjectsPanel } from './projects/ProjectsPanel';
import { projectSegment, type Guard, type Navigate } from './projects/routing';
import { activeProjectId, useProjects } from './projects/useProjects';
import { Dock } from './shell/Dock';
import { Header } from './shell/Header';
import { Toast, type ToastMessage } from './shell/Toast';

type Location = {
  path: string;
  // The project whose page was shown before this one, for the list's focus.
  left: string | null;
  // A request to open the overview's create form: a number that grows with each request, zero for none.
  create: number;
};

const IDENTIFIER = /^[0-9]{1,10}$/;

export function App() {
  const [location, setLocation] = useState<Location>({ path: window.location.pathname, left: null, create: 0 });
  const requests = useRef(0);
  const [formOpen, setFormOpen] = useState(false);
  // While the project page saves, and what it wants asked before it is left.
  const [saving, setSaving] = useState(false);
  const leaveGuard = useRef<Guard | null>(null);
  const store = useProjects();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toasts = useRef(0);

  function show(path: string, create = false) {
    setLocation((previous) => ({
      path,
      left: projectSegment(previous.path),
      create: create ? ++requests.current : 0,
    }));
  }

  useEffect(() => {
    const onPopState = () => show(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Opening the page that is already open changes nothing: no history entry either.
  const navigate: Navigate = (path, options) => {
    if (path === window.location.pathname && !options?.create) return;
    const leave = () => {
      if (path !== window.location.pathname) window.history.pushState(null, '', path);
      show(path, options?.create);
    };
    if (leaveGuard.current) leaveGuard.current(leave);
    else leave();
  };

  // A toast is about the page it appeared on: another page starts without one.
  useLayoutEffect(() => {
    setToast(null);
  }, [location.path]);

  /** Confirms a success. A request that finishes after its page was left says nothing. */
  function showToast(text: string) {
    if (window.location.pathname === location.path) setToast({ id: ++toasts.current, text });
  }

  const segment = projectSegment(location.path);
  const onOverview = segment === null;

  // The list is asked for at the start, and again at each later visit to the overview.
  const visited = useRef<boolean | null>(null);
  useEffect(() => {
    if (visited.current === null || (onOverview && !visited.current)) store.load();
    visited.current = onOverview;
  }, [onOverview]);

  function addProject() {
    if (onOverview) show(location.path, true);
    else navigate('/', { create: true });
  }

  return (
    <>
      <Header navigate={navigate} disabled={saving} />
      <main>
        {onOverview ? (
          <ProjectsPanel
            navigate={navigate}
            store={store}
            returnTo={location.left}
            createRequest={location.create}
            onFormOpen={setFormOpen}
            onSuccess={showToast}
          />
        ) : (
          <ProjectPage
            key={segment}
            segment={segment}
            navigate={navigate}
            store={store}
            leaveGuard={leaveGuard}
            onSaving={setSaving}
            onSuccess={showToast}
          />
        )}
      </main>
      <Toast message={toast} />
      <Dock
        projects={store.projects}
        phase={store.phase}
        activeId={onOverview && !formOpen ? activeProjectId(store.projects, store.lastOpened) : null}
        openId={!onOverview && IDENTIFIER.test(segment) ? Number(segment) : null}
        navigate={navigate}
        onAdd={addProject}
        disabled={saving}
      />
    </>
  );
}
