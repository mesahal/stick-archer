# Anti-cheat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bound what a modified client can earn: rewards need a server match ticket, online duels need both players' reports to agree, and archer levels in online duels come from server-signed loadouts.

**Architecture:** New pure modules `anticheat.ts` (ticket and report rules) and `loadout.ts` (ECDSA sign/verify, Web Crypto) in `phaser-game/src/economy/`. `runAction` gains a context with the `matches/*` docs the call needs and returns the docs to write; `functions/src/index.ts` reads/writes them in the same transaction and signs loadouts. The device facade gets `startMatch` / `issueLoadout` and retries pending wins.

**Tech Stack:** TypeScript 5.6, Vitest 2.1, Web Crypto (ECDSA P-256), firebase-functions 7 (`defineSecret`), Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-28-anti-cheat-design.md`

## Global Constraints

- `MIN_MATCH_MS = 20_000`, `TICKET_TTL_MS = 30 * 60_000`, `MAX_OPEN_TICKETS = 3`, `PENDING_TIMEOUT_MS = 5 * 60_000`, loadout expiry 10 min.
- A report without a valid ticket is stats only: `wins`/`losses` change, nothing else.
- Offline matches pay nothing; strip text "Offline — no rewards, result recorded".
- `matches/{id}` and `transfers/{id}`: no client access. `economy/{uid}`: owner read/delete only.
- Without a Firebase config the game behaves exactly as today.
- No `PROTOCOL_VERSION` bump (`loadout` is an optional field).
- Every task ends with `npm run typecheck` and `npm test` passing in `phaser-game/`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Loadout signing (`loadout.ts`)

**Files:** Create `phaser-game/src/economy/loadout.ts`, `phaser-game/src/economy/loadout.test.ts`

**Interfaces — Produces:** `LoadoutClaim { uid; archer: ArcherId; level; exp }`, `signLoadout(claim, privateJwk): Promise<string>`, `verifyLoadout(token, publicJwk, expect: { uid; archer }, now): Promise<LoadoutClaim | null>`, `generateLoadoutKeys(): Promise<{ privateJwk; publicJwk }>`, `LOADOUT_TTL_MS`.

- [ ] **Step 1: Failing test** — `loadout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { generateLoadoutKeys, signLoadout, verifyLoadout } from './loadout';

