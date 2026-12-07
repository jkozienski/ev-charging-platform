import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { createDatabasePool } from '../../src/config/database.ts';
import { readDatabaseUrl } from '../../src/config/environment.ts';
import { migrateDatabase } from '../../src/config/migrations.ts';
import { createStationRepository } from '../../src/repositories/charging-stations.ts';
import { checkDatabase } from '../../src/repositories/health.ts';
import { seedStations } from '../../src/repositories/seed-stations.ts';
import { createStationService } from '../../src/services/charging-stations.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

test(
  'isolated PostgreSQL migration, schema constraints, and station API',
  { timeout: 45_000 },
  async (context) => {
    const connectionString = readDatabaseUrl(process.env, 'TEST_DATABASE_URL');
    const pool = createDatabasePool(connectionString);
    const schema = `stage4_${randomUUID().replaceAll('-', '')}`;

    try {
      await pool.query(`CREATE SCHEMA "${schema}"`);
      try {
        const applied = await migrateDatabase(connectionString, schema);
        assert.ok(applied.some((migration) => migration.name === '001_initial_schema'));
        assert.equal((await migrateDatabase(connectionString, schema)).length, 0);

        const client = await pool.connect();
        try {
          await client.query(`SET search_path TO "${schema}"`);

          await context.test(
            'seeds three stations, preserves existing data, and returns it over HTTP',
            async (context) => {
              assert.equal(await seedStations(client), 3);
              await client.query(
                `UPDATE charging_stations SET power_kw = 60, maintenance_start = $1, maintenance_end = $2 WHERE id = $3`,
                ['2026-07-01T10:00:00+01:00', '2026-07-01T11:00:00+01:00', 'EV-003'],
              );
              assert.equal(await seedStations(client), 0);

              const request = await serve(
                context,
                createApp({
                  corsOrigins: [],
                  checkDatabase: () => checkDatabase(client),
                  listStations: createStationService(createStationRepository(client)),
                  getEnergyMix: async () => assert.fail('Unexpected forecast query'),
                  findChargingWindows: async () => assert.fail('Unexpected optimizer query'),
                  recommendDeparture: async () => assert.fail('Unexpected departure plan'),
                  reservations: unusedReservations,
                  logger: () => {},
                }),
              );
              const health = await request('/api/health');
              assert.equal(health.status, 200);
              assert.deepEqual(await health.json(), { status: 'ok' });

              const response = await request('/api/charging-stations');
              assert.equal(response.status, 200);
              assert.deepEqual(await response.json(), [
                {
                  id: 'EV-001',
                  name: 'EV Station 01',
                  location: 'London Central',
                  connector: 'CCS2',
                  power: 150,
                  maintenance: null,
                },
                {
                  id: 'EV-002',
                  name: 'EV Station 02',
                  location: 'Manchester City Centre',
                  connector: 'CCS2',
                  power: 120,
                  maintenance: null,
                },
                {
                  id: 'EV-003',
                  name: 'EV Station 03',
                  location: 'Birmingham New Street',
                  connector: 'Type 2',
                  power: 60,
                  maintenance: {
                    start: '2026-07-01T09:00:00.000Z',
                    end: '2026-07-01T10:00:00.000Z',
                  },
                },
              ]);
            },
          );

          await context.test(
            'rejects invalid maintenance periods and reservation records',
            async () => {
              await assert.rejects(
                client.query(
                  `UPDATE charging_stations SET maintenance_start = now() WHERE id = 'EV-001'`,
                ),
                { code: '23514', constraint: 'charging_stations_maintenance_period' },
              );
              await client.query('INSERT INTO reservation_sessions(token_hash) VALUES ($1)', [
                Buffer.alloc(32),
              ]);
              const insert = (stationId: string, duration: number, end: string) =>
                client.query(
                  `
            INSERT INTO reservations (station_id, owner_token_hash, starts_at, ends_at, duration_hours)
            VALUES ($1, $2, $3, $4, $5) RETURNING id
          `,
                  [stationId, Buffer.alloc(32), '2026-10-25T01:30:00+01:00', end, duration],
                );

              await assert.rejects(insert('UNKNOWN', 1, '2026-10-25T01:30:00Z'), { code: '23503' });
              await assert.rejects(insert('EV-001', 0, '2026-10-25T00:30:00Z'), { code: '23514' });
              await assert.rejects(insert('EV-001', 1, '2026-10-25T02:30:00Z'), {
                code: '23514',
                constraint: 'reservations_period',
              });
              const valid = await insert('EV-001', 1, '2026-10-25T01:30:00Z');
              assert.equal(valid.rowCount, 1);
            },
          );
        } finally {
          client.release();
        }
      } finally {
        await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
    } finally {
      await pool.end();
    }
  },
);
