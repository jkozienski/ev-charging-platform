import type { RequestHandler } from 'express';

export function healthController(checkDatabase: () => Promise<void>): RequestHandler {
  return async (_req, res) => {
    await checkDatabase();
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  };
}
