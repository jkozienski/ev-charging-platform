import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { PageHeader } from '../components/ui/PageHeader';
import { ChargingPlanner } from '../features/charging-planner/ChargingPlanner';
import { ChargingStations } from '../features/charging-stations/ChargingStations';
import { EnergyMix } from '../features/energy/EnergyMix';
import { ReservationCalendar } from '../features/reservation-calendar/ReservationCalendar';
import { MyReservations } from '../features/reservations/MyReservations';
import { overviewPath, paths } from './routes';

function Placeholder({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <p className="page-placeholder">This page is under development.</p>
    </>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to={overviewPath} replace />} />
        <Route path={overviewPath} element={<Placeholder title="Energy Overview" />} />
        <Route path={paths.mix} element={<EnergyMix />} />
        <Route path={paths.planner} element={<ChargingPlanner />} />
        <Route path={paths.stations} element={<ChargingStations />} />
        <Route path={paths.reservations} element={<MyReservations />} />
        <Route path={paths.calendar} element={<ReservationCalendar />} />
        <Route path={paths.settings} element={<Placeholder title="Settings" />} />
        <Route
          path="*"
          element={
            <>
              <PageHeader title="Page not found" />
              <p>
                <Link to={overviewPath}>Return to Overview</Link>
              </p>
            </>
          }
        />
      </Route>
    </Routes>
  );
}
