import { build } from 'esbuild';
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'lib/index.js',
  external: ['firebase-admin', 'firebase-functions', 'google-auth-library'],
  logLevel: 'info',
});
