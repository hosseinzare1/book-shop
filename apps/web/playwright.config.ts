import { defineConfig, devices } from '@playwright/test';

/** Browser smoke test against the running stack, through Kong. Start it with `make e2e-web`. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  timeout: 60_000,
  // A checkout with a failing payment may take several seconds.
  expect: { timeout: 15_000 },
  use: {
    // "localhost", not 127.0.0.1: browsers store our Secure cookies over http only there.
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8000',
    locale: 'fa-IR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
});
