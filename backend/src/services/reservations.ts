import { ReservationError } from '../errors/reservation-error.ts';
import type { createReservationRepository } from '../repositories/reservations.ts';
import type { Booking, BookingPeriod, ReservationScope } from '../types/reservation.ts';
import { hashSessionToken, issueSessionToken } from '../utils/reservation-session.ts';

export function createReservationService(
  repository: ReturnType<typeof createReservationRepository>,
  clock: () => number = Date.now,
) {
  function validateFuture(start: number) {
    if (start <= clock()) throw new ReservationError('invalid');
  }

  return {
    list(scope: ReservationScope, ownerHash: Buffer | null) {
      return repository.list(scope, ownerHash);
    },
    async availability(period: BookingPeriod) {
      validateFuture(period.start);
      const availability = await repository.availability(period);
      if (!availability) throw new ReservationError('station-not-found');
      return { availability, clean: null };
    },
    async create(booking: Booking, presentedHash: Buffer | null) {
      validateFuture(booking.start);
      if (presentedHash && (await repository.hasSession(presentedHash))) {
        return { reservation: await repository.create(booking, presentedHash, false) };
      }
      const token = issueSessionToken();
      const reservation = await repository.create(booking, hashSessionToken(token), true);
      return { reservation, token };
    },
    cancel(id: string, ownerHash: Buffer | null) {
      return repository.cancel(id, ownerHash);
    },
  };
}
