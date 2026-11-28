import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  optimizeDeps: { include: ['photon-realtime'] },
});
