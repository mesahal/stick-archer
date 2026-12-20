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
