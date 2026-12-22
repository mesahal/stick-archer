import { defineConfig, devices } from '@playwright/test';

// E2E for the game (canvas, driven through the Phaser scene graph — see e2e/helpers.ts) and the
// admin page. The game runs on a dev server with Firebase blanked (no live project is touched).
// Admin specs stub Firebase in the page; the emulator-backed specs are opt-in (E2E_EMULATOR=1).
const PORT = 5199;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure', viewport: { width: 1280, height: 720 } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, channel: process.env.PW_CHANNEL || undefined } }],
  webServer: [
    // Firebase env blanked: the game falls back to the local hub and bots, never the live project.
    { command: `npx vite --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.CI, timeout: 120_000,
      env: { VITE_FIREBASE_API_KEY: '', VITE_FIREBASE_PROJECT_ID: '', VITE_FIREBASE_APP_ID: '' } },
    // The site/ folder, for the admin page (its Firebase modules are stubbed in the specs).
    { command: 'node e2e/static-server.mjs 5198', port: 5198, reuseExistingServer: !process.env.CI },
  ],
});
