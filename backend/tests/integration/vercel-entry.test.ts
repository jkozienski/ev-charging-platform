import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serve } from '../fixtures/http.ts';

test('the Vercel entrypoint exports a configured Express app with production routes', async (context) => {
  const origin = 'https://planner.example';
  process.env.NODE_ENV = 'production';
  process.env.CORS_ORIGINS = origin;
  process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:1/test?sslmode=disable';

  const { default: app } = await import('../../src/app.ts');
  const request = await serve(context, app);
  const response = await request('/api/reservations', {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
  assert.match(response.headers.get('strict-transport-security') ?? '', /max-age=\d+/);

  const departure = await request('/api/charging-plans/recommendations', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(departure.status, 400);
  assert.equal(departure.headers.get('access-control-allow-origin'), origin);
  assert.equal((await departure.json()).code, 'INVALID_CHARGING_PLAN');

  const missing = await request('/api/unknown');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'NOT_FOUND');
});
