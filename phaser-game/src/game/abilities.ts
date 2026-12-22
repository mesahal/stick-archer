// src/game/abilities.ts
import { DAMAGE } from '../config';
import { ARCHERS, ArcherId, Rarity } from '../economy/data';
import type { ZoneName } from './ballistics';
import { clamp, DEG, Vec } from '../util/math';

/**
 * Archer signature abilities (PROJECT_DOCUMENTATION §4). One per rarity. Charged by damage dealt,
 * armed by the player, spent on the next shot. Shared by both referees: GameScene (local) and
 * net/match.ts (online host). Headshots still always kill — no ability changes that.
 */
export type AbilityId = 'steady' | 'hawkeye' | 'heavy' | 'split';
export const ABILITY_IDS: AbilityId[] = ['steady', 'hawkeye', 'heavy', 'split'];
export const isAbilityId = (x: unknown): x is AbilityId => typeof x === 'string' && (ABILITY_IDS as string[]).includes(x);

export const ABILITIES: Record<AbilityId, { name: string; short: string; blurb: string }> = {
  steady: { name: 'STEADY AIM', short: 'STEADY', blurb: 'Your bow almost stops swaying until you shoot.' },
  hawkeye: { name: 'HAWK EYE', short: 'HAWK', blurb: 'Shows the whole flight of your next shot, wind included.' },
  heavy: { name: 'HEAVY ARROW', short: 'HEAVY', blurb: 'Your next arrow ignores the wind and hits 30% harder.' },
  split: { name: 'SPLIT SHOT', short: 'SPLIT', blurb: 'Your next shot fires three arrows in a fan.' },
};

const BY_RARITY: Record<Rarity, AbilityId> = { common: 'steady', rare: 'hawkeye', epic: 'heavy', legendary: 'split' };
export const abilityOf = (id: ArcherId): AbilityId => BY_RARITY[ARCHERS[id].rarity];

export const METER = { full: 100, onDeath: 25 } as const;

/** New meters after a hit: the shooter gains the HP it took, a killed victim gains the comeback bonus. */
export function meterAfterHit(meters: [number, number], shooter: 0 | 1, victim: 0 | 1, dealt: number, killed: boolean): [number, number] {
  const m: [number, number] = [meters[0], meters[1]];
  if (shooter !== victim) m[shooter] = clamp(m[shooter] + dealt, 0, METER.full);
  if (killed) m[victim] = clamp(m[victim] + METER.onDeath, 0, METER.full);
  return m;
}

export const STEADY = { swayMul: 0.15 } as const;
export const HAWKEYE = { previewSeconds: 3 } as const;
export const HEAVY = { dmgMul: 1.3 } as const;
export const SPLIT = { spreadDeg: 5 } as const;

export const shotWindMul = (base: number, ability?: AbilityId) => (ability === 'heavy' ? 0 : base);
export const limbDamage = (base: number, ability?: AbilityId) => (ability === 'heavy' ? Math.round(base * HEAVY.dmgMul) : base);

/**
 * Damage of one arrow that hit `zone` (ECONOMY.md §4.2): a headshot always kills, body/leg damage scales
 * with the shooter's archer (`dmgMul`) and a Heavy arrow hits harder. The ONE formula both referees use
 * (the local one in GameScene, the online host in net/match.ts), so they cannot drift apart.
 */
export const hitDamage = (zone: ZoneName, dmgMul: number, victimHp: number, ability?: AbilityId): number => {
  if (zone === 'head') return victimHp;
  const base = Math.round((zone === 'body' ? DAMAGE.body : DAMAGE.limb) * dmgMul);
  return limbDamage(base, ability);
};

const rotate = (v: Vec, deg: number): Vec => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};

/** The arrows one release makes. Split: the base id plus `b` (+spread) and `c` (−spread). */
export function shotsFor(shotId: string, vel: Vec, ability?: AbilityId): { shotId: string; vel: Vec }[] {
  if (ability !== 'split') return [{ shotId, vel: { ...vel } }];
  return [
    { shotId, vel: { ...vel } },
    { shotId: `${shotId}b`, vel: rotate(vel, SPLIT.spreadDeg) },
    { shotId: `${shotId}c`, vel: rotate(vel, -SPLIT.spreadDeg) },
  ];
}

/** Abilities the computer uses (DECISIONS "Archer abilities"). */
export const AI_ARMS: AbilityId[] = ['heavy', 'split'];
