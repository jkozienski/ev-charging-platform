import { polish } from '../locales/messages';
import type { Message } from '../locales/messages';
import { ApiError } from './api/client';
import { ReservationError } from './contracts';

function isMessage(message: string): message is Message {
  return Object.hasOwn(polish, message);
}

export function errorMessage(error: unknown, fallback: Message, mutation = false): Message {
  if (error instanceof ReservationError && isMessage(error.message)) return error.message;
  if (!(error instanceof ApiError)) return fallback;
  if (error.kind === 'configuration') return 'The API URL is missing or invalid.';
  if (
    mutation &&
    (error.kind === 'payload' || error.kind === 'network' || (error.status ?? 0) >= 500)
  ) {
    return 'Could not confirm the reservation change. Refresh the schedule before trying again.';
  }
  if (error.kind === 'payload') return 'The service returned invalid data.';
  if (error.kind === 'network')
    return 'Could not connect to the service. Check your connection and try again.';
  switch (error.status) {
    case 403:
      return fallback === 'Could not cancel the reservation.'
        ? 'This reservation belongs to a different browser session.'
        : fallback;
    case 400:
    case 422:
      return mutation ? 'Check the reservation details and try again.' : fallback;
    case 404:
      return mutation ? 'The selected station or reservation was not found.' : fallback;
    case 409:
      return fallback === 'Could not cancel the reservation.'
        ? 'Only upcoming reservations can be cancelled.'
        : 'This station is already reserved during part of the selected period.';
    case 429:
      return 'Too many requests. Wait a moment and try again.';
    case 500:
    case 502:
    case 503:
    case 504:
      return 'Service is temporarily unavailable. Try again shortly.';
    default:
      return fallback;
  }
}
