// src/game/windTells.test.ts
import { describe, expect, it } from 'vitest';
import { ENV } from '../config';
import { CALM, FLUTTER_DEG, MAX_LEAN_DEG, windLean, windTell } from './windTells';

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

describe('wind lean', () => {
  const phases = Array.from({ length: 64 }, (_, i) => (i / 64) * Math.PI * 2);

  it('is zero in calm air', () => {
    for (const p of phases) expect(windLean(windTell(0.2), p)).toBe(0);
  });

  it('braces into the wind: a wind toward +x leans the head toward -x, and the other way round', () => {
    const mean = (w: number) => phases.reduce((a, p) => a + windLean(windTell(w), p), 0) / phases.length;
    expect(mean(5)).toBeLessThan(-1);
    expect(mean(-5)).toBeGreaterThan(1);
    expect(mean(5)).toBeCloseTo(-mean(-5), 6);
  });

  it('grows with the wind and stays small', () => {
    const mean = (w: number) => Math.abs(phases.reduce((a, p) => a + windLean(windTell(w), p), 0) / phases.length);
    expect(mean(7)).toBeGreaterThan(mean(2));
    expect(mean(ENV.maxWind)).toBeCloseTo(MAX_LEAN_DEG, 6);
    for (const w of [-ENV.maxWind, -4, 3, ENV.maxWind]) for (const p of phases) expect(Math.abs(windLean(windTell(w), p))).toBeLessThanOrEqual(MAX_LEAN_DEG + FLUTTER_DEG * 1.3 + 1e-9);
  });

  it('flutters: the lean is not constant, but has no net drift', () => {
    const vals = phases.map((p) => windLean(windTell(6), p));
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(1);
  });
});
