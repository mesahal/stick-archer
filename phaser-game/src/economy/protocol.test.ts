import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import { weekIndex } from './league';
import { MATCH_TTL_MS, MatchDoc, MIN_MATCH_MS, PENDING_TIMEOUT_MS } from './anticheat';
import { ArgError, botRecordId, isBotRecordId, matchIdsNeeded, matchKeyOf, RANDOM_ACTIONS, runAction, transferredState } from './protocol';
import { Bot, makeBot } from './bots';
import { effectiveSkill } from './botLife';
import { freshSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 3_600_000;
const rng = () => makeRng(3);
const run = (prev: ReturnType<typeof freshSnapshot> | null, action: string, args?: unknown, now = T) =>
  runAction(prev, 'uid-1', { action: action as never, args }, now, rng(), false);

describe('runAction (server economy)', () => {
  it('the shop purchases run on the server and refuse bad arguments', () => {
    const s = run(null, 'load').state;
    s.gems = 2000;
    s.coins = 50_000;
    const wild = run(s, 'buyWildCard', { rarity: 'rare', id: 'ranger' });
    expect(wild.result).toMatchObject({ ok: true, cards: 4 });
    expect(wild.state.gems).toBe(1400);
    const pack = run(wild.state, 'buyCoinPack', { i: 0 });
    expect(pack.result).toMatchObject({ ok: true, coins: 5000 });
    expect(pack.state.coins).toBe(55_000);
    const gear = run(pack.state, 'buyGearPack', { kind: 'bow', id: 'oak' });
    expect(gear.result).toMatchObject({ ok: true, uses: 5 });
    expect(gear.state.gems).toBe(1278);
    expect(gear.state.coins).toBe(55_000);
    expect(() => run(s, 'buyWildCard', { rarity: 'legendary', id: 'phoenix' })).toThrow(ArgError);
    expect(() => run(s, 'buyCoinPack', { i: 99 })).toThrow(ArgError);
    expect(() => run(s, 'buyGearPack', { kind: 'bow', id: 'nope' })).toThrow(ArgError);
    expect(() => run(s, 'buyGearPack', { kind: 'bow', id: 'oak', pack: 3 })).toThrow(ArgError);
  });

  it('requestAdTicket opens a ticket; grantAdReward pays only when the ad was confirmed', () => {
    const s = run(null, 'load').state;
    const coins = s.coins;
    const ctx = (ad: { ticketId?: string; earned?: boolean }) => ({ ad });
    const req = runAction(s, 'uid-1', { action: 'requestAdTicket', args: { placement: 'ladder', ref: '1' } }, T, rng(), false, ctx({ ticketId: 'tk1' }));
    expect(req.result).toMatchObject({ ok: true, ticketId: 'tk1' });
    const unconfirmed = runAction(req.state, 'uid-1', { action: 'grantAdReward', args: { placement: 'ladder', ticketId: 'tk1' } }, T, rng(), false, ctx({ earned: false }));
    expect(unconfirmed.result).toMatchObject({ ok: false, pending: true });
    expect(unconfirmed.state.coins).toBe(coins);
    const paid = runAction(req.state, 'uid-1', { action: 'grantAdReward', args: { placement: 'ladder', ticketId: 'tk1' } }, T, rng(), false, ctx({ earned: true }));
    expect(paid.result).toMatchObject({ ok: true, coins: 150 });
    expect(paid.state.coins).toBe(coins + 150);
    expect(paid.adEarnedConsumed).toBe('tk1');
  });

  it('the 12-hour chest is refused as a bad kind', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'claimTimedChest', { kind: 'twelve' })).toThrow(ArgError);
  });

  it('the ad actions refuse bad arguments', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'requestAdTicket', { placement: 'nope', ref: 'x' })).toThrow(ArgError);
    expect(() => run(s, 'requestAdTicket', { placement: 'double' })).toThrow(ArgError);
    expect(() => run(s, 'grantAdReward', { placement: 'double' })).toThrow(ArgError);
  });

  it('redeemPurchase credits once, replays are no-ops, and another account is refused', () => {
    const s = run(null, 'load').state;
    const args = { productId: 'gems_1400', token: 'tok-1' };
    const ok = runAction(s, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: null } });
    expect(ok.result).toMatchObject({ ok: true, grant: { gems: 1400 } });
    expect(ok.state.gems).toBe(s.gems + 1400);
    const doc = ok.purchaseWrites!['tok-1']!;
    expect(doc).toMatchObject({ uid: 'uid-1', productId: 'gems_1400', createdAt: T, voidedAt: null });

    const again = runAction(ok.state, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: doc } });
    expect(again.result).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(again.state.gems).toBe(ok.state.gems);
    expect(again.purchaseWrites).toBeUndefined();

    const other = runAction(ok.state, 'uid-2', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: doc } });
    expect((other.result as { ok: boolean }).ok).toBe(false);
  });

  it('redeemPurchase refuses bad arguments and an unverified call', () => {
    const s = run(null, 'load').state;
    const call = (args: unknown) => runAction(s, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: null } });
    expect(() => call({ productId: 'remove_ads', token: 'x' })).toThrow(ArgError);
    expect(() => call({ productId: 'gems_200', token: '' })).toThrow(ArgError);
    expect(() => runAction(s, 'uid-1', { action: 'redeemPurchase', args: { productId: 'gems_200', token: 'x' } }, T, rng(), false)).toThrow(ArgError);
  });

  it('claimLeaguePrize pays the rank the function read, refuses without it, and a flagged account is paid nothing', () => {
    const s = run(null, 'load').state;
    const week = weekIndex(T) - 1;
    const call = (state: typeof s, ctx: { league?: { week: number; rank: number; wins: number } }) =>
      runAction(state, 'uid-1', { action: 'claimLeaguePrize', args: { week } }, T, rng(), false, ctx);
    expect(call(s, {}).result).toMatchObject({ ok: false, reason: 'You had no ranked wins that week' });
    expect(call(s, { league: { week: week - 1, rank: 1, wins: 9 } }).result).toMatchObject({ ok: false });
    const ok = call(s, { league: { week, rank: 1, wins: 9 } });
    expect(ok.result).toEqual({ ok: true, coins: 5000, rank: 1 });
    expect(ok.state.coins).toBe(s.coins + 5000);
    expect(call(ok.state, { league: { week, rank: 1, wins: 9 } }).result).toMatchObject({ ok: false, reason: 'Already collected' });
    const flagged = { ...s, flag: { until: T + 1000, reason: 'perfect' } };
    expect(call(flagged, { league: { week, rank: 1, wins: 9 } }).result).toMatchObject({ ok: false, reason: 'Prizes are paused for this account' });
    expect(() => runAction(s, 'uid-1', { action: 'claimLeaguePrize', args: { week: 'x' } }, T, rng(), false, {})).toThrow(ArgError);
  });

  it('ackRefund clears the refund notice', () => {
    const s = run(null, 'load').state;
    s.eco.refunds.gems = 80;
    expect(run(s, 'ackRefund').state.eco.refunds.gems).toBe(0);
  });

  it('a gem chest skip no longer exists (halal rule 2)', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'skipChest', { i: 0 })).toThrow(ArgError);
  });

  it('load creates a fresh player', () => {
    const r = run(null, 'load');
    expect(r.state).toMatchObject({ coins: 2000, gems: 20, level: 1, version: 1 });
    expect(r.state.eco.archers.adventurer.owned).toBe(true);
  });

  it('an upgrade spends coins and cards; a refusal changes nothing', () => {
    const s = run(null, 'load').state;
    s.eco.archers.adventurer.cards = 4;
    const ok = run(s, 'upgrade', { id: 'adventurer' });
    expect(ok.result).toMatchObject({ ok: true, level: 2 });
    expect(ok.state.coins).toBe(1500);
    const no = run(ok.state, 'upgrade', { id: 'adventurer' });
    expect((no.result as { ok: boolean }).ok).toBe(false);
    expect(no.state.coins).toBe(1500);
  });

  it('a match without a ticket is stats only, once per matchId', () => {
    const s = run(null, 'load').state;
    const ev = { mode: 'bot', won: true, matchId: 'm-1', scores: [5, 2], headshots: 1, birds: 0 };
    const a = run(s, 'reportMatch', ev);
    const b = run(a.state, 'reportMatch', ev);
    expect(a.state.coins).toBe(s.coins);
    expect(a.state.wins).toBe(1);
    expect(b.state.wins).toBe(1);
  });

  it('reportMatches applies a queue in order and returns one result each', () => {
    const s = run(null, 'load').state;
    const evs = [1, 2, 3].map((n) => ({ mode: 'cpu', won: true, matchId: `q-${n}`, scores: [5, 0], headshots: 0, birds: 0 }));
    const r = run(s, 'reportMatches', { events: evs });
    expect((r.result as unknown[]).length).toBe(3);
    expect(r.state.rewardedMatchIds).toEqual(['q-1', 'q-2', 'q-3']);
    expect(r.state.wins).toBe(3);
  });

  it('timed chests use the server clock', () => {
    const s = run(null, 'load').state;
    const a = run(s, 'claimTimedChest', { kind: 'hourly' });
    expect(a.state.lastHourlyClaim).toBe(T);
    expect((run(a.state, 'claimTimedChest', { kind: 'hourly' }, T + 1000).result as { ok: boolean }).ok).toBe(false);
  });

  it('rejects unknown actions and bad arguments', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'giveMeGems')).toThrow(ArgError);
    expect(() => run(s, 'upgrade', { id: 'dragon' })).toThrow(ArgError);
    expect(() => run(s, 'startChest', { i: 9 })).toThrow(ArgError);
    expect(() => run(s, 'reportMatch', { mode: 'cpu', won: true, matchId: 'x', scores: [99, 0], headshots: 0, birds: 0 })).toThrow(ArgError);
    expect(() => run(s, 'reportMatch', { mode: 'cpu', won: true, scores: [5, 0], headshots: 0, birds: 0 })).toThrow(ArgError);
  });

  it('a transferred economy gets a version past both accounts', () => {
    const guest = { ...run(null, 'load').state, coins: 400, version: 2 };
    const acct = { ...run(null, 'load').state, coins: 9000, version: 7 };
    expect(transferredState(guest, acct)).toMatchObject({ coins: 400, version: 8 });
    expect(transferredState(guest, null).version).toBe(3);
  });

  it('a bot match pays only with a ticket used after the minimum time', () => {
    const s = run(null, 'load').state;
    const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false);
    const id = (t.result as { matchId: string }).matchId;
    const ev = { mode: 'bot', won: true, matchId: id, scores: [5, 0], headshots: 0, birds: 0 };
    const early = runAction(t.state, 'uid-1', { action: 'reportMatch', args: ev }, T + 1000, rng(), false);
    expect(early.result).toMatchObject({ coins: 0, statsOnly: true });
    expect(early.state.wins).toBe(1);
    const t2 = runAction(early.state, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false);
    const id2 = (t2.result as { matchId: string }).matchId;
    const paid = runAction(t2.state, 'uid-1', { action: 'reportMatch', args: { ...ev, matchId: id2 } }, T + MIN_MATCH_MS, rng(), false);
    expect((paid.result as { coins: number }).coins).toBeGreaterThan(0);
  });

  it('a finished bot match is reported for the history rings; practice is not', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const s = run(null, 'load').state;
    const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const { matchId, bot } = t.result as { matchId: string; bot: { name: string } };
    const ev = { mode: 'bot', won: true, matchId, scores: [5, 2], headshots: 1, birds: 0 };
    const out = runAction(t.state, 'uid-1', { action: 'reportMatch', args: ev }, T + MIN_MATCH_MS, rng(), false, { bots });
    const botId = bots.find((b) => b.doc.name === bot.name)!.id;
    expect(out.finished).toEqual([{ botId, won: true, scores: [5, 2], at: T + MIN_MATCH_MS }]);
    expect(out.botResults).toEqual([{ botId, botWon: false, scores: [5, 2] }]);

    const c = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'cpu' } }, T, rng(), false);
    const cid = (c.result as { matchId: string }).matchId;
    const cpu = runAction(c.state, 'uid-1', { action: 'reportMatch', args: { mode: 'cpu', won: true, matchId: cid, scores: [5, 0], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false);
    expect(cpu.finished).toEqual([]);
  });

  it('a settled bot match leaves a record for the admin Games tab, with the bot as the opponent', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const s = run(null, 'load').state;
    const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const { matchId, bot } = t.result as { matchId: string; bot: { name: string } };
    const botId = bots.find((b) => b.doc.name === bot.name)!.id;
    const ev = { mode: 'bot', won: true, matchId, scores: [5, 2], headshots: 1, birds: 0 };
    const out = runAction(t.state, 'uid-1', { action: 'reportMatch', args: ev }, T + MIN_MATCH_MS, rng(), false, { bots });
    const rec = out.matchWrites[botRecordId(matchId)]!;
    expect(rec).toMatchObject({ players: ['uid-1', botId], mode: 'bot', createdAt: T, endedAt: T + MIN_MATCH_MS, winner: 'uid-1', reason: 'score', expireAt: T + MIN_MATCH_MS + MATCH_TTL_MS });
    expect(rec.payouts!['uid-1']).toMatchObject({ verdict: 'payWin', at: T + MIN_MATCH_MS });
    expect(rec.payouts!['uid-1']!.coins).toBeGreaterThan(0);
    expect(rec.reports['uid-1']).toMatchObject({ won: true, scores: [5, 2] });
    expect(Object.keys(out.matchWrites)).toEqual([botRecordId(matchId)]);

    // Leaving the match: the bot is the winner and the reason is abandon.
    const t2 = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const id2 = (t2.result as { matchId: string }).matchId;
    const left = runAction(t2.state, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', won: false, matchId: id2, scores: [1, 3], headshots: 0, birds: 0, abandon: true } }, T + MIN_MATCH_MS, rng(), false, { bots });
    expect(left.matchWrites[botRecordId(id2)]).toMatchObject({ winner: left.matchWrites[botRecordId(id2)]!.players[1], reason: 'abandon' });
    expect(left.matchWrites[botRecordId(id2)]!.payouts!['uid-1']).toMatchObject({ verdict: 'stats', coins: 0 });

    // The same report again finds no ticket: no second record.
    const again = runAction(out.state, 'uid-1', { action: 'reportMatch', args: ev }, T + MIN_MATCH_MS + 1000, rng(), false, { bots });
    expect(again.matchWrites).toEqual({});
  });

  it('practice (cpu) matches leave no record, and a friend duel against a server friend records as a friend duel', () => {
    const s = run(null, 'load').state;
    const c = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'cpu' } }, T, rng(), false);
    const cid = (c.result as { matchId: string }).matchId;
    const cpu = runAction(c.state, 'uid-1', { action: 'reportMatch', args: { mode: 'cpu', won: true, matchId: cid, scores: [5, 0], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false);
    expect(cpu.matchWrites).toEqual({});
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const friendId = bots[0]!.id;
    const st = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot', friendBot: friendId } }, T, rng(), false, { bots, friendBotIds: [friendId] });
    const id = (st.result as { matchId: string }).matchId;
    const out = runAction(st.state, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: id, scores: [5, 1], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false, { bots, friendBotIds: [friendId] });
    expect(out.matchWrites[botRecordId(id)]).toMatchObject({ mode: 'friend', players: ['uid-1', friendId] });
  });

  it('a client cannot reach a bot record: its ids are never loaded or written for an online report or start', () => {
    expect(isBotRecordId('b-abc')).toBe(true);
    expect(isBotRecordId('room-abc')).toBe(false);
    const bad = { 'b-t1': { players: ['uid-1', 'bot-1'], joined: { 'uid-1': T, 'bot-1': T }, reports: {}, mode: 'bot', createdAt: T } as MatchDoc };
    const rep = runAction(null, 'uid-1', { action: 'reportMatch', args: { mode: 'online', won: true, matchId: 'b-t1', scores: [5, 0], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false, { matches: bad });
    expect(rep.matchWrites).toEqual({});
    expect((rep.result as { coins?: number }).coins ?? 0).toBe(0);
    const start = runAction(null, 'uid-1', { action: 'startMatch', args: { mode: 'online', matchId: 'b-t1', opponentUid: 'bot-1' } }, T, rng(), false, { matches: bad });
    expect(start.matchWrites).toEqual({});
  });

  it('a friend bot match needs a friend, pays XP only, and never touches the board or pair counts', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const friendId = bots[0]!.id;
    const s0 = run(null, 'load').state;
    const start = (friendBotIds: string[]) =>
      runAction(s0, 'uid-1', { action: 'startMatch', args: { mode: 'bot', friendBot: friendId } }, T, rng(), false, { bots, friendBotIds });
    expect(() => start([])).toThrow(ArgError); // not a friend
    const s = start([friendId]);
    expect((s.result as { bot: { uid: string } }).bot.uid).toBe(friendId);
    expect(s.state.tickets[0]).toMatchObject({ botId: friendId, friendly: true });
    expect(s.state.recentBots ?? []).not.toContain(friendId); // a friend bot is not a "recent opponent"
    const matchId = (s.result as { matchId: string }).matchId;
    const r = runAction(s.state, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', matchId, won: true, scores: [5, 2], headshots: 1, birds: 0 } }, T + MIN_MATCH_MS, rng(), false, { bots });
    expect((r.result as { coins: number }).coins).toBe(0);
    expect((r.result as { xp: number }).xp).toBeGreaterThan(0);
    expect(r.rankedWins).toBe(0);
    expect(r.state.pairs).toBeUndefined();
    expect(r.botResults).toEqual([{ botId: friendId, botWon: false, scores: [5, 2] }]);
  });

  it('a bot handed out by matchmaking carries its id (for opening its profile)', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const out = runAction(run(null, 'load').state, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const bot = (out.result as { bot: { uid: string; name: string } }).bot;
    expect(bots.find((b) => b.id === bot.uid)?.doc.name).toBe(bot.name);
  });

  it('a bot handed out by matchmaking carries its skill for the game to play it by', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const out = runAction(run(null, 'load').state, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const bot = (out.result as { bot: { uid: string; play: { s: number } } }).bot;
    // The skill it plays by is its form this week, blurred a little so it is not the roster's number (botLife.ts skillOnTheWire).
    const doc = bots.find((b) => b.id === bot.uid)!.doc;
    expect(Math.abs(bot.play.s - effectiveSkill(doc, T))).toBeLessThanOrEqual(0.0201);
    expect(Math.abs(bot.play.s - doc.skill)).toBeLessThanOrEqual(0.07);
  });

  it('online: registered by both, the loser is paid at once and the winner after agreement', () => {
    const now = T + MIN_MATCH_MS;
    const matches: Record<string, MatchDoc | null> = {};
    const call = (uid: string, prev: ReturnType<typeof freshSnapshot> | null, action: string, args: unknown, at = T) => {
      const out = runAction(prev, uid, { action: action as never, args }, at, rng(), false, { matches });
      Object.assign(matches, out.matchWrites);
      return out;
    };
    let A = call('A', null, 'load', undefined).state;
    let B = call('B', null, 'load', undefined).state;
    A = call('A', A, 'startMatch', { mode: 'online', matchId: 'm1', opponentUid: 'B' }).state;
    B = call('B', B, 'startMatch', { mode: 'online', matchId: 'm1', opponentUid: 'A' }).state;
    const win = { mode: 'online', won: true, matchId: 'm1', scores: [5, 2], headshots: 0, birds: 0 };
    const a1 = call('A', A, 'reportMatch', win, now);
    expect(a1.result).toMatchObject({ pending: true, coins: 0 });
    expect(a1.state.pendingWins.length).toBe(1);
    expect(a1.rankedWins).toBe(0); // held, not yet verified
    const b1 = call('B', B, 'reportMatch', { ...win, won: false, scores: [2, 5] }, now);
    expect((b1.result as { coins: number }).coins).toBe(0); // a loss pays no coins (win-only pay, ECONOMY.md §5)
    const a2 = call('A', a1.state, 'reportMatch', win, now); // the device's retry
    expect((a2.result as { coins: number; chest: unknown }).coins).toBeGreaterThan((b1.result as { coins: number }).coins);
    expect(a2.state.pendingWins).toEqual([]);
    expect(a2.state.wins).toBe(1);
    expect(a2.rankedWins).toBe(1);
    expect(b1.rankedWins).toBe(0);
  });

  it('online abandon: a loss with no rewards that concedes the win, whatever the stale scores', () => {
    const now = T + MIN_MATCH_MS;
    const matches: Record<string, MatchDoc | null> = {};
    const call = (uid: string, prev: ReturnType<typeof freshSnapshot> | null, action: string, args: unknown, at = T) => {
      const out = runAction(prev, uid, { action: action as never, args }, at, rng(), false, { matches });
      Object.assign(matches, out.matchWrites);
      return out;
    };
    let A = call('A', null, 'load', undefined).state;
    let B = call('B', null, 'load', undefined).state;
    A = call('A', A, 'startMatch', { mode: 'online', matchId: 'm2', opponentUid: 'B' }).state;
    B = call('B', B, 'startMatch', { mode: 'online', matchId: 'm2', opponentUid: 'A' }).state;
    // A won by forfeit at 2–1; B dropped while it still showed 1–1.
    const a1 = call('A', A, 'reportMatch', { mode: 'online', won: true, matchId: 'm2', scores: [2, 1], headshots: 0, birds: 0 }, now);
    expect(a1.result).toMatchObject({ pending: true });
    const b1 = call('B', B, 'reportMatch', { mode: 'online', won: false, abandon: true, matchId: 'm2', scores: [1, 1], headshots: 0, birds: 0 }, now);
    expect(b1.result).toMatchObject({ coins: 0, xp: 0, statsOnly: true });
    expect(b1.state.losses).toBe(1);
    expect(b1.state.coins).toBe(B.coins);
    const a2 = call('A', a1.state, 'reportMatch', { mode: 'online', won: true, matchId: 'm2', scores: [2, 1], headshots: 0, birds: 0 }, now);
    expect((a2.result as { coins: number }).coins).toBeGreaterThan(0);
    expect(a2.state.wins).toBe(1);
    expect(a2.rankedWins).toBe(1);
  });

  it('online matches log mode, winner, reason and per-player payouts, without changing what is paid', () => {
    const matches: Record<string, MatchDoc | null> = {};
    const call = (uid: string, prev: ReturnType<typeof freshSnapshot> | null, action: string, args: unknown, at = T) => {
      const out = runAction(prev, uid, { action: action as never, args }, at, rng(), false, { matches });
      Object.assign(matches, out.matchWrites);
      return out;
    };
    const now = T + MIN_MATCH_MS;
    let A = call('A', null, 'load', undefined).state;
    let B = call('B', null, 'load', undefined).state;
    A = call('A', A, 'startMatch', { mode: 'online', matchId: 'L1', opponentUid: 'B' }).state;
    B = call('B', B, 'startMatch', { mode: 'online', matchId: 'L1', opponentUid: 'A' }).state;
    expect(matches.L1).toMatchObject({ mode: 'online', createdAt: T, expireAt: T + MATCH_TTL_MS });
    const win = { mode: 'online', won: true, matchId: 'L1', scores: [5, 2], headshots: 0, birds: 0 };
    const a1 = call('A', A, 'reportMatch', win, now);
    expect(matches.L1!.payouts!.A).toMatchObject({ verdict: 'pending', coins: 0 });
    expect(matches.L1!.endedAt).toBeUndefined(); // not decided yet
    const b1 = call('B', B, 'reportMatch', { ...win, won: false, scores: [2, 5] }, now);
    expect(matches.L1).toMatchObject({ winner: 'A', reason: 'score', endedAt: now });
    expect(matches.L1!.payouts!.B).toMatchObject({ verdict: 'payLoss', coins: (b1.result as { coins: number }).coins });
    const a2 = call('A', a1.state, 'reportMatch', win, now);
    expect(matches.L1!.payouts!.A).toMatchObject({ verdict: 'payWin', coins: (a2.result as { coins: number }).coins });
    expect(matches.L1!.winner).toBe('A');
    // A leaver is logged as an abandon; a held win that times out as a forfeit.
    A = call('A', a2.state, 'startMatch', { mode: 'online', matchId: 'L2', opponentUid: 'B' }).state;
    B = call('B', b1.state, 'startMatch', { mode: 'online', matchId: 'L2', opponentUid: 'A' }).state;
    call('B', B, 'reportMatch', { mode: 'online', won: false, abandon: true, matchId: 'L2', scores: [0, 0], headshots: 0, birds: 0 }, now);
    expect(matches.L2).toMatchObject({ winner: 'A', reason: 'abandon' });
    A = call('A', A, 'startMatch', { mode: 'online', matchId: 'L3', opponentUid: 'B' }).state;
    matches.L3 = { ...matches.L3!, joined: { ...matches.L3!.joined, B: T } };
    const held = call('A', A, 'reportMatch', { ...win, matchId: 'L3' }, now);
    call('A', held.state, 'load', undefined, now + PENDING_TIMEOUT_MS + 1);
    expect(matches.L3).toMatchObject({ winner: 'A', reason: 'forfeit' });
    expect(matches.L3!.payouts!.A!.verdict).toBe('payWin');
  });

  it('an abandon claiming a win is refused; a bot abandon is a stats-only loss even with a valid ticket', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'reportMatch', { mode: 'bot', won: true, abandon: true, matchId: 'x', scores: [0, 0], headshots: 0, birds: 0 })).toThrow(ArgError);
    const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false);
    const id = (t.result as { matchId: string }).matchId;
    const r = runAction(t.state, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', won: false, abandon: true, matchId: id, scores: [0, 3], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false);
    expect(r.result).toMatchObject({ coins: 0, xp: 0, statsOnly: true });
    expect(r.state.losses).toBe(1);
    expect(r.state.tickets ?? []).toEqual([]);
  });

  describe('one device per account (newest wins)', () => {
    const on = (prev: ReturnType<typeof freshSnapshot> | null, deviceId: string | undefined, action: string, args?: unknown, now = T) =>
      runAction(prev, 'uid-1', { action: action as never, args, deviceId }, now, rng(), false);

    it('before any claim every device may play (accounts from older builds)', () => {
      const s = on(null, undefined, 'load').state;
      expect(on(s, 'phone', 'claimTimedChest', { kind: 'hourly' }).result).toMatchObject({ ok: true });
    });

    it('a claim takes the account; the other device is refused and changes nothing', () => {
      const s = on(on(null, 'phone', 'load').state, 'phone', 'claimDevice').state;
      expect(s.device).toBe('phone');
      const tablet = on(s, 'tablet', 'claimTimedChest', { kind: 'hourly' });
      expect(tablet.result).toMatchObject({ ok: false, otherDevice: true });
      expect(tablet.state.coins).toBe(s.coins);
      expect(on(s, undefined, 'claimTimedChest', { kind: 'hourly' }).result).toMatchObject({ otherDevice: true });
      expect(on(s, 'phone', 'claimTimedChest', { kind: 'hourly' }).result).toMatchObject({ ok: true });
      // The newest device takes over by claiming; then the phone is the stale one.
      const t = on(s, 'tablet', 'claimDevice').state;
      expect(t.device).toBe('tablet');
      expect(on(t, 'phone', 'load').state.device).toBe('tablet');
    });

    it("a replaced device's match reports count as abandons: a loss, never paid", () => {
      const s = on(on(null, 'phone', 'load').state, 'tablet', 'claimDevice').state;
      const win = { mode: 'cpu', won: true, matchId: 'old-1', scores: [5, 0], headshots: 0, birds: 0 };
      const r = on(s, 'phone', 'reportMatch', win, T + MIN_MATCH_MS);
      expect(r.result).toMatchObject({ coins: 0, xp: 0, statsOnly: true });
      expect(r.state).toMatchObject({ wins: 0, losses: 1, coins: s.coins, device: 'tablet' });
      const q = on(r.state, 'phone', 'reportMatches', { events: [{ ...win, matchId: 'old-2' }] });
      expect(q.state.losses).toBe(2);
    });

    it('a claim needs a device id', () => {
      expect(() => on(null, undefined, 'claimDevice')).toThrow(ArgError);
    });
  });

  it('a held online win that times out ranks when it pays', () => {
    const matches: Record<string, MatchDoc | null> = {};
    const call = (prev: ReturnType<typeof freshSnapshot> | null, action: string, args: unknown, at = T) => {
      const out = runAction(prev, 'A', { action: action as never, args }, at, rng(), false, { matches });
      Object.assign(matches, out.matchWrites);
      return out;
    };
    let A = call(null, 'load', undefined).state;
    A = call(A, 'startMatch', { mode: 'online', matchId: 'm9', opponentUid: 'B' }).state;
    matches.m9 = { ...matches.m9!, joined: { ...matches.m9!.joined, B: T } };
    const held = call(A, 'reportMatch', { mode: 'online', won: true, matchId: 'm9', scores: [5, 2], headshots: 0, birds: 0 }, T + MIN_MATCH_MS);
    expect(held.rankedWins).toBe(0);
    const later = call(held.state, 'load', undefined, T + MIN_MATCH_MS + 10 * 60_000);
    expect(later.state.pendingWins).toEqual([]);
    expect(later.rankedWins).toBe(1);
  });

  it('practice, bot and friend wins never rank', () => {
    const s = run(null, 'load').state;
    for (const mode of ['cpu', 'bot'] as const) {
      const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode } }, T, rng(), false);
      const id = (t.result as { matchId: string }).matchId;
      const out = runAction(t.state, 'uid-1', { action: 'reportMatch', args: { mode, won: true, matchId: id, scores: [5, 0], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, rng(), false);
      // A bot win pays (but doesn't rank without a server bot); practice pays nothing at all.
      expect((out.result as { coins: number }).coins).toBe(mode === 'cpu' ? 0 : 50);
      expect(out.rankedWins).toBe(0);
    }
  });

  it('friendly duel: registered and agreed, the winner gets XP only', () => {
    const now = T + MIN_MATCH_MS;
    const matches: Record<string, MatchDoc | null> = {};
    const call = (uid: string, prev: ReturnType<typeof freshSnapshot> | null, action: string, args: unknown, at = T) => {
      const out = runAction(prev, uid, { action: action as never, args }, at, rng(), false, { matches });
      Object.assign(matches, out.matchWrites);
      return out;
    };
    let A = call('A', null, 'load', undefined).state;
    let B = call('B', null, 'load', undefined).state;
    const unregistered = call('A', A, 'reportMatch', { mode: 'friend', won: true, matchId: 'f0', scores: [5, 1], headshots: 0, birds: 0 }, now);
    expect(unregistered.result).toMatchObject({ statsOnly: true });
    A = call('A', A, 'startMatch', { mode: 'friend', matchId: 'f1', opponentUid: 'B' }).state;
    B = call('B', B, 'startMatch', { mode: 'friend', matchId: 'f1', opponentUid: 'A' }).state;
    const ev = { mode: 'friend', won: true, matchId: 'f1', scores: [5, 1], headshots: 0, birds: 0 };
    const a1 = call('A', A, 'reportMatch', ev, now);
    call('B', B, 'reportMatch', { ...ev, won: false, scores: [1, 5] }, now);
    const a2 = call('A', a1.state, 'reportMatch', ev, now);
    expect(a2.result).toMatchObject({ coins: 0, xp: 100, chest: null });
    expect(a2.state.eco.totals.friendWins).toBe(1);
    expect(a2.rankedWins).toBe(0);
  });

  it('online: an outsider cannot join a match', () => {
    const matches = { m1: { players: ['A', 'B'], joined: { A: T }, reports: {} } as MatchDoc };
    const out = runAction(null, 'C', { action: 'startMatch', args: { mode: 'online', matchId: 'm1', opponentUid: 'A' } }, T, rng(), false, { matches });
    expect(out.result).toMatchObject({ ok: false });
    expect(out.matchWrites).toEqual({});
  });

  it('issueLoadout claims the selected archer at its level', () => {
    const s = run(null, 'load').state;
    s.eco.archers.adventurer.level = 3;
    expect(run(s, 'issueLoadout').result).toMatchObject({ ok: true, claim: { uid: 'uid-1', archer: 'adventurer', level: 3 } });
  });

  it('equipBow / equipArrow: need a use left; unknown ids are bad arguments', () => {
    const s = run(null, 'load').state;
    expect(run(s, 'equipBow', { id: 'falcon' }).result).toMatchObject({ ok: false });
    s.eco.gear.bows.falcon = 3;
    const ok = run(s, 'equipBow', { id: 'falcon' });
    expect(ok.result).toMatchObject({ ok: true });
    expect(ok.state.eco.gear.bow).toBe('falcon');
    expect(() => run(s, 'equipArrow', { id: 'laser' })).toThrow(ArgError);
  });

  it('a bot or public online match uses 1 of each equipped item; practice and friendly duels do not', () => {
    const s = run(null, 'load').state;
    s.eco.gear = { bows: { falcon: 3 }, arrows: { steel: 3 }, bow: 'falcon', arrow: 'steel' };
    const bot = run(s, 'startMatch', { mode: 'bot' }).state;
    expect(bot.eco.gear.bows.falcon).toBe(2);
    expect(bot.eco.gear.arrows.steel).toBe(2);
    expect(run(s, 'startMatch', { mode: 'cpu' }).state.eco.gear.bows.falcon).toBe(3);
    const matches = { m1: null, m2: null };
    const online = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'online', matchId: 'm1', opponentUid: 'B' } }, T, rng(), false, { matches });
    expect(online.state.eco.gear.bows.falcon).toBe(2);
    const friend = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'friend', matchId: 'm2', opponentUid: 'B' } }, T, rng(), false, { matches });
    expect(friend.state.eco.gear.bows.falcon).toBe(3);
  });

  it('issueLoadout carries the gear the next match uses', () => {
    const s = run(null, 'load').state;
    s.eco.gear = { bows: { storm: 1 }, arrows: {}, bow: 'storm', arrow: 'steel' };
    expect(run(s, 'issueLoadout').result).toMatchObject({ claim: { bow: 'storm', arrow: 'wooden' } });
  });

  it('openChallengePack is a server-run random action: refused with no pack, pays one when earned', () => {
    expect(RANDOM_ACTIONS.has('openChallengePack')).toBe(true);
    const s = run(null, 'load').state;
    expect(run(s, 'openChallengePack').result).toMatchObject({ ok: false, reason: 'No pack to open' });
    s.eco.packsReady = 1;
    const r = run(s, 'openChallengePack');
    expect(r.result).toMatchObject({ ok: true });
    expect(r.state.eco.packsReady).toBe(0);
  });

  it('spin and Smash run on the server: once a day, hits checked', () => {
    const s = run(null, 'load').state;
    const a = run(s, 'spin');
    expect(a.result).toMatchObject({ ok: true });
    expect(run(a.state, 'spin').result).toMatchObject({ ok: false });
    const st = run(s, 'startSmash');
    expect(st.result).toMatchObject({ ok: true });
    const h = run(st.state, 'smashHit', undefined, T + 5_000);
    expect(h.result).toMatchObject({ ok: true });
    const c = run(h.state, 'claimSmash', undefined, T + 20_000);
    expect(c.result).toMatchObject({ ok: true });
    expect(run(c.state, 'claimSmash', undefined, T + 21_000).result).toMatchObject({ ok: false });
  });

  it('names the match docs a call needs', () => {
    const s = { ...run(null, 'load').state, pendingWins: [{ matchId: 'p1', at: T, event: {} as never }] };
    expect(matchIdsNeeded(s, { action: 'reportMatch', args: { mode: 'online', matchId: 'm2' } })).toEqual(['p1', 'm2']);
    expect(matchIdsNeeded(s, { action: 'reportMatches', args: { events: [{ mode: 'cpu', matchId: 'x' }, { mode: 'online', matchId: 'm3' }] } })).toEqual(['p1', 'm3']);
    expect(matchIdsNeeded(null, { action: 'startMatch', args: { mode: 'online', matchId: 'm4' } })).toEqual(['m4']);
  });

  it('every write bumps the version', () => {
    const a = run(null, 'load').state;
    expect(run(a, 'selectTour', { i: 0 }).state.version).toBe(a.version + 1);
  });
});

