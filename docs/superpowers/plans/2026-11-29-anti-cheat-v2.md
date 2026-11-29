# Anti-cheat v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Play Integrity (log-only), server cheat detection and a 3-per-opponent daily pay limit to the `eco` economy, per `docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md`.

**Architecture:** All rules are pure functions in a new `phaser-game/src/economy/guard.ts`, used by the pure server logic in `protocol.ts` (which `functions/src/index.ts` already bundles and wraps in a Firestore transaction). The function adds three Firestore reads/writes (`config/anticheat`, `flags/{uid}`, `integrity/{uid}`) and a call to Google's Play Integrity API. The Android app gets a small Java Capacitor plugin that produces a Standard Integrity token per match.

**Tech Stack:** TypeScript, Vitest, Firebase Cloud Functions v2 (Node 22), Firestore, Capacitor 8 (Android, Java), `com.google.android.play:integrity`.

## Global Constraints

- `config/anticheat` defaults: `integrity: 'log'`, `detect: 'enforce'`, `pairLimit: 3`. A missing doc or field means the default.
- Integrity verdicts are exactly `'ok' | 'fail' | 'missing'`; modes exactly `'off' | 'log' | 'enforce'`.
- Package name `com.mdsahal.stickarcher`; token max age 5 minutes; request hash = lowercase hex `sha256(uid + ':' + matchKey)`.
- Detection: rate rule > 30 paid bot matches in the last 60 minutes; perfect rule = last 20 bot-log entries all wins at 5–0 each with `ms < 40000`; flag lasts 7 days; bot log keeps the last 30 paid bot matches.
- "XP only" = XP, win/loss record and challenge progress count; coins = 0 and no chest.
- Order of checks after the v1 rules: per-opponent limit → flag (bot matches) → integrity (only when `enforce`).
- Never block a match: getting a token times out after 3 s and the match starts without one.
- Definition of done (CLAUDE.md): `npm run typecheck` and `npm test` in `phaser-game/`, the emulator suite (`npm --prefix functions run test:emulator`), docs updated in the same change.

**Two small spec refinements made while planning** (Task 6 writes them into the spec):
1. The reward reports a limit as one field, `limited?: 'pair' | 'flag' | 'integrity'`, instead of three booleans.
2. The Android plugin reads the Cloud project number from the `gcm_defaultSenderId` string resource that the Google Services Gradle plugin already generates (it *is* the project number, `157425847782`), so no new `VITE_` variable is needed.

---

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/economy/guard.ts` (new) | Pure rules: config parsing, integrity payload judging, pair counts, bot log + cheat detection, flag state |
| `phaser-game/src/economy/guard.test.ts` (new) | Unit tests for guard.ts |
| `phaser-game/src/economy/economy.ts` | `reportMatch(ev, opts?)` gains an XP-only mode; `MatchReward.limited` |
| `phaser-game/src/economy/anticheat.ts` | `Ticket.integrity`, `issueTicket(..., integrity?)` |
| `phaser-game/src/economy/snapshot.ts` | New server-only snapshot fields: `pairs`, `botLog`, `flag`, `lastIntegrity` |
| `phaser-game/src/economy/protocol.ts` | Wires the rules into `startMatch` and match reports; `ActionContext` and `RunOutput` additions |
| `phaser-game/src/economy/protocol.test.ts` | Integration tests through `runAction` |
| `functions/src/integrity.ts` (new) | Calls Google's `decodeIntegrityToken` and returns an `IntegrityResult` |
| `functions/src/index.ts` | Reads config / flag docs, decodes tokens, writes `flags/{uid}` and `integrity/{uid}` |
| `functions/test/eco.emulator.test.ts` | Emulator tests for the limit, the flag and integrity logging |
| `phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/IntegrityPlugin.java` (new) | Standard Integrity token provider |
| `phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/MainActivity.java` | Registers the plugin |
| `phaser-game/android/app/build.gradle` | Adds the Play Integrity dependency |
| `phaser-game/src/native/integrity.ts` (new) | JS wrapper: `integrityToken(uid, matchKey)` with a 3 s timeout, null on web |
| `phaser-game/src/economy/remote.ts` | `startMatch` / `startBotMatch` send `integrity` and `nonce` |
| `phaser-game/src/scenes/ResultScene.ts` | Messages for `limited` rewards |

---

### Task 1: Pure guard rules

**Files:**
- Create: `phaser-game/src/economy/guard.ts`
- Test: `phaser-game/src/economy/guard.test.ts`

**Interfaces:**
- Produces (used by Tasks 3–5):
  - `type IntegrityMode = 'off' | 'log' | 'enforce'`
  - `interface AntiCheatConfig { integrity: IntegrityMode; detect: 'log' | 'enforce'; pairLimit: number }`
  - `const DEFAULT_ANTICHEAT: AntiCheatConfig`
  - `function readConfig(raw: unknown): AntiCheatConfig`
  - `type IntegrityVerdict = 'ok' | 'fail' | 'missing'`
  - `interface IntegrityResult { verdict: IntegrityVerdict; reason: string }`
  - `interface DecodedPayload { requestDetails?: { requestPackageName?: string; requestHash?: string; timestampMillis?: string | number }; appIntegrity?: { appRecognitionVerdict?: string }; deviceIntegrity?: { deviceRecognitionVerdict?: string[] } }`
  - `const PACKAGE_NAME = 'com.mdsahal.stickarcher'`
  - `function judgeIntegrity(p: DecodedPayload | null, expectedHash: string, now: number): IntegrityResult`
  - `interface Pairs { day: number; n: Record<string, number> }`
  - `function pairsToday(p: Pairs | undefined, day: number): Pairs`
  - `function pairCapped(p: Pairs, opp: string, limit: number): boolean`
  - `function countPair(p: Pairs, opp: string): Pairs`
  - `interface BotLogEntry { at: number; won: boolean; scores: [number, number]; ms: number; headshots: number }`
  - `function logBotMatch(log: BotLogEntry[] | undefined, e: BotLogEntry): BotLogEntry[]`
  - `function detectCheat(log: BotLogEntry[], now: number): string | null`
  - `interface Flag { until: number; reason: string }`
  - `const FLAG_MS = 7 * 86_400_000`
  - `function activeFlag(flag: Flag | undefined, now: number): Flag | null`
  - `type Limit = 'pair' | 'flag' | 'integrity'`

- [ ] **Step 1: Write the failing tests**

Create `phaser-game/src/economy/guard.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  activeFlag, BotLogEntry, countPair, DEFAULT_ANTICHEAT, detectCheat, FLAG_MS, judgeIntegrity, logBotMatch,
  PACKAGE_NAME, pairCapped, pairsToday, readConfig,
} from './guard';

