import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Pool } from 'pg';
import { createApp } from '../../src/create-app.ts';
import { readDatabaseUrl } from '../../src/config/environment.ts';
import { migrateDatabase } from '../../src/config/migrations.ts';
import { createReservationRepository } from '../../src/repositories/reservations.ts';
import { seedStations } from '../../src/repositories/seed-stations.ts';
import { createReservationService } from '../../src/services/reservations.ts';
import { hourMs, isoInstant } from '../../src/utils/london-time.ts';
import { hashSessionToken } from '../../src/utils/reservation-session.ts';
import { serve } from '../fixtures/http.ts';

const prefix = '/api/reservations';
const json = { 'Content-Type': 'application/json' };

function makeRequest(context: TestContext, pool: Pool) {
  return serve(
    context,
    createApp({
      corsOrigins: [],
      checkDatabase: async () => assert.fail('Unexpected health request'),
      listStations: async () => assert.fail('Unexpected station list request'),
      getEnergyMix: async () => assert.fail('Reservations must be independent of forecasts'),
      findChargingWindows: async () => assert.fail('Reservations must be independent of forecasts'),
      recommendDeparture: async () => assert.fail('Unexpected departure plan'),
      reservations: createReservationService(createReservationRepository(pool)),
      logger: () => {},
    }),
  );
}

function create(
  request: Awaited<ReturnType<typeof makeRequest>>,
  stationId: string,
  start: number,
  duration = 1,
  cookie = '',
) {
  return request(prefix, {
    method: 'POST',
    headers: { ...json, Cookie: cookie },
    body: JSON.stringify({ stationId, start: isoInstant(start), duration }),
  });
}

function cancel(request: Awaited<ReturnType<typeof makeRequest>>, id: string, cookie = '') {
  return request(`${prefix}/${id}`, {
    method: 'PATCH',
    headers: { ...json, Cookie: cookie },
    body: JSON.stringify({ cancelled: true }),
  });
}

function availability(
  request: Awaited<ReturnType<typeof makeRequest>>,
  stationId: string,
  start: number,
  hours = 1,
) {
  const query = new URLSearchParams({
    start: isoInstant(start),
    end: isoInstant(start + hours * hourMs),
  });
  return request(`/api/charging-stations/${stationId}/availability?${query}`);
}

function session(response: Response) {
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  assert.match(cookie, /^ev-reservation-session=/);
  return cookie;
}

