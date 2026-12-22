import { defineConfig, devices } from '@playwright/test';

// E2E for the game (canvas, driven through the Phaser scene graph — see e2e/helpers.ts) and the
// admin page. The game runs on a dev server with Firebase blanked (no live project is touched).
// Admin specs stub Firebase in the page; the emulator-backed specs are opt-in (E2E_EMULATOR=1).
const PORT = Number(process.env.E2E_PORT ?? 5199);
const GAME_VIEWPORT = process.env.CI ? { width: 640, height: 360 } : { width: 1280, height: 720 };

export default defineConfig({
  testDir: './e2e',
  timeout: process.env.CI ? 240_000 : 90_000,
  expect: { timeout: process.env.CI ? 45_000 : 15_000 },
  fullyParallel: !process.env.CI,
  // CI draws WebGL in software: one page at a time, and a small canvas (a quarter of the pixels), or the game crawls.
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure', viewport: GAME_VIEWPORT },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: GAME_VIEWPORT, channel: process.env.PW_CHANNEL || undefined } }],
  webServer: [
    // Firebase env blanked: the game falls back to the local hub and bots, never the live project.
    { command: `npx vite --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.CI, timeout: 120_000,
      env: { VITE_FIREBASE_API_KEY: '', VITE_FIREBASE_PROJECT_ID: '', VITE_FIREBASE_APP_ID: '' } },
    // The site/ folder, for the admin page (its Firebase modules are stubbed in the specs).
    { command: 'node e2e/static-server.mjs 5198', port: 5198, reuseExistingServer: !process.env.CI },
  ],
});
