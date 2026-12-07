import { setTimeout as delay } from 'node:timers/promises';
import { ForecastSourceError } from '../errors/forecast-error.ts';
import type { ForecastRange } from '../types/forecast.ts';
import { isoInstant } from '../utils/london-time.ts';
import { normalizeCarbonForecast, normalizeGeneration } from '../validators/generation-response.ts';

const baseUrl = 'https://api.carbonintensity.org.uk';
const retries = 2;
const maxRetryDelayMs = 2_000;
const transientCodes = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

function isTransient(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('code' in error && typeof error.code === 'string' && transientCodes.has(error.code))
    return true;
  if (error instanceof AggregateError && error.errors.some(isTransient)) return true;
  return error.cause !== undefined && isTransient(error.cause);
}

function retryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1_000;
  const time = Date.parse(value);
  return Number.isFinite(time) ? Math.max(0, time - now) : 0;
}

function upstreamTimestamp(ms: number): string {
  return `${isoInstant(ms).slice(0, 16)}Z`;
}

interface ClientOptions {
  timeoutMs: number;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  clock?: () => number;
  timeoutSignal?: (ms: number) => AbortSignal;
}

function createForecastClient<Slot>(
  endpoint: 'generation' | 'intensity',
  normalize: (value: unknown, range: ForecastRange) => Slot[],
  {
    timeoutMs,
    fetcher = fetch,
    sleep = delay,
    clock = Date.now,
    timeoutSignal = AbortSignal.timeout,
  }: ClientOptions,
) {
  return async function fetchForecast(range: ForecastRange) {
    const url = `${baseUrl}/${endpoint}/${upstreamTimestamp(range.start)}/${upstreamTimestamp(range.end)}`;

    for (let attempt = 0; ; attempt++) {
      const signal = timeoutSignal(timeoutMs);
      let nextDelay = 250 * 2 ** attempt;
      try {
        const response = await fetcher(url, {
          signal,
          redirect: 'error',
          headers: { Accept: 'application/json' },
        });
        if (response.ok) {
          let data: unknown;
          try {
            data = await response.json();
          } catch (error) {
            if (signal.aborted || isTransient(error)) throw error;
            throw new ForecastSourceError('bad-gateway', { cause: error });
          }
          const intervals = normalize(data, range);
          if (!intervals.length) throw new ForecastSourceError('unavailable');
          return intervals;
        }

        void response.body?.cancel().catch(() => {});
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable) throw new ForecastSourceError('bad-gateway');
        nextDelay = Math.max(nextDelay, retryAfter(response.headers.get('Retry-After'), clock()));
        if (attempt === retries || nextDelay > maxRetryDelayMs)
          throw new ForecastSourceError('unavailable');
      } catch (error) {
        if (error instanceof ForecastSourceError) throw error;
        const timeout = signal.aborted;
        if (attempt === retries || (!timeout && !isTransient(error))) {
          throw new ForecastSourceError(timeout ? 'timeout' : 'unavailable', { cause: error });
        }
      }
      await sleep(nextDelay);
    }
  };
}

export function createCarbonIntensityClient(options: ClientOptions) {
  return createForecastClient('generation', normalizeGeneration, options);
}

export function createCarbonForecastClient(options: ClientOptions) {
  return createForecastClient('intensity', normalizeCarbonForecast, options);
}
