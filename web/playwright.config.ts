import path from 'path';
import { defineConfig } from '@playwright/test';
import { E2E_DATABASE_PATH } from './e2e/database';

const port = Number(process.env.E2E_PORT ?? 3100);

if (E2E_DATABASE_PATH.startsWith(path.resolve(__dirname, 'data'))) {
  throw new Error(`Refusing to run e2e against the live database (${E2E_DATABASE_PATH}). Point E2E_DATABASE_PATH at a copy.`);
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `./node_modules/.bin/next dev -p ${port}`,
    url: `http://localhost:${port}/api/auth/status`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...(process.env as Record<string, string>),
      DATABASE_PATH: E2E_DATABASE_PATH,
      RETENTION_HOURS: '0',
    },
  },
});
