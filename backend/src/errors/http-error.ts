const problems = {
  BAD_REQUEST: {
    status: 400,
    title: 'Bad Request',
    detail: 'This endpoint accepts no query parameters.',
  },
  NOT_FOUND: { status: 404, title: 'Not Found', detail: 'The requested endpoint does not exist.' },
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
