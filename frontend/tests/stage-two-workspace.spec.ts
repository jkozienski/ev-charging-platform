import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-04T12:07:00Z'));
});

test('energy mix exposes coverage and filters the source table', async ({ page }) => {
  await page.goto('/energy-mix');
  await expect(page.getByRole('banner').getByText('Demo data')).toBeVisible();
  await expect(page.getByText(/Today has 47 of 48 intervals/)).toBeVisible();
  await expect(page.getByText(/Cleanest complete day: 05 Dec/)).toBeVisible();
  const breakdown = page.getByRole('table', { name: 'Energy source breakdown' });
  await expect(breakdown.getByRole('row', { name: /Imports Other/i })).toBeVisible();
  await page.getByRole('combobox', { name: 'Quick filters' }).selectOption('Clean');
  await expect(breakdown.getByRole('rowheader')).toHaveCount(5);
  await expect(breakdown.getByRole('rowheader', { name: 'Imports' })).toHaveCount(0);
  await page
    .getByRole('combobox', { name: 'Day', exact: true })
    .selectOption({ label: 'Tomorrow' });
  await expect(breakdown.getByRole('columnheader', { name: 'Today' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Chart type' }).selectOption('clean');
  await expect(page.getByRole('heading', { name: /Clean energy comparison/ })).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(breakdown.getByRole('rowheader')).toHaveCount(9);
});

test('planner pre-fills the recommended date, start time, and requested duration', async ({
  page,
}) => {
  await page.goto('/charging-planner');
  const recommendation = page.getByRole('region', { name: 'Recommended charging window' });
  await expect(recommendation.getByText('86.2%')).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Charging window timeline' })
      .getByText('86.2%', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '6h', exact: true }).click();
  await page.getByRole('button', { name: 'Find optimal window' }).click();
  await expect(recommendation.getByText('6 hours')).toBeVisible();
  await recommendation.getByRole('button', { name: 'Reserve charger' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByLabel('Reservation date')).toHaveValue(/^2026-12-0[56]$/);
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue(/^\d{2}:\d{2}$/);
  await expect(dialog.getByRole('button', { name: '6h' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: '4h' }).click();
  await expect(dialog.getByText('4 hours')).toBeVisible();
});

test('station filter opens the matching schedule and selects that station for booking', async ({
  page,
}) => {
  await page.goto('/charging-stations');
  await page.getByRole('searchbox', { name: 'Search stations' }).fill('Manchester');
  await expect(page.getByRole('rowheader')).toHaveCount(1);
  await expect(page.getByRole('columnheader', { name: 'Availability (now)' })).toBeVisible();
  await page.getByRole('button', { name: 'Reserve EV-002' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByRole('combobox', { name: 'Charging station' })).toHaveValue('EV-002');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('link', { name: 'Schedule for EV-002' }).click();
  await expect(page).toHaveURL(/reservation-calendar\?station=EV-002$/);
  await expect(page.getByRole('combobox', { name: 'Filter by charging station' })).toHaveValue(
    'EV-002',
  );
  await expect(page.getByText('1 station', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByRole('link', { name: /Open RES-1043/ })).toBeVisible();
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.getByText('01 Dec – 31 Dec 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Next period' }).click();
  await expect(page.getByText('01 Jan – 31 Jan 2027')).toBeVisible();
});

test('rejects a conflicting period, then creates and cancels an overnight demo reservation', async ({
  page,
}) => {
  await page.goto('/charging-stations');
  await page.getByRole('button', { name: 'Reserve EV-002' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await dialog.getByLabel('Reservation date').fill('2026-12-05');
  await dialog.getByLabel('Start time', { exact: true }).fill('23:30');
  await dialog.getByRole('button', { name: '2h', exact: true }).click();
  await expect(dialog.getByText('06 Dec 2026, 01:30')).toBeVisible();
  await expect(dialog.getByText(/already reserved during part/)).toBeVisible();
  const submit = dialog.getByRole('button', { name: 'Create reservation' });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Charging station' }).selectOption('EV-005');
  await expect(dialog.getByText('Station available in demo schedule')).toBeVisible();
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Demo reservation RES-1053 created.')).toBeVisible();

  await page.getByRole('link', { name: 'Schedule for EV-005' }).click();
  await page.getByRole('button', { name: 'Next period' }).click();
  await page.getByRole('link', { name: /Open RES-1053, 05 Dec, 23:30 – 06 Dec, 01:30/ }).click();
  await expect(page).toHaveURL(/my-reservations\?reservation=RES-1053$/);
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  await expect(details.getByText('06 Dec 2026, 01:30')).toBeVisible();
  await details.getByRole('button', { name: 'Cancel reservation' }).click();
  await page
    .getByRole('dialog', { name: 'Cancel reservation' })
    .getByRole('button', { name: 'Confirm cancellation' })
    .click();
  await expect(page.getByText('Demo reservation RES-1053 cancelled.')).toBeVisible();
  await expect(details.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(details.getByRole('button', { name: 'Cancel reservation' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Reservation Calendar', exact: true }).click();
  await page.getByRole('button', { name: 'Next period' }).click();
  await expect(page.getByRole('link', { name: /Open RES-1053/ })).toHaveCount(0);
});

test('calendar offers an available station for the recommended window', async ({ page }) => {
  await page.goto('/reservation-calendar');
  await page
    .getByRole('button', { name: 'Reserve recommended window at Bristol Temple Meads' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog.getByRole('combobox', { name: 'Charging station' })).toHaveValue('EV-005');
  await expect(dialog.getByLabel('Start time', { exact: true })).toHaveValue('02:00');
  await expect(dialog.getByRole('status')).toContainText('Station available in demo schedule');
});

test('shows only owned reservations and supports board grouping and exported details', async ({
  page,
}) => {
  await page.goto('/my-reservations');
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Upcoming', exact: true })).toBeVisible();
  await expect(page.getByText('RES-1051')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Group by' }).selectOption('station');
  await page
    .getByRole('region', { name: 'London Central', exact: true })
    .getByRole('button', { name: /RES-1042/ })
    .click();
  const details = page.getByRole('complementary', { name: 'Reservation details' });
  const download = page.waitForEvent('download');
  await details.getByRole('button', { name: 'Export to calendar' }).click();
  expect((await download).suggestedFilename()).toBe('RES-1042.ics');
});
