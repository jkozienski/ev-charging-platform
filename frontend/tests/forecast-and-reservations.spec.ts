import { expect, test } from '@playwright/test';
import { dayStart, endOfBooking, formatTimestamp, hourMs, localStart } from '../src/lib/time';
import { createMockServices } from '../src/mocks/services';

const demoNow = Date.parse('2026-12-04T12:07:00Z');

test('UK bookings use elapsed hours across midnight and both clock changes', () => {
  expect(formatTimestamp(endOfBooking('2026-12-05T23:30:00Z', 2))).toBe('06 Dec 2026, 01:30');
  expect(localStart('2026-03-29', '01:30')).toBeNull();
  expect(localStart('2026-10-25', '01:30')).toBeNull();
  expect(localStart('2026-10-25', '01:30', '2026-10-25T01:30:00Z')).toBe('2026-10-25T01:30:00Z');
  expect(formatTimestamp('2026-10-25T00:30:00Z')).toBe('25 Oct 2026, 01:30 BST');
  expect(formatTimestamp('2026-10-25T01:30:00Z')).toBe('25 Oct 2026, 01:30 GMT');
  expect(dayStart('2026-03-30') - dayStart('2026-03-29')).toBe(23 * hourMs);
  expect(dayStart('2026-10-26') - dayStart('2026-10-25')).toBe(25 * hourMs);
  expect(formatTimestamp(endOfBooking('2026-03-29T00:30:00Z', 2))).toBe('29 Mar 2026, 03:30');
});

test('mock forecasts report missing periods and rank complete clean windows', async () => {
  const { forecasts, reservations } = createMockServices(() => demoNow);
  const mix = await forecasts.getMix('2026-12-04');
  expect(mix.days[0]).toMatchObject({ reportedIntervals: 47, expectedIntervals: 48 });
  expect(mix.days[1]).toMatchObject({ reportedIntervals: 48, expectedIntervals: 48 });
  expect(mix.cleanestDay).toBe('2026-12-05');
  const windows = await forecasts.findWindows({ startDay: '2026-12-05', endDay: '2026-12-07' }, 3);
  expect(windows[0]).toMatchObject({ start: '2026-12-05T02:00:00Z', end: '2026-12-05T05:00:00Z' });
  expect(windows[0]?.clean).toBeCloseTo(86.2);
  expect(windows.some(({ start, end }) => start.slice(0, 10) !== end.slice(0, 10))).toBe(true);
  await expect(
    reservations.checkBooking({ stationId: 'EV-005', start: '2026-12-04T22:15:00Z', duration: 1 }),
  ).resolves.toEqual({ availability: 'available', clean: null });
});

test('mock writes reject overlapping and duplicate bookings for the same station', async () => {
  const { reservations } = createMockServices(() => demoNow);
  const request = { stationId: 'EV-005', start: '2026-12-05T23:30:00Z', duration: 2 } as const;
  const original = await reservations.createBooking(request);
  await expect(reservations.createBooking(request)).rejects.toMatchObject({ code: 'conflict' });
  await expect(
    reservations.createBooking({ ...request, start: '2026-12-06T01:00:00Z' }),
  ).rejects.toMatchObject({ code: 'conflict' });
  await expect(
    reservations.createBooking({ ...request, stationId: 'EV-006' }),
  ).resolves.toHaveProperty('reservation.stationId', 'EV-006');
  await expect(
    reservations.createBooking({ ...request, start: '2026-12-06T01:30:00Z' }),
  ).resolves.toHaveProperty('reservation');
  await expect(reservations.cancelBooking('RES-1044')).rejects.toMatchObject({
    code: 'cannot-cancel',
  });
  await expect(reservations.cancelBooking('RES-1051')).rejects.toMatchObject({ code: 'not-found' });
  await reservations.cancelBooking(original.reservation.id);
  await expect(reservations.checkBooking(request)).resolves.toMatchObject({
    availability: 'available',
  });
  await expect(
    reservations.createBooking({ ...request, stationId: 'EV-004', start: '2026-12-05T02:00:00Z' }),
  ).rejects.toMatchObject({ code: 'unavailable' });
});

test('only accepts whole charging durations from one to six hours', async () => {
  const { reservations } = createMockServices(() => demoNow);
  const request = { stationId: 'EV-005', start: '2026-12-05T02:00:00Z', duration: 3 } as const;
  const malformed = Object.assign({}, request, { duration: 1.5 });
  await expect(reservations.createBooking(malformed)).rejects.toMatchObject({ code: 'invalid' });
});
