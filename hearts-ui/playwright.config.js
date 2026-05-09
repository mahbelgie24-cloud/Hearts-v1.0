import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.js',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173',
    browserName: 'chromium',
    headless: true,
    chromiumSandbox: false,
    launchOptions: {
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    },
    screenshot: 'on',
    video: 'off'
  },
  projects: [
    { name: 'Mobile-375', use: { viewport: { width: 375, height: 667 }, isMobile: true } },
    { name: 'Tablet-768', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'Desktop-1440', use: { viewport: { width: 1440, height: 900 } } }
  ]
});
