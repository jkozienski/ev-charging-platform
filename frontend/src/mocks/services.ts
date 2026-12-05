import { overlaps, reservationStatus } from '../features/reservations/models';
import type { BookingRequest, Reservation, Schedule } from '../features/reservations/models';
import { endOfBooking, instantMs, isDuration, localFields } from '../lib/time';
import { ReservationError } from '../services/contracts';
import type {
  BookingEstimate,
  ForecastService,
  ReservationChange,
  ReservationService,
} from '../services/contracts';
import { estimateMockClean, findMockWindows, getMockMix } from './forecast';
import { makeSchedule } from './schedule';

export function createMockServices(clock: () => number = Date.now) {
  let schedule = makeSchedule(clock());
  let nextId = 1053;
  const firstDay = () => localFields(clock()).date;

  function verify(request: BookingRequest): BookingEstimate {
    const station = schedule.stations.find(({ id }) => id === request.stationId);
    if (!station || !isDuration(request.duration)) {
      throw new ReservationError(
        'invalid',
        'Choose a charging station and a duration from 1 to 6 hours.',
      );
    }

    let start: number;
    try {
      start = instantMs(request.start);
    } catch {
      throw new ReservationError('invalid', 'Enter a valid start date and time.');
    }
    if (start <= clock())
      throw new ReservationError('invalid', 'Choose a start time in the future.');

    const end = endOfBooking(request.start, request.duration);
    const period = { start: request.start, end };
    const clean = estimateMockClean(firstDay(), period.start, period.end);

    if (station.maintenance && overlaps(station.maintenance, period)) {
      return { availability: 'unavailable', clean };
    }
    const occupied = schedule.reservations.some(
      (reservation) =>
        reservation.stationId === station.id &&
        !reservation.cancelled &&
        overlaps(reservation, period),
    );
    return { availability: occupied ? 'occupied' : 'available', clean };
  }

  function save(
    reservation: Reservation,
    reservations: Schedule['reservations'],
  ): ReservationChange {
    schedule = { ...schedule, reservations };
    return { reservation, schedule };
  }

  const forecasts: ForecastService = {
    async getMix(day, signal) {
      signal?.throwIfAborted();
      return getMockMix(day);
    },
    async findWindows(range, duration, signal) {
      signal?.throwIfAborted();
      return findMockWindows(firstDay(), range, duration);
    },
  };

  const reservations: ReservationService = {
    async loadStations(signal) {
      signal?.throwIfAborted();
      return schedule.stations;
    },
    async loadSchedule(signal) {
      signal?.throwIfAborted();
      return schedule;
    },
    async checkBooking(request, signal) {
      signal?.throwIfAborted();
      return verify(request);
    },
    async createBooking(request) {
      const estimate = verify(request);
      if (estimate.availability === 'occupied') {
        throw new ReservationError(
          'conflict',
          'This station is already reserved during part of the selected period.',
        );
      }
      if (estimate.availability === 'unavailable') {
        throw new ReservationError(
          'unavailable',
          'This station is under maintenance during the selected period.',
        );
      }
      const reservation: Reservation = {
        ...request,
        id: `RES-${nextId++}`,
        end: endOfBooking(request.start, request.duration),
        clean: estimate.clean,
        owner: 'self',
        cancelled: false,
      };
      return save(reservation, [...schedule.reservations, reservation]);
    },
    async cancelBooking(id) {
      const reservation = schedule.reservations.find(
        (entry) => entry.id === id && entry.owner === 'self',
      );
      if (!reservation)
        throw new ReservationError('not-found', 'This reservation could not be found.');
      if (reservationStatus(reservation, clock()) !== 'upcoming') {
        throw new ReservationError('cannot-cancel', 'Only upcoming reservations can be cancelled.');
      }
      const cancelled = { ...reservation, cancelled: true };
      return save(
        cancelled,
        schedule.reservations.map((entry) => (entry.id === id ? cancelled : entry)),
      );
    },
  };

  return { forecasts, reservations };
}
