// src/game/ghostTrail.test.ts
import { describe, expect, it } from 'vitest';
import { GHOST, GhostTrails } from './ghostTrail';

const p = (x: number) => ({ x, y: 0 });

describe('ghost trails', () => {
  it('nothing before a shot finishes', () => {
    const g = new GhostTrails();
    g.begin('0-1-1', 0, p(0));
    g.add('0-1-1', p(1));
    expect(g.last(0)).toEqual([]);
  });

  it('a finished shot becomes its seat’s ghost, start and end included', () => {
    const g = new GhostTrails();
    g.begin('0-1-1', 0, p(0));
    for (let i = 1; i <= 9; i++) g.add('0-1-1', p(i));
    g.end('0-1-1', p(10));
    const path = g.last(0);
    expect(path[0]).toEqual(p(0));
    expect(path[path.length - 1]).toEqual(p(10));
    expect(path.length).toBe(1 + Math.floor(9 / GHOST.every) + 1);
    expect(g.last(1)).toEqual([]);
  });

  it('the newest finished shot replaces the old ghost; seats are separate', () => {
    const g = new GhostTrails();
    g.begin('a', 0, p(0));
    g.end('a', p(1));
    g.begin('b', 1, p(5));
    g.end('b', p(6));
    g.begin('c', 0, p(2));
    g.end('c', p(3));
    expect(g.last(0)).toEqual([p(2), p(3)]);
    expect(g.last(1)).toEqual([p(5), p(6)]);
  });

  it('caps the stored points', () => {
    const g = new GhostTrails();
    g.begin('a', 0, p(0));
    for (let i = 1; i < 5000; i++) g.add('a', p(i));
    g.end('a');
    expect(g.last(0).length).toBeLessThanOrEqual(GHOST.maxPoints);
  });

  it('unknown ids are ignored and clear() forgets everything', () => {
    const g = new GhostTrails();
    g.add('nope', p(1));
    g.end('nope');
    g.begin('a', 0, p(0));
    g.end('a', p(1));
    g.clear();
    expect(g.last(0)).toEqual([]);
  });
});
