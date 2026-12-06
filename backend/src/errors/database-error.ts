export class DatabaseUnavailableError extends Error {}

const transientCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  '53300', // Too many connections.
  '40001', // Serialization failure.
  '40P01', // Deadlock detected.
  '57014', // Query cancelled, including statement timeout.
  '57P01', // Server shutting down.
  '57P02', // Crash shutdown.
  '57P03', // Server cannot accept connections yet.
]);

export function rethrowDatabaseError(error: unknown): never {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  if (
    (typeof code === 'string' && (code.startsWith('08') || transientCodes.has(code))) ||
    (error instanceof Error &&
      /^(timeout exceeded when trying to connect|Connection terminated|Query read timeout)/i.test(
        error.message,
      ))
  ) {
    throw new DatabaseUnavailableError('Database unavailable.', { cause: error });
  }
  throw error;
}
