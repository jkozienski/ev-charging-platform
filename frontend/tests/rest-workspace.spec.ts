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
  await expect(updatedAt).toHaveAttribute('title', /11:30 .*Europe\/Warsaw/);
  await expect(page.getByText('Day after has 2 of 48 intervals.', { exact: false })).toBeVisible();
  await expect(page.getByText('4.2% coverage, available range', { exact: false })).toBeVisible();
  await expect(page.getByText('Cleanest complete day:', { exact: false })).toBeVisible();
});

test('overview uses the browser time zone when its date rolls over before the UK date', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-04T23:30:00Z'));
  await page.route((url) => url.pathname.startsWith('/api/'), commonResponse);

  await page.goto(restUrl('/overview'));
  const updatedAt = page.getByRole('banner').locator('.energy-api time');
  await expect(updatedAt).toHaveText('Last updated: 00:30');
  await expect(updatedAt).toHaveAttribute('datetime', '2026-12-04T23:30:00Z');
  const chart = page.getByRole('region', { name: /Clean energy forecast/ });
  await expect(chart.getByText('Time zone (Europe/Warsaw)', { exact: false })).toBeVisible();
  await expect(chart.getByText('Current time · 00:30', { exact: true })).toBeVisible();
  await expect(chart.getByText('Today (05 Dec)', { exact: true })).toBeVisible();
  await expect(chart.locator('.overview-chart__time').first()).toHaveText('01:00');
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
  await expect(page.getByText('Current time · 13:07', { exact: true })).toBeVisible();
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

test('REST overview counts missing slots while plotting a measured zero', async ({ page }) => {
  await page.clock.setFixedTime(now);
  const report = getMockMix('2026-12-04');
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      if (new URL(route.request().url()).pathname !== '/api/energy-mix')
        return commonResponse(route);
      return route.fulfill({
        json: { ...report, intervals: [{ start: '2026-12-04T00:00:00Z', clean: 0 }] },
      });
    },
  );
  await page.goto(restUrl('/overview'));
  const chart = page.getByRole('img', { name: 'Half-hourly clean energy forecast chart' });
  await expect(chart).toBeVisible();
  await expect(chart).toHaveAccessibleDescription('Missing forecast intervals: 143');
  await expect(chart.locator('circle')).toHaveCount(1);
  await expect(chart.locator('polyline')).toHaveCount(0);
});

test('REST shows different forecast and connection errors without using demo data', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  let state: 'connection' | 'provider' | 'upstream-timeout' = 'connection';
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      if (new URL(route.request().url()).pathname !== '/api/energy-mix')
        return commonResponse(route);
      if (state === 'connection') return route.abort('connectionrefused');
      return route.fulfill({
        status: state === 'provider' ? 503 : 504,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          code: state === 'provider' ? 'FORECAST_UNAVAILABLE' : 'FORECAST_TIMEOUT',
          detail: 'internal upstream failure',
        }),
      });
    },
  );
  await page.goto(restUrl('/energy-mix'));
  await expect(page.getByRole('alert')).toHaveText(
    'Could not connect to the service. Check your connection and try again.',
  );
  state = 'provider';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'The energy forecast is temporarily unavailable.',
  );
  state = 'upstream-timeout';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'The forecast provider did not respond in time.',
  );
  await expect(page.getByText('internal upstream failure')).toHaveCount(0);
  await expect(page.getByRole('banner').locator('.energy-api')).toContainText('Offline');
  await expect(page.getByText('Demo data', { exact: true })).toHaveCount(0);
});

test('REST aborts a pending forecast at its deadline, then refreshes on retry and the next half-hour', async ({
  page,
}) => {
  await page.clock.install({ time: now });
  let pending = true;
  let requests = 0;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      if (new URL(route.request().url()).pathname !== '/api/energy-mix')
        return commonResponse(route);
      requests++;
      if (!pending) return commonResponse(route);
    },
  );
  await page.goto(restUrl('/energy-mix'));
  await expect.poll(() => requests).toBeGreaterThan(0);
  await page.clock.fastForward(25_100);
  await expect(page.getByRole('alert')).toHaveText('The request timed out. Try again.');
  pending = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('banner').locator('.energy-api')).toContainText('Online');
  const before = requests;
  await page.clock.fastForward(30 * 60_000);
  await expect.poll(() => requests).toBeGreaterThan(before);
  await expect(page.getByRole('banner').locator('.energy-api')).toContainText('Online');
});

