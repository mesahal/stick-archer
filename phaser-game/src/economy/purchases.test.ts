import { describe, expect, it } from 'vitest';
import { accountHash, bonusPercent, clawback, GEM_PACKS, grantOf, isProductId, PRODUCT_IDS, PurchaseDoc, STARTER } from './purchases';
import { freshSnapshot } from './snapshot';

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
    expect(grantOf('starter_bundle')).toEqual({ gems: 300, coins: 50_000, cards: 50 });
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

describe('clawback of a voided purchase', () => {
  const doc = (over: Partial<PurchaseDoc> = {}): PurchaseDoc => ({
    uid: 'u1', productId: 'gems_500', token: 't1', grant: { gems: 500, coins: 0, cards: 0 }, archerId: null, createdAt: 1, voidedAt: null, taken: null, ...over,
  });

  it('subtracts the gems and may leave the balance negative', () => {
    const s = freshSnapshot();
    s.gems = 120;
    const { state, taken } = clawback(s, doc(), 99);
    expect(state.gems).toBe(-380);
    expect(taken).toEqual({ gems: 500, coins: 0, cards: 0 });
    expect(state.eco.refunds.gems).toBe(500);
    expect(state.version).toBe(s.version + 1);
    expect(s.gems).toBe(120); // the input is not mutated
  });

  it('takes a bundle’s coins and cards back only down to zero', () => {
    const s = freshSnapshot();
    s.coins = 1200;
    s.eco.archers.hunter.cards = 20;
    const d = doc({ productId: 'starter_bundle', grant: { gems: 300, coins: 50_000, cards: 50 }, archerId: 'hunter' });
    const { state, taken } = clawback(s, d, 99);
    expect(state.coins).toBe(0);
    expect(state.eco.archers.hunter.cards).toBe(0);
    expect(taken).toEqual({ gems: 300, coins: 1200, cards: 20 });
  });
});
