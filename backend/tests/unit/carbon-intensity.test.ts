import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ForecastSourceError } from '../../src/errors/forecast-error.ts';
import { createCarbonIntensityClient } from '../../src/integrations/carbon-intensity.ts';
import { halfHourMs } from '../../src/utils/london-time.ts';
import { completeMix, generationRow } from '../fixtures/generation.ts';

const start = Date.parse('2026-12-05T00:00Z');
const range = { start, end: start + halfHourMs };
const valid = () => Response.json({ data: [generationRow(start)] });
const matches = (kind: ForecastSourceError['kind']) => (error: unknown) =>
  error instanceof ForecastSourceError && error.kind === kind;

test('requests generation data by UTC range, validating and normalizing the response', async () => {
  const fetchGeneration = createCarbonIntensityClient({
    timeoutMs: 5000,
    fetcher: async (url, options) => {
      assert.equal(
        url,
        'https://api.carbonintensity.org.uk/generation/2026-12-05T00:00Z/2026-12-05T00:30Z',
      );
      assert.equal(new Headers(options?.headers).get('accept'), 'application/json');
      return valid();
    },
  });
  assert.deepEqual(await fetchGeneration(range), [{ ...range, mix: completeMix }]);
});

test('rejects invalid JSON and schema without retrying', async () => {
  for (const response of [
    new Response('broken JSON'),
    Response.json({ data: {} }),
    Response.json({ data: [{ ...generationRow(start), from: '2026-02-31T00:00Z' }] }),
    Response.json({ data: [{ ...generationRow(start), generationmix: [] }] }),
    Response.json({ data: [generationRow(start, { ...completeMix, wind: 110 })] }),
    Response.json({ data: [generationRow(start, { ...completeMix, wind: 100 })] }),
  ]) {
    let calls = 0;
    const fetchGeneration = createCarbonIntensityClient({
      timeoutMs: 5000,
      fetcher: async () => {
        calls++;
        return response;
      },
      sleep: async () => assert.fail('Unexpected retry'),
    });
    await assert.rejects(fetchGeneration(range), matches('bad-gateway'));
    assert.equal(calls, 1);
  }
});

test('maps an empty upstream range to unavailable and rejects permanent HTTP errors immediately', async () => {
  for (const [response, kind] of [
    [Response.json({ data: [] }), 'unavailable'],
    [new Response(null, { status: 400 }), 'bad-gateway'],
  ] as const) {
    const fetchGeneration = createCarbonIntensityClient({
      timeoutMs: 5000,
      fetcher: async () => response,
      sleep: async () => assert.fail('Unexpected retry'),
    });
    await assert.rejects(fetchGeneration(range), matches(kind));
  }
});

test('retries network failures and 5xx with exponential delays', async () => {
  let calls = 0;
  const waits: number[] = [];
  const fetchGeneration = createCarbonIntensityClient({
    timeoutMs: 5000,
    fetcher: async () => {
      calls++;
      if (calls === 1)
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error(), { code: 'ECONNRESET' }),
        });
      if (calls === 2) return new Response(null, { status: 502 });
      return valid();
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  assert.equal((await fetchGeneration(range)).length, 1);
  assert.deepEqual(waits, [250, 500]);
  assert.equal(calls, 3);
});

test('limits retries and honours Retry-After seconds and HTTP dates within the delay budget', async () => {
  const now = Date.parse('2026-12-05T00:00Z');
  const waits: number[] = [];
  const headers = ['1', new Date(now + 2_000).toUTCString(), '300'];
  const fetchGeneration = createCarbonIntensityClient({
    timeoutMs: 5000,
    clock: () => now,
    fetcher: async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': headers.shift() ?? '0' } }),
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  await assert.rejects(fetchGeneration(range), matches('unavailable'));
  assert.deepEqual(waits, [1000, 2000]);
  assert.equal(headers.length, 0);

  const limited = createCarbonIntensityClient({
    timeoutMs: 5000,
    fetcher: async () => new Response(null, { status: 503, headers: { 'Retry-After': '300' } }),
    sleep: async () => assert.fail('Exceeded retry delay budget'),
  });
  await assert.rejects(limited(range), matches('unavailable'));
});

test('does not retry non-transient network errors', async () => {
  const fetchGeneration = createCarbonIntensityClient({
    timeoutMs: 5000,
    fetcher: async () => {
      throw new TypeError('fetch failed', {
        cause: Object.assign(new Error(), { code: 'ENOTFOUND' }),
      });
    },
    sleep: async () => assert.fail('Unexpected retry'),
  });
  await assert.rejects(fetchGeneration(range), matches('unavailable'));
});

test('aborts stalled response bodies and stops after the bounded number of timeouts', async () => {
  let controller: AbortController;
  const signals: AbortSignal[] = [];
  const fetchGeneration = createCarbonIntensityClient({
    timeoutMs: 5000,
    timeoutSignal: (ms) => {
      assert.equal(ms, 5000);
      controller = new AbortController();
      signals.push(controller.signal);
      return controller.signal;
    },
    fetcher: async (_url, init) =>
      new Response(
        new ReadableStream({
          start(stream) {
            init?.signal?.addEventListener('abort', () => stream.error(init.signal?.reason), {
              once: true,
            });
            queueMicrotask(() => controller.abort(new DOMException('Timed out', 'TimeoutError')));
          },
        }),
      ),
    sleep: async () => {},
  });
  await assert.rejects(fetchGeneration(range), matches('timeout'));
  assert.equal(signals.length, 3);
  assert.ok(signals.every((signal) => signal.aborted));
});
