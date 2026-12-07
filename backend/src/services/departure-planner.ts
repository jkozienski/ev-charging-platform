import { ForecastSourceError } from '../errors/forecast-error.ts';
import { HttpError } from '../errors/http-error.ts';
import type { createReservationRepository } from '../repositories/reservations.ts';
import { isChargingDuration } from '../types/charging-duration.ts';
import { cleanShare } from '../types/forecast.ts';
import type { CarbonForecastInterval, ForecastInterval, ForecastRange } from '../types/forecast.ts';
import { describeCoverage } from '../utils/forecast-intervals.ts';
import { forecastHorizon, halfHourMs, hourMs, isoInstant } from '../utils/london-time.ts';
import type { parseChargingPlan } from '../validators/charging-plan-request.ts';
import type { createStationService } from './charging-stations.ts';
import type { createForecastService } from './forecast.ts';

type PlanRequest = ReturnType<typeof parseChargingPlan>;
type ForecastReader<Slot extends ForecastRange> = ReturnType<
  typeof createForecastService<Slot>
>['getForecast'];

export function estimateCharging(
  {
    batteryCapacityKWh,
    currentSoC,
    targetSoC,
  }: Pick<PlanRequest, 'batteryCapacityKWh' | 'currentSoC' | 'targetSoC'>,
  powerKW: number,
  efficiency: number,
) {
  if (!Number.isFinite(powerKW) || powerKW <= 0)
    throw new HttpError('CHARGING_PLAN_POWER_UNAVAILABLE');
  const batteryEnergyKWh = batteryCapacityKWh * ((targetSoC - currentSoC) / 100);
  const gridEnergyKWh = batteryEnergyKWh / efficiency;
  const calculatedHours = gridEnergyKWh / powerKW;
  const nearestHour = Math.round(calculatedHours);
  // Avoid padding an exact whole hour because of floating-point division.
  const chargingHours =
    nearestHour > 0 && Math.abs(calculatedHours - nearestHour) <= 2 * Number.EPSILON * nearestHour
      ? nearestHour
      : calculatedHours;
  const reservationHours = Math.ceil(chargingHours);
  if (!isChargingDuration(reservationHours) || !(chargingHours > 0))
    throw new HttpError('CHARGING_PLAN_DURATION_UNSUPPORTED');
  return { powerKW, efficiency, batteryEnergyKWh, gridEnergyKWh, chargingHours, reservationHours };
}

interface Recommendation {
  start: string;
  completeAt: string;
  end: string;
  emissionsKg: number;
  averageCarbonIntensity: number;
  clean: number | null;
  timeBeforeDepartureMs: number;
}

function evaluateWindow(
  start: number,
  end: number,
  departure: number,
  estimate: ReturnType<typeof estimateCharging>,
  carbon: ReadonlyMap<number, number>,
  cleanShares: ReadonlyMap<number, number>,
): Recommendation | null {
  const activeMs = estimate.chargingHours * hourMs;
  const completeAt = start + Math.ceil(activeMs);
  let averageCarbonIntensity = 0;
  let clean = 0;
  let hasCleanCoverage = true;
  for (let slot = start; slot < end; slot += halfHourMs) {
    const intensity = carbon.get(slot);
    if (intensity === undefined) return null;
    const activeInSlot = Math.min(halfHourMs, activeMs - (slot - start));
    if (activeInSlot <= 0) continue;
    const energyFraction = activeInSlot / activeMs;
    averageCarbonIntensity += intensity * energyFraction;
    const share = cleanShares.get(slot);
    if (share === undefined) hasCleanCoverage = false;
    else clean += share * energyFraction;
  }
  return {
    start: isoInstant(start),
    completeAt: isoInstant(completeAt),
    end: isoInstant(end),
    emissionsKg: (estimate.gridEnergyKWh / 1000) * averageCarbonIntensity,
    averageCarbonIntensity,
    clean: hasCleanCoverage ? Math.min(100, clean) : null,
    timeBeforeDepartureMs: departure - completeAt,
  };
}

