export class InvalidForecastDateError extends Error {}

export class ForecastSourceError extends Error {
  readonly kind: 'bad-gateway' | 'unavailable' | 'timeout';

  constructor(kind: ForecastSourceError['kind'], options?: ErrorOptions) {
    super('Carbon Intensity forecast request failed.', options);
    this.kind = kind;
  }
}
