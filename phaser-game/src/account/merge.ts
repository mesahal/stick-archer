import type { CharacterId, Difficulty } from '../config';
import { levelFromTotalXp, Profile } from '../state/save';

/**
 * The part of the profile that lives in the cloud (Firestore `profiles/{uid}`).
 *
 * Merging is three-way: `base` is what this device last synced. Counters merge by adding this
 * device's change since `base` to the cloud value, so two devices that played offline both keep
 * their earnings (edge case A3) instead of the last writer erasing the other.
 */
export interface CloudProfile {
  coins: number;
  gems: number;
  totalXp: number;
  wins: number;
  losses: number;
  character: CharacterId;
  difficulty: Difficulty;
  displayName: string;
  lastHourlyClaim: number;
  last12hClaim: number;
  rewardedMatchIds: string[];
  /** Local clock of the last preference change (character/difficulty/name), for last-writer-wins. */
  prefsAt: number;
}

const COUNTERS = ['coins', 'gems', 'totalXp', 'wins', 'losses'] as const;

export function toCloud(p: Profile, prefsAt: number): CloudProfile {
  return {
    coins: p.coins,
    gems: p.gems,
    totalXp: p.totalXp,
    wins: p.wins,
    losses: p.losses,
    character: p.character,
    difficulty: p.difficulty,
    displayName: p.displayName,
    lastHourlyClaim: p.lastHourlyClaim,
    last12hClaim: p.last12hClaim,
    rewardedMatchIds: [...p.rewardedMatchIds],
    prefsAt,
  };
}

/** Writes merged cloud values back into the live profile (level/xp derived from totalXp). */
export function applyCloud(p: Profile, c: CloudProfile) {
  p.coins = c.coins;
  p.gems = c.gems;
  p.totalXp = c.totalXp;
  const lv = levelFromTotalXp(c.totalXp);
  p.level = lv.level;
  p.xp = lv.xp;
  p.wins = c.wins;
  p.losses = c.losses;
  p.character = c.character;
  p.difficulty = c.difficulty;
  p.displayName = c.displayName || p.displayName;
  p.lastHourlyClaim = c.lastHourlyClaim;
  p.last12hClaim = c.last12hClaim;
  p.rewardedMatchIds = [...c.rewardedMatchIds];
}

/**
 * - no cloud copy yet → this device's profile becomes the cloud copy
 * - no base (this device never synced with this account) → the account wins (A1 default)
 * - otherwise counters add this device's delta, chests keep the latest claim, paid match ids
 *   union, preferences go to whichever changed last
 */
export function merge3(cloud: CloudProfile | null, local: CloudProfile, base: CloudProfile | null): CloudProfile {
  if (!cloud) return { ...local, rewardedMatchIds: [...local.rewardedMatchIds] };
  if (!base) return { ...cloud, rewardedMatchIds: union(cloud.rewardedMatchIds, []) };

  const out: CloudProfile = { ...cloud };
  for (const k of COUNTERS) out[k] = Math.max(0, cloud[k] + (local[k] - base[k]));
  out.lastHourlyClaim = Math.max(cloud.lastHourlyClaim, local.lastHourlyClaim);
  out.last12hClaim = Math.max(cloud.last12hClaim, local.last12hClaim);
  out.rewardedMatchIds = union(cloud.rewardedMatchIds, local.rewardedMatchIds);
  if (local.prefsAt > cloud.prefsAt) {
    out.character = local.character;
    out.difficulty = local.difficulty;
    out.displayName = local.displayName;
    out.prefsAt = local.prefsAt;
  }
  return out;
}

function union(a: string[], b: string[]) {
  return [...new Set([...a, ...b])].slice(-30);
}

/** Basic sanity bounds — the same limits the Firestore security rules enforce. */
export function isPlausible(c: CloudProfile): boolean {
  const n = (v: number, max: number) => Number.isFinite(v) && v >= 0 && v <= max;
  return (
    n(c.coins, 10_000_000) &&
    n(c.gems, 1_000_000) &&
    n(c.totalXp, 100_000_000) &&
    n(c.wins, 10_000_000) &&
    n(c.losses, 10_000_000) &&
    c.displayName.length <= 24 &&
    c.rewardedMatchIds.length <= 30
  );
}
