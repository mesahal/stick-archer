// src/game/killcam.ts
import type { ZoneName } from './ballistics';

/**
 * Game-feel timing: hit-stop (the picture freezes for a few frames on a hit) and the kill cam
 * (slow motion + zoom on a headshot kill or the match-winning kill). Visual only: the arrow
 * simulation and the round clock never slow down (online they run on server time).
 */
export const HIT_STOP_MS = { body: 45, head: 90, kill: 120 } as const;

export function hitStopMs(zone: ZoneName, killed: boolean): number {
  if (killed) return HIT_STOP_MS.kill;
  return zone === 'head' ? HIT_STOP_MS.head : HIT_STOP_MS.body;
}

export type KillCamKind = 'headshot' | 'final';

export function killCamFor(o: { zone: ZoneName; killed: boolean; shooterScoreBefore: number; scoreToWin: number }): KillCamKind | null {
  if (!o.killed) return null;
  if (o.shooterScoreBefore + 1 >= o.scoreToWin) return 'final';
  return o.zone === 'head' ? 'headshot' : null;
}

/** Must total well under MATCH.respawnDelay (2 s) so the next round never starts mid-cam. */
export const KILLCAM = { inMs: 180, holdMs: 700, outMs: 300, slow: 0.3, zoomMul: 1.35 } as const;
const TOTAL = KILLCAM.inMs + KILLCAM.holdMs + KILLCAM.outMs;

const smooth = (t: number) => t * t * (3 - 2 * t);

export function killCamBlend(elapsedMs: number): number {
  if (elapsedMs <= 0 || elapsedMs >= TOTAL) return 0;
  if (elapsedMs < KILLCAM.inMs) return smooth(elapsedMs / KILLCAM.inMs);
  if (elapsedMs < KILLCAM.inMs + KILLCAM.holdMs) return 1;
  return smooth(1 - (elapsedMs - KILLCAM.inMs - KILLCAM.holdMs) / KILLCAM.outMs);
}

export const killCamOver = (elapsedMs: number) => elapsedMs >= TOTAL;

/** Scale for tweens and the corpse step this frame (`now` in performance.now() ms). */
export function fxTimeScale(now: number, hitStopUntil: number, killCamStartedAt: number | null): number {
  if (now < hitStopUntil) return 0;
  if (killCamStartedAt === null) return 1;
  const e = now - killCamStartedAt;
  if (killCamOver(e)) return 1;
  return e >= KILLCAM.inMs && e < KILLCAM.inMs + KILLCAM.holdMs ? KILLCAM.slow : 1 - (1 - KILLCAM.slow) * killCamBlend(e);
}
