import { describe, expect, it } from 'vitest';
import { ARENA, CHARGE } from '../config';
import { solveShot } from './ai';
import { generateArena } from './arena';
import { envFor, segmentZones, shotError, speedForCharge, velocityFor } from './ballistics';
import { bowPointFor, centerFor, zonesFor } from './geometry';

const feetOf = (layout: ReturnType<typeof generateArena>, i: 0 | 1) => ({ x: layout.platforms[i].x, y: layout.surfaces[i] });

describe('arena generation', () => {
  it('is deterministic per seed (online play depends on it)', () => {
    expect(generateArena(1234)).toEqual(generateArena(1234));
    expect(generateArena(1234)).not.toEqual(generateArena(1235));
  });

  it('keeps platforms in range and within 3 units of each other', () => {
    for (let seed = 1; seed < 500; seed++) {
      const L = generateArena(seed);
      for (const y of L.surfaces) {
        expect(y).toBeGreaterThanOrEqual(ARENA.surfaceMin - 1e-9);
        expect(y).toBeLessThanOrEqual(ARENA.surfaceMax + ARENA.maxSurfaceDelta);
      }
      expect(Math.abs(L.surfaces[0] - L.surfaces[1])).toBeLessThanOrEqual(ARENA.maxSurfaceDelta + 1e-9);
      expect(L.pillar.w).toBeLessThanOrEqual(ARENA.pillarMaxWidth);
      expect(L.pillar.y + L.pillar.h / 2).toBeLessThanOrEqual(ARENA.pillarMaxTop + 1e-9);
    }
  });
});

describe('ballistics', () => {
  it('maps charge 0..1 to 6..18 m/s', () => {
    expect(speedForCharge(0)).toBe(CHARGE.minSpeed);
    expect(speedForCharge(1)).toBe(CHARGE.maxSpeed);
  });

  it('detects a head hit before the body when the arrow crosses the head', () => {
    const z = zonesFor({ x: 0, y: 0 }, -1);
    const y = z.head.c.y;
    const hit = segmentZones({ x: -2, y }, { x: 2, y }, z);
    expect(hit?.zone).toBe('head');
  });
});

describe('AI solver', () => {
  /**
   * The Unity build once had rounds nobody could win (pillar too tall, low gravity). Every
   * generated arena must have a noise-free shot that lands on the opponent from both sides.
   */
  it('finds a hitting shot in at least 97% of arenas, from both sides', () => {
    let solved = 0;
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const L = generateArena(seed);
      const env = envFor(L);
      for (const [me, foe] of [[0, 1], [1, 0]] as const) {
        const facing = me === 0 ? 1 : -1;
        const best = solveShot(bowPointFor(feetOf(L, me), facing), facing, centerFor(feetOf(L, foe)), zonesFor(feetOf(L, foe), (foe === 0 ? 1 : -1)), env, L.solids);
        total++;
        if (best.err === 0) solved++;
      }
    }
    expect(solved / total).toBeGreaterThanOrEqual(0.97);
  });

  it('a solved shot really hits when replayed through the shared integrator', () => {
    const L = generateArena(42);
    const env = envFor(L);
    const origin = bowPointFor(feetOf(L, 0), 1);
    const zones = zonesFor(feetOf(L, 1), -1);
    const best = solveShot(origin, 1, centerFor(feetOf(L, 1)), zones, env, L.solids);
    const err = shotError(origin, velocityFor(best.angle, 1, speedForCharge(best.charge)), env, L.solids, centerFor(feetOf(L, 1)), zones);
    expect(err).toBe(0);
  });
});
