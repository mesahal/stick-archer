import { randomBytes } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { LEGACY_BOT_IDS } from '../../phaser-game/src/economy/botIds';

/**
 * Which accounts are server bots. This is DATA (`bots/_roster`, server-only), not code: the app bundle must not be able
 * to produce a live bot id (docs/superpowers/specs/2026-12-20-bot-rekey-design.md). A database that has no roster yet
 * gets one holding the original 60 ids, so the first deploy changes nothing; the re-key script later swaps the ids.
 */
export interface Roster {
  /** In roster order (the order bots were created; used for stable tie-breaks). */
  readonly ids: readonly string[];
  has(id: unknown): boolean;
}

export const ROSTER_DOC = 'bots/_roster';
const TTL_MS = 60_000;
let cached: { roster: Roster; at: number; db: Firestore } | null = null;

export function rosterOf(ids: readonly string[]): Roster {
  const set = new Set(ids);
  return { ids, has: (id) => typeof id === 'string' && set.has(id) };
}

/** Test hook: forget the cached roster (a test that rewrites `bots/_roster`). */
export function resetRosterCache() {
  cached = null;
}

export async function loadRoster(db: Firestore, now = Date.now()): Promise<Roster> {
  if (cached && cached.db === db && now - cached.at < TTL_MS) return cached.roster;
  const ref = db.doc(ROSTER_DOC);
  let ids = (await ref.get()).get('ids') as string[] | undefined;
  if (!Array.isArray(ids) || !ids.length) {
    // First run on this database: seed with the original roster. create() fails if another instance won the race; then read theirs.
    try {
      await ref.create({ v: 1, ids: [...LEGACY_BOT_IDS], createdAt: now });
      ids = [...LEGACY_BOT_IDS];
    } catch {
      ids = (await ref.get()).get('ids') as string[];
    }
  }
  const roster = rosterOf(ids);
  cached = { roster, at: now, db };
  return roster;
}

/** A fresh bot id; the platform's secure randomness, rejection-sampled over 62 characters. */
export const newBotId = (): string => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  while (s.length < 28) for (const b of randomBytes(40)) if (b < 248 && s.length < 28) s += alphabet[b % 62];
  return s;
};

/** True while a re-key is running (config/bots.paused, set and cleared by rekey.ts): the bot jobs stand still. */
export async function botsPaused(db: Firestore): Promise<boolean> {
  return (await db.doc('config/bots').get()).get('paused') === true;
}
