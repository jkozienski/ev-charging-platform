import type {
  DeparturePlan,
  DepartureRequest,
  DepartureWindow,
} from '../../features/charging-planner/departure-model';
import { sources } from '../../features/energy/models';
import type {
  ChargingWindow,
  DayMix,
  EnergyMixInterval,
  EnergyMixReport,
  GenerationMix,
} from '../../features/energy/models';
import type { Period, Reservation, Station } from '../../features/reservations/models';
import { dayStart, halfHourMs, hourMs, instantMs, isDuration } from '../../lib/time';
import type { BookingEstimate } from '../contracts';
import { ApiError } from './client';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);
}
function percentage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}
function nullable<T>(check: (value: unknown) => value is T) {
  return (value: unknown): value is T | null => value === null || check(value);
}
function list<T>(value: unknown, check: (value: unknown) => value is T): value is T[] {
  return Array.isArray(value) && value.every(check);
}
function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
function date(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    return Number.isFinite(dayStart(value));
  } catch {
    return false;
  }
}
function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return false;
  try {
    return Number.isFinite(instantMs(value));
  } catch {
    return false;
  }
}
function period(value: unknown): value is Period {
  return (
    record(value) &&
    timestamp(value.start) &&
    timestamp(value.end) &&
    instantMs(value.end) > instantMs(value.start)
  );
}
function mix(value: unknown): value is GenerationMix {
  return record(value) && sources.every((source) => percentage(value[source]));
}
function coverage(value: unknown): value is NonNullable<DayMix['coverage']> {
  return (
    record(value) &&
    typeof value.complete === 'boolean' &&
    percentage(value.percent) &&
    nullable(period)(value.availableRange) &&
    typeof value.hasGaps === 'boolean'
  );
}
function forecast(value: unknown): value is NonNullable<EnergyMixReport['forecast']> {
  return (
    record(value) &&
    (value.status === 'fresh' || value.status === 'stale') &&
    timestamp(value.fetchedAt) &&
    count(value.ageSeconds)
  );
}
function daily(value: unknown): value is DayMix {
  return (
    record(value) &&
    date(value.day) &&
    nullable(mix)(value.mix) &&
    nullable(percentage)(value.clean) &&
    count(value.reportedIntervals) &&
    count(value.expectedIntervals) &&
    value.reportedIntervals <= value.expectedIntervals &&
    (value.coverage === undefined || coverage(value.coverage))
  );
}
function interval(value: unknown): value is EnergyMixInterval {
  return (
    record(value) &&
    timestamp(value.start) &&
    nullable(percentage)(value.clean) &&
    (value.mix === undefined || nullable(mix)(value.mix))
  );
}
function chargingWindow(value: unknown): value is ChargingWindow {
  if (!record(value) || !period(value) || !percentage(value.clean)) return false;
  const { duration, forecast: freshness, rangeCoverage } = value;
  return (
    (duration === undefined || (typeof duration === 'number' && isDuration(duration))) &&
    (freshness === undefined || forecast(freshness)) &&
    (rangeCoverage === undefined ||
      (record(rangeCoverage) &&
        date(rangeCoverage.startDate) &&
        date(rangeCoverage.endDate) &&
        count(rangeCoverage.reportedIntervals) &&
        count(rangeCoverage.expectedIntervals) &&
        rangeCoverage.reportedIntervals <= rangeCoverage.expectedIntervals &&
        coverage(rangeCoverage)))
  );
}
function station(value: unknown): value is Station {
  return (
    record(value) &&
    identifier(value.id) &&
    text(value.name) &&
    text(value.location) &&
    count(value.power) &&
    (value.connector === 'CCS2' || value.connector === 'Type 2') &&
    nullable(period)(value.maintenance)
  );
}
function reservation(value: unknown): value is Reservation {
  return (
    record(value) &&
    period(value) &&
    identifier(value.id) &&
    identifier(value.stationId) &&
    typeof value.duration === 'number' &&
    isDuration(value.duration) &&
    instantMs(value.end) - instantMs(value.start) === value.duration * hourMs &&
    nullable(percentage)(value.clean) &&
    (value.owner === 'self' || value.owner === 'other') &&
    typeof value.cancelled === 'boolean'
  );
}

