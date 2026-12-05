import { createServer } from 'vite';

export default async function startServer() {
  const demo = await createServer({
    cacheDir: '.cache/vite-demo-tests',
    server: { host: '127.0.0.1', port: 0 },
    define: { 'import.meta.env.VITE_DATA_MODE': JSON.stringify('demo') },
  });
  let rest: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    rest = await createServer({
      cacheDir: '.cache/vite-rest-tests',
      server: { host: '127.0.0.1', port: 0 },
      define: {
        'import.meta.env.VITE_DATA_MODE': JSON.stringify('rest'),
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api'),
      },
    });
    await Promise.all([demo.listen(), rest.listen()]);
    const url = demo.resolvedUrls?.local[0];
    const restUrl = rest.resolvedUrls?.local[0];

    if (!url || !restUrl) {
      throw new Error('Vite did not publish a local test URL.');
    }

    process.env.PLAYWRIGHT_TEST_BASE_URL = url;
    process.env.EV_TEST_REST_URL = restUrl;
    return async () => {
      await Promise.all([demo.close(), rest?.close()]);
    };
  } catch (error) {
    await Promise.all([demo.close(), rest?.close()]);
    throw error;
  }
}
