import { useEffect, useState } from 'react';
import { Outlet, matchPath, useLocation } from 'react-router-dom';
import { usePreferences } from '../../app/Preferences';
import { appName, workspacePages } from '../../app/routes';
import { EnergyProvider } from '../../features/energy/EnergyProvider';
import { ReservationProvider } from '../../features/reservations/ReservationProvider';
import { useReservations } from '../../features/reservations/useReservations';
import { DataError } from '../ui/DataState';
import { GlobalHeader } from './GlobalHeader';
import { EnergyStatus } from './EnergyStatus';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  return (
    <ReservationProvider>
      <EnergyProvider>
        <WorkspaceLayout />
      </EnergyProvider>
    </ReservationProvider>
  );
}

const compactScreen = '(max-width: 47.99rem)';

function WorkspaceLayout() {
  const { t } = usePreferences();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia(compactScreen).matches);
  const { openBooking, schedule, error, retry } = useReservations();

  const page = workspacePages.find(({ path }) => matchPath(path, pathname));
  const label = t(page?.label ?? 'Page not found');
  const title = page?.title ? t(page.title) : label;

  useEffect(() => {
    const media = window.matchMedia(compactScreen);
    const change = () => setSidebarOpen(!media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    document.title = `${title} — ${appName}`;
  }, [title]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t('Skip to main content')}
      </a>
      <GlobalHeader
        group={page?.group ? t(page.group) : undefined}
        page={label}
        sidebarOpen={sidebarOpen}
        onSidebarToggle={() => setSidebarOpen((open) => !open)}
        onCreateReservation={() => openBooking()}
      />
      <EnergyStatus mobile />
      <div className="workspace">
        <Sidebar
          open={sidebarOpen}
          onNavigate={() => {
            if (window.matchMedia(compactScreen).matches) {
              setSidebarOpen(false);
              document.getElementById('main-content')?.focus();
            }
          }}
        />
        <main className="workspace__main" id="main-content" tabIndex={-1}>
          {schedule && error && (
            <DataError error={error} fallback="Could not refresh the schedule." retry={retry} />
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
