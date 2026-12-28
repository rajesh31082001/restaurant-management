import { defineConfig, devices } from '@playwright/test';

const API_PORT = process.env.PW_API_PORT ?? '3000';
const CUSTOMER_PORT = process.env.PW_CUSTOMER_PORT ?? '5173';
const ADMIN_PORT = process.env.PW_ADMIN_PORT ?? '5174';
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;

export default defineConfig({
  testDir: './tests/e2e-browser',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node --env-file=apps/api/.env apps/api/dist/main.js',
      env: {
        ...process.env,
        PORT: API_PORT,
        FRONTEND_URL: `http://127.0.0.1:${CUSTOMER_PORT},http://127.0.0.1:${ADMIN_PORT},http://localhost:${CUSTOMER_PORT},http://localhost:${ADMIN_PORT}`,
      },
      url: `${API_ORIGIN}/api/v1/health/live`,
      reuseExistingServer: !process.env.CI,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 60_000,
    },
    {
      command: 'npm run dev:customer',
      env: {
        ...process.env,
        VITE_PORT: CUSTOMER_PORT,
        VITE_API_PROXY_TARGET: API_ORIGIN,
      },
      url: `http://127.0.0.1:${CUSTOMER_PORT}`,
      reuseExistingServer: !process.env.CI,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 60_000,
    },
    {
      command: 'npm run dev:admin',
      env: {
        ...process.env,
        VITE_PORT: ADMIN_PORT,
        VITE_API_PROXY_TARGET: API_ORIGIN,
      },
      url: `http://127.0.0.1:${ADMIN_PORT}`,
      reuseExistingServer: !process.env.CI,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 60_000,
    },
  ],
});
