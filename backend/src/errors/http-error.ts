const problems = {
  BAD_REQUEST: {
    status: 400,
    title: 'Bad Request',
    detail: 'This endpoint accepts no query parameters.',
  },
  NOT_FOUND: { status: 404, title: 'Not Found', detail: 'The requested endpoint does not exist.' },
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
