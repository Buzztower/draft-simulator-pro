import { defineConfig, devices } from '@playwright/test';

// Set PLAYWRIGHT_BASE_URL to run against a deployed site instead of a local build.
const deployedUrl = process.env.PLAYWRIGHT_BASE_URL;
const localUrl = 'http://localhost:4321';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: deployedUrl ?? localUrl },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: deployedUrl
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --ignore-lock',
        url: `${localUrl}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
