import { useEffect, useState } from 'react';
import { ProjectPage } from './projects/ProjectPage';
import { ProjectsPanel } from './projects/ProjectsPanel';
import { projectSegment } from './projects/routing';

export function App() {
  // The project whose page was shown before this one, for the list's focus.
  const [location, setLocation] = useState<{ path: string; left: string | null }>({
    path: window.location.pathname,
    left: null,
  });

  function show(path: string) {
    setLocation((previous) => ({ path, left: projectSegment(previous.path) }));
  }

  useEffect(() => {
    const onPopState = () => show(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(path: string) {
    window.history.pushState(null, '', path);
    show(path);
  }

  const segment = projectSegment(location.path);

  return (
    <main>
      <h1>Workboard</h1>
      {segment === null ? (
        <ProjectsPanel navigate={navigate} returnTo={location.left} />
      ) : (
        <ProjectPage key={segment} segment={segment} navigate={navigate} />
      )}
    </main>
  );
}
