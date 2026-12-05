import { expect, test } from '@playwright/test';

const frontendUrl = process.env.EV_TEST_STAGE4_FRONTEND_URL;

test('stage-four REST station list renders the seeded stations from the running backend', async ({
  page,
}) => {
  test.skip(!frontendUrl, 'Set EV_TEST_STAGE4_FRONTEND_URL to a running frontend in REST mode.');
  const [stationResponse] = await Promise.all([
    page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/charging-stations' && response.ok(),
    ),
    page.goto(new URL('/charging-stations', frontendUrl).toString()),
  ]);
  const table = page.getByRole('table', { name: 'Charging stations' });

  await expect(table.getByRole('row', { name: /EV-001/ })).toContainText('London Central');
  await expect(table.getByRole('row', { name: /EV-002/ })).toContainText('Manchester City Centre');
  await expect(table.getByRole('row', { name: /EV-003/ })).toContainText('Birmingham New Street');
  expect(stationResponse.headers()['content-type']).toContain('application/json');
});
