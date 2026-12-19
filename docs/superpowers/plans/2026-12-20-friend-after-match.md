# Add friend after an online match, with human-like bot friends — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After an online match the player can send the opponent a friend request from the result screen, and bot opponents answer, gift and challenge like people.

**Architecture:** The friend request itself already works for bots (`friendRequest` → `bots/<id>.pending` → answer applied lazily on the player's next social call). This plan (1) replaces the flat 70/15/15 bot answer with a pure, match-aware model in a new `src/economy/botFriends.ts`, (2) adds the result-screen button and a quick-answer refresh on the client, (3) lets bot friends send the daily gift lazily inside `socialCall`, and (4) adds one scheduled function, `botFriendsPing`, that lets an online bot friend send a friendly-duel invite. No stored bot field changes.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest, Firebase Functions v2 (`asia-south1`), Firestore, Firebase emulators (JDK 21).

**Spec:** `docs/superpowers/specs/2026-12-20-friend-after-match-design.md`

## Global Constraints

- Never change a stored bot's level, xp, wins, losses, skill, archer, name, country, id, `activeFrom`, `activeHours` or `style`. Everything new is derived from the bot id or lives in the player's `social/<uid>` doc.
- Gameplay rules do not change. `src/net/match.ts` is not touched; bot friendly duels run in the local referee.
- A bot is never distinguishable from a human on screen: one button, one set of labels.
- Existing caps stay: 20 requests per UTC day, 100 friends, inbox 50, 10 collects a day, invite 60 s (`SOCIAL` in `src/economy/social.ts`).
- Bot answers, gifts and challenges happen only inside the bot's own play hours (`botActive`), and never for a lapsed bot.
- Do not flip any `config/*` document, create accounts or play matches on the live project.
- Work on branch `friend-after-match` (never directly on `main`). One merge to `main` at the end, then deploy `functions` and `firestore` with `--project prod` (CLAUDE.md §5).
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Definition of done per CLAUDE.md §2: `npm run typecheck` and `npm test` in `phaser-game/` (and `npx tsc --noEmit` plus the emulator tests in `functions/`), browser check, QA rows, docs.

## Deviations from the spec (found while reading the code)

1. **Gift amount:** the spec says 20 coins; `SOCIAL.giftCoins` is 100. The plan uses the constant, never a literal.
2. **Gift chance:** the spec formula `0.2 + 0.6 * f` gives 0.32–0.74. To match "about one day in five up to most days" the plan uses `giftChance(f) = 0.2 + (f - 0.2) * (0.6 / 0.7)` (0.2–0.8).
3. **Result screen condition:** a bot-fallback match has `r.mode === 'bot'`, not `'online'`. The button shows for `'online'` and `'bot'`.
4. **Invitee side of a bot challenge needs no new client work:** `MatchmakingScene` already starts a local bot match for any private room starting with `l:` (`startFriendBot`), and `installInvitePopup` already routes accept to it.
5. **Quick answers:** the 60 s heartbeat (`SocialClient.beat`) only writes presence and never calls `social`, so a lazily applied answer would never appear on its own. Task 2 makes the heartbeat refresh while a request is waiting.
6. **`after` shape:** `{ won: boolean, margin: number }` with `margin = my score − opponent score` (signed, clamped to ±`MATCH.scoreToWin`). `rounds` is dropped: the match length is the constant `MATCH.scoreToWin` (5).
7. **Bot gifts are capped** at 2 per player per UTC day (`BOT_GIFTS_PER_DAY`) and never come on the day the bot became a friend.
8. **Heartbeat poll is limited** to requests younger than 10 minutes (`ANSWER_WATCH_MS`) and not during a match.
9. **The answer seed uses an epoch week** (weeks start Thursday), not an ISO week.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/economy/botFriends.ts` (new) | Pure bot-as-friend model: `friendliness`, `parseAfter`, `acceptChance`, `botAnswer`, `giftChance`, `botGiftDue`, `applyBotGifts`, `challengeChance`. Replaces `botAnswer` in `bots.ts`. |
| `phaser-game/src/economy/botFriends.test.ts` (new) | Unit tests for all of the above. |
| `phaser-game/src/economy/bots.ts` / `bots.test.ts` | Remove old `botAnswer` and its describe block. |
| `phaser-game/src/economy/social.ts` | `SocialDoc` gains optional `botGifts`, `botChallengeDay`; new pure `friendOffer`. |
| `phaser-game/src/social/client.ts` | `request(target, after?)`, heartbeat refresh while a request waits, `onNewFriend`. |
| `phaser-game/src/scenes/ResultScene.ts` | The ADD FRIEND button. |
| `phaser-game/src/ui/invite.ts` | Toast when a bot or player accepts my request. |
| `functions/src/index.ts` | `socialCall` uses the new `botAnswer(…, after)` and `applyBotGifts`; exports `botFriendsPing`. |
| `functions/src/botFriends.ts` (new) | `runBotFriendsPing(db, now, rng)`. |
| `functions/test/botFriends.emulator.test.ts` (new) | Emulator tests for the ping and the request/answer path. |
| `phaser-game/firestore.indexes.json` | Composite index on `presence (state, at)`. |
| docs | `ECONOMY.md` §10, `ONLINE_AND_ACCOUNTS.md`, `QA_TEST_PLAN.md` §18, `QA_BOT_PLAYERS_PHONE.md`, `DECISIONS.md`, `PROJECT_DOCUMENTATION.md` §3. |

---

### Task 1: Bot answer model (pure) and server wiring

**Files:**
- Create: `phaser-game/src/economy/botFriends.ts`
- Create: `phaser-game/src/economy/botFriends.test.ts`
- Modify: `phaser-game/src/economy/bots.ts:361-370` (delete `botAnswer`), `phaser-game/src/economy/bots.test.ts:353-382` (delete its `botAnswer` import and describe)
- Modify: `functions/src/index.ts:10` and `:134`
- Modify: `functions/test/bots.emulator.test.ts:10` (import)

**Interfaces:**
- Consumes: `botActive`, `BotDoc`, `hashStr`, `mulberry32`, `PendingAnswer` from `bots.ts`; `DAY_MS` from `economy.ts`; `MATCH` from `../config`.
- Produces (used by Tasks 2–4):
  - `interface AfterMatch { won: boolean; margin: number }`
  - `parseAfter(v: unknown): AfterMatch | null`
  - `friendliness(botId: string): number` (0.2–0.9)
  - `acceptChance(botId: string, after: AfterMatch | null): number`
  - `botAnswer(botId: string, requester: string, d: BotDoc, now: number, after?: AfterMatch | null): PendingAnswer`

- [x] **Step 1: Branch**

```bash
cd /Users/bs01100/projects/my/stick-archer
git checkout friend-after-match-spec && git checkout -b friend-after-match
```

- [x] **Step 2: Write the failing tests**

Create `phaser-game/src/economy/botFriends.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { botActive, makeBot } from './bots';
import { acceptChance, AfterMatch, botAnswer, friendliness, parseAfter } from './botFriends';
import { DAY_MS } from './economy';

const HOUR = 3_600_000;
const T = DAY_MS * 20_000 + 12 * HOUR; // noon UTC
const d = { ...makeBot(2, T).doc, lapsed: false, activeFrom: 8, activeHours: 6 }; // awake 08–14 UTC
const ids = Array.from({ length: 60 }, (_, i) => `bot${i}`);

describe('parseAfter', () => {
  it('accepts a result and clamps the margin', () => {
    expect(parseAfter({ won: true, margin: 3 })).toEqual({ won: true, margin: 3 });
    expect(parseAfter({ won: false, margin: -99 })).toEqual({ won: false, margin: -5 });
    expect(parseAfter({ won: true, margin: 2.6 })).toEqual({ won: true, margin: 3 });
  });
  it('rejects anything else', () => {
    for (const v of [null, undefined, 5, 'x', {}, { won: 'y', margin: 1 }, { won: true, margin: NaN }, { won: true }]) {
      expect(parseAfter(v)).toBeNull();
    }
  });
});

describe('friendliness and acceptChance', () => {
  it('friendliness is stable and within 0.2–0.9', () => {
    for (const id of ids) {
      expect(friendliness(id)).toBe(friendliness(id));
      expect(friendliness(id)).toBeGreaterThanOrEqual(0.2);
      expect(friendliness(id)).toBeLessThanOrEqual(0.9);
    }
    expect(new Set(ids.map(friendliness)).size).toBeGreaterThan(50);
  });
  it('bots differ: some rarely accept, some nearly always', () => {
    const cs = ids.map((id) => acceptChance(id, null));
    expect(Math.min(...cs)).toBeLessThan(0.35);
    expect(Math.max(...cs)).toBeGreaterThan(0.75);
  });
  it('the match nudges the chance', () => {
    const f = friendliness('x');
    const narrowWin: AfterMatch = { won: true, margin: 1 };
    const narrowLoss: AfterMatch = { won: false, margin: -1 };
    const wideWin: AfterMatch = { won: true, margin: 4 };
    const wideLoss: AfterMatch = { won: false, margin: -4 };
    expect(acceptChance('x', narrowWin)).toBeCloseTo(Math.min(0.95, f + 0.18), 5);
    expect(acceptChance('x', narrowLoss)).toBeCloseTo(Math.min(0.95, f + 0.06), 5);
    expect(acceptChance('x', wideWin)).toBeCloseTo(f, 5);
    expect(acceptChance('x', wideLoss)).toBeCloseTo(f, 5);
    expect(acceptChance('x', wideWin)).toBeLessThan(acceptChance('x', narrowWin));
  });
  it('stays within 5–95%', () => {
    for (const id of ids) for (const a of [null, { won: true, margin: 1 }, { won: true, margin: 5 }, { won: false, margin: -1 }] as const) {
      const c = acceptChance(id, a);
      expect(c).toBeGreaterThanOrEqual(0.05);
      expect(c).toBeLessThanOrEqual(0.95);
    }
  });
});

describe('botAnswer', () => {
  it('is deterministic per bot, requester and week', () => {
    expect(botAnswer('b', 'u1', d, T)).toEqual(botAnswer('b', 'u1', d, T));
  });
  it('asking again on another day of the same week cannot re-roll the answer', () => {
    // the answer (accept / decline / ignore) is seeded per week, so a re-ask at +2 days says the same thing
    for (let i = 0; i < 200; i++) {
      expect(botAnswer('b', `u${i}`, d, T + 2 * DAY_MS).answer).toBe(botAnswer('b', `u${i}`, d, T).answer);
    }
  });
  it('accepts about 50–62% across bots, and the rest is mostly silence', () => {
    const n = { accept: 0, decline: 0, ignore: 0 };
    let total = 0;
    for (const id of ids) for (let i = 0; i < 50; i++, total++) n[botAnswer(id, `u${i}`, d, T).answer]++;
    expect(n.accept / total).toBeGreaterThan(0.5);
    expect(n.accept / total).toBeLessThan(0.62);
    expect(n.decline).toBeGreaterThan(0);
    expect(n.ignore).toBeGreaterThan(n.decline);
  });
  it('a lapsed bot never answers', () => {
    for (let i = 0; i < 30; i++) expect(botAnswer('b', `u${i}`, { ...d, lapsed: true }, T).answer).toBe('ignore');
  });
  it('an awake bot: about 12% within 2.5 min, the rest inside the window, about 20% a day later', () => {
    let quick = 0;
    let later = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
      const a = botAnswer('b', `u${i}`, d, T);
      const wait = a.at - T;
      expect(wait).toBeGreaterThanOrEqual(20_000);
      if (wait <= 150_000) quick++;
      else if (wait >= 19 * HOUR) later++;
      else {
        expect(wait).toBeGreaterThanOrEqual(180_000);
        expect(wait).toBeLessThanOrEqual(2 * HOUR); // the window closes at 14:00, two hours after noon
      }
      expect(botActive(d, a.at)).toBe(true);
    }
    expect(quick / N).toBeGreaterThan(0.09);
    expect(quick / N).toBeLessThan(0.15);
    expect(later / N).toBeGreaterThan(0.15);
    expect(later / N).toBeLessThan(0.25);
  });
  it('a sleeping bot answers only once its window has opened', () => {
    const night = DAY_MS * 20_000 + 2 * HOUR; // six hours before 08:00
    for (let i = 0; i < 200; i++) {
      const a = botAnswer('b', `u${i}`, d, night);
      expect(a.at - night).toBeGreaterThanOrEqual(6 * HOUR);
      expect(botActive(d, a.at)).toBe(true);
    }
  });
});
```

Note: `T` is a Thursday-aligned epoch day (20 000 days), and `T + 2 * DAY_MS` must fall in the same `Math.floor(now / WEEK_MS)` bucket. If it does not (the week boundary is every 7th epoch day), use `T + DAY_MS` and `T - DAY_MS` instead and keep whichever pair shares a bucket; assert the bucket equality in the test with `expect(Math.floor((T + 2 * DAY_MS) / (7 * DAY_MS))).toBe(Math.floor(T / (7 * DAY_MS)))` so a wrong choice fails loudly.

- [x] **Step 3: Run the tests to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts`
Expected: FAIL with "Cannot find module './botFriends'".

