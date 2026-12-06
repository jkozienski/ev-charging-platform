import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { usePreferences } from '../../app/Preferences';
import { IconButton } from '../../components/ui/Button';
import { useRequest } from '../../hooks/useRequest';
import { demoMode, workspaceServices } from '../../services/workspace';
import { CreateReservationDialog } from './CreateReservationDialog';
import type { BookingDefaults, BookingRequest, Reservation, Schedule } from './models';
import { ReservationContext } from './useReservations';

export function ReservationProvider({ children }: { children: ReactNode }) {
  const { t } = usePreferences();
  const [now, setNow] = useState(Date.now);
  const [revision, setRevision] = useState(0);
  const initial = useRequest(workspaceServices.reservations.loadSchedule, revision);
  const [updated, setUpdated] = useState<Schedule>();
  const [notice, setNotice] = useState<{ id: string; action: 'created' | 'cancelled' }>();
  const [booking, setBooking] = useState<{
    key: number;
    open: boolean;
    defaults: BookingDefaults;
  }>();
  const schedule = demoMode ? (updated ?? initial.data) : (initial.data ?? updated);
  const refreshing = !demoMode && !initial.data && !initial.error;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function retry() {
    setUpdated(schedule);
    setRevision((value) => value + 1);
  }

  function applyChange(
    id: string,
    action: 'created' | 'cancelled',
    reservation?: Reservation,
    snapshot?: Schedule,
  ) {
    setUpdated((previous) => {
      if (snapshot) return snapshot;
      const base = initial.data ?? previous;
      if (!base) return undefined;
      if (reservation) {
        return {
          ...base,
          reservations: [...base.reservations.filter((entry) => entry.id !== id), reservation],
        };
      }
      return {
        ...base,
        reservations: base.reservations.map((entry) =>
          entry.id === id ? { ...entry, cancelled: true } : entry,
        ),
      };
    });
    if (!demoMode) setRevision((value) => value + 1);
    setNotice({ id, action });
  }

  function closeBooking() {
    setBooking((current) => current && { ...current, open: false });
  }

  async function createBooking(request: BookingRequest) {
    const result = await workspaceServices.reservations.createBooking(request);
    applyChange(result.reservation.id, 'created', result.reservation, result.schedule);
    closeBooking();
  }

  async function cancelBooking(id: string) {
    const result = await workspaceServices.reservations.cancelBooking(id);
    applyChange(id, 'cancelled', result.reservation, result.schedule);
  }

  const noticeText =
    notice &&
    t(
      notice.action === 'created'
        ? demoMode
          ? 'Demo reservation {id} created.'
          : 'Reservation {id} created.'
        : demoMode
          ? 'Demo reservation {id} cancelled.'
          : 'Reservation {id} cancelled.',
      { id: notice.id },
    );

  return (
    <ReservationContext.Provider
      value={{
        now,
        schedule,
        refreshing,
        error: initial.error,
        retry,
        openBooking: (defaults = {}) =>
          setBooking((current) => ({ key: (current?.key ?? 0) + 1, open: true, defaults })),
        cancelBooking,
      }}
    >
      {children}
      {booking && (
        <CreateReservationDialog
          key={booking.key}
          open={booking.open}
          now={now}
          schedule={schedule}
          refreshing={refreshing}
          defaults={booking.defaults}
          error={initial.error}
          retry={retry}
          onClose={closeBooking}
          onCreate={createBooking}
        />
      )}
      <div className="workspace-notice" role="status">
        {noticeText && (
          <div className="workspace-notice__message">
            {noticeText}
            <IconButton
              icon={X}
              label={t('Dismiss message')}
              onClick={() => setNotice(undefined)}
            />
          </div>
        )}
      </div>
    </ReservationContext.Provider>
  );
}
