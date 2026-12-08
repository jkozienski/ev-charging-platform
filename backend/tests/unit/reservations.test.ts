import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ForecastSourceError } from '../../src/errors/forecast-error.ts';
import type { createReservationRepository } from '../../src/repositories/reservations.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import { createReservationService } from '../../src/services/reservations.ts';
import type { ForecastInterval } from '../../src/types/forecast.ts';
import type { Reservation } from '../../src/types/reservation.ts';
import { halfHourMs, hourMs, isoInstant } from '../../src/utils/london-time.ts';
import { completeMix } from '../fixtures/generation.ts';

const now = Date.parse('2026-12-08T08:00:00Z');
const start = now + hourMs + halfHourMs / 2;
const end = start + hourMs;
const booking = { stationId: 'EV-003', start, end, duration: 1 };
const legacy: Reservation = {
  id: 'legacy',
  stationId: booking.stationId,
  start: isoInstant(start),
  end: isoInstant(end),
  duration: booking.duration,
  clean: null,
  owner: 'self',
  cancelled: false,
};
const slots: ForecastInterval[] = [30, 55, 30].map((wind, index) => {
  const start = now + hourMs + index * halfHourMs;
  return { start, end: start + halfHourMs, mix: { ...completeMix, wind } };
});

function service(fetch: () => Promise<readonly ForecastInterval[]>) {
  const repository: ReturnType<typeof createReservationRepository> = {
    hasSession: async () => false,
    availability: async () => 'available',
    create: async (_booking, _hash, _newSession, clean) => ({ ...legacy, id: 'new', clean }),
    list: async () => [legacy, { ...legacy, id: 'guest', owner: 'other' }],
    blockingPeriods: async () => [],
    cancel: async () => {},
  };
  const clock = () => now;
  return createReservationService(
    repository,
    clock,
    createForecastService(fetch, { ttlMs: hourMs, maxStaleAgeMs: hourMs }, clock),
  );
}

test('weights partial forecast slots and supplies the estimate on preview, creation and legacy listings', async () => {
  const reservations = service(async () => slots);
  assert.deepEqual(await reservations.availability(booking), {
    availability: 'available',
    clean: 77.5,
  });
  assert.equal((await reservations.create(booking, null)).reservation.clean, 77.5);
  assert.deepEqual(
    (await reservations.list('schedule', null)).map(({ clean }) => clean),
    [77.5, null],
  );
});

test('keeps booking available with incomplete coverage or a forecast outage', async () => {
  const gap = service(async () => slots.slice(0, 2));
  const outage = service(async () => {
    throw new ForecastSourceError('timeout');
  });
  for (const reservations of [gap, outage]) {
    assert.deepEqual(await reservations.availability(booking), {
      availability: 'available',
      clean: null,
    });
    assert.equal((await reservations.create(booking, null)).reservation.clean, null);
  }
});
