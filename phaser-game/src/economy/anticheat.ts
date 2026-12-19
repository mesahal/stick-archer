import type { MatchEvent } from './economy';

/** Rules that bound what a modified client can earn (docs/superpowers/specs/2026-11-28-anti-cheat-design.md). Pure. */
export const MIN_MATCH_MS = 20_000; // 5 rounds × the 1.6 s round lead + arrow flight
export const TICKET_TTL_MS = 30 * 60_000;
export const MAX_OPEN_TICKETS = 3;
export const PENDING_TIMEOUT_MS = 5 * 60_000;

import type { IntegrityVerdict } from './guard';

export interface Ticket {
  id: string;
  mode: 'cpu' | 'bot';
  issuedAt: number;
  /** Bot matches against a server bot: which one (its record takes the result). */
  botId?: string;
  /** A challenge to a friend the server plays: pays XP only, counts for nothing else. */
  friendly?: true;
  /** Play Integrity verdict for this match's start (anti-cheat v2); absent on old tickets. */
  integrity?: IntegrityVerdict;
}

export interface MatchReport {
  won: boolean;
  /** [reporter, opponent] */
  scores: [number, number];
  headshots: number;
  birds: number;
  at: number;
  /** The reporter left the match: they concede, so the scores they last saw don't have to match. */
  conceded?: true;
}

/** `matches/{matchId}` — server-only. */
export interface MatchDoc {
  players: [string, string];
  /** uid → when that player registered. */
  joined: Record<string, number>;
  reports: Record<string, MatchReport>;
  // Logging only (admin panel): never read by the referee, absent on matches registered before they were added.
  /** 'bot' = a match against a server bot (written by the server at settlement; the referee never reads it). */
  mode?: 'online' | 'friend' | 'bot';
  createdAt?: number;
  endedAt?: number;
  /** The player who won; null = disputed or unverified; absent = not decided yet. */
  winner?: string | null;
  /** score = a normal result; abandon = the loser left or dropped; forfeit = the opponent never reported and the held win paid on timeout. */
  reason?: MatchReason;
  /** uid → what that player's report paid. */
  payouts?: Record<string, MatchPayout>;
  /** ms; the function stores it as a Firestore Timestamp so a TTL policy on `expireAt` deletes the doc. */
  expireAt?: number;
}

export type MatchReason = 'score' | 'forfeit' | 'abandon';
export interface MatchPayout { verdict: Verdict; coins: number; xp: number; at: number }
export const MATCH_TTL_MS = 90 * 86_400_000;

export interface PendingWin {
  matchId: string;
  event: MatchEvent;
  at: number;
}

export type Verdict = 'stats' | 'payLoss' | 'payWin' | 'pending';

const live = (t: Ticket, now: number) => now - t.issuedAt <= TICKET_TTL_MS;

export function issueTicket(tickets: Ticket[], mode: Ticket['mode'], id: string, now: number, botId?: string, integrity?: IntegrityVerdict, friendly?: boolean): Ticket[] {
  return [...tickets.filter((t) => live(t, now)), { id, mode, issuedAt: now, ...(botId ? { botId } : {}), ...(integrity ? { integrity } : {}), ...(friendly ? { friendly: true as const } : {}) }].slice(-MAX_OPEN_TICKETS);
}

/** Closes the ticket for this match; 'pay' only if it was open, the right mode, and the match was long enough. */
export function takeTicket(tickets: Ticket[], matchId: string | undefined, mode: string, now: number): { tickets: Ticket[]; verdict: 'pay' | 'stats' } {
  const t = tickets.find((x) => x.id === matchId);
  const rest = tickets.filter((x) => x !== t && live(x, now));
  const ok = !!t && t.mode === mode && now - t.issuedAt >= MIN_MATCH_MS && live(t, now);
  return { tickets: rest, verdict: ok ? 'pay' : 'stats' };
}

