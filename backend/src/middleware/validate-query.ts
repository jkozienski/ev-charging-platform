import type { RequestHandler } from 'express';
import { HttpError } from '../errors/http-error.ts';

export const rejectQueryParameters: RequestHandler = (req, _res, next) => {
  if (Object.keys(req.query).length > 0) {
    next(new HttpError('BAD_REQUEST'));
    return;
  }
  next();
};
