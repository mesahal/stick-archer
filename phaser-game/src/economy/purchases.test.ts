import { describe, expect, it } from 'vitest';
import { accountHash, bonusPercent, GEM_PACKS, grantOf, isProductId, PRODUCT_IDS, STARTER } from './purchases';

describe('purchase catalogue (ECONOMY.md §11.2)', () => {
  it('lists six gem packs and the Starter Bundle', () => {
    expect(GEM_PACKS.map((p) => p.gems)).toEqual([80, 250, 500, 1200, 2500, 6500]);
    expect(PRODUCT_IDS).toHaveLength(7);
    expect(isProductId('gems_500')).toBe(true);
    expect(isProductId('starter_bundle')).toBe(true);
    expect(isProductId('remove_ads')).toBe(false);
    expect(isProductId(7)).toBe(false);
  });
  it('grants what the product says', () => {
    expect(grantOf('gems_250')).toEqual({ gems: 250, coins: 0, cards: 0 });
    expect(grantOf('starter_bundle')).toEqual({ gems: 300, coins: 5000, cards: 50 });
    expect(STARTER.windowMs).toBe(72 * 3_600_000);
  });
  it('hashes the account id deterministically and without the uid in it', async () => {
    const a = await accountHash('uid-1');
    expect(a).toBe(await accountHash('uid-1'));
    expect(a).not.toBe(await accountHash('uid-2'));
    expect(a).toHaveLength(32);
    expect(a).not.toContain('uid-1');
  });
  it('computes the bonus ribbon from real prices, hidden under 5%', () => {
    // 80 gems at 0.99 is the base; 500 gems at 4.99 is +24%; 250 at 2.99 is only +3%.
    expect(bonusPercent(500, 4_990_000, 80, 990_000)).toBe(24);
    expect(bonusPercent(250, 2_990_000, 80, 990_000)).toBeNull();
    // The same ratio in another currency gives the same answer.
    expect(bonusPercent(500, 600_000_000, 80, 119_000_000)).toBe(bonusPercent(500, 6_000, 80, 1_190));
  });
});
