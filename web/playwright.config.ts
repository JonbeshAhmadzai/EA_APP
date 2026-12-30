import { defineConfig, devices } from '@playwright/test';

import { APP as url } from './e2e/app';

// Tests run against the production build, so run `pnpm build` and `pnpm build:accounts` first. APP_URL=https://… tests the real site instead.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/setup.ts',
  fullyParallel: true,
  workers: process.env.CI ? 3 : 1, // three browsers need about 3 GB of memory
  // `@live` tests call Eurostat. Run them on request: LIVE=1 pnpm test:e2e
  grepInvert: process.env.LIVE ? undefined : /@live/,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', testIgnore: /performance/, use: devices['Desktop Chrome'] },
    // Afterwards, one by one: they need the computer for themselves.
    {
      name: 'performance',
      testMatch: /performance/,
      dependencies: ['chromium'],
      use: devices['Desktop Chrome'],
    },
  ],
  webServer: process.env.APP_URL
    ? undefined
    : [
        { command: 'pnpm preview --port 4173 --strictPort', url, reuseExistingServer: false },
        // The same app with accounts: `pnpm build:accounts`.
        {
          command: 'pnpm preview --mode accounts --port 4174 --strictPort',
          url: 'http://localhost:4174',
          reuseExistingServer: false,
        },
      ],
});