export function createDeparturePlanner(
  {
    listStations,
    blockingPeriods,
    getCarbonForecast,
    getGenerationForecast,
    efficiency,
  }: {
    listStations: ReturnType<typeof createStationService>;
    blockingPeriods: ReturnType<typeof createReservationRepository>['blockingPeriods'];
    getCarbonForecast: ForecastReader<CarbonForecastInterval>;
    getGenerationForecast: ForecastReader<ForecastInterval>;
    efficiency: number;
  },
  clock: () => number = Date.now,
) {
  return async function recommend(input: PlanRequest) {
    const now = clock();
    const { stationId, departure } = input;
    if (departure <= now) throw new HttpError('INVALID_CHARGING_PLAN');
    const station = (await listStations()).find(({ id }) => id === stationId);
    if (!station) throw new HttpError('STATION_NOT_FOUND');
    const estimate = estimateCharging(input, station.power, efficiency);
    const horizon = forecastHorizon(now);
    const end = Math.floor(Math.min(departure, horizon) / halfHourMs) * halfHourMs;
    const reservationMs = estimate.reservationHours * hourMs;
    const nextStart = () => (Math.floor(clock() / halfHourMs) + 1) * halfHourMs;
    const base = {
      stationId,
      estimate,
      horizonEnd: isoInstant(horizon),
      beyondHorizon: departure > horizon,
    };
    const empty = { earliest: null, lowestCarbon: null, savings: null, forecast: null };
    if (nextStart() + reservationMs > end)
      return { ...base, ...empty, reason: 'insufficient-time' as const };

    const [carbon, generation] = await Promise.all([
      getCarbonForecast(undefined, now),
      getGenerationForecast(undefined, now).catch((error: unknown) => {
        if (!(error instanceof ForecastSourceError)) throw error;
        return null;
      }),
    ]);
    const blockingStart = nextStart();
    if (blockingStart + reservationMs > end)
      return { ...base, ...empty, reason: 'insufficient-time' as const };
    const blocked = await blockingPeriods({ stationId, start: blockingStart, end });
    const start = nextStart();
    if (start + reservationMs > end)
      return { ...base, ...empty, reason: 'insufficient-time' as const };
    const carbonSlots = carbon.intervals.filter((slot) => slot.start >= start && slot.end <= end);
    const intensity = new Map(carbonSlots.map((slot) => [slot.start, slot.gramsPerKWh]));
    const clean = new Map(generation?.intervals.map((slot) => [slot.start, cleanShare(slot.mix)]));
    let earliest: Recommendation | null = null;
    let lowestCarbon: Recommendation | null = null;
    let hasCoveredWindow = false;
    for (let from = start; from + reservationMs <= end; from += halfHourMs) {
      const until = from + reservationMs;
      const option = evaluateWindow(from, until, departure, estimate, intensity, clean);
      if (!option) continue;
      hasCoveredWindow = true;
      if (blocked.some((period) => period.start < until && from < period.end)) continue;
      earliest ??= option;
      // Allow for rounding noise in mathematically equivalent weighted sums.
      if (
        !lowestCarbon ||
        lowestCarbon.averageCarbonIntensity - option.averageCarbonIntensity >
          4 * Number.EPSILON * lowestCarbon.averageCarbonIntensity
      ) {
        lowestCarbon = option;
      }
    }

    const reason = earliest ? null : hasCoveredWindow ? 'no-availability' : 'forecast-coverage';
    const difference =
      earliest && lowestCarbon && earliest.start !== lowestCarbon.start
        ? earliest.emissionsKg - lowestCarbon.emissionsKg
        : 0;
    return {
      ...base,
      earliest,
      lowestCarbon,
      reason,
      savings:
        earliest && earliest.emissionsKg > 0 && difference > 0
          ? { kg: difference, percent: (difference / earliest.emissionsKg) * 100 }
          : null,
      forecast: {
        ...carbon.forecast,
        ...describeCoverage({ start, end }, carbonSlots),
      },
    };
  };
}
