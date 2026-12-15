// src/game/ragdoll.ts
import { clamp, Vec } from '../util/math';

/**
 * A dead archer's tumble: one rigid body (the painted ragdoll pose) thrown by the killing arrow,
 * pulled down by gravity, bouncing on whatever floor is under it until it lies flat.
 * Visual only — nothing here affects hits or scoring.
 */
export interface RagdollBody {
  /** Body centre, world units, y up. */
  pos: Vec;
  vel: Vec;
  /** Degrees, screen-agnostic (the caller mirrors it). */
  angle: number;
  /** Degrees per second. */
  spin: number;
  resting: boolean;
}

export const RAGDOLL = {
  gravity: 22,
  /** Fraction of vertical speed kept on a bounce. */
  bounce: 0.35,
  /** Fraction of horizontal speed and spin kept on each floor contact. */
  friction: 0.6,
  /** Kick (m/s) from the arrow's speed × this. */
  kickPerSpeed: 0.4,
  minKick: 2.5,
  maxKick: 7,
  /** Headshot multiplier on the kick and extra lift. */
  headKick: 1.6,
  headLift: 2,
  baseLift: 3,
  spinPerKick: 140,
} as const;

export function launchRagdoll(center: Vec, push: Vec, head: boolean, facing: 1 | -1): RagdollBody {
  const speed = Math.hypot(push.x, push.y);
  const dir = Math.sign(push.x) || -facing;
  const kick = clamp(speed * RAGDOLL.kickPerSpeed, RAGDOLL.minKick, RAGDOLL.maxKick) * (head ? RAGDOLL.headKick : 1);
  return {
    pos: { ...center },
    vel: { x: dir * kick, y: RAGDOLL.baseLift + (head ? RAGDOLL.headLift : 0) },
    angle: 0,
    spin: dir * RAGDOLL.spinPerKick * (kick / RAGDOLL.minKick),
    resting: false,
  };
}

export function stepRagdoll(b: RagdollBody, dt: number, floorAt: (x: number) => number): void {
  if (b.resting) return;
  b.vel.y -= RAGDOLL.gravity * dt;
  b.pos.x += b.vel.x * dt;
  b.pos.y += b.vel.y * dt;
  b.angle += b.spin * dt;
  const floor = floorAt(b.pos.x);
  if (b.pos.y > floor || b.vel.y > 0) return;
  b.pos.y = floor;
  b.vel.y = -b.vel.y * RAGDOLL.bounce;
  b.vel.x *= RAGDOLL.friction;
  b.spin *= RAGDOLL.friction;
  if (b.vel.y < 0.8) {
    b.vel.y = 0;
    if (Math.abs(b.vel.x) < 0.3) {
      b.resting = true;
      b.vel.x = 0;
      b.spin = 0;
      b.angle = (Math.sign(b.angle) || 1) * 90;
    }
  }
}
