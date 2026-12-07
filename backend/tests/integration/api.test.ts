import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { DatabaseUnavailableError } from '../../src/errors/database-error.ts';
import type { Logger } from '../../src/middleware/logger.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

const allowedOrigin = 'http://localhost:5173';
const station = {
  id: 'TEST-001',
  name: 'Test station',
  location: 'London',
  power: 50,
  connector: 'CCS2',
  maintenance: null,
} as const;
const defaults = {
  corsOrigins: [allowedOrigin],
  checkDatabase: async () => {},
  listStations: async () => [station],
  getEnergyMix: async () => assert.fail('Unexpected forecast query'),
  findChargingWindows: async () => assert.fail('Unexpected optimizer query'),
  recommendDeparture: async () => assert.fail('Unexpected departure plan'),
  reservations: unusedReservations,
  logger: () => {},
};

test('health reports readiness, disables caching, and checks the dependency', async (context) => {
  let checks = 0;
  const request = await serve(
    context,
    createApp({
      ...defaults,
      checkDatabase: async () => {
        checks += 1;
      },
    }),
  );
  const response = await request('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.equal(checks, 1);
});

test('station list returns the frontend payload and a successful empty collection', async (context) => {
  let stations: (typeof station)[] = [station];
  const request = await serve(
    context,
    createApp({ ...defaults, listStations: async () => stations }),
  );
  const response = await request('/api/charging-stations');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [station]);

  stations = [];
  const empty = await request('/api/charging-stations');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), []);
});

test('CORS allows the configured origin and omits the header for other origins', async (context) => {
  const request = await serve(context, createApp(defaults));
  const allowed = await request('/api/charging-stations', { headers: { Origin: allowedOrigin } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), allowedOrigin);
  assert.match(allowed.headers.get('vary') ?? '', /\bOrigin\b/i);
  const denied = await request('/api/charging-stations', {
    headers: { Origin: 'https://elsewhere.example' },
  });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const preflight = await request('/api/charging-stations', {
    method: 'OPTIONS',
    headers: { Origin: allowedOrigin, 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /\bGET\b/);
});

test('adds protective headers and enables HSTS in production', async (context) => {
  const dev = await serve(context, createApp(defaults));
  const prod = await serve(context, createApp({ ...defaults, secureCookies: true }));
  const response = await dev('/api/missing');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('strict-transport-security'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(
    (await prod('/api/health')).headers.get('strict-transport-security') ?? '',
    /max-age=\d+/,
  );
});

test('limits reservation writes per IP across both write routes without affecting station reads', async (context) => {
  const request = await serve(context, createApp(defaults));
  for (let index = 0; index < 21; index += 1) {
    const create = index % 2 === 0;
    const response = await request(
      create ? '/api/reservations' : '/api/reservations/2aee7747-8fa9-4adf-8492-db81b1276774',
      {
        method: create ? 'POST' : 'PATCH',
        headers: {
          Origin: allowedOrigin,
          'Content-Type': 'application/json',
          'X-Forwarded-For': `192.0.2.${index + 1}`,
        },
        body: '{}',
      },
    );
    if (index < 20) {
      assert.equal(response.status, 400);
      continue;
    }
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('access-control-allow-origin'), allowedOrigin);
    assert.match(response.headers.get('retry-after') ?? '', /^\d+$/);
    assert.match(response.headers.get('ratelimit') ?? '', /reservation-writes/);
    assert.equal((await response.json()).code, 'RATE_LIMITED');
  }
  assert.equal((await request('/api/charging-stations')).status, 200);
});

test('limits API reads without counting health checks', async (context) => {
  const request = await serve(context, createApp(defaults));
  for (let index = 0; index < 120; index += 1) {
    const response = await request('/api/charging-stations');
    assert.equal(response.status, 200);
    await response.body?.cancel();
  }
  assert.equal((await request('/api/health')).status, 200);
  const limited = await request('/api/charging-stations');
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).code, 'RATE_LIMITED');
});

test('unsupported query parameters and routes produce consistent problem responses', async (context) => {
  const request = await serve(
    context,
    createApp({
      ...defaults,
      listStations: async () => assert.fail('Unexpected database query'),
    }),
  );
  const invalid = await request('/api/charging-stations?unexpected=value');
  const missing = await request('/api/missing');
  for (const [response, status, code] of [
    [invalid, 400, 'BAD_REQUEST'],
    [missing, 404, 'NOT_FOUND'],
  ] as const) {
    assert.equal(response.status, status);
    assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
    const body = await response.json();
    assert.equal(body.type, 'about:blank');
    assert.equal(body.status, status);
    assert.equal(body.code, code);
    assert.equal(body.requestId, response.headers.get('x-request-id'));
  }
});

test('health and station outages return 503 without leaking errors in responses or logs', async (context) => {
  const logs: Parameters<Logger>[1][] = [];
  const failure = async () => {
    throw new DatabaseUnavailableError('private database details');
  };
  const request = await serve(
    context,
    createApp({
      ...defaults,
      checkDatabase: failure,
      listStations: failure,
      logger: (_level, event) => logs.push(event),
    }),
  );
  for (const path of ['/api/health', '/api/charging-stations']) {
    const response = await request(path);
    assert.equal(response.status, 503);
    const requestId = response.headers.get('x-request-id');
    const problem = await response.json();
    assert.equal(problem.code, 'DATABASE_UNAVAILABLE');
    assert.equal(problem.detail, 'The database is temporarily unavailable.');
    assert.equal(problem.requestId, requestId);
    assert.ok(logs.some((entry) => entry.event === 'http.error' && entry.requestId === requestId));
    assert.ok(
      logs.some(
        (entry) =>
          entry.event === 'http.request' && entry.status === 503 && entry.requestId === requestId,
      ),
    );
    assert.doesNotMatch(JSON.stringify({ problem, logs }), /private database details/);
  }
});

test('unexpected errors return a sanitized 500', async (context) => {
  const request = await serve(
    context,
    createApp({
      ...defaults,
      listStations: async () => {
        throw new Error('private SQL');
      },
    }),
  );
  const response = await request('/api/charging-stations');
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    type: 'about:blank',
    title: 'Internal Server Error',
    status: 500,
    detail: 'The request could not be completed.',
    code: 'INTERNAL_ERROR',
    requestId: response.headers.get('x-request-id'),
  });
});
