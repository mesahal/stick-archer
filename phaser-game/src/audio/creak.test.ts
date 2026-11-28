import { describe, expect, it } from 'vitest';
import { creakSamples } from './creak';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

describe('creakSamples', () => {
  it('fills the draw duration with a finite, normalised signal', () => {
    const s = creakSamples({ sampleRate: 48000, duration: 1.2, rand: seeded(7) });
    expect(s.length).toBe(57600);
    let peak = 0;
    for (const v of s) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeCloseTo(1, 5);
  });

  it('starts and ends silent so it never clicks', () => {
    const s = creakSamples({ sampleRate: 48000, duration: 1, rand: seeded(3) });
    expect(Math.abs(s[0])).toBeLessThan(1e-6);
    expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
  });

  it('gets busier as the bow bends (more energy in the last third)', () => {
    const s = creakSamples({ sampleRate: 48000, duration: 1.5, rand: seeded(11) });
    const third = Math.floor(s.length / 3);
    const energy = (a: number, b: number) => s.slice(a, b).reduce((acc, v) => acc + v * v, 0);
    expect(energy(third * 2, s.length)).toBeGreaterThan(energy(0, third));
  });
});
