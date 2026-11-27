import type { Difficulty } from '../config';
import type { Profile } from '../state/save';

/**
 * The part of the profile that lives in the cloud save (Firestore `profiles/{uid}`): preferences
 * only. Balances and progress are server-owned (`economy/{uid}`, written by the `eco` Cloud
 * Function — see src/economy/remote.ts), so there is nothing to merge but last-writer-wins prefs.
 */
export interface CloudProfile {
  difficulty: Difficulty;
  displayName: string;
  /** Local clock of the last preference change, for last-writer-wins. */
  prefsAt: number;
}

export function toCloud(p: Profile, prefsAt: number): CloudProfile {
  return { difficulty: p.difficulty, displayName: p.displayName, prefsAt };
}

export function applyCloud(p: Profile, c: CloudProfile) {
  p.difficulty = c.difficulty;
  p.displayName = c.displayName || p.displayName;
}

/** No cloud → upload; no base → the account wins (A1); else the newer preferences win. */
export function merge3(cloud: CloudProfile | null, local: CloudProfile, base: CloudProfile | null): CloudProfile {
  if (!cloud) return { ...local };
  if (!base) return { ...cloud };
  return local.prefsAt > cloud.prefsAt ? { ...local } : { ...cloud };
}

/** The same limits the Firestore security rules enforce. */
export function isPlausible(c: CloudProfile): boolean {
  return ['easy', 'normal', 'hard'].includes(c.difficulty) && c.displayName.length <= 24 && Number.isFinite(c.prefsAt);
}
