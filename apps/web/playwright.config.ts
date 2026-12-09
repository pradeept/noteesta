import { defineConfig, devices } from '@playwright/test';

const existingServer = process.env.NOTEESTA_PLAYWRIGHT_BASE_URL;
const defaultServer = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: existingServer ?? defaultServer, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: existingServer
    ? undefined
    : {
        command:
          'node scripts/build-three-runtime.mjs && next dev --hostname 127.0.0.1 --port 3100',
        url: `${defaultServer}/login`,
        reuseExistingServer: false,
        env: {
          NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8000/api/v1',
        },
      },
});
