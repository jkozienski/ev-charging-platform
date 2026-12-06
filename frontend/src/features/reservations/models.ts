import { instantMs } from '../../lib/time';
import type { Duration } from '../../lib/time';

export interface Period {
  start: string;
  end: string;
}

export interface Station {
  id: string;
  name: string;
  location: string;
  power: number;
  connector: 'CCS2' | 'Type 2';
  maintenance: Period | null;
}

export interface Reservation extends Period {
  id: string;
  stationId: string;
  duration: Duration;
  clean: number | null;
  owner: 'self' | 'other';
  cancelled: boolean;
}

export interface BookingRequest {
  stationId: string;
  start: string;
  duration: Duration;
}

export type BookingDefaults = Partial<BookingRequest>;
export type Availability = 'available' | 'occupied' | 'unavailable';
export type ReservationStatus = 'upcoming' | 'in-progress' | 'completed' | 'cancelled';

export interface Schedule {
  stations: readonly Station[];
  reservations: readonly Reservation[];
}

export function overlaps(first: Period, second: Period) {
  return (
    instantMs(first.start) < instantMs(second.end) && instantMs(second.start) < instantMs(first.end)
  );
}

export function contains(period: Period, ms: number) {
  return instantMs(period.start) <= ms && ms < instantMs(period.end);
}

export function availabilityForPeriod(
  station: Station,
  reservations: readonly Reservation[],
  period: Period,
): Availability {
  if (station.maintenance && overlaps(station.maintenance, period)) return 'unavailable';
  return reservations.some(
    (reservation) =>
      reservation.stationId === station.id &&
      !reservation.cancelled &&
      overlaps(reservation, period),
  )
    ? 'occupied'
    : 'available';
}

export function availabilityNow(
  station: Station,
  reservations: readonly Reservation[],
  now: number,
): Availability {
  if (station.maintenance && contains(station.maintenance, now)) return 'unavailable';
  return reservations.some(
    (reservation) =>
      reservation.stationId === station.id && !reservation.cancelled && contains(reservation, now),
  )
    ? 'occupied'
    : 'available';
}

export function reservationStatus(reservation: Reservation, now: number): ReservationStatus {
  if (reservation.cancelled) return 'cancelled';
  if (instantMs(reservation.start) > now) return 'upcoming';
  return contains(reservation, now) ? 'in-progress' : 'completed';
}
