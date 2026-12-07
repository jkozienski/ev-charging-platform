import { dayStart, endOfBooking, hourMs, instantMs } from '../../lib/time';
import type { WorkspaceServices } from '../contracts';
import { ApiError, createClient } from './client';
import {
  readAvailability,
  readDeparturePlan,
  readReservation,
  readReservations,
  readSnapshot,
  readStations,
  readWindows,
} from './payloads';

export function createRestServices(baseUrl: string, fetcher?: typeof fetch): WorkspaceServices {
  const request = createClient(baseUrl, fetcher);
  const loadStations = (signal?: AbortSignal) =>
    request('charging-stations', { signal }).then(readStations);

  return {
    forecasts: {
      async planDeparture(input, signal) {
        return readDeparturePlan(
          await request('charging-plans/recommendations', {
            method: 'POST',
            body: input,
            signal,
            credentials: 'omit',
          }),
          input,
        );
      },
      async getMix(firstDay, signal) {
        return readSnapshot(
          await request('energy-mix', { query: { startDate: firstDay }, signal }),
        );
      },
      async findWindows(range, duration, signal) {
        const windows = await request('charging-windows/optimal', {
          query: { startDate: range.startDay, endDate: range.endDay, duration: String(duration) },
          signal,
        })
          .then(readWindows)
          .catch((error: unknown) => {
            if (
              error instanceof ApiError &&
              error.status === 422 &&
              (!error.code || error.code === 'NO_CHARGING_WINDOW')
            )
              return [];
            throw error;
          });
        const start = dayStart(range.startDay);
        const end = dayStart(range.endDay);
        if (
          windows.some(
            (window) =>
              instantMs(window.start) < start ||
              instantMs(window.end) > end ||
              instantMs(window.end) - instantMs(window.start) !== duration * hourMs ||
              (window.duration !== undefined && window.duration !== duration) ||
              (window.rangeCoverage !== undefined &&
                (window.rangeCoverage.startDate !== range.startDay ||
                  window.rangeCoverage.endDate !== range.endDay)),
          )
        )
          throw new ApiError('payload');
        return windows;
      },
    },
    reservations: {
      loadStations,
      async loadSchedule(signal) {
        const [stations, reservations] = await Promise.all([
          loadStations(signal),
          request('reservations', {
            query: { scope: 'schedule' },
            signal,
            credentials: 'include',
          }).then(readReservations),
        ]);
        if (
          reservations.some(
            (reservation) => !stations.some((station) => station.id === reservation.stationId),
          )
        ) {
          throw new ApiError('payload');
        }
        return { stations, reservations };
      },
      async checkBooking(booking, signal) {
        return readAvailability(
          await request(`charging-stations/${encodeURIComponent(booking.stationId)}/availability`, {
            query: { start: booking.start, end: endOfBooking(booking.start, booking.duration) },
            signal,
          }),
        );
      },
      async createBooking(booking) {
        const created = readReservation(
          await request('reservations', { method: 'POST', body: booking, credentials: 'include' }),
        );
        if (
          created.cancelled ||
          created.owner !== 'self' ||
          created.stationId !== booking.stationId ||
          created.duration !== booking.duration ||
          instantMs(created.start) !== instantMs(booking.start)
        ) {
          throw new ApiError('payload');
        }
        return { reservation: created };
      },
      async cancelBooking(id) {
        const result = await request(`reservations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: { cancelled: true },
          credentials: 'include',
        });
        if (result === undefined) return {};
        const cancelled = readReservation(result);
        if (cancelled.id !== id || !cancelled.cancelled || cancelled.owner !== 'self')
          throw new ApiError('payload');
        return { reservation: cancelled };
      },
    },
  };
}