describe('anti-cheat v2 (runAction)', () => {
  const bots: Bot[] = [makeBot(0, T)];
  const startBot = (prev: ReturnType<typeof freshSnapshot> | null, at: number, ctx = {}) =>
    runAction(prev, 'uid-1', { action: 'startMatch', args: { mode: 'bot', rematch: !!prev?.recentBots?.length, nonce: 'n1' } }, at, rng(), false, { bots, ...ctx });
  const reportBot = (prev: ReturnType<typeof freshSnapshot>, id: string, at: number, scores: [number, number] = [5, 2], ctx = {}) =>
    runAction(prev, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', won: scores[0] > scores[1], matchId: id, scores, headshots: 1, birds: 0 } }, at, rng(), false, ctx);

  it('the 4th paid match against the same bot on one day pays XP only', () => {
    let s = run(null, 'load').state;
    const coins: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t0 = T + i * 300_000;
      const st = startBot(i ? s : null, t0);
      const id = (st.result as { matchId: string }).matchId;
      const r = reportBot(st.state, id, t0 + MIN_MATCH_MS + 60_000);
      coins.push((r.result as { coins: number }).coins);
      if (i === 3) expect(r.result).toMatchObject({ limited: 'pair', xp: 100 });
      s = r.state;
    }
    expect(coins).toEqual([50, 50, 50, 0]);
    expect(s.pairs?.n[bots[0]!.id]).toBe(3);
  });

  it('20 straight fast 5-0 bot wins set a 7-day flag; flagged bot matches pay XP only', () => {
    let s = run(null, 'load').state;
    let flagOut: unknown = null;
    for (let i = 0; i < 20; i++) {
      const t0 = T + i * 3_600_000; // an hour apart: never the rate rule
      const st = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot', nonce: 'n' } }, t0, rng(), false); // no server bot: no pair id
      const id = (st.result as { matchId: string }).matchId;
      const r = reportBot(st.state, id, t0 + MIN_MATCH_MS + 5_000, [5, 0]);
      if (r.newFlag) flagOut = r.newFlag;
      s = r.state;
    }
    expect(flagOut).toMatchObject({ reason: 'perfect' });
    expect(s.flag?.reason).toBe('perfect');
    const t0 = T + 21 * 3_600_000;
    const st = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot', nonce: 'n' } }, t0, rng(), false);
    const r = reportBot(st.state, (st.result as { matchId: string }).matchId, t0 + MIN_MATCH_MS + 60_000);
    expect(r.result).toMatchObject({ coins: 0, limited: 'flag' });
    // detect: 'log' records but doesn't cut pay
    const st2 = runAction(r.state, 'uid-1', { action: 'startMatch', args: { mode: 'bot', nonce: 'n' } }, t0 + 600_000, rng(), false);
    const r2 = reportBot(st2.state, (st2.result as { matchId: string }).matchId, t0 + 600_000 + MIN_MATCH_MS + 60_000, [5, 2], { config: { integrity: 'log', detect: 'log', pairLimit: 3 } });
    expect((r2.result as { coins: number }).coins).toBe(50);
  });

  it('a deleted flags/{uid} clears the flag on the next call', () => {
    const s = { ...run(null, 'load').state, flag: { until: T + 86_400_000, reason: 'perfect' } };
    const out = runAction(s, 'uid-1', { action: 'load' }, T, rng(), false, { flagCleared: true });
    expect(out.state.flag).toBeUndefined();
  });

  it('integrity: logged on the ticket; enforce cuts a non-ok match to XP only', () => {
    const s = run(null, 'load').state;
    const st = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot', nonce: 'n' } }, T, rng(), false, { integrity: { verdict: 'fail', reason: 'app' } });
    expect(st.state.tickets.at(-1)?.integrity).toBe('fail');
    const id = (st.result as { matchId: string }).matchId;
    const logged = reportBot(st.state, id, T + MIN_MATCH_MS + 1000);
    expect((logged.result as { coins: number }).coins).toBe(50); // 'log' mode pays
    const st2 = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'bot', nonce: 'n' } }, T, rng(), false, { integrity: { verdict: 'missing', reason: 'none' } });
    const enforced = reportBot(st2.state, (st2.result as { matchId: string }).matchId, T + MIN_MATCH_MS + 1000, [5, 2], { config: { integrity: 'enforce', detect: 'enforce', pairLimit: 3 } });
    expect(enforced.result).toMatchObject({ coins: 0, limited: 'integrity' });
  });

  it('matchKeyOf: online uses the match id, bot the nonce', () => {
    expect(matchKeyOf({ action: 'startMatch', args: { mode: 'online', matchId: 'm1', opponentUid: 'x' } })).toBe('m1');
    expect(matchKeyOf({ action: 'startMatch', args: { mode: 'bot', nonce: 'abc' } })).toBe('abc');
    expect(matchKeyOf({ action: 'load' })).toBeNull();
  });
});
