import { Temporal } from '@js-temporal/polyfill';

export const timeZone = 'Europe/London';
export const hourMs = 60 * 60 * 1000;
export const halfHourMs = hourMs / 2;

const shortDate = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  day: '2-digit',
  month: 'short',
});
const longDate = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const weekdayDate = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
});
const clockTime = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const clockWithZone = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'short',
});

export function instantMs(iso: string) {
  return Temporal.Instant.from(iso).epochMilliseconds;
}

export function isoInstant(ms: number) {
  return Temporal.Instant.fromEpochMilliseconds(ms).toString({ smallestUnit: 'second' });
}

export function localFields(ms: number) {
  const dateTime = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(timeZone);
  return {
    date: dateTime.toPlainDate().toString(),
    time: dateTime.toPlainTime().toString({ smallestUnit: 'minute' }),
  };
}

export function localStart(date: string, time: string, prefilledInstant?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;

  if (prefilledInstant) {
    const original = localFields(instantMs(prefilledInstant));
    if (original.date === date && original.time === time) return prefilledInstant;
  }

  try {
    const dateTime = Temporal.PlainDateTime.from(`${date}T${time}`);
    return dateTime.toZonedDateTime(timeZone, { disambiguation: 'reject' }).toInstant().toString();
  } catch {
    return null;
  }
}

export function shiftDay(day: string, days: number) {
  return Temporal.PlainDate.from(day).add({ days }).toString();
}

export function monthStart(day: string, offset = 0) {
  return Temporal.PlainDate.from(day).with({ day: 1 }).add({ months: offset }).toString();
}

export function dayStart(day: string) {
  return Temporal.PlainDate.from(day).toZonedDateTime(timeZone).epochMilliseconds;
}

export function formatDay(day: string, style: 'short' | 'long' | 'weekday' = 'short') {
  const formatter = { short: shortDate, long: longDate, weekday: weekdayDate }[style];
  return formatter.format(dayStart(day));
}

export function formatTime(iso: string) {
  return clockTime.format(instantMs(iso));
}

function formatBookingTime(ms: number) {
  const { date, time } = localFields(ms);
  return localStart(date, time) ? time : clockWithZone.format(ms);
}

export function formatTimestamp(iso: string) {
  const ms = instantMs(iso);
  return `${longDate.format(ms)}, ${formatBookingTime(ms)}`;
}

export function formatPeriod(start: string, end: string) {
  const startMs = instantMs(start);
  const endMs = instantMs(end);
  const startDay = localFields(startMs).date;
  const endDay = localFields(endMs).date;
  const endDate = startDay === endDay ? '' : `${formatDay(endDay)}, `;
  return `${formatDay(startDay)}, ${formatBookingTime(startMs)} – ${endDate}${formatBookingTime(endMs)}`;
}

export const durations = [1, 2, 3, 4, 5, 6] as const;
export type Duration = (typeof durations)[number];

export function isDuration(value: number): value is Duration {
  return durations.some((duration) => duration === value);
}

export function endOfBooking(start: string, duration: Duration) {
  return isoInstant(instantMs(start) + duration * hourMs);
}

export function formatDuration(duration: number) {
  return `${duration} ${duration === 1 ? 'hour' : 'hours'}`;
}

export function formatPercent(value: number | null) {
  return value == null ? '—' : `${value.toFixed(1)}%`;
}
