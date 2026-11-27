import { ARENA, ARENAS, ENV } from '../config';
import { clamp, makeRng, rand, Rect } from '../util/math';

export interface ArenaLayout {
  seed: number;
  background: (typeof ARENAS)[number];
  /** Platform top surface Y for P1 (left) and P2 (right). */
  surfaces: [number, number];
  platforms: [Rect, Rect];
  pillar: Rect;
  crates: Rect[];
  ground: Rect;
  /** Everything arrows collide with, in one list. */
  solids: Rect[];
  /** Per-round conditions — Unity WindSystem.RandomizeConditions. */
  gravityMultiplier: number;
  wind: number; // −maxWind…maxWind
}

/** Deterministic: the same seed yields the same arena and conditions (needed for online play). */
export function generateArena(seed: number, background?: ArenaLayout['background']): ArenaLayout {
  const r = makeRng(seed);
  let p1 = rand(ARENA.surfaceMin, ARENA.surfaceMax, r);
  let p2 = rand(ARENA.surfaceMin, ARENA.surfaceMax, r);
  if (Math.abs(p1 - p2) > ARENA.maxSurfaceDelta) p2 = p1 + Math.sign(p2 - p1) * ARENA.maxSurfaceDelta;

  const plat = (cx: number, top: number): Rect => ({
    x: cx,
    y: top - ARENA.platformThickness / 2,
    w: ARENA.platformWidth,
    h: ARENA.platformThickness,
  });

  // Pillar top sits around the bow line (feet + ~0.7) — sometimes just below, sometimes above.
  const bowLine = Math.max(p1, p2) + 0.7;
  const top = clamp(bowLine + rand(-0.9, 0.8, r), ARENA.pillarMinTop, ARENA.pillarMaxTop);
  const height = top - ARENA.groundY;
  const width = clamp(height * ARENA.pillarAspect, ARENA.pillarMinWidth, ARENA.pillarMaxWidth);
  const pillar: Rect = { x: 0, y: ARENA.groundY + height / 2, w: width, h: height };

  const cs = ARENA.crateSize;
  const crates: Rect[] = [
    { x: -ARENA.crateX, y: ARENA.groundY + cs / 2, w: cs, h: cs },
    { x: ARENA.crateX, y: ARENA.groundY + cs / 2, w: cs, h: cs },
  ];
  const ground: Rect = { x: 0, y: ARENA.groundY - 5, w: 80, h: 10 };
  const platforms: [Rect, Rect] = [plat(-ARENA.spawnX, p1), plat(ARENA.spawnX, p2)];

  return {
    seed,
    background: background ?? ARENAS[Math.floor(r() * ARENAS.length)],
    surfaces: [p1, p2],
    platforms,
    pillar,
    crates,
    ground,
    solids: [ground, ...platforms, pillar, ...crates],
    gravityMultiplier: rand(ENV.minGravity, ENV.maxGravity, r),
    wind: rand(-ENV.maxWind, ENV.maxWind, r),
  };
}
