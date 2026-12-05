import { useEffect, useState } from 'react';
import { Outlet, matchPath, useLocation } from 'react-router-dom';
import { appName, workspacePages } from '../../app/routes';
import { ReservationProvider } from '../../features/reservations/ReservationProvider';
import { useReservations } from '../../features/reservations/useReservations';
import { GlobalHeader } from './GlobalHeader';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  return (
    <ReservationProvider>
      <WorkspaceLayout />
    </ReservationProvider>
  );
}

function WorkspaceLayout() {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { openBooking } = useReservations();

  const page = workspacePages.find(({ path }) => matchPath(path, pathname));
  const label = page?.label ?? 'Page not found';
  const title = page?.title ?? label;

  useEffect(() => {
    document.title = `${title} — ${appName}`;
  }, [title]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <GlobalHeader
        group={page?.group}
        page={label}
        sidebarOpen={sidebarOpen}
        onSidebarToggle={() => setSidebarOpen((open) => !open)}
        onCreateReservation={() => openBooking()}
      />
      <p className="mobile-demo-label metadata">Demo data</p>
      <div className="workspace">
        <Sidebar open={sidebarOpen} />
        <main className="workspace__main" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
