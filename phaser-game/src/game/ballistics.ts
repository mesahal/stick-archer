import { ARROW, CHARGE, ENV } from '../config';
import { DEG, lerp, Rect, segmentCircle, segmentRect, Vec } from '../util/math';
import type { ArenaLayout } from './arena';

/**
 * One arrow integrator shared by real arrows, the trajectory preview and the AI's shot search,
 * so what the AI "imagines" and what the player sees are the same physics.
 */

export const SIM_DT = 1 / 120;

export interface Env {
  gravity: number; // downward acceleration on arrows, m/s²
  wind: number; // horizontal acceleration, m/s²
}

export function envFor(layout: ArenaLayout): Env {
  return {
    gravity: ENV.baseGravity * layout.gravityMultiplier * ARROW.gravityScale,
    wind: layout.wind * ENV.windAccelPerUnit,
  };
}

/** speedMul: the bow's arrow-speed factor (ECONOMY.md §4.6); it scales both ends of the range. */
export const speedForCharge = (charge01: number, speedMul = 1) => lerp(CHARGE.minSpeed, CHARGE.maxSpeed, charge01) * speedMul;

/** The round's env as one arrow feels it: the arrow's wind factor (ECONOMY.md §4.6) scales the wind. */
export const envForArrow = (env: Env, windMul: number): Env => (windMul === 1 ? env : { ...env, wind: env.wind * windMul });

export function velocityFor(angleDeg: number, facing: 1 | -1, speed: number): Vec {
  return { x: Math.cos(angleDeg * DEG) * speed * facing, y: Math.sin(angleDeg * DEG) * speed };
}

/** Semi-implicit Euler step, in place. */
export function step(p: Vec, v: Vec, env: Env, dt: number) {
  v.x += env.wind * dt;
  v.y -= env.gravity * dt;
  p.x += v.x * dt;
  p.y += v.y * dt;
}

export interface HitZones {
  head: { c: Vec; r: number };
  body: Rect;
  legs: Rect;
}

export type ZoneName = 'head' | 'body' | 'legs';

/** Earliest zone a segment touches; head wins ties. */
export function segmentZones(a: Vec, b: Vec, z: HitZones): { zone: ZoneName; t: number } | null {
  let best: { zone: ZoneName; t: number } | null = null;
  const consider = (zone: ZoneName, t: number) => {
    if (t >= 0 && (!best || t < best.t - 1e-6)) best = { zone, t };
  };
  consider('head', segmentCircle(a, b, z.head.c, z.head.r));
  consider('body', segmentRect(a, b, z.body));
  consider('legs', segmentRect(a, b, z.legs));
  return best;
}

export function firstSolid(a: Vec, b: Vec, solids: Rect[]): number {
  let best = -1;
  for (const s of solids) {
    const t = segmentRect(a, b, s);
    if (t >= 0 && (best < 0 || t < best)) best = t;
  }
  return best;
}

/** Sampled flight path until it hits a solid, leaves the arena or runs out of time. */
export function tracePath(origin: Vec, vel: Vec, env: Env, solids: Rect[], maxT: number, every = 4): Vec[] {
  const p = { ...origin };
  const v = { ...vel };
  const pts: Vec[] = [{ ...p }];
  let n = 0;
  for (let t = 0; t < maxT; t += SIM_DT) {
    const prev = { ...p };
    step(p, v, env, SIM_DT);
    const hit = firstSolid(prev, p, solids);
    if (hit >= 0) {
      pts.push({ x: prev.x + (p.x - prev.x) * hit, y: prev.y + (p.y - prev.y) * hit });
      break;
    }
    if (++n % every === 0) pts.push({ ...p });
    if (Math.abs(p.x) > 14 || p.y < -8) break;
  }
  return pts;
}

/**
 * How close a shot passes to `target` before cover stops it. `zones`, when given, counts a
 * zone hit as distance 0 — that's what the AI is really scoring.
 */
export function shotError(origin: Vec, vel: Vec, env: Env, solids: Rect[], target: Vec, zones?: HitZones): number {
  const p = { ...origin };
  const v = { ...vel };
  let best = Infinity;
  for (let t = 0; t < ARROW.lifetime; t += SIM_DT * 2) {
    const prev = { ...p };
    step(p, v, env, SIM_DT * 2);
    if (zones && segmentZones(prev, p, zones)) return 0;
    const d = Math.hypot(p.x - target.x, p.y - target.y);
    if (d < best) best = d;
    if (firstSolid(prev, p, solids) >= 0) break;
    if (Math.abs(p.x) > 14 || p.y < -8) break;
  }
  return best;
}
