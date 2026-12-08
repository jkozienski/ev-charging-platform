import { expect, test } from '@playwright/test';
import { localFields } from '../src/lib/time';

test('production workspace books the recommended window, keeps it after reload, and releases it on cancellation', async ({
  page,
  browser,
}) => {
  await page.clock.setFixedTime(Number(process.env.EV_E2E_NOW));
  await page.goto(`${process.env.EV_E2E_URL}/energy-mix`);
  await expect(page.getByText('Day after has 6 of', { exact: false })).toBeVisible();
  await expect(page.getByRole('banner').locator('.energy-api')).toContainText('Online');
  await page.getByRole('link', { name: 'Charging Planner', exact: true }).click();
  await page.getByRole('button', { name: '2h', exact: true }).click();
  const recommended = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(recommended).toContainText('2 hours');
  await expect(recommended).toContainText('90.0%');
  await recommended.getByRole('button', { name: 'Reserve charger' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await dialog.getByLabel('Charging station').selectOption('EV-001');
  await expect(dialog.getByText('90.0%', { exact: true })).toBeVisible();
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/reservations') && response.request().method() === 'POST',
    ),
    dialog.getByRole('button', { name: 'Create reservation' }).click(),
  ]);
  expect(created.status()).toBe(201);
  const { id, start, end, clean } = await created.json();
  expect(clean).toBe(90);
  expect(Date.parse(end) - Date.parse(start)).toBe(2 * 60 * 60_000);
  expect(localFields(Date.parse(start)).date).not.toBe(localFields(Date.parse(end)).date);

  const guest = await browser.newContext();
  try {
    const conflict = await guest.request.post(`${process.env.EV_E2E_URL}/api/reservations`, {
      data: { stationId: 'EV-001', start, duration: 2 },
    });
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'RESERVATION_CONFLICT' });
  } finally {
    await guest.close();
  }

  await page.getByRole('link', { name: 'My Reservations', exact: true }).click();
  const saved = page.getByRole('button', { name: new RegExp(`^View ${id},`) });
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(saved).toBeVisible();
  const calendar = page.getByRole('link', { name: 'Reservation Calendar', exact: true });
  await calendar.click();
  await page.getByRole('button', { name: 'Next period' }).click();
  const event = page.getByRole('link', { name: new RegExp(`Open ${id}`) });
  await event.click();
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  await expect(details.getByText('90.0% clean', { exact: true })).toBeVisible();
  await details.getByRole('button', { name: 'Cancel reservation' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(details.getByText('Cancelled', { exact: true })).toBeVisible();
  await calendar.click();
  await page.getByRole('button', { name: 'Next period' }).click();
  await expect(event).toHaveCount(0);
  const availability = await page.request.get(
    `${process.env.EV_E2E_URL}/api/charging-stations/EV-001/availability`,
    { params: { start, end } },
  );
  expect(await availability.json()).toMatchObject({ availability: 'available' });
});

test('departure plan compares carbon, persists the confirmed booking, and excludes it from later plans', async ({
  page,
}) => {
  const now = Number(process.env.EV_E2E_NOW);
  const expectedStart = new Date(now + 2 * 60 * 60_000).toISOString();
  const expectedNextStart = new Date(now + 3 * 60 * 60_000).toISOString();
  const plannerUrl = `${process.env.EV_E2E_URL}/charging-planner`;
  await page.clock.setFixedTime(now);

  async function compare() {
    await page.getByRole('button', { name: 'Charge by Departure' }).click();
    await page.getByLabel('Charging station').selectOption('EV-003');
    await page.getByLabel('Battery capacity (kWh)').fill('60');
    await page.getByLabel('Current battery charge (%)').fill('20');
    await page.getByLabel('Target battery charge (%)').fill('80');
    await page.getByLabel('Departure date').fill(localFields(now).date);
    await page.getByLabel('Departure time').fill('12:00');
    const [response] = await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith('/charging-plans/recommendations'),
      ),
      page.getByRole('button', { name: 'Compare charging windows' }).click(),
    ]);
    expect(response.status()).toBe(200);
    return response.json();
  }

  await page.goto(plannerUrl);
  const before = await compare();
  expect(before.earliest.emissionsKg).toBeGreaterThan(before.lowestCarbon.emissionsKg);
  expect(before.lowestCarbon.start).toBe(expectedStart);
  expect(
    await (await page.request.get(`${process.env.EV_E2E_URL}/api/reservations`)).json(),
  ).toEqual([]);
  await page
    .getByRole('article', { name: 'Lower Carbon Emissions' })
    .getByRole('button', { name: 'Reserve charging' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByLabel('Charging station')).toHaveValue('EV-003');
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('10:00');
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/reservations') && response.request().method() === 'POST',
    ),
    dialog.getByRole('button', { name: 'Create reservation' }).click(),
  ]);
  expect(created.status()).toBe(201);
  const { id, start } = await created.json();
  expect(Date.parse(start)).toBe(Date.parse(expectedStart));
  await page.getByRole('link', { name: 'My Reservations', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: new RegExp(`^View ${id},`) })).toBeVisible();
  await page.goto(plannerUrl);
  const after = await compare();
  expect(after.lowestCarbon.start).toBe(expectedNextStart);
});
