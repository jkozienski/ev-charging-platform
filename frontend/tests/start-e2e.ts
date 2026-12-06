import { fork } from 'node:child_process';
import { resolve } from 'node:path';
import { build } from 'vite';

function isFixture(value: unknown): value is { url: string; now: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'url' in value &&
    typeof value.url === 'string' &&
    'now' in value &&
    typeof value.now === 'number'
  );
}

export default async function startE2e() {
  const output = resolve('.cache/e2e-dist');
  await build({
    build: { outDir: output },
    define: {
      'import.meta.env.VITE_DATA_MODE': JSON.stringify('demo'),
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api'),
    },
  });
  const server = fork(resolve('../backend/tests/fixtures/full-stack-server.ts'), [output], {
    execArgv: ['--env-file-if-exists=../backend/.env.test'],
  });
  const exited = new Promise<number | null>((resolve) => {
    server.once('exit', resolve);
    server.once('error', () => resolve(null));
  });
  async function stop() {
    if (server.connected) server.disconnect();
    const timer = setTimeout(() => server.kill(), 5000);
    try {
      if ((await exited) !== 0) throw new Error('Browser fixture terminated unsuccessfully.');
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const fixture = await new Promise<{ url: string; now: number }>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Browser fixture startup timed out.')),
        30_000,
      );
      server.once('message', (message: unknown) => {
        clearTimeout(timer);
        if (isFixture(message)) resolve(message);
        else reject(new Error('Invalid browser fixture response.'));
      });
      void exited.then(() => {
        clearTimeout(timer);
        reject(new Error('Browser fixture exited before startup.'));
      });
      server.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    process.env.EV_E2E_URL = fixture.url;
    process.env.EV_E2E_NOW = String(fixture.now);
    return stop;
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}
