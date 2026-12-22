import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { configDefaults } from 'vitest/config';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  // Shown on the Settings page (Info → Version).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
  // photon-realtime's npm build requires Node's `ws`; the browser's WebSocket stands in (src/shims/ws.ts).
  resolve: { alias: { ws: fileURLToPath(new URL('./src/shims/ws.ts', import.meta.url)) } },
  // e2e/*.spec.ts belong to Playwright (npm run e2e), not vitest.
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**', 'e2e-emulator/**'],
    // `npm run coverage`: text summary in the terminal, lcov + html in coverage/. No threshold yet.
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/testkit.ts', 'src/types/**'],
    },
  },
  optimizeDeps: { include: ['photon-realtime'] },
});
