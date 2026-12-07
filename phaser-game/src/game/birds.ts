import { makeRng, rand, Vec } from '../util/math';

/**
 * Birds follow a schedule derived from the round seed, and their position is a pure function of
 * round time, so both phones in an online match see the same bird in the same place without
 * any network traffic.
 */
export interface BirdSpec {
  id: number;
  spawnAt: number; // seconds after the round goes live
  dir: 1 | -1;
  y0: number;
  speed: number;
}

const EDGE_X = 11;

export function birdSchedule(seed: number, horizonSec = 240): BirdSpec[] {
  const r = makeRng((seed ^ 0x9e3779b9) >>> 0);
  const out: BirdSpec[] = [];
  let t = rand(3, 6, r);
  let id = 0;
  while (t < horizonSec) {
    out.push({ id: id++, spawnAt: t, dir: r() < 0.5 ? 1 : -1, y0: rand(2.2, 4.4, r), speed: rand(2, 3.2, r) });
    t += rand(6, 12, r);
  }
  return out;
}

/** Position at round time `t`, or null when the bird isn't on screen. */
export function birdPos(b: BirdSpec, t: number): Vec | null {
  const age = t - b.spawnAt;
  if (age < 0) return null;
  const x = -b.dir * EDGE_X + b.dir * b.speed * age;
  if (Math.abs(x) > EDGE_X + 0.5) return null;
  return { x, y: b.y0 + 0.1 * Math.sin(age * 3) };
}

export const BIRD_RADIUS = 0.32;

/** Target Smash: a steady stream of birds (every 1.6–3.2 s), same for everyone on a day. */
/** Birds keep coming for 20 minutes: Smash has no arrow limit, it ends on a cross or when the player exits. */
export function smashBirds(seed: number, horizonSec = 1200): BirdSpec[] {
  const r = makeRng((seed ^ 0x5bd1e995) >>> 0);
  const out: BirdSpec[] = [];
  let t = 1.5;
  let id = 0;
  while (t < horizonSec) {
    out.push({ id: id++, spawnAt: t, dir: r() < 0.5 ? 1 : -1, y0: rand(1.6, 4.6, r), speed: rand(2.2, 3.6, r) });
    t += rand(1.6, 3.2, r);
  }
  return out;
}
