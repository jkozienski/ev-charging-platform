import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ConfigurationError,
  readDatabaseUrl,
  readForecastConfig,
  readServerConfig,
  readTrustedProxies,
} from '../../src/config/environment.ts';

const pooled = 'postgresql://role:example@ep-test-pooler.example.com/testdb?sslmode=verify-full';
const direct = 'postgresql://role:example@ep-test.example.com/testdb?sslmode=verify-full';

test('only trusts explicitly configured proxy IPs and CIDR ranges', () => {
  assert.deepEqual(readTrustedProxies({}), []);
  assert.deepEqual(readTrustedProxies({ TRUST_PROXY: ' 192.0.2.4, 198.51.100.0/24, ::1/128 ' }), [
    '192.0.2.4',
    '198.51.100.0/24',
    '::1/128',
  ]);
  for (const value of ['true', '1', '0.0.0.0/0', '::/0', '192.0.2.1/33', '::1/129', '192.0.2.4,']) {
    assert.throws(() => readTrustedProxies({ TRUST_PROXY: value }), ConfigurationError);
  }
});

test('validates forecast timeouts and converts cache durations to milliseconds', () => {
  assert.deepEqual(readForecastConfig({}), {
    timeoutMs: 5000,
    ttlMs: 1_800_000,
    maxStaleAgeMs: 7_200_000,
  });
  assert.deepEqual(
    readForecastConfig({
      CARBON_INTENSITY_TIMEOUT_MS: '1000',
      FORECAST_CACHE_TTL_SECONDS: '10',
      FORECAST_CACHE_MAX_AGE_SECONDS: '20',
    }),
    { timeoutMs: 1000, ttlMs: 10_000, maxStaleAgeMs: 20_000 },
  );
  assert.throws(() => readForecastConfig({ CARBON_INTENSITY_TIMEOUT_MS: '0' }), ConfigurationError);
  assert.throws(
    () => readForecastConfig({ FORECAST_CACHE_TTL_SECONDS: '1.5' }),
    ConfigurationError,
  );
  assert.throws(
    () => readForecastConfig({ FORECAST_CACHE_MAX_AGE_SECONDS: '1' }),
    ConfigurationError,
  );
});

test('reads the runtime URL and defaults without needing the migration URL', () => {
  assert.deepEqual(readServerConfig({ DATABASE_URL: pooled }), {
    databaseUrl: pooled,
    port: 3000,
    corsOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  });
});

test('accepts a configured port and normalizes duplicate allowed origins', () => {
  const config = readServerConfig({
    DATABASE_URL: pooled,
    NODE_ENV: 'production',
    PORT: '8080',
    CORS_ORIGINS:
      ' https://planner.example.com, https://preview.example.com,https://planner.example.com ',
  });
  assert.equal(config.port, 8080);
  assert.deepEqual(config.corsOrigins, [
    'https://planner.example.com',
    'https://preview.example.com',
  ]);
});

test('validates missing and malformed database URLs without including the value in errors', () => {
  assert.throws(() => readServerConfig({}), { message: 'DATABASE_URL is required.' });
  for (const invalid of [
    'bad-secret',
    'https://role:bad-secret@example.com/testdb',
    'postgresql://role:bad%secret@example.com/testdb',
    'postgresql://role:bad-secret@example.com',
    'postgresql://role:bad-secret@example.com/testdb#fragment',
    'postgresql://example.com/testdb',
  ]) {
    assert.throws(() => readServerConfig({ DATABASE_URL: invalid }), {
      message: 'DATABASE_URL must be a PostgreSQL connection URL.',
    });
  }
});

test('requires a separate direct URL for migrations and rejects a Neon pooler endpoint', () => {
  assert.equal(readDatabaseUrl({ DATABASE_URL_DIRECT: direct }, 'DATABASE_URL_DIRECT'), direct);
  assert.throws(() => readDatabaseUrl({ DATABASE_URL: pooled }, 'DATABASE_URL_DIRECT'), {
    message: 'DATABASE_URL_DIRECT is required.',
  });
  assert.throws(() => readDatabaseUrl({ DATABASE_URL_DIRECT: pooled }, 'DATABASE_URL_DIRECT'), {
    message: 'DATABASE_URL_DIRECT must use the direct PostgreSQL endpoint.',
  });
});

test('rejects invalid modes, ports and unrestricted or non-origin CORS values', () => {
  const runtime = { DATABASE_URL: pooled };
  assert.throws(() => readServerConfig({ ...runtime, NODE_ENV: 'staging' }), ConfigurationError);
  for (const port of ['0', '65536', '', '1.5', '0xBB8']) {
    assert.throws(() => readServerConfig({ ...runtime, PORT: port }), ConfigurationError);
  }
  for (const origins of ['*', '', 'null', 'https://example.com/app', 'https://user@example.com']) {
    assert.throws(
      () => readServerConfig({ ...runtime, CORS_ORIGINS: origins }),
      ConfigurationError,
    );
  }
  assert.throws(() => readServerConfig({ ...runtime, NODE_ENV: 'production' }), ConfigurationError);
});
