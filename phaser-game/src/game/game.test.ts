import { describe, expect, it } from 'vitest';
import { ARENA, CHARGE, SWAY } from '../config';
import { solveAt, solveShot } from './ai';
import { generateArena } from './arena';
import { envFor, envForArrow, segmentZones, shotError, speedForCharge, step, velocityFor } from './ballistics';
import { validateFire } from '../net/protocol';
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

  it('solveAt finds an angle for a chosen charge, and the range limits the sweep', () => {
    const L = generateArena(42);
    const env = envFor(L);
    const origin = bowPointFor(feetOf(L, 0), 1);
    const zones = zonesFor(feetOf(L, 1), -1);
    const target = centerFor(feetOf(L, 1));
    const at = solveAt(origin, 1, target, zones, env, L.solids, 1);
    const full = solveShot(origin, 1, target, zones, env, L.solids);
    expect(at.angle).toBe(full.angle); // solveShot starts from the full-power search
    const narrow = solveAt(origin, 1, target, zones, env, L.solids, 1, 1, [SWAY.minDeg, SWAY.maxDeg]);
    expect(narrow.angle).toBeGreaterThanOrEqual(SWAY.minDeg);
    expect(narrow.angle).toBeLessThanOrEqual(SWAY.maxDeg);
    const none = solveAt(origin, 1, target, zones, env, L.solids, 1, 1, [70, 80]);
    expect(none.angle).toBeGreaterThanOrEqual(70);
    expect(none.err).toBeGreaterThan(0); // nothing in a range that cannot reach
  });

  it('solveShot with the sway range never returns an angle a human cannot reach', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const L = generateArena(seed);
      const env = envFor(L);
      const best = solveShot(bowPointFor(feetOf(L, 0), 1), 1, centerFor(feetOf(L, 1)), zonesFor(feetOf(L, 1), -1), env, L.solids, 1, [SWAY.minDeg, SWAY.maxDeg]);
      expect(best.angle).toBeGreaterThanOrEqual(SWAY.minDeg);
      expect(best.angle).toBeLessThanOrEqual(SWAY.maxDeg);
    }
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

  it('bows and arrows (ECONOMY.md §4.6): faster arrows, less wind, and the AI still hits with them', () => {
    expect(speedForCharge(1, 1.08)).toBeCloseTo(CHARGE.maxSpeed * 1.08, 9);
    expect(speedForCharge(0, 1.08)).toBeCloseTo(CHARGE.minSpeed * 1.08, 9);
    const env = { gravity: 10, wind: 1 };
    expect(envForArrow(env, 0.6)).toEqual({ gravity: 10, wind: 0.6 });
    expect(envForArrow(env, 1)).toBe(env);
    const drift = (windMul: number) => {
      const p = { x: 0, y: 0 };
      const v = { x: 0, y: 0 };
      for (let i = 0; i < 120; i++) step(p, v, envForArrow(env, windMul), 1 / 120);
      return p.x;
    };
    expect(drift(0.6)).toBeCloseTo(drift(1) * 0.6, 9);

    let solved = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const L = generateArena(seed);
      const e = envForArrow(envFor(L), 0.6);
      const origin = bowPointFor(feetOf(L, 0), 1);
      const zones = zonesFor(feetOf(L, 1), -1);
      const best = solveShot(origin, 1, centerFor(feetOf(L, 1)), zones, e, L.solids, 1.08);
      const err = shotError(origin, velocityFor(best.angle, 1, speedForCharge(best.charge, 1.08)), e, L.solids, centerFor(feetOf(L, 1)), zones);
      if (err === 0) solved++;
    }
    expect(solved).toBeGreaterThanOrEqual(97);
  });

  it('the online host allows a fast bow its own top speed, and no more', () => {
    const fire = (speed: number) => ({ t: 'fire' as const, seat: 0 as const, shotId: 's', origin: { x: 0, y: 0 }, vel: { x: speed, y: 0 }, firedAt: 0, round: 1 });
    expect(validateFire(fire(19), { x: 0, y: 0 }, undefined, 1)).toBe('too fast');
    expect(validateFire(fire(19), { x: 0, y: 0 }, undefined, 1, 1.08)).toBeNull();
    expect(validateFire(fire(19.6), { x: 0, y: 0 }, undefined, 1, 1.08)).toBe('too fast');
  });
});

describe('release timing label (feedback only)', () => {
  it('EARLY / GOOD / PERFECT / LATE by charge and time held at full', async () => {
    const { timingLabel } = await import('./timing');
    expect(timingLabel(0.5, 0)).toBe('EARLY');
    expect(timingLabel(0.8, 0)).toBe('GOOD');
    expect(timingLabel(0.96, 0)).toBe('PERFECT');
    expect(timingLabel(1, 0.3)).toBe('PERFECT');
    expect(timingLabel(1, 0.7)).toBe('LATE');
  });
});

describe('Target Smash birds', () => {
  it('same day, same flock; a steady stream with heights an archer can reach', async () => {
    const { smashBirds, birdPos } = await import('./birds');
    const flock = smashBirds(7);
    expect(flock).toEqual(smashBirds(7));
    expect(flock.length).toBeGreaterThan(80);
    for (let i = 1; i < flock.length; i++) expect(flock[i].spawnAt - flock[i - 1].spawnAt).toBeLessThanOrEqual(3.2);
    expect(birdPos(flock[0], flock[0].spawnAt)).not.toBeNull();
  });

  it('a noise-free shot from the left platform reaches at least 85% of birds mid-flight', async () => {
    const { smashBirds, birdPos, BIRD_RADIUS } = await import('./birds');
    let ok = 0;
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const L = generateArena(seed);
      const env = envFor(L);
      const origin = bowPointFor(feetOf(L, 0), 1);
      for (const b of smashBirds(seed).slice(0, 10)) {
        const p = birdPos(b, b.spawnAt + 11 / b.speed) ?? { x: 0, y: b.y0 };
        const zones = { head: { c: p, r: BIRD_RADIUS }, body: { x: 999, y: 999, w: 0, h: 0 }, legs: { x: 999, y: 999, w: 0, h: 0 } };
        n++;
        if (solveShot(origin, 1, p, zones, env, L.solids).err === 0) ok++;
      }
    }
    expect(ok / n).toBeGreaterThanOrEqual(0.85);
  });
});
