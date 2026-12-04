import { useEffect, useState } from 'react';
import { Outlet, matchPath, useLocation } from 'react-router-dom';
import { appName, workspacePages } from '../../app/routes';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { GlobalHeader } from './GlobalHeader';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [reservationOpen, setReservationOpen] = useState(false);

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
        onCreateReservation={() => setReservationOpen(true)}
      />
      <div className="workspace">
        <Sidebar open={sidebarOpen} />
        <main className="workspace__main" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      <Dialog
        title="Create reservation"
        closeLabel="Close dialog"
        open={reservationOpen}
        onClose={() => setReservationOpen(false)}
        footer={<Button onClick={() => setReservationOpen(false)}>Cancel</Button>}
      >
        <p>Reservation booking is under development.</p>
      </Dialog>
    </div>
  );
}
