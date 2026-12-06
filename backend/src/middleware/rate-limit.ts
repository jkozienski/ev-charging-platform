import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../errors/http-error.ts';

export function createRateLimiter(identifier: 'api' | 'reservation-writes', limit: number) {
  return rateLimit({
    identifier,
    limit,
    windowMs: 60_000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Express ignores forwarding headers unless a matching proxy was configured.
    validate: { xForwardedForHeader: false },
    handler: (_req, _res, next) => next(new HttpError('RATE_LIMITED')),
  });
}
