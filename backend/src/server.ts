import { logJson } from './middleware/logger.ts';
import { createRuntime, logStartupError } from './runtime.ts';

function start() {
  const { app, pool, port } = createRuntime(process.env);
  const server = app.listen(port, () => logJson('info', { event: 'server.listening', port }));
  server.once('error', () => {
    logJson('error', { event: 'server.listen_failed', port });
    process.exitCode = 1;
    void pool.end();
  });

  function shutdown() {
    process.off('SIGINT', shutdown);
    process.off('SIGTERM', shutdown);
    server.close(() => void pool.end());
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  start();
} catch (error) {
  logStartupError(error);
  process.exitCode = 1;
}