describe('signed loadouts', () => {
  it('a signed token verifies; tampering, wrong player or expiry fail', async () => {
    const { privateJwk, publicJwk } = await generateLoadoutKeys();
    const claim = { uid: 'u1', archer: 'ranger' as const, level: 4, exp: 1000 };
    const token = await signLoadout(claim, privateJwk);
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toEqual(claim);
    expect(await verifyLoadout(token, publicJwk, { uid: 'u2', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'knight' }, 999)).toBeNull();
    expect(await verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'ranger' }, 1000)).toBeNull();
    const forged = btoa(JSON.stringify({ ...claim, level: 10 })).replace(/=+$/, '') + '.' + token.split('.')[1];
    expect(await verifyLoadout(forged, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    expect(await verifyLoadout(undefined, publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
    const other = await generateLoadoutKeys();
    expect(await verifyLoadout(token, other.publicJwk, { uid: 'u1', archer: 'ranger' }, 999)).toBeNull();
  });
});
```

- [ ] **Step 2:** `npx vitest run src/economy/loadout.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement** — `loadout.ts`:

```ts
import { ArcherId, ARCHER_IDS, MAX_ARCHER_LEVEL } from './data';

/**
 * Server-signed archer loadouts for online duels (docs/superpowers/specs/2026-11-28-anti-cheat-design.md §4).
 * Pure Web Crypto (ECDSA P-256 / SHA-256): the same code runs in the Cloud Function and the browser.
 */
export interface LoadoutClaim {
  uid: string;
  archer: ArcherId;
  level: number;
  /** Epoch ms after which the token is refused. */
  exp: number;
}

export const LOADOUT_TTL_MS = 10 * 60_000;

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function generateLoadoutKeys(): Promise<{ privateJwk: JsonWebKey; publicJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  return {
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey),
  };
}

export async function signLoadout(claim: LoadoutClaim, privateJwk: JsonWebKey): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
  const body = b64url(enc.encode(JSON.stringify(claim)));
  const sig = new Uint8Array(await crypto.subtle.sign(SIG, key, enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** The claim if the token is genuine, for this player and archer, and not expired; else null. */
export async function verifyLoadout(
  token: unknown,
  publicJwk: JsonWebKey,
  expect: { uid: string; archer: string },
  now: number,
): Promise<LoadoutClaim | null> {
  if (typeof token !== 'string' || token.length > 1000) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const key = await crypto.subtle.importKey('jwk', publicJwk, ALG, false, ['verify']);
    if (!(await crypto.subtle.verify(SIG, key, unb64url(parts[1]), enc.encode(parts[0])))) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64url(parts[0]))) as LoadoutClaim;
    const sane = ARCHER_IDS.includes(c.archer) && Number.isInteger(c.level) && c.level >= 1 && c.level <= MAX_ARCHER_LEVEL;
    if (!sane || c.uid !== expect.uid || c.archer !== expect.archer || !(c.exp > now)) return null;
    return c;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4:** test → PASS; `npm run typecheck && npm test` → pass.
- [ ] **Step 5: Commit** — `git add phaser-game/src/economy/loadout.ts phaser-game/src/economy/loadout.test.ts` · "Add server-signed archer loadouts (ECDSA, Web Crypto)".

---

### Task 2: Ticket and report rules (`anticheat.ts`)

**Files:** Create `phaser-game/src/economy/anticheat.ts`, `phaser-game/src/economy/anticheat.test.ts`

**Interfaces — Produces:** constants from Global Constraints; types `Ticket`, `MatchReport`, `MatchDoc`, `PendingWin`, `Verdict = 'stats' | 'payLoss' | 'payWin' | 'pending'`; functions `issueTicket`, `takeTicket`, `registerOnline`, `judgeOnline`, `settlePending`.

- [ ] **Step 1: Failing tests** — `anticheat.test.ts`:

```ts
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
```

- [ ] **Step 2:** `npx vitest run src/economy/anticheat.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement** — `anticheat.ts`:

```ts
import type { MatchEvent } from './economy';

/** Rules that bound what a modified client can earn (docs/superpowers/specs/2026-11-28-anti-cheat-design.md). Pure. */
export const MIN_MATCH_MS = 20_000; // 5 rounds × the 1.6 s round lead + arrow flight
export const TICKET_TTL_MS = 30 * 60_000;
export const MAX_OPEN_TICKETS = 3;
export const PENDING_TIMEOUT_MS = 5 * 60_000;

export interface Ticket {
  id: string;
  mode: 'cpu' | 'bot';
  issuedAt: number;
}

export interface MatchReport {
  won: boolean;
  /** [reporter, opponent] */
  scores: [number, number];
  headshots: number;
  birds: number;
  at: number;
}

/** `matches/{matchId}` — server-only. */
export interface MatchDoc {
  players: [string, string];
  /** uid → when that player registered. */
  joined: Record<string, number>;
  reports: Record<string, MatchReport>;
}

export interface PendingWin {
  matchId: string;
  event: MatchEvent;
  at: number;
}

export type Verdict = 'stats' | 'payLoss' | 'payWin' | 'pending';

const live = (t: Ticket, now: number) => now - t.issuedAt <= TICKET_TTL_MS;

export function issueTicket(tickets: Ticket[], mode: Ticket['mode'], id: string, now: number): Ticket[] {
  return [...tickets.filter((t) => live(t, now)), { id, mode, issuedAt: now }].slice(-MAX_OPEN_TICKETS);
}

/** Closes the ticket for this match; 'pay' only if it was open, the right mode, and the match was long enough. */
export function takeTicket(tickets: Ticket[], matchId: string | undefined, mode: string, now: number): { tickets: Ticket[]; verdict: 'pay' | 'stats' } {
  const t = tickets.find((x) => x.id === matchId);
  const rest = tickets.filter((x) => x !== t && live(x, now));
  const ok = !!t && t.mode === mode && now - t.issuedAt >= MIN_MATCH_MS && live(t, now);
  return { tickets: rest, verdict: ok ? 'pay' : 'stats' };
}

/** A player registers an online match. null = they aren't one of its players. */
export function registerOnline(doc: MatchDoc | null, me: string, opponent: string, now: number): MatchDoc | null {
  if (!doc) return { players: [me, opponent], joined: { [me]: now }, reports: {} };
  if (!doc.players.includes(me)) return null;
  return { ...doc, joined: { ...doc.joined, [me]: doc.joined[me] ?? now } };
}

const other = (doc: MatchDoc, me: string) => (doc.players[0] === me ? doc.players[1] : doc.players[0]);
const agree = (mine: MatchReport, theirs: MatchReport) =>
  !theirs.won && mine.scores[0] === theirs.scores[1] && mine.scores[1] === theirs.scores[0];

/** Records my report (the first one sticks) and decides what it pays. */
export function judgeOnline(doc: MatchDoc | null, me: string, report: MatchReport, now: number): { doc: MatchDoc | null; verdict: Verdict } {
  if (!doc || !doc.players.includes(me)) return { doc, verdict: 'stats' };
  const opp = other(doc, me);
  const a = doc.joined[me];
  const b = doc.joined[opp];
  if (a === undefined || b === undefined || now - Math.max(a, b) < MIN_MATCH_MS) return { doc, verdict: 'stats' };
  const next: MatchDoc = doc.reports[me] ? doc : { ...doc, reports: { ...doc.reports, [me]: report } };
  const mine = next.reports[me]!;
  if (!mine.won) return { doc: next, verdict: 'payLoss' };
  const theirs = next.reports[opp];
  if (!theirs) return { doc: next, verdict: 'pending' };
  return { doc: next, verdict: agree(mine, theirs) ? 'payWin' : 'payLoss' };
}

/** At the start of every call: does a held win pay yet? 'drop' = the match doc is gone. */
export function settlePending(p: PendingWin, doc: MatchDoc | null, me: string, now: number): 'payWin' | 'payLoss' | 'wait' | 'drop' {
  if (!doc) return 'drop';
  const mine = doc.reports[me];
  const theirs = doc.reports[other(doc, me)];
  if (mine && theirs) return agree(mine, theirs) ? 'payWin' : 'payLoss';
  return now - p.at >= PENDING_TIMEOUT_MS ? 'payWin' : 'wait';
}
```

- [ ] **Step 4:** test → PASS (8); typecheck + all tests → pass.
- [ ] **Step 5: Commit** — the two files · "Add match ticket and online report rules".

---

### Task 3: Server logic — `runAction` with tickets, matches, loadout claims

**Files:** Modify `phaser-game/src/economy/economy.ts`, `snapshot.ts`, `protocol.ts`, `protocol.test.ts`; `phaser-game/src/account/account.test.ts` (fake server passes `ctx`).

**Interfaces:**
- `MatchReward` gains `statsOnly?: boolean; pending?: boolean`.
- `Economy.recordResult(matchId: string | undefined, won: boolean): MatchReward` — dedupes on `rewardedMatchIds`, bumps `wins`/`losses` only, returns zero reward with `statsOnly: true`.
- `EcoSnapshot` gains `tickets: Ticket[]` and `pendingWins: PendingWin[]` (default `[]` for old docs).
- `EcoAction` gains `'startMatch' | 'issueLoadout'`.
- `interface ActionContext { matches?: Record<string, MatchDoc | null> }`
- `interface RunOutput extends EcoResponse { matchWrites: Record<string, MatchDoc> }`
- `runAction(prev, uid, req, now, rng, linked, ctx: ActionContext = {}): RunOutput`
- `matchIdsNeeded(prev: EcoSnapshot | null, req: EcoRequest): string[]` — the `matches/*` docs the server must read first.
- `issueLoadout` result: `{ ok: true, claim: LoadoutClaim }` (the function swaps it for a signed `{ ok: true, token }`).

- [ ] **Step 1: Failing tests** — add to `protocol.test.ts` (inside the `describe`), importing `MIN_MATCH_MS`, `MatchDoc` from `./anticheat`:

```ts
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
    const b1 = call('B', B, 'reportMatch', { ...win, won: false, scores: [2, 5] }, now);
    expect((b1.result as { coins: number }).coins).toBeGreaterThan(0);
    const a2 = call('A', a1.state, 'reportMatch', win, now); // the device's retry
    expect((a2.result as { coins: number; chest: unknown }).coins).toBeGreaterThan((b1.result as { coins: number }).coins);
    expect(a2.state.pendingWins).toEqual([]);
    expect(a2.state.wins).toBe(1);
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
```

Also update the two existing tests that pay without a ticket — `'a match pays once per matchId'` and `'reportMatches applies a queue in order…'` — to assert the new rule: a report without a ticket is stats only:

```ts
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
```

Import `matchIdsNeeded` from `./protocol`.

- [ ] **Step 2:** `npx vitest run src/economy/protocol.test.ts` → FAIL.

- [ ] **Step 3: `economy.ts`.** Add to `MatchReward`:

```ts
  /** No valid ticket (offline, too fast, reused): only the win/loss record changed. */
  statsOnly?: boolean;
  /** Online win waiting for the opponent's report. */
  pending?: boolean;
```

Add after `reportMatch`:

```ts
  /** Stats-only result: the win/loss record, nothing that pays (anti-cheat spec §2). */
  recordResult(matchId: string | undefined, won: boolean): MatchReward {
    const p = this.prof;
    const none: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null, statsOnly: true };
    if (matchId) {
      if (p.rewardedMatchIds.includes(matchId)) return none;
      p.rewardedMatchIds = [...p.rewardedMatchIds, matchId].slice(-30);
    }
    if (won) p.wins++;
    else p.losses++;
    this.commit();
    return none;
  }
```

- [ ] **Step 4: `snapshot.ts`.** `import type { PendingWin, Ticket } from './anticheat';`. Add `tickets: Ticket[]; pendingWins: PendingWin[];` to `EcoSnapshot` (before `version`), `tickets: [], pendingWins: []` to `freshSnapshot()`. `snapshotOf` gets them from a new optional parameter: `snapshotOf(p, version, extra: { tickets: Ticket[]; pendingWins: PendingWin[] } = { tickets: [], pendingWins: [] })` spreading `...extra`. `applySnapshot` doesn't touch them (device doesn't need them).

- [ ] **Step 5: `protocol.ts`.** Add imports:

```ts
import { issueTicket, judgeOnline, MatchDoc, PendingWin, registerOnline, settlePending, takeTicket, Ticket } from './anticheat';
import { LOADOUT_TTL_MS, LoadoutClaim } from './loadout';
```

`EcoAction` += `| 'startMatch' | 'issueLoadout'`. Add:

```ts
export interface ActionContext {
  /** matches/{id} docs this call needs (matchIdsNeeded); null = doesn't exist. */
  matches?: Record<string, MatchDoc | null>;
}
export interface RunOutput extends EcoResponse {
  /** matches/{id} docs to write in the same transaction. */
  matchWrites: Record<string, MatchDoc>;
}
export type { LoadoutClaim };

const onlineId = (e: unknown) => {
  const r = rec(e);
  return r.mode === 'online' && typeof r.matchId === 'string' ? [r.matchId] : [];
};

/** The matches/* docs the server must read before runAction. */
export function matchIdsNeeded(prev: EcoSnapshot | null, req: EcoRequest): string[] {
  const ids = (prev?.pendingWins ?? []).map((p) => p.matchId);
  const a = rec(req.args);
  if (req.action === 'startMatch' || req.action === 'reportMatch') ids.push(...onlineId(a));
  if (req.action === 'reportMatches' && Array.isArray(a.events)) a.events.slice(0, 20).forEach((e) => ids.push(...onlineId(e)));
  return [...new Set(ids)].slice(0, 30);
}
```

Replace `runAction` with:

```ts
export function runAction(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, linked: boolean, ctx: ActionContext = {}): RunOutput {
  const base = prev ?? freshSnapshot();
  const prof: EcoProfile = { ...freshSnapshot(), activeMatchId: null, localUid: uid } as EcoProfile;
  applySnapshot(prof, base);
  const eco = new Economy(() => prof, () => {}, () => now, rng);
  eco.ensureDaily();
  const matches: Record<string, MatchDoc | null> = { ...(ctx.matches ?? {}) };
  const matchWrites: Record<string, MatchDoc> = {};
  const putMatch = (id: string, d: MatchDoc) => {
    matches[id] = d;
    matchWrites[id] = d;
  };
  let tickets: Ticket[] = base.tickets ?? [];
  let pendingWins: PendingWin[] = base.pendingWins ?? [];

  // Held online wins that can be decided now (anti-cheat spec §3).
  const settled: Record<string, MatchReward> = {};
  pendingWins = pendingWins.filter((p) => {
    const v = settlePending(p, matches[p.matchId] ?? null, uid, now);
    if (v === 'wait') return true;
    settled[p.matchId] =
      v === 'drop' ? eco.recordResult(p.matchId, true) : eco.reportMatch({ ...p.event, won: v === 'payWin' });
    return false;
  });

  const report = (ev: MatchEvent): MatchReward => {
    const id = ev.matchId!;
    if (settled[id]) return settled[id];
    if (ev.mode !== 'online') {
      const t = takeTicket(tickets, id, ev.mode, now);
      tickets = t.tickets;
      return t.verdict === 'pay' ? eco.reportMatch(ev) : eco.recordResult(id, ev.won);
    }
    const j = judgeOnline(matches[id] ?? null, uid, { won: ev.won, scores: ev.scores, headshots: ev.headshots, birds: ev.birds, at: now }, now);
    if (j.doc && j.doc !== matches[id]) putMatch(id, j.doc);
    switch (j.verdict) {
      case 'stats':
        return eco.recordResult(id, ev.won);
      case 'payLoss':
        return eco.reportMatch({ ...ev, won: false });
      case 'payWin':
        pendingWins = pendingWins.filter((p) => p.matchId !== id);
        return eco.reportMatch({ ...ev, won: true });
      case 'pending':
        if (!pendingWins.some((p) => p.matchId === id)) pendingWins = [...pendingWins, { matchId: id, event: ev, at: now }];
        return { ...NO_REWARD, pending: true };
    }
  };

  const a = rec(req.args);
  let result: unknown;
  switch (req.action) {
    // …all existing cases unchanged, except these two:
    case 'reportMatch': result = report(parseMatch(a)); break;
    case 'reportMatches': {
      const evs = Array.isArray(a.events) ? a.events : null;
      if (!evs || evs.length > 20) throw new ArgError('bad events');
      result = evs.map((e) => report(parseMatch(e)));
      break;
    }
    case 'startMatch': {
      if (a.mode === 'online') {
        const id = str(a.matchId, 64, 'matchId');
        const opp = str(a.opponentUid, 128, 'opponent');
        if (opp === uid) throw new ArgError('bad opponent');
        const d = registerOnline(matches[id] ?? null, uid, opp, now);
        if (d) putMatch(id, d);
        result = d ? { ok: true, matchId: id } : { ok: false, reason: 'Not your match' };
      } else if (a.mode === 'cpu' || a.mode === 'bot') {
        const id = `t${now.toString(36)}${Math.floor(rng() * 2 ** 40).toString(36)}`;
        tickets = issueTicket(tickets, a.mode, id, now);
        result = { ok: true, matchId: id };
      } else throw new ArgError('bad mode');
      break;
    }
    case 'issueLoadout': {
      const claim: LoadoutClaim = { uid, archer: prof.character, level: eco.archer(prof.character).level, exp: now + LOADOUT_TTL_MS };
      result = { ok: true, claim };
      break;
    }
    default:
      throw new ArgError(`unknown action ${String(req.action)}`);
  }
  return { result, state: snapshotOf(prof, base.version + 1, { tickets, pendingWins }), matchWrites };
}
```

with `const NO_REWARD: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null };` near the top, `MatchReward` imported from `./economy`. `parseMatch` keeps requiring a `matchId`.

- [ ] **Step 6: Fix the account test fake.** `account.test.ts` `FakeBackend.ecoTransport` keeps a `matches = new Map<string, MatchDoc>()` and calls `runAction(prev, uid, req, Date.now(), Math.random, false, { matches: Object.fromEntries(matchIdsNeeded(prev, req).map((id) => [id, this.matches.get(id) ?? null])) })`, then writes `out.matchWrites` into the map and returns `{ result: out.result, state: out.state }`.

- [ ] **Step 7:** protocol tests → PASS; `remote.test.ts` still passes (its fake ignores ticket rules only where it reports matches — update `'random actions wait for the server'` to assert `r.statsOnly === true` instead of `coins > 0`, and the offline test's final assertion stays `rewardedMatchIds` contains `q1`). `npm run typecheck && npm test` → pass.

- [ ] **Step 8: Commit** — economy.ts, snapshot.ts, protocol.ts, protocol.test.ts, remote.test.ts, account.test.ts · "Server economy: match tickets, matched online reports, loadout claims".

---

### Task 4: Cloud Function — match docs, signing, rules, emulator tests

**Files:** Modify `functions/src/index.ts`, `functions/test/eco.emulator.test.ts`, `functions/package.json`, `phaser-game/firestore.rules`; create `functions/.secret.local`, `functions/scripts/gen-loadout-key.mjs`, `phaser-game/src/economy/dev-loadout-key.ts`.

- [ ] **Step 1: Dev key pair.** Generate one pair once (`node -e` with `crypto.subtle.generateKey` as in `generateLoadoutKeys`). Write the **public** JWK into `phaser-game/src/economy/dev-loadout-key.ts`:

```ts
/** Emulator-only public key (its private half is in functions/.secret.local). Never used in production. */
export const DEV_LOADOUT_PUBLIC_JWK: JsonWebKey = { /* the generated public JWK */ };
```

and the **private** JWK as one line into `functions/.secret.local`: `LOADOUT_PRIVATE_JWK=<json>`. Add `VITE_LOADOUT_PUBLIC_JWK=<public json>` to `phaser-game/.env.emulator`.

`functions/scripts/gen-loadout-key.mjs`:

```js
// Prints a fresh loadout key pair for production: the private JWK goes into the Functions secret
// (firebase functions:secrets:set LOADOUT_PRIVATE_JWK), the public one into VITE_LOADOUT_PUBLIC_JWK.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
console.log('LOADOUT_PRIVATE_JWK=' + JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)));
console.log('VITE_LOADOUT_PUBLIC_JWK=' + JSON.stringify(await crypto.subtle.exportKey('jwk', pair.publicKey)));
```

`package.json` script: `"gen-loadout-key": "node scripts/gen-loadout-key.mjs"`.

- [ ] **Step 2: Rules.** In `firestore.rules` add `match /matches/{id} { allow read, write: if false; }`.

- [ ] **Step 3: Function.** In `index.ts`:
  - `import { defineSecret } from 'firebase-functions/params';` · `const LOADOUT_KEY = defineSecret('LOADOUT_PRIVATE_JWK');` · `onCall({ …, secrets: [LOADOUT_KEY] }, …)`.
  - Import `matchIdsNeeded`, `MatchDoc` and `signLoadout`.
  - The main transaction becomes:

```ts
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as EcoSnapshot) : null;
      const ids = matchIdsNeeded(prev, req);
      const docs = await Promise.all(ids.map((id) => tx.get(db.doc(`matches/${id}`))));
      const matches = Object.fromEntries(ids.map((id, i) => [id, docs[i]!.exists ? (docs[i]!.data() as MatchDoc) : null]));
      const r = runAction(prev, uid, req, Date.now(), rng, linked, { matches });
      tx.set(ref, { ...r.state, updatedAt: FieldValue.serverTimestamp() });
      for (const [id, d] of Object.entries(r.matchWrites)) tx.set(db.doc(`matches/${id}`), d);
      return { result: r.result, state: r.state };
    });
    if (req.action === 'issueLoadout') {
      const { claim } = out.result as { claim: Parameters<typeof signLoadout>[0] };
      return { result: { ok: true, token: await signLoadout(claim, JSON.parse(LOADOUT_KEY.value())) }, state: out.state };
    }
    return out;
```

  (keep the `try/catch` that maps `ArgError` → `invalid-argument`.)

- [ ] **Step 4: Emulator tests.** Add a second client app (user B) to `eco.emulator.test.ts`:

```ts
const appB = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app-b', authDomain: 'demo-stick-archer.firebaseapp.com' }, 'b');
const authB = getAuth(appB);
const fnsB = getFunctions(appB, 'us-central1');
connectAuthEmulator(authB, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFunctionsEmulator(fnsB, '127.0.0.1', 5001);
const ecoB = httpsCallable(fnsB, 'eco');
const callB = async (action: string, args?: unknown) => (await ecoB({ action, args })).data as { result: any; state: any };
```

(sign in B in `beforeAll`, `deleteApp(appB)` in `afterAll`) and tests:

```ts
  it('a report too soon after startMatch is stats only', async () => {
    const { result } = await call('startMatch', { mode: 'bot' });
    const before = (await call('load')).state;
    const r = await call('reportMatch', { mode: 'bot', won: true, matchId: result.matchId, scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.result.statsOnly).toBe(true);
    expect(r.state.coins).toBe(before.coins);
    expect(r.state.wins).toBe(before.wins + 1);
  });

  it('online reports are stats only until 20 s after both players joined', async () => {
    const id = `duel-${Date.now()}`;
    const uidA = auth.currentUser!.uid;
    const uidB = authB.currentUser!.uid;
    await call('startMatch', { mode: 'online', matchId: id, opponentUid: uidB });
    await callB('startMatch', { mode: 'online', matchId: id, opponentUid: uidA });
    // Reports are stats only until 20 s after both joined — this proves the minimum holds on the server.
    const early = await call('reportMatch', { mode: 'online', won: true, matchId: id, scores: [5, 1], headshots: 0, birds: 0 });
    expect(early.result.statsOnly).toBe(true);
  });

  it('a loadout token verifies with the dev public key', async () => {
    const { result } = await call('issueLoadout');
    const claim = await verifyLoadout(result.token, DEV_LOADOUT_PUBLIC_JWK, { uid: auth.currentUser!.uid, archer: 'adventurer' }, Date.now());
    expect(claim).toMatchObject({ archer: 'adventurer', level: 1 });
  });
```

(import `verifyLoadout` from `../../phaser-game/src/economy/loadout` and `DEV_LOADOUT_PUBLIC_JWK` from `../../phaser-game/src/economy/dev-loadout-key`; add both files to `functions/tsconfig.json` `include` via the existing `economy/*.ts` glob.) The full agree/double-win flow with real waiting is covered by the unit tests; the emulator test checks the server enforces the minimum with real clocks. Update the existing `'a match pays once per matchId'` emulator test to start a bot ticket and assert stats-only (the 20 s wait isn't worth it in CI).

- [ ] **Step 5:** `npm --prefix functions run typecheck`, `npm --prefix functions run test:emulator` (Java 21) → pass.
- [ ] **Step 6: Commit** — index.ts, tests, package.json, scripts, .secret.local, dev-loadout-key.ts, .env.emulator, firestore.rules · "eco function: match docs, signed loadouts, emulator tests".

---

### Task 5: Device — facade, scenes, two-player test tabs

**Files:** Modify `phaser-game/src/economy/remote.ts`, `remote.test.ts`, `src/scenes/GameScene.ts`, `ResultScene.ts`, `MatchmakingScene.ts`, `src/net/protocol.ts`, `src/net/match.ts`, `src/account/firebaseBackend.ts`.

**Interfaces — Produces:**
- `EconomyFacade.startMatch(mode: 'cpu' | 'bot' | 'online', online?: { matchId: string; opponentUid: string }): Promise<string | null>` — null without a server or offline.
- `EconomyFacade.issueLoadout(): Promise<string | null>`.
- `reportMatch` retries `{ pending: true }` every 3 s up to 5 times (`PENDING_RETRY_MS = 3_000`, `PENDING_RETRIES = 5`).
- `PeerProfile.loadout?: string`; `OnlineMatch.setOpponentLevel(level: number)`.
- `MatchResult.ticketed?: boolean`.

- [ ] **Step 1: Facade tests** in `remote.test.ts`:

```ts
  it('startMatch returns a server ticket; without a server it is null', async () => {
    const { facade, transport } = setup();
    expect(await facade.startMatch('cpu')).toBeNull();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(await facade.startMatch('cpu')).toMatch(/^t/);
  });

  it('a pending online win is retried until it is decided', async () => {
    vi.useFakeTimers();
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    let n = 0;
    transport.call = async function (req) {
      if (req.action !== 'reportMatch') return runAction(null, 'uid-1', req, T, makeRng(1), false);
      n++;
      const base = runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false);
      return { result: n < 3 ? { pending: true, coins: 0 } : { coins: 35 }, state: base.state };
    };
    const p = facade.reportMatch({ mode: 'online', won: true, matchId: 'm', scores: [5, 0], headshots: 0, birds: 0 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).coins).toBe(35);
    expect(n).toBe(3);
    vi.useRealTimers();
  });
```

(import `vi` from vitest.)

- [ ] **Step 2: Facade.** In `remote.ts`:

```ts
const PENDING_RETRY_MS = 3_000;
const PENDING_RETRIES = 5;
…
  /** A server match ticket (practice/bot) or online registration. null = local economy or no connection. */
  async startMatch(mode: 'cpu' | 'bot' | 'online', online?: { matchId: string; opponentUid: string }): Promise<string | null> {
    if (!this.remote || this.down) return null;
    const r = (await this.send({ action: 'startMatch', args: { mode, ...online } })) as { ok?: boolean; matchId?: string } | null;
    return r?.ok ? r.matchId ?? null : null;
  }

  /** A server-signed loadout for matchmaking; null = local economy or no connection. */
  async issueLoadout(): Promise<string | null> {
    if (!this.remote) return null;
    const r = (await this.send({ action: 'issueLoadout' })) as { token?: string } | null;
    return r?.token ?? null;
  }
```

and in `reportMatch`, after the first send succeeds:

```ts
    let r = await this.send({ action: 'reportMatch', args: ev });
    for (let i = 0; r && (r as MatchReward).pending && i < PENDING_RETRIES - 1; i++) {
      await new Promise((res) => setTimeout(res, PENDING_RETRY_MS));
      r = (await this.send({ action: 'reportMatch', args: ev })) ?? r;
    }
    if (r) return r as MatchReward;
```

- [ ] **Step 3: Practice and bot tickets — `GameScene.ts`.** Field `private ticket: string | null = null;`, reset in `init`. In `create()` after the mode branch: for `cpu`/`bot` call `void economy.startMatch(this.mode).then((id) => (this.ticket = id));`. For `online`, register the current match and every rematch: add `private registered: string | null = null;` and a method

```ts
  private registerOnline() {
    const id = this.match?.matchId;
    const opp = this.match?.opponent?.uid;
    if (!id || !opp || id === this.registered) return;
    this.registered = id;
    void economy.startMatch('online', { matchId: id, opponentUid: opp });
  }
```

called at the end of `create()` (online) and at the top of `roundStart(info)` when `info.round === 1`. In `finishMatch`: `matchId: r.matchId ?? this.ticket ?? (this.mode === 'online' ? undefined : crypto.randomUUID()),` and `ticketed: this.mode === 'online' ? this.registered !== null : this.ticket !== null,`. Add `ticketed?: boolean` to `MatchResult`.

- [ ] **Step 4: Result strip — `ResultScene.ts`.** Texts by state:

```ts
    const noReward = !rewards || rewards.queued || rewards.statsOnly || rewards.pending;
    …
    const msg = !rewards
      ? 'No rewards'
      : rewards.pending
        ? 'Win reward arrives when confirmed'
        : rewards.queued
          ? this.r.ticketed ? "Rewards when you're back online" : 'Offline — no rewards, result recorded'
          : rewards.statsOnly
            ? 'No rewards for this match'
            : '';
```

the placeholder while waiting reads `'Confirming result…'` for online matches (else `'…'`); `economyNotes` only for paying rewards.

- [ ] **Step 5: Loadouts — `net/protocol.ts`, `net/match.ts`, `MatchmakingScene.ts`.**
  - `PeerProfile` gets `/** Server-signed {uid, archer, level} (anti-cheat spec §4); absent without accounts. */ loadout?: string;` and the old comment on `archerLevel` becomes "Claimed level; replaced by the verified one when the opponent's loadout is checked".
  - `OnlineMatch`: `opponent` becomes `private _opponent` with getter `opponent`, plus:

```ts
  /** The opponent's archer level after checking their signed loadout (MatchmakingScene). */
  setOpponentLevel(level: number) {
    if (this._opponent) this._opponent = { ...this._opponent, archerLevel: level };
  }
```

  - `MatchmakingScene`: `private loadout: string | null = null;` fetched before joining — `this.loadout = await economy.issueLoadout();` next to `net.connect`, and `me()` adds `...(this.loadout ? { loadout: this.loadout } : {})`. In `onPaired`, after constructing the match, replace `this.match.begin()` with:

```ts
    const match = this.match;
    void this.opponentLevel(p).then((lvl) => {
      if (this.match !== match) return;
      match.setOpponentLevel(lvl);
      match.begin(); // host starts round 1 with the checked level; the guest waits for it
    });
```

  and add:

```ts
  /** The opponent's level from their signed loadout; level 1 if it's missing or forged. Unchecked without a key. */
  private async opponentLevel(p: PeerProfile): Promise<number> {
    const raw = import.meta.env.VITE_LOADOUT_PUBLIC_JWK as string | undefined;
    if (!raw || !economy.serverMode) return p.archerLevel ?? 1;
    const claim = await verifyLoadout(p.loadout, JSON.parse(raw) as JsonWebKey, { uid: p.uid, archer: p.character }, Date.now());
    return claim?.level ?? 1;
  }
```

  In `roundStart`, take the opponent's `archerLevel` from `this.match.opponent` (the checked profile) instead of raw props.

- [ ] **Step 6: Two test tabs = two players.** `firebaseBackend.ts`: name the Firebase app per `?profile=` slot so each slot has its own sign-in:

```ts
  const slot = new URLSearchParams(globalThis.location?.search ?? '').get('profile');
  const app = initializeApp(cfg, slot ? `slot-${slot.replace(/[^\w-]/g, '')}` : undefined);
```

- [ ] **Step 7:** `npm run typecheck && npm test` → pass.
- [ ] **Step 8: Commit** — "Use match tickets and signed loadouts on the device".

---

### Task 6: Browser check on the emulator + docs

- [ ] **Step 1:** Build functions; start `emulators` and `phaser-game-emulator` (launch.json). Checks, with evidence:
  1. `?profile=p1`: a practice match ended via `finishMatch` right away → strip "No rewards for this match", wins +1, coins unchanged. Another practice match ended after 20 s → paid.
  2. Two tabs `?profile=a&autoplay=1` and `?profile=b&autoplay=1` → ONLINE DUEL in both, play to the end (pump the loop per the testing memory). The loser's strip shows a participation reward; the winner's shows "Confirming result…" then the win reward. Each paid once (coins and `rewardedMatchIds`).
  3. The opponent's level in the duel equals its server level (signed loadout); with `p.loadout` deleted from props before pairing, the opponent plays at level 1.
  4. Emulators stopped, practice match → "Offline — no rewards, result recorded"; after reconnect wins +1, coins unchanged.
- [ ] **Step 2: Docs.**
  - `ECONOMY.md` §7: under the rewards table, the ticket rule, 20 s minimum, offline = stats only. §13.2 "Built" paragraph: add `startMatch`, `issueLoadout`, matched online reports, pending wins. §13.3: replace "queue on the device and are sent on reconnect" with "count only in the win/loss record". §13.4: built, with the key setup. §14.1: add `matches/{matchId}`.
  - `ONLINE_AND_ACCOUNTS.md`: offline bullet → stats only; Known limitations → keep the host-cheat line, add "two colluding accounts stay within the caps"; §6 owner setup → `gen-loadout-key`, the secret and `VITE_LOADOUT_PUBLIC_JWK`.
  - `DECISIONS.md`: new top entry "Anti-cheat: bounded farming" (owner decision: bot/practice can't be verified, so tickets + 20 s + caps; offline pays nothing; level 1 for a bad loadout).
  - `README.md`: test counts; `gen-loadout-key`.
  - `PROJECT_DOCUMENTATION.md` §3: economy row (anti-cheat built, emulator-verified), online duel row (signed loadouts), tests row.
- [ ] **Step 3:** `npm run typecheck && npm test` and the emulator tests → pass. Commit "Document the anti-cheat".
