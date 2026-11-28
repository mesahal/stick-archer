import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
  // photon-realtime's npm build requires Node's `ws`; the browser's WebSocket stands in (src/shims/ws.ts).
  resolve: { alias: { ws: '/src/shims/ws.ts' } },
  optimizeDeps: { include: ['photon-realtime'] },
});
