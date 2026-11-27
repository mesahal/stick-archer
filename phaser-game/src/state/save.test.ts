import { beforeEach, describe, expect, it } from 'vitest';
import { ECONOMY } from '../config';
import { canClaim, claimChest, profile, xpToAdvance } from './save';

describe('economy (Unity ProfileManager rules)', () => {
  beforeEach(() => {
    Object.assign(profile, { coins: 0, gems: 0, level: 1, xp: 0, wins: 0, losses: 0, lastHourlyClaim: 0, last12hClaim: 0 });
  });

  it('xp curve is 100 + (L-1)*50', () => {
    expect(xpToAdvance(1)).toBe(100);
    expect(xpToAdvance(3)).toBe(200);
  });

  it('chests pay out once per cooldown', () => {
    expect(claimChest('hourly')).toBe(true);
    expect(profile.coins).toBe(ECONOMY.hourlyCoins);
    expect(canClaim('hourly')).toBe(false);
    expect(claimChest('hourly')).toBe(false);
    expect(claimChest('twelve')).toBe(true);
    expect(profile.gems).toBe(ECONOMY.twelveGems);
  });
});
