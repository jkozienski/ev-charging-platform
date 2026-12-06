import express from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../errors/http-error.ts';

export function reservationWriteGuards(allowedOrigins: readonly string[]): RequestHandler[] {
  const requireJson: RequestHandler = (req, _res, next) => {
    const origin = req.get('Origin');
    if (
      origin !== undefined
        ? !allowedOrigins.includes(origin)
        : req.get('Sec-Fetch-Site') === 'cross-site'
    )
      return next(new HttpError('ORIGIN_FORBIDDEN'));
    const mediaType = req.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json') {
      return next(new HttpError('UNSUPPORTED_RESERVATION_MEDIA_TYPE'));
    }
    return next();
  };
  return [requireJson, express.json({ limit: '8kb', strict: true, inflate: false })];
}