const T = 1_800_000_000_000;

describe('config', () => {
  it('defaults when missing or malformed', () => {
    expect(readConfig(undefined)).toEqual(DEFAULT_ANTICHEAT);
    expect(readConfig({ integrity: 'nope', detect: 7, pairLimit: -1 })).toEqual(DEFAULT_ANTICHEAT);
    expect(DEFAULT_ANTICHEAT).toEqual({ integrity: 'log', detect: 'enforce', pairLimit: 3 });
  });
  it('takes valid fields', () => {
    expect(readConfig({ integrity: 'enforce', detect: 'log', pairLimit: 5 })).toEqual({ integrity: 'enforce', detect: 'log', pairLimit: 5 });
  });
});

describe('judgeIntegrity', () => {
  const good = {
    requestDetails: { requestPackageName: PACKAGE_NAME, requestHash: 'h', timestampMillis: String(T - 1000) },
    appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
    deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  };
  it('ok when every check passes', () => {
    expect(judgeIntegrity(good, 'h', T)).toEqual({ verdict: 'ok', reason: 'ok' });
  });
  it('missing without a payload', () => {
    expect(judgeIntegrity(null, 'h', T).verdict).toBe('missing');
  });
  it('fails each check with its reason', () => {
    expect(judgeIntegrity({ ...good, requestDetails: { ...good.requestDetails, requestPackageName: 'x.y' } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'package' });
    expect(judgeIntegrity(good, 'other', T)).toEqual({ verdict: 'fail', reason: 'hash' });
    expect(judgeIntegrity(good, 'h', T + 6 * 60_000)).toEqual({ verdict: 'fail', reason: 'stale' });
    expect(judgeIntegrity({ ...good, appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'app' });
    expect(judgeIntegrity({ ...good, deviceIntegrity: { deviceRecognitionVerdict: [] } }, 'h', T)).toEqual({ verdict: 'fail', reason: 'device' });
  });
});

describe('pairs', () => {
  it('counts per opponent per day and caps at the limit', () => {
    let p = pairsToday(undefined, 10);
    for (let i = 0; i < 3; i++) {
      expect(pairCapped(p, 'opp', 3)).toBe(false);
      p = countPair(p, 'opp');
    }
    expect(pairCapped(p, 'opp', 3)).toBe(true);
    expect(pairCapped(p, 'other', 3)).toBe(false);
    expect(pairCapped(pairsToday(p, 11), 'opp', 3)).toBe(false); // new UTC day
  });
});

describe('detectCheat', () => {
  const entry = (i: number, over: Partial<BotLogEntry> = {}): BotLogEntry => ({ at: T - (30 - i) * 180_000, won: true, scores: [5, 2], ms: 120_000, headshots: 2, ...over });
  it('a strong but human history is not flagged', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 30; i++) log = logBotMatch(log, entry(i, { scores: i % 3 ? [5, 1] : [5, 0], ms: 70_000 }));
    expect(detectCheat(log, T)).toBeNull();
  });
  it('flags more than 30 paid bot matches in an hour', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 30; i++) log = logBotMatch(log, entry(i, { at: T - 60_000 * i, scores: [5, 2] }));
    expect(detectCheat(log, T)).toBeNull(); // exactly 30
    log = logBotMatch(log, entry(31, { at: T, scores: [5, 2] }));
    expect(log).toHaveLength(31); // the log keeps 31 so "more than 30" is visible
    expect(detectCheat(log, T)).toBe('rate');
  });
  it('flags 20 straight fast 5-0 wins', () => {
    let log: BotLogEntry[] = [];
    for (let i = 0; i < 20; i++) log = logBotMatch(log, entry(i, { scores: [5, 0], ms: 30_000 }));
    expect(detectCheat(log, T)).toBe('perfect');
    log = logBotMatch(log, entry(21, { scores: [5, 1], ms: 30_000 }));
    expect(detectCheat(log, T)).toBeNull();
  });
});

