import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { MIN_MATCH_MS } from './anticheat';
import { CHEST_TIERS, CHESTS, MATCH_REWARDS, matchCoins, TOURS } from './data';
import { engineFor, runAction } from './protocol';
import { applyOverride, boundsOf, coerceTunables, defaultTunables, matchCoinsOf, parseOverride, readTunables } from './tunables';

const T = 86_400_000 * 20_000 + 3_600_000;
const rng = () => makeRng(3);

describe('tunables defaults', () => {
  it('are exactly the numbers in data.ts, so editing one place cannot silently desync the other', () => {
    const d = defaultTunables();
    expect(d.match).toEqual({ coinsPerMatch: MATCH_REWARDS.coinsPerMatch, coinsPerWin: MATCH_REWARDS.coinsPerWin, xpPerMatch: MATCH_REWARDS.xpPerMatch, xpPerWin: MATCH_REWARDS.xpPerWin });
    for (const t of CHEST_TIERS) expect(d.chests[t]).toEqual({ coins: CHESTS[t].coins, gems: CHESTS[t].gems, cards: CHESTS[t].cards });
    for (const tour of TOURS) for (const won of [true, false]) expect(matchCoinsOf(d, tour.matchMult, won)).toBe(matchCoins(tour.matchMult, won));
  });

  it('the engine pays identically with the defaults passed in and without (golden replay)', () => {
    const play = (withDefaults: boolean) => {
      const ctx = withDefaults ? { tunables: defaultTunables() } : {};
      let s = runAction(null, 'u', { action: 'load' }, T, rng(), false, ctx).state;
      const results: unknown[] = [];
      for (let i = 0; i < 6; i++) {
        const start = runAction(s, 'u', { action: 'startMatch', args: { mode: 'bot' } }, T + i * 600_000, rng(), false, ctx);
        const id = (start.result as { matchId: string }).matchId;
        const rep = runAction(start.state, 'u', { action: 'reportMatch', args: { mode: 'bot', won: i % 2 === 0, matchId: id, scores: i % 2 === 0 ? [5, 1] : [2, 5], headshots: i, birds: 0 } }, T + i * 600_000 + MIN_MATCH_MS, rng(), false, ctx);
        results.push(rep.result);
        s = rep.state;
      }
      for (const tier of CHEST_TIERS) results.push(engineFor(s, 'u', T, rng(), withDefaults ? defaultTunables() : undefined).eco.rollChest(tier, 1.2));
      return { s, results };
    };
    expect(play(true)).toEqual(play(false));
  });
});

