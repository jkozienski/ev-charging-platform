import type { Duration } from '../../lib/time';
import type { DayMix, EnergyMixReport } from '../energy/models';

export interface DepartureRequest {
  stationId: string;
  batteryCapacityKWh: number;
  currentSoC: number;
  targetSoC: number;
  departureTime: string;
}

export interface DepartureWindow {
  start: string;
  completeAt: string;
  end: string;
  emissionsKg: number;
  averageCarbonIntensity: number;
  clean: number | null;
  timeBeforeDepartureMs: number;
}

export interface DeparturePlan {
  stationId: string;
  horizonEnd: string;
  beyondHorizon: boolean;
  estimate: {
    powerKW: number;
    efficiency: number;
    batteryEnergyKWh: number;
    gridEnergyKWh: number;
    chargingHours: number;
    reservationHours: Duration;
  };
  earliest: DepartureWindow | null;
  lowestCarbon: DepartureWindow | null;
  savings: { kg: number; percent: number } | null;
  reason: 'insufficient-time' | 'no-availability' | 'forecast-coverage' | null;
  forecast:
    | (NonNullable<EnergyMixReport['forecast']> & {
        coverage: NonNullable<DayMix['coverage']>;
        reportedIntervals: number;
        expectedIntervals: number;
      })
    | null;
}
