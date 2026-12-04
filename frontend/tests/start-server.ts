import { createServer } from 'vite';

export default async function startServer() {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0 },
  });

  try {
    await server.listen();
    const url = server.resolvedUrls?.local[0];

    if (!url) {
      throw new Error('Vite did not publish a local test URL.');
    }

    process.env.PLAYWRIGHT_TEST_BASE_URL = url;
    return () => server.close();
  } catch (error) {
    await server.close();
    throw error;
  }
}
