import cors from 'cors';
import express from 'express';
import { HttpError } from './errors/http-error.ts';
import { errorHandler } from './middleware/error-handler.ts';
import { logJson, requestLogger } from './middleware/logger.ts';
import type { Logger } from './middleware/logger.ts';
import { createApiRouter } from './routes/api.ts';
import type { ApiDependencies } from './routes/api.ts';

interface AppOptions extends ApiDependencies {
  corsOrigins: readonly string[];
  secureCookies?: boolean;
  logger?: Logger;
}

export function createApp({
  corsOrigins,
  secureCookies = false,
  logger = logJson,
  ...dependencies
}: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger(logger));
  app.use(
    cors({
      origin: [...corsOrigins],
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PATCH'],
    }),
  );
  app.use('/api', createApiRouter(dependencies, { corsOrigins, secureCookies }));
  app.use((_req, _res, next) => next(new HttpError('NOT_FOUND')));
  app.use(errorHandler(logger));
  return app;
}
