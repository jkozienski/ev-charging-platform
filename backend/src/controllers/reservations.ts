import type { CookieOptions, Request, Response } from 'express';
import type { createReservationService } from '../services/reservations.ts';
import { hourMs } from '../utils/london-time.ts';
import { hashSessionToken } from '../utils/reservation-session.ts';
import {
  parseAvailability,
  parseBooking,
  parseCancellation,
  parseScope,
} from '../validators/reservation-request.ts';

export function reservationControllers(
  service: ReturnType<typeof createReservationService>,
  secureCookies: boolean,
) {
  const cookieName = secureCookies ? '__Host-ev-reservation-session' : 'ev-reservation-session';
  const cookieOptions: CookieOptions = {
    secure: secureCookies,
    httpOnly: true,
    sameSite: 'lax',
    path: secureCookies ? '/' : '/api/reservations',
    maxAge: 8760 * hourMs,
  };

  function ownerHash(req: Request): Buffer | null {
    const prefix = `${cookieName}=`;
    const cookies = req.headers.cookie
      ?.split(';')
      .map((cookie) => cookie.trim())
      .filter((cookie) => cookie.startsWith(prefix));
    const token = cookies?.length === 1 ? cookies[0]?.slice(prefix.length) : undefined;
    return token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? hashSessionToken(token) : null;
  }

  return {
    async list(req: Request, res: Response) {
      const reservations = await service.list(parseScope(req.query), ownerHash(req));
      res.set('Cache-Control', 'no-store').json(reservations);
    },
    async availability(req: Request<{ id: string }>, res: Response) {
      const availability = await service.availability(parseAvailability(req.params.id, req.query));
      res.set('Cache-Control', 'no-store').json(availability);
    },
    async create(req: Request, res: Response) {
      const { reservation, token } = await service.create(parseBooking(req.body), ownerHash(req));
      if (token) res.cookie(cookieName, token, cookieOptions);
      res.set('Cache-Control', 'no-store').status(201).json(reservation);
    },
    async cancel(req: Request<{ id: string }>, res: Response) {
      await service.cancel(parseCancellation(req.params.id, req.body), ownerHash(req));
      res.set('Cache-Control', 'no-store').status(204).end();
    },
  };
}
