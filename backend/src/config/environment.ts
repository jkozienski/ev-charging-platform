import { isIP } from 'node:net';

export class ConfigurationError extends Error {}

export function readTrustedProxies(env: NodeJS.ProcessEnv): string[] {
  const configured = env.TRUST_PROXY?.trim();
  if (!configured) return [];
  const proxies = configured.split(',').map((address) => address.trim());
  for (const proxy of proxies) {
    const [address = '', prefix, ...extra] = proxy.split('/');
    const family = isIP(address);
    if (
      !family ||
      extra.length ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (family === 4 ? 32 : 128)))
    ) {
      throw new ConfigurationError(
        'TRUST_PROXY must contain comma-separated IP addresses or CIDR ranges.',
      );
    }
  }
  return proxies;
}

function positiveInt(value: string | undefined, variable: string, fallback: number, max: number) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < 1 || number > max) {
    throw new ConfigurationError(`${variable} must be an integer from 1 to ${max}.`);
  }
  return number;
}

export function readForecastConfig(env: NodeJS.ProcessEnv) {
  const timeoutMs = positiveInt(
    env.CARBON_INTENSITY_TIMEOUT_MS,
    'CARBON_INTENSITY_TIMEOUT_MS',
    5000,
    30_000,
  );
  const ttl = positiveInt(
    env.FORECAST_CACHE_TTL_SECONDS,
    'FORECAST_CACHE_TTL_SECONDS',
    1800,
    86_400,
  );
  const maxAge = positiveInt(
    env.FORECAST_CACHE_MAX_AGE_SECONDS,
    'FORECAST_CACHE_MAX_AGE_SECONDS',
    7200,
    86_400,
  );
  if (maxAge < ttl)
    throw new ConfigurationError('FORECAST_CACHE_MAX_AGE_SECONDS must be at least the cache TTL.');
  return { timeoutMs, ttlMs: ttl * 1000, maxStaleAgeMs: maxAge * 1000 };
}

export function readChargingEfficiency(env: NodeJS.ProcessEnv): number {
  const configured = env.CHARGING_EFFICIENCY;
  if (configured === undefined) return 0.9;
  const efficiency = Number(configured);
  if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1)
    throw new ConfigurationError('CHARGING_EFFICIENCY must be a number above 0 and at most 1.');
  return efficiency;
}

type DatabaseVariable = 'DATABASE_URL' | 'DATABASE_URL_DIRECT' | 'TEST_DATABASE_URL';

export function readDatabaseUrl(env: NodeJS.ProcessEnv, variable: DatabaseVariable): string {
  const value = env[variable]?.trim();
  if (!value) throw new ConfigurationError(`${variable} is required.`);

  let url: URL;
  try {
    url = new URL(value);
    // URL accepts malformed percent escapes that the PostgreSQL driver will reject.
    for (const component of [url.username, url.password, url.pathname]) {
      if (decodeURIComponent(component).includes('\0')) throw new URIError();
    }
  } catch {
    throw new ConfigurationError(`${variable} must be a PostgreSQL connection URL.`);
  }

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    url.pathname.length < 2 ||
    url.hash
  ) {
    throw new ConfigurationError(`${variable} must be a PostgreSQL connection URL.`);
  }

  if (variable !== 'DATABASE_URL' && url.hostname.split('.')[0]?.endsWith('-pooler')) {
    throw new ConfigurationError(`${variable} must use the direct PostgreSQL endpoint.`);
  }

  return value;
}

export function readServerConfig(env: NodeJS.ProcessEnv) {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new ConfigurationError('NODE_ENV must be development, test, or production.');
  }

  const port = Number(env.PORT ?? '3000');
  if (!/^\d+$/.test(env.PORT ?? '3000') || port < 1 || port > 65_535) {
    throw new ConfigurationError('PORT must be an integer from 1 to 65535.');
  }

  const configuredOrigins =
    env.CORS_ORIGINS ??
    (nodeEnv === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173');
  const corsOrigins = [...new Set(configuredOrigins.split(',').map((origin) => origin.trim()))];
  for (const origin of corsOrigins) {
    const url = URL.parse(origin);
    if (!url || !['http:', 'https:'].includes(url.protocol) || origin !== url.origin) {
      throw new ConfigurationError('CORS_ORIGINS must contain comma-separated HTTP(S) origins.');
    }
  }

  return { port, corsOrigins, databaseUrl: readDatabaseUrl(env, 'DATABASE_URL') };
}
