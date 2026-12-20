/**
 * The ORIGINAL 60 bot ids, computed from a fixed seed. SERVER AND MIGRATION ONLY: this file must never reach the app
 * bundle (the test `bundle.test.ts` fails the build if it does), because anyone holding the seed can list every bot.
 * After the re-key (docs/superpowers/specs/2026-12-20-bot-rekey-design.md) the live roster is the data in
 * `bots/_roster`; these ids are only the starting point for a fresh database and the "old ids" the migration removes.
 */
import { mulberry32 } from './hash';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ROSTER_SEED = 0x5a17ac;
export const LEGACY_BOT_COUNT = 60;

/** Legacy bot n's document id: 28 letters and digits, the same shape as a Firebase uid. */
export function legacyBotId(n: number): string {
  const r = mulberry32(ROSTER_SEED + n * 7919);
  let s = '';
  for (let i = 0; i < 28; i++) s += ID_CHARS[Math.floor(r() * ID_CHARS.length)];
  return s;
}

export const LEGACY_BOT_IDS: readonly string[] = Array.from({ length: LEGACY_BOT_COUNT }, (_, n) => legacyBotId(n));

/** A fresh random id in the same shape (28 letters and digits), from the platform's secure randomness. */
export function randomBotId(bytes: (n: number) => Uint8Array): string {
  let s = '';
  // Rejection sampling keeps every character equally likely (256 is not a multiple of 62).
  while (s.length < 28) for (const b of bytes(40)) if (b < 248 && s.length < 28) s += ID_CHARS[b % 62];
  return s;
}
