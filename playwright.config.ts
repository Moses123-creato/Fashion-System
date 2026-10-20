import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for Stockflow.
 *
 * The E2E layer owns `tests/e2e/**`. Vitest must never try to run those files
 * — `vitest.config.ts` excludes them.
 *
 * ⚠️ The base URL points at :3001 because that is the port the dev server
 * binds when 3000 is taken. Both are probed by `tests/e2e/helpers/app.ts`.
 */
export default defineConfig({
  testDir: './tests/e2e',

  // ⛔ NO `waitForTimeout` ANYWHERE IN A TEST.
  // Every wait must be a web-first assertion. A timeout in a test is a lie
  // about how fast the app is.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },

  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3001',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],

  // The dev server must be running. `reuseExistingServer` keeps a local run
  // fast; CI starts a fresh one so a stale build can never be tested.
  webServer: process.env.CI
    ? {
        command: 'npm run dev',
        url: process.env.BASE_URL ?? 'http://localhost:3001',
        reuseExistingServer: false,
        timeout: 180_000,
      }
    : undefined,
});
