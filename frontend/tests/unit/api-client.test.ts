import { afterEach, expect, it, vi } from 'vitest';
import { createClient } from '../../src/services/api/client';

const api = 'https://planner.example/api/';

afterEach(() => vi.useRealTimers());

it('preserves public API problem codes and sends credentials for reservation writes', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({ code: 'RESERVATION_CONFLICT', detail: 'Details from the server' }),
      {
        status: 409,
        headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
      },
    ),
  );
  const request = createClient(api, fetcher);
  const body = { stationId: 'DEMO-01' };

  await expect(
    request('reservations', { method: 'POST', credentials: 'include', body }),
  ).rejects.toMatchObject({ kind: 'response', status: 409, code: 'RESERVATION_CONFLICT' });
  const [url, options] = fetcher.mock.calls[0] ?? [];
  expect(String(url)).toBe('https://planner.example/api/reservations');
  expect(options).toMatchObject({
    method: 'POST',
    credentials: 'include',
    body: JSON.stringify(body),
  });
  expect(new Headers(options?.headers).get('Content-Type')).toBe('application/json');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([200, 503])(
  'enforces the timeout while reading a stalled HTTP %s response body',
  async (status) => {
    vi.useFakeTimers();
    const fetcher: typeof fetch = async (_url, options) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          options?.signal?.addEventListener(
            'abort',
            () => controller.error(options.signal?.reason),
            { once: true },
          );
        },
      });
      return new Response(body, {
        status,
        headers: { 'Content-Type': 'application/problem+json' },
      });
    };
    const assertion = expect(createClient(api, fetcher)('energy-mix')).rejects.toMatchObject({
      kind: 'timeout',
    });

    await vi.advanceTimersByTimeAsync(25_000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('propagates a caller abort after the request starts without retrying a write', async () => {
  const controller = new AbortController();
  const fetcher = vi.fn<typeof fetch>().mockImplementation(
    async (_url, options) =>
      new Promise((_resolve, reject) => {
        const signal = options?.signal;
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
  );
  const reason = new Error('View changed');
  const pending = createClient(api, fetcher)('reservations', {
    method: 'PATCH',
    signal: controller.signal,
  });
  controller.abort(reason);

  await expect(pending).rejects.toBe(reason);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('separates invalid JSON, empty results and network errors', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('malformed'))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockRejectedValueOnce(new TypeError('Connection failed'));
  const request = createClient(api, fetcher);

  await expect(request('charging-stations')).rejects.toMatchObject({ kind: 'payload' });
  await expect(request('reservations/id', { method: 'PATCH' })).resolves.toBeUndefined();
  await expect(request('charging-stations')).rejects.toMatchObject({ kind: 'network' });
});
