import { HttpError } from '../errors/http-error.ts';
import { readInstant } from './reservation-request.ts';

function invalid(): never {
  throw new HttpError('INVALID_CHARGING_PLAN');
}

function percentage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function parseChargingPlan(body: unknown) {
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length !== 5
  )
    invalid();
  const { stationId, batteryCapacityKWh, currentSoC, targetSoC, departureTime } = body as Record<
    string,
    unknown
  >;
  if (
    typeof stationId !== 'string' ||
    !/^[a-z0-9][a-z0-9_-]*$/i.test(stationId) ||
    typeof batteryCapacityKWh !== 'number' ||
    !Number.isFinite(batteryCapacityKWh) ||
    batteryCapacityKWh <= 0 ||
    !percentage(currentSoC) ||
    !percentage(targetSoC) ||
    targetSoC <= currentSoC
  )
    invalid();
  return {
    stationId,
    batteryCapacityKWh,
    currentSoC,
    targetSoC,
    departure: readInstant(departureTime, invalid),
  };
}
