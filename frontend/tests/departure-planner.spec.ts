import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import type {
  DeparturePlan,
  DepartureWindow,
} from '../src/features/charging-planner/departure-model';
import { getMockMix } from '../src/mocks/forecast';
import { makeSchedule } from '../src/mocks/schedule';

const now = new Date('2026-12-04T12:07:00Z');
const deadline = '2026-12-05T07:00:00Z';
const earliest: DepartureWindow = {
  start: '2026-12-04T13:00:00Z',
  end: '2026-12-04T14:00:00Z',
  completeAt: '2026-12-04T13:20:00Z',
  emissionsKg: 8,
  averageCarbonIntensity: 160,
  clean: 60,
  timeBeforeDepartureMs: Date.parse(deadline) - Date.parse('2026-12-04T13:20:00Z'),
};
const lowestCarbon: DepartureWindow = {
  ...earliest,
  start: '2026-12-04T16:00:00Z',
  end: '2026-12-04T17:00:00Z',
  completeAt: '2026-12-04T16:20:00Z',
  emissionsKg: 6,
  averageCarbonIntensity: 120,
  timeBeforeDepartureMs: Date.parse(deadline) - Date.parse('2026-12-04T16:20:00Z'),
};
const plan: DeparturePlan = {
  stationId: 'EV-001',
  horizonEnd: '2026-12-06T12:00:00Z',
  beyondHorizon: false,
  earliest,
  lowestCarbon,
  savings: { kg: 2, percent: 25 },
  reason: null,
  estimate: {
    chargingHours: 1 / 3,
    reservationHours: 1,
    batteryEnergyKWh: 45,
    gridEnergyKWh: 50,
    efficiency: 0.9,
    powerKW: 150,
  },
  forecast: {
    status: 'fresh',
    fetchedAt: now.toISOString(),
    ageSeconds: 0,
    reportedIntervals: 37,
    expectedIntervals: 37,
    coverage: { complete: true, percent: 100, hasGaps: false, availableRange: null },
  },
};

async function openPlanner(page: Page, response: (route: Route) => Promise<void>) {
  await page.clock.setFixedTime(now);
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      switch (url.pathname) {
        case '/api/energy-mix':
          return route.fulfill({ json: getMockMix('2026-12-04') });
        case '/api/charging-windows/optimal':
          return route.fulfill({ json: [] });
        case '/api/charging-stations':
          return route.fulfill({ json: makeSchedule(now.valueOf()).stations });
        case '/api/reservations':
          expect(route.request().method()).toBe('GET');
          return route.fulfill({ json: [] });
        case '/api/charging-stations/EV-001/availability':
          return route.fulfill({ json: { availability: 'available', clean: null } });
        case '/api/charging-plans/recommendations':
          return response(route);
        default:
          return route.fulfill({ status: 404 });
      }
    },
  );
  await page.goto(new URL('/charging-planner', process.env.EV_TEST_REST_URL).toString());
}

async function enterBattery(page: Page) {
  await page.getByLabel('Battery capacity (kWh)').fill('75');
  await page.getByLabel('Current battery charge (%)').fill('20');
  await page.getByLabel('Target battery charge (%)').fill('80');
  await page.getByLabel('Departure date').fill('2026-12-05');
  await page.getByLabel('Departure time').fill('07:00');
}

test('switches modes, validates input, compares estimates and pre-fills the reservation without submitting it', async ({
  page,
}) => {
  await openPlanner(page, (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({
      stationId: 'EV-001',
      batteryCapacityKWh: 75,
      currentSoC: 20,
      targetSoC: 80,
      departureTime: deadline,
    });
    return route.fulfill({ json: plan });
  });
  await expect(page.getByRole('group', { name: 'Charging duration' })).toBeVisible();
  await page.getByRole('button', { name: '6h', exact: true }).click();
  await page.getByRole('button', { name: 'Charge by Departure' }).click();
  await expect(page.getByRole('group', { name: 'Charging duration' })).toHaveCount(0);
  await page.getByLabel('Charging station').selectOption('EV-001');
  await page.getByRole('button', { name: 'Compare charging windows' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a positive battery capacity');
  await enterBattery(page);
  await page.getByRole('button', { name: 'Compare charging windows' }).click();
  const early = page.getByRole('article', { name: 'Earliest Charging' });
  await expect(early).toContainText('8 kg CO₂');
  await expect(early).toContainText('13:20');
  const lower = page.getByRole('article', { name: 'Lower Carbon Emissions' });
  await expect(lower).toContainText('2 kg CO₂ (25.0% less');
  await lower.getByRole('button', { name: 'Reserve charging' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByLabel('Charging station')).toHaveValue('EV-001');
  await expect(dialog.getByLabel('Reservation date')).toHaveValue('2026-12-04');
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('16:00');
  await expect(dialog.getByRole('button', { name: '1h' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog).toContainText('17:00');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Charge by Duration' }).click();
  await expect(page.getByRole('button', { name: '6h', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('shows loading, error, empty results and one translated card for identical options', async ({
  page,
}) => {
  let attempt = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await openPlanner(page, async (route) => {
    attempt++;
    if (attempt === 1) {
      await gate;
      return route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        json: { code: 'FORECAST_UNAVAILABLE' },
      });
    }
    if (attempt === 2)
      return route.fulfill({
        json: {
          ...plan,
          earliest: null,
          lowestCarbon: null,
          savings: null,
          reason: 'forecast-coverage',
        },
      });
    return route.fulfill({ json: { ...plan, lowestCarbon: earliest, savings: null } });
  });
  await page.getByRole('button', { name: 'Charge by Departure' }).click();
  await page.getByLabel('Charging station').selectOption('EV-001');
  await enterBattery(page);
  await page.getByRole('button', { name: 'Compare charging windows' }).click();
  try {
    await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toContainText(
    'The energy forecast is temporarily unavailable.',
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByText('No window before departure has complete carbon intensity data.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Switch to Polish' }).click();
  await page.getByRole('button', { name: 'Włącz ciemny motyw' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Naładuj do wyjazdu' })).toBeVisible();
  await page.getByRole('button', { name: 'Porównaj terminy ładowania' }).click();
  await expect(page.getByRole('article', { name: 'Najszybciej' })).toContainText(
    'Szacowana emisja',
  );
  await expect(page.getByRole('article', { name: 'Z niższą emisją' })).toHaveCount(0);
  await expect(
    page.getByText('Najwcześniejszy dostępny termin ma również najniższą szacowaną emisję.'),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
