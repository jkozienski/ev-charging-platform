import { ForecastSourceError } from '../errors/forecast-error.ts';
import { ReservationError } from '../errors/reservation-error.ts';
import type { createReservationRepository } from '../repositories/reservations.ts';
import { cleanShare } from '../types/forecast.ts';
import type { ForecastInterval } from '../types/forecast.ts';
import type { Booking, BookingPeriod, ReservationScope } from '../types/reservation.ts';
import { forecastHorizon } from '../utils/london-time.ts';
import { hashSessionToken, issueSessionToken } from '../utils/reservation-session.ts';
import type { createForecastService } from './forecast.ts';

function estimateClean(
  intervals: readonly ForecastInterval[],
  { start, end }: Pick<BookingPeriod, 'start' | 'end'>,
): number | null {
  let covered = 0;
  let weighted = 0;
  for (const slot of intervals) {
    const overlap = Math.min(end, slot.end) - Math.max(start, slot.start);
    if (overlap <= 0) continue;
    covered += overlap;
    weighted += cleanShare(slot.mix) * overlap;
  }
  return covered === end - start ? Math.round((weighted / covered) * 100) / 100 : null;
}

export function createReservationService(
  repository: ReturnType<typeof createReservationRepository>,
  clock: () => number = Date.now,
  forecasts?: Pick<ReturnType<typeof createForecastService<ForecastInterval>>, 'getForecast'>,
) {
  function validateFuture(start: number, now: number) {
    if (start <= now) throw new ReservationError('invalid');
  }

  async function forecastIntervals(now: number): Promise<readonly ForecastInterval[]> {
    try {
      return (await forecasts?.getForecast(undefined, now))?.intervals ?? [];
    } catch (error) {
      if (error instanceof ForecastSourceError) return [];
      throw error;
    }
  }

  async function estimate(period: BookingPeriod, now: number) {
    if (period.end > forecastHorizon(now)) return null;
    return estimateClean(await forecastIntervals(now), period);
  }

  return {
    async list(scope: ReservationScope, ownerHash: Buffer | null) {
      const reservations = await repository.list(scope, ownerHash);
      const now = clock();
      const horizon = forecastHorizon(now);
      let intervals: Promise<readonly ForecastInterval[]> | undefined;
      return Promise.all(
        reservations.map(async (reservation) => {
          if (reservation.owner !== 'self' || reservation.cancelled || reservation.clean !== null)
            return reservation;
          const start = Date.parse(reservation.start);
          const end = Date.parse(reservation.end);
          if (start <= now || end > horizon) return reservation;
          intervals ??= forecastIntervals(now);
          return { ...reservation, clean: estimateClean(await intervals, { start, end }) };
        }),
      );
    },
    async availability(period: BookingPeriod) {
      const now = clock();
      validateFuture(period.start, now);
      const availability = await repository.availability(period);
      if (!availability) throw new ReservationError('station-not-found');
      return {
        availability,
        clean: availability === 'available' ? await estimate(period, now) : null,
      };
    },
    async create(booking: Booking, presentedHash: Buffer | null) {
      const now = clock();
      validateFuture(booking.start, now);
      const clean = await estimate(booking, now);
      if (presentedHash && (await repository.hasSession(presentedHash))) {
        return { reservation: await repository.create(booking, presentedHash, false, clean) };
      }
      const token = issueSessionToken();
      const reservation = await repository.create(booking, hashSessionToken(token), true, clean);
      return { reservation, token };
    },
    cancel(id: string, ownerHash: Buffer | null) {
      return repository.cancel(id, ownerHash);
    },
  };
}
