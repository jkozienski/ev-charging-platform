import { expect, test } from '@playwright/test';

test('navigates through every workspace link and updates the current page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { name: 'Energy Overview' })).toBeVisible();

  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' });
  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(sidebar.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  const pages = [
    { name: 'Energy Mix', path: 'energy-mix', group: 'Planning' },
    { name: 'Charging Planner', path: 'charging-planner', group: 'Planning' },
    { name: 'Charging Stations', path: 'charging-stations', group: 'Charging' },
    { name: 'My Reservations', path: 'my-reservations', group: 'Charging' },
    { name: 'Reservation Calendar', path: 'reservation-calendar', group: 'Charging' },
    { name: 'Settings', path: 'settings' },
  ];

  for (const { name, path, group } of pages) {
    const link = sidebar.getByRole('link', { name });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/${path}$`));
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page).toHaveTitle(`${name} — EV Charging Planner`);
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(breadcrumbs.locator('[aria-current="page"]')).toHaveText(name);

    if (group) {
      await expect(breadcrumbs).toContainText(group);
    }
  }

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Reservation Calendar' })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'EV Charging Planner' }).click();
  await expect(page.getByRole('heading', { name: 'Energy Overview' })).toBeVisible();
});

test('restores a deep link after reload and provides a fallback for unknown routes', async ({
  page,
}) => {
  await page.goto('/charging-stations/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Charging Stations' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Charging Stations' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.goto('/missing-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('a[aria-current="page"]')).toHaveCount(0);
  await page.getByRole('link', { name: 'Return to Overview' }).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test('supports the skip link and keeping the sidebar collapsed across navigation', async ({
  page,
}) => {
  await page.goto('/overview');
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skipLink).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
  const sidebar = page.getByRole('navigation', { name: 'Sidebar navigation' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).toBeHidden();

  await page.getByRole('banner').getByRole('link', { name: 'EV Charging Planner' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(sidebar).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.getByRole('link', { name: 'Overview' })).toBeVisible();
});

test('opens the reservation dialog with keyboard focus and returns it on dismissal', async ({
  page,
}) => {
  await page.goto('/charging-planner');
  const trigger = page.getByRole('button', { name: 'Create reservation' });
  const dialog = page.getByRole('dialog', { name: 'Create reservation' });
  const close = dialog.getByRole('button', { name: 'Close dialog' });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });

  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('combobox', { name: 'Charging station' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/charging-planner$/);
});
