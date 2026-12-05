export class ConfigurationError extends Error {}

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