export function readSnapshot(value: unknown): EnergyMixReport {
  if (
    !record(value) ||
    !list(value.days, daily) ||
    !nullable(mix)(value.average) ||
    !nullable(date)(value.cleanestDay) ||
    !list(value.intervals, interval) ||
    (value.forecast !== undefined && !forecast(value.forecast))
  )
    throw new ApiError('payload');
  return {
    days: [...value.days].sort((a, b) => a.day.localeCompare(b.day)),
    average: value.average,
    cleanestDay: value.cleanestDay,
    intervals: [...value.intervals].sort((a, b) => instantMs(a.start) - instantMs(b.start)),
    forecast: value.forecast,
  };
}
export function readWindows(value: unknown) {
  if (!list(value, chargingWindow)) throw new ApiError('payload');
  return value;
}
export function readStations(value: unknown) {
  if (!list(value, station)) throw new ApiError('payload');
  return value;
}
export function readReservations(value: unknown) {
  if (!list(value, reservation)) throw new ApiError('payload');
  return value;
}
export function readReservation(value: unknown) {
  if (!reservation(value)) throw new ApiError('payload');
  return value;
}
export function readAvailability(value: unknown): BookingEstimate {
  if (
    !record(value) ||
    !nullable(percentage)(value.clean) ||
    (value.availability !== 'available' &&
      value.availability !== 'occupied' &&
      value.availability !== 'unavailable')
  ) {
    throw new ApiError('payload');
  }
  return { availability: value.availability, clean: value.clean };
}
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function departureEstimate(value: unknown): value is DeparturePlan['estimate'] {
  return (
    record(value) &&
    [
      value.powerKW,
      value.efficiency,
      value.batteryEnergyKWh,
      value.gridEnergyKWh,
      value.chargingHours,
    ].every((field) => nonnegative(field) && field > 0) &&
    typeof value.efficiency === 'number' &&
    value.efficiency <= 1 &&
    typeof value.reservationHours === 'number' &&
    isDuration(value.reservationHours) &&
    value.reservationHours === Math.ceil(Number(value.chargingHours))
  );
}

function departureWindow(
  value: unknown,
  reservationHours: number,
  departure: number,
  horizon: number,
): value is DepartureWindow {
  if (!record(value) || !period(value) || !timestamp(value.completeAt)) return false;
  const start = instantMs(value.start);
  const end = instantMs(value.end);
  const completion = instantMs(value.completeAt);
  return (
    start % halfHourMs === 0 &&
    end - start === reservationHours * hourMs &&
    completion > start &&
    completion <= end &&
    end <= Math.min(departure, horizon) &&
    nonnegative(value.emissionsKg) &&
    nonnegative(value.averageCarbonIntensity) &&
    nullable(percentage)(value.clean) &&
    value.timeBeforeDepartureMs === departure - completion
  );
}

function departureForecast(value: unknown): value is NonNullable<DeparturePlan['forecast']> {
  return (
    record(value) &&
    forecast(value) &&
    coverage(value.coverage) &&
    count(value.reportedIntervals) &&
    count(value.expectedIntervals) &&
    value.reportedIntervals <= value.expectedIntervals
  );
}

export function readDeparturePlan(value: unknown, input: DepartureRequest): DeparturePlan {
  if (
    !record(value) ||
    value.stationId !== input.stationId ||
    !timestamp(value.horizonEnd) ||
    typeof value.beyondHorizon !== 'boolean' ||
    !departureEstimate(value.estimate) ||
    !nullable(departureForecast)(value.forecast)
  )
    throw new ApiError('payload');

  const {
    stationId,
    estimate,
    horizonEnd,
    beyondHorizon,
    forecast: freshness,
    reason,
    earliest,
    lowestCarbon,
    savings,
  } = value;
  const base = { stationId, estimate, horizonEnd, beyondHorizon, forecast: freshness };
  if (
    reason === 'insufficient-time' ||
    reason === 'no-availability' ||
    reason === 'forecast-coverage'
  ) {
    if (earliest !== null || lowestCarbon !== null || savings !== null)
      throw new ApiError('payload');
    return { ...base, reason, earliest, lowestCarbon, savings };
  }
  const departure = instantMs(input.departureTime);
  const horizon = instantMs(horizonEnd);
  if (
    reason !== null ||
    !freshness ||
    !departureWindow(earliest, estimate.reservationHours, departure, horizon) ||
    !departureWindow(lowestCarbon, estimate.reservationHours, departure, horizon) ||
    instantMs(lowestCarbon.start) < instantMs(earliest.start) ||
    lowestCarbon.emissionsKg > earliest.emissionsKg
  )
    throw new ApiError('payload');
  if (savings === null) return { ...base, reason, earliest, lowestCarbon, savings };
  if (
    earliest.start === lowestCarbon.start ||
    !record(savings) ||
    !nonnegative(savings.kg) ||
    !percentage(savings.percent)
  )
    throw new ApiError('payload');
  return {
    ...base,
    reason,
    earliest,
    lowestCarbon,
    savings: { kg: savings.kg, percent: savings.percent },
  };
}
