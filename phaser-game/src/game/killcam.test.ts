// src/game/killcam.test.ts
import { describe, expect, it } from 'vitest';
import { fxTimeScale, HIT_STOP_MS, hitStopMs, KILLCAM, killCamBlend, killCamFor, killCamOver } from './killcam';

describe('hit-stop', () => {
  it('is longest for a kill, then a headshot, then a body hit', () => {
    expect(hitStopMs('body', false)).toBe(HIT_STOP_MS.body);
    expect(hitStopMs('legs', false)).toBe(HIT_STOP_MS.body);
    expect(hitStopMs('head', false)).toBe(HIT_STOP_MS.head);
    expect(hitStopMs('body', true)).toBe(HIT_STOP_MS.kill);
    expect(HIT_STOP_MS.kill).toBeGreaterThan(HIT_STOP_MS.head);
    expect(HIT_STOP_MS.head).toBeGreaterThan(HIT_STOP_MS.body);
  });
});

describe('which kills get the kill cam', () => {
  const base = { zone: 'body' as const, killed: true, shooterScoreBefore: 0, scoreToWin: 5 };
  it('no kill → none', () => expect(killCamFor({ ...base, killed: false, zone: 'head' })).toBeNull());
  it('an ordinary body kill → none', () => expect(killCamFor(base)).toBeNull());
  it('a headshot kill → headshot', () => expect(killCamFor({ ...base, zone: 'head' })).toBe('headshot'));
  it('the match-winning kill → final, even from a body hit', () => expect(killCamFor({ ...base, shooterScoreBefore: 4 })).toBe('final'));
  it('final wins over headshot', () => expect(killCamFor({ ...base, zone: 'head', shooterScoreBefore: 4 })).toBe('final'));
});

describe('kill-cam curve', () => {
  const total = KILLCAM.inMs + KILLCAM.holdMs + KILLCAM.outMs;
  it('ramps in, holds at 1, ramps out', () => {
    expect(killCamBlend(0)).toBe(0);
    expect(killCamBlend(KILLCAM.inMs / 2)).toBeGreaterThan(0);
    expect(killCamBlend(KILLCAM.inMs / 2)).toBeLessThan(1);
    expect(killCamBlend(KILLCAM.inMs + 1)).toBe(1);
    expect(killCamBlend(KILLCAM.inMs + KILLCAM.holdMs + KILLCAM.outMs / 2)).toBeLessThan(1);
    expect(killCamBlend(total)).toBe(0);
    expect(killCamBlend(total + 500)).toBe(0);
  });
  it('is over after its total length', () => {
    expect(killCamOver(total - 1)).toBe(false);
    expect(killCamOver(total)).toBe(true);
  });
  it('fits inside the 2 s respawn delay', () => expect(total).toBeLessThan(2000));
});

describe('FX time scale', () => {
  it('is 1 normally', () => expect(fxTimeScale(1000, 0, null)).toBe(1));
  it('is 0 during hit-stop', () => expect(fxTimeScale(1000, 1050, null)).toBe(0));
  it('is the slow-mo factor while the kill cam holds', () => expect(fxTimeScale(1000 + KILLCAM.inMs + 10, 0, 1000)).toBe(KILLCAM.slow));
  it('hit-stop wins over the kill cam', () => expect(fxTimeScale(1000, 1100, 1000)).toBe(0));
  it('is 1 after the kill cam ends', () => expect(fxTimeScale(1000 + 5000, 0, 1000)).toBe(1));
});
