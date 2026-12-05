import type { ErrorRequestHandler } from 'express';
import { DatabaseUnavailableError } from '../errors/database-error.ts';
import { HttpError } from '../errors/http-error.ts';
import type { Logger } from './logger.ts';

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    let response: HttpError;
    if (error instanceof HttpError) response = error;
    else if (error instanceof DatabaseUnavailableError)
      response = new HttpError('DATABASE_UNAVAILABLE');
    else response = new HttpError('INTERNAL_ERROR');

    const { status, title, detail } = response.problem;
    const requestId = String(res.getHeader('X-Request-Id'));
    if (status >= 500) logger('error', { event: 'http.error', code: response.code, requestId });

    res.status(status).set('Cache-Control', 'no-store').type('application/problem+json').json({
      type: 'about:blank',
      title,
      status,
      detail,
      code: response.code,
      requestId,
    });
  };
}
