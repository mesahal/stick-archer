import type { Difficulty } from '../config';
import type { Rect, Vec } from '../util/math';
import { Env, firstSolid, HitZones, segmentZones, step, ZoneName } from './ballistics';
import { zonesFor } from './geometry';

/**
 * Duck — shown to players as "Sit" (DECISIONS "Duck prototype"). On in every match type when the
 * owner's game-wide switch is on (`config/features`, state/features.ts). The local referee
 * (GameScene) and the online one (net/match.ts) both apply these rules.
 *
 * Ducking has costs on purpose, or the best play is to stay down until the arrow passes:
 * - no drawing while down or standing back up (ducking cancels a draw in progress);
 * - at most `maxSec` down, then the archer stands up by itself;
 * - standing up takes `riseSec`, unprotected and still unable to draw;
 * - after standing up, `cooldownSec` before the next duck.
 * While down the figure is lower (arrows aimed high fly over) and a head hit counts as a body hit.
 */
export const DUCK = {
  maxSec: 1.5,
  riseSec: 0.3,
  cooldownSec: 1.5,
  /** Height of the ducked figure (and its hit zones) as a share of standing. */
  crouch: 0.67,
  /** Seconds to get all the way down (visual only; protection starts at once). */
  downSec: 0.08,
} as const;

export type DuckPhase = 'up' | 'down' | 'rising';

export class DuckState {
  phase: DuckPhase = 'up';
  /** Seconds in the current phase. */
  t = 0;
  /** Seconds until the next duck is allowed (counts down while up). */
  cooldown = 0;

  /**
   * Start ducking. False while not allowed (already down, standing up, cooling down). `graceSec`
   * forgives that much cooldown: the other phone's copy of a remote player runs a little behind.
   */
  press(graceSec = 0): boolean {
    if (this.phase !== 'up' || this.cooldown > graceSec) return false;
    this.phase = 'down';
    this.t = 0;
    return true;
  }

  /** Let go: start standing up. */
  release() {
    if (this.phase !== 'down') return;
    this.phase = 'rising';
    this.t = 0;
  }

  step(dt: number) {
    this.t += dt;
    if (this.phase === 'down' && this.t >= DUCK.maxSec) {
      this.phase = 'rising';
      this.t = 0;
    } else if (this.phase === 'rising' && this.t >= DUCK.riseSec) {
      this.phase = 'up';
      this.t = 0;
      this.cooldown = DUCK.cooldownSec;
    } else if (this.phase === 'up') {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
  }

  reset() {
    this.phase = 'up';
    this.t = 0;
    this.cooldown = 0;
  }

  /** Protected: lower hit zones, head hits count as body hits. */
  get down() {
    return this.phase === 'down';
  }

  get canDraw() {
    return this.phase === 'up';
  }

  /** How far down the figure is drawn: 0 standing … 1 fully ducked. */
  get lowered01() {
    if (this.phase === 'down') return Math.min(1, this.t / DUCK.downSec);
    if (this.phase === 'rising') return Math.max(0, 1 - this.t / DUCK.riseSec);
    return 0;
  }
}

/** Standing zones squashed toward the feet by DUCK.crouch. */
export function duckedZonesFor(feet: Vec, facing: 1 | -1): HitZones {
  const z = zonesFor(feet, facing);
  const k = DUCK.crouch;
  const lower = (y: number) => feet.y + (y - feet.y) * k;
  return {
    head: { c: { x: z.head.c.x, y: lower(z.head.c.y) }, r: z.head.r },
    body: { ...z.body, y: lower(z.body.y), h: z.body.h * k },
    legs: { ...z.legs, y: lower(z.legs.y), h: z.legs.h * k },
  };
}

/** A ducked archer's head is tucked behind the shoulders: a head hit only does body damage. */
export function duckedZone(zone: ZoneName, down: boolean): ZoneName {
  return down && zone === 'head' ? 'body' : zone;
}

/**
 * Where an arrow in flight will hit these zones within `horizon` seconds, if at all (a wall or
 * platform in the way stops it). Used by the computer to decide whether to duck.
 */
export function predictHit(pos: Vec, vel: Vec, env: Env, solids: Rect[], zones: HitZones, horizon: number, dt = 1 / 120): { zone: ZoneName; inSec: number } | null {
  const p = { ...pos };
  const v = { ...vel };
  for (let t = 0; t < horizon; t += dt) {
    const prev = { ...p };
    step(p, v, env, dt);
    const hit = segmentZones(prev, p, zones);
    const wall = firstSolid(prev, p, solids); // -1 = no wall on this step
    if (hit && (wall < 0 || hit.t <= wall)) return { zone: hit.zone, inSec: t + dt * hit.t };
    if (wall >= 0) return null;
  }
  return null;
}

/** Cooldown the host forgives on a remote player's sit: messages arrive with jitter. */
export const SIT_NET_GRACE_SEC = 0.25;

/** Chance the computer ducks a threatening arrow, by difficulty. */
export const AI_DUCK_CHANCE: Record<Difficulty, number> = { easy: 0.15, normal: 0.35, hard: 0.6 };
/** The computer reacts once an arrow is this close (seconds to impact). */
export const AI_DUCK_REACT_SEC = 0.45;
