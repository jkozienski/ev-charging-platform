import { Temporal } from '@js-temporal/polyfill';
import { ReservationError } from '../errors/reservation-error.ts';
import { isChargingDuration } from '../types/charging-duration.ts';
import type { Booking, BookingPeriod, ReservationScope } from '../types/reservation.ts';
import { hourMs } from '../utils/london-time.ts';

const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const stationId = /^[a-z0-9][a-z0-9_-]*$/i;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function invalid(): never {
  throw new ReservationError('invalid');
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readInstant(value: unknown, onInvalid = invalid): number {
  if (typeof value !== 'string' || !timestamp.test(value)) return onInvalid();
  try {
    return Temporal.Instant.from(value).epochMilliseconds;
  } catch {
    return onInvalid();
  }
}

export function parseBooking(body: unknown): Booking {
  if (!record(body) || Object.keys(body).length !== 3) invalid();
  const { stationId: id, start, duration } = body;
  if (
    typeof id !== 'string' ||
    !stationId.test(id) ||
    typeof duration !== 'number' ||
    !isChargingDuration(duration)
  )
    invalid();
  const from = readInstant(start);
  return { stationId: id, start: from, end: from + duration * hourMs, duration };
}

export function parseAvailability(id: string, query: Record<string, unknown>): BookingPeriod {
  if (!stationId.test(id) || Object.keys(query).length !== 2) invalid();
  const start = readInstant(query.start);
  const end = readInstant(query.end);
  if (!isChargingDuration((end - start) / hourMs)) invalid();
  return { stationId: id, start, end };
}

export function parseScope(query: Record<string, unknown>): ReservationScope {
  if (Object.keys(query).length === 0) return 'mine';
  if (Object.keys(query).length === 1 && (query.scope === 'mine' || query.scope === 'schedule'))
    return query.scope;
  return invalid();
}

export function parseCancellation(id: string, body: unknown): string {
  if (!uuid.test(id) || !record(body) || Object.keys(body).length !== 1 || body.cancelled !== true)
    invalid();
  return id;
}
