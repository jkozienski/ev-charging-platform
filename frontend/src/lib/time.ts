import { Temporal } from '@js-temporal/polyfill';

export const timeZone = 'Europe/London';
export const hourMs = 60 * 60 * 1000;
export const halfHourMs = hourMs / 2;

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

export const durations = [1, 2, 3, 4, 5, 6] as const;
export type Duration = (typeof durations)[number];

export function isDuration(value: number): value is Duration {
  return durations.some((duration) => duration === value);
}

export function endOfBooking(start: string, duration: Duration) {
  return isoInstant(instantMs(start) + duration * hourMs);
}

export function createFormatters(language: 'en' | 'pl') {
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const dateOptions = { timeZone, day: '2-digit', month: 'short' } as const;
  const timeOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  const date = {
    short: new Intl.DateTimeFormat(locale, dateOptions),
    long: new Intl.DateTimeFormat(locale, { ...dateOptions, year: 'numeric' }),
    weekday: new Intl.DateTimeFormat(locale, { ...dateOptions, weekday: 'short' }),
  };
  const clock = new Intl.DateTimeFormat(locale, { ...timeOptions, timeZone });
  const zonedClock = new Intl.DateTimeFormat(locale, {
    ...timeOptions,
    timeZone,
    timeZoneName: 'short',
  });
  const localClock = new Intl.DateTimeFormat(locale, timeOptions);
  const localTimestamp = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...timeOptions,
    timeZoneName: 'short',
  });
  const hours = new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'long' });
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const formatDay = (day: string, style: keyof typeof date = 'short') =>
    date[style].format(dayStart(day));

  function bookingTime(ms: number) {
    const fields = localFields(ms);
    return localStart(fields.date, fields.time) ? clock.format(ms) : zonedClock.format(ms);
  }

  return {
    formatDay,
    formatTime: (iso: string) => clock.format(instantMs(iso)),
    formatLocalTime: (ms: number) => localClock.format(ms),
    formatLocalTimestamp: (ms: number) => localTimestamp.format(ms),
    formatTimestamp: (iso: string) => {
      const ms = instantMs(iso);
      return `${date.long.format(ms)}, ${bookingTime(ms)}`;
    },
    formatPeriod: (start: string, end: string) => {
      const startMs = instantMs(start);
      const endMs = instantMs(end);
      const startDay = localFields(startMs).date;
      const endDay = localFields(endMs).date;
      const endDate = startDay === endDay ? '' : `${formatDay(endDay)}, `;
      return `${formatDay(startDay)}, ${bookingTime(startMs)} – ${endDate}${bookingTime(endMs)}`;
    },
    formatDuration: (duration: number) => hours.format(duration),
    formatPercent: (value: number | null) => (value === null ? '—' : percent.format(value / 100)),
  };
}

export const { formatTimestamp } = createFormatters('en');
