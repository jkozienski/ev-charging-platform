import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { issueSessionToken } from '../../src/utils/reservation-session.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

const origin = 'http://localhost:5173';
const createBody = { stationId: 'EV-001', start: '2027-12-01T10:00:00Z', duration: 1 };

function makeApp(
  reservations: Parameters<typeof createApp>[0]['reservations'] = unusedReservations,
) {
  return createApp({
    corsOrigins: [origin],
    secureCookies: true,
    reservations,
    checkDatabase: async () => {},
    listStations: async () => [],
    getEnergyMix: async () => assert.fail('Unexpected forecast query'),
    findChargingWindows: async () => assert.fail('Unexpected optimizer query'),
    recommendDeparture: async () => assert.fail('Unexpected departure plan'),
    logger: () => {},
  });
}

test('rejects cross-origin writes, malformed JSON, unsupported content, and oversized bodies', async (context) => {
  const request = await serve(context, makeApp());
  for (const [headers, requestBody, status, code] of [
    [
      { Origin: 'https://other.example', 'Content-Type': 'application/json' },
      JSON.stringify(createBody),
      403,
      'ORIGIN_FORBIDDEN',
    ],
    [
      { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
      JSON.stringify(createBody),
      403,
      'ORIGIN_FORBIDDEN',
    ],
    [
      { Origin: 'null', 'Content-Type': 'application/json' },
      JSON.stringify(createBody),
      403,
      'ORIGIN_FORBIDDEN',
    ],
    [
      { Origin: origin, 'Content-Type': 'text/plain' },
      JSON.stringify(createBody),
      415,
      'UNSUPPORTED_RESERVATION_MEDIA_TYPE',
    ],
    [
      { Origin: origin, 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
      JSON.stringify(createBody),
      415,
      'UNSUPPORTED_RESERVATION_MEDIA_TYPE',
    ],
    [
      { Origin: origin, 'Content-Type': 'application/json' },
      '{invalid',
      400,
      'INVALID_RESERVATION',
    ],
    [
      { Origin: origin, 'Content-Type': 'application/json' },
      JSON.stringify({ ...createBody, padding: 'x'.repeat(9_000) }),
      413,
      'RESERVATION_BODY_TOO_LARGE',
    ],
    [
      { Origin: origin, 'Content-Type': 'application/json' },
      JSON.stringify({ ...createBody, owner: 'self' }),
      400,
      'INVALID_RESERVATION',
    ],
  ] as const) {
    const response = await request('/api/reservations', {
      method: 'POST',
      headers,
      body: requestBody,
    });
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }
});

test('permits credentialed requests only for listed origins and sets a production host cookie', async (context) => {
  const token = issueSessionToken();
  const request = await serve(
    context,
    makeApp({
      ...unusedReservations,
      create: async () => ({
        token,
        reservation: {
          id: '2aee7747-8fa9-4adf-8492-db81b1276774',
          owner: 'self' as const,
          clean: null,
          cancelled: false,
          ...createBody,
          end: '2027-12-01T11:00:00Z',
        },
      }),
    }),
  );
  const preflight = await request('/api/reservations', {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'PATCH',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /PATCH/);
  const denied = await request('/api/reservations', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://other.example',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const response = await request('/api/reservations', {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(createBody),
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const cookie = response.headers.get('set-cookie') ?? '';
  assert.ok(cookie.startsWith(`__Host-ev-reservation-session=${token};`));
  for (const attribute of ['Path=/', 'Max-Age=31536000', 'Secure', 'HttpOnly', 'SameSite=Lax']) {
    assert.ok(cookie.split('; ').includes(attribute));
  }
  assert.doesNotMatch(cookie, /Domain=/i);
  assert.ok(!(await response.text()).includes(token));
});
