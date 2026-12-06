import { expect, test } from '@playwright/test';
import type { Route } from '@playwright/test';
import { getMockMix } from '../src/mocks/forecast';
import { makeSchedule } from '../src/mocks/schedule';
import { createRestServices } from '../src/services/api/rest';
import { errorMessage } from '../src/services/errorMessage';
import { ApiError } from '../src/services/api/client';

const now = new Date('2026-12-04T12:07:00Z');

test.use({ timezoneId: 'Europe/Warsaw' });

function restUrl(path: string) {
  return new URL(path, process.env.EV_TEST_REST_URL).toString();
}

async function commonResponse(route: Route) {
  const url = new URL(route.request().url());
  if (url.pathname === '/api/energy-mix') {
    return route.fulfill({ json: getMockMix(url.searchParams.get('startDate') ?? '2026-12-04') });
  }
  if (url.pathname === '/api/charging-windows/optimal') return route.fulfill({ json: [] });
  if (url.pathname === '/api/charging-stations')
    return route.fulfill({ json: makeSchedule(now.valueOf()).stations });
  if (url.pathname === '/api/reservations') return route.fulfill({ json: [] });
  return route.fulfill({ status: 404 });
}

test('REST energy mix shows partial coverage and the original timestamp of stale data', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const report = getMockMix('2026-12-04');
  const forecastStart = '2026-12-06T00:00:00Z';
  const forecastEnd = '2026-12-06T01:00:00Z';
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      if (new URL(route.request().url()).pathname !== '/api/energy-mix')
        return commonResponse(route);
      return route.fulfill({
        json: {
          ...report,
          days: report.days.map((day) =>
            day.day !== '2026-12-06'
              ? day
              : {
                  ...day,
                  reportedIntervals: 2,
                  coverage: {
                    complete: false,
                    percent: 100 / 24,
                    hasGaps: false,
                    availableRange: { start: forecastStart, end: forecastEnd },
                  },
                },
          ),
          intervals: report.intervals.filter(({ start }) => start < forecastEnd),
          forecast: { status: 'stale', fetchedAt: '2026-12-04T10:30:00Z', ageSeconds: 5820 },
        },
      });
    },
  );

  await page.goto(restUrl('/energy-mix'));
  const status = page.getByRole('banner').locator('.energy-api');
  await expect(status).toContainText('Stale forecast');
  const updatedAt = status.locator('time');
  await expect(updatedAt).toHaveText('Last updated: 11:30');
  await expect(updatedAt).toHaveAttribute('datetime', '2026-12-04T10:30:00Z');
  await expect(updatedAt).toHaveAttribute('title', /11:30/);
  await expect(page.getByText('Day after has 2 of 48 intervals.', { exact: false })).toBeVisible();
  await expect(page.getByText('4.2% coverage, available range', { exact: false })).toBeVisible();
  await expect(page.getByText('Cleanest complete day:', { exact: false })).toBeVisible();
});

test('REST station list stays visible while reservation availability cannot be verified', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  let scheduleAvailable = false;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      if (!scheduleAvailable && new URL(route.request().url()).pathname === '/api/reservations') {
        return route.fulfill({ status: 404 });
      }
      return commonResponse(route);
    },
  );

  await page.goto(restUrl('/charging-stations'));
  const row = page.getByRole('row', { name: /EV-001/ });
  const reserve = row.getByRole('button', { name: 'Reserve EV-001' });
  await expect(row).toContainText('London Central');
  await expect(row).toContainText('Not verified');
  await expect(reserve).toBeDisabled();
  await expect(page.getByRole('alert')).toHaveText('Could not load the charging schedule.');

  scheduleAvailable = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(row.getByText('Available', { exact: true })).toBeVisible();
  await expect(reserve).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('REST forecast reports real failure and recovery, preserving the last successful refresh time', async ({
  page,
}) => {
  await page.clock.install({ time: now });
  let energyRequests = 0;
  let offline = true;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      if (new URL(route.request().url()).pathname === '/api/energy-mix') {
        energyRequests++;
        if (offline) return route.fulfill({ status: 503, json: { stack: 'internal details' } });
      }
      return commonResponse(route);
    },
  );
  await page.goto(restUrl('/overview'));
  const status = page.getByRole('banner').locator('.energy-api');
  await expect(status).toContainText('Offline');
  await expect(status.getByText('Last updated:', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText(
    'Service is temporarily unavailable. Try again shortly.',
  );
  await expect(page.getByText('internal details')).toHaveCount(0);
  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(status).toContainText('Online');
  await expect(status.locator('time')).toContainText('Last updated: 13:07');
  await expect(
    page.getByRole('img', { name: 'Half-hourly clean energy forecast chart' }),
  ).toBeVisible();
  offline = true;
  await page.clock.fastForward(12 * 60 * 60 * 1000);
  await expect(status).toContainText('Offline');
  await expect(status.locator('time')).toContainText('Last updated: 13:07');
  expect(energyRequests).toBeGreaterThanOrEqual(3);
});

