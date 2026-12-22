import { defineConfig } from '@playwright/test';

const baseURL = process.env.SITE_URL || 'http://127.0.0.1:46127/';
export default defineConfig({
  testDir: 'tests',
  testMatch: 'browser.spec.js',
  timeout: 30000,
  workers: 1,
  use: { baseURL, channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    viewport: { width: 1366, height: 850 }, colorScheme: 'light', locale: 'en-US' },
  webServer: process.env.SITE_URL ? undefined : {
    command: 'npm start', url: baseURL, reuseExistingServer: !process.env.CI, timeout: 30000
  }
});
