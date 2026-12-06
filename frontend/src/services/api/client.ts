const requestTimeoutMs = 25_000;

export class ApiError extends Error {
  constructor(
    public readonly kind: 'response' | 'network' | 'payload' | 'configuration' | 'timeout',
    public readonly status?: number,
    public readonly code?: string,
  ) {
    super(kind);
    this.name = 'ApiError';
  }
}

async function readProblemCode(response: Response) {
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/problem+json') return;
  try {
    const body: unknown = await response.json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      typeof body.code === 'string'
    ) {
      return body.code;
    }
  } catch {
    return undefined;
  }
}

export function createClient(baseUrl: string, fetcher: typeof fetch = fetch) {
  return async function request(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PATCH';
      query?: Record<string, string>;
      body?: unknown;
      signal?: AbortSignal;
      credentials?: RequestCredentials;
    } = {},
  ): Promise<unknown> {
    let url: URL;
    try {
      if (!baseUrl.trim()) throw new ApiError('configuration');
      url = new URL(baseUrl, globalThis.location?.origin);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      ) {
        throw new ApiError('configuration');
      }
      url.pathname = `${url.pathname.replace(/\/$/, '')}/${path}`;
      url.search = new URLSearchParams(options.query).toString();
    } catch {
      throw new ApiError('configuration');
    }

    const headers = new Headers({ Accept: 'application/json' });
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    const timeout = new AbortController();
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout.signal])
      : timeout.signal;
    const timer = setTimeout(() => timeout.abort(), requestTimeoutMs);
    function checkAbort() {
      options.signal?.throwIfAborted();
      if (timeout.signal.aborted) throw new ApiError('timeout');
    }

    try {
      checkAbort();
      let response: Response;
      try {
        response = await fetcher(url, {
          method: options.method ?? 'GET',
          signal,
          headers,
          credentials: options.credentials ?? 'same-origin',
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
        });
      } catch {
        checkAbort();
        throw new ApiError('network');
      }

      checkAbort();
      if (!response.ok) {
        const code = await readProblemCode(response);
        checkAbort();
        throw new ApiError('response', response.status, code);
      }
      if (response.status === 204) return;
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        checkAbort();
        throw new ApiError('payload');
      }
      checkAbort();
      return payload;
    } finally {
      clearTimeout(timer);
    }
  };
}
