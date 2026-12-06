import type { ErrorRequestHandler } from 'express';
import {
  InvalidChargingWindowQueryError,
  NoChargingWindowError,
} from '../errors/charging-window-error.ts';
import { DatabaseUnavailableError } from '../errors/database-error.ts';
import { ForecastSourceError, InvalidForecastDateError } from '../errors/forecast-error.ts';
import { HttpError } from '../errors/http-error.ts';
import { ReservationError } from '../errors/reservation-error.ts';
import type { Logger } from './logger.ts';

const forecastProblems = {
  'bad-gateway': 'FORECAST_BAD_GATEWAY',
  unavailable: 'FORECAST_UNAVAILABLE',
  timeout: 'FORECAST_TIMEOUT',
} as const;

const reservationProblems = {
  invalid: 'INVALID_RESERVATION',
  'station-not-found': 'STATION_NOT_FOUND',
  'not-found': 'RESERVATION_NOT_FOUND',
  conflict: 'RESERVATION_CONFLICT',
  unavailable: 'STATION_UNAVAILABLE',
  forbidden: 'RESERVATION_FORBIDDEN',
  'cannot-cancel': 'RESERVATION_CANNOT_CANCEL',
} as const;

function bodyProblem(error: unknown): HttpError | undefined {
  if (error instanceof URIError && 'status' in error && error.status === 400)
    return new HttpError('INVALID_RESERVATION');
  if (!(error instanceof Error) || !('type' in error)) return;
  switch (error.type) {
    case 'entity.parse.failed':
    case 'request.size.invalid':
    case 'request.aborted':
      return new HttpError('INVALID_RESERVATION');
    case 'entity.too.large':
      return new HttpError('RESERVATION_BODY_TOO_LARGE');
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return new HttpError('UNSUPPORTED_RESERVATION_MEDIA_TYPE');
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    let response: HttpError;
    if (error instanceof HttpError) response = error;
    else if (error instanceof ReservationError)
      response = new HttpError(reservationProblems[error.code]);
    else if (error instanceof InvalidChargingWindowQueryError)
      response = new HttpError('INVALID_CHARGING_WINDOW_QUERY');
    else if (error instanceof NoChargingWindowError) response = new HttpError('NO_CHARGING_WINDOW');
    else if (error instanceof InvalidForecastDateError)
      response = new HttpError('INVALID_FORECAST_DATE');
    else if (error instanceof ForecastSourceError)
      response = new HttpError(forecastProblems[error.kind]);
    else if (error instanceof DatabaseUnavailableError)
      response = new HttpError('DATABASE_UNAVAILABLE');
    else response = bodyProblem(error) ?? new HttpError('INTERNAL_ERROR');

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
