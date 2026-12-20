import { SWAY } from '../config';
import { clamp } from '../util/math';

/**
 * Which painted frames show for a sway angle. The level frame (the existing `<art>_idle` / `<art>_charge`)
 * stands for the middle of the sway; `down` and `up` are the extra frames for the two ends. Visual only.
 */
export type AimBand = 'down' | 'level' | 'up';
export type AimPose = 'idle' | 'charge';
export interface AimBlend {
  a: AimBand;
  b: AimBand;
  /** 0 = all `a`, 1 = all `b`. */
  t: number;
}

export const AIM_MID = (SWAY.minDeg + SWAY.maxDeg) / 2;

export function aimBlend(aimDeg: number): AimBlend {
  const d = clamp(aimDeg, SWAY.minDeg, SWAY.maxDeg);
  if (d <= AIM_MID) return { a: 'down', b: 'level', t: (d - SWAY.minDeg) / (AIM_MID - SWAY.minDeg) };
  return { a: 'level', b: 'up', t: (d - AIM_MID) / (SWAY.maxDeg - AIM_MID) };
}

export const aimTexture = (art: string, pose: AimPose, band: AimBand) => (band === 'level' ? `${art}_${pose}` : `${art}_${pose}_${band}`);

/** Opacity of frame `b` laid over frame `a`: hold, quick cross-fade through the middle, hold. */
export function fadeAlpha(t: number): number {
  const x = clamp((t - 0.35) / 0.3, 0, 1);
  return x * x * (3 - 2 * x);
}
