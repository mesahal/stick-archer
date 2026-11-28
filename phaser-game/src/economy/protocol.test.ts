import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import { MatchDoc, MIN_MATCH_MS } from './anticheat';
import { ArgError, matchIdsNeeded, runAction, transferredState } from './protocol';
import { freshSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 3_600_000;
const rng = () => makeRng(3);
const run = (prev: ReturnType<typeof freshSnapshot> | null, action: string, args?: unknown, now = T) =>
  runAction(prev, 'uid-1', { action: action as never, args }, now, rng(), false);

describe('runAction (server economy)', () => {
  it('load creates a fresh player', () => {
    const r = run(null, 'load');
    expect(r.state).toMatchObject({ coins: 250, gems: 5, level: 1, version: 1 });
    expect(r.state.eco.archers.adventurer.owned).toBe(true);
  });

  it('an upgrade spends coins and cards; a refusal changes nothing', () => {
    const s = run(null, 'load').state;
    s.eco.archers.adventurer.cards = 2;
    const ok = run(s, 'upgrade', { id: 'adventurer' });
    expect(ok.result).toMatchObject({ ok: true, level: 2 });
    expect(ok.state.coins).toBe(150);
    const no = run(ok.state, 'upgrade', { id: 'adventurer' });
    expect((no.result as { ok: boolean }).ok).toBe(false);
    expect(no.state.coins).toBe(150);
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

  it('practice pays only with a ticket used after the minimum time', () => {
    const s = run(null, 'load').state;
    const t = runAction(s, 'uid-1', { action: 'startMatch', args: { mode: 'cpu' } }, T, rng(), false);
    const id = (t.result as { matchId: string }).matchId;
    const ev = { mode: 'cpu', won: true, matchId: id, scores: [5, 0], headshots: 0, birds: 0 };
    const early = runAction(t.state, 'uid-1', { action: 'reportMatch', args: ev }, T + 1000, rng(), false);
    expect(early.result).toMatchObject({ coins: 0, statsOnly: true });
    expect(early.state.wins).toBe(1);
    const t2 = runAction(early.state, 'uid-1', { action: 'startMatch', args: { mode: 'cpu' } }, T, rng(), false);
    const id2 = (t2.result as { matchId: string }).matchId;
    const paid = runAction(t2.state, 'uid-1', { action: 'reportMatch', args: { ...ev, matchId: id2 } }, T + MIN_MATCH_MS, rng(), false);
    expect((paid.result as { coins: number }).coins).toBeGreaterThan(0);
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
    expect((b1.result as { coins: number }).coins).toBeGreaterThan(0);
    const a2 = call('A', a1.state, 'reportMatch', win, now); // the device's retry
    expect((a2.result as { coins: number; chest: unknown }).coins).toBeGreaterThan((b1.result as { coins: number }).coins);
    expect(a2.state.pendingWins).toEqual([]);
    expect(a2.state.wins).toBe(1);
    expect(a2.rankedWins).toBe(1);
    expect(b1.rankedWins).toBe(0);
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
      expect((out.result as { coins: number }).coins).toBeGreaterThan(0);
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
