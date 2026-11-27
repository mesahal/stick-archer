import { beforeEach, describe, expect, it } from 'vitest';
import { ECONOMY } from '../config';
import { canClaim, claimChest, grantMatchRewards, profile, xpToAdvance } from './save';

describe('economy (Unity ProfileManager rules)', () => {
  beforeEach(() => {
    Object.assign(profile, { coins: 0, gems: 0, level: 1, xp: 0, wins: 0, losses: 0, lastHourlyClaim: 0, last12hClaim: 0 });
  });

  it('xp curve is 100 + (L-1)*50', () => {
    expect(xpToAdvance(1)).toBe(100);
    expect(xpToAdvance(3)).toBe(200);
  });

  it('a win pays 35 coins and 70 XP; a loss pays 10 coins and 20 XP', () => {
    const win = grantMatchRewards(true);
    expect(win).toMatchObject({ coins: 35, xp: 70 });
    const loss = grantMatchRewards(false);
    expect(loss).toMatchObject({ coins: 10, xp: 20 });
    expect(profile.wins).toBe(1);
    expect(profile.losses).toBe(1);
  });

  it('levels up with a 50 × level coin bonus', () => {
    profile.xp = 90;
    const r = grantMatchRewards(true); // +70 → 160 ≥ 100 → LV2 with 60 left
    expect(r.levelsGained).toBe(1);
    expect(profile.level).toBe(2);
    expect(profile.xp).toBe(60);
    expect(r.levelUpCoins).toBe(100);
    expect(profile.coins).toBe(35 + 100);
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
