import { expect, it, vi } from 'vitest';
import { createRestServices } from '../../src/services/api/rest';
import { errorMessage, reservationOutcomeUnknown } from '../../src/services/errorMessage';

const api = 'https://planner.example/api';
const range = { startDay: '2026-12-05', endDay: '2026-12-07' };
const booking = { stationId: 'EV-001', start: '2026-12-05T23:00:00Z', duration: 2 as const };
const window = { start: booking.start, end: '2026-12-06T01:00:00Z', clean: 80, duration: 2 };
const reservation = {
  ...booking,
  id: 'RES-100',
  end: window.end,
  owner: 'self',
  cancelled: false,
  clean: null,
};

it('allows an overnight recommendation and rejects a window outside the requested range or duration', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([window]))
    .mockResolvedValueOnce(Response.json([{ ...window, end: '2026-12-06T00:00:00Z' }]))
    .mockResolvedValueOnce(
      Response.json([{ ...window, start: '2026-12-04T23:00:00Z', end: '2026-12-05T01:00:00Z' }]),
    );
  const { forecasts } = createRestServices(api, fetcher);

  await expect(forecasts.findWindows(range, 2)).resolves.toEqual([window]);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    `${api}/charging-windows/optimal?startDate=2026-12-05&endDate=2026-12-07&duration=2`,
  );
  await expect(forecasts.findWindows(range, 2)).rejects.toMatchObject({ kind: 'payload' });
  await expect(forecasts.findWindows(range, 2)).rejects.toMatchObject({ kind: 'payload' });
});

it('does not present a mismatched success response as a confirmed booking', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ ...reservation, stationId: 'EV-002' }, { status: 201 }))
    .mockResolvedValueOnce(Response.json(reservation, { status: 201 }));
  const { reservations } = createRestServices(api, fetcher);
  const failure = await reservations.createBooking(booking).catch((error: unknown) => error);

  expect(failure).toMatchObject({ kind: 'payload' });
  expect(reservationOutcomeUnknown(failure)).toBe(true);
  expect(errorMessage(failure, 'Could not create the reservation.', true)).toContain(
    'Refresh the schedule',
  );
  await expect(reservations.createBooking(booking)).resolves.toEqual({ reservation });
});

it('keeps rate limiting distinct from a reservation result the client cannot confirm', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json(
      { code: 'RATE_LIMITED' },
      {
        status: 429,
        headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '60' },
      },
    ),
  );
  const { reservations } = createRestServices(api, fetcher);
  const failure = await reservations.createBooking(booking).catch((error: unknown) => error);

  expect(failure).toMatchObject({ kind: 'response', status: 429, code: 'RATE_LIMITED' });
  expect(reservationOutcomeUnknown(failure)).toBe(false);
  expect(errorMessage(failure, 'Could not create the reservation.', true)).toBe(
    'Too many requests. Wait a moment and try again.',
  );
});
