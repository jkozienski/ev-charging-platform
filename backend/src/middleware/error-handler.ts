import type { ErrorRequestHandler } from 'express';
import {
  InvalidChargingWindowQueryError,
  NoChargingWindowError,
} from '../errors/charging-window-error.ts';
import { DatabaseUnavailableError } from '../errors/database-error.ts';
import { ForecastSourceError, InvalidForecastDateError } from '../errors/forecast-error.ts';
import { HttpError } from '../errors/http-error.ts';
import type { Logger } from './logger.ts';

const forecastProblems = {
  'bad-gateway': 'FORECAST_BAD_GATEWAY',
  unavailable: 'FORECAST_UNAVAILABLE',
  timeout: 'FORECAST_TIMEOUT',
} as const;

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    let response: HttpError;
    if (error instanceof HttpError) response = error;
    else if (error instanceof InvalidChargingWindowQueryError)
      response = new HttpError('INVALID_CHARGING_WINDOW_QUERY');
    else if (error instanceof NoChargingWindowError) response = new HttpError('NO_CHARGING_WINDOW');
    else if (error instanceof InvalidForecastDateError)
      response = new HttpError('INVALID_FORECAST_DATE');
    else if (error instanceof ForecastSourceError)
      response = new HttpError(forecastProblems[error.kind]);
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
