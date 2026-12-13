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
    const t = readTunables({ v: 1, match: { coinsPerWin: 60 }, chests: { gold: { coins: 9000, gems: 5 } } });
    expect(t.match).toEqual({ ...d.match, coinsPerWin: 60 });
    expect(t.chests.gold).toEqual({ ...d.chests.gold, coins: 9000, gems: 5 });
    expect(t.chests.basic).toEqual(d.chests.basic);
    for (const bad of [undefined, null, {}, { v: 2 }, { v: 1, match: { coinsPerWin: 61.5 } }, { v: 1, match: { coinsPerWin: 1_000_000 } }, { v: 1, match: { coinsPerWin: 60 }, chests: { gold: { coins: -1 } } }, 'x', []]) {
      expect(readTunables(bad)).toEqual(d);
    }
  });

  it('the strict parser names the bad field and refuses unknown keys, tiers and the edges', () => {
    expect(parseOverride({ v: 1 })).toEqual({ ok: true, value: { v: 1 } });
    expect(parseOverride({ v: 1, match: { coinsPerWin: 121 } })).toEqual({ ok: false, field: 'match.coinsPerWin' }); // 4 x 30 = 120 is the top
    expect(parseOverride({ v: 1, match: { coinsPerWin: 120 } }).ok).toBe(true);
    expect(parseOverride({ v: 1, match: { coinsPerWin: 7 } }).ok).toBe(true); // 30 / 4 = 7.5, rounded down
    expect(parseOverride({ v: 1, match: { coinsPerWin: 6 } })).toEqual({ ok: false, field: 'match.coinsPerWin' });
    expect(parseOverride({ v: 1, match: { nope: 1 } })).toEqual({ ok: false, field: 'match.nope' });
    expect(parseOverride({ v: 1, chests: { mythic: { coins: 1 } } })).toEqual({ ok: false, field: 'chests.mythic' });
    expect(parseOverride({ v: 1, chests: { epic: { luck: 1 } } })).toEqual({ ok: false, field: 'chests.epic.luck' });
    expect(parseOverride({ v: 1, odds: {} })).toEqual({ ok: false, field: 'odds' });
    expect(parseOverride({ v: 1, match: { coinsPerWin: '60' } })).toEqual({ ok: false, field: 'match.coinsPerWin' });
  });

  it('a device only accepts a complete, in-bounds object from the server', () => {
    const d = defaultTunables();
    const t = applyOverride(d, { v: 1, match: { coinsPerMatch: 40 } });
    expect(coerceTunables(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(coerceTunables({ match: t.match })).toEqual(d); // chests missing
    expect(coerceTunables({ match: { coinsPerMatch: 40 }, chests: d.chests })).toEqual(d); // match fields missing
    expect(coerceTunables({ match: { ...t.match, coinsPerMatch: 99999 }, chests: d.chests })).toEqual(d);
    expect(coerceTunables('junk')).toEqual(d);
  });

  it('the engine pays what the override says: match coins and XP, and chest contents', () => {
    const tun = readTunables({ v: 1, match: { coinsPerMatch: 40, coinsPerWin: 60, xpPerMatch: 50, xpPerWin: 100 }, chests: { basic: { coins: 3000, gems: 2, cards: 16 } } });
    const ctx = { tunables: tun };
    const s0 = runAction(null, 'u', { action: 'load' }, T, rng(), false, ctx);
    expect((s0.result as { tunables: unknown }).tunables).toEqual(tun); // the device is told
    const start = runAction(s0.state, 'u', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, ctx);
    const id = (start.result as { matchId: string }).matchId;
    const paid = runAction(start.state, 'u', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: id, scores: [5, 1], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false, ctx);
    // First tour, matchMult 1: (40 + 60) coins and 150 XP, against 50 coins and 100 XP by default.
    expect(paid.result).toMatchObject({ coins: 100, xp: 150 });
    const box = engineFor(paid.state, 'u', T, rng(), tun).eco.rollChest('basic', 1);
    expect(box).toMatchObject({ coins: 3000, gems: 2 });
    expect(Object.values(box.cards).reduce((a, n) => a + (n ?? 0), 0)).toBe(16);
    // A device that was never sent numbers keeps the defaults.
    expect(runAction(null, 'u', { action: 'load' }, T, rng(), false).result).toEqual({ ok: true });
  });
});
