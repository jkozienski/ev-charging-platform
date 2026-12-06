import { defineConfig } from '@playwright/test';
import config from './playwright.config';

export default defineConfig({
  ...config,
  globalSetup: './tests/start-e2e.ts',
  testMatch: '**/*.e2e.ts',
  outputDir: '.cache/playwright-e2e',
});
