import express from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../errors/http-error.ts';
import type { createDeparturePlanner } from '../services/departure-planner.ts';
import { parseChargingPlan } from '../validators/charging-plan-request.ts';

const parseJson = express.json({ limit: '8kb', strict: true, inflate: false });

export const chargingPlanJson: RequestHandler = (req, res, next) => {
  if (req.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json')
    return next(new HttpError('CHARGING_PLAN_MEDIA_TYPE'));
  parseJson(req, res, (error?: { status?: number }) => {
    if (error?.status === 400) return next(new HttpError('INVALID_CHARGING_PLAN'));
    if (error?.status === 413) return next(new HttpError('CHARGING_PLAN_BODY_TOO_LARGE'));
    if (error?.status === 415) return next(new HttpError('CHARGING_PLAN_MEDIA_TYPE'));
    next(error);
  });
};

export function chargingPlansController(
  recommend: ReturnType<typeof createDeparturePlanner>,
): RequestHandler {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await recommend(parseChargingPlan(req.body)));
  };
}
