export type ReservationScope = 'mine' | 'schedule';
export type Availability = 'available' | 'occupied' | 'unavailable';

export interface BookingPeriod {
  stationId: string;
  start: number;
  end: number;
}

export interface Booking extends BookingPeriod {
  duration: number;
}

export interface Reservation {
  id: string;
  stationId: string;
  start: string;
  end: string;
  duration: number;
  clean: number | null;
  owner: 'self' | 'other';
  cancelled: boolean;
}
