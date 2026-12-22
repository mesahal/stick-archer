import { defineConfig, devices } from '@playwright/test';

// E2E against the local Firebase emulators: the game signed in (guest and Google accounts), the
// server economy, friends, leaderboard, and the real admin page calling the real `admin` function.
// Several browser contexts are several players. Needs Java 21+ and the Firebase CLI (see README).
// Run: npm run e2e:emulator
const GAME = Number(process.env.E2E_GAME_PORT ?? 5197); // parallel runs (several agents) each pick their own
const VIEWPORT = process.env.CI ? { width: 640, height: 360 } : { width: 1280, height: 720 };

export default defineConfig({
  testDir: './e2e-emulator',
  timeout: process.env.CI ? 300_000 : 120_000,
  expect: { timeout: process.env.CI ? 45_000 : 20_000 },
  // One emulator, shared state: files run one after another; tests use fresh users so order does not matter.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://localhost:${GAME}`, trace: 'retain-on-failure', screenshot: 'only-on-failure', viewport: VIEWPORT },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: VIEWPORT, channel: process.env.PW_CHANNEL || undefined } }],
  webServer: [
    { command: 'bash e2e-emulator/start-emulators.sh', url: 'http://127.0.0.1:4400', reuseExistingServer: true, timeout: 240_000 },
    { command: `npx vite --mode emulator --port ${GAME} --strictPort`, port: GAME, reuseExistingServer: !process.env.CI, timeout: 120_000 },
  ],
});
