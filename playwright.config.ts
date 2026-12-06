import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env['CI'];

export default defineConfig({
  testDir: './e2e',
  forbidOnly: CI,
  // A new E2E-07 screen writes its baseline instead of failing (CI/CD §3); changed screens still fail.
  updateSnapshots: 'missing',
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    // Local sandboxes without Playwright's own browsers can point at a system Chromium.
    ...(process.env['PW_CHROMIUM_PATH']
      ? { launchOptions: { executablePath: process.env['PW_CHROMIUM_PATH'] } }
      : {}),
  },
  projects: [
    {
      // Test Plan §2: WebKit phone profile 440×956, DPR 3, touch.
      name: 'webkit-phone',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 440, height: 956 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // E2E runs the app bundle built with test hooks (`--mode e2e` → dist-e2e); the release bundle
  // (dist, no hooks) is built too so E2E-09 can check it.
  webServer: {
    command: 'pnpm build && pnpm build:e2e && pnpm preview:e2e',
    url: 'http://localhost:4173',
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
