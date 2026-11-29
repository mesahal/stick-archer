import { describe, expect, it } from 'vitest';
import { issueTicket, judgeOnline, MatchDoc, MIN_MATCH_MS, PENDING_TIMEOUT_MS, registerOnline, settlePending, takeTicket, TICKET_TTL_MS } from './anticheat';

const T = 1_000_000;
const rep = (won: boolean, scores: [number, number], at = T + MIN_MATCH_MS) => ({ won, scores, headshots: 0, birds: 0, at });

describe('match tickets', () => {
  it('pays once, after the minimum time, before expiry', () => {
    let t = issueTicket([], 'bot', 'a', T);
    expect(takeTicket(t, 'a', 'bot', T + 1000).verdict).toBe('stats'); // too fast
    t = issueTicket([], 'bot', 'a', T);
    const ok = takeTicket(t, 'a', 'bot', T + MIN_MATCH_MS);
    expect(ok.verdict).toBe('pay');
    expect(takeTicket(ok.tickets, 'a', 'bot', T + MIN_MATCH_MS).verdict).toBe('stats'); // used
    expect(takeTicket(issueTicket([], 'bot', 'b', T), 'b', 'bot', T + TICKET_TTL_MS + 1).verdict).toBe('stats');
    expect(takeTicket(issueTicket([], 'cpu', 'c', T), 'c', 'bot', T + MIN_MATCH_MS).verdict).toBe('stats'); // wrong mode
    expect(takeTicket([], 'nope', 'cpu', T).verdict).toBe('stats');
  });

  it('keeps at most 3 open tickets and drops expired ones', () => {
    let t = issueTicket([], 'cpu', 'old', T - TICKET_TTL_MS - 1);
    for (const id of ['a', 'b', 'c', 'd']) t = issueTicket(t, 'cpu', id, T);
    expect(t.map((x) => x.id)).toEqual(['b', 'c', 'd']);
  });
});

describe('online reports', () => {
  const both = () => registerOnline(registerOnline(null, 'A', 'B', T)!, 'B', 'A', T)!;

  it('registration: outsiders are refused, the first join time is kept', () => {
    const d = registerOnline(null, 'A', 'B', T)!;
    expect(registerOnline(d, 'C', 'A', T)).toBeNull();
    expect(registerOnline(registerOnline(d, 'B', 'A', T + 5)!, 'B', 'A', T + 99)!.joined.B).toBe(T + 5);
  });

  it('stats only unless both joined and the minimum time passed', () => {
    expect(judgeOnline(registerOnline(null, 'A', 'B', T), 'A', rep(true, [5, 1]), T + MIN_MATCH_MS).verdict).toBe('stats');
    expect(judgeOnline(both(), 'A', rep(true, [5, 1]), T + 1000).verdict).toBe('stats');
    expect(judgeOnline(null, 'A', rep(true, [5, 1]), T + MIN_MATCH_MS).verdict).toBe('stats');
  });

  it('a loss pays at once; a win waits for an agreeing report', () => {
    const now = T + MIN_MATCH_MS;
    const a = judgeOnline(both(), 'A', rep(true, [5, 1]), now);
    expect(a.verdict).toBe('pending');
    const b = judgeOnline(a.doc, 'B', rep(false, [1, 5]), now);
    expect(b.verdict).toBe('payLoss');
    expect(judgeOnline(b.doc, 'A', rep(true, [5, 1]), now).verdict).toBe('payWin'); // the resend
  });

  it('a leaver conceding in the first 20 s is recorded (not paid), so the winner settles at once (QA B9)', () => {
    const early = judgeOnline(both(), 'B', { ...rep(false, [0, 1], T + 5_000), conceded: true }, T + 5_000);
    expect(early.verdict).toBe('stats'); // the leaver gets nothing
    expect(early.doc?.reports.B?.conceded).toBe(true);
    expect(judgeOnline(early.doc, 'A', rep(true, [1, 0]), T + MIN_MATCH_MS).verdict).toBe('payWin');
    // an early plain report is still not stored
    expect(judgeOnline(both(), 'B', rep(false, [0, 1], T + 5_000), T + 5_000).doc?.reports.B).toBeUndefined();
  });

  it('two winners: neither win pays', () => {
    const now = T + MIN_MATCH_MS;
    const a = judgeOnline(both(), 'A', rep(true, [5, 1]), now);
    expect(judgeOnline(a.doc, 'B', rep(true, [5, 1]), now).verdict).toBe('payLoss');
    expect(settlePending({ matchId: 'm', at: now, event: {} as never }, judgeOnline(a.doc, 'B', rep(true, [5, 1]), now).doc, 'A', now)).toBe('payLoss');
  });

  it('a pending win settles on the opponent report or after the timeout', () => {
    const now = T + MIN_MATCH_MS;
    const a = judgeOnline(both(), 'A', rep(true, [5, 1]), now);
    const p = { matchId: 'm', at: now, event: {} as never };
    expect(settlePending(p, a.doc, 'A', now + 1000)).toBe('wait');
    expect(settlePending(p, a.doc, 'A', now + PENDING_TIMEOUT_MS)).toBe('payWin');
    expect(settlePending(p, judgeOnline(a.doc, 'B', rep(false, [1, 5]), now).doc, 'A', now)).toBe('payWin');
    expect(settlePending(p, null, 'A', now)).toBe('drop');
  });

  it('the stored report wins over a changed resend', () => {
    const now = T + MIN_MATCH_MS;
    const a = judgeOnline(both(), 'A', rep(false, [1, 5]), now);
    expect(judgeOnline(a.doc, 'A', rep(true, [5, 1]), now).verdict).toBe('payLoss');
  });
});

const _typecheck: MatchDoc | null = null;
void _typecheck;
