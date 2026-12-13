import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { ADS, isAdPlacement } from './ads';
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
  it('double: after a paid match, +100 x tour coins once per match', () => {
    const { prof, eco } = setup();
    eco.reportMatch(win('m1'));
    const before = prof.coins;
    expect(eco.adOffer('double', 'm1')).toMatchObject({ ok: true, coins: Math.round(ADS.doubleCoins * eco.tour.mult) });
    expect(watch(eco, 'double', 'm1', 't1')).toMatchObject({ ok: true, coins: 100 });
    expect(prof.coins).toBe(before + 100);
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

  it('refuses a ticket that is not the open one, and a replay', () => {
    const { eco } = setup();
    const r = eco.adRequest('ladder', '1', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('ladder', 'wrong').ok).toBe(false);
    expect(eco.adGrant('ladder', 'a').ok).toBe(true);
    expect(eco.adGrant('ladder', 'a')).toMatchObject({ ok: false }); // replay
  });

  it('refuses an expired ticket', () => {
    const { eco, advance } = setup();
    eco.adRequest('ladder', '1', 'a');
    advance(ADS.ticketTtlMs + 1);
    expect(eco.adGrant('ladder', 'a').ok).toBe(false);
  });

  it('asking again for the same thing reuses the open ticket', () => {
    const { eco } = setup();
    expect(eco.adRequest('ladder', '1', 'a')).toMatchObject({ ok: true, ticketId: 'a', reused: false });
    expect(eco.adRequest('ladder', '1', 'b')).toMatchObject({ ok: true, ticketId: 'a', reused: true });
  });

  it('caps: 6 ads a day in total (ladder aside), reset at UTC midnight', () => {
    const { prof, eco, advance } = setup();
    for (let i = 0; i < 5; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true);
    }
    prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    eco.startChest(0);
    expect(watch(eco, 'skip', '0', 's1').ok).toBe(true); // the sixth
    eco.reportMatch(win('d9'));
    expect(eco.adOffer('double', 'd9')).toMatchObject({ ok: false, reason: 'No more ads today' });
    expect(eco.adOffer('ladder', '1').ok).toBe(true); // the ladder is not part of the total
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

describe('Free Rewards ladder', () => {
  const HOUR = 3_600_000;
  const row = (eco: Economy, n: number, id: string) => watch(eco, 'ladder', String(n), id);

  it('rows pay in order: 150 coins, 250 coins, a Silver pack, 5 gems', () => {
    const { prof, eco } = setup();
    expect(eco.ladderState()).toEqual({ step: 0, remainingMs: 0 });
    expect(eco.ladderRows().map((r) => r.kind)).toEqual(['coins', 'coins', 'pack', 'gems']);
    expect(row(eco, 1, 'a')).toMatchObject({ ok: true, coins: 150, gems: 0 });
    expect(prof.coins).toBe(150);
    expect(row(eco, 2, 'b')).toMatchObject({ ok: true, coins: 250 });
    expect(prof.coins).toBe(400);
    const pack = row(eco, 3, 'c') as { ok: true; coins: number; gems: number; contents?: { coins: number } };
    expect(pack).toMatchObject({ ok: true, coins: 0, gems: 0 });
    expect(pack.contents).toBeDefined(); // the Silver pack, rolled and paid by the server
    expect(prof.coins).toBeGreaterThanOrEqual(400 + pack.contents!.coins);
    const gemsBefore = prof.gems;
    expect(row(eco, 4, 'd')).toMatchObject({ ok: true, coins: 0, gems: 5 });
    expect(prof.gems).toBe(gemsBefore + 5);
    expect(eco.ladderState().step).toBe(4);
    expect(eco.adOffer('ladder', '1').ok).toBe(false); // all collected: wait for the reset
  });

  it('refuses a row out of order, claimed twice, or unknown', () => {
    const { eco } = setup();
    expect(eco.adOffer('ladder', '2')).toMatchObject({ ok: false, reason: 'Collect the one before first' });
    for (const bad of ['0', '5', 'x', '1.5']) expect(eco.adOffer('ladder', bad)).toMatchObject({ ok: false, reason: 'Unknown reward' });
    expect(row(eco, 1, 'a').ok).toBe(true);
    expect(eco.adOffer('ladder', '1')).toMatchObject({ ok: false, reason: 'Already collected' });
  });

  it('the window ends 12 hours after the first claim, then the ladder starts again', () => {
    const { eco, advance } = setup();
    expect(row(eco, 1, 'a').ok).toBe(true);
    advance(ADS.ladderWindowMs - 1_000);
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: 1_000 });
    advance(1_000);
    expect(eco.ladderState()).toEqual({ step: 0, remainingMs: 0 });
    expect(row(eco, 1, 'b')).toMatchObject({ ok: true, coins: 150 });
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: ADS.ladderWindowMs });
  });

  it('a new UTC day does not reset a window in progress', () => {
    const { eco, advance } = setup(); // starts 01:00 UTC
    advance(12 * HOUR); // 13:00
    expect(row(eco, 1, 'a').ok).toBe(true);
    advance(11 * HOUR); // 00:00 the next day: the daily counters reset
    eco.ensureDaily();
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: HOUR });
    expect(row(eco, 2, 'b')).toMatchObject({ ok: true, coins: 250 });
  });

  it('the coin rows rise evenly from tour 1 (150 / 250) to tour 8 (750 / 850)', () => {
    const { prof, eco } = setup();
    prof.level = 3;
    prof.eco.tour = 1; // Canyon, the 2nd of 8 tours
    expect(eco.ladderRows().map((r) => r.coins)).toEqual([236, 336, 0, 0]);
  });

  it('ladder ads do not use up the 6-ad daily total', () => {
    const { eco } = setup();
    for (let i = 1; i <= 4; i++) expect(row(eco, i, `l${i}`).ok).toBe(true);
    for (let i = 0; i < 3; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true); // 4 + 3 = 7 ads, still offered
    }
  });

  it('a ticket for a row is refused once that row is no longer the next one', () => {
    const { eco } = setup();
    const r = eco.adRequest('ladder', '1', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('ladder', 'a').ok).toBe(true);
    expect(eco.adGrant('ladder', 'a')).toMatchObject({ ok: false }); // replay
    expect(eco.adRequest('ladder', '1', 'b')).toMatchObject({ ok: false, reason: 'Already collected' });
  });

  it('claim2x and bonusgems are no longer placements', () => {
    expect(isAdPlacement('claim2x')).toBe(false);
    expect(isAdPlacement('bonusgems')).toBe(false);
    expect(isAdPlacement('ladder')).toBe(true);
  });

  it('an older save migrates to an empty ladder, and a damaged one is clamped', () => {
    expect(migrateEco({} as never, false).ads.ladder).toEqual({ windowStart: 0, step: 0 });
    const e = migrateEco({ ads: { ladder: { windowStart: 'x', step: 99 } } } as never, false);
    expect(e.ads.ladder).toEqual({ windowStart: 0, step: ADS.ladderRows });
  });
});
