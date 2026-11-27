import { describe, expect, it } from 'vitest';
import { levelFromTotalXp, totalXpFor } from '../state/save';
import { CloudProfile, merge3 } from './merge';

const base: CloudProfile = { difficulty: 'normal', displayName: 'Archer1', prefsAt: 10 };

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

describe('level from lifetime XP', () => {
  it('round-trips with the level curve', () => {
    for (const [level, xp] of [[1, 0], [1, 99], [2, 0], [5, 30], [12, 449]] as const) {
      const total = totalXpFor(level, xp);
      expect(levelFromTotalXp(total)).toEqual({ level, xp });
    }
  });
});
