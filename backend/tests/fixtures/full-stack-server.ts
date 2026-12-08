import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { isAbsolute } from 'node:path';
import express from 'express';
import { Pool } from 'pg';
import { createApp } from '../../src/create-app.ts';
import { readDatabaseUrl } from '../../src/config/environment.ts';
import { migrateDatabase } from '../../src/config/migrations.ts';
import {
  createCarbonForecastClient,
  createCarbonIntensityClient,
} from '../../src/integrations/carbon-intensity.ts';
import { createStationRepository } from '../../src/repositories/charging-stations.ts';
import { checkDatabase } from '../../src/repositories/health.ts';
import { createReservationRepository } from '../../src/repositories/reservations.ts';
import { seedStations } from '../../src/repositories/seed-stations.ts';
import { createStationService } from '../../src/services/charging-stations.ts';
import { createChargingWindowService } from '../../src/services/charging-windows.ts';
import { createDeparturePlanner } from '../../src/services/departure-planner.ts';
import { createEnergyMixService } from '../../src/services/energy-mix.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import { createReservationService } from '../../src/services/reservations.ts';
import { halfHourMs, hourMs, londonDate, londonMidnight } from '../../src/utils/london-time.ts';
import { carbonRow, completeMix, generationRow } from './generation.ts';

async function serveFixture(dir: string, connectionString: string) {
  const schema = `browser_${randomUUID().replaceAll('-', '')}`;
  const connection = {
    connectionString,
    connectionTimeoutMillis: 5000,
    enableChannelBinding: true,
  };
  const admin = new Pool(connection);
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    try {
      await migrateDatabase(connectionString, schema);
      const pool = new Pool({
        ...connection,
        onConnect: async (client) => {
          await client.query(`SET search_path TO "${schema}"`);
        },
      });
      try {
        await seedStations(pool);
        // Use a fixed test clock with future dates even if the suite starts before midnight.
        const today = londonDate(Date.now()).add({ days: 1 });
        const start = londonMidnight(today);
        const now = start + 8 * hourMs;
        const thirdDay = londonMidnight(today.add({ days: 2 }));
        const rows: ReturnType<typeof generationRow>[] = [];
        const carbonRows: ReturnType<typeof carbonRow>[] = [];
        for (let time = start - halfHourMs; time < thirdDay + 3 * hourMs; time += halfHourMs) {
          const mix =
            time >= thirdDay - hourMs && time < thirdDay + hourMs
              ? { ...completeMix, wind: 55, gas: 5 }
              : completeMix;
          rows.push(generationRow(time, mix));
          carbonRows.push(carbonRow(time, time >= now + 2 * hourMs ? 50 : 300));
        }
        const client = createCarbonIntensityClient({
          timeoutMs: 5000,
          fetcher: async () => Response.json({ data: rows }),
        });
        const forecasts = createForecastService(
          client,
          { ttlMs: hourMs, maxStaleAgeMs: 2 * hourMs },
          () => now,
        );
        const carbon = createForecastService(
          createCarbonForecastClient({
            timeoutMs: 5000,
            fetcher: async () => Response.json({ data: carbonRows }),
          }),
          { ttlMs: hourMs, maxStaleAgeMs: 2 * hourMs },
          () => now,
        );
        const site = express();
        const server = site.listen(0, '127.0.0.1');
        try {
          await once(server, 'listening');
          const address = server.address();
          if (!address || typeof address === 'string') throw new Error('No fixture listener.');
          const url = `http://127.0.0.1:${address.port}`;
          const listStations = createStationService(createStationRepository(pool));
          const reservationRepository = createReservationRepository(pool);
          const api = createApp({
            corsOrigins: [url],
            checkDatabase: () => checkDatabase(pool),
            listStations,
            reservations: createReservationService(reservationRepository, () => now, forecasts),
            getEnergyMix: createEnergyMixService(forecasts),
            findChargingWindows: createChargingWindowService(forecasts, () => now),
            recommendDeparture: createDeparturePlanner(
              {
                listStations,
                blockingPeriods: reservationRepository.blockingPeriods,
                getCarbonForecast: carbon.getForecast,
                getGenerationForecast: forecasts.getForecast,
                efficiency: 0.9,
              },
              () => now,
            ),
            logger: () => {},
          });
          site.use((req, res, next) => {
            if (req.path.startsWith('/api/')) api(req, res);
            else next();
          });
          site.use(express.static(dir));
          site.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: dir }));
          if (process.connected) {
            process.send?.({ url, now });
            await once(process, 'disconnect');
          }
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      } finally {
        await pool.end();
      }
    } finally {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    }
  } finally {
    await admin.end();
  }
}

try {
  const dir = process.argv[2];
  if (!dir || !isAbsolute(dir) || !process.send)
    throw new Error('Invalid browser fixture startup.');
  await serveFixture(dir, readDatabaseUrl(process.env, 'TEST_DATABASE_URL'));
} catch {
  console.error(
    'Browser fixture failed. Check the isolated TEST_DATABASE_URL and schema permissions.',
  );
  process.exitCode = 1;
  if (process.connected) process.disconnect?.();
}
