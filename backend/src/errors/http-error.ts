const problems = {
  BAD_REQUEST: {
    status: 400,
    title: 'Bad Request',
    detail: 'This endpoint accepts no query parameters.',
  },
  NOT_FOUND: { status: 404, title: 'Not Found', detail: 'The requested endpoint does not exist.' },
  RATE_LIMITED: {
    status: 429,
    title: 'Too Many Requests',
    detail: 'Wait before sending another request. See the Retry-After header.',
  },
  INVALID_RESERVATION: {
    status: 400,
    title: 'Bad Request',
    detail:
      'Check the reservation fields, the future start time, and the duration of 1 to 6 full hours.',
  },
  STATION_NOT_FOUND: {
    status: 404,
    title: 'Not Found',
    detail: 'The charging station does not exist.',
  },
  RESERVATION_NOT_FOUND: {
    status: 404,
    title: 'Not Found',
    detail: 'The reservation does not exist.',
  },
  RESERVATION_FORBIDDEN: {
    status: 403,
    title: 'Forbidden',
    detail: 'The reservation requires its owning browser session.',
  },
  ORIGIN_FORBIDDEN: {
    status: 403,
    title: 'Forbidden',
    detail: 'This origin cannot change reservations.',
  },
  RESERVATION_CONFLICT: {
    status: 409,
    title: 'Conflict',
    detail: 'The station is already booked for part of the selected period.',
  },
  STATION_UNAVAILABLE: {
    status: 409,
    title: 'Conflict',
    detail: 'The station is under maintenance during the selected period.',
  },
  RESERVATION_CANNOT_CANCEL: {
    status: 409,
    title: 'Conflict',
    detail: 'Only upcoming reservations can be cancelled.',
  },
  RESERVATION_BODY_TOO_LARGE: {
    status: 413,
    title: 'Content Too Large',
    detail: 'The reservation request body exceeds 8 KB.',
  },
  UNSUPPORTED_RESERVATION_MEDIA_TYPE: {
    status: 415,
    title: 'Unsupported Media Type',
    detail: 'Send a reservation request as JSON.',
  },
  INVALID_FORECAST_DATE: {
    status: 400,
    title: 'Bad Request',
    detail: 'Provide only startDate in YYYY-MM-DD format for the current Europe/London date.',
  },
  INVALID_CHARGING_WINDOW_QUERY: {
    status: 400,
    title: 'Bad Request',
    detail:
      'Provide duration from 1 to 6 full hours and startDate and exclusive endDate for tomorrow, the day after tomorrow, or both in Europe/London.',
  },
  NO_CHARGING_WINDOW: {
    status: 422,
    title: 'Unprocessable Content',
    detail: 'No consecutive forecast window is available for this duration and date range.',
  },
  INVALID_CHARGING_PLAN: {
    status: 400,
    title: 'Bad Request',
    detail:
      'Provide a station, positive battery capacity, increasing charge levels from 0 to 100, and a future departure timestamp with an offset.',
  },
  CHARGING_PLAN_BODY_TOO_LARGE: {
    status: 413,
    title: 'Content Too Large',
    detail: 'The charging plan request body exceeds 8 KB.',
  },
  CHARGING_PLAN_MEDIA_TYPE: {
    status: 415,
    title: 'Unsupported Media Type',
    detail: 'Send the charging plan as uncompressed JSON.',
  },
  CHARGING_PLAN_POWER_UNAVAILABLE: {
    status: 422,
    title: 'Unprocessable Content',
    detail: 'The selected station has no valid charging power.',
  },
  CHARGING_PLAN_DURATION_UNSUPPORTED: {
    status: 422,
    title: 'Unprocessable Content',
    detail: 'The required charging time exceeds the six-hour booking limit.',
  },
  FORECAST_BAD_GATEWAY: {
    status: 502,
    title: 'Bad Gateway',
    detail: 'The energy forecast provider returned an invalid response.',
  },
  FORECAST_UNAVAILABLE: {
    status: 503,
    title: 'Service Unavailable',
    detail: 'The energy forecast is temporarily unavailable.',
  },
  FORECAST_TIMEOUT: {
    status: 504,
    title: 'Gateway Timeout',
    detail: 'The energy forecast provider timed out.',
  },
  DATABASE_UNAVAILABLE: {
    status: 503,
    title: 'Service Unavailable',
    detail: 'The database is temporarily unavailable.',
  },
  INTERNAL_ERROR: {
    status: 500,
    title: 'Internal Server Error',
    detail: 'The request could not be completed.',
  },
} as const;

export class HttpError extends Error {
  readonly code: keyof typeof problems;

  constructor(code: keyof typeof problems) {
    super(problems[code].detail);
    this.code = code;
  }

  get problem() {
    return problems[this.code];
  }
}
