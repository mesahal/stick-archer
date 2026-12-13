import { describe, expect, it } from 'vitest';
import { accountHash, bonusPercent, clawback, GEM_PACKS, grantOf, isProductId, PRODUCT_IDS, PurchaseDoc, STARTER } from './purchases';
import { freshSnapshot } from './snapshot';

describe('purchase catalogue (ECONOMY.md §11.2)', () => {
  it('lists six gem packs and the Starter Bundle', () => {
    expect(GEM_PACKS.map((p) => p.gems)).toEqual([200, 600, 1400, 3000, 8000, 20000]);
    expect(PRODUCT_IDS).toHaveLength(7);
    expect(isProductId('gems_1400')).toBe(true);
    expect(isProductId('gems_500')).toBe(false); // the pre-parity ids never reached Play
    expect(isProductId('starter_bundle')).toBe(true);
    expect(isProductId('remove_ads')).toBe(false);
    expect(isProductId(7)).toBe(false);
  });
  it('grants what the product says', () => {
    expect(grantOf('gems_600')).toEqual({ gems: 600, coins: 0, cards: 0 });
    expect(grantOf('starter_bundle')).toEqual({ gems: 720, coins: 50_000, cards: 50 });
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
    // 200 gems at 0.99 is the base; 1,400 at 5.99 is +16%; 600 at 2.99 is no better than the base.
    expect(bonusPercent(1400, 5_990_000, 200, 990_000)).toBe(16);
    expect(bonusPercent(600, 2_990_000, 200, 990_000)).toBeNull();
    // The same ratio in another currency gives the same answer.
    expect(bonusPercent(500, 600_000_000, 80, 119_000_000)).toBe(bonusPercent(500, 6_000, 80, 1_190));
  });
});

describe('clawback of a voided purchase', () => {
  const doc = (over: Partial<PurchaseDoc> = {}): PurchaseDoc => ({
    uid: 'u1', productId: 'gems_1400', token: 't1', grant: { gems: 1400, coins: 0, cards: 0 }, archerId: null, createdAt: 1, voidedAt: null, taken: null, ...over,
  });

  it('subtracts the gems and may leave the balance negative', () => {
    const s = freshSnapshot();
    s.gems = 120;
    const { state, taken } = clawback(s, doc(), 99);
    expect(state.gems).toBe(-1280);
    expect(taken).toEqual({ gems: 1400, coins: 0, cards: 0 });
    expect(state.eco.refunds.gems).toBe(1400);
    expect(state.version).toBe(s.version + 1);
    expect(s.gems).toBe(120); // the input is not mutated
  });

  it('takes a bundle’s coins and cards back only down to zero', () => {
    const s = freshSnapshot();
    s.coins = 1200;
    s.eco.archers.hunter.cards = 20;
    const d = doc({ productId: 'starter_bundle', grant: { gems: 720, coins: 50_000, cards: 50 }, archerId: 'hunter' });
    const { state, taken } = clawback(s, d, 99);
    expect(state.coins).toBe(0);
    expect(state.eco.archers.hunter.cards).toBe(0);
    expect(taken).toEqual({ gems: 720, coins: 1200, cards: 20 });
  });
});