describe('tunables override', () => {
  it('bounds are a quarter to four times the default, and at least 10 up for a default of 0', () => {
    expect(boundsOf(20)).toEqual([5, 80]);
    expect(boundsOf(25)).toEqual([6, 100]);
    expect(boundsOf(0)).toEqual([0, 10]);
    expect(boundsOf(3)).toEqual([0, 12]);
  });

  it('a valid override changes only what it names; a missing or invalid doc means the defaults', () => {
    const d = defaultTunables();
    const t = readTunables({ v: 1, match: { coinsPerWin: 60 }, chests: { gold: { coins: 1400, gems: 8 } } });
    expect(t.match).toEqual({ ...d.match, coinsPerWin: 60 });
    expect(t.chests.gold).toEqual({ ...d.chests.gold, coins: 1400, gems: 8 });
    expect(t.chests.basic).toEqual(d.chests.basic);
    for (const bad of [undefined, null, {}, { v: 2 }, { v: 1, match: { coinsPerWin: 61.5 } }, { v: 1, match: { coinsPerWin: 1_000_000 } }, { v: 1, match: { coinsPerWin: 60 }, chests: { gold: { coins: -1 } } }, 'x', []]) {
      expect(readTunables(bad)).toEqual(d);
    }
  });

  it('the strict parser names the bad field and refuses unknown keys, tiers and the edges', () => {
    expect(parseOverride({ v: 1 })).toEqual({ ok: true, value: { v: 1 } });
    expect(parseOverride({ v: 1, match: { coinsPerWin: 401 } })).toEqual({ ok: false, field: 'match.coinsPerWin' }); // 4 x 100 = 400 is the top
    expect(parseOverride({ v: 1, match: { coinsPerWin: 400 } }).ok).toBe(true);
    expect(parseOverride({ v: 1, match: { coinsPerWin: 25 } }).ok).toBe(true); // 100 / 4 = 25
    expect(parseOverride({ v: 1, match: { coinsPerWin: 24 } })).toEqual({ ok: false, field: 'match.coinsPerWin' });
    expect(parseOverride({ v: 1, match: { nope: 1 } })).toEqual({ ok: false, field: 'match.nope' });
    expect(parseOverride({ v: 1, chests: { mythic: { coins: 1 } } })).toEqual({ ok: false, field: 'chests.mythic' });
    expect(parseOverride({ v: 1, chests: { epic: { luck: 1 } } })).toEqual({ ok: false, field: 'chests.epic.luck' });
    expect(parseOverride({ v: 1, odds: {} })).toEqual({ ok: false, field: 'odds' });
    expect(parseOverride({ v: 1, match: { coinsPerWin: '60' } })).toEqual({ ok: false, field: 'match.coinsPerWin' });
  });

  it('a device only accepts a complete, in-bounds object from the server', () => {
    const d = defaultTunables();
    const t = applyOverride(d, { v: 1, match: { coinsPerMatch: 10 } });
    expect(coerceTunables(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(coerceTunables({ match: t.match })).toEqual(d); // chests missing
    expect(coerceTunables({ match: { coinsPerMatch: 10 }, chests: d.chests })).toEqual(d); // match fields missing
    expect(coerceTunables({ match: { ...t.match, coinsPerMatch: 99999 }, chests: d.chests })).toEqual(d);
    expect(coerceTunables('junk')).toEqual(d);
  });

  it('the engine pays what the override says: match coins and XP, and chest contents', () => {
    const tun = readTunables({ v: 1, match: { coinsPerMatch: 10, coinsPerWin: 60, xpPerMatch: 50, xpPerWin: 100 }, chests: { basic: { coins: 300, gems: 2, cards: 12 } } });
    const ctx = { tunables: tun };
    const s0 = runAction(null, 'u', { action: 'load' }, T, rng(), false, ctx);
    expect((s0.result as { tunables: unknown }).tunables).toEqual(tun); // the device is told
    const start = runAction(s0.state, 'u', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, ctx);
    const id = (start.result as { matchId: string }).matchId;
    const paid = runAction(start.state, 'u', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: id, scores: [5, 1], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false, ctx);
    // First tour, matchMult 0.5: (10 + 60) x 0.5 = 35 coins and 150 XP, against 50 coins and 100 XP by default.
    expect(paid.result).toMatchObject({ coins: 35, xp: 150 });
    const box = engineFor(paid.state, 'u', T, rng(), tun).eco.rollChest('basic', 1);
    expect(box).toMatchObject({ coins: 300, gems: 2 });
    expect(Object.values(box.cards).reduce((a, n) => a + (n ?? 0), 0)).toBe(12);
    // A device that was never sent numbers keeps the defaults.
    expect(runAction(null, 'u', { action: 'load' }, T, rng(), false).result).toEqual({ ok: true });
  });
});

// ── shop, tours, archers, stats and chest timers (the generic `n` fields) ───────────────────
import { afterEach } from 'vitest';
import { ARCHERS, ARROWS, BOWS, DEALS, OVERFLOW_COINS, RARITY_BASE, UPGRADE_CARDS, UPGRADE_COINS, UPGRADE_POINTS } from './data';
import { Economy, defaultEco, EcoProfile } from './economy';
import { resetLiveTunables, setLiveTunables, tunableFields, flatten, liveTours } from './tunables';
import { statsFor } from './stats';

const eng = (n: Record<string, number>, gems = 100_000, coins = 1_000_000, level = 1) => {
  const tun = readTunables({ v: 1, n });
  const prof: EcoProfile = { coins, gems, level, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer', rewardedMatchIds: [], activeMatchId: null, localUid: 'u', eco: defaultEco(), lastHourlyClaim: 0, last12hClaim: 0 };
  return { prof, eco: new Economy(() => prof, () => {}, () => T, makeRng(5), () => false, () => tun) };
};

describe('tunables: the new sections', () => {
  afterEach(() => resetLiveTunables());

  it('defaults are exactly the numbers in data.ts', () => {
    const d = defaultTunables();
    expect(d.shop.coinPacks).toEqual(DEALS.coinPacks);
    expect(d.shop.coinBundle).toEqual(DEALS.coinBundle);
    expect(d.shop.refreshGems).toBe(DEALS.refreshGems);
    expect(d.shop.gearPacks).toEqual(DEALS.gearPacks);
    expect(d.shop.pickCards).toEqual(DEALS.pickCards);
    expect(d.tours.map((t) => [t.level, t.mult, t.matchMult])).toEqual(TOURS.map((t) => [t.level, t.mult, t.matchMult]));
    expect(d.archers.shadow).toMatchObject({ unlockCoins: ARCHERS.shadow.unlockCoins, unlockGems: ARCHERS.shadow.unlockGems });
    expect(d.archers.knight.unlockCoins).toBe(ARCHERS.knight.unlockCoins);
    expect('unlockGems' in d.archers.knight).toBe(false); // no gem price to edit
    expect(d.archers.ranger).toMatchObject({ hp: RARITY_BASE.rare.hp, body: RARITY_BASE.rare.body, speed: RARITY_BASE.rare.speed, hpStep: RARITY_BASE.rare.hpStep, overflowCoins: OVERFLOW_COINS.rare, upgradePoints: UPGRADE_POINTS.perUpgrade.rare, upgradeCards: UPGRADE_CARDS.rare, upgradeCoins: UPGRADE_COINS.rare });
    expect(d.stats.bows.falcon).toEqual({ hp: BOWS.falcon.hp, speed: BOWS.falcon.speed });
    expect(d.stats.arrows.steel).toEqual({ dmg: ARROWS.steel.dmg, wind: ARROWS.steel.wind });
    for (const t of CHEST_TIERS) expect(d.chestMinutes[t]).toBe(CHESTS[t].minutes);
  });

  it('every editable number has a range that contains its default', () => {
    const fields = tunableFields();
    expect(fields.length).toBeGreaterThan(150);
    for (const f of fields) {
      if (f.path === 'tours.0.level') expect([f.lo, f.hi]).toEqual([1, 1]);
      expect(f.lo, f.path).toBeLessThanOrEqual(f.def);
      expect(f.hi, f.path).toBeGreaterThanOrEqual(f.def);
    }
    // The default, applied as an override of every field, changes nothing.
    const n = Object.fromEntries(fields.map((f) => [f.path, f.def]));
    expect(readTunables({ v: 1, n })).toEqual(defaultTunables());
  });

  it('the strict parser takes in-range numbers by path and names the bad one', () => {
    expect(parseOverride({ v: 1, n: { 'shop.refreshGems': 30, 'tours.2.level': 6, 'stats.arrows.steel.dmg': 1.1 } }).ok).toBe(true);
    for (const [path, v] of [
      ['shop.refreshGems', 81], // above 4 x 20
      ['shop.refreshGems', 4], // below 20 / 4
      ['shop.refreshGems', 30.5], // not whole
      ['stats.arrows.steel.dmg', 1.5], // above 1.25 x 1.08
      ['stats.arrows.steel.dmg', 1.1234], // too many decimals
      ['stats.rarity.common.hp', 40], // below half of 100
      ['tours.0.level', 2], // the first tour stays at level 1
      ['archers.knight.unlockGems', 5], // knight has no gem price
      ['shop.gearOdds.common', 0.9], // odds are not editable
      ['nope.x', 1],
    ] as const) expect(parseOverride({ v: 1, n: { [path]: v } }), path).toEqual({ ok: false, field: `n.${path}` });
    expect(parseOverride({ v: 1, n: { 'shop.refreshGems': '30' } })).toEqual({ ok: false, field: 'n.shop.refreshGems' });
    expect(parseOverride({ v: 1, n: 5 })).toEqual({ ok: false, field: 'n' });
  });

  it('tour levels must keep rising', () => {
    expect(parseOverride({ v: 1, n: { 'tours.2.level': 2 } })).toEqual({ ok: false, field: 'tours' }); // tour 2 opens at 3; tour 3 at 2 would come first
    expect(parseOverride({ v: 1, n: { 'tours.1.level': 4, 'tours.2.level': 6 } }).ok).toBe(true);
    expect(readTunables({ v: 1, n: { 'tours.2.level': 2 } })).toEqual(defaultTunables()); // the server ignores a bad doc whole
  });

  it('a device accepts the new sections from the server, and an older server that omits them', () => {
    const t = readTunables({ v: 1, n: { 'shop.refreshGems': 30, 'stats.bows.falcon.hp': 8, 'chestMinutes.gold': 200 } });
    expect(coerceTunables(JSON.parse(JSON.stringify(t)))).toEqual(t);
    const old = { match: t.match, chests: t.chests }; // no new sections
    expect(coerceTunables(old)).toEqual({ ...defaultTunables(), match: t.match, chests: t.chests });
    const bad = JSON.parse(JSON.stringify(t));
    bad.shop.refreshGems = 9999;
    expect(coerceTunables(bad)).toEqual(defaultTunables());
    const swapped = JSON.parse(JSON.stringify(t));
    swapped.tours[2].level = 1; // out of order
    expect(coerceTunables(swapped)).toEqual(defaultTunables());
  });

  it('the engine charges what the override says: coin pack, refresh, unlock, chest time, tour levels', () => {
    const a = eng({ 'shop.coinPacks.0.gems': 60, 'shop.refreshGems': 40, 'archers.soldier.unlockCoins': 2500, 'chestMinutes.basic': 60, 'tours.1.level': 2 });
    const before = a.prof.gems;
    expect(a.eco.buyCoinPack(0)).toMatchObject({ ok: true });
    expect(before - a.prof.gems).toBe(60); // 100 by default
    const c0 = a.prof.coins;
    expect(a.eco.unlock('soldier', 'coins').ok).toBe(true);
    expect(c0 - a.prof.coins).toBe(2500); // 5,000 by default
    const g0 = a.prof.gems;
    expect(a.eco.refreshDeals().ok).toBe(true);
    expect(g0 - a.prof.gems).toBe(40);
    expect(a.eco.unlockedTours()).toBe(1);
    a.prof.level = 2;
    expect(a.eco.unlockedTours()).toBe(2); // Canyon opens at level 2 now, 3 by default
    // A default engine is untouched by all of this.
    const b = eng({});
    const gb = b.prof.gems;
    b.eco.buyCoinPack(0);
    expect(gb - b.prof.gems).toBe(DEALS.coinPacks[0]!.gems);
  });

  it('a chest takes the minutes it is told', () => {
    const a = eng({ 'chestMinutes.basic': 60 });
    a.prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    expect(a.eco.chestRemainingMs(0)).toBe(60 * 60_000);
  });

  it('stats read the live numbers: both referees go through statsFor', () => {
    const d = statsFor('ranger', 1, { bow: 'falcon', arrow: 'steel' });
    setLiveTunables(readTunables({ v: 1, n: { 'stats.rarity.rare.hp': 120, 'stats.bows.falcon.hp': 8, 'stats.arrows.steel.dmg': 1.1 } }));
    const s = statsFor('ranger', 1, { bow: 'falcon', arrow: 'steel' });
    expect(s.maxHp).toBe(d.maxHp + 10 + 2); // rare base 110 -> 120, falcon bow +6 -> +8
    expect(s.dmg).toBeGreaterThan(d.dmg);
    resetLiveTunables();
    expect(statsFor('ranger', 1, { bow: 'falcon', arrow: 'steel' })).toEqual(d);
    expect(liveTours().map((t) => t.level)).toEqual(TOURS.map((t) => t.level));
    expect(flatten(defaultTunables()).get('shop.coinPacks.1.coins')).toBe(25_000);
  });
});

describe('tunables: per-archer level settings', () => {
  afterEach(() => resetLiveTunables());

  it('every archer starts from its rarity numbers, and each list has nine steps', () => {
    const d = defaultTunables();
    for (const [id, a] of Object.entries(d.archers)) {
      expect(a.upgradeCards, id).toHaveLength(9);
      expect(a.upgradeCoins, id).toHaveLength(9);
    }
    expect(d.archers.adventurer.upgradeCards).toEqual(UPGRADE_CARDS.common);
    expect(d.archers.phoenix.upgradeCoins).toEqual(UPGRADE_COINS.legendary);
    expect(d.archers.shadow.overflowCoins).toBe(OVERFLOW_COINS.epic);
  });

  it('ranges: costs a quarter to four times (cards at least 1), stats half to double, steps 0 up', () => {
    const by = (p: string) => tunableFields().find((f) => f.path === p)!;
    expect(by('archers.adventurer.upgradeCards.0')).toMatchObject({ lo: 1, hi: 16 });
    expect(by('archers.adventurer.upgradeCoins.0')).toMatchObject({ lo: 125, hi: 2000 });
    expect(by('archers.adventurer.hp')).toMatchObject({ lo: 50, hi: 200 });
    expect(by('archers.adventurer.hpStep')).toMatchObject({ lo: 0, hi: 10 });
    expect(by('archers.adventurer.bodyStep')).toMatchObject({ lo: 0, hi: 3 });
    expect(parseOverride({ v: 1, n: { 'archers.ranger.upgradeCards.8': 0 } })).toEqual({ ok: false, field: 'n.archers.ranger.upgradeCards.8' });
    expect(parseOverride({ v: 1, n: { 'archers.ranger.upgradeCards.9': 5 } })).toEqual({ ok: false, field: 'n.archers.ranger.upgradeCards.9' }); // only nine steps
    expect(parseOverride({ v: 1, n: { 'archers.ranger.upgradeCards.8': 50, 'archers.ranger.upgradePoints': 60, 'archers.ranger.speedStep': 2 } }).ok).toBe(true);
  });

  it('the engine charges one archer\'s own upgrade, and pays its own duplicate and points', () => {
    const a = eng({ 'archers.ranger.upgradeCards.0': 2, 'archers.ranger.upgradeCoins.0': 40_000, 'archers.ranger.upgradePoints': 60 });
    a.prof.eco.archers.ranger = { owned: true, level: 1, cards: 2 } as never;
    a.prof.eco.archers.hunter = { owned: true, level: 1, cards: 2 } as never;
    expect(a.eco.upgradeCost('ranger')).toEqual({ coins: 40_000, cards: 2 });
    expect(a.eco.upgradeCost('hunter')).toEqual({ coins: UPGRADE_COINS.rare[0], cards: UPGRADE_CARDS.rare[0] }); // another rare archer is untouched
    expect(a.eco.nextCardGoal('ranger')).toBe(2);
  });

  it('stats come from the archer, and a stored per-rarity edit still applies to its archers', () => {
    const base = statsFor('ranger', 3);
    setLiveTunables(readTunables({ v: 1, n: { 'archers.ranger.hp': 120, 'archers.ranger.hpStep': 8 } }));
    expect(statsFor('ranger', 3).maxHp).toBe(120 + 8 * 2); // 110 + 6 x 2 by default
    expect(statsFor('hunter', 3)).toEqual(base); // another rare archer is untouched
    setLiveTunables(readTunables({ v: 1, n: { 'stats.rarity.rare.hp': 130, 'archers.hunter.hp': 115 } }));
    expect(statsFor('ranger', 1).maxHp).toBe(130); // the older per-rarity edit reaches every rare archer...
    expect(statsFor('hunter', 1).maxHp).toBe(115); // ...and an archer's own number wins
    expect(parseOverride({ v: 1, n: { 'stats.rarity.rare.hp': 300 } }).ok).toBe(false);
  });
});
