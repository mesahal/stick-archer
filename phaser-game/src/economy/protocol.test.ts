import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import { ArgError, runAction, transferredState } from './protocol';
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

  it('a match pays once per matchId', () => {
    const s = run(null, 'load').state;
    const ev = { mode: 'bot', won: true, matchId: 'm-1', scores: [5, 2], headshots: 1, birds: 0 };
    const a = run(s, 'reportMatch', ev);
    const b = run(a.state, 'reportMatch', ev);
    expect(a.state.coins).toBeGreaterThan(s.coins);
    expect(b.state.coins).toBe(a.state.coins);
  });

  it('reportMatches applies a queue in order and returns one reward each', () => {
    const s = run(null, 'load').state;
    const evs = [1, 2, 3].map((n) => ({ mode: 'cpu', won: true, matchId: `q-${n}`, scores: [5, 0], headshots: 0, birds: 0 }));
    const r = run(s, 'reportMatches', { events: evs });
    expect((r.result as unknown[]).length).toBe(3);
    expect(r.state.rewardedMatchIds).toEqual(['q-1', 'q-2', 'q-3']);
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

  it('every write bumps the version', () => {
    const a = run(null, 'load').state;
    expect(run(a, 'selectTour', { i: 0 }).state.version).toBe(a.version + 1);
  });
});
