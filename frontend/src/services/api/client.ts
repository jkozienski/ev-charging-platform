export class ApiError extends Error {
  constructor(
    public readonly kind: 'response' | 'network' | 'payload' | 'configuration',
    public readonly status?: number,
  ) {
    super(kind);
    this.name = 'ApiError';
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
    let response: Response;
    try {
      response = await fetcher(url, {
        method: options.method ?? 'GET',
        signal: options.signal,
        headers,
        credentials: options.credentials ?? 'same-origin',
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      options.signal?.throwIfAborted();
      throw new ApiError('network');
    }

    if (!response.ok) throw new ApiError('response', response.status);
    if (response.status === 204) return undefined;
    try {
      const payload: unknown = await response.json();
      return payload;
    } catch {
      options.signal?.throwIfAborted();
      throw new ApiError('payload');
    }
  };
}
