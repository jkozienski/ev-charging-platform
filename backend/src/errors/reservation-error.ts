export class ReservationError extends Error {
  readonly code:
    | 'invalid'
    | 'station-not-found'
    | 'not-found'
    | 'conflict'
    | 'unavailable'
    | 'forbidden'
    | 'cannot-cancel';

  constructor(code: ReservationError['code'], options?: ErrorOptions) {
    super(code, options);
    this.code = code;
  }
}
