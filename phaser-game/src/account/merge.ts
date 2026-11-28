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
  /** ISO country code ("Playing for"), '' = not set. Missing on saves from before 2026-11-28. */
  country?: string;
  /** Local clock of the last preference change, for last-writer-wins. */
  prefsAt: number;
}

export function toCloud(p: Profile, prefsAt: number): CloudProfile {
  return { difficulty: p.difficulty, displayName: p.displayName, country: p.country, prefsAt };
}

export function applyCloud(p: Profile, c: CloudProfile) {
  p.difficulty = c.difficulty;
  p.displayName = c.displayName || p.displayName;
  // An account that never chose a country keeps this device's (possibly guessed) one.
  p.country = c.country || p.country;
}

/** No cloud → upload; no base → the account wins (A1); else the newer preferences win. */
export function merge3(cloud: CloudProfile | null, local: CloudProfile, base: CloudProfile | null): CloudProfile {
  const won = !cloud ? local : !base ? cloud : local.prefsAt > cloud.prefsAt ? local : cloud;
  // Always a string: Firestore refuses undefined fields, and an older save has no country.
  return { ...won, country: won.country || local.country || '' };
}

/** The same limits the Firestore security rules enforce. */
export function isPlausible(c: CloudProfile): boolean {
  return (
    ['easy', 'normal', 'hard'].includes(c.difficulty) &&
    c.displayName.length <= 24 &&
    Number.isFinite(c.prefsAt) &&
    (c.country === undefined || /^([A-Z]{2})?$/.test(c.country))
  );
}
