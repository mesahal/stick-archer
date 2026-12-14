/**
 * Game constants. Values were ported from the original Unity version unless a comment says
 * otherwise; Documentation/PROJECT_DOCUMENTATION.md §4–5 describes the rules. World units are Unity metres, y up, origin at screen centre.
 */

export const GAME_W = 1920;
export const GAME_H = 1080;
/** Unity arena camera: orthographic size 5.5 → 11 world units visible vertically. */
export const PPU = GAME_H / 11;

export const ARENA = {
  groundY: -4.5,
  spawnX: 5.5,
  platformWidth: 3.5,
  platformThickness: 0.6,
  surfaceMin: -2.8,
  surfaceMax: 1.4,
  maxSurfaceDelta: 3.0,
  crateX: 3.0,
  crateSize: 0.6,
  pillarMinTop: -4.5 + 1.4,
  pillarMaxTop: 2.4,
  /** Painted column aspect (w/h); width capped so a tall pillar can't deadlock rounds. */
  pillarAspect: 0.38,
  pillarMinWidth: 0.7,
  pillarMaxWidth: 1.8,
} as const;

export const SWAY = { minDeg: -30, maxDeg: 58, hz: 0.48 } as const;

/** launchForce lerp(3, 9) / arrow mass 0.5 → 6…18 m/s. */
export const CHARGE = { maxTime: 1.5, minSpeed: 6, maxSpeed: 18 } as const;

export const ARROW = {
  gravityScale: 1.2,
  lifetime: 4,
  /** Ignores hits on its own shooter for this long after release. */
  grace: 0.15,
  /** Visual length in world units. */
  length: 0.95,
  stuckFadeAfter: 3,
} as const;

export const ENV = {
  baseGravity: 9.81,
  minGravity: 0.5,
  maxGravity: 1.5,
  maxWind: 8,
  /**
   * Unity applied wind as AddForce(wind × fixedDeltaTime) on a 0.5 kg arrow — at most
   * ±0.32 m/s², too small to notice. Here wind is a readable ±1 m/s² and shown on the HUD.
   */
  windAccelPerUnit: 0.12,
} as const;

export const DAMAGE = { head: 100, body: 30, limb: 15 } as const;
export const MAX_HP = 100;

export const MATCH = { scoreToWin: 5, respawnDelay: 2 } as const;

export const ECONOMY = {
  coinsPerMatch: 0,
  coinsPerWin: 100,
  xpPerMatch: 20,
  xpPerWin: 50,
  hourlyCoins: 100,
  hourlyCooldownMs: 60 * 60 * 1000,
} as const;

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Reaction delay (s), aim noise (± deg) and weak-shot charge noise — PROJECT_DOCUMENTATION §5. */
export const AI_TUNING: Record<Difficulty, { delay: [number, number]; aimNoise: number; chargeNoise: [number, number] }> = {
  easy: { delay: [1.9, 3.2], aimNoise: 17, chargeNoise: [-0.15, 0.08] },
  normal: { delay: [1.1, 2.0], aimNoise: 7, chargeNoise: [-0.05, 0.03] },
  hard: { delay: [0.7, 1.3], aimNoise: 2.5, chargeNoise: [-0.01, 0.01] },
};

/** Archers are the economy roster (src/economy/data.ts); kept under the old names for callers. */
export type { ArcherId as CharacterId } from './economy/data';
export { ARCHERS as CHARACTERS } from './economy/data';

/** Backgrounds a seed picks from when no tour is given. Kept at the original four: adding to it would change which arena an old seed draws. Tours 5-8 pass their own. */
export const ARENAS = ['arena_duel', 'arena_forest', 'arena_canyon', 'arena_fortress'] as const;
/** Every arena background, including the tour-only ones (`TOURS[].bg`). */
export type ArenaBg = import('./economy/data').TourDef['bg'];
