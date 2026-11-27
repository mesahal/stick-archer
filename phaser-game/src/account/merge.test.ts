import { describe, expect, it } from 'vitest';
import { levelFromTotalXp, totalXpFor } from '../state/save';
import { CloudProfile, merge3 } from './merge';

const base: CloudProfile = {
  coins: 100,
  gems: 5,
  totalXp: 200,
  wins: 2,
  losses: 1,
  character: 'adventurer',
  difficulty: 'normal',
  displayName: 'Archer1',
  lastHourlyClaim: 1000,
  last12hClaim: 0,
  rewardedMatchIds: ['m1'],
  prefsAt: 10,
};

describe('cloud save merge', () => {
  it('first sync of a new account uploads this device as-is', () => {
    expect(merge3(null, base, null)).toEqual(base);
  });

  it('an existing account wins over a device that never synced with it (A1 default)', () => {
    const device = { ...base, coins: 9999 };
    const account = { ...base, coins: 50 };
    expect(merge3(account, device, null).coins).toBe(50);
  });

  it('two devices that both earned offline keep both earnings (A3)', () => {
    // Device A synced at `base`, then earned +35 coins / +70 XP / +1 win.
    const deviceA = { ...base, coins: 135, totalXp: 270, wins: 3, rewardedMatchIds: ['m1', 'a1'] };
    // Meanwhile device B pushed +10 coins / +20 XP / +1 loss to the cloud.
    const cloud = { ...base, coins: 110, totalXp: 220, losses: 2, rewardedMatchIds: ['m1', 'b1'] };
    const merged = merge3(cloud, deviceA, base);
    expect(merged).toMatchObject({ coins: 145, totalXp: 290, wins: 3, losses: 2 });
    expect(merged.rewardedMatchIds.sort()).toEqual(['a1', 'b1', 'm1']);
  });

  it('spending on one device is kept (counters can go down)', () => {
    const device = { ...base, coins: 40 }; // spent 60
    const merged = merge3({ ...base, coins: 120 }, device, base); // other device earned 20
    expect(merged.coins).toBe(60);
  });

  it('chest timers keep the latest claim on either device', () => {
    const device = { ...base, lastHourlyClaim: 5000 };
    const cloud = { ...base, last12hClaim: 7000 };
    expect(merge3(cloud, device, base)).toMatchObject({ lastHourlyClaim: 5000, last12hClaim: 7000 });
  });

  it('preferences go to whichever device changed them last', () => {
    const device = { ...base, character: 'soldier' as const, prefsAt: 50 };
    const cloud = { ...base, character: 'adventurer' as const, prefsAt: 40 };
    expect(merge3(cloud, device, base).character).toBe('soldier');
    expect(merge3({ ...cloud, prefsAt: 60 }, device, base).character).toBe('adventurer');
  });

  it('never goes below zero', () => {
    expect(merge3({ ...base, gems: 0 }, { ...base, gems: 0 }, { ...base, gems: 5 }).gems).toBe(0);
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
