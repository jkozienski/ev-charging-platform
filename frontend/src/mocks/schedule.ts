import type { Period, Reservation, Schedule, Station } from '../features/reservations/models';
import {
  dayStart,
  endOfBooking,
  halfHourMs,
  hourMs,
  instantMs,
  isoInstant,
  localFields,
  localStart,
  shiftDay,
} from '../lib/time';
import type { Duration } from '../lib/time';
import { estimateMockClean } from './forecast';

const locations = [
  { location: 'London Central', power: 150, connector: 'CCS2' },
  { location: 'Manchester City Centre', power: 120, connector: 'CCS2' },
  { location: 'Birmingham New Street', power: 50, connector: 'Type 2' },
  { location: 'Leeds Station Hub', power: 150, connector: 'CCS2' },
  { location: 'Bristol Temple Meads', power: 100, connector: 'CCS2' },
  { location: 'Edinburgh Waverley', power: 75, connector: 'Type 2' },
] as const;

function mockStart(day: string, hour: number) {
  return (
    localStart(day, `${String(hour).padStart(2, '0')}:00`) ??
    isoInstant(dayStart(day) + hour * hourMs)
  );
}

export function makeSchedule(now: number): Schedule {
  const today = localFields(now).date;
  const tomorrow = shiftDay(today, 1);
  const currentSlot = Math.floor(now / halfHourMs) * halfHourMs;
  const maintenance: Period = { start: isoInstant(currentSlot), end: mockStart(tomorrow, 8) };

  const stations: Station[] = locations.map((location, index) => {
    const number = String(index + 1).padStart(2, '0');
    return {
      ...location,
      id: `EV-0${number}`,
      name: `EV Station ${number}`,
      maintenance: index === 3 ? maintenance : null,
    };
  });

  function reservation(
    number: number,
    stationId: string,
    start: string,
    duration: Duration,
    owner: Reservation['owner'] = 'demo-user',
    cancelled = false,
  ): Reservation {
    const end = endOfBooking(start, duration);
    const startDay = localFields(instantMs(start)).date;
    return {
      id: `RES-${number}`,
      stationId,
      start,
      end,
      duration,
      owner,
      cancelled,
      clean: estimateMockClean(startDay < today ? startDay : today, start, end),
    };
  }

  return {
    stations,
    reservations: [
      reservation(1042, 'EV-001', mockStart(tomorrow, 2), 3),
      reservation(1043, 'EV-002', mockStart(tomorrow, 23), 4),
      reservation(1044, 'EV-003', isoInstant(currentSlot - halfHourMs), 3),
      reservation(1039, 'EV-005', mockStart(shiftDay(today, -1), 10), 2),
      reservation(1037, 'EV-001', mockStart(shiftDay(today, -2), 14), 3),
      reservation(1032, 'EV-006', mockStart(shiftDay(today, -1), 18), 1, 'demo-user', true),
      reservation(1051, 'EV-002', isoInstant(currentSlot), 4, 'other'),
      reservation(1052, 'EV-006', isoInstant(currentSlot - hourMs), 2, 'other'),
    ],
  };
}
