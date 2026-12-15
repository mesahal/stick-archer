// src/game/ragdoll.test.ts
import { describe, expect, it } from 'vitest';
import { launchRagdoll, RAGDOLL, stepRagdoll } from './ragdoll';

const flat = (y: number) => () => y;
const run = (b: ReturnType<typeof launchRagdoll>, seconds: number, floorAt: (x: number) => number) => {
  for (let t = 0; t < seconds; t += 1 / 120) stepRagdoll(b, 1 / 120, floorAt);
};

describe('ragdoll', () => {
  it('is pushed the way the arrow was travelling', () => {
    expect(launchRagdoll({ x: 0, y: 0 }, { x: 12, y: -1 }, false, -1).vel.x).toBeGreaterThan(0);
    expect(launchRagdoll({ x: 0, y: 0 }, { x: -12, y: -1 }, false, 1).vel.x).toBeLessThan(0);
  });

  it('falls backwards (away from facing) when the push has no x', () => {
    expect(launchRagdoll({ x: 0, y: 0 }, { x: 0, y: -5 }, false, 1).vel.x).toBeLessThan(0);
  });

  it('a headshot kicks harder than a body kill', () => {
    const body = launchRagdoll({ x: 0, y: 0 }, { x: 12, y: 0 }, false, -1);
    const head = launchRagdoll({ x: 0, y: 0 }, { x: 12, y: 0 }, true, -1);
    expect(Math.abs(head.vel.x)).toBeGreaterThan(Math.abs(body.vel.x));
    expect(head.vel.y).toBeGreaterThan(body.vel.y);
  });

  it('kick is clamped between minKick and maxKick (× headKick)', () => {
    const slow = launchRagdoll({ x: 0, y: 0 }, { x: 0.1, y: 0 }, false, -1);
    const fast = launchRagdoll({ x: 0, y: 0 }, { x: 999, y: 0 }, true, -1);
    expect(Math.abs(slow.vel.x)).toBeCloseTo(RAGDOLL.minKick);
    expect(Math.abs(fast.vel.x)).toBeCloseTo(RAGDOLL.maxKick * RAGDOLL.headKick);
  });

  it('lands on the floor, bounces lower each time and comes to rest lying flat', () => {
    const b = launchRagdoll({ x: 0, y: 1 }, { x: 10, y: 0 }, false, -1);
    let peaks = 0;
    let lastVy = b.vel.y;
    for (let t = 0; t < 4; t += 1 / 120) {
      stepRagdoll(b, 1 / 120, flat(0));
      expect(b.pos.y).toBeGreaterThanOrEqual(-1e-9);
      if (lastVy > 0 && b.vel.y <= 0) peaks++;
      lastVy = b.vel.y;
    }
    expect(peaks).toBeGreaterThanOrEqual(2);
    expect(b.resting).toBe(true);
    expect(Math.abs(b.angle)).toBe(90);
  });

  it('falls past the platform edge to the lower floor', () => {
    // Platform top at y=0 for x<1, ground at y=-4 beyond it.
    const floorAt = (x: number) => (x < 1 ? 0 : -4);
    const b = launchRagdoll({ x: 0.5, y: 0 }, { x: 20, y: 0 }, true, -1);
    run(b, 4, floorAt);
    expect(b.pos.x).toBeGreaterThan(1);
    expect(b.pos.y).toBeCloseTo(-4, 5);
  });

  it('does nothing once resting', () => {
    const b = launchRagdoll({ x: 0, y: 0 }, { x: 5, y: 0 }, false, -1);
    run(b, 5, flat(0));
    const before = { ...b.pos };
    stepRagdoll(b, 1, flat(0));
    expect(b.pos).toEqual(before);
  });
});