- [x] **Step 4: Write the implementation**

Create `phaser-game/src/economy/botFriends.ts`:

```ts
import { MATCH } from '../config';
import { botActive, BotDoc, hashStr, mulberry32, PendingAnswer } from './bots';
import { DAY_MS } from './economy';

/**
 * How a server bot behaves as someone's friend (docs/superpowers/specs/2026-12-20-friend-after-match-design.md).
 * Pure: every number is derived from the bot id, the player and the time, so nothing new is stored on a bot
 * and repeat calls agree.
 */
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
const WEEK_MS = 7 * DAY_MS;

/** The match the request follows, from the requester's side: `margin = my score − their score`. */
export interface AfterMatch {
  won: boolean;
  margin: number;
}

/** Client-supplied, so shape-checked and clamped. Faking it only changes the odds with one bot. */
export function parseAfter(v: unknown): AfterMatch | null {
  if (!v || typeof v !== 'object') return null;
  const a = v as Record<string, unknown>;
  if (typeof a.won !== 'boolean' || typeof a.margin !== 'number' || !Number.isFinite(a.margin)) return null;
  const max = MATCH.scoreToWin;
  return { won: a.won, margin: Math.max(-max, Math.min(max, Math.round(a.margin))) };
}

/** 0.2–0.9: the base chance this bot accepts a request. */
export const friendliness = (botId: string): number => 0.2 + 0.7 * mulberry32(hashStr(`${botId}|friendly`))();

/** Friendliness, nudged by the match: a bot that lost to you or had a close game is warmer; a blow-out cools it. */
export function acceptChance(botId: string, after: AfterMatch | null): number {
  let p = friendliness(botId);
  if (after) {
    const gap = Math.abs(after.margin);
    if (after.won) p += 0.12;
    if (gap <= 1) p += 0.06;
    if (after.won && gap >= Math.ceil(MATCH.scoreToWin / 2)) p -= 0.12;
  }
  return Math.min(0.95, Math.max(0.05, p));
}

/** The start (ms) of the bot's next play window strictly after `t` when it is not active at `t`. */
function nextWindowStart(d: BotDoc, t: number): number {
  const hour = new Date(t).getUTCHours();
  return Math.floor(t / HOUR_MS) * HOUR_MS + ((d.activeFrom - hour + 24) % 24) * HOUR_MS;
}

/** When the window the bot is in at `t` closes. Only meaningful while `botActive(d, t)`. */
function windowEnd(d: BotDoc, t: number): number {
  const hour = new Date(t).getUTCHours();
  const left = d.activeHours - ((hour - d.activeFrom + 24) % 24);
  return Math.floor(t / HOUR_MS) * HOUR_MS + left * HOUR_MS;
}

/** `t` if the bot is playing then, otherwise a random moment in its next window. */
function intoWindow(d: BotDoc, t: number, r: () => number): number {
  return botActive(d, t) ? t : nextWindowStart(d, t) + Math.floor(r() * d.activeHours * HOUR_MS);
}

/**
 * How a bot answers a friend request, decided when it arrives. Seeded per (bot, requester, week): asking again
 * the next day cannot re-roll it. Always lands inside the bot's own play hours.
 */
export function botAnswer(botId: string, requester: string, d: BotDoc, now: number, after: AfterMatch | null = null): PendingAnswer {
  const r = mulberry32(hashStr(`${botId}|${requester}|w${Math.floor(now / WEEK_MS)}`));
  const answer: PendingAnswer['answer'] = d.lapsed ? 'ignore' : r() < acceptChance(botId, after) ? 'accept' : r() < 0.4 ? 'decline' : 'ignore';
  const awake = !d.lapsed && botActive(d, now);
  const t = r();
  let at: number;
  if (awake && t < 0.12) {
    at = now + 20_000 + Math.floor(r() * 130_000); // while the player is still in the menus
  } else if (t < 0.8) {
    // 3 min – 3 h, from now when awake (never past the window's end), otherwise from the next window start.
    const left = awake ? windowEnd(d, now) - now : 0;
    if (awake && left > 4 * MIN_MS) at = now + 3 * MIN_MS + Math.floor(r() * Math.min(177 * MIN_MS, left - 4 * MIN_MS));
    else at = nextWindowStart(d, awake ? windowEnd(d, now) : now) + 3 * MIN_MS + Math.floor(r() * Math.min(177 * MIN_MS, d.activeHours * HOUR_MS - 3 * MIN_MS));
  } else {
    at = intoWindow(d, now + (20 + r() * 10) * HOUR_MS, r); // a day later
  }
  return { answer, at };
}
```