test('REST overview shows a loading state then handles an empty forecast and schedule', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  let reply = () => {};
  const pending = new Promise<void>((resolve) => {
    reply = resolve;
  });
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      if (new URL(route.request().url()).pathname === '/api/energy-mix') {
        await pending;
        return route.fulfill({
          json: { days: [], intervals: [], average: null, cleanestDay: null },
        });
      }
      return commonResponse(route);
    },
  );
  try {
    await page.goto(restUrl('/overview'));
    await expect(page.locator('[role="status"][aria-busy="true"]').first()).toBeVisible();
    await expect(page.getByRole('banner').locator('.energy-api')).toContainText(
      'Checking connection',
    );
  } finally {
    reply();
  }
  await expect(page.getByText('No forecast data', { exact: true })).toBeVisible();
  await expect(page.getByText('No upcoming reservations.', { exact: true })).toBeVisible();
  await expect(page.getByRole('banner').locator('.energy-api')).toContainText('Online');
  await expect(
    page.getByRole('img', { name: 'Half-hourly clean energy forecast chart' }),
  ).toHaveCount(0);
});

test('REST planner shows the no-window response and can request an overnight recommendation for a shorter duration', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const start = '2026-12-05T23:30:00Z';
  const end = '2026-12-06T01:30:00Z';
  const requests: string[] = [];

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== '/api/charging-windows/optimal') return commonResponse(route);
      const duration = url.searchParams.get('duration');
      requests.push(duration ?? '');
      expect(url.searchParams.get('startDate')).toBe('2026-12-05');
      expect(url.searchParams.get('endDate')).toBe('2026-12-07');
      if (duration !== '2')
        return route.fulfill({ status: 422, json: { code: 'NO_CHARGING_WINDOW' } });
      return route.fulfill({
        json: [
          {
            start,
            end,
            duration: 2,
            clean: 72.5,
            forecast: { status: 'stale', fetchedAt: '2026-12-04T10:30:00Z', ageSeconds: 5820 },
            rangeCoverage: {
              startDate: '2026-12-05',
              endDate: '2026-12-07',
              reportedIntervals: 4,
              expectedIntervals: 96,
              complete: false,
              percent: 400 / 96,
              availableRange: { start, end },
              hasGaps: false,
            },
          },
        ],
      });
    },
  );

  await page.goto(restUrl('/charging-planner'));
  await expect(
    page.getByText('No complete forecast is available for this duration.'),
  ).toBeVisible();
  await page.getByRole('button', { name: '2h', exact: true }).click();
  await page.getByRole('button', { name: 'Find optimal window' }).click();
  const recommendation = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(recommendation).toContainText('05 Dec 2026, 23:30');
  await expect(recommendation).toContainText('06 Dec 2026, 01:30');
  await expect(recommendation).toContainText('72.5%');
  await expect(recommendation).toContainText('Stale forecast');
  await expect(page.getByText('Selected period has 4 of 96 forecast intervals.')).toBeVisible();
  expect(requests).toContain('3');
  expect(requests).toContain('2');
});

