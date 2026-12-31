import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (`pnpm e2e`): the built front (`vp preview`) against the
 * real API on an in-memory Postgres (server/local.ts), migrated and
 * empty at startup. Nothing to install besides the browser
 * (`pnpm exec playwright install chromium`), or PLAYWRIGHT_CHANNEL=msedge to
 * use the one of the computer.
 */
const API_PORT = 3111;
const WEB_PORT = 4183;
const CHANNEL = process.env.PLAYWRIGHT_CHANNEL;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  // One API database for all tests: each test signs in with its own account.
  workers: isCI ? 2 : undefined,
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], channel: CHANNEL },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: CHANNEL } },
  ],
  webServer: [
    {
      command: 'vpx server/local.ts',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), DATA_DIR: 'memory' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `vp build && vp preview --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
