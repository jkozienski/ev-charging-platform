import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { IconButton } from '../../components/ui/Button';
import { useRequest } from '../../hooks/useRequest';
import { workspaceServices } from '../../services/workspace';
import type { ReservationChange } from '../../services/contracts';
import { CreateReservationDialog } from './CreateReservationDialog';
import type { BookingDefaults, BookingRequest, Schedule } from './models';
import { ReservationContext } from './useReservations';

export function ReservationProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(Date.now);
  const initial = useRequest(workspaceServices.reservations.loadSchedule);
  const [updated, setUpdated] = useState<Schedule>();
  const [notice, setNotice] = useState('');
  const [booking, setBooking] = useState<{
    key: number;
    open: boolean;
    defaults: BookingDefaults;
  }>();
  const schedule = updated ?? initial.data;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function applyChange(change: ReservationChange, action: 'created' | 'cancelled') {
    setUpdated(change.schedule);
    setNotice(`Demo reservation ${change.reservation.id} ${action}.`);
  }

  function closeBooking() {
    setBooking((current) => current && { ...current, open: false });
  }

  async function createBooking(request: BookingRequest) {
    const result = await workspaceServices.reservations.createBooking(request);
    applyChange(result, 'created');
    closeBooking();
  }

  async function cancelBooking(id: string) {
    const result = await workspaceServices.reservations.cancelBooking(id);
    applyChange(result, 'cancelled');
  }

  return (
    <ReservationContext.Provider
      value={{
        now,
        schedule,
        failed: Boolean(initial.error),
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
          defaults={booking.defaults}
          onClose={closeBooking}
          onCreate={createBooking}
        />
      )}
      <div className="workspace-notice" role="status">
        {notice && (
          <div className="workspace-notice__message">
            {notice}
            <IconButton icon={X} label="Dismiss message" onClick={() => setNotice('')} />
          </div>
        )}
      </div>
    </ReservationContext.Provider>
  );
}
