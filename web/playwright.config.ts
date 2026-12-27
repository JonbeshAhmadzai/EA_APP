import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173';

// Tests run against the production build, so run `pnpm build` first.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    command: 'pnpm preview --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