test(
  'isolated PostgreSQL reservation lifecycle and concurrency',
  { timeout: 45_000 },
  async (context) => {
    const connectionString = readDatabaseUrl(process.env, 'TEST_DATABASE_URL');
    const schema = `reservations_${randomUUID().replaceAll('-', '')}`;
    const admin = new Pool({
      connectionString,
      connectionTimeoutMillis: 5000,
      enableChannelBinding: true,
    });
    const connectToSchema = () =>
      new Pool({
        connectionString,
        connectionTimeoutMillis: 5000,
        enableChannelBinding: true,
        onConnect: async (client) => {
          await client.query(`SET search_path TO "${schema}"`);
        },
      });

    try {
      await admin.query(`CREATE SCHEMA "${schema}"`);
      try {
        await migrateDatabase(connectionString, schema);
        const pool = connectToSchema();
        try {
          assert.equal(await seedStations(pool), 3);
          const base = Date.now() + 24 * hourMs;

          await context.test(
            'creates and persists reservations across API instances and isolates ownership',
            async (context) => {
              const first = await makeRequest(context, pool);
              assert.deepEqual(await (await first(prefix)).json(), []);
              const supplied = `ev-reservation-session=${'A'.repeat(43)}`;
              const created = await create(first, 'EV-001', base, 2, supplied);
              assert.equal(created.status, 201);
              const cookie = session(created);
              assert.notEqual(cookie, supplied);
              const reservation = await created.json();
              assert.equal(reservation.stationId, 'EV-001');
              assert.equal(reservation.owner, 'self');
              assert.equal(reservation.start, isoInstant(base));
              assert.equal(reservation.end, isoInstant(base + 2 * hourMs));

              const newPool = connectToSchema();
              context.after(() => newPool.end());
              const second = await makeRequest(context, newPool);
              assert.deepEqual(
                await (await second(prefix, { headers: { Cookie: cookie } })).json(),
                [reservation],
              );
              assert.deepEqual(await (await second(`${prefix}?scope=schedule`)).json(), [
                { ...reservation, owner: 'other' },
              ]);
              assert.deepEqual(
                await (
                  await second(`${prefix}?scope=mine`, { headers: { Cookie: supplied } })
                ).json(),
                [],
              );
              assert.equal((await cancel(second, reservation.id)).status, 403);
              const missing = await cancel(second, randomUUID(), cookie);
              assert.equal(missing.status, 404);
              assert.equal((await missing.json()).code, 'RESERVATION_NOT_FOUND');

              const adjacent = await create(second, 'EV-001', base + 2 * hourMs, 1, cookie);
              assert.equal(adjacent.status, 201);
              assert.equal(adjacent.headers.get('set-cookie'), null);
              const unavailable = await availability(second, 'EV-001', base);
              assert.deepEqual(await unavailable.json(), { availability: 'occupied', clean: null });
              assert.equal((await cancel(second, reservation.id, cookie)).status, 204);
              assert.equal((await cancel(second, reservation.id, cookie)).status, 204);
              assert.equal(
                (await (await availability(second, 'EV-001', base)).json()).availability,
                'available',
              );
              assert.ok(
                (await (await second(prefix, { headers: { Cookie: cookie } })).json()).some(
                  (item: { id: string; cancelled: boolean }) =>
                    item.id === reservation.id && item.cancelled,
                ),
              );
              assert.ok(
                !(await (await second(`${prefix}?scope=schedule`)).json()).some(
                  (item: { id: string }) => item.id === reservation.id,
                ),
              );
              assert.equal((await create(second, 'EV-001', base, 2)).status, 201);
            },
          );

          await context.test(
            'rejects invalid stations, past starts, maintenance and unauthorized cancellation',
            async (context) => {
              const start = base + 12 * hourMs;
              const request = await makeRequest(context, pool);
              assert.equal((await create(request, 'UNKNOWN', start)).status, 404);
              assert.equal((await availability(request, 'UNKNOWN', start)).status, 404);
              assert.equal((await create(request, 'EV-002', Date.now() - hourMs)).status, 400);
              assert.equal((await create(request, 'EV-002', start, 7)).status, 400);
              await pool.query(
                `UPDATE charging_stations SET maintenance_start = $1, maintenance_end = $2 WHERE id = 'EV-002'`,
                [new Date(start), new Date(start + hourMs)],
              );
              assert.deepEqual(await (await availability(request, 'EV-002', start)).json(), {
                availability: 'unavailable',
                clean: null,
              });
              const blocked = await create(request, 'EV-002', start);
              assert.equal(blocked.status, 409);
              assert.equal((await blocked.json()).code, 'STATION_UNAVAILABLE');

              const after = await create(request, 'EV-002', start + hourMs);
              assert.equal(after.status, 201);
              const owner = session(after);
              const other = await create(request, 'EV-003', start);
              assert.equal(other.status, 201);
              const { blockingPeriods } = createReservationRepository(pool);
              const range = { stationId: 'EV-002', start, end: start + 2 * hourMs };
              assert.deepEqual(
                (await blockingPeriods(range)).sort((a, b) => a.start - b.start),
                [
                  { start, end: start + hourMs },
                  { start: start + hourMs, end: start + 2 * hourMs },
                ],
              );
              assert.deepEqual(
                await blockingPeriods({ ...range, start: range.end, end: range.end + hourMs }),
                [],
              );
              const otherOwner = session(other);
              const booking = await after.json();
              const forbidden = await cancel(request, booking.id, otherOwner);
              assert.equal(forbidden.status, 403);
              assert.equal((await forbidden.json()).code, 'RESERVATION_FORBIDDEN');
              assert.deepEqual(
                await (await request(prefix, { headers: { Cookie: owner } })).json(),
                [booking],
              );

              const tokenHash = hashSessionToken(owner.split('=')[1] ?? '');
              const oldStart = new Date(Date.now() - 3 * hourMs);
              const { rows } = await pool.query<{ id: string }>(
                `
            INSERT INTO reservations (station_id, owner_token_hash, starts_at, ends_at, duration_hours)
            VALUES ('EV-002', $1, $2, $3, 1) RETURNING id
          `,
                [tokenHash, oldStart, new Date(oldStart.getTime() + hourMs)],
              );
              assert.ok(rows[0]);
              const past = await cancel(request, rows[0].id, owner);
              assert.equal(past.status, 409);
              assert.equal((await past.json()).code, 'RESERVATION_CANNOT_CANCEL');
              await pool.query(
                'UPDATE reservation_sessions SET expires_at = now() WHERE token_hash = $1',
                [tokenHash],
              );
              assert.deepEqual(
                await (await request(prefix, { headers: { Cookie: owner } })).json(),
                [],
              );
              assert.equal((await cancel(request, booking.id, owner)).status, 403);
            },
          );

          await context.test(
            'PostgreSQL permits only one concurrent booking for the same station and accepts another station',
            async (context) => {
              const start = base + 48 * hourMs;
              const request = await makeRequest(context, pool);
              const before = await pool.query<{ count: number }>(
                'SELECT count(*)::int AS count FROM reservation_sessions',
              );
              const results = await Promise.all([
                create(request, 'EV-001', start, 2),
                create(request, 'EV-001', start + hourMs, 2),
                create(request, 'EV-002', start, 2),
              ]);
              assert.deepEqual(results.map(({ status }) => status).sort(), [201, 201, 409]);
              const conflict = results.find(({ status }) => status === 409);
              assert.ok(conflict);
              assert.equal((await conflict.json()).code, 'RESERVATION_CONFLICT');
              assert.equal(conflict.headers.get('set-cookie'), null);
              const after = await pool.query<{ count: number }>(
                'SELECT count(*)::int AS count FROM reservation_sessions',
              );
              assert.equal(after.rows[0]?.count, (before.rows[0]?.count ?? 0) + 2);

              // A direct insert bypasses every service check and still hits the exclusion constraint.
              await assert.rejects(
                pool.query(
                  `
            INSERT INTO reservations (station_id, owner_token_hash, starts_at, ends_at, duration_hours)
            SELECT station_id, owner_token_hash, starts_at, ends_at, duration_hours
            FROM reservations WHERE station_id = 'EV-001' AND starts_at >= $1
          `,
                  [new Date(start)],
                ),
                { code: '23P01', constraint: 'reservations_no_overlap' },
              );
            },
          );
        } finally {
          await pool.end();
        }
      } finally {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
    } finally {
      await admin.end();
    }
  },
);