test('REST planner refreshes results on filter changes and opens the selected window for booking', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const start = '2026-12-05T23:30:00Z';
  const end = '2026-12-06T01:30:00Z';
  const alternative = {
    start: '2026-12-06T09:00:00Z',
    end: '2026-12-06T11:00:00Z',
    duration: 2,
    clean: 60,
  };
  const requests: { duration: string | null; startDate: string | null; endDate: string | null }[] =
    [];

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== '/api/charging-windows/optimal') return commonResponse(route);
      const duration = url.searchParams.get('duration');
      const startDate = url.searchParams.get('startDate');
      const endDate = url.searchParams.get('endDate');
      requests.push({ duration, startDate, endDate });
      if (duration !== '2')
        return route.fulfill({ status: 422, json: { code: 'NO_CHARGING_WINDOW' } });
      if (startDate === '2026-12-06') return route.fulfill({ json: [alternative] });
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
              reportedIntervals: 8,
              expectedIntervals: 96,
              complete: false,
              percent: 800 / 96,
              availableRange: { start, end: alternative.end },
              hasGaps: true,
            },
          },
          alternative,
        ],
      });
    },
  );

  await page.goto(restUrl('/charging-planner'));
  await expect(
    page.getByText('No complete forecast is available for this duration.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Find optimal window' })).toHaveCount(0);
  await page.getByRole('button', { name: '2h', exact: true }).click();
  const recommendation = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(recommendation).toContainText('05 Dec 2026, 23:30');
  await expect(recommendation).toContainText('06 Dec 2026, 01:30');
  await expect(recommendation).toContainText('72.5%');
  await expect(recommendation).toContainText('Stale forecast');
  await expect(page.getByText('Selected period has 8 of 96 forecast intervals.')).toBeVisible();
  expect(requests).toContainEqual({
    duration: '3',
    startDate: '2026-12-05',
    endDate: '2026-12-07',
  });
  expect(requests).toContainEqual({
    duration: '2',
    startDate: '2026-12-05',
    endDate: '2026-12-07',
  });

  const timeline = page.getByRole('region', { name: 'Charging window timeline' });
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await timeline
    .getByRole('button', { name: 'Reserve window: 05 Dec, 23:30 – 06 Dec, 01:30' })
    .click();
  await expect(dialog.getByLabel('Reservation date')).toHaveValue('2026-12-05');
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('23:30');
  await expect(dialog.getByText('06 Dec 2026, 01:30', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();

  await timeline
    .getByRole('button', { name: 'Reserve window: 06 Dec, 09:00 – 11:00' })
    .press('Enter');
  await expect(dialog.getByLabel('Reservation date')).toHaveValue('2026-12-06');
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('09:00');
  await expect(dialog.getByRole('button', { name: '2h', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByText('06 Dec 2026, 11:00', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('combobox', { name: 'Forecast period' }).selectOption('day-after');
  await expect(recommendation).toContainText('06 Dec 2026, 09:00');
  await expect(timeline.getByRole('button')).toHaveCount(1);
  expect(requests).toContainEqual({
    duration: '2',
    startDate: '2026-12-06',
    endDate: '2026-12-07',
  });
});

test('REST planner recommends available alternatives and keeps one-hour bars proportional', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const optimal = { start: '2026-12-05T22:30:00Z', end: '2026-12-05T23:30:00Z', clean: 98 };
  const alternate = { start: '2026-12-05T20:30:00Z', end: '2026-12-05T21:30:00Z', clean: 80 };
  const [first, second] = makeSchedule(now.valueOf()).stations;
  const stations = [
    { ...first, maintenance: null },
    { ...second, maintenance: { start: optimal.start, end: optimal.end } },
  ];
  const adjacent = {
    id: 'RES-ADJACENT',
    stationId: 'EV-001',
    start: '2026-12-05T19:30:00Z',
    end: alternate.start,
  };
  const cancelled = { id: 'RES-CANCELLED', stationId: 'EV-002', ...alternate };
  let alsoBlockAlternate = false;

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === '/api/charging-stations') return route.fulfill({ json: stations });
      if (pathname === '/api/charging-windows/optimal') {
        return route.fulfill({
          json: searchParams.get('duration') === '1' ? [optimal, alternate] : [],
        });
      }
      if (pathname === '/api/energy-mix') {
        return route.fulfill({
          json: {
            ...getMockMix('2026-12-04'),
            intervals: [
              { start: '2026-12-05T17:00:00Z', clean: 70 },
              { start: '2026-12-05T17:30:00Z', clean: 72 },
            ],
          },
        });
      }
      if (pathname === '/api/reservations') {
        const defaults = { owner: 'other', duration: 1, clean: null, cancelled: false };
        return route.fulfill({
          json: [
            { ...defaults, ...adjacent },
            { ...defaults, ...cancelled, clean: null, cancelled: true, owner: 'self' },
            {
              ...defaults,
              id: 'RES-PARTIAL',
              stationId: 'EV-001',
              start: '2026-12-05T22:00:00Z',
              end: '2026-12-05T23:00:00Z',
            },
            ...(alsoBlockAlternate
              ? ['EV-001', 'EV-002'].map((stationId) => ({
                  ...defaults,
                  ...alternate,
                  id: `RES-BLOCK-${stationId}`,
                  stationId,
                  clean: null,
                }))
              : []),
          ],
        });
      }
      return commonResponse(route);
    },
  );
  await page.goto(restUrl('/charging-planner'));
  const oneHour = page.getByRole('button', { name: '1h', exact: true });
  await oneHour.click();
  const result = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(result.getByText('No free chargers')).toBeVisible();
  await expect(result.getByText('2/2 free')).toBeVisible();
  const occupiedBar = page.getByRole('button', {
    name: 'Unavailable window: 05 Dec, 22:30 – 23:30',
  });
  await expect(occupiedBar).toBeDisabled();
  await expect(occupiedBar.locator('.planner-timeline__bar-label')).toBeHidden();
  const proportionalWidth = await occupiedBar.evaluate(
    (element) =>
      element.getBoundingClientRect().width / element.parentElement!.getBoundingClientRect().width,
  );
  expect(proportionalWidth).toBeCloseTo(1 / 48, 3);

  const reserveAlternative = result.getByRole('button', { name: 'Reserve alternative' });
  await reserveAlternative.click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('20:30');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();

  alsoBlockAlternate = true;
  await oneHour.click();
  await expect(result.getByText('No free chargers in the listed windows.')).toBeVisible();
  await result.getByRole('button', { name: 'Find another available window' }).click();
  await expect(result.getByText(/17:00 – 18:00 · 71.0%/)).toBeVisible();
  await reserveAlternative.click();
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('17:00');
  await expect(dialog.getByRole('button', { name: '1h', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('REST board keeps the duration badge inside the card with reservation details open', async ({
  page,
}) => {
  const id = 'a4d76f11-2b29-4d1f-8068-b0c36f20aadc';
  await page.setViewportSize({ width: 1905, height: 900 });
  await page.clock.setFixedTime(now);
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) =>
      new URL(route.request().url()).pathname === '/api/reservations'
        ? route.fulfill({
            json: [
              {
                id,
                stationId: 'EV-001',
                start: '2026-12-05T22:30:00Z',
                end: '2026-12-06T01:30:00Z',
                duration: 3,
                clean: null,
                owner: 'self',
                cancelled: false,
              },
            ],
          })
        : commonResponse(route),
  );
  await page.goto(restUrl('/my-reservations'));
  const boardToggle = page.getByRole('button', { name: 'Board', exact: true });
  await boardToggle.click();
  await expect(boardToggle).toHaveAttribute('aria-pressed', 'true');
  const upcoming = page.getByRole('region', { name: 'Upcoming', exact: true });
  const card = upcoming.getByRole('button', { name: new RegExp(id) });
  await card.click();
  await expect(page.getByRole('complementary', { name: 'Reservation details' })).toContainText(id);
  await expect(card.getByTitle(id, { exact: true })).toHaveText(id);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  const badge = card.getByText('3h', { exact: true });
  for (const width of [1905, 1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const [cardRight, badgeRight] = await Promise.all([
      card.evaluate((element) => element.getBoundingClientRect().right),
      badge.evaluate((element) => element.getBoundingClientRect().right),
    ]);
    expect(badgeRight, `duration badge at ${width}px`).toBeLessThan(cardRight);
  }
});

test('REST booking handles validation and conflict, persists on reload and updates the calendar when cancelled', async ({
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
        return route.fulfill({
          json: {
            availability: attempts >= 2 && !cancelled ? 'occupied' : 'available',
            clean: null,
          },
        });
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
  await dialog.getByLabel('Reservation date').fill('2026-12-03');
  await expect(dialog.getByRole('alert')).toHaveText('Choose a start time in the future.');
  const submit = dialog.getByRole('button', { name: 'Create reservation' });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Reservation date').fill('2026-12-05');
  await dialog.getByLabel('Start time', { exact: true }).fill('23:30');
  await dialog.getByRole('button', { name: '2h', exact: true }).click();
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
  await page.reload();
  await expect(page.getByRole('button', { name: /View RES-TEST/ })).toBeVisible();
  await page.getByRole('link', { name: 'Reservation Calendar', exact: true }).click();
  const event = page.getByRole('link', { name: /Open RES-TEST/ });
  await expect(event).toBeVisible();
  await event.click();
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  await details.getByRole('button', { name: 'Cancel reservation' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Reservation RES-TEST cancelled.')).toBeVisible();
  await expect(details.getByText('Cancelled', { exact: true })).toBeVisible();
  expect(cancelled).toBe(true);
  await page.getByRole('link', { name: 'Reservation Calendar', exact: true }).click();
  await expect(event).toHaveCount(0);
});

test('REST treats a timed-out booking as unconfirmed and refreshes before offering another submit', async ({
  page,
}) => {
  await page.clock.install({ time: now });
  let creates = 0;
  let scheduleReads = 0;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/availability')) {
        return route.fulfill({
          json: { availability: creates ? 'occupied' : 'available', clean: null },
        });
      }
      if (url.pathname === '/api/reservations') {
        if (route.request().method() === 'POST') {
          creates++;
          return;
        }
        scheduleReads++;
      }
      return commonResponse(route);
    },
  );
  await page.goto(restUrl('/charging-stations'));
  await page.getByRole('button', { name: 'Reserve EV-005' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  const submit = dialog.getByRole('button', { name: 'Create reservation' });
  await submit.click();
  await expect.poll(() => creates).toBe(1);
  await page.clock.fastForward(25_100);
  await expect(dialog.getByRole('alert')).toHaveText(
    'Could not confirm the reservation change. Refresh the schedule before trying again.',
  );
  await expect(submit).toBeDisabled();
  const before = scheduleReads;
  await dialog.getByRole('button', { name: 'Refresh schedule' }).click();
  await expect.poll(() => scheduleReads).toBeGreaterThan(before);
  await expect(
    dialog.getByText('This station is already reserved during part of the selected period.'),
  ).toBeVisible();
  await expect(submit).toBeDisabled();
  expect(creates).toBe(1);
});

test('REST refreshes an unconfirmed cancellation without sending another write', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  const reservation = {
    id: 'RES-PENDING',
    stationId: 'EV-001',
    start: '2026-12-05T10:00:00Z',
    end: '2026-12-05T11:00:00Z',
    duration: 1,
    clean: null,
    owner: 'self',
  };
  let cancellations = 0;
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/reservations') {
        return route.fulfill({ json: [{ ...reservation, cancelled: cancellations > 0 }] });
      }
      if (
        url.pathname === `/api/reservations/${reservation.id}` &&
        route.request().method() === 'PATCH'
      ) {
        cancellations++;
        return route.fulfill({ status: 503 });
      }
      return commonResponse(route);
    },
  );
  await page.goto(restUrl(`/my-reservations?reservation=${reservation.id}`));
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  await details.getByRole('button', { name: 'Cancel reservation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cancel reservation' });
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Could not confirm the reservation change.',
  );
  await expect(dialog.getByRole('button', { name: 'Confirm cancellation' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Refresh schedule' }).click();
  await expect(details.getByText('Cancelled', { exact: true })).toBeVisible();
  expect(cancellations).toBe(1);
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
