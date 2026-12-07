import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ADS } from './ads';
import { CHESTS } from './data';
import { DAY_MS, defaultEco, Economy, EcoProfile, migrateEco } from './economy';

function setup() {
  let t = DAY_MS * 20_000 + 3_600_000;
  const prof: EcoProfile = {
    coins: 0, gems: 0, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'u1', eco: defaultEco(),
    lastHourlyClaim: 0, last12hClaim: 0,
  };
  const eco = new Economy(() => prof, () => {}, () => t, makeRng(7));
  return { prof, eco, advance: (ms: number) => (t += ms) };
}
const win = (matchId: string) => ({ mode: 'online' as const, won: true, matchId, scores: [5, 2] as [number, number], headshots: 0, birds: 0 });
const watch = (eco: Economy, p: Parameters<Economy['adRequest']>[0], ref: string, id: string) => {
  const r = eco.adRequest(p, ref, id);
  return r.ok ? eco.adGrant(p, r.ticketId) : r;
};

describe('rewarded ads (ECONOMY.md §11.3)', () => {
  it('double: after a paid match, +35 x tour coins once per match', () => {
    const { prof, eco } = setup();
    eco.reportMatch(win('m1'));
    const before = prof.coins;
    expect(eco.adOffer('double', 'm1')).toMatchObject({ ok: true, coins: Math.round(ADS.doubleCoins * eco.tour.mult) });
    expect(watch(eco, 'double', 'm1', 't1')).toMatchObject({ ok: true, coins: 35 });
    expect(prof.coins).toBe(before + 35);
    expect(eco.adOffer('double', 'm1').ok).toBe(false); // once per match
    expect(eco.adOffer('double', 'other').ok).toBe(false); // not the last paid match
  });

  it('double: not offered for a practice match (no coins paid)', () => {
    const { eco } = setup();
    eco.reportMatch({ ...win('m1'), mode: 'cpu' });
    expect(eco.adOffer('double', 'm1').ok).toBe(false);
  });

  it('skip: finishes the unlocking chest, and only that', () => {
    const { prof, eco } = setup();
    prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    expect(eco.adOffer('skip', '0').ok).toBe(false); // waiting, not unlocking
    eco.startChest(0);
    expect(eco.chestState(0)).toBe('unlocking');
    expect(watch(eco, 'skip', '0', 't1').ok).toBe(true);
    expect(eco.chestState(0)).toBe('ready');
    expect(CHESTS.basic.minutes).toBeGreaterThan(0);
    expect(eco.adOffer('skip', '0').ok).toBe(false); // cap 1 a day, and nothing unlocking
  });

  it('claim2x and bonusgems: only within 10 minutes of the claim, once per claim', () => {
    const { prof, eco, advance } = setup();
    expect(eco.adOffer('claim2x', 'hourly').ok).toBe(false); // nothing claimed yet
    eco.claimTimedChest('hourly');
    const coins = prof.coins;
    expect(watch(eco, 'claim2x', 'hourly', 't1')).toMatchObject({ ok: true, coins: 100 });
    expect(prof.coins).toBe(coins + 100);
    expect(eco.adOffer('claim2x', 'hourly').ok).toBe(false); // same claim
    eco.claimTimedChest('twelve');
    advance(11 * 60_000);
    expect(eco.adOffer('bonusgems', 'twelve').ok).toBe(false); // window over
    advance(-2 * 60_000);
    expect(watch(eco, 'bonusgems', 'twelve', 't2')).toMatchObject({ ok: true, gems: 2 });
  });

  it('refuses a ticket that is not the open one, and a replay', () => {
    const { eco } = setup();
    eco.claimTimedChest('hourly');
    const r = eco.adRequest('claim2x', 'hourly', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('claim2x', 'wrong').ok).toBe(false);
    expect(eco.adGrant('claim2x', 'a').ok).toBe(true);
    expect(eco.adGrant('claim2x', 'a')).toMatchObject({ ok: false }); // replay
  });

  it('refuses an expired ticket', () => {
    const { eco, advance } = setup();
    eco.claimTimedChest('hourly');
    eco.adRequest('claim2x', 'hourly', 'a');
    advance(ADS.ticketTtlMs + 1);
    expect(eco.adGrant('claim2x', 'a').ok).toBe(false);
  });

  it('asking again for the same thing reuses the open ticket', () => {
    const { eco } = setup();
    eco.claimTimedChest('hourly');
    expect(eco.adRequest('claim2x', 'hourly', 'a')).toMatchObject({ ok: true, ticketId: 'a', reused: false });
    expect(eco.adRequest('claim2x', 'hourly', 'b')).toMatchObject({ ok: true, ticketId: 'a', reused: true });
  });

  it('caps: 3 claim2x a day, 6 ads a day in total, reset at UTC midnight', () => {
    const { prof, eco, advance } = setup();
    for (let i = 0; i < 3; i++) {
      prof.lastHourlyClaim = 0;
      eco.claimTimedChest('hourly');
      expect(watch(eco, 'claim2x', 'hourly', `c${i}`).ok).toBe(true);
      advance(61 * 60_000);
    }
    prof.lastHourlyClaim = 0;
    eco.claimTimedChest('hourly');
    expect(eco.adOffer('claim2x', 'hourly')).toMatchObject({ ok: false, reason: 'No more of these ads today' });
    // 3 doubles + 3 claim2x = 6 total: the total binds before the per-placement cap of 5
    for (let i = 0; i < 3; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true);
    }
    eco.reportMatch(win('d9'));
    expect(eco.adOffer('double', 'd9')).toMatchObject({ ok: false, reason: 'No more ads today' });
    advance(DAY_MS);
    eco.reportMatch(win('d10'));
    expect(eco.adOffer('double', 'd10').ok).toBe(true);
  });

  it('an older save without ads state migrates to an empty one', () => {
    const e = migrateEco({} as never, false);
    expect(e.ads).toMatchObject({ day: -1, lastMatch: null, open: {} });
  });

  it('swap: needs the free swap used first, swaps the named challenge, max 2 a day', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    const ids = () => prof.eco.daily.challenges.map((c) => c.id);
    expect(eco.adOffer('swap', ids()[0])).toMatchObject({ ok: false, reason: 'Use your free swap first' });
    expect(eco.rerollChallenge(ids()[0]).ok).toBe(true);
    const second = ids()[1];
    expect(eco.adOffer('swap', second)).toMatchObject({ ok: true, coins: 0, gems: 0 });
    expect(watch(eco, 'swap', second, 't1').ok).toBe(true);
    expect(ids()).not.toContain(second);
    expect(prof.eco.daily.swaps).toBe(2);
    expect(watch(eco, 'swap', ids()[2], 't2').ok).toBe(true);
    expect(prof.eco.daily.swaps).toBe(3);
    expect(eco.adOffer('swap', ids()[0]).ok).toBe(false); // no swaps left
    expect(prof.gems).toBe(0); // never charges gems
  });

  it('swap: a finished challenge is not offered, and the weekly never is', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    eco.rerollChallenge(prof.eco.daily.challenges[0].id);
    prof.eco.daily.challenges[1].progress = eco.challengeDef(prof.eco.daily.challenges[1].id).target;
    expect(eco.adOffer('swap', prof.eco.daily.challenges[1].id).ok).toBe(false);
    expect(eco.adOffer('swap', prof.eco.weekly.id).ok).toBe(false);
  });
});
