import { createContext, useContext } from 'react';
import type { BookingDefaults, Schedule } from './models';

interface ReservationWorkspace {
  now: number;
  schedule: Schedule | undefined;
  refreshing: boolean;
  error?: Error;
  retry: () => void;
  openBooking: (defaults?: BookingDefaults) => void;
  cancelBooking: (id: string) => Promise<void>;
}

export const ReservationContext = createContext<ReservationWorkspace | null>(null);

export function useReservations() {
  const context = useContext(ReservationContext);
  if (!context) throw new Error('Reservation workspace is missing.');
  return context;
}
