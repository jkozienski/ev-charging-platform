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
  await page.getByRole('button', { name: 'Find optimal window' }).click();
  const recommended = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(recommended).toContainText('2 hours');
  await expect(recommended).toContainText('90.0%');
  await recommended.getByRole('button', { name: 'Reserve charger' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await dialog.getByLabel('Charging station').selectOption('EV-001');
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/reservations') && response.request().method() === 'POST',
    ),
    dialog.getByRole('button', { name: 'Create reservation' }).click(),
  ]);
  expect(created.status()).toBe(201);
  const { id, start, end } = await created.json();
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