describe('activeFlag', () => {
  it('is active until it expires', () => {
    const f = { until: T + FLAG_MS, reason: 'perfect' };
    expect(activeFlag(f, T)).toEqual(f);
    expect(activeFlag(f, T + FLAG_MS + 1)).toBeNull();
    expect(activeFlag(undefined, T)).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/guard.test.ts`
Expected: FAIL — `Cannot find module './guard'`.

- [ ] **Step 3: Implement `guard.ts`**

Create `phaser-game/src/economy/guard.ts`:

```ts
/**
 * Anti-cheat v2 rules, pure (docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md):
 * Play Integrity verdicts, cheat detection over the bot-match log, and the per-opponent limit.
 * The `eco` function (via protocol.ts) is the only caller that decides payouts with them.
 */

export type IntegrityMode = 'off' | 'log' | 'enforce';
export interface AntiCheatConfig { integrity: IntegrityMode; detect: 'log' | 'enforce'; pairLimit: number }
export const DEFAULT_ANTICHEAT: AntiCheatConfig = { integrity: 'log', detect: 'enforce', pairLimit: 3 };

/** config/anticheat as edited in the Firebase console; anything missing or invalid = the default. */
export function readConfig(raw: unknown): AntiCheatConfig {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_ANTICHEAT;
  return {
    integrity: r.integrity === 'off' || r.integrity === 'log' || r.integrity === 'enforce' ? r.integrity : d.integrity,
    detect: r.detect === 'log' || r.detect === 'enforce' ? r.detect : d.detect,
    pairLimit: typeof r.pairLimit === 'number' && Number.isInteger(r.pairLimit) && r.pairLimit >= 1 ? r.pairLimit : d.pairLimit,
  };
}

// ── Play Integrity ──────────────────────────────────────────────────────────
export type IntegrityVerdict = 'ok' | 'fail' | 'missing';
export interface IntegrityResult { verdict: IntegrityVerdict; reason: string }
export interface DecodedPayload {
  requestDetails?: { requestPackageName?: string; requestHash?: string; timestampMillis?: string | number };
  appIntegrity?: { appRecognitionVerdict?: string };
  deviceIntegrity?: { deviceRecognitionVerdict?: string[] };
}
export const PACKAGE_NAME = 'com.mdsahal.stickarcher';
export const TOKEN_MAX_AGE_MS = 5 * 60_000;

/** The five checks, in order; the first one that fails is the reason. null payload = 'missing'. */
export function judgeIntegrity(p: DecodedPayload | null, expectedHash: string, now: number): IntegrityResult {
  if (!p) return { verdict: 'missing', reason: 'none' };
  const rd = p.requestDetails ?? {};
  if (rd.requestPackageName !== PACKAGE_NAME) return { verdict: 'fail', reason: 'package' };
  if (rd.requestHash !== expectedHash) return { verdict: 'fail', reason: 'hash' };
  const at = Number(rd.timestampMillis);
  if (!Number.isFinite(at) || now - at > TOKEN_MAX_AGE_MS) return { verdict: 'fail', reason: 'stale' };
  if (p.appIntegrity?.appRecognitionVerdict !== 'PLAY_RECOGNIZED') return { verdict: 'fail', reason: 'app' };
  if (!(p.deviceIntegrity?.deviceRecognitionVerdict ?? []).includes('MEETS_DEVICE_INTEGRITY')) return { verdict: 'fail', reason: 'device' };
  return { verdict: 'ok', reason: 'ok' };
}

// ── Per-opponent limit ──────────────────────────────────────────────────────
/** Paid matches per opponent (player uid or server-bot id) on one UTC day. */
export interface Pairs { day: number; n: Record<string, number> }
export const pairsToday = (p: Pairs | undefined, day: number): Pairs => (p && p.day === day ? p : { day, n: {} });
export const pairCapped = (p: Pairs, opp: string, limit: number) => (p.n[opp] ?? 0) >= limit;
export const countPair = (p: Pairs, opp: string): Pairs => ({ day: p.day, n: { ...p.n, [opp]: (p.n[opp] ?? 0) + 1 } });

// ── Cheat detection over paid bot matches ───────────────────────────────────
export interface BotLogEntry { at: number; won: boolean; scores: [number, number]; ms: number; headshots: number }
/** 31 so "more than 30 in an hour" is visible. */
export const BOT_LOG_MAX = 31;
export const RATE_WINDOW_MS = 3_600_000;
export const RATE_MAX = 30;
export const PERFECT_RUN = 20;
export const PERFECT_MAX_MS = 40_000;

export const logBotMatch = (log: BotLogEntry[] | undefined, e: BotLogEntry): BotLogEntry[] => [...(log ?? []), e].slice(-BOT_LOG_MAX);

/** 'rate' | 'perfect' when no human could have played like this; null otherwise. `log` includes the match just reported. */
export function detectCheat(log: BotLogEntry[], now: number): string | null {
  if (log.filter((e) => e.at > now - RATE_WINDOW_MS).length > RATE_MAX) return 'rate';
  const last = log.slice(-PERFECT_RUN);
  if (last.length === PERFECT_RUN && last.every((e) => e.won && e.scores[0] === 5 && e.scores[1] === 0 && e.ms < PERFECT_MAX_MS)) return 'perfect';
  return null;
}

export interface Flag { until: number; reason: string }
export const FLAG_MS = 7 * 86_400_000;
export const activeFlag = (flag: Flag | undefined, now: number): Flag | null => (flag && flag.until > now ? flag : null);

/** Why a paid match was cut to XP only. */
export type Limit = 'pair' | 'flag' | 'integrity';
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd phaser-game && npx vitest run src/economy/guard.test.ts`
Expected: PASS (all guard tests).

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/economy/guard.ts phaser-game/src/economy/guard.test.ts
git commit -m "Anti-cheat v2: pure guard rules (integrity verdicts, detection, per-opponent limit)"
```

---

### Task 2: XP-only payouts in the economy engine

**Files:**
- Modify: `phaser-game/src/economy/economy.ts` (`MatchReward` ~line 108; `reportMatch` ~line 305)
- Test: `phaser-game/src/economy/economy.test.ts`

**Interfaces:**
- Consumes: `Limit` from `./guard`.
- Produces: `reportMatch(ev: MatchEvent, opts?: { xpOnly?: Limit }): MatchReward`; `MatchReward.limited?: Limit`.

- [ ] **Step 1: Write the failing test**

Add to `phaser-game/src/economy/economy.test.ts`, inside the `match rewards` describe (it has `setup()` and `win()` helpers):

```ts
  it('an XP-only payout keeps XP, record and challenges but pays no coins or chest', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.daily.challenges = [{ id: 'win2', progress: 0, claimed: false }];
    const coins = prof.coins;
    const r = eco.reportMatch(win(), { xpOnly: 'pair' });
    expect(r).toMatchObject({ coins: 0, xp: 100, chest: null, limited: 'pair' });
    expect(prof.coins).toBe(coins);
    expect(prof.wins).toBe(1);
    expect(prof.eco.chests.filter(Boolean)).toHaveLength(0);
    expect(prof.eco.daily.challenges[0].progress).toBe(1);
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd phaser-game && npx vitest run src/economy/economy.test.ts -t "XP-only"`
Expected: FAIL — coins is 35, `limited` undefined.

- [ ] **Step 3: Implement**

In `economy.ts`:

1. Add the import at the top with the other imports:

```ts
import type { Limit } from './guard';
```

2. In `interface MatchReward`, after `pending?: boolean;` add:

```ts
  /** Anti-cheat v2: why this paid match gave XP only (per-opponent limit, cheat flag, integrity). */
  limited?: Limit;
```

3. Change the signature `reportMatch(ev: MatchEvent): MatchReward {` to:

```ts
  reportMatch(ev: MatchEvent, opts: { xpOnly?: Limit } = {}): MatchReward {
```

4. Replace

```ts
    const coins = capped || friendly ? 0 : matchCoins(mult, ev.won);
```

with

```ts
    const xpOnly = opts.xpOnly;
    const coins = capped || friendly || xpOnly ? 0 : matchCoins(mult, ev.won);
```

5. Replace `if (ev.won && !friendly && !capped) {` (the chest block) with `if (ev.won && !friendly && !capped && !xpOnly) {`.

6. Both `return { coins, xp, gems: lv.gems, ... newTour };` statements at the end of `reportMatch` (the friendly-duel return and the final return) become:

```ts
      return { coins, xp, gems: lv.gems, levelsGained: lv.levels, levelUpCoins: lv.coins, chest, chestSlotsFull, capped, completed, newTour, ...(xpOnly ? { limited: xpOnly } : {}) };
```

(keep each statement's existing indentation).

- [ ] **Step 4: Run the economy tests**

Run: `cd phaser-game && npx vitest run src/economy/economy.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/economy/economy.ts phaser-game/src/economy/economy.test.ts
git commit -m "Economy: XP-only payout option for anti-cheat limits"
```

---

### Task 3: Wire the rules into the server logic

**Files:**
- Modify: `phaser-game/src/economy/anticheat.ts` (`Ticket`, `issueTicket`)
- Modify: `phaser-game/src/economy/snapshot.ts` (`EcoSnapshot`, `ServerOnly`, `snapshotOf`)
- Modify: `phaser-game/src/economy/protocol.ts` (`ActionContext`, `RunOutput`, `runAction`)
- Test: `phaser-game/src/economy/protocol.test.ts`

**Interfaces:**
- Consumes: everything from Task 1; `reportMatch(ev, { xpOnly })` from Task 2.
- Produces (used by Task 4):
  - `ActionContext.config?: AntiCheatConfig` (default `DEFAULT_ANTICHEAT`)
  - `ActionContext.integrity?: IntegrityResult` (the decoded verdict for this `startMatch`)
  - `ActionContext.flagCleared?: boolean` (the owner deleted `flags/{uid}`)
  - `RunOutput.newFlag?: Flag` (write `flags/{uid}`)
  - `startMatch` args accept `integrity?: string` (token, ignored by runAction) and `nonce?: string` (≤ 64 chars) for bot matches.
  - `export function matchKeyOf(req: EcoRequest): string | null` — `args.matchId` for online/friend, `args.nonce` for bot; null otherwise.
  - Snapshot fields: `pairs?: Pairs`, `botLog?: BotLogEntry[]`, `flag?: Flag`, `lastIntegrity?: { verdict: IntegrityVerdict; at: number }`.

- [ ] **Step 1: Write the failing tests**

Add to `phaser-game/src/economy/protocol.test.ts` (it already imports `runAction`, `freshSnapshot`, `MIN_MATCH_MS`, has `T`, `rng`, `run`). Add the import `import { Bot, makeBot } from './bots';` if not present, and append this describe block:

```ts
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
    expect(coins).toEqual([35, 35, 35, 0]);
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
    expect((r2.result as { coins: number }).coins).toBe(35);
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
    expect((logged.result as { coins: number }).coins).toBe(35); // 'log' mode pays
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
```

Also add `matchKeyOf` to the existing `import { ... } from './protocol';` line.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts -t "anti-cheat v2"`
Expected: FAIL (`matchKeyOf` not exported, no `pairs`, no `limited`).

- [ ] **Step 3: `Ticket.integrity` in anticheat.ts**

In `phaser-game/src/economy/anticheat.ts`:

```ts
import type { IntegrityVerdict } from './guard';
```

In `interface Ticket` after `botId?: string;`:

```ts
  /** Play Integrity verdict for this match's start (anti-cheat v2); absent on old tickets. */
  integrity?: IntegrityVerdict;
```

Replace `issueTicket` with:

```ts
export function issueTicket(tickets: Ticket[], mode: Ticket['mode'], id: string, now: number, botId?: string, integrity?: IntegrityVerdict): Ticket[] {
  return [...tickets.filter((t) => live(t, now)), { id, mode, issuedAt: now, ...(botId ? { botId } : {}), ...(integrity ? { integrity } : {}) }].slice(-MAX_OPEN_TICKETS);
}
```

- [ ] **Step 4: Snapshot fields in snapshot.ts**

In `phaser-game/src/economy/snapshot.ts` add the import:

```ts
import type { BotLogEntry, Flag, IntegrityVerdict, Pairs } from './guard';
```

In `interface EcoSnapshot`, after `boardBot?: ...;` add:

```ts
  /** Anti-cheat v2: paid matches per opponent today. */
  pairs?: Pairs;
  /** Anti-cheat v2: the last paid bot matches, for cheat detection. */
  botLog?: BotLogEntry[];
  /** Anti-cheat v2: bot matches pay XP only until `until`. */
  flag?: Flag;
  /** Anti-cheat v2: the latest online/friend registration's integrity verdict. */
  lastIntegrity?: { verdict: IntegrityVerdict; at: number };
```

Change `type ServerOnly` to:

```ts
type ServerOnly = Pick<EcoSnapshot, 'tickets' | 'pendingWins' | 'device' | 'recentBots' | 'boardBot' | 'pairs' | 'botLog' | 'flag' | 'lastIntegrity'>;
```

In `snapshotOf`, change the destructuring and spread:

```ts
  const { device, recentBots, boardBot, pairs, botLog, flag, lastIntegrity, ...rest } = extra;
  return {
    ...rest,
    ...(device ? { device } : {}),
    ...(recentBots?.length ? { recentBots } : {}),
    ...(boardBot ? { boardBot } : {}),
    ...(pairs && Object.keys(pairs.n).length ? { pairs } : {}),
    ...(botLog?.length ? { botLog } : {}),
    ...(flag ? { flag } : {}),
    ...(lastIntegrity ? { lastIntegrity } : {}),
```

(the rest of the returned object is unchanged).

- [ ] **Step 5: Wire protocol.ts**

In `phaser-game/src/economy/protocol.ts`:

1. Imports — add:

```ts
import { activeFlag, AntiCheatConfig, countPair, DEFAULT_ANTICHEAT, detectCheat, Flag, FLAG_MS, IntegrityResult, Limit, logBotMatch, pairCapped, pairsToday } from './guard';
import { TICKET_TTL_MS } from './anticheat';
```

(merge `TICKET_TTL_MS` into the existing `./anticheat` import instead of a second line).

2. `ActionContext` — add:

```ts
  /** config/anticheat (guard.readConfig); absent = DEFAULT_ANTICHEAT. */
  config?: AntiCheatConfig;
  /** The Play Integrity verdict the function decoded for this startMatch. */
  integrity?: IntegrityResult;
  /** The owner deleted flags/{uid}: drop the snapshot's flag. */
  flagCleared?: boolean;
```

3. `RunOutput` — add:

```ts
  /** A cheat flag set by this call: the function writes flags/{uid}. */
  newFlag?: Flag;
```

4. Add this exported helper next to `matchIdsNeeded`:

```ts
/** What the integrity token's request hash binds to: the online match id, or the bot match's nonce. */
export function matchKeyOf(req: EcoRequest): string | null {
  if (req.action !== 'startMatch') return null;
  const a = rec(req.args);
  if ((a.mode === 'online' || a.mode === 'friend') && typeof a.matchId === 'string') return a.matchId;
  if (a.mode === 'bot' && typeof a.nonce === 'string' && a.nonce.length <= 64) return a.nonce;
  return null;
}
```

5. In `runAction`, right after `let boardBot = ...;` add the v2 state:

```ts
  // Anti-cheat v2 (guard.ts): config, per-opponent counts, bot log, flag, integrity.
  const cfg = ctx.config ?? DEFAULT_ANTICHEAT;
  let pairs = pairsToday(base.pairs, today);
  let botLog = base.botLog ?? [];
  let flag = ctx.flagCleared ? undefined : base.flag;
  let newFlag: Flag | undefined;
  let lastIntegrity = base.lastIntegrity;
  const enforceIntegrity = cfg.integrity === 'enforce';
  /** The limit for one paid match, in the spec's order; undefined = pay in full. */
  const limitFor = (opp: string | undefined, bot: boolean, integrity: string | undefined): Limit | undefined => {
    if (opp && pairCapped(pairs, opp, cfg.pairLimit)) return 'pair';
    if (bot && cfg.detect === 'enforce' && activeFlag(flag, now)) return 'flag';
    if (enforceIntegrity && integrity !== 'ok') return 'integrity';
    return undefined;
  };
  const onlineIntegrity = () => (lastIntegrity && now - lastIntegrity.at < TICKET_TTL_MS ? lastIntegrity.verdict : undefined);
  const opponentIn = (id: string) => {
    const d = matches[id];
    return d ? d.players.find((p) => p !== uid) : undefined;
  };
  /** Pays one decided online match (payLoss/payWin) through the limits. */
  const payOnline = (ev: MatchEvent, won: boolean): MatchReward => {
    if (ev.mode !== 'online') return eco.reportMatch({ ...ev, won }); // friendly duels: XP only already
    const opp = opponentIn(ev.matchId!);
    const lim = limitFor(opp, false, onlineIntegrity());
    if (!lim && opp) pairs = countPair(pairs, opp);
    return eco.reportMatch({ ...ev, won }, lim ? { xpOnly: lim } : {});
  };
```

6. In the pending-wins loop replace

```ts
    settled[p.matchId] = v === 'drop' ? eco.recordResult(p.matchId, true) : eco.reportMatch({ ...p.event, won: v === 'payWin' });
```

with

```ts
    settled[p.matchId] = v === 'drop' ? eco.recordResult(p.matchId, true) : payOnline(p.event, v === 'payWin');
```

7. In `report`, the bot/practice branch. Replace

```ts
      const botId = ev.mode === 'bot' ? tickets.find((x) => x.id === id && x.mode === 'bot')?.botId : undefined;
      const t = takeTicket(tickets, id, ev.mode, now);
```

with

```ts
      const ticket = ev.mode === 'bot' ? tickets.find((x) => x.id === id && x.mode === 'bot') : undefined;
      const botId = ticket?.botId;
      const t = takeTicket(tickets, id, ev.mode, now);
```

and replace the final line of that branch

```ts
      return pays ? eco.reportMatch(ev) : eco.recordResult(id, ev.won);
```

with

```ts
      if (!pays) return eco.recordResult(id, ev.won);
      if (ev.mode !== 'bot') return eco.reportMatch(ev); // practice: the engine pays nothing
      botLog = logBotMatch(botLog, { at: now, won: ev.won, scores: ev.scores, ms: now - (ticket?.issuedAt ?? now), headshots: ev.headshots });
      const why = detectCheat(botLog, now);
      if (why && !activeFlag(flag, now)) {
        flag = { until: now + FLAG_MS, reason: why };
        newFlag = flag;
      }
      const lim = limitFor(botId, true, ticket?.integrity);
      if (!lim && botId) pairs = countPair(pairs, botId);
      return eco.reportMatch(ev, lim ? { xpOnly: lim } : {});
```

8. In the online branch of `report`, replace

```ts
      case 'payLoss':
        return eco.reportMatch({ ...ev, won: false });
      case 'payWin':
        pendingWins = pendingWins.filter((p) => p.matchId !== id);
        if (ev.mode === 'online') rankedWins++;
        return eco.reportMatch({ ...ev, won: true });
```

with

```ts
      case 'payLoss':
        return payOnline(ev, false);
      case 'payWin':
        pendingWins = pendingWins.filter((p) => p.matchId !== id);
        if (ev.mode === 'online') rankedWins++;
        return payOnline(ev, true);
```

9. In `startMatch`, online/friend branch: after `if (d) putMatch(id, d);` add

```ts
        if (d && ctx.integrity) lastIntegrity = { verdict: ctx.integrity.verdict, at: now };
```

In the cpu/bot branch replace

```ts
        tickets = issueTicket(tickets, a.mode, id, now, bot?.id);
```

with

```ts
        tickets = issueTicket(tickets, a.mode, id, now, bot?.id, a.mode === 'bot' ? ctx.integrity?.verdict : undefined);
```

10. The final return of `runAction` becomes:

```ts
  return {
    result,
    state: snapshotOf(prof, base.version + 1, { tickets, pendingWins, device, recentBots, boardBot: boardOut, pairs, botLog, flag, lastIntegrity }),
    matchWrites,
    rankedWins,
    botResults,
    ...(newFlag ? { newFlag } : {}),
  };
```

11. In the stale-device early return at the top of `runAction` nothing changes.

- [ ] **Step 6: Run the protocol tests, then everything**

Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts -t "anti-cheat v2"`
Expected: PASS.

Note on the flag test: the 20 matches are an hour apart (so the rate rule never fires) and use bot tickets **without** a server bot (no `bots` in the context), so the per-opponent limit never applies.

Run: `cd phaser-game && npm run typecheck && npx vitest run`
Expected: typecheck clean; all tests pass.

- [ ] **Step 7: Commit**

```bash
git add phaser-game/src/economy/anticheat.ts phaser-game/src/economy/snapshot.ts phaser-game/src/economy/protocol.ts phaser-game/src/economy/protocol.test.ts
git commit -m "Anti-cheat v2: per-opponent limit, cheat flag and integrity verdicts in the server logic"
```

---

### Task 4: The `eco` function — config, flags, integrity decoding

**Files:**
- Create: `functions/src/integrity.ts`
- Modify: `functions/src/index.ts` (imports; the `eco` transaction ~lines 154–205)
- Test: `functions/test/eco.emulator.test.ts`

**Interfaces:**
- Consumes: `readConfig`, `judgeIntegrity`, `IntegrityResult`, `DecodedPayload`, `PACKAGE_NAME` (guard.ts); `matchKeyOf`, `RunOutput.newFlag`, `ActionContext.{config, integrity, flagCleared}` (protocol.ts).
- Produces: `export async function checkIntegrity(token: string | undefined, uid: string, matchKey: string | null, now: number): Promise<IntegrityResult>` in `functions/src/integrity.ts`.

- [ ] **Step 1: Write the failing emulator test**

In `functions/test/eco.emulator.test.ts`, find how existing tests call the function (there's a helper wrapping `httpsCallable(functions, 'eco')` per signed-in user, and an admin/`firestore` handle used to seed docs — follow those exact helpers). Add:

```ts
  it('anti-cheat v2: integrity is logged as missing on the emulator and the match still pays', async () => {
    const st = await callA({ action: 'startMatch', args: { mode: 'bot', nonce: 'qa-nonce' } });
    const id = (st.result as { matchId: string }).matchId;
    expect(id).toBeTruthy();
    const log = await adminDb.doc(`integrity/${uidA}`).get();
    expect(log.get('missing')).toBeGreaterThanOrEqual(1);
    expect(log.get('lastReason')).toBe('emulator');
  });
```

Use the file's real names for `callA`, `uidA` and the admin Firestore handle (read the top of the file first; if there is no admin handle, read the doc through the emulator REST API the same way other tests check server-written docs).

- [ ] **Step 2: Run it to verify it fails**

Run: `cd /Users/bs01100/projects/my/stick-archer && JAVA_HOME=$(/usr/libexec/java_home -v 21) PATH="$(/usr/libexec/java_home -v 21)/bin:$PATH" npm --prefix functions run test:emulator`
Expected: the new test FAILS (no `integrity/{uid}` doc).

- [ ] **Step 3: Create `functions/src/integrity.ts`**

```ts
import { createHash } from 'node:crypto';
import { getApp } from 'firebase-admin/app';
import { DecodedPayload, IntegrityResult, judgeIntegrity, PACKAGE_NAME } from '../../phaser-game/src/economy/guard';

/** Lowercase hex sha256 of `uid:matchKey` — what the app put in the token's request hash. */
export const requestHashOf = (uid: string, matchKey: string) => createHash('sha256').update(`${uid}:${matchKey}`).digest('hex');

/**
 * Decodes a Standard Play Integrity token with Google (decodeIntegrityToken) and judges it
 * (guard.judgeIntegrity). Never throws: any problem is a 'missing' verdict with a reason.
 * The emulator skips the network call.
 */
export async function checkIntegrity(token: string | undefined, uid: string, matchKey: string | null, now: number): Promise<IntegrityResult> {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return { verdict: 'missing', reason: 'emulator' };
  if (!token || typeof token !== 'string' || token.length > 8000) return { verdict: 'missing', reason: 'none' };
  if (!matchKey) return { verdict: 'missing', reason: 'no-key' };
  try {
    const cred = getApp().options.credential;
    if (!cred) return { verdict: 'missing', reason: 'no-credential' };
    const { access_token } = await cred.getAccessToken();
    const res = await fetch(`https://playintegrity.googleapis.com/v1/${PACKAGE_NAME}:decodeIntegrityToken`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ integrityToken: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { verdict: 'missing', reason: `decode-${res.status}` };
    const body = (await res.json()) as { tokenPayloadExternal?: DecodedPayload };
    return judgeIntegrity(body.tokenPayloadExternal ?? null, requestHashOf(uid, matchKey), now);
  } catch {
    return { verdict: 'missing', reason: 'decode-error' };
  }
}
```

Note: `initializeApp()` in index.ts uses the default credential; on Cloud Functions that is the runtime service account. If decoding returns `decode-403` live, grant that service account access by linking the Cloud project in Play Console (Task 6 checklist) — log mode makes this safe to discover.

- [ ] **Step 4: Wire it into `index.ts`**

In `functions/src/index.ts`:

1. Imports — add to the protocol import list `matchKeyOf`, and add:

```ts
import { readConfig } from '../../phaser-game/src/economy/guard';
import { checkIntegrity } from './integrity';
```

2. Inside the `try {` block, before `const out = await db.runTransaction(...)`, add:

```ts
    // Anti-cheat v2: settings, and the Play Integrity verdict for a match start (decoded outside
    // the transaction — it's a network call and must not be retried with it).
    const cfg = readConfig((await db.doc('config/anticheat').get()).data());
    const args = (req.args ?? {}) as { integrity?: string };
    const integrity = req.action === 'startMatch' && cfg.integrity !== 'off'
      ? await checkIntegrity(args.integrity, uid, matchKeyOf(req), Date.now())
      : undefined;
```

3. Inside the transaction, after `const prev = snap.exists ? ... : null;` add:

```ts
      // The owner clears a cheat flag by deleting flags/{uid}.
      const flagCleared = prev?.flag ? !(await tx.get(db.doc(`flags/${uid}`))).exists : false;
```

4. Change the `runAction` call to pass the new context:

```ts
      const r = runAction(prev, uid, req, now, rng, linked, { matches, bots, config: cfg, integrity, flagCleared });
```

5. After `for (const [id, d] of Object.entries(r.matchWrites)) tx.set(db.doc(`matches/${id}`), d);` add:

```ts
      if (r.newFlag) tx.set(db.doc(`flags/${uid}`), { reason: r.newFlag.reason, at: now, until: r.newFlag.until });
```

6. After `await publishCard(uid, out.state);` add:

```ts
    if (integrity) {
      await db.doc(`integrity/${uid}`).set(
        { [integrity.verdict]: FieldValue.increment(1), lastReason: integrity.reason, lastAt: Date.now() },
        { merge: true },
      );
    }
```

7. Rules: `config/`, `flags/` and `integrity/` have no `match` block in `phaser-game/firestore.rules`, so clients are already denied (Firestore denies unmatched paths). Add explicit blocks anyway for clarity, after the `matches/{id}` block:

```
    // Anti-cheat v2 (eco function only): settings, cheat flags, integrity logs.
    match /config/{id} {
      allow read, write: if false;
    }
    match /flags/{uid} {
      allow read, write: if false;
    }
    match /integrity/{uid} {
      allow read, write: if false;
    }
```

- [ ] **Step 5: Run the emulator suite**

Run: `cd /Users/bs01100/projects/my/stick-archer && npm --prefix functions run typecheck && JAVA_HOME=$(/usr/libexec/java_home -v 21) PATH="$(/usr/libexec/java_home -v 21)/bin:$PATH" npm --prefix functions run test:emulator`
Expected: typecheck clean; all emulator tests pass (23).

- [ ] **Step 6: Commit**

```bash
git add functions/src/integrity.ts functions/src/index.ts functions/test/eco.emulator.test.ts phaser-game/firestore.rules
git commit -m "eco function: anti-cheat config, cheat flags and Play Integrity decoding (log mode)"
```

---

### Task 5: App side — integrity token and result messages

**Files:**
- Create: `phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/IntegrityPlugin.java`
- Modify: `phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/MainActivity.java`
- Modify: `phaser-game/android/app/build.gradle`
- Create: `phaser-game/src/native/integrity.ts`
- Modify: `phaser-game/src/economy/remote.ts` (`startMatch` ~line 177, `startBotMatch` ~line 188)
- Modify: `phaser-game/src/scenes/ResultScene.ts` (`noRewardText`)
- Test: `phaser-game/src/economy/remote.test.ts`

**Interfaces:**
- Consumes: the server accepts `startMatch` args `integrity` (token) and `nonce` (Task 3/4); `MatchReward.limited` (Task 2).
- Produces: `integrityToken(uid: string, matchKey: string): Promise<string | null>` and `setIntegrityProvider(fn)` (test hook) in `src/native/integrity.ts`.

- [ ] **Step 1: Write the failing test**

In `phaser-game/src/economy/remote.test.ts` add (the file has `setup()` returning a fake `transport` whose `call` can be wrapped):

```ts
  it('startMatch sends an integrity token bound to the match key, and a nonce for bot matches', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const { setIntegrityProvider } = await import('../native/integrity');
    const seen: string[] = [];
    setIntegrityProvider(async (uid, key) => { seen.push(`${uid}|${key}`); return 'tok'; });
    const sent: unknown[] = [];
    const real = transport.call.bind(transport);
    transport.call = async (req) => { sent.push(req.args); return real(req); };
    await facade.startBotMatch();
    await facade.startMatch('online', { matchId: 'm9', opponentUid: 'u2' });
    setIntegrityProvider(null);
    const bot = sent[0] as { nonce: string; integrity: string };
    expect(bot.integrity).toBe('tok');
    expect(bot.nonce).toMatch(/^[a-z0-9]{16,}$/);
    expect(seen[0]).toBe(`uid-1|${bot.nonce}`);
    expect(seen[1]).toBe('uid-1|m9');
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd phaser-game && npx vitest run src/economy/remote.test.ts -t "integrity token"`
Expected: FAIL — `Cannot find module '../native/integrity'`.

- [ ] **Step 3: Create `src/native/integrity.ts`**

```ts
import { Capacitor, registerPlugin } from '@capacitor/core';

/** The Android plugin (IntegrityPlugin.java): a Standard Play Integrity token for a request hash. */
interface IntegrityNative {
  token(opts: { hash: string }): Promise<{ token: string }>;
}
const Native = registerPlugin<IntegrityNative>('Integrity');

type Provider = (uid: string, matchKey: string) => Promise<string | null>;
let override: Provider | null = null;
/** Tests replace the token source; null restores the real one. */
export function setIntegrityProvider(fn: Provider | null) {
  override = fn;
}

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A Play Integrity token whose request hash is sha256(uid:matchKey) (anti-cheat v2 spec), or null
 * on the web, in debug builds without Play, on error, or after 3 s — a match never waits longer.
 */
export async function integrityToken(uid: string, matchKey: string): Promise<string | null> {
  if (override) return override(uid, matchKey);
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const hash = await sha256Hex(`${uid}:${matchKey}`);
    const timeout = new Promise<null>((res) => setTimeout(() => res(null), 3000));
    const r = await Promise.race([Native.token({ hash }).then((x) => x.token), timeout]);
    return r || null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Send token and nonce from `remote.ts`**

In `phaser-game/src/economy/remote.ts` add the import:

```ts
import { integrityToken } from '../native/integrity';
```

Add a private helper inside the class (next to `reconnectIfDown`):

```ts
  /** startMatch args for anti-cheat v2: a Play Integrity token bound to the match (and a nonce for bot matches). */
  private async integrityArgs(matchKey: string | null): Promise<Record<string, string>> {
    const nonce = matchKey ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('');
    const token = this.uid ? await integrityToken(this.uid, nonce) : null;
    return { ...(matchKey ? {} : { nonce }), ...(token ? { integrity: token } : {}) };
  }
```

In `startMatch` replace the `send` line with:

```ts
    const extra = mode === 'bot' || mode === 'online' || mode === 'friend' ? await this.integrityArgs(online?.matchId ?? null) : {};
    const r = (await this.send({ action: 'startMatch', args: { mode, ...online, ...(rematch ? { rematch: true } : {}), ...extra } })) as { ok?: boolean; matchId?: string } | null;
```

In `startBotMatch` replace the `send` line with:

```ts
    const extra = await this.integrityArgs(null);
    const r = (await this.send({ action: 'startMatch', args: { mode: 'bot', ...extra } })) as { ok?: boolean; matchId?: string; bot?: BotOpponent } | null;
```

Server-side `parse` of `startMatch` ignores unknown args, and `matchKeyOf` reads `nonce` (Task 3), so no protocol change is needed beyond Task 3.

- [ ] **Step 5: Result screen messages**

In `phaser-game/src/scenes/ResultScene.ts`, in `noRewardText`, after the `statsOnly` line add:

```ts
    if (rewards.limited === 'pair') return 'No coins vs this player again today';
    if (rewards.limited === 'flag') return 'No coins from bot matches right now';
    if (rewards.limited === 'integrity') return 'Rewards need the Google Play app';
```

- [ ] **Step 6: Android plugin**

Create `phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/IntegrityPlugin.java`:

```java
package com.mdsahal.stickarcher;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.StandardIntegrityManager;
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest;

/**
 * Anti-cheat v2: Standard Play Integrity tokens. Warms the provider at load (Google recommends
 * preparing early); token() binds a token to the request hash the game computed.
 * The Cloud project number is the google-services `gcm_defaultSenderId` string.
 */
@CapacitorPlugin(name = "Integrity")
public class IntegrityPlugin extends Plugin {
  private StandardIntegrityTokenProvider provider;

  @Override
  public void load() {
    prepare(null);
  }

  private void prepare(Runnable then) {
    int id = getContext().getResources().getIdentifier("gcm_defaultSenderId", "string", getContext().getPackageName());
    if (id == 0) return;
    long project = Long.parseLong(getContext().getString(id));
    StandardIntegrityManager mgr = IntegrityManagerFactory.createStandard(getContext());
    mgr.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build())
      .addOnSuccessListener(p -> {
        provider = p;
        if (then != null) then.run();
      })
      .addOnFailureListener(e -> {
        if (then != null) then.run();
      });
  }

  @PluginMethod
  public void token(PluginCall call) {
    String hash = call.getString("hash");
    if (hash == null) {
      call.reject("hash required");
      return;
    }
    if (provider == null) {
      prepare(() -> request(call, hash));
      return;
    }
    request(call, hash);
  }

  private void request(PluginCall call, String hash) {
    if (provider == null) {
      call.reject("integrity unavailable");
      return;
    }
    provider.request(StandardIntegrityTokenRequest.builder().setRequestHash(hash).build())
      .addOnSuccessListener(r -> {
        JSObject out = new JSObject();
        out.put("token", r.token());
        call.resolve(out);
      })
      .addOnFailureListener(e -> {
        provider = null; // expired provider: prepare again next time
        call.reject("integrity failed", e);
      });
  }
}
```

In `MainActivity.java`, in `onCreate`, **before** `super.onCreate(savedInstanceState);` add:

```java
    registerPlugin(IntegrityPlugin.class);
```

In `phaser-game/android/app/build.gradle`, inside `dependencies { ... }` add:

```gradle
    implementation "com.google.android.play:integrity:1.4.0"
```

- [ ] **Step 7: Verify**

Run: `cd phaser-game && npm run typecheck && npx vitest run`
Expected: typecheck clean; all tests pass.

Run: `cd phaser-game && JAVA_HOME=$(/usr/libexec/java_home -v 21) PATH="$(/usr/libexec/java_home -v 21)/bin:$PATH" npm run android:apk`
Expected: `BUILD SUCCESSFUL` (the Java plugin compiles against the integrity library).

- [ ] **Step 8: Commit**

```bash
git add phaser-game/src/native/integrity.ts phaser-game/src/economy/remote.ts phaser-game/src/economy/remote.test.ts phaser-game/src/scenes/ResultScene.ts phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/IntegrityPlugin.java phaser-game/android/app/src/main/java/com/mdsahal/stickarcher/MainActivity.java phaser-game/android/app/build.gradle
git commit -m "App: Play Integrity token per match start (Android plugin) and anti-cheat result messages"
```

---

### Task 6: Browser check, docs and spec refinements

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md`
- Modify: `phaser-game/docs/ECONOMY.md` (§7, §13)
- Modify: `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` (§3 economy row + automated tests row)
- Modify: `Documentation/PLAY_STORE_RELEASE.md` (checklist step 8)
- Modify: `phaser-game/README.md` (test counts)

**Interfaces:** none (documentation and verification).

- [ ] **Step 1: Emulator browser check**

Start the emulators and the emulator dev server (`.claude/launch.json` configurations `emulators` and `phaser-game-emulator`). In `http://localhost:5174/?profile=qaAC&net=local`, with an AI playing your side (see memory "Phaser Browser Testing"), play four bot matches in a row via Result → Rematch so they're against the same server bot. Expected: matches 1–3 show coins; match 4 shows "No coins vs this player again today" and XP. Then read `integrity/{uid}` in the emulator (`curl -s -H "Authorization: Bearer owner" "http://127.0.0.1:8080/v1/projects/demo-stick-archer/databases/(default)/documents/integrity/<uid>"`): `missing` ≥ 1, `lastReason` = `emulator`. Remove the `qaAC` localStorage keys afterwards.

- [ ] **Step 2: Spec refinements**

In the spec:
- Layer 1 → App: replace "with the Google Cloud project number" sentence's config note and the Owner setup line "Put the **project number** in the app config (`VITE_CLOUD_PROJECT_NUMBER`)." with: "The plugin reads the project number from the `gcm_defaultSenderId` string resource the Google Services plugin generates (it is the project number), so there is no extra config."
- Replace the three reward flags (`integrity: true`, `flagged: true`, `pairCapped: true`) with one field: "The reward carries `limited: 'integrity' | 'flag' | 'pair'`."
- Layer 2: "the last 30 paid bot matches" → "the last 31 paid bot matches (31 so 'more than 30 in an hour' is visible)".

- [ ] **Step 3: Docs**

- `ECONOMY.md` §7 (after the "Anti-cheat (built 2026-11-28…)" paragraph) add: "**Anti-cheat v2 (2026-11-29):** at most 3 paid matches a day against the same opponent (player or server bot), then XP only; bot matches pay XP only for 7 days after an impossible pattern (> 30 paid in an hour, or 20 straight 5–0 wins under 40 s each; `flags/{uid}`); Play Integrity verdicts are logged per match start (`integrity/{uid}`) and will cut unverified matches to XP only when `config/anticheat.integrity` is set to `enforce`. Spec: `docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md`."
- `ONLINE_AND_ACCOUNTS.md`: in §1 under the anti-cheat bullet add "`config/anticheat` (owner-edited: `integrity` off/log/enforce, `detect` log/enforce, `pairLimit`), `flags/{uid}` (delete to clear a cheat flag) and `integrity/{uid}` (ok/fail/missing counts) — all eco-function only."
- `PROJECT_DOCUMENTATION.md` §3: in the Economy row append "Anti-cheat v2 (2026-11-29): per-opponent limit (3/day), cheat detection with 7-day flags, Play Integrity in log mode — unit + emulator tests, emulator browser check of the limit; integrity not yet seen on a Play install." Update the automated-tests counts to the new totals printed by the runs.
- `PLAY_STORE_RELEASE.md` step 8: append "Also: App integrity → Play Integrity API → link the Google Cloud project `stick-archer-ea654` and enable the Play Integrity API there, so `integrity/{uid}` starts logging `ok`. Switch `config/anticheat.integrity` to `enforce` only after closed-test installs show `ok`."
- `phaser-game/README.md`: update the `npm test` count.

- [ ] **Step 4: Final verification**

Run: `cd phaser-game && npm run typecheck && npx vitest run`
Run: `cd /Users/bs01100/projects/my/stick-archer && JAVA_HOME=$(/usr/libexec/java_home -v 21) PATH="$(/usr/libexec/java_home -v 21)/bin:$PATH" npm --prefix functions run test:emulator`
Expected: both clean.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md phaser-game/docs/ECONOMY.md phaser-game/docs/ONLINE_AND_ACCOUNTS.md Documentation/PROJECT_DOCUMENTATION.md Documentation/PLAY_STORE_RELEASE.md phaser-game/README.md
git commit -m "Docs: anti-cheat v2"
```

Deploying (`firebase deploy --only functions:eco,firestore:rules --project prod`) is a separate step the owner approves.
