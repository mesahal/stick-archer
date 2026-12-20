import type { Firestore } from 'firebase-admin/firestore';
import { Slot } from '../../phaser-game/src/economy/botLife';

/**
 * `bots/_plan`: the background matches of one hour, decided by the hourly job (economy/botLife.ts planHour) and kept so a
 * profile can say a bot is "in a match" and the next hour's job can record exactly those matches. Server-only.
 */
export const PLAN_DOC = 'bots/_plan';
export interface PlanDoc {
  hour: number;
  slots: Slot[];
  /** True once the next hour's job has recorded these matches on the bots (it never does it twice). */
  resolved: boolean;
}

const TTL_MS = 30_000;
let cached: { slots: Slot[]; at: number; db: Firestore } | null = null;

export function resetPlanCache() {
  cached = null;
}

export async function readPlan(db: Firestore): Promise<PlanDoc | null> {
  const d = (await db.doc(PLAN_DOC).get()).data() as PlanDoc | undefined;
  return d && typeof d.hour === 'number' && Array.isArray(d.slots) ? { hour: d.hour, slots: d.slots, resolved: d.resolved === true } : null;
}

/** The slots of the plan on file (only those running at a given moment matter to the caller). Cached for 30 s. */
export async function loadPlanSlots(db: Firestore, now = Date.now()): Promise<Slot[]> {
  if (cached && cached.db === db && now - cached.at < TTL_MS) return cached.slots;
  let slots: Slot[] = [];
  try {
    slots = (await readPlan(db))?.slots ?? [];
  } catch (e) {
    console.error('bots/_plan read failed; showing no bot in a match', e);
  }
  cached = { slots, at: now, db };
  return slots;
}
