import type { DeparturePlan, DepartureRequest } from '../features/charging-planner/departure-model';
import type { ChargingWindow, EnergyMixReport, ForecastRange } from '../features/energy/models';
import type {
  Availability,
  BookingRequest,
  Reservation,
  Schedule,
  Station,
} from '../features/reservations/models';
import type { Duration } from '../lib/time';

export interface BookingEstimate {
  availability: Availability;
  clean: number | null;
}

export interface ReservationChange {
  reservation: Reservation;
  schedule?: Schedule;
}

export type CancellationChange = Partial<ReservationChange>;

export interface ForecastService {
  planDeparture?(input: DepartureRequest, signal?: AbortSignal): Promise<DeparturePlan>;
  getMix(firstDay: string, signal?: AbortSignal): Promise<EnergyMixReport>;
  findWindows(
    range: ForecastRange,
    duration: Duration,
    signal?: AbortSignal,
  ): Promise<readonly ChargingWindow[]>;
}

export interface ReservationService {
  loadStations(signal?: AbortSignal): Promise<readonly Station[]>;
  loadSchedule(signal?: AbortSignal): Promise<Schedule>;
  checkBooking(request: BookingRequest, signal?: AbortSignal): Promise<BookingEstimate>;
  createBooking(request: BookingRequest): Promise<ReservationChange>;
  cancelBooking(id: string): Promise<CancellationChange>;
}

export interface WorkspaceServices {
  forecasts: ForecastService;
  reservations: ReservationService;
}

export class ReservationError extends Error {
  constructor(
    public readonly code: 'invalid' | 'conflict' | 'unavailable' | 'not-found' | 'cannot-cancel',
    message: string,
  ) {
    super(message);
    this.name = 'ReservationError';
  }
}
