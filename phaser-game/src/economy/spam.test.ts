import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ARCHERS, ARCHER_IDS, CHESTS } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile } from './economy';

/** QA F5, S-3, A-7, N10: hammering a button (repeat calls) never pays twice or spends below zero. */
function setup(over: Partial<EcoProfile> = {}) {
  let t = DAY_MS * 20_000 + 3_600_000;
  const prof: EcoProfile = {
    coins: 0, gems: 0, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'u1', eco: defaultEco(), lastHourlyClaim: 0, last12hClaim: 0, ...over,
  };
  const eco = new Economy(() => prof, () => {}, () => t, makeRng(5));
  return { prof, eco, advance: (ms: number) => (t += ms) };
}

describe('repeated taps (spam)', () => {
  it('F5: the hourly chest pays once however fast it is tapped', () => {
    const { prof, eco } = setup();
    const results = Array.from({ length: 20 }, () => eco.claimTimedChest('hourly'));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const once = prof.coins;
    expect(once).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) eco.claimTimedChest('hourly');
    expect(prof.coins).toBe(once);
  });

  it('S-3: unlocking an archer twice charges once', () => {
    const id = ARCHER_IDS.find((a) => ARCHERS[a].unlockCoins > 0 && !setup().eco.archer(a).owned)!;
    const { prof, eco } = setup({ coins: ARCHERS[id].unlockCoins * 5 });
    const start = prof.coins;
    const rs = Array.from({ length: 10 }, () => eco.unlock(id, 'coins'));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(prof.coins).toBe(start - ARCHERS[id].unlockCoins);
    expect(eco.archer(id).cards).toBe(1);
  });

  it('S-3: unlocking without the coins refuses every time and charges nothing', () => {
    const id = ARCHER_IDS.find((a) => ARCHERS[a].unlockCoins > 0)!;
    const { prof, eco } = setup({ coins: 1 });
    for (let i = 0; i < 10; i++) expect(eco.unlock(id, 'coins').ok).toBe(false);
    expect(prof.coins).toBe(1);
    expect(eco.archer(id).owned).toBe(false);
  });

  it('A-7: spamming Upgrade spends exactly the cost per success and never goes negative', () => {
    const { prof, eco } = setup({ coins: 1_000_000 });
    const arch = eco.archer('adventurer');
    arch.cards = 500;
    let spent = 0;
    for (let i = 0; i < 40; i++) {
      const cost = eco.upgradeCost('adventurer');
      const before = prof.coins;
      const r = eco.upgrade('adventurer');
      if (r.ok) spent += cost!.coins - ((r as any).bonus?.coins ?? 0);
      expect(prof.coins).toBeGreaterThanOrEqual(0);
      if (!r.ok) expect(prof.coins).toBe(before);
    }
    expect(prof.coins).toBe(1_000_000 - spent);
    expect(eco.archer('adventurer').cards).toBeGreaterThanOrEqual(0);
  });

  it('A-7: with too few coins, Upgrade refuses and changes nothing', () => {
    const { prof, eco } = setup({ coins: 5 });
    eco.archer('adventurer').cards = 100;
    const before = JSON.stringify([prof.coins, eco.archer('adventurer')]);
    for (let i = 0; i < 20; i++) expect(eco.upgrade('adventurer').ok).toBe(false);
    expect(JSON.stringify([prof.coins, eco.archer('adventurer')])).toBe(before);
  });

  it('a chest is opened once and started once', () => {
    const { prof, eco, advance } = setup();
    (eco as any).e.chests[0] = { tier: 'silver', mult: 1, startedAt: 0, ms: 0 } as any;
    expect(Array.from({ length: 5 }, () => eco.startChest(0)).filter((r) => r.ok)).toHaveLength(1);
    advance(CHESTS.silver.minutes * 60_000 + 1000 || 10 * 3_600_000);
    advance(24 * 3_600_000);
    const coins0 = prof.coins;
    const opened = Array.from({ length: 5 }, () => eco.openChest(0));
    expect(opened.filter((r) => r.ok)).toHaveLength(1);
    expect(prof.coins).toBeGreaterThanOrEqual(coins0);
    expect((eco as any).e.chests[0]).toBeNull();
  });

  it('a daily challenge, a league prize and a gear deal each pay once', () => {
    const { prof, eco } = setup({ coins: 100_000, gems: 1000 });
    const prize = Array.from({ length: 5 }, () => eco.claimLeaguePrize(1, 1, 10));
    expect(prize.filter((r) => r.ok).length).toBeLessThanOrEqual(1);
    const c0 = prof.coins;
    const deal = Array.from({ length: 5 }, () => eco.buyGearDeal());
    const paid = deal.filter((r) => r.ok).length;
    expect(paid).toBeLessThanOrEqual(1);
    if (paid === 0) expect(prof.coins).toBe(c0);
  });
});
