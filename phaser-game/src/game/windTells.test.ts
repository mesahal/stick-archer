// src/game/windTells.test.ts
import { describe, expect, it } from 'vitest';
import { ENV } from '../config';
import { CALM, windTell } from './windTells';

describe('wind tells', () => {
  it('calm air: no direction, flag hangs, leaves barely move', () => {
    const t = windTell(0.2);
    expect(t.dir).toBe(0);
    expect(t.strength).toBeLessThan(CALM);
    expect(t.flagLiftDeg).toBeLessThan(15);
    expect(Math.abs(t.leafDrift)).toBeLessThan(0.5);
  });

  it('direction follows the sign of the wind', () => {
    expect(windTell(5).dir).toBe(1);
    expect(windTell(-5).dir).toBe(-1);
    expect(windTell(5).leafDrift).toBeGreaterThan(0);
    expect(windTell(-5).leafDrift).toBeLessThan(0);
  });

  it('everything grows with strength', () => {
    const weak = windTell(2);
    const strong = windTell(7);
    expect(strong.strength).toBeGreaterThan(weak.strength);
    expect(strong.flagLiftDeg).toBeGreaterThan(weak.flagLiftDeg);
    expect(strong.flutterHz).toBeGreaterThan(weak.flutterHz);
    expect(Math.abs(strong.leafDrift)).toBeGreaterThan(Math.abs(weak.leafDrift));
    expect(strong.leavesPerSec).toBeGreaterThan(weak.leavesPerSec);
  });

  it('full wind: flag nearly straight out, strength 1', () => {
    const t = windTell(ENV.maxWind);
    expect(t.strength).toBe(1);
    expect(t.flagLiftDeg).toBeGreaterThanOrEqual(80);
  });

  it('is symmetric', () => {
    const a = windTell(4.2);
    const b = windTell(-4.2);
    expect(b.strength).toBe(a.strength);
    expect(b.flagLiftDeg).toBe(a.flagLiftDeg);
    expect(b.leafDrift).toBe(-a.leafDrift);
  });

  it('clamps beyond the max', () => expect(windTell(99).strength).toBe(1));
});
