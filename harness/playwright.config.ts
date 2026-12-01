import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3999',
    viewport: { width: 1400, height: 1000 },
    // browser preinstalled in this environment
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: { command: 'node server.js', url: 'http://localhost:3999/index.html', reuseExistingServer: true },
});
