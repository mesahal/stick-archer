import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIM_MID, aimBlend, aimTexture, fadeAlpha } from './aimPose';
import { AIM_ANCHORS, AIM_ART, aimAnchor } from './geometry';

describe('aimBlend', () => {
  it('lowest aim is all "down", the middle all "level", the top all "up"', () => {
    expect(aimBlend(SWAY.minDeg)).toEqual({ a: 'down', b: 'level', t: 0 });
    expect(aimBlend(AIM_MID)).toEqual({ a: 'down', b: 'level', t: 1 });
    expect(aimBlend(SWAY.maxDeg)).toEqual({ a: 'level', b: 'up', t: 1 });
  });
  it('blends the neighbouring frames in between', () => {
    const lo = aimBlend((SWAY.minDeg + AIM_MID) / 2);
    expect(lo.a).toBe('down');
    expect(lo.b).toBe('level');
    expect(lo.t).toBeCloseTo(0.5);
    const hi = aimBlend((AIM_MID + SWAY.maxDeg) / 2);
    expect(hi.a).toBe('level');
    expect(hi.b).toBe('up');
    expect(hi.t).toBeCloseTo(0.5);
  });
  it('clamps an angle outside the sway range', () => {
    expect(aimBlend(-90).t).toBe(0);
    expect(aimBlend(90)).toEqual({ a: 'level', b: 'up', t: 1 });
  });
});

describe('aimTexture', () => {
  it('level is the existing image; up and down are new ones', () => {
    expect(aimTexture('adventurer', 'idle', 'level')).toBe('adventurer_idle');
    expect(aimTexture('adventurer', 'charge', 'up')).toBe('adventurer_charge_up');
    expect(aimTexture('knight', 'idle', 'down')).toBe('knight_idle_down');
  });
});

describe('fadeAlpha', () => {
  it('holds the first frame, fades over the middle, then holds the second', () => {
    expect(fadeAlpha(0)).toBe(0);
    expect(fadeAlpha(0.3)).toBe(0);
    expect(fadeAlpha(0.5)).toBeCloseTo(0.5);
    expect(fadeAlpha(0.7)).toBe(1);
    expect(fadeAlpha(1)).toBe(1);
  });
});

describe('aimAnchor', () => {
  it('has nothing for the level frame, which uses the existing anchors', () => {
    expect(aimAnchor('adventurer', 'idle', 'level')).toBeUndefined();
  });
  it('has nothing for an archer without the extra frames', () => {
    expect(aimAnchor('nobody', 'charge', 'up')).toBeUndefined();
  });
  it('every archer listed in AIM_ART has all four frames anchored', () => {
    for (const art of AIM_ART) {
      for (const k of ['idle_up', 'idle_down', 'charge_up', 'charge_down'] as const) {
        expect(AIM_ANCHORS[art]?.[k], `${art} ${k}`).toBeDefined();
      }
    }
  });
});
