import { beforeEach, describe, expect, it } from 'vitest';
import { conform } from './conform';
import { DEFAULT_SETTINGS, profile, xpToAdvance } from './save';

describe('economy (Unity ProfileManager rules)', () => {
  beforeEach(() => {
    Object.assign(profile, { coins: 0, gems: 0, level: 1, xp: 0, wins: 0, losses: 0, lastHourlyClaim: 0, last12hClaim: 0 });
  });

  it('xp curve: 136 at level 1, 240 at level 2, about 10,000 at level 85', () => {
    expect(xpToAdvance(1)).toBe(136);
    expect(xpToAdvance(2)).toBe(240);
    expect(xpToAdvance(3)).toBe(344);
    expect(xpToAdvance(85)).toBeGreaterThan(9900);
    expect(xpToAdvance(85)).toBeLessThan(10_100);
  });

});

describe('wind cues setting', () => {
  it('defaults to on, also for a save written before the setting existed', () => {
    expect(DEFAULT_SETTINGS.windCues).toBe(true);
    const old = { sfx: 0.5, vibration: false, muted: false, aimAssist: false };
    expect(conform(old, DEFAULT_SETTINGS)).toEqual({ ...old, windCues: true, duckPrototype: false });
  });
});

describe('duck prototype setting', () => {
  it('is off by default and for older saves', () => {
    expect(DEFAULT_SETTINGS.duckPrototype).toBe(false);
    expect(conform({ sfx: 1, vibration: true, muted: false, aimAssist: true, windCues: true }, DEFAULT_SETTINGS).duckPrototype).toBe(false);
  });
});
