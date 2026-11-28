import { describe, expect, it } from 'vitest';
import { levelFromTotalXp, totalXpFor } from '../state/save';
import { applyCloud, CloudProfile, isPlausible, merge3 } from './merge';
import type { Profile } from '../state/save';

const base: CloudProfile = { difficulty: 'normal', displayName: 'Archer1', country: 'BD', prefsAt: 10 };

describe('cloud save merge (preferences only)', () => {
  it('first sync uploads this device', () => {
    expect(merge3(null, base, null)).toEqual(base);
  });
  it('an account this device never synced with wins (A1 default)', () => {
    expect(merge3({ ...base, displayName: 'Acct' }, { ...base, displayName: 'Dev', prefsAt: 99 }, null).displayName).toBe('Acct');
  });
  it('the newer preference change wins', () => {
    const device = { ...base, difficulty: 'hard' as const, prefsAt: 50 };
    expect(merge3({ ...base, prefsAt: 40 }, device, base).difficulty).toBe('hard');
    expect(merge3({ ...base, prefsAt: 60 }, device, base).difficulty).toBe('normal');
  });
});

describe('country in the cloud save', () => {
  it('follows the newer change like the other preferences', () => {
    expect(merge3({ ...base, country: 'IN', prefsAt: 40 }, { ...base, country: 'BD', prefsAt: 50 }, base).country).toBe('BD');
    expect(merge3({ ...base, country: 'IN', prefsAt: 60 }, { ...base, country: 'BD', prefsAt: 50 }, base).country).toBe('IN');
  });
  it("an older save without a country keeps this device's, and never writes undefined", () => {
    const { country: _, ...old } = base;
    expect(merge3(old, { ...base, country: 'BD' }, null).country).toBe('BD');
    expect(merge3(old, { ...base, country: '' }, null).country).toBe('');
  });
  it('applying an account with no country keeps the local one', () => {
    const p = { difficulty: 'normal', displayName: 'X', country: 'GB' } as Profile;
    applyCloud(p, { ...base, country: '' });
    expect(p.country).toBe('GB');
    applyCloud(p, { ...base, country: 'BD' });
    expect(p.country).toBe('BD');
  });
  it('accepts only an empty or two-capital-letter code (same as the Firestore rules)', () => {
    expect(isPlausible(base)).toBe(true);
    expect(isPlausible({ ...base, country: '' })).toBe(true);
    expect(isPlausible({ ...base, country: undefined })).toBe(true);
    expect(isPlausible({ ...base, country: 'bd' })).toBe(false);
    expect(isPlausible({ ...base, country: 'BDX' })).toBe(false);
  });
});

describe('level from lifetime XP', () => {
  it('round-trips with the level curve', () => {
    for (const [level, xp] of [[1, 0], [1, 99], [2, 0], [5, 30], [12, 449]] as const) {
      const total = totalXpFor(level, xp);
      expect(levelFromTotalXp(total)).toEqual({ level, xp });
    }
  });
});