test('REST booking handles conflict, refreshes the schedule after creation and accepts cancellation with 204', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const created = {
    id: 'RES-TEST',
    stationId: 'EV-005',
    start: '2026-12-05T23:30:00Z',
    end: '2026-12-06T01:30:00Z',
    duration: 2,
    clean: null,
    owner: 'self',
    cancelled: false,
  };
  let scheduleReads = 0;
  let attempts = 0;
  let cancelled = false;
  let failRefresh = false;

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname.endsWith('/availability')) {
        return route.fulfill({ json: { availability: 'available', clean: null } });
      }
      if (url.pathname === '/api/reservations' && request.method() === 'GET') {
        scheduleReads++;
        if (failRefresh) return route.fulfill({ status: 503 });
        return route.fulfill({ json: attempts < 2 ? [] : [{ ...created, cancelled }] });
      }
      if (url.pathname === '/api/reservations' && request.method() === 'POST') {
        attempts++;
        expect(request.postDataJSON()).toEqual({
          stationId: created.stationId,
          duration: created.duration,
          start: created.start,
        });
        if (attempts === 1)
          return route.fulfill({ status: 409, json: { diagnostics: 'private conflict detail' } });
        failRefresh = true;
        return route.fulfill({ status: 201, json: created });
      }
      if (url.pathname === '/api/reservations/RES-TEST' && request.method() === 'PATCH') {
        expect(request.postDataJSON()).toEqual({ cancelled: true });
        cancelled = true;
        return route.fulfill({ status: 204 });
      }
      return commonResponse(route);
    },
  );

  await page.goto(restUrl('/charging-stations'));
  await page.getByRole('button', { name: 'Reserve EV-005' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await dialog.getByLabel('Reservation date').fill('2026-12-05');
  await dialog.getByLabel('Start time', { exact: true }).fill('23:30');
  await dialog.getByRole('button', { name: '2h', exact: true }).click();
  const submit = dialog.getByRole('button', { name: 'Create reservation' });
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('This station is already reserved');
  await expect(dialog.getByText('private conflict detail')).toHaveCount(0);
  await expect(submit).toBeDisabled();
  expect(attempts).toBe(1);
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);
  await submit.click();
  await expect(page.getByText('Reservation RES-TEST created.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(
    'Service is temporarily unavailable. Try again shortly.',
  );
  expect(scheduleReads).toBeGreaterThanOrEqual(2);

  await page.getByRole('link', { name: 'My Reservations', exact: true }).click();
  await expect(page.getByRole('button', { name: /View RES-TEST/ })).toBeVisible();
  failRefresh = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: /View RES-TEST/ }).click();
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  await details.getByRole('button', { name: 'Cancel reservation' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Reservation RES-TEST cancelled.')).toBeVisible();
  await expect(details.getByText('Cancelled', { exact: true })).toBeVisible();
  expect(cancelled).toBe(true);
});

test('REST reservation requests send browser credentials with the schedule and writes', async () => {
  const calls: Array<{ path: string; credentials?: RequestCredentials }> = [];
  const booking = { stationId: 'EV-001', start: '2026-12-05T23:30:00Z', duration: 2 as const };
  const reservation = {
    ...booking,
    id: 'RES-TEST',
    end: '2026-12-06T01:30:00Z',
    clean: null,
    owner: 'self',
    cancelled: false,
  };
  const api = createRestServices('http://localhost:3000/api', async (input, options) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, credentials: options?.credentials });
    if (options?.method === 'POST') return Response.json(reservation, { status: 201 });
    if (options?.method === 'PATCH') return new Response(null, { status: 204 });
    return Response.json([]);
  });
  await api.reservations.loadSchedule();
  await api.reservations.createBooking(booking);
  await api.reservations.cancelBooking(reservation.id);
  expect(calls).toEqual([
    { path: '/api/charging-stations', credentials: 'same-origin' },
    { path: '/api/reservations', credentials: 'include' },
    { path: '/api/reservations', credentials: 'include' },
    { path: '/api/reservations/RES-TEST', credentials: 'include' },
  ]);
});

test('REST client rejects malformed payloads and maps status codes to user-facing messages', async () => {
  const api = createRestServices(
    'https://example.test/api',
    async () => new Response(JSON.stringify([{ id: 'incomplete-station' }]), { status: 200 }),
  );
  await expect(api.reservations.loadSchedule()).rejects.toMatchObject({ kind: 'payload' });
  const fallback = 'Could not create the reservation.';
  for (const status of [400, 404, 409, 422, 429, 500, 503]) {
    const api = createRestServices(
      'https://example.test/api',
      async () => new Response(null, { status }),
    );
    await expect(
      api.reservations.createBooking({
        stationId: 'EV-005',
        start: '2026-12-05T23:30:00Z',
        duration: 2,
      }),
    ).rejects.toMatchObject({ kind: 'response', status });
    expect(errorMessage(new ApiError('response', status), fallback, true)).not.toBe(fallback);
  }
});
