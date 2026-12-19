import { describe, expect, it } from 'vitest';
import { DUCK, DuckState, duckedZone, duckedZonesFor, predictHit } from './duck';
import { segmentZones } from './ballistics';
import { zonesFor } from './geometry';

const run = (d: DuckState, sec: number) => {
  for (let t = 0; t < sec - 1e-9; t += 0.01) d.step(0.01);
};

describe('DuckState', () => {
  it('ducks, stands up on release, then cools down', () => {
    const d = new DuckState();
    expect(d.press()).toBe(true);
    expect(d.down).toBe(true);
    expect(d.canDraw).toBe(false);
    run(d, 0.5);
    d.release();
    expect(d.phase).toBe('rising');
    expect(d.down).toBe(false); // unprotected while standing up
    expect(d.canDraw).toBe(false); // and still cannot draw
    run(d, DUCK.riseSec + 0.02);
    expect(d.phase).toBe('up');
    expect(d.canDraw).toBe(true);
    expect(d.press()).toBe(false); // cooldown
    run(d, DUCK.cooldownSec + 0.02);
    expect(d.press()).toBe(true);
  });

  it('stands up by itself after the longest duck', () => {
    const d = new DuckState();
    d.press();
    run(d, DUCK.maxSec + 0.02);
    expect(d.phase).toBe('rising');
  });

  it('cannot duck again while down or standing up', () => {
    const d = new DuckState();
    d.press();
    expect(d.press()).toBe(false);
    d.release();
    expect(d.press()).toBe(false);
  });

  it('reset clears everything (new round)', () => {
    const d = new DuckState();
    d.press();
    d.release();
    d.reset();
    expect(d.phase).toBe('up');
    expect(d.press()).toBe(true);
  });

  it('draws the figure down fast and back up over the rise', () => {
    const d = new DuckState();
    d.press();
    run(d, DUCK.downSec);
    expect(d.lowered01).toBeCloseTo(1, 1);
    d.release();
    run(d, DUCK.riseSec / 2);
    expect(d.lowered01).toBeGreaterThan(0.3);
    expect(d.lowered01).toBeLessThan(0.7);
  });
});

describe('ducked zones', () => {
  const feet = { x: 0, y: 0 };
  it('an arrow at standing head height flies over a ducked archer', () => {
    const z = zonesFor(feet, 1);
    const y = z.head.c.y;
    const a = { x: -2, y };
    const b = { x: 2, y };
    expect(segmentZones(a, b, z)?.zone).toBe('head');
    expect(segmentZones(a, b, duckedZonesFor(feet, 1))).toBeNull();
  });

  it('keeps the feet on the floor and the zones lower', () => {
    const s = zonesFor(feet, 1);
    const d = duckedZonesFor(feet, 1);
    expect(d.head.c.y).toBeLessThan(s.head.c.y);
    expect(d.body.y - d.body.h / 2).toBeGreaterThanOrEqual(0);
    expect(d.legs.y - d.legs.h / 2).toBeCloseTo(s.legs.y - s.legs.h / 2, 5); // legs still reach the floor
  });

  it('a head hit on a ducked archer counts as a body hit', () => {
    expect(duckedZone('head', true)).toBe('body');
    expect(duckedZone('head', false)).toBe('head');
    expect(duckedZone('legs', true)).toBe('legs');
  });
});

describe('predictHit', () => {
  const env = { gravity: 0, wind: 0 };
  const zones = zonesFor({ x: 10, y: 0 }, -1);
  it('sees an arrow that will hit the head', () => {
    const h = predictHit({ x: 0, y: zones.head.c.y }, { x: 20, y: 0 }, env, [], zones, 1);
    expect(h?.zone).toBe('head');
    expect(h!.inSec).toBeGreaterThan(0.4);
    expect(h!.inSec).toBeLessThan(0.55);
  });
  it('ignores one that will not arrive in time, or that a wall stops', () => {
    expect(predictHit({ x: 0, y: zones.head.c.y }, { x: 20, y: 0 }, env, [], zones, 0.2)).toBeNull();
    const wall = { x: 5, y: 2, w: 1, h: 6 };
    expect(predictHit({ x: 0, y: zones.head.c.y }, { x: 20, y: 0 }, env, [wall], zones, 1)).toBeNull();
  });
});

describe('crouch art anchors', () => {
  it('every bow-less archer has a crouch grip inside the sprite frame', async () => {
    const { BOWLESS_ART, DUCK_ANCHORS } = await import('./geometry');
    for (const art of BOWLESS_ART) {
      const a = DUCK_ANCHORS[art];
      expect(a, art).toBeDefined();
      expect(a.grip.x).toBeGreaterThan(180);
      expect(a.grip.x).toBeLessThan(360);
      expect(a.grip.y).toBeGreaterThan(200);
      expect(a.grip.y).toBeLessThan(450);
    }
  });
});
