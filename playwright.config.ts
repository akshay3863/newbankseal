import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (`npm run test:e2e`), always against the demo server: an in-memory
 * database with dummy data and no real email, uploads or Neon (`scripts/dev-demo.mjs`).
 *
 * One worker: the tests share that database, and publishing in one would change what
 * another counts.
 */
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3001',
    // Locally, the installed Chrome. CI downloads Playwright's own Chromium.
    ...(process.env.CI ? {} : { channel: 'chrome' }),
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev:demo',
    url: 'http://localhost:3001/api/banks',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
