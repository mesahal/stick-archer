import { makeRng, rand, Rect, Vec } from '../util/math';

/**
 * Daily Target Smash (ECONOMY.md §9.7): four "?" cards drifting on fixed paths. Like birds, a
 * card's position is a pure function of time, so the layout is the same for everyone on a day.
 */
export interface SmashCardSpec {
  base: Vec;
  ax: number;
  ay: number;
  hz: number;
  phase: number;
}

export const SMASH_CARD_RADIUS = 0.55;

const inside = (p: Vec, r: Rect, pad: number) => Math.abs(p.x - r.x) < r.w / 2 + pad && Math.abs(p.y - r.y) < r.h / 2 + pad;

/** Four cards spread across the open air right of the shooter, clear of every solid. */
export function smashCards(seed: number, solids: Rect[], count = 4): SmashCardSpec[] {
  const r = makeRng((seed ^ 0x51ed27) >>> 0);
  const xs = [-0.5, 2.4, 5.0, 7.4];
  const out: SmashCardSpec[] = [];
  for (let i = 0; i < count; i++) {
    const ax = rand(0.2, 0.7, r);
    const ay = rand(0.3, 0.9, r);
    let base = { x: xs[i % xs.length] + rand(-0.4, 0.4, r), y: rand(0.2, 3.6, r) };
    // Lift a card until its whole path clears the arena's solids.
    for (let k = 0; k < 40 && solids.some((s) => inside(base, s, SMASH_CARD_RADIUS + Math.max(ax, ay) + 0.2)); k++) base = { ...base, y: base.y + 0.25 };
    out.push({ base, ax, ay, hz: rand(0.12, 0.3, r), phase: rand(0, Math.PI * 2, r) });
  }
  return out;
}

export function smashCardPos(c: SmashCardSpec, t: number): Vec {
  const w = c.hz * Math.PI * 2 * t + c.phase;
  return { x: c.base.x + c.ax * Math.sin(w), y: c.base.y + c.ay * Math.cos(w * 0.8) };
}
