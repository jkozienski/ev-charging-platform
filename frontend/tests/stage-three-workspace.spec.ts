import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Europe/Warsaw' });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-04T12:07:00Z'));
});

test('overview combines the forecast, incomplete coverage and upcoming demo reservations', async ({
  page,
}) => {
  await page.goto('/overview');
  await expect(page.getByRole('heading', { name: 'Energy Overview' })).toBeVisible();
  const chart = page.getByRole('img', { name: 'Half-hourly clean energy forecast chart' });
  await expect(chart).toBeVisible();
  const currentTime = chart.locator('.overview-chart__now');
  await expect(currentTime.locator('title')).toHaveText(/Current time · .*13:07/);
  expect(Number(await currentTime.getAttribute('x1'))).toBeCloseTo(43 + (727 / 4320) * 805);
  await expect(
    page.getByRole('paragraph').filter({ hasText: 'Missing forecast intervals: 1' }),
  ).toBeVisible();
  const table = page.getByRole('table', { name: 'Next upcoming reservations' });
  await expect(table.getByRole('rowheader')).toHaveCount(2);
  await table.getByRole('link', { name: 'RES-1042' }).click();
  await expect(page.getByRole('complementary', { name: 'Reservation details' })).toContainText(
    '05 Dec 2026, 02:00',
  );
});

test('Polish language and dark appearance persist across reloads, including dates and form feedback', async ({
  page,
}) => {
  await page.goto('/overview');
  await page.getByRole('button', { name: 'Switch to Polish' }).click();
  await page.getByRole('button', { name: 'Włącz ciemny motyw' }).click();
  await page.reload();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', 'pl');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { name: 'Przegląd energii' })).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Wykres półgodzinnej prognozy czystej energii' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Podsumowanie energii' })).toContainText(/gru/);
  await page.getByRole('button', { name: 'Utwórz rezerwację' }).click();
  const dialog = page.getByRole('dialog', { name: 'Utwórz rezerwację' });
  await dialog.getByRole('combobox', { name: 'Stacja ładowania' }).selectOption('EV-001');
  await dialog.getByLabel('Data rezerwacji').fill('2026-12-05');
  await dialog.getByLabel('Godzina rozpoczęcia', { exact: true }).fill('02:00');
  await expect(dialog.getByRole('status')).toContainText('Stacja jest już zarezerwowana');
  await expect(dialog.getByRole('button', { name: 'Utwórz rezerwację' })).toBeDisabled();
  await expect(dialog).toContainText(/05 gru 2026/);
  await dialog.getByRole('button', { name: 'Wróć', exact: true }).click();
  await page.getByRole('button', { name: 'Przełącz na język angielski' }).click();
  await expect(page.getByRole('heading', { name: 'Energy Overview' })).toBeVisible();
});

test('compact workspace keeps navigation, theme and language reachable without page overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/overview');
  await expect(page.locator('.energy-api--mobile')).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await sidebar.getByRole('link', { name: 'Reservation Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Reservation Calendar' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toBeHidden();
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch to Polish' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Switch to Polish' }).click();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/charging-planner');
  await expect(page.getByRole('region', { name: 'Oś czasu okien ładowania' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('the larger workspace fits reservation rows and booking controls on narrow screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/my-reservations');
  await page.getByRole('button', { name: 'Switch to Polish' }).click();
  await expect(page.getByRole('heading', { name: 'Moje rezerwacje' })).toBeVisible();
  await expect(page.locator('.reservation-group').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.locator('body')).toHaveCSS('font-size', '17.5px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const [brandEnd, actionsStart] = await Promise.all([
    page
      .locator('.global-header__brand')
      .evaluate((element) => element.getBoundingClientRect().right),
    page
      .locator('.global-header__actions')
      .evaluate((element) => element.getBoundingClientRect().left),
  ]);
  expect(brandEnd).toBeLessThan(actionsStart);

  await page.getByRole('button', { name: 'Przełącz na język angielski' }).click();
  await page.getByRole('banner').getByRole('button', { name: 'Create reservation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  await expect(dialog).toBeVisible();
  const actionsFit = await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll('.dialog__footer button')).every((button) => {
      const { left, right } = button.getBoundingClientRect();
      return left >= bounds.left && right <= bounds.right;
    });
  });
  expect(actionsFit).toBe(true);
});