/** A player registers an online match. null = they aren't one of its players. */
export function registerOnline(doc: MatchDoc | null, me: string, opponent: string, now: number, mode?: 'online' | 'friend'): MatchDoc | null {
  if (!doc) return { players: [me, opponent], joined: { [me]: now }, reports: {}, ...(mode ? { mode } : {}), createdAt: now, expireAt: now + MATCH_TTL_MS };
  if (!doc.players.includes(me)) return null;
  return { ...doc, joined: { ...doc.joined, [me]: doc.joined[me] ?? now } };
}

const other = (doc: MatchDoc, me: string) => (doc.players[0] === me ? doc.players[1] : doc.players[0]);
const agree = (mine: MatchReport, theirs: MatchReport) =>
  !theirs.won && (theirs.conceded === true || (mine.scores[0] === theirs.scores[1] && mine.scores[1] === theirs.scores[0]));

/** Records my report (the first one sticks) and decides what it pays. */
export function judgeOnline(doc: MatchDoc | null, me: string, report: MatchReport, now: number): { doc: MatchDoc | null; verdict: Verdict } {
  if (!doc || !doc.players.includes(me)) return { doc, verdict: 'stats' };
  const opp = other(doc, me);
  const a = doc.joined[me];
  const b = doc.joined[opp];
  if (a === undefined || b === undefined || now - Math.max(a, b) < MIN_MATCH_MS) {
    // Too short to pay — but a leaver's concession is still recorded, so the opponent's win can
    // settle as soon as they report instead of waiting out the pending timeout (QA B9).
    if (report.conceded && b !== undefined && a !== undefined && !doc.reports[me]) {
      return { doc: { ...doc, reports: { ...doc.reports, [me]: report } }, verdict: 'stats' };
    }
    return { doc, verdict: 'stats' };
  }
  const next: MatchDoc = doc.reports[me] ? doc : { ...doc, reports: { ...doc.reports, [me]: report } };
  const mine = next.reports[me]!;
  if (!mine.won) return { doc: next, verdict: 'payLoss' };
  const theirs = next.reports[opp];
  if (!theirs) return { doc: next, verdict: 'pending' };
  return { doc: next, verdict: agree(mine, theirs) ? 'payWin' : 'payLoss' };
}

/**
 * Adds the outcome of `me`'s report to the match record (logging only). The first decided outcome
 * sets endedAt/winner/reason; a disputed one (winner null) can still be resolved by the other report.
 */
export function recordOutcome(
  doc: MatchDoc,
  me: string,
  o: { verdict: Verdict; coins: number; xp: number; won: boolean; abandon?: boolean; timedOut?: boolean; mode?: 'online' | 'friend' },
  now: number,
): MatchDoc {
  const opp = other(doc, me);
  const next: MatchDoc = { ...doc, ...(o.mode && !doc.mode ? { mode: o.mode } : {}), payouts: { ...doc.payouts, [me]: { verdict: o.verdict, coins: o.coins, xp: o.xp, at: now } } };
  if (o.verdict === 'pending') return next;
  let winner: string | null;
  let reason: MatchReason = 'score';
  if (o.verdict === 'payWin') {
    winner = me;
    if (o.timedOut) reason = 'forfeit';
  } else {
    winner = o.won ? null : opp;
    if (o.abandon) reason = 'abandon';
  }
  if (doc.endedAt !== undefined && doc.winner !== null && doc.winner !== undefined) return next;
  if (doc.endedAt !== undefined && winner === null) return next;
  return { ...next, endedAt: doc.endedAt ?? now, winner, reason };
}

/** At the start of every call: does a held win pay yet? 'drop' = the match doc is gone. */
export function settlePending(p: PendingWin, doc: MatchDoc | null, me: string, now: number): 'payWin' | 'payLoss' | 'wait' | 'drop' {
  if (!doc) return 'drop';
  const mine = doc.reports[me];
  const theirs = doc.reports[other(doc, me)];
  if (mine && theirs) return agree(mine, theirs) ? 'payWin' : 'payLoss';
  return now - p.at >= PENDING_TIMEOUT_MS ? 'payWin' : 'wait';
}
