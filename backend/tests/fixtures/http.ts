import { once } from 'node:events';
import type { TestContext } from 'node:test';
import type { Express } from 'express';

export async function serve(context: TestContext, app: Express) {
  const server = app.listen(0, '127.0.0.1');
  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('HTTP test server did not start.');

  return (path: string, init?: RequestInit) =>
    fetch(`http://127.0.0.1:${address.port}${path}`, {
      signal: AbortSignal.timeout(10_000),
      ...init,
    });
}
