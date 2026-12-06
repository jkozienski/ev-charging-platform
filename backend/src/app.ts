import express from 'express';
import { createRuntime, logStartupError } from './runtime.ts';

const app = express();
try {
  createRuntime(process.env, app);
} catch (error) {
  logStartupError(error);
  throw new Error('Backend startup failed.', { cause: error });
}

export default app;
