// src/game/windTells.ts
import { ENV } from '../config';
import { clamp, lerp } from '../util/math';

/**
 * How the round's wind shows in the arena (a pennant on the pillar, drifting leaves). Direction
 * and rough strength only — never a number (DECISIONS "No wind or gravity readout", "Wind tells").
 * Pure function of the round's wind, which both phones roll from the same seed.
 */
export interface WindTell {
  /** World direction the wind blows: +1 toward +x (seat 1), −1 toward −x, 0 calm. */
  dir: -1 | 0 | 1;
  /** 0…1. */
  strength: number;
  /** How far the pennant lifts from hanging straight down: 0° hanging, 90° straight out. */
  flagLiftDeg: number;
  flutterHz: number;
  /** Leaf horizontal speed, world units/s, signed. */
  leafDrift: number;
  leavesPerSec: number;
}

export const CALM = 0.08;

export function windTell(wind: number): WindTell {
  const strength = clamp(Math.abs(wind) / ENV.maxWind, 0, 1);
  const calm = strength < CALM;
  const sign = Math.sign(wind) as -1 | 0 | 1;
  return {
    dir: calm ? 0 : sign,
    strength,
    flagLiftDeg: lerp(8, 85, strength),
    flutterHz: lerp(0.6, 4, strength),
    leafDrift: calm ? sign * 0.2 : sign * lerp(0.6, 4.5, strength),
    leavesPerSec: lerp(1, 9, strength),
  };
}

/** How far an archer braces into the strongest wind, degrees (docs/superpowers/specs/2026-12-21-wind-lean-design.md). */
export const MAX_LEAN_DEG = 6;
/** The flutter riding on the lean, degrees, at full strength (less in a light wind). */
export const FLUTTER_DEG = 1;

/**
 * The lean of an archer in the world frame, degrees: positive = the head toward +x. A person braces into the wind, so it
 * leans against the way the wind blows; a light gust leans about 1°, the strongest 6°, with a small flutter on top that
 * quickens with the wind (`phase` is the caller's running flutter phase, radians; give each archer its own offset).
 * Zero in calm air. Visual only: nothing in the physics reads it.
 */
export function windLean(t: WindTell, phase: number): number {
  if (t.dir === 0) return 0;
  return -t.dir * lerp(1, MAX_LEAN_DEG, t.strength) + Math.sin(phase) * FLUTTER_DEG * (0.3 + t.strength);
}
