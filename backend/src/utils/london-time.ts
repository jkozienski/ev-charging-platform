import { Temporal } from '@js-temporal/polyfill';

export const hourMs = 60 * 60 * 1000;
export const halfHourMs = hourMs / 2;
const zone = 'Europe/London';

export function londonDate(ms: number): Temporal.PlainDate {
  return Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone).toPlainDate();
}

export function londonMidnight(date: Temporal.PlainDate): number {
  return date.toZonedDateTime(zone).epochMilliseconds;
}

export function isoInstant(ms: number): string {
  return new Date(ms).toISOString();
}

export function forecastHorizon(ms: number): number {
  return Math.floor(ms / halfHourMs) * halfHourMs + 96 * halfHourMs;
}
