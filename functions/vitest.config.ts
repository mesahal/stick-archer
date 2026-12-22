import { defineConfig } from 'vitest/config';
// The emulator test files share one Firestore/Auth emulator, so they run one file at a time: in parallel, one
// file's accounts show up in another's counts (admin "kind all", botFriends), which failed about 1 run in 6.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 20_000, fileParallelism: false } });
