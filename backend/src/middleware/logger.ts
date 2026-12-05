import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Request, Response, NextFunction } from 'express';

export type Logger = (level: 'info' | 'error', fields: Record<string, string | number>) => void;

export const logJson: Logger = (level, fields) => {
  console[level](JSON.stringify({ time: new Date().toISOString(), level, ...fields }));
};

export function requestLogger(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      logger('info', {
        event: 'http.request',
        requestId,
        method: req.method,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
      });
    });
    next();
  };
}