Then delete `botAnswer` (and its doc comment, `bots.ts:361-370`) from `phaser-game/src/economy/bots.ts`, and delete the `import { botAnswer } from './bots';` line plus the whole `describe('botAnswer', …)` block at the end of `phaser-game/src/economy/bots.test.ts`.

In `functions/src/index.ts` change the import on line 10 (remove `botAnswer`) and add a new import, then change the request wiring on line 134:

```ts
import { BOT_IDS, BotDoc, botBoardRow, botPower, botPresence, recordBotMatch, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { botAnswer, parseAfter } from '../../phaser-game/src/economy/botFriends';
```

```ts
      botWrites[otherUid] = {
        ...d,
        pending: { ...d.pending, [uid]: botAnswer(otherUid, uid, botDocs[otherUid]!, botNow, parseAfter((req.args as { after?: unknown } | undefined)?.after)) },
      };
```

In `functions/test/bots.emulator.test.ts` change line 10 to import `botAnswer` from the new module:

```ts
import { BOT_IDS, BotDoc, BotDocV1, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { botAnswer } from '../../phaser-game/src/economy/botFriends';
```

- [x] **Step 5: Run the tests and typecheck**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts src/economy/bots.test.ts && npm run typecheck && cd ../functions && npx tsc --noEmit`
Expected: all PASS, no type errors. If the accept-rate bounds fail by a hair, print the measured rate first; do not widen the bounds by more than 0.02 without checking the formula (mean friendliness is 0.55; the unnudged rate should sit near it).

- [x] **Step 6: Commit**

```bash
git add phaser-game/src/economy/botFriends.ts phaser-game/src/economy/botFriends.test.ts phaser-game/src/economy/bots.ts phaser-game/src/economy/bots.test.ts functions/src/index.ts functions/test/bots.emulator.test.ts
git commit -m "$(printf 'Bots answer friend requests by their own friendliness, the match and the clock\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
```

---

### Task 2: Result-screen button and quick answers on the client

**Files:**
- Modify: `phaser-game/src/economy/social.ts` (add `friendOffer`, optional doc fields)
- Modify: `phaser-game/src/economy/social.test.ts`
- Modify: `phaser-game/src/social/client.ts` (`request`, `beat`, `onNewFriend`)
- Modify: `phaser-game/src/social/client.test.ts`
- Modify: `phaser-game/src/scenes/ResultScene.ts` (button)
- Modify: `phaser-game/src/ui/invite.ts` (toast)

**Interfaces:**
- Consumes: `AfterMatch` shape from Task 1 (plain object `{ won, margin }`); `social.view`, `social.respond`, `social.request` from `SocialClient`.
- Produces: `friendOffer(me: SocialDoc, themUid: string): 'add' | 'sent' | 'accept' | 'friends'`; `SocialDoc.botGifts?: Record<string, number>` and `SocialDoc.botChallengeDay?: number` (used by Tasks 3 and 4); `SocialClient.onNewFriend(fn: (uid: string) => void): () => void`; `SocialClient.request(target, after?)`.

- [x] **Step 1: Write the failing tests**

Append to `phaser-game/src/economy/social.test.ts` (add `friendOffer` to the import list from `./social`):

```ts
describe('friendOffer', () => {
  it('says what the result-screen button should offer', () => {
    const me = freshSocial('AAAAAAAA');
    expect(friendOffer(me, 'x')).toBe('add');
    expect(friendOffer({ ...me, requestsOut: { x: { at: 1 } } }, 'x')).toBe('sent');
    expect(friendOffer({ ...me, requestsIn: { x: { at: 1 } } }, 'x')).toBe('accept');
    expect(friendOffer({ ...me, friends: { x: { since: 1 } } }, 'x')).toBe('friends');
  });
});
```

In `phaser-game/src/social/client.test.ts` add `vi` to the vitest import, `HEARTBEAT_MS` to the `./client` import, and append inside `describe('social client', …)`:

```ts
  it('tells listeners when someone I asked becomes my friend', async () => {
    const s = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: 0 } } }) } });
    const seen: string[] = [];
    s.client.onNewFriend((u) => seen.push(u));
    s.signIn('me');
    await tick();
    await tick();
    s.pushSocial(doc({ friends: { bot1: { since: T } } }));
    expect(seen).toEqual(['bot1']);
    s.pushSocial(doc({ friends: { bot1: { since: T } } }));
    expect(seen).toEqual(['bot1']); // announced once
  });

  it('does not announce friends I accepted myself', async () => {
    const s = setup({ social: { ok: true, social: doc({ requestsIn: { p1: { at: 0 } } }) } });
    const seen: string[] = [];
    s.client.onNewFriend((u) => seen.push(u));
    s.signIn('me');
    await tick();
    await tick();
    s.pushSocial(doc({ friends: { p1: { since: T } } }));
    expect(seen).toEqual([]);
  });

  it('while a request is waiting, each heartbeat looks for the answer', async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ social: { ok: true, social: doc({ requestsOut: { bot1: { at: 0 } } }) } });
      s.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      const before = s.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + 10);
      expect(s.calls.filter((c) => c === 'social').length).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('with nothing waiting, the heartbeat does not call the server', async () => {
    vi.useFakeTimers();
    try {
      const s = setup({ social: { ok: true, social: doc({}) } });
      s.signIn('me');
      await vi.advanceTimersByTimeAsync(10);
      const before = s.calls.filter((c) => c === 'social').length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
      expect(s.calls.filter((c) => c === 'social').length).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a request can carry the match it follows', async () => {
    const s = setup({ friendRequest: { ok: true, friends: false } });
    const r = await s.client.request({ uid: 'bot1' }, { won: true, margin: 2 });
    expect(r.ok).toBe(true);
    expect(s.callArgs.at(-1)).toEqual({ uid: 'bot1', after: { won: true, margin: 2 } });
    await s.client.request({ uid: 'bot2' });
    expect(s.callArgs.at(-1)).toEqual({ uid: 'bot2' }); // no `after` key when none is given
  });
```

First change the harness in the same file so it records the arguments: in `setup`, add `const callArgs: unknown[] = [];`, change `call: async (action) => {` to `call: async (action, args) => {` with `callArgs.push(args);` as its first line, and add `callArgs` to the object `setup` returns (`return { client, calls, callArgs, signIn: …`).

- [x] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/social.test.ts src/social/client.test.ts`
Expected: FAIL (`friendOffer` is not exported; `onNewFriend` is not a function).

- [x] **Step 3: Implement**

In `phaser-game/src/economy/social.ts`, extend `SocialDoc` (after `openInvite`) and add `friendOffer`:

```ts
  /** This player's one open challenge. */
  openInvite: { id: string; expiresAt: number } | null;
  /** Bots that sent me their daily gift: botId → UTC day of the last one (absent on older docs). */
  botGifts?: Record<string, number>;
  /** UTC day a bot last challenged me (at most one a day; absent on older docs). */
  botChallengeDay?: number;
}
```

```ts
/** What the "add friend" button on the result screen offers for this opponent. */
export type FriendOffer = 'add' | 'sent' | 'accept' | 'friends';
export function friendOffer(me: SocialDoc, themUid: string): FriendOffer {
  if (me.friends[themUid]) return 'friends';
  if (me.requestsOut[themUid]) return 'sent';
  if (me.requestsIn[themUid]) return 'accept';
  return 'add';
}
```

In `phaser-game/src/social/client.ts`:

```ts
  private friendFns = new Set<(uid: string) => void>();
```
```ts
  /** Someone I asked has become my friend (a bot's answer arrives while the app is open). */
  onNewFriend(fn: (uid: string) => void) {
    this.friendFns.add(fn);
    return () => this.friendFns.delete(fn);
  }

  private noteFriends(prev: SocialDoc | null, next: SocialDoc) {
    if (!prev) return;
    for (const u of Object.keys(next.friends)) if (!prev.friends[u] && prev.requestsOut[u]) this.friendFns.forEach((fn) => fn(u));
  }
```
In `onSocial(d)` call `this.noteFriends(this.view, d)` before `this.view = d`. In `act`, change the update block to:

```ts
    if (r.social && !same(this.view, r.social)) {
      this.noteFriends(this.view, r.social);
      this.view = r.social;
      this.changed();
    }
```
Replace `beat()`:

```ts
  private beat() {
    if (!this.uid || (typeof document !== 'undefined' && document.hidden)) return;
    void this.deps.account.setPresence({ name: this.deps.name(), state: this.state });
    // A bot's answer is applied on my next social call, so while a request is waiting I look once a minute.
    if (this.heartbeat && this.view && Object.keys(this.view.requestsOut).length) void this.refresh();
  }
```
Replace `request`:

```ts
  request(target: { code?: string; uid?: string }, after?: { won: boolean; margin: number }) {
    return this.act<{ friends: boolean }>('friendRequest', after ? { ...target, after } : target);
  }
```

In `phaser-game/src/scenes/ResultScene.ts` add imports `import { friendOffer } from '../economy/social';` and `import { social } from '../social';`, a constant `const FRIEND_Y = 930;` next to `REWARD_Y`, the method below, and include the button in `finals`:

```ts
    const friend = this.friendButton(r);
    const finals: Phaser.GameObjects.Container[] = [side, cont, ...(friend ? [friend] : [])];
```
(replace the existing `const finals …` line), and add this method to the class:

```ts
  /** ADD FRIEND under REMATCH after an online or bot-fallback match (human and bot look the same). */
  private friendButton(r: MatchResult): Button | null {
    const uid = r.opponent.uid;
    if (!uid || r.friendly || !social.enabled || !social.view) return null;
    if (r.mode !== 'online' && r.mode !== 'bot') return null;
    let offer = friendOffer(social.view, uid);
    const label = () => ({ add: 'ADD FRIEND', sent: 'REQUEST SENT', accept: 'ACCEPT FRIEND', friends: 'FRIENDS' })[offer];
    const btn = makeButton(this, RIGHT_X, FRIEND_Y, 290, 72, label(), () => {
      if (offer === 'sent' || offer === 'friends') return;
      const done = offer === 'accept' ? social.respond(uid, true) : social.request({ uid }, { won: r.won, margin: r.scores[0] - r.scores[1] });
      void done.then((res) => {
        if (!this.sys.isActive()) return;
        if (!res.ok) return toast(this, res.reason, CSS.danger);
        offer = res.friends ? 'friends' : 'sent';
        btn.setLabel(label());
      });
    }, { skin: 'lime', size: 26 });
    return btn;
  }
```

In `phaser-game/src/ui/invite.ts` add `import { profile } from '../state/save';` extended to the existing `nowMs` import (`import { nowMs, profile } from '../state/save';`) and, inside `installInvitePopup`, after the `social.onInvite(...)` call:

```ts
  social.onNewFriend((uid) => {
    const scene = game.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Boot');
    if (!scene || BUSY.has(scene.sys.settings.key)) return;
    const name = profile.recentOpponents?.find((o) => o.uid === uid)?.name || social.presence[uid]?.name || 'A player';
    toast(scene, `${name} accepted your request`, CSS.gold);
  });
```

- [x] **Step 4: Run tests, typecheck**

Run: `cd phaser-game && npx vitest run src/economy/social.test.ts src/social/client.test.ts && npm run typecheck`
Expected: PASS, no type errors. (If `Button` has no `setLabel` typing issue, it is the same API `adBtn.setLabel` already uses in this file.)

- [x] **Step 5: Look at it in the browser**

Start the emulators and dev server as in the memory note `phaser_browser_testing` (JDK 21: `firebase emulators:start --only auth,firestore,functions --project demo-stick-archer`, then `npm run dev:emulator -- --port 5174`; sign in with the `signInWithCredential` trick, `?profile=<name>`, pump `__game.loop.step`, `window.SharedWorker = undefined` so the bot fallback runs). Play one bot-fallback match to the end. Expected: ADD FRIEND sits under REMATCH, not overlapping CONTINUE; pressing it changes the label to REQUEST SENT; the Friends tab shows nothing wrong. Take a screenshot at the 1920×1080 safe area; if the button collides with the "Rematch" note or CONTINUE, move `FRIEND_Y` and re-check. Then clear the pending bot answer by hand (see Task 5 verification) and confirm the toast.

- [x] **Step 6: Commit**

```bash
git add phaser-game/src
git commit -m "$(printf 'Result screen: add the opponent as a friend; quick bot answers show up\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
```

---

### Task 3: Bots send the daily gift

**Files:**
- Modify: `phaser-game/src/economy/botFriends.ts` (append `giftChance`, `botGiftDue`, `applyBotGifts`)
- Modify: `phaser-game/src/economy/botFriends.test.ts`
- Modify: `functions/src/index.ts` (call `applyBotGifts` in `socialCall`)
- Modify: `functions/test/botFriends.emulator.test.ts` (created in Task 4; if working in order, create it here with this test)

**Interfaces:**
- Consumes: `friendliness`, `SocialDoc.botGifts` (Task 2), `SOCIAL.giftCoins`, `SOCIAL.giftExpiryMs`, `SOCIAL.inboxMax`, `Gift` from `social.ts`.
- Produces: `giftChance(f: number): number`; `botGiftDue(d: BotDoc, botId: string, uid: string, now: number, giftedYesterday: boolean): boolean`; `applyBotGifts(me: SocialDoc, uid: string, bots: Record<string, BotDoc>, now: number): SocialDoc` (returns the same object when nothing changed).

- [x] **Step 1: Write the failing tests**

Add to the imports of `botFriends.test.ts`: `applyBotGifts, botGiftDue, giftChance` from `./botFriends`, and `freshSocial, SOCIAL` from `./social`. Append:

```ts
describe('bot gifts', () => {
  const noon = DAY_MS * 20_000 + 12 * HOUR; // inside d's 08–14 window
  const early = DAY_MS * 20_000 + 3 * HOUR; // before it opens
  it('giftChance runs from one day in five to most days', () => {
    expect(giftChance(0.2)).toBeCloseTo(0.2, 5);
    expect(giftChance(0.9)).toBeCloseTo(0.8, 5);
  });
  it('never before the bot’s window opens that day, never from a lapsed bot', () => {
    for (let i = 0; i < 100; i++) {
      expect(botGiftDue(d, `b${i}`, 'u', early, false)).toBe(false);
      expect(botGiftDue({ ...d, lapsed: true }, `b${i}`, 'u', noon, false)).toBe(false);
    }
  });
  it('is deterministic per bot, player and day, and a gift back raises the odds', () => {
    expect(botGiftDue(d, 'b', 'u', noon, false)).toBe(botGiftDue(d, 'b', 'u', noon, false));
    let plain = 0;
    let back = 0;
    for (let i = 0; i < 2000; i++) {
      if (botGiftDue(d, `b${i % 60}`, `u${i}`, noon, false)) plain++;
      if (botGiftDue(d, `b${i % 60}`, `u${i}`, noon, true)) back++;
    }
    expect(plain / 2000).toBeGreaterThan(0.4);
    expect(plain / 2000).toBeLessThan(0.6);
    expect(back).toBeGreaterThan(plain);
  });
  it('adds one gift per bot friend per day, with a stable id, and is idempotent', () => {
    let me = { ...freshSocial('AAAAAAAA'), friends: Object.fromEntries(ids.map((id) => [id, { since: 0 }])) };
    me = applyBotGifts(me, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon);
    expect(me.inbox.length).toBeGreaterThan(0);
    expect(me.inbox.length).toBeLessThanOrEqual(SOCIAL.inboxMax);
    for (const g of me.inbox) {
      expect(g.amount).toBe(SOCIAL.giftCoins);
      expect(g.expiresAt).toBe(noon + SOCIAL.giftExpiryMs);
      expect(g.id).toBe(`${g.from}-${Math.floor(noon / DAY_MS)}`);
    }
    const again = applyBotGifts(me, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon + 5 * 60_000);
    expect(again).toBe(me); // nothing new, same object
    // a collected gift must not come back the same day
    const collected = { ...me, inbox: [] };
    expect(applyBotGifts(collected, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon + 60_000)).toBe(collected);
  });
  it('a human friend or an unknown id never produces a gift', () => {
    const me = { ...freshSocial('AAAAAAAA'), friends: { human1: { since: 0 } } };
    expect(applyBotGifts(me, 'u', {}, noon)).toBe(me);
  });
});
```

- [x] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts`
Expected: FAIL (`giftChance` is not exported).

- [x] **Step 3: Implement**

Add the imports `import { Gift, SOCIAL, SocialDoc } from './social';` to `botFriends.ts` (merge with the existing `./social` import if one exists) and append:

```ts
/** Chance a friendly bot sends today's gift: one day in five at the least friendly, four in five at the most. */
export const giftChance = (f: number): number => 0.2 + (f - 0.2) * (0.6 / 0.7);

/** Does this bot send `uid` a gift today? Seeded per (bot, player, UTC day); only once its window has opened. */
export function botGiftDue(d: BotDoc, botId: string, uid: string, now: number, giftedYesterday: boolean): boolean {
  if (d.lapsed) return false;
  const day = Math.floor(now / DAY_MS);
  if (now < day * DAY_MS + d.activeFrom * HOUR_MS) return false;
  const p = Math.min(0.95, giftChance(friendliness(botId)) + (giftedYesterday ? 0.2 : 0));
  return mulberry32(hashStr(`${botId}|${uid}|gift|${day}`))() < p;
}

/**
 * The gifts my bot friends have sent today. Applied on any social call; `botGifts` remembers the day of the last one
 * so a gift that was collected cannot come back. Returns `me` itself when nothing was added.
 */
export function applyBotGifts(me: SocialDoc, uid: string, bots: Record<string, BotDoc>, now: number): SocialDoc {
  const day = Math.floor(now / DAY_MS);
  const botGifts = { ...(me.botGifts ?? {}) };
  const fresh: Gift[] = [];
  for (const id of Object.keys(me.friends)) {
    const d = bots[id];
    if (!d || (botGifts[id] ?? -1) >= day) continue;
    const giftedYesterday = me.giftDay === day - 1 && me.giftedToday.includes(id);
    if (!botGiftDue(d, id, uid, now, giftedYesterday)) continue;
    botGifts[id] = day;
    fresh.push({ id: `${id}-${day}`, from: id, amount: SOCIAL.giftCoins, expiresAt: now + SOCIAL.giftExpiryMs });
  }
  if (!fresh.length) return me;
  return { ...me, botGifts, inbox: [...me.inbox.filter((g) => g.expiresAt > now), ...fresh].slice(-SOCIAL.inboxMax) };
}
```
(`HOUR_MS`, `DAY_MS`, `mulberry32`, `hashStr` are already imported/defined in this file from Task 1.)

In `functions/src/index.ts`, import `applyBotGifts` alongside `botAnswer, parseAfter`, and in `socialCall`, immediately after the lazy-answer `for (const id of botIds)` loop and before `const out = runSocial(`:

```ts
    // Gifts my bot friends have sent today.
    if (mineNow) {
      const withGifts = applyBotGifts(mineNow, uid, botDocs, botNow);
      if (withGifts !== mineNow) mineNow = withGifts;
    }
```

- [x] **Step 4: Run tests and typecheck**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts && npm run typecheck && cd ../functions && npx tsc --noEmit`
Expected: PASS.

- [x] **Step 5: Emulator test of the wiring**

Create `functions/test/botFriends.emulator.test.ts` (Task 4 appends to it):

```ts
import { beforeAll, describe, expect, it } from 'vitest';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { BOT_IDS, BotDoc, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { botGiftDue } from '../../phaser-game/src/economy/botFriends';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { freshSocial } from '../../phaser-game/src/economy/social';
import { ensureBots } from '../src/botRoster';
import { applyBotGifts } from '../../phaser-game/src/economy/botFriends';

// Friend-after-match bot behaviour against the emulators.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const db = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'botfriends-test'));
const HOUR = 3_600_000;

const loadBots = async () => {
  const out: Record<string, BotDoc> = {};
  for (const id of BOT_IDS) out[id] = upgradeBotDoc(id, (await db.doc(`bots/${id}`).get()).data() as BotDoc, Date.now());
  return out;
};

beforeAll(async () => {
  await ensureBots(db, Date.now());
});

describe('bot gifts', () => {
  it('stored bots produce a gift for a friendly player, once a day', async () => {
    const bots = await loadBots();
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS + 23 * HOUR; // late in the day: every window has opened
    const friends = Object.fromEntries(BOT_IDS.map((id) => [id, { since: 0 }]));
    const me = applyBotGifts({ ...freshSocial('AAAAAAAA'), friends }, 'player-1', bots, now);
    const expected = BOT_IDS.filter((id) => botGiftDue(bots[id]!, id, 'player-1', now, false));
    expect(me.inbox.map((g) => g.from).sort()).toEqual(expected.slice(-50).sort());
    expect(applyBotGifts(me, 'player-1', bots, now + 60_000)).toBe(me);
  });
});
```

Run: `cd /Users/bs01100/projects/my/stick-archer && firebase emulators:exec --only auth,firestore,functions --project demo-stick-archer "npm --prefix functions test -- botFriends"` (JDK 21 on `PATH`).
Expected: PASS. (`npm run build` in `functions/` first if the functions bundle is stale.)

- [x] **Step 6: Commit**

```bash
git add phaser-game/src/economy functions
git commit -m "$(printf 'Bot friends send the daily gift, lazily, at most once a day\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
```

---

### Task 4: A bot friend can challenge you (scheduled)

**Files:**
- Modify: `phaser-game/src/economy/botFriends.ts` (append `challengeChance`)
- Modify: `phaser-game/src/economy/botFriends.test.ts`
- Create: `functions/src/botFriends.ts`
- Modify: `functions/src/index.ts` (export `botFriendsPing`)
- Modify: `phaser-game/firestore.indexes.json`
- Modify: `functions/test/botFriends.emulator.test.ts`

**Interfaces:**
- Consumes: `friendliness` (Task 1), `SocialDoc.botChallengeDay` (Task 2), `botPresence`, `upgradeBotDoc`, `BOT_IDS`, `SOCIAL.inviteMs`, `Invite`.
- Produces: `challengeChance(f: number): number`; `runBotFriendsPing(db: Firestore, now: number, rng: () => number): Promise<number>` (number of invites created); scheduled export `botFriendsPing`.

- [x] **Step 1: Write the failing tests**

Add `challengeChance` to the imports of `botFriends.test.ts` and append:

```ts
describe('challengeChance', () => {
  it('is small per 10-minute run and higher for friendlier bots', () => {
    expect(challengeChance(0.2)).toBeCloseTo(0.02, 5);
    expect(challengeChance(0.9)).toBeCloseTo(0.06, 5);
  });
});
```

Append to `functions/test/botFriends.emulator.test.ts` (add imports `Timestamp` from `firebase-admin/firestore`, `runBotFriendsPing` from `../src/botFriends`, and `Invite` type from `../../phaser-game/src/economy/social`):

```ts
describe('botFriendsPing', () => {
  const playerAt = async (uid: string, botId: string, now: number, state: 'online' | 'match' = 'online') => {
    await db.doc(`social/${uid}`).set({ ...freshSocial('ZZZZZZZZ'), friends: { [botId]: { since: 0 } } });
    await db.doc(`presence/${uid}`).set({ name: 'Tester', state, at: Timestamp.fromMillis(now - 1000) });
  };
  const awakeBot = async () => {
    const bots = await loadBots();
    const id = BOT_IDS.find((b) => !bots[b]!.lapsed)!;
    const d = bots[id]!;
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS + (d.activeFrom * HOUR) + 30 * 60_000 + 40 * DAY_MS; // inside its window
    return { id, d, now };
  };

  it('sends one challenge from an online bot friend to an online player, and only one a day', async () => {
    const { id, now } = await awakeBot();
    await playerAt('pinger-1', id, now);
    expect(await runBotFriendsPing(db, now, () => 0)).toBeGreaterThanOrEqual(1);
    const invites = await db.collection('invites').where('to', '==', 'pinger-1').get();
    expect(invites.size).toBe(1);
    const inv = invites.docs[0]!.data() as Invite;
    expect(inv.from).toBe(id);
    expect(inv.status).toBe('open');
    expect(inv.room).toBe(`l:${invites.docs[0]!.id}`);
    expect(inv.expiresAt).toBe(now + 60_000);
    // re-running changes nothing: one open invite, and one bot challenge per day
    await runBotFriendsPing(db, now + 2 * 60_000, () => 0);
    await runBotFriendsPing(db, now + 70_000, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-1').get()).size).toBe(1);
  });

  it('never challenges a player who is in a match, or whose bot friend is asleep', async () => {
    const { id, d, now } = await awakeBot();
    await playerAt('pinger-2', id, now, 'match');
    await runBotFriendsPing(db, now, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-2').get()).size).toBe(0);
    await playerAt('pinger-3', id, now);
    const asleep = now + ((d.activeHours + 2) * HOUR);
    await db.doc('presence/pinger-3').set({ name: 'Tester', state: 'online', at: Timestamp.fromMillis(asleep - 1000) });
    await runBotFriendsPing(db, asleep, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-3').get()).size).toBe(0);
  });

  it('does nothing when the roll fails', async () => {
    const { id, now } = await awakeBot();
    await playerAt('pinger-4', id, now);
    await runBotFriendsPing(db, now, () => 0.999);
    expect((await db.collection('invites').where('to', '==', 'pinger-4').get()).size).toBe(0);
  });
});
```

- [x] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts`
Expected: FAIL (`challengeChance` not exported). The emulator test fails to import `../src/botFriends`.

- [x] **Step 3: Implement**

Append to `phaser-game/src/economy/botFriends.ts`:

```ts
/** Chance, per 10-minute run, that an online bot friend challenges an online player: 2% up to 6%. */
export const challengeChance = (f: number): number => 0.02 + (f - 0.2) * (0.04 / 0.7);
```

Create `functions/src/botFriends.ts`:

```ts
import { type Firestore, Timestamp } from 'firebase-admin/firestore';
import { BOT_IDS, BotDoc, botPresence, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { challengeChance, friendliness } from '../../phaser-game/src/economy/botFriends';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { Invite, SOCIAL, SocialDoc } from '../../phaser-game/src/economy/social';

/** Players looked at per run; a run that finds more simply catches the rest next time. */
export const PING_MAX_PLAYERS = 100;
const ONLINE_WITHIN_MS = 150_000;

/**
 * Every 10 minutes: an online player with a bot friend that is playing right now may get a friendly-duel invite from
 * that bot (room `l:<id>`, played locally against the bot; ONLINE_AND_ACCOUNTS.md). At most one a UTC day per player, never
 * while the player is in a match, never while one invite is still open. Safe to re-run. Returns the invites created.
 */
export async function runBotFriendsPing(db: Firestore, now: number, rng: () => number): Promise<number> {
  const online = await db
    .collection('presence')
    .where('state', '==', 'online')
    .where('at', '>', Timestamp.fromMillis(now - ONLINE_WITHIN_MS))
    .limit(PING_MAX_PLAYERS)
    .get();
  let sent = 0;
  for (const p of online.docs) {
    if (BOT_IDS.includes(p.id)) continue;
    try {
      sent += await db.runTransaction(async (tx) => {
        const socialRef = db.doc(`social/${p.id}`);
        const social = await tx.get(socialRef);
        if (!social.exists) return 0;
        const s = social.data() as SocialDoc;
        const day = Math.floor(now / DAY_MS);
        if (s.botChallengeDay === day) return 0;
        const ids = Object.keys(s.friends).filter((id) => BOT_IDS.includes(id));
        if (!ids.length) return 0;
        const open = await tx.get(db.collection('invites').where('to', '==', p.id).where('status', '==', 'open').limit(5));
        if (open.docs.some((i) => (i.get('expiresAt') as number) > now)) return 0;
        const botSnaps = await tx.getAll(...ids.map((id) => db.doc(`bots/${id}`)));
        for (let i = 0; i < ids.length; i++) {
          const snap = botSnaps[i]!;
          if (!snap.exists) continue;
          const d: BotDoc = upgradeBotDoc(ids[i]!, snap.data() as BotDoc, now);
          if (d.lapsed || botPresence(d, now).state !== 'online') continue;
          if (rng() >= challengeChance(friendliness(ids[i]!))) continue;
          const id = `b${now.toString(36)}${Math.floor(rng() * 2 ** 32).toString(36)}`;
          const invite: Invite = { from: ids[i]!, fromName: d.name, to: p.id, room: `l:${id}`, expiresAt: now + SOCIAL.inviteMs, status: 'open' };
          tx.set(db.doc(`invites/${id}`), invite);
          tx.update(socialRef, { botChallengeDay: day });
          return 1;
        }
        return 0;
      });
    } catch (e) {
      console.error('botFriendsPing failed for one player', p.id, e);
    }
  }
  return sent;
}
```

In `functions/src/index.ts`, import `runBotFriendsPing` and export the schedule right after `botsTick`:

```ts
import { runBotFriendsPing } from './botFriends';
```
```ts
/** Every 10 minutes: an online bot friend may challenge an online player (botFriends.ts). Capped at 100 players a run. */
export const botFriendsPing = onSchedule({ schedule: 'every 10 minutes', region: 'asia-south1', maxInstances: 1 }, async () => {
  await runBotFriendsPing(db, Date.now(), rng);
});
```

In `phaser-game/firestore.indexes.json` add to the `indexes` array (verify first with `ls phaser-game/firestore.indexes.json firestore.indexes.json` which file `firebase.json` points at, and edit that one):

```json
    {
      "collectionGroup": "presence",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "state", "order": "ASCENDING" },
        { "fieldPath": "at", "order": "ASCENDING" }
      ]
    }
```

- [x] **Step 4: Run tests and typecheck**

Run: `cd phaser-game && npx vitest run src/economy/botFriends.test.ts && npm run typecheck && cd ../functions && npx tsc --noEmit`
then `cd .. && firebase emulators:exec --only auth,firestore,functions --project demo-stick-archer "npm --prefix functions test"`
Expected: PASS (all `functions/` emulator tests, including the existing ones).

- [x] **Step 5: Confirm the invitee side by playing it**

With the emulators and dev server running (as in Task 2 Step 5): write a bot friend into the test player's `social` doc and a presence doc, call `runBotFriendsPing` once through a one-off script (`npx tsx` with `FIRESTORE_EMULATOR_HOST` set), then on the Home screen confirm the CHALLENGE! popup shows the bot's name, ACCEPT starts "FRIENDLY DUEL" and a local match, and DECLINE closes it. Note in the QA log what you saw.

- [x] **Step 6: Commit**

```bash
git add phaser-game/src/economy phaser-game/firestore.indexes.json functions
git commit -m "$(printf 'A bot friend can challenge an online player (botFriendsPing)\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
```

---

### Task 5: Docs, QA, full verification, ship

**Files:**
- Modify: `phaser-game/docs/ECONOMY.md` (§10), `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`, `Documentation/QA_BOT_PLAYERS_PHONE.md`, `Documentation/QA_TEST_PLAN.md` (§18 log), `Documentation/DECISIONS.md`, `Documentation/PROJECT_DOCUMENTATION.md` (§3), `docs/superpowers/specs/2026-12-20-friend-after-match-design.md` (apply the six deviations), this plan (tick boxes).

- [x] **Step 1: ECONOMY.md §10** — under "Adding friends" add: the result screen offers ADD FRIEND after an online or bot-fallback match; add a bullet "Bot friends" stating: the answer follows the bot's friendliness (0.2–0.9) nudged by the match, 40% of non-accepts decline and 60% stay silent, answers arrive within 20 s–2.5 min (12%), 3 min–3 h (68%) or about a day later (20%), always inside the bot's play hours; bots send the daily gift with a chance from 20% to 80%; an online bot friend may challenge an online player (at most one a day). State the numbers from `src/economy/botFriends.ts` and say they are not shown to players.

- [x] **Step 2: ONLINE_AND_ACCOUNTS.md** — document `friendRequest` accepting `after: { won, margin }`, `social/{uid}.botGifts` and `botChallengeDay`, the `botFriendsPing` schedule (every 10 min, 100 players per run, composite index `presence (state, at)`), and that bot invites use room `l:<id>`.

- [x] **Step 3: DECISIONS.md** — new entry before "## Bot players: their own profile builder": "Friend after a match: bots answer by style plus the match" with the why (the flat 70/15/15 gave every bot the same personality and ignored the game just played), the lazy-gift choice (no scheduled job needed), the one scheduled job (only challenges need a player who is online), and that stored bots are never changed (everything is derived from the id).

- [x] **Step 4: QA rows** — add section "## 8. Friends after a match" to `Documentation/QA_BOT_PLAYERS_PHONE.md` with rows BP31–BP38:
  - BP31 ADD FRIEND appears after an online match and after a bot-fallback match, identical for both; hidden after Practice/Smash/friendly duels.
  - BP32 States: ADD FRIEND → REQUEST SENT; already friends → FRIENDS; opponent already asked me → ACCEPT FRIEND.
  - BP33 A request to a friendly bot after a close loss for the bot is accepted more often than after a blow-out (check the dev measurement, not by feel).
  - BP34 A quick answer (within 2.5 min) shows a toast "NAME accepted your request" without opening Friends.
  - BP35 A bot never answers outside its play hours; a silent bot's request just stays pending.
  - BP36 A bot friend's gift appears in GIFTS at most once a day, only after its window opened, and not again after COLLECT ALL.
  - BP37 A bot challenge pops up only while online, once a day at most, ACCEPT starts a local friendly duel (XP only), DECLINE/ignore expires after 60 s.
  - BP38 Asking the same bot again the next day does not change its answer.
  Add the P0/P1 cases to `QA_TEST_PLAN.md` where Friends is covered and a §18 run-log row (date, what was run, what was not).

- [ ] **Step 5: Full gate on the branch**

Run: `cd phaser-game && npm run typecheck && npm test`, then `cd ../functions && npx tsc --noEmit`, then the emulator suite as in Task 4 Step 4.
Expected: all PASS. Run the browser flow once more end to end and record exactly what was and was not observed (button, answer arrival, gift, challenge).

- [ ] **Step 6: Commit, merge, push**

```bash
git add -A docs Documentation phaser-game/docs
git status --short   # only intended files; designs/raw-downloads/ stays untracked
git commit -m "$(printf 'Docs and QA: friend after a match, human-like bot friends\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
git fetch origin && git checkout main && git merge --no-ff friend-after-match -m "$(printf 'Merge friend-after-match\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>')"
cd phaser-game && npm run typecheck && npm test && cd ../functions && npx tsc --noEmit
cd .. && git diff origin/main --stat | grep -iE "\.env|keystore|service-account" || echo "no secrets in the diff"
git push origin main
```
Expected: gate passes on the merged result; the grep prints "no secrets in the diff".

- [ ] **Step 7: Deploy (CLAUDE.md §5)**

```bash
firebase deploy --project prod --only firestore:indexes
firebase deploy --project prod --only functions
firebase functions:list --project prod
firebase functions:log --project prod
```
Expected: `botFriendsPing` listed as a scheduled function in `asia-south1`; no new errors in the log. Do not flip any `config/*`, create accounts or play matches on prod. Then record the deploy (date, what, and what was *not* exercised live: the scheduled ping and bot answers have only run on the emulator) in `Documentation/PROJECT_DOCUMENTATION.md` §3 and push that docs commit too.

- [ ] **Step 8: Report** — say what was merged, pushed and deployed; that players get the button, the toast and the bot challenge popup only with the next Android build (owner builds and uploads); and what was not verified live.
