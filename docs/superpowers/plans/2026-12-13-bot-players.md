# Bot players that look like real players — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the 60 server bots profiles, history, growth, friend/presence/challenge behaviour that players cannot tell from real players, with a BOT tag only in the admin panel.

**Architecture:** One `profile` action in the `eco` function returns the same `PlayerProfile` type for humans and bots, built by two builders (`profileOfPlayer`, `profileOfBot`) pinned together by a contract test. Bots keep living in `bots/{id}` and grow new fields (join date, last-10 match ring, headshots/flawless, lapsed flag, pending friend answers); their collection and achievements are derived from level plus a per-bot seed using the real unlock rules. Friend answers are applied lazily on the player's next `social` call, bot presence is topped up on that same call, and a challenge to a bot is accepted by a delayed Cloud Task and played by the existing AI.

**Tech Stack:** TypeScript, Phaser 3, Vitest (`phaser-game/`), Firebase Functions v2 + Firestore + Cloud Tasks (`functions/`), Firebase emulator tests, `site/admin.html`.

Spec: `docs/superpowers/specs/2026-12-13-bot-players-design.md`.

## Global Constraints

- Run `npm run typecheck` and `npm test` in `phaser-game/`, and `npm --prefix functions run test:emulator` for function changes, before reporting any task done (CLAUDE.md §2).
- A client-visible type must carry **no** `isBot` field and no bot-only wording. `isBot` exists only on admin responses (`functions/src/admin*.ts`).
- Anything a player can see must be produced by one code path for humans and bots (builders pinned by the contract test in Task 4).
- Bots keep `bots/{id}` server-only: `firestore.rules` must still deny client reads/writes of `bots/`.
- Existing bots must not change level, XP, record or archer level on backfill (no progress resets).
- Challenge to a bot out of its play window must end exactly like an offline human's: the invite expires after 60 s (`SOCIAL.inviteMs`), no extra message.
- Friend duel against a bot pays XP only (coins 0), counts nothing on the weekly board.
- Docs updated in the same change (CLAUDE.md §3): `ONLINE_AND_ACCOUNTS.md` §2.1, `PROJECT_DOCUMENTATION.md` §3, `QA_TEST_PLAN.md`, `DECISIONS.md`.
- Nothing is deployed by this plan. Status rows say "not deployed" until the owner deploys.
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- All paths below are relative to the repo root `/Users/bs01100/projects/my/stick-archer`; `phaser-game/src/economy/` is shared by the app and the function (the function imports it by relative path).

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/economy/profile.ts` (new) | `PlayerProfile`, `MatchEntry`, `pushRecent`, `earnedAchievements`, presence staleness constant. Pure, no imports from `bots.ts`. |
| `phaser-game/src/economy/profileBuild.ts` (new) | `profileOfPlayer`, `profileOfBot`. Imports `profile.ts`, `bots.ts`, `stats.ts`. |
| `phaser-game/src/economy/bots.ts` (modify) | New `BotDoc` fields, `upgradeBotDoc`, `botCollection`, `archerLevelFor`, main-archer switch, `recordBotMatch` with ring, `tickRoster`, `botAnswer`, `botPresence`, lapsed filter. |
| `phaser-game/src/economy/snapshot.ts` (modify) | `EcoSnapshot.recent` ring for players. |
| `phaser-game/src/economy/protocol.ts` (modify) | `profile` action name, `finished` list in `RunOutput`, friendly bot tickets, `bot.uid` in `startMatch`. |
| `phaser-game/src/economy/anticheat.ts` (modify) | `Ticket.friendly`. |
| `functions/src/index.ts` (modify) | `profile` call, ring writes, bot friend answers, presence top-up, `botsTick` via `tickRoster`, backfill, bot invite scheduling, `botAnswerInvite` task. |
| `functions/src/botInvite.ts` (new) | `answerBotInvite(db, inviteId, now)`: the delayed accept/decline write. |
| `functions/src/adminViews.ts`, `functions/src/admin.ts` (modify) | BOT badge data, bots as lookup rows, bots/humans filter. |
| `site/admin.html` (modify) | BOT badge and filter. |
| `phaser-game/src/economy/remote.ts` (modify) | `economy.profile(uid)`, `startBotMatch(friendBot?)`. |
| `phaser-game/src/scenes/ProfileScene.ts` (new) | The profile screen. |
| `phaser-game/src/scenes/ResultScene.ts`, `GoalsScene.ts`, `MatchmakingScene.ts`, `ui/invite.ts` (modify) | Entry points and local friend duel against a bot. |

---

### Task 1: Shared profile types and helpers

**Files:**
- Create: `phaser-game/src/economy/profile.ts`
- Test: `phaser-game/src/economy/profile.test.ts`

**Interfaces:**
- Produces:
  - `RECENT_MAX = 10`
  - `interface MatchEntry { opponent: string; scores: [number, number]; won: boolean; at: number }` (scores are owner first)
  - `pushRecent(list: readonly MatchEntry[] | undefined, e: MatchEntry): MatchEntry[]` (newest first, max 10)
  - `interface AchievementInput { wins; headshots; flawless; unlocked; maxed; tour; level; chestsOpened; friends; friendWins: number; rareUnlockedAll: boolean; linked: boolean }`
  - `earnedAchievements(s: AchievementInput): string[]` (ids from `ACHIEVEMENTS`)
  - `PRESENCE_STALE_MS = 150_000`
  - `interface ProfileCollection { archers: { id: ArcherId; level: number }[]; bows: BowId[]; arrows: ArrowId[]; achievements: string[] }`
  - `type ProfilePresence = { state: 'online' | 'match' | 'offline'; lastSeen: number }`
  - `interface PlayerProfile { uid: string; name: string; photo: string | null; country: string; joinedAt: number; level: number; power: number; character: ArcherId; archerLevel: number; wins: number; losses: number; weekRank: number | null; collection: ProfileCollection; recent: MatchEntry[]; presence: ProfilePresence }`

- [ ] **Step 1: Write the failing test**

```ts
// phaser-game/src/economy/profile.test.ts
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from './data';
import { AchievementInput, earnedAchievements, MatchEntry, pushRecent, RECENT_MAX } from './profile';

const base: AchievementInput = {
  wins: 0, headshots: 0, flawless: 0, unlocked: 1, maxed: 0, tour: 1, level: 1, chestsOpened: 0, friends: 0, friendWins: 0,
  rareUnlockedAll: false, linked: false,
};
const entry = (n: number): MatchEntry => ({ opponent: `P${n}`, scores: [5, 1], won: true, at: n });

describe('pushRecent', () => {
  it('puts the newest first and keeps ten', () => {
    let l: MatchEntry[] | undefined;
    for (let i = 0; i < 14; i++) l = pushRecent(l, entry(i));
    expect(l).toHaveLength(RECENT_MAX);
    expect(l![0]!.at).toBe(13);
    expect(l![9]!.at).toBe(4);
  });
});

describe('earnedAchievements', () => {
  it('earns nothing at the start', () => {
    expect(earnedAchievements(base)).toEqual([]);
  });
  it('earns by the real definitions', () => {
    const ids = earnedAchievements({ ...base, wins: 12, level: 10, headshots: 1 });
    expect(ids).toEqual(expect.arrayContaining(['win1', 'win10', 'hs1', 'lv10']));
    expect(ids).not.toContain('win100');
  });
  it('only returns ids that exist', () => {
    const all = earnedAchievements({ ...base, wins: 9999, headshots: 9999, flawless: 9, unlocked: 7, maxed: 3, tour: 4, level: 60, chestsOpened: 99, friends: 9, friendWins: 99, rareUnlockedAll: true, linked: true });
    expect(all).toHaveLength(ACHIEVEMENTS.length);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd phaser-game && npx vitest run src/economy/profile.test.ts`
Expected: FAIL, cannot find module `./profile`.

- [ ] **Step 3: Write the implementation**

```ts
// phaser-game/src/economy/profile.ts
import { ACHIEVEMENTS, AchievementStat, ArcherId, ArrowId, BowId } from './data';

/** Another player's card (docs/superpowers/specs/2026-12-13-bot-players-design.md §1). Same type for everyone. */
export const RECENT_MAX = 10;
/** Presence older than this counts as offline (the client's OFFLINE_AFTER_MS). */
export const PRESENCE_STALE_MS = 150_000;

/** One finished match on a player's history; `scores` are [owner, opponent]. */
export interface MatchEntry {
  opponent: string;
  scores: [number, number];
  won: boolean;
  at: number;
}

export const pushRecent = (list: readonly MatchEntry[] | undefined, e: MatchEntry): MatchEntry[] => [e, ...(list ?? [])].slice(0, RECENT_MAX);

export interface ProfileCollection {
  archers: { id: ArcherId; level: number }[];
  bows: BowId[];
  arrows: ArrowId[];
  achievements: string[];
}

export interface ProfilePresence {
  state: 'online' | 'match' | 'offline';
  lastSeen: number;
}

export interface PlayerProfile {
  uid: string;
  name: string;
  photo: string | null;
  country: string;
  joinedAt: number;
  level: number;
  power: number;
  character: ArcherId;
  archerLevel: number;
  wins: number;
  losses: number;
  weekRank: number | null;
  collection: ProfileCollection;
  recent: MatchEntry[];
  presence: ProfilePresence;
}

export interface AchievementInput {
  wins: number;
  headshots: number;
  flawless: number;
  unlocked: number;
  maxed: number;
  tour: number;
  level: number;
  chestsOpened: number;
  friends: number;
  friendWins: number;
  rareUnlockedAll: boolean;
  linked: boolean;
}

/** Achievements the player has reached, by the real definitions in data.ts (claimed or not). */
export function earnedAchievements(s: AchievementInput): string[] {
  const stat: Record<AchievementStat, number> = {
    wins: s.wins, headshots: s.headshots, flawless: s.flawless, unlocked: s.unlocked,
    rareUnlockedAll: s.rareUnlockedAll ? 1 : 0, maxed: s.maxed, tour: s.tour, level: s.level,
    chestsOpened: s.chestsOpened, linked: s.linked ? 1 : 0, friends: s.friends, friendWins: s.friendWins,
  };
  return ACHIEVEMENTS.filter((a) => stat[a.stat] >= a.target).map((a) => a.id);
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd phaser-game && npx vitest run src/economy/profile.test.ts && npm run typecheck`
Expected: PASS, typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/economy/profile.ts phaser-game/src/economy/profile.test.ts
git commit -m "Add the shared player-profile types and helpers

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Bot document v2 (history fields, backfill, collection, growth)

**Files:**
- Modify: `phaser-game/src/economy/bots.ts`
- Modify: `phaser-game/src/economy/bots.test.ts`

**Interfaces:**
- Consumes: `MatchEntry`, `RECENT_MAX`, `pushRecent`, `earnedAchievements`, `AchievementInput`, `ProfileCollection` from `./profile`.
- Produces (all exported from `bots.ts`):
  - `BotDoc` gains required fields: `joinedAt: number; recent: MatchEntry[]; headshots: number; flawless: number; lapsed: boolean; pending: Record<string, PendingAnswer>`
  - `type PendingAnswer = { at: number; answer: 'accept' | 'decline' | 'ignore' }`
  - `type BotDocV1 = Omit<BotDoc, 'joinedAt' | 'recent' | 'headshots' | 'flawless' | 'lapsed' | 'pending'>` (what is stored today)
  - `hashStr(s: string): number`
  - `upgradeBotDoc(id: string, d: BotDocV1 | BotDoc, now: number): BotDoc` (idempotent backfill)
  - `archerLevelFor(rarity: Rarity, matches: number): number`
  - `botCollection(d: BotDoc): ProfileCollection`
  - `makeBot(n, now)` now returns a v2 doc.
  - `pickBot` skips `lapsed` bots.

- [ ] **Step 1: Write the failing tests** — append to `bots.test.ts`:

```ts
import { ARCHERS, MAX_ARCHER_LEVEL, TOURS } from './data';
import { archerLevelFor, botCollection, hashStr, upgradeBotDoc, type BotDocV1 } from './bots';
import { RECENT_MAX } from './profile';

describe('bot document v2', () => {
  it('every new bot has a past that adds up', () => {
    for (const { doc: d } of roster()) {
      expect(d.joinedAt).toBeLessThan(T);
      expect(d.recent.length).toBeLessThanOrEqual(RECENT_MAX);
      expect(d.recent.length).toBe(Math.min(RECENT_MAX, d.wins + d.losses));
      const times = d.recent.map((e) => e.at);
      expect([...times].sort((a, b) => b - a)).toEqual(times); // newest first
      expect(d.joinedAt).toBeLessThan(times[times.length - 1]!);
      for (const e of d.recent) {
        expect(e.won ? e.scores[0] : e.scores[1]).toBe(5);
        expect(e.won ? e.scores[1] : e.scores[0]).toBeLessThan(5);
      }
      expect(d.headshots).toBeGreaterThanOrEqual(d.wins);
      expect(d.flawless).toBeLessThanOrEqual(d.wins);
    }
  });

  it('about one bot in ten is lapsed and was last seen days ago', () => {
    const lapsed = roster().filter((b) => b.doc.lapsed);
    expect(lapsed.length).toBeGreaterThan(2);
    expect(lapsed.length).toBeLessThan(12);
    for (const b of lapsed) expect(T - b.doc.lastSeen).toBeGreaterThanOrEqual(4 * DAY_MS);
  });

  it('backfills an old document without moving level, record or archer', () => {
    const { id, doc } = makeBot(5, T);
    const { joinedAt: _j, recent: _r, headshots: _h, flawless: _f, lapsed: _l, pending: _p, ...v1 } = doc;
    const up = upgradeBotDoc(id, v1 as BotDocV1, T);
    for (const k of ['name', 'level', 'xp', 'wins', 'losses', 'character', 'archerLevel', 'skill'] as const) expect(up[k]).toEqual(doc[k]);
    expect(upgradeBotDoc(id, up, T)).toEqual(up); // idempotent
  });

  it('archer level follows the real card costs', () => {
    expect(archerLevelFor('common', 0)).toBe(1);
    expect(archerLevelFor('common', 4)).toBe(2); // 2 cards
    expect(archerLevelFor('common', 1_000_000)).toBe(MAX_ARCHER_LEVEL);
    expect(archerLevelFor('legendary', 100)).toBeLessThanOrEqual(archerLevelFor('common', 100));
  });

  it('collection obeys the unlock rules and grows with level', () => {
    for (const { doc: d } of roster()) {
      const c = botCollection(d);
      expect(c.archers.find((a) => a.id === d.character)?.level).toBe(d.archerLevel);
      const allowed = d.level >= 20 ? 4 : d.level >= 10 ? 3 : d.level >= 4 ? 2 : 1;
      const order = ['common', 'rare', 'epic', 'legendary'];
      for (const a of c.archers) expect(order.indexOf(ARCHERS[a.id].rarity)).toBeLessThan(Math.max(allowed, order.indexOf(ARCHERS[d.character].rarity) + 1));
      for (const a of c.archers) expect(a.level).toBeLessThanOrEqual(MAX_ARCHER_LEVEL);
      expect(new Set(c.archers.map((a) => a.id)).size).toBe(c.archers.length);
      expect(c.achievements).toContain(d.wins >= 1 ? 'win1' : '');
      // Growing a level never removes anything (stable per bot).
      const up = botCollection({ ...d, level: Math.min(60, d.level + 6) });
      for (const a of c.archers) expect(up.archers.map((x) => x.id)).toContain(a.id);
    }
  });

  it('the tour count in the collection matches the level', () => {
    const d = makeBot(0, T).doc;
    expect(TOURS.filter((t) => t.level <= d.level).length).toBeGreaterThanOrEqual(1);
  });

  it('matchmaking never hands out a lapsed bot', () => {
    const bots = roster();
    const picked = new Set<string>();
    for (let i = 0; i < 200; i++) picked.add(pickBot(bots, 120, [], makeRng(i))!.id);
    for (const id of picked) expect(bots.find((b) => b.id === id)!.doc.lapsed).toBe(false);
  });

  it('hashStr is stable', () => {
    expect(hashStr('abc')).toBe(hashStr('abc'));
    expect(hashStr('abc')).not.toBe(hashStr('abd'));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/economy/bots.test.ts`
Expected: FAIL (missing exports, missing fields).

- [ ] **Step 3: Implement in `bots.ts`**

3a. Imports and types. Replace the import block's first lines and add the new types after `BotStyle`:

```ts
import { ARCHERS, ARCHER_IDS, ArcherId, ARROW_IDS, ARROWS, BOW_IDS, BOWS, MATCH_REWARDS, MAX_ARCHER_LEVEL, matchCoins, Rarity, TOURS, UPGRADE_CARDS } from './data';
import { DAY_MS, xpToAdvance } from './economy';
import { earnedAchievements, MatchEntry, ProfileCollection, pushRecent, RECENT_MAX } from './profile';
```

Replace the `BotDoc` interface body's tail (after `lastWinAt: number;`) and add `BotDocV1`:

```ts
  lastWinAt: number;
  /** When the account was made (backdated to fit the level). Shown on the profile as member since. */
  joinedAt: number;
  /** Last 10 matches, newest first, scores [bot, opponent]. */
  recent: MatchEntry[];
  headshots: number;
  flawless: number;
  /** Stopped playing: never active, never handed out, "last seen days ago". */
  lapsed: boolean;
  /** Friend requests waiting for this bot's answer, by requester uid. */
  pending: Record<string, PendingAnswer>;
}

export type PendingAnswer = { at: number; answer: 'accept' | 'decline' | 'ignore' };

/** `bots/{id}` as first deployed (before profiles); `upgradeBotDoc` brings it forward. */
export type BotDocV1 = Omit<BotDoc, 'joinedAt' | 'recent' | 'headshots' | 'flawless' | 'lapsed' | 'pending'>;
```

3b. Helpers, after `isBotId`:

```ts
/** FNV-1a: a stable seed from a string. */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** One seed per bot, from fields that never change. */
const seedOf = (d: Pick<BotDoc, 'name' | 'country'>) => hashStr(`${d.name}|${d.country}`);

function opponentNameFor(r: () => number): string {
  if (r() < 0.4) return HANDLES[Math.floor(r() * HANDLES.length)]!;
  return `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`;
}
```
(`HANDLES` is declared further down in the file as a `const`; move the `HANDLES` and `COUNTRIES` constants above this block, because `const` is not hoisted for use at module load. `opponentNameFor` only reads it when called, so ordering matters only for readability, but keep both above `makeBot`.)

3c. Rename the existing `makeBot` body to build a `BotDocV1` and wrap it. Change its signature and return:

```ts
export function makeBot(n: number, now: number): Bot {
  const v1 = makeBotV1(n, now);
  return { id: v1.id, doc: upgradeBotDoc(v1.id, v1.doc, now) };
}
function makeBotV1(n: number, now: number): { id: string; doc: BotDocV1 } {
  // ...the existing body of makeBot, unchanged, returning { id, doc }
}
```

3d. Backfill and derivations, after `makeBot`:

```ts
const CARDS_PER_MATCH = 0.5;
/** The main archer's level after `matches` matches, paying the real card costs (data.ts UPGRADE_CARDS). */
export function archerLevelFor(rarity: Rarity, matches: number): number {
  let cards = Math.floor(matches * CARDS_PER_MATCH);
  let level = 1;
  for (const need of UPGRADE_CARDS[rarity]) {
    if (cards < need) break;
    cards -= need;
    level++;
  }
  return Math.min(level, MAX_ARCHER_LEVEL);
}

function synthRecent(id: string, d: BotDocV1): MatchEntry[] {
  const r = mulberry32(hashStr(id) ^ 0x9e3779b9);
  const out: MatchEntry[] = [];
  let at = d.lastSeen;
  const n = Math.min(RECENT_MAX, d.wins + d.losses);
  for (let i = 0; i < n; i++) {
    const won = r() < d.skill;
    const loserScore = Math.floor(r() * 5);
    out.push({ opponent: opponentNameFor(r), scores: won ? [5, loserScore] : [loserScore, 5], won, at });
    at -= Math.floor((8 + r() * 40) * 60_000);
    if (r() < 0.25) at -= Math.floor((3 + r() * 20) * 3_600_000);
  }
  return out;
}

/** Brings a stored bot to the current shape. Never changes level, XP, record or archer; safe to repeat. */
export function upgradeBotDoc(id: string, d: BotDocV1 | BotDoc, now: number): BotDoc {
  if ('joinedAt' in d && typeof d.joinedAt === 'number') return d;
  const v1 = d as BotDocV1;
  const r = mulberry32(hashStr(id) ^ 0x51ed27);
  const lapsed = hashStr(id) % 10 === 0;
  const seen = lapsed ? now - (4 + Math.floor(r() * 6)) * DAY_MS : v1.lastSeen;
  const recent = synthRecent(id, { ...v1, lastSeen: seen });
  const perDay = v1.style === 'grinder' ? 8 : v1.style === 'regular' ? 3 : 1.2;
  const days = Math.min(160, Math.max(3, Math.round((v1.wins + v1.losses) / perDay)));
  const oldest = recent.length ? recent[recent.length - 1]!.at : seen;
  return {
    ...v1,
    lastSeen: seen,
    recent,
    joinedAt: Math.min(now - days * DAY_MS - Math.floor(r() * DAY_MS), oldest - DAY_MS),
    headshots: Math.round(v1.wins * (1.5 + r() * 1.5)),
    flawless: Math.floor(v1.wins * (0.02 + r() * 0.05)),
    lapsed,
    pending: {},
  };
}

const RARITY_ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
const allowedRarities = (level: number): Rarity[] => RARITY_ORDER.slice(0, level >= 20 ? 4 : level >= 10 ? 3 : level >= 4 ? 2 : 1);
const OWN_CHANCE: Record<Rarity, number> = { common: 0.9, rare: 0.6, epic: 0.4, legendary: 0.25 };
const unit = (seed: number, key: string) => mulberry32(seed ^ hashStr(key))();

/** What the bot owns: derived from level and a fixed per-bot seed, so it only ever grows with level. */
export function botCollection(d: BotDoc): ProfileCollection {
  const seed = seedOf(d);
  const allowed = allowedRarities(d.level);
  const archers: { id: ArcherId; level: number }[] = [{ id: d.character, level: d.archerLevel }];
  for (const id of ARCHER_IDS) {
    if (id === d.character) continue;
    const rarity = ARCHERS[id].rarity;
    if (id === 'adventurer' || (allowed.includes(rarity) && unit(seed, id) < OWN_CHANCE[rarity])) {
      archers.push({ id, level: Math.max(1, Math.min(MAX_ARCHER_LEVEL, Math.floor(d.archerLevel * (0.3 + 0.6 * unit(seed, `${id}:lv`))))) });
    }
  }
  const gearOwned = <T extends string>(ids: readonly T[], rarityOf: (id: T) => string) =>
    ids.filter((id) => rarityOf(id) === 'starter' || (allowed.includes(rarityOf(id) as Rarity) && unit(seed, `g:${id}`) < 0.5));
  const bows = gearOwned(BOW_IDS, (id) => BOWS[id].rarity);
  const arrows = gearOwned(ARROW_IDS, (id) => ARROWS[id].rarity);
  const rares = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
  const matches = d.wins + d.losses;
  const friends = seedOf(d) % 8;
  const achievements = earnedAchievements({
    wins: d.wins, headshots: d.headshots, flawless: d.flawless, unlocked: archers.length,
    maxed: archers.filter((a) => a.level >= MAX_ARCHER_LEVEL).length,
    tour: TOURS.filter((t) => t.level <= d.level).length, level: d.level, chestsOpened: Math.floor(d.wins * 0.4 + matches * 0.05),
    friends, friendWins: (seedOf(d) >>> 3) % 12, rareUnlockedAll: rares.every((id) => archers.some((a) => a.id === id)), linked: seedOf(d) % 3 === 0,
  });
  return { archers, bows, arrows, achievements };
}
```

3e. `pickBot`: change the first line to `const pool = bots.filter((b) => !b.doc.lapsed && !recent.includes(b.id));` and `const from = pool.length ? pool : bots.filter((b) => !b.doc.lapsed);`.

- [ ] **Step 4: Run to verify it passes**

Run: `cd phaser-game && npx vitest run src/economy/bots.test.ts && npm run typecheck`
Expected: new tests PASS. Existing tests that build `BotDoc` literals or call `recordBotMatch`/`tickBot` may fail typecheck; fix each by building through `makeBot(...)` and keep their assertions. The old test "upgrades the archer every 20 wins" is replaced in Task 3.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/economy/bots.ts phaser-game/src/economy/bots.test.ts
git commit -m "Bots: a past (join date, history, collection, lapsed) and a backfill that never moves progress

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Match history agrees on both sides (rings, pairing tick, growth)

**Files:**
- Modify: `phaser-game/src/economy/bots.ts` (`recordBotMatch`, `tickBot` → `tickRoster`)
- Modify: `phaser-game/src/economy/snapshot.ts` (`recent` on `EcoSnapshot`)
- Modify: `phaser-game/src/economy/protocol.ts` (`finished` output)
- Modify: `functions/src/index.ts` (write rings, use `tickRoster`, backfill)
- Test: `phaser-game/src/economy/bots.test.ts`, `phaser-game/src/economy/protocol.test.ts`, `functions/test/*.emulator.test.ts` (find the existing bot emulator test with `grep -ln "botsTick\|bots/" functions/test`)

**Interfaces:**
- Consumes: `MatchEntry`, `pushRecent` (Task 1), `BotDoc` v2 and `botCollection` (Task 2).
- Produces:
  - `recordBotMatch(d: BotDoc, botWon: boolean, now: number, entry?: { opponent: string; scores: [number, number] }): BotDoc` — `entry.scores` are [bot, opponent]. Replaces the "every 20 wins" archer rule with `archerLevelFor`, adds the ring, adds headshots, maybe switches main archer at levels 4/10/20.
  - `tickRoster(bots: Bot[], now: number, rng: () => number): Bot[]` — returns only changed bots; both sides of every paired match are updated.
  - `EcoSnapshot.recent?: MatchEntry[]` (server-only, newest first, scores [me, opponent]).
  - `BotResult` gains `scores: [number, number]` (player's view) and the output gains `finished: FinishedMatch[]`, `interface FinishedMatch { opponentUid?: string; botId?: string; won: boolean; scores: [number, number]; at: number }`.

- [ ] **Step 1: Write the failing tests** — append to `bots.test.ts`:

```ts
import { tickRoster } from './bots';

describe('match history on both sides', () => {
  it('a real match writes the same entry on the bot (names swapped, same score)', () => {
    const b = makeBot(3, T);
    const after = recordBotMatch(b.doc, true, T, { opponent: 'Rafi_09', scores: [5, 2] });
    expect(after.recent[0]).toEqual({ opponent: 'Rafi_09', scores: [5, 2], won: true, at: T });
    expect(after.recent).toHaveLength(Math.min(10, b.doc.recent.length + 1));
  });

  it('a flawless win counts, a headshot tally grows on wins', () => {
    const b = makeBot(3, T);
    const w = recordBotMatch(b.doc, true, T, { opponent: 'X', scores: [5, 0] });
    expect(w.flawless).toBe(b.doc.flawless + 1);
    expect(w.headshots).toBeGreaterThan(b.doc.headshots);
    const l = recordBotMatch(b.doc, false, T, { opponent: 'X', scores: [1, 5] });
    expect(l.headshots).toBe(b.doc.headshots);
  });

  it('the main archer upgrades by card cost, one level at a time', () => {
    let d = makeBot(40, T).doc;
    const start = d.archerLevel;
    for (let i = 0; i < 400; i++) d = recordBotMatch(d, i % 2 === 0, T + i);
    expect(d.archerLevel).toBeGreaterThanOrEqual(start);
    expect(d.archerLevel).toBeLessThanOrEqual(MAX_ARCHER_LEVEL);
  });

  it('crossing a rarity gate can switch the main archer to a rarer one the bot owns, never a weaker one', () => {
    let switched = 0;
    for (let n = 0; n < BOT_COUNT; n++) {
      const d0 = { ...makeBot(n, T).doc, level: 3, xp: xpToAdvance(3) - 1 };
      const d1 = recordBotMatch(d0, true, T);
      expect(d1.level).toBe(4);
      const order = ['common', 'rare', 'epic', 'legendary'];
      expect(order.indexOf(ARCHERS[d1.character].rarity)).toBeGreaterThanOrEqual(order.indexOf(ARCHERS[d0.character].rarity));
      if (d1.character !== d0.character) switched++;
    }
    expect(switched).toBeLessThan(BOT_COUNT); // occasional, not always
  });
});

describe('tickRoster', () => {
  const noon = DAY_MS * 20_000 + 12 * 3_600_000;
  const awake = () => roster(noon).map((b) => ({ ...b, doc: { ...b.doc, lapsed: false, activeFrom: 8, activeHours: 10 } }));

  it('pairs bots so both records and both rings move together', () => {
    const bots = awake();
    const before = new Map(bots.map((b) => [b.id, b.doc]));
    const changed = tickRoster(bots, noon, makeRng(7));
    expect(changed.length).toBeGreaterThan(1);
    const by = new Map(changed.map((b) => [b.id, b.doc]));
    // Every new ring entry on a bot has a mirror on the bot it names.
    const nameToId = new Map(bots.map((b) => [b.doc.name, b.id]));
    for (const [id, d] of by) {
      const old = before.get(id)!;
      const fresh = d.recent.filter((e) => !old.recent.some((o) => o.at === e.at && o.opponent === e.opponent && o.scores[0] === e.scores[0] && o.scores[1] === e.scores[1]));
      for (const e of fresh) {
        const oid = nameToId.get(e.opponent);
        if (!oid) continue;
        const mirror = (by.get(oid) ?? before.get(oid)!).recent.find((m) => m.at === e.at && m.opponent === d.name);
        expect(mirror, `${d.name} vs ${e.opponent}`).toBeDefined();
        expect(mirror!.scores).toEqual([e.scores[1], e.scores[0]]);
        expect(mirror!.won).toBe(!e.won);
      }
      expect(d.wins + d.losses).toBeGreaterThanOrEqual(old.wins + old.losses);
    }
  });

  it('total wins equal total losses gained across the roster', () => {
    const bots = awake();
    const changed = tickRoster(bots, noon, makeRng(11));
    const gain = (k: 'wins' | 'losses') => changed.reduce((s, b) => s + b.doc[k] - bots.find((x) => x.id === b.id)!.doc[k], 0);
    expect(gain('wins')).toBe(gain('losses'));
  });

  it('lapsed and sleeping bots do not play', () => {
    const bots = awake().map((b, i) => (i < 5 ? { ...b, doc: { ...b.doc, lapsed: true } } : b));
    const ids = new Set(tickRoster(bots, noon, makeRng(3)).map((b) => b.id));
    for (const b of bots.slice(0, 5)) expect(ids.has(b.id)).toBe(false);
    const night = DAY_MS * 20_000 + 3 * 3_600_000;
    expect(tickRoster(bots.map((b) => ({ ...b, doc: { ...b.doc, activeFrom: 12, activeHours: 4 } })), night, makeRng(3))).toEqual([]);
  });
});
```

(Delete the old `tickBot` tests and the "every 20 wins" test; `makeRng` is the project's seeded rng from `../util/math`, already imported in the file.)

- [ ] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/bots.test.ts`
Expected: FAIL (`tickRoster` missing; ring/flawless assertions fail).

- [ ] **Step 3: Implement in `bots.ts`**

Replace `recordBotMatch`, `tickBot`:

```ts
const GATES = [4, 10, 20];
const rank = (id: ArcherId) => RARITY_ORDER.indexOf(ARCHERS[id].rarity);

/** On crossing a rarity gate, sometimes move to a rarer archer the bot owns (never a weaker one). */
function maybeSwitchMain(before: number, d: BotDoc): BotDoc {
  if (!GATES.some((g) => before < g && d.level >= g)) return d;
  if (mulberry32(seedOf(d) ^ d.level)() < 0.5) return d;
  const better = botCollection(d).archers
    .filter((a) => rank(a.id) > rank(d.character))
    .sort((a, b) => rank(b.id) - rank(a.id) || b.level - a.level)[0];
  return better ? { ...d, character: better.id, archerLevel: better.level } : d;
}

/** One finished match on the bot's record, exactly as a real player's would progress. `entry.scores` = [bot, opponent]. */
export function recordBotMatch(d: BotDoc, botWon: boolean, now: number, entry?: { opponent: string; scores: [number, number] }): BotDoc {
  let b: BotDoc = { ...d };
  const levelBefore = b.level;
  const week = weekKey(now);
  if (b.week !== week) {
    b.week = week;
    b.weekWins = 0;
    b.weekCoins = 0;
  }
  if (botWon) {
    b.wins++;
    b.weekWins++;
    b.weekCoins = (b.weekCoins ?? 0) + botWinCoins(b.level);
    b.lastWinAt = now;
    b.headshots += 2 + (b.wins % 3);
    if (entry && entry.scores[1] === 0) b.flawless++;
  } else b.losses++;
  // Cards from playing slowly upgrade the main archer, at the real card costs, one level at a time.
  if (b.archerLevel < MAX_ARCHER_LEVEL && archerLevelFor(ARCHERS[b.character].rarity, b.wins + b.losses) > b.archerLevel) b.archerLevel++;
  b.xp += MATCH_REWARDS.xpPerMatch + (botWon ? MATCH_REWARDS.xpPerWin : 0);
  while (b.level < MATCH_REWARDS.maxLevel && b.xp >= xpToAdvance(b.level)) {
    b.xp -= xpToAdvance(b.level);
    b.level++;
  }
  b.lastSeen = now;
  if (entry) b.recent = pushRecent(b.recent, { opponent: entry.opponent, scores: entry.scores, won: botWon, at: now });
  return maybeSwitchMain(levelBefore, b);
}

/** Is the bot in its daily play window at this time? */
export function botActive(d: BotDoc, now: number): boolean {
  const hour = new Date(now).getUTCHours();
  return (hour - d.activeFrom + 24) % 24 < d.activeHours;
}

const playsNow = (d: BotDoc, now: number) => !d.lapsed && botActive(d, now);

function matchesThisHour(d: BotDoc, rng: () => number): number {
  return d.style === 'grinder' ? 1 + (rng() < 0.4 ? 1 : 0) : d.style === 'regular' ? (rng() < 0.6 ? 1 : 0) + (rng() < 0.15 ? 1 : 0) : rng() < 0.3 ? 1 : 0;
}

/**
 * One hour of the bots' lives when no player happens to meet them: each bot in its play window plays a few
 * matches against another bot in its window, so both records and both histories agree. Returns the changed bots.
 */
export function tickRoster(bots: Bot[], now: number, rng: () => number): Bot[] {
  const docs = new Map(bots.map((b) => [b.id, b.doc]));
  const changed = new Set<string>();
  const awake = () => bots.filter((b) => playsNow(docs.get(b.id)!, now));
  for (const me of awake()) {
    const n = matchesThisHour(docs.get(me.id)!, rng);
    if (n === 0) {
      docs.set(me.id, { ...docs.get(me.id)!, lastSeen: now - Math.floor(rng() * 50) * 60_000 });
      changed.add(me.id);
      continue;
    }
    for (let i = 0; i < n; i++) {
      const others = awake().filter((o) => o.id !== me.id);
      if (!others.length) break;
      const other = others[Math.floor(rng() * others.length)]!;
      const a = docs.get(me.id)!;
      const o = docs.get(other.id)!;
      const aWins = rng() < a.skill / (a.skill + o.skill);
      const lose = Math.floor(rng() * 5);
      const at = now - (n - i) * 600_000;
      docs.set(me.id, recordBotMatch(a, aWins, at, { opponent: o.name, scores: aWins ? [5, lose] : [lose, 5] }));
      docs.set(other.id, recordBotMatch(o, !aWins, at, { opponent: a.name, scores: aWins ? [lose, 5] : [5, lose] }));
      changed.add(me.id).add(other.id);
    }
  }
  return [...changed].map((id) => ({ id, doc: docs.get(id)! }));
}
```

Also change `botBoardRow`/others untouched. Delete `tickBot`.

- [ ] **Step 4: Run to verify it passes**

Run: `cd phaser-game && npx vitest run src/economy/bots.test.ts`
Expected: PASS.

- [ ] **Step 5: Add the player's ring and `finished` output (test first)**

Append to `protocol.test.ts` (it already imports `Bot, makeBot`, `MIN_MATCH_MS`, `runAction`, and defines `T`, `rng`, `run`):

```ts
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
```
Also extend the existing test `'online: registered by both, the loser is paid at once and the winner after agreement'` (same file): after the report that decides the winner, add `expect(out.finished[0]).toMatchObject({ opponentUid: '<the other uid that test registered>', won: true })` (read the two uids from that test's `call(...)` lines and use the opponent of the reporter).

Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts` → FAIL (`finished` undefined).

Implement in `protocol.ts`:

```ts
export interface FinishedMatch {
  opponentUid?: string;
  botId?: string;
  won: boolean;
  /** [me, opponent] */
  scores: [number, number];
  at: number;
}
```
- Add `finished: FinishedMatch[]` to `RunOutput` and `BotResult` gets `scores: [number, number]`.
- Declare `const finished: FinishedMatch[] = [];` next to `const botResults: BotResult[] = [];` (line ~214), include it in every returned `RunOutput` (the early stale-device return at line ~191 uses `finished: []`).
- In `report`, in the bot branch right where `botResults.push` happens: `if (botId && (pays || ev.abandon)) { botResults.push({ botId, botWon: !ev.won, scores: ev.scores }); finished.push({ botId, won: ev.won, scores: ev.scores, at: now }); }`.
- In the online/friend branch after `const paid = payJudged(...)`: `finished.push({ opponentUid: opponentIn(id) ?? matches[id]?.players.find((p) => p !== uid), won: ev.won, scores: ev.scores, at: now });` for `ev.mode === 'online'` only when `!ev.abandon || ev.won === false` is irrelevant: push once per report. (Friend duels also appear in history; use the same push for mode `'friend'`.)

In `snapshot.ts`: add `recent?: MatchEntry[]` to `EcoSnapshot` (comment: "Last 10 finished matches, newest first; server-only"), include `'recent'` in `ServerOnly`, destructure it in `snapshotOf` and spread `...(recent?.length ? { recent } : {})`. In `runAction`'s final `snapshotOf(prof, base.version + 1, { ..., recent: base.recent })` keep the existing ring (index.ts adds new entries because it knows the opponent's name).

Run: `cd phaser-game && npx vitest run src/economy` → PASS.

- [ ] **Step 6: Wire the function (rings, tick, backfill)**

In `functions/src/index.ts`:

1. Imports: replace `recordBotMatch, tickBot` import with `recordBotMatch, tickRoster, upgradeBotDoc`; add `import { pushRecent } from '../../phaser-game/src/economy/profile';`.
2. `ensureBots`: after creating missing bots, upgrade existing v1 docs:

```ts
async function ensureBots(now: number) {
  const refs = BOT_IDS.map((id) => db.doc(`bots/${id}`));
  const snaps = await db.getAll(...refs);
  const batch = db.batch();
  let writes = 0;
  snaps.forEach((s, n) => {
    if (!s.exists) { batch.set(refs[n]!, makeBot(n, now).doc); writes++; return; }
    const d = s.data() as BotDoc;
    if (typeof (d as { joinedAt?: unknown }).joinedAt !== 'number') { batch.set(refs[n]!, upgradeBotDoc(s.id, d, now)); writes++; }
  });
  if (writes) await batch.commit();
}
```
`loadBots` maps `upgradeBotDoc(s.id, s.data() as BotDoc, Date.now())` so a read never sees a v1 doc.
3. Player-vs-bot writes (the `botWrites` loop near `recordBotMatch(d, b.botWon, now)`): read the player's display name inside the transaction reads (`const meName = (await tx.get(db.doc(`presence/${uid}`))).get('name') ?? 'Player'` placed with the other reads, before any write) and call `recordBotMatch(d, b.botWon, now, { opponent: meName, scores: [b.scores[1], b.scores[0]] })`.
4. After `runAction`, build the player's ring: for each `r.finished` entry compute the opponent name (bot: its doc `name` from the already-loaded bot snaps; human: `presence/{opponentUid}.name`, read with the other reads; fallback `'Player'`), then `state.recent = r.finished.reduce((ring, f) => pushRecent(ring, { opponent: nameOf(f), scores: f.scores, won: f.won, at: f.at }), r.state.recent)`, and write that state (the existing `tx.set(economy/{uid}, ...)` uses `r.state`; spread the new `recent` into it).
5. `botsTick`: replace the per-bot loop with

```ts
const snaps = await db.getAll(...BOT_IDS.map((id) => db.doc(`bots/${id}`)));
const bots = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, doc: upgradeBotDoc(s.id, s.data() as BotDoc, now) }));
const changed = tickRoster(bots, now, rng);
```
then write each changed bot and its `botBoardRow` exactly as the old loop did, and log `botsTick: ${changed.length}/${BOT_COUNT} bots played`.

- [ ] **Step 7: Emulator tests**

Create `functions/test/bots.emulator.test.ts` (the shared file for this plan's emulator tests; later tasks append to it):

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { BOT_IDS, BotDoc, BotDocV1, upgradeBotDoc } from '../../phaser-game/src/economy/bots';

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
export const aDb = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'bots-test'));

export const mk = (name: string) => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, name);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const eco = httpsCallable(fns, 'eco');
  return {
    app,
    auth,
    get uid() { return auth.currentUser!.uid; },
    eco: async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any },
  };
};

const a = mk('bots-a');
const b = mk('bots-b');
beforeAll(async () => {
  await signInAnonymously(a.auth);
  await signInAnonymously(b.auth);
  await a.eco('load');
  await b.eco('load');
  await a.eco('startMatch', { mode: 'bot' }); // creates the roster (ensureBots)
});
afterAll(async () => { await Promise.all([deleteApp(a.app), deleteApp(b.app)]); });

describe('bot players (emulator)', () => {
  it('backfills a stored v1 bot without moving level, record or archer', async () => {
    const id = BOT_IDS[10]!;
    const now = (await aDb.doc(`bots/${id}`).get()).data() as BotDoc;
    const { joinedAt: _j, recent: _r, headshots: _h, flawless: _f, lapsed: _l, pending: _p, ...v1 } = now;
    await aDb.doc(`bots/${id}`).set(v1 as BotDocV1);
    await a.eco('startMatch', { mode: 'bot' }); // ensureBots runs on every bot start
    const after = (await aDb.doc(`bots/${id}`).get()).data() as BotDoc;
    expect(typeof after.joinedAt).toBe('number');
    for (const k of ['name', 'level', 'xp', 'wins', 'losses', 'character', 'archerLevel'] as const) expect(after[k]).toEqual(v1[k]);
    expect(upgradeBotDoc(id, after, Date.now())).toEqual(after);
  });

  it('a bot match writes the same history entry on the player and on the bot', async () => {
    const start = await a.eco('startMatch', { mode: 'bot' });
    const { matchId, bot } = start.result as { matchId: string; bot: { name: string } };
    // Leaving counts at once (no 20 s wait): a loss for the player, a win for the bot.
    await a.eco('reportMatch', { mode: 'bot', won: false, abandon: true, matchId, scores: [0, 0], headshots: 0, birds: 0 });
    const me = (await aDb.doc(`economy/${a.uid}`).get()).data()!;
    expect(me.recent[0]).toMatchObject({ opponent: bot.name, won: false });
    const botDoc = (await aDb.collection('bots').where('name', '==', bot.name).get()).docs[0]!.data() as BotDoc;
    expect(botDoc.recent[0]).toMatchObject({ won: true, scores: [0, 0] });
    expect(botDoc.recent[0]!.opponent).toBe((await aDb.doc(`presence/${a.uid}`).get()).get('name') ?? 'Player');
  });
});
```
Notes: if `presence/{uid}.name` is not written for a plain guest in the emulator, the entry falls back to `'Player'`, which is what the assertion compares to. The `tickRoster` pairing is covered by the pure tests in Step 1; add one emulator case that calls the exported body of `botsTick` (extract the loop into `export async function runBotsTick(now: number)` in `functions/src/index.ts`, have `botsTick` call it) with `now` set to a UTC hour inside several bots' windows (first set `activeFrom` to that hour on ten bot docs through `aDb`), then asserts at least two bots' `wins + losses` grew and the roster's total wins gained equals its total losses gained.

Run: `npm --prefix functions run test:emulator`
Expected: PASS.

- [ ] **Step 8: Typecheck, full unit run, commit**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: PASS.

```bash
git add -A phaser-game/src functions/src functions/test
git commit -m "Match history agrees on both sides; bots play each other; archer growth by card cost

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Profile builders and the contract test

**Files:**
- Create: `phaser-game/src/economy/profileBuild.ts`
- Test: `phaser-game/src/economy/profileBuild.test.ts`

**Interfaces:**
- Consumes: `PlayerProfile`, `earnedAchievements`, `PRESENCE_STALE_MS` (Task 1); `BotDoc`, `botCollection`, `botPower`, `botActive` (Task 2); `EcoSnapshot` (with `recent`, Task 3); `powerOf`, `TOURS`.
- Produces:
  - `botPresence(d: BotDoc, now: number): ProfilePresence` (exported from `bots.ts`, add there: online while `!lapsed && botActive`, else offline with `lastSeen = d.lastSeen`)
  - `profileOfBot(uid: string, d: BotDoc, x: { now: number; weekRank: number | null }): PlayerProfile`
  - `interface PlayerExtras { name: string; photo: string | null; country: string; joinedAt: number; weekRank: number | null; presence: ProfilePresence; linked: boolean }`
  - `profileOfPlayer(uid: string, s: EcoSnapshot, x: PlayerExtras): PlayerProfile`

- [ ] **Step 1: Write the failing test**

```ts
// phaser-game/src/economy/profileBuild.test.ts
import { describe, expect, it } from 'vitest';
import { BOT_COUNT, makeBot } from './bots';
import { ARCHER_IDS, MAX_ARCHER_LEVEL } from './data';
import { DAY_MS } from './economy';
import { PlayerProfile } from './profile';
import { profileOfBot, profileOfPlayer } from './profileBuild';
import { freshSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 12 * 3_600_000;

/** The type tree of a value: same keys, same primitive types, arrays by element type. */
function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : ['empty'];
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape((v as Record<string, unknown>)[k])]));
  return v === null ? 'null' : typeof v;
}

function playerLike(): PlayerProfile {
  const s = freshSnapshot();
  s.level = 12; s.wins = 40; s.losses = 30; s.character = 'ranger';
  s.eco.archers.ranger = { owned: true, level: 4, cards: 0 };
  s.eco.totals.headshots = 90;
  s.recent = [{ opponent: 'Zed', scores: [5, 3], won: true, at: T - 1000 }];
  return profileOfPlayer('u'.repeat(28), s, { name: 'Alex', photo: null, country: 'BD', joinedAt: T - 30 * DAY_MS, weekRank: null, presence: { state: 'online', lastSeen: T }, linked: false });
}
function botLike(n = 3): PlayerProfile {
  const b = makeBot(n, T);
  return profileOfBot(b.id, b.doc, { now: T, weekRank: null });
}

describe('profile contract', () => {
  it('a bot and a player produce the same fields and types', () => {
    const p = playerLike();
    const b = botLike();
    // Same keys at every level; `recent` may differ in length, so compare an element-typed shape.
    expect(shape(b)).toEqual(shape(p));
  });

  it('has no isBot-like field anywhere', () => {
    const text = JSON.stringify(botLike()).toLowerCase();
    expect(text).not.toContain('"isbot"');
    expect(Object.keys(botLike())).not.toContain('bot');
  });

  it('every bot profile stays inside the ranges real players produce', () => {
    for (let n = 0; n < BOT_COUNT; n++) {
      const p = botLike(n);
      expect(p.uid).toMatch(/^[A-Za-z0-9]{28}$/);
      expect(p.power).toBeGreaterThanOrEqual(100);
      expect(p.archerLevel).toBeGreaterThanOrEqual(1);
      expect(p.archerLevel).toBeLessThanOrEqual(MAX_ARCHER_LEVEL);
      expect(p.collection.archers.every((a) => ARCHER_IDS.includes(a.id))).toBe(true);
      expect(p.collection.bows).toContain('training');
      expect(p.collection.arrows).toContain('wooden');
      expect(p.recent.length).toBeLessThanOrEqual(10);
      expect(p.photo).toBeNull();
      expect(p.joinedAt).toBeLessThan(T);
      expect(['online', 'match', 'offline']).toContain(p.presence.state);
    }
  });

  it('a player profile carries only what is public', () => {
    const text = JSON.stringify(playerLike());
    for (const secret of ['coins', 'gems', 'email', 'rewardedMatchIds', 'tickets']) expect(text).not.toContain(`"${secret}"`);
  });

  it('presence: a lapsed or sleeping bot is offline with its real last-seen time', () => {
    const lapsed = makeBot(0, T).doc;
    const p = profileOfBot('x'.repeat(28), { ...lapsed, lapsed: true, lastSeen: T - 5 * DAY_MS }, { now: T, weekRank: null });
    expect(p.presence).toEqual({ state: 'offline', lastSeen: T - 5 * DAY_MS });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/economy/profileBuild.test.ts`
Expected: FAIL, cannot find module `./profileBuild`.

- [ ] **Step 3: Implement**

Add to `bots.ts` (export):

```ts
import type { ProfilePresence } from './profile';
/** What a friends list or profile shows for a bot right now. */
export function botPresence(d: BotDoc, now: number): ProfilePresence {
  return playsNow(d, now) ? { state: 'online', lastSeen: now } : { state: 'offline', lastSeen: d.lastSeen };
}
```

Create `profileBuild.ts`:

```ts
import { BotDoc, botCollection, botPower, botPresence } from './bots';
import { ARCHER_IDS, archersOf, MAX_ARCHER_LEVEL, TOURS } from './data';
import { earnedAchievements, PlayerProfile, ProfilePresence } from './profile';
import type { EcoSnapshot } from './snapshot';
import { powerOf } from './stats';

export function profileOfBot(uid: string, d: BotDoc, x: { now: number; weekRank: number | null }): PlayerProfile {
  return {
    uid, name: d.name, photo: null, country: d.country, joinedAt: d.joinedAt,
    level: d.level, power: botPower(d), character: d.character, archerLevel: d.archerLevel,
    wins: d.wins, losses: d.losses, weekRank: x.weekRank,
    collection: botCollection(d), recent: d.recent.slice(0, 10), presence: botPresence(d, x.now),
  };
}

export interface PlayerExtras {
  name: string;
  photo: string | null;
  country: string;
  joinedAt: number;
  weekRank: number | null;
  presence: ProfilePresence;
  linked: boolean;
}

export function profileOfPlayer(uid: string, s: EcoSnapshot, x: PlayerExtras): PlayerProfile {
  const archers = ARCHER_IDS.filter((id) => s.eco.archers[id].owned).map((id) => ({ id, level: s.eco.archers[id].level }));
  const mainLevel = s.eco.archers[s.character]?.level ?? 1;
  const t = s.eco.totals;
  return {
    uid, name: x.name, photo: x.photo, country: x.country, joinedAt: x.joinedAt,
    level: s.level, power: powerOf(s.character, mainLevel), character: s.character, archerLevel: mainLevel,
    wins: s.wins, losses: s.losses, weekRank: x.weekRank,
    collection: {
      archers,
      bows: ['training', ...Object.keys(s.eco.gear.bows).filter((k) => (s.eco.gear.bows as Record<string, number>)[k]! > 0)] as PlayerProfile['collection']['bows'],
      arrows: ['wooden', ...Object.keys(s.eco.gear.arrows).filter((k) => (s.eco.gear.arrows as Record<string, number>)[k]! > 0)] as PlayerProfile['collection']['arrows'],
      achievements: earnedAchievements({
        wins: t.wins, headshots: t.headshots, flawless: t.flawless, unlocked: archers.length,
        maxed: archers.filter((a) => a.level >= MAX_ARCHER_LEVEL).length,
        tour: TOURS.filter((tour) => tour.level <= s.level).length, level: s.level, chestsOpened: t.chestsOpened,
        friends: t.friends, friendWins: t.friendWins,
        rareUnlockedAll: archersOf('rare').every((id) => s.eco.archers[id].owned), linked: x.linked,
      }),
    },
    recent: (s.recent ?? []).slice(0, 10), presence: x.presence,
  };
}
```

Before finishing this step, confirm `unlockedTours()` is level-based so the two builders agree: `grep -n "unlockedTours" -A4 phaser-game/src/economy/economy.ts`. If it is not `TOURS.filter(level <= level).length`, use that same expression in both builders.

- [ ] **Step 4: Run to verify it passes**

Run: `cd phaser-game && npx vitest run src/economy/profileBuild.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/economy
git commit -m "Profile builders for players and bots, pinned by a contract test

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The `profile` action (function + client method)

**Files:**
- Modify: `phaser-game/src/economy/protocol.ts` (action name)
- Modify: `functions/src/index.ts` (handler)
- Modify: `phaser-game/src/economy/remote.ts` (`profile(uid)`)
- Test: `functions/test/` emulator test, `phaser-game/src/economy/remote.test.ts`

**Interfaces:**
- Consumes: `profileOfBot`, `profileOfPlayer` (Task 4), `isBotId`, `upgradeBotDoc`, `weekKey`, `OFFLINE_AFTER` logic (`PRESENCE_STALE_MS`).
- Produces: `EcoAction` gains `'profile'`; request `{ action: 'profile', args: { uid: string } }`; response `{ result: { ok: true, profile: PlayerProfile } | { ok: false, reason: 'Player not found' }, state }`; client `economy.profile(uid: string): Promise<PlayerProfile | null>`.

- [ ] **Step 1: Write the failing emulator test**

Append to `functions/test/bots.emulator.test.ts` inside the `describe` (it already has `a`, `b`, `aDb`, `BOT_IDS`):

```ts
  it('profile: a bot and a human come back in the same shape, a bad uid is refused', async () => {
    const botId = BOT_IDS[0]!;
    const asBot = (await a.eco('profile', { uid: botId })).result;
    const asHuman = (await a.eco('profile', { uid: b.uid })).result;
    expect(asBot.ok).toBe(true);
    expect(asHuman.ok).toBe(true);
    expect(Object.keys(asBot.profile).sort()).toEqual(Object.keys(asHuman.profile).sort());
    expect(Object.keys(asBot.profile.collection).sort()).toEqual(Object.keys(asHuman.profile.collection).sort());
    expect(JSON.stringify(asBot)).not.toMatch(/isBot/i);
    expect((await a.eco('profile', { uid: 'nobody' })).result).toEqual({ ok: false, reason: 'Player not found' });
    expect((await a.eco('profile', { uid: 'a/b' })).result).toEqual({ ok: false, reason: 'Player not found' });
  });
```

Run: `npm --prefix functions run test:emulator`
Expected: FAIL (unknown action).

- [ ] **Step 2: Implement**

`protocol.ts`: add `| 'profile'` to the `EcoAction` union (with a comment "another player's card; handled in functions/src/index.ts, never by runAction").

`functions/src/index.ts`, add above `eco`:

```ts
/** How many rows beat `coins` on this week's board, plus one; null without a row. */
async function weekRankOf(uid: string, now: number): Promise<number | null> {
  const col = db.collection(`leaderboards/${weekKey(now)}/players`);
  const row = await col.doc(uid).get();
  if (!row.exists) return null;
  const ahead = await col.where('coins', '>', row.get('coins') as number).count().get();
  return ahead.data().count + 1;
}

/** Another player's profile: one function, one shape, for humans and bots alike. */
async function profileCall(uid: string, req: EcoRequest, linked: boolean) {
  const now = Date.now();
  const target = (req.args as { uid?: unknown } | undefined)?.uid;
  const mine = await db.doc(`economy/${uid}`).get();
  const state = mine.exists ? stripTs(mine.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, now, rng, linked).state;
  const notFound = { result: { ok: false, reason: 'Player not found' }, state };
  if (typeof target !== 'string' || !target || target.length > 128 || target.includes('/')) return notFound;
  const weekRank = await weekRankOf(target, now);
  if (BOT_IDS.includes(target)) {
    const snap = await db.doc(`bots/${target}`).get();
    if (!snap.exists) return notFound;
    return { result: { ok: true, profile: profileOfBot(target, upgradeBotDoc(target, snap.data() as BotDoc, now), { now, weekRank }) }, state };
  }
  const [eco, prof, presence, row, user] = await Promise.all([
    db.doc(`economy/${target}`).get(), db.doc(`profiles/${target}`).get(), db.doc(`presence/${target}`).get(),
    db.doc(`leaderboards/${weekKey(now)}/players/${target}`).get(), getAuth().getUser(target).catch(() => null),
  ]);
  if (!eco.exists || !user) return notFound;
  const at = (presence.get('at') as FirebaseFirestore.Timestamp | undefined)?.toMillis() ?? 0;
  const fresh = now - at < PRESENCE_STALE_MS;
  const profile = profileOfPlayer(target, stripTs(eco.data() as EcoSnapshot), {
    name: String(prof.get('displayName') || presence.get('name') || 'Player').slice(0, 24),
    photo: boardPhoto(row.get('photo')), country: String(prof.get('country') ?? ''),
    joinedAt: user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : now,
    weekRank, presence: { state: fresh ? (presence.get('state') === 'match' ? 'match' : 'online') : 'offline', lastSeen: at },
    linked: user.providerData.some((p) => p.providerId === 'google.com'),
  });
  return { result: { ok: true, profile }, state };
}
```
Imports to add: `profileOfBot, profileOfPlayer` from `profileBuild`, `PRESENCE_STALE_MS` from `profile`, `upgradeBotDoc`.

In `eco`, immediately after the `claimDevice`/transfer blocks and before `try {`: `if (req.action === 'profile') return profileCall(uid, req, linked);`. (It is read-only, so it skips the stale-device check, as `load` does.)

`remote.ts`, next to `startBotMatch`:

```ts
  /** Another player's profile (bots included, they look the same); null offline or when the player is gone. */
  async profile(uid: string): Promise<PlayerProfile | null> {
    const r = (await this.send({ action: 'profile', args: { uid } })) as { ok?: boolean; profile?: PlayerProfile } | null;
    return r?.ok && r.profile ? r.profile : null;
  }
```
(`import type { PlayerProfile } from './profile';`.) Add a test in `remote.test.ts` modelled on the `startBotMatch` test: a fake backend returning `{ ok: true, profile }` gives the profile; returning `null` gives `null`.

- [ ] **Step 3: Run**

Run: `npm --prefix functions run test:emulator && cd phaser-game && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add -A phaser-game/src functions
git commit -m "Add the profile action: one shape for players and bots

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Friend requests, lazy answers and presence for bots

**Files:**
- Modify: `phaser-game/src/economy/bots.ts` (`botAnswer`)
- Modify: `functions/src/index.ts` (`socialCall`)
- Test: `phaser-game/src/economy/bots.test.ts`, emulator test

**Interfaces:**
- Consumes: `PendingAnswer`, `botActive`, `botPresence`, `isBotId`, `botPower` (Tasks 2/4); `respond`, `freshSocial` from `economy/social.ts`.
- Produces: `botAnswer(botId: string, requester: string, d: BotDoc, now: number): PendingAnswer` — about 70% accept, 15% decline, 15% ignore; lapsed bots always ignore; due time = start of the bot's next play window (now if inside) plus 1–90 minutes.

- [ ] **Step 1: Write the failing unit tests** (append to `bots.test.ts`)

```ts
import { botAnswer } from './bots';

describe('botAnswer', () => {
  const d = { ...makeBot(2, T).doc, lapsed: false, activeFrom: 8, activeHours: 6 };
  it('is deterministic per bot, requester and day', () => {
    expect(botAnswer('b', 'u1', d, T)).toEqual(botAnswer('b', 'u1', d, T));
  });
  it('splits about 70/15/15 across many requesters', () => {
    const n = { accept: 0, decline: 0, ignore: 0 };
    for (let i = 0; i < 3000; i++) n[botAnswer('b', `u${i}`, d, T).answer]++;
    expect(n.accept / 3000).toBeGreaterThan(0.64);
    expect(n.accept / 3000).toBeLessThan(0.76);
    expect(n.decline / 3000).toBeGreaterThan(0.1);
    expect(n.ignore / 3000).toBeGreaterThan(0.1);
  });
  it('answers within 1–90 minutes while awake, and at the next window start plus that when asleep', () => {
    const noon = DAY_MS * 20_000 + 12 * 3_600_000; // inside 8–14 UTC
    for (let i = 0; i < 50; i++) {
      const a = botAnswer('b', `u${i}`, d, noon);
      expect(a.at - noon).toBeGreaterThanOrEqual(60_000);
      expect(a.at - noon).toBeLessThanOrEqual(90 * 60_000);
    }
    const night = DAY_MS * 20_000 + 2 * 3_600_000; // 6 h before the window opens
    expect(botAnswer('b', 'u1', d, night).at - night).toBeGreaterThanOrEqual(6 * 3_600_000);
  });
  it('a lapsed bot never answers', () => {
    for (let i = 0; i < 30; i++) expect(botAnswer('b', `u${i}`, { ...d, lapsed: true }, T).answer).toBe('ignore');
  });
});
```

Run: `cd phaser-game && npx vitest run src/economy/bots.test.ts` → FAIL (`botAnswer` missing).

- [ ] **Step 2: Implement `botAnswer` in `bots.ts`**

```ts
/** How a bot answers a friend request, decided when it arrives (deterministic, so repeat calls agree). */
export function botAnswer(botId: string, requester: string, d: BotDoc, now: number): PendingAnswer {
  const r = mulberry32(hashStr(`${botId}|${requester}|${Math.floor(now / DAY_MS)}`));
  const u = r();
  const answer: PendingAnswer['answer'] = d.lapsed ? 'ignore' : u < 0.7 ? 'accept' : u < 0.85 ? 'decline' : 'ignore';
  const hour = new Date(now).getUTCHours();
  const wait = botActive(d, now) ? 0 : ((d.activeFrom - hour + 24) % 24) * 3_600_000;
  return { answer, at: now + wait + Math.floor((1 + r() * 89) * 60_000) };
}
```
Run the same test → PASS.

- [ ] **Step 3: Emulator tests first**

Append to `functions/test/bots.emulator.test.ts`: add `botAnswer` to its `bots` import, then add this helper above the `describe` and these tests inside it:

```ts
/** A stored bot whose answer to `uid` today is `answer` (the answer is a pure function of bot, requester and day). */
async function botWhoAnswers(uid: string, answer: 'accept' | 'decline' | 'ignore'): Promise<string> {
  for (const id of BOT_IDS) {
    const d = upgradeBotDoc(id, (await aDb.doc(`bots/${id}`).get()).data() as BotDoc, Date.now());
    if (!d.lapsed && botAnswer(id, uid, d, Date.now()).answer === answer) return id;
  }
  throw new Error(`no bot answers ${answer}`);
}
const friendsOf = async (uid: string) => ((await aDb.doc(`social/${uid}`).get()).get('friends') ?? {}) as Record<string, unknown>;
```

```ts
  it('friend request to a bot: stored, answered lazily once due, presence topped up', async () => {
    const botId = await botWhoAnswers(a.uid, 'accept');
    expect((await a.eco('friendRequest', { uid: botId })).result).toMatchObject({ ok: true, friends: false });
    const bot = (await aDb.doc(`bots/${botId}`).get()).data() as BotDoc;
    expect(bot.pending[a.uid]!.answer).toBe('accept');
    await a.eco('social'); // not due yet
    expect(Object.keys(await friendsOf(a.uid))).not.toContain(botId);
    await aDb.doc(`bots/${botId}`).update({ [`pending.${a.uid}.at`]: Date.now() - 1000 });
    await a.eco('social');
    expect(Object.keys(await friendsOf(a.uid))).toContain(botId);
    expect(Object.keys(await friendsOf(botId))).toContain(a.uid);
    expect((await aDb.doc(`bots/${botId}`).get()).get(`pending.${a.uid}`)).toBeUndefined();
    expect((await aDb.doc(`presence/${botId}`).get()).data()).toMatchObject({ name: bot.name, level: bot.level, archer: bot.character });
  });

  it('a declined request leaves no friendship; an ignored one stays pending', async () => {
    const no = await botWhoAnswers(b.uid, 'decline');
    await b.eco('friendRequest', { uid: no });
    await aDb.doc(`bots/${no}`).update({ [`pending.${b.uid}.at`]: Date.now() - 1000 });
    await b.eco('social');
    expect(Object.keys(await friendsOf(b.uid))).not.toContain(no);
    expect(Object.keys(((await aDb.doc(`social/${b.uid}`).get()).get('requestsOut') ?? {}) as object)).not.toContain(no);

    const ghost = await botWhoAnswers(b.uid, 'ignore');
    await b.eco('friendRequest', { uid: ghost });
    await b.eco('social');
    expect(Object.keys(await friendsOf(b.uid))).not.toContain(ghost);
    expect(Object.keys(((await aDb.doc(`social/${b.uid}`).get()).get('requestsOut') ?? {}) as object)).toContain(ghost);
  });
```
Run: `npm --prefix functions run test:emulator` → FAIL (no `pending` written yet).

- [ ] **Step 4: Implement in `socialCall`**

Inside the transaction in `socialCall` (`functions/src/index.ts`), **before** `runSocial` and with all reads before any write:

```ts
const botNow = Date.now();
// Bots I asked or befriended: their answers may be due, and their presence needs a top-up.
const botIds = [...new Set([...Object.keys(mine?.requestsOut ?? {}), ...Object.keys(mine?.friends ?? {}), ...(otherUid ? [otherUid] : [])])].filter((id) => BOT_IDS.includes(id));
const botSnaps = botIds.length ? await tx.getAll(...botIds.map((id) => db.doc(`bots/${id}`)), ...botIds.map((id) => db.doc(`social/${id}`))) : [];
const botDocs: Record<string, BotDoc> = {};
const botSocial: Record<string, SocialDoc> = {};
botIds.forEach((id, i) => {
  const b = botSnaps[i]!;
  if (b.exists) botDocs[id] = upgradeBotDoc(id, b.data() as BotDoc, botNow);
  const s = botSnaps[botIds.length + i]!;
  botSocial[id] = s.exists ? (s.data() as SocialDoc) : freshSocial('');
});
// Answers that are due: accept/decline through the same transform a human's answer uses.
let mineNow = mine;
const botWrites: Record<string, BotDoc> = {};
const socialWrites: Record<string, SocialDoc> = {};
for (const id of botIds) {
  const d = botDocs[id];
  const p = d?.pending[uid];
  if (!d || !p || p.at > botNow || p.answer === 'ignore' || !mineNow) continue;
  const r = respond(botSocial[id]!, id, mineNow, uid, p.answer === 'accept', botNow);
  const { [uid]: _gone, ...rest } = d.pending;
  botWrites[id] = { ...d, pending: rest };
  if (r.ok) {
    botSocial[id] = r.me;
    mineNow = r.them;
    socialWrites[id] = r.me;
  }
}
```
Pass `mine: mineNow` (and, when `otherUid` is a bot, `other: botSocial[otherUid]`) into `runSocial`'s context instead of the raw docs. After `runSocial`:

```ts
const finalMine = out.social[uid] ?? mineNow;
// A new request to a bot: decide its answer now, store it on the bot.
if (req.action === 'friendRequest' && otherUid && botDocs[otherUid] && out.result.ok && !out.result.friends) {
  const d = botDocs[otherUid]!;
  botWrites[otherUid] = { ...(botWrites[otherUid] ?? d), pending: { ...(botWrites[otherUid] ?? d).pending, [uid]: botAnswer(otherUid, uid, d, botNow) } };
}
for (const [id, d] of Object.entries(botWrites)) tx.set(db.doc(`bots/${id}`), d);
for (const [id, s] of Object.entries(socialWrites)) if (!(id in out.social)) tx.set(db.doc(`social/${id}`), s);
// Presence of my bot friends: online inside their window, otherwise stamped with their real last-seen time.
for (const id of Object.keys(finalMine?.friends ?? {})) {
  const d = botDocs[id];
  if (!d) continue;
  const p = botPresence(d, botNow);
  tx.set(db.doc(`presence/${id}`), { name: d.name, state: 'online', at: Timestamp.fromMillis(p.lastSeen), level: d.level, archer: d.character, power: botPower(d) });
}
```
(If `mineNow` changed, make sure the existing `for (const [id, d] of Object.entries(out.social)) tx.set(social/{id}, d)` still writes `social/{uid}`; when only a lazy answer applied and the action is `social`, `out.social` may omit `uid`, so add `if (mineNow !== mine && !(uid in out.social)) tx.set(db.doc(`social/${uid}`), mineNow!)`.) Imports: `Timestamp` from `firebase-admin/firestore`, `respond`, `freshSocial` from `economy/social`, `botAnswer`, `botPresence`, `botPower`.

Note `runSocial`'s `result` shape: `out.result` is the object built per case (`{ ok: true, friends }` for requests). Adjust the property access to match the real type with a cast `(out.result as { ok?: boolean; friends?: boolean })`.

- [ ] **Step 5: Run**

Run: `npm --prefix functions run test:emulator && cd phaser-game && npm test`
Expected: PASS.

- [ ] **Step 6: Presence staleness in the client**

`SocialClient.refresh()` already calls `act('social')` on every FRIENDS open, which tops presence up. Check how long FRIENDS can stay open without another call: `grep -n "refresh()" -r phaser-game/src`. If `FriendsScene` only calls it once, add a 60 s repeat while the scene is active, next to the existing heartbeat, in `FriendsScene.create`:

```ts
const poll = this.time.addEvent({ delay: 60_000, loop: true, callback: () => void social.refresh() });
this.events.once('shutdown', () => poll.remove());
```
(Without it a bot friend would show offline after 150 s on an open FRIENDS screen.)

- [ ] **Step 7: Commit**

```bash
git add -A phaser-game/src functions
git commit -m "Bots answer friend requests like people (delay, sometimes no) and show presence

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Challenging a bot (delayed accept, friendly bot ticket)

**Files:**
- Create: `functions/src/botInvite.ts`
- Modify: `functions/src/index.ts` (schedule on invite, `botAnswerInvite` task function)
- Modify: `phaser-game/src/economy/anticheat.ts` (`Ticket.friendly`, `issueTicket`)
- Modify: `phaser-game/src/economy/protocol.ts` (`startMatch` `friendBot`, report path, `bot.uid`)
- Modify: `phaser-game/src/economy/remote.ts` (`startBotMatch(friendBot?)`)
- Modify: `functions/package.json` only if the admin SDK import path needs it (it does not: `firebase-admin/functions` ships in `firebase-admin`)
- Test: `functions/test/botInvite.test.ts` (emulator), `phaser-game/src/economy/protocol.test.ts`

**Interfaces:**
- Consumes: `botActive`, `botPresence` (Tasks 2/4), `Invite` from `economy/social.ts`.
- Produces:
  - `answerBotInvite(db: Firestore, inviteId: string, now: number, rng: () => number): Promise<'accepted' | 'declined' | 'skipped'>` — flips an open, unexpired invite to accepted (85%) or declined (15%).
  - A bot invite's `room` is `l:<inviteId>` (the client uses the prefix to play locally instead of joining Photon).
  - `startMatch {mode: 'bot', friendBot: string}`: the server issues a ticket for that bot only if it is in my friends; the ticket is `friendly`, pays XP only.
  - `startMatch` response `bot` gains `uid: string` (the bot's id) for entry points.

- [ ] **Step 1: Failing test for the delayed answer (emulator)**

Append to `functions/test/bots.emulator.test.ts` (add `import { answerBotInvite } from '../src/botInvite';` and `BotDoc`/`upgradeBotDoc` are already imported), inside the `describe`:

```ts
  it('answerBotInvite accepts an open invite, declines about 15%, skips an expired or answered one', async () => {
    const make = async (over: Record<string, unknown>) => {
      const id = `inv${Math.random().toString(36).slice(2)}`;
      await aDb.doc(`invites/${id}`).set({ from: 'u1', fromName: 'A', to: 'bot', room: `l:${id}`, expiresAt: Date.now() + 60_000, status: 'open', ...over });
      return id;
    };
    const open = await make({});
    expect(await answerBotInvite(aDb, open, Date.now(), () => 0.5)).toBe('accepted');
    expect((await aDb.doc(`invites/${open}`).get()).get('status')).toBe('accepted');
    expect(await answerBotInvite(aDb, await make({}), Date.now(), () => 0.99)).toBe('declined');
    const expired = await make({ expiresAt: Date.now() - 1 });
    expect(await answerBotInvite(aDb, expired, Date.now(), () => 0.5)).toBe('skipped');
    expect((await aDb.doc(`invites/${expired}`).get()).get('status')).toBe('open');
    expect(await answerBotInvite(aDb, open, Date.now(), () => 0.5)).toBe('skipped'); // already answered
  });

  it('a challenge to a bot friend is local inside its window and an ordinary expiring invite outside it', async () => {
    const hour = new Date().getUTCHours();
    const befriend = async (botId: string, window: { activeFrom: number; activeHours: number }) => {
      await aDb.doc(`bots/${botId}`).update({ ...window, lapsed: false });
      await aDb.doc(`social/${a.uid}`).set({ friends: { [botId]: { since: Date.now() } } }, { merge: true });
      await aDb.doc(`social/${botId}`).set({ friends: { [a.uid]: { since: Date.now() } } }, { merge: true });
    };
    const inWindow = BOT_IDS[20]!;
    await befriend(inWindow, { activeFrom: hour, activeHours: 6 });
    const r = (await a.eco('invite', { uid: inWindow })).result;
    expect(r.ok).toBe(true);
    expect(r.room).toMatch(/^l:/);
    await a.eco('cancelInvite', { id: r.id });

    const asleep = BOT_IDS[21]!;
    await befriend(asleep, { activeFrom: (hour + 12) % 24, activeHours: 4 });
    const r2 = (await a.eco('invite', { uid: asleep })).result;
    expect(r2.ok).toBe(true);
    expect(r2.room).not.toMatch(/^l:/);
    expect((await aDb.doc(`invites/${r2.id}`).get()).get('status')).toBe('open');
  });
```
Run: `npm --prefix functions run test:emulator` → FAIL (module missing).

- [ ] **Step 2: Implement `botInvite.ts`**

```ts
import type { Firestore } from 'firebase-admin/firestore';
import type { Invite } from '../../phaser-game/src/economy/social';

/** Seconds a bot takes to answer a challenge (3–12), and the share it accepts. */
export const BOT_INVITE_DELAY_S = (rng: () => number) => 3 + Math.floor(rng() * 10);
export const BOT_INVITE_ACCEPT = 0.85;

/** The delayed answer to a challenge sent to a bot, applied only to an open, unexpired invite. */
export async function answerBotInvite(db: Firestore, inviteId: string, now: number, rng: () => number): Promise<'accepted' | 'declined' | 'skipped'> {
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`invites/${inviteId}`);
    const s = await tx.get(ref);
    if (!s.exists) return 'skipped';
    const inv = s.data() as Invite;
    if (inv.status !== 'open' || inv.expiresAt <= now) return 'skipped';
    const status = rng() < BOT_INVITE_ACCEPT ? 'accepted' : 'declined';
    tx.update(ref, { status });
    return status;
  });
}
```
Run → PASS.

- [ ] **Step 3: Schedule it when the invite is made**

In `socialCall`, after `runSocial` (Task 6's block), for `req.action === 'invite'` with `otherUid` a bot:
- Out of window or lapsed (`botPresence(d, botNow).state !== 'online'`): do nothing. The invite expires after 60 s like an offline human's.
- In window: set the invite doc's room to `l:${out.invite.id}` **before** it is written (`out.invite.doc.room = \`l:${out.invite.id}\``), and set the same value in `out.result.room` so the challenger gets it back. After the transaction commits enqueue, inside a try/catch so a queue problem can never fail the invite (the invite then simply expires, like an unanswered one):

```ts
import { getFunctions } from 'firebase-admin/functions';
try {
  await getFunctions().taskQueue('botAnswerInvite').enqueue({ inviteId }, { scheduleDelaySeconds: BOT_INVITE_DELAY_S(rng) });
} catch (e) {
  console.error('botAnswerInvite enqueue failed', e);
}
```
(Do the enqueue after `db.runTransaction` returns, using a variable the transaction sets; Firestore transactions can retry and must not enqueue twice.)

Export the task function in `index.ts`:

```ts
export const botAnswerInvite = onTaskDispatched({ region: 'asia-south1', retryConfig: { maxAttempts: 2 }, rateLimits: { maxConcurrentDispatches: 20 } }, async (req) => {
  const id = (req.data as { inviteId?: unknown } | undefined)?.inviteId;
  if (typeof id === 'string' && id.length <= 64) await answerBotInvite(db, id, Date.now(), rng);
});
```
(`import { onTaskDispatched } from 'firebase-functions/v2/tasks';`.) Add an emulator test that makes a bot friend (set `social` docs directly), calls `invite` while the bot is in window (set `activeFrom` to the current UTC hour), asserts the invite doc's `room` starts with `l:`, and then calls `answerBotInvite` directly to avoid timing; a second case sets the bot out of window and asserts `room` does not start with `l:` and no task was enqueued (spy: wrap the enqueue in a small `enqueueBotAnswer` function exported from `botInvite.ts` and stub it in the test).

- [ ] **Step 4: Friendly bot ticket (unit tests first)**

Add to `protocol.test.ts` (same imports and helpers as the earlier tests there: `T`, `rng`, `run`, `Bot`, `makeBot`, `MIN_MATCH_MS`, `ArgError`):

```ts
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
```

Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts` → FAIL.

Implement:
- `anticheat.ts`: `Ticket` gains `friendly?: true`; `issueTicket(tickets, mode, id, now, botId?, integrity?, friendly?: boolean)` appends `...(friendly ? { friendly: true as const } : {})`.
- `protocol.ts`: `ActionContext` gains `friendBotIds?: string[]`. In `startMatch` bot branch, before choosing a bot:

```ts
const friendBot = typeof a.friendBot === 'string' ? a.friendBot : null;
if (friendBot && !(ctx.friendBotIds ?? []).includes(friendBot)) throw new ArgError('bad friend');
const bot = a.mode !== 'bot' || !ctx.bots?.length ? null
  : friendBot ? ctx.bots.find((b) => b.id === friendBot) ?? null
  : a.rematch === true ? ctx.bots.find((b) => b.id === last) ?? null
  : pickBot(...existing args...);
```
issue the ticket with `friendly = !!friendBot`; do not add a friend bot to `recentBots`; the response becomes `bot: { ...botOpponent(bot.doc), uid: bot.id }`. In `report`'s non-online branch, after the `botResults.push` line and before the board logic, add:

```ts
if (ticket?.friendly) {
  if (!pays) return eco.recordResult(id, ev.won);
  return eco.reportMatch({ ...ev, mode: 'friend' }); // XP only, like a duel with a human friend
}
```
and wrap the ranked-wins block in `if (botId && pays && ev.won && !ticket?.friendly && ...)`. (`BotOpponent` in `bots.ts` stays without `uid`; the object spread above adds it.)
- `functions/src/index.ts`: `botsNeeded(req)` is already true for `mode === 'bot'`; for `startMatch` with `friendBot` read `social/{uid}` inside the transaction and pass `friendBotIds: Object.keys(social.friends).filter(isBotId)` in the `runAction` context.
- `remote.ts`: `startBotMatch(friendBot?: string)` sends `args: { mode: 'bot', ...extra, ...(friendBot ? { friendBot } : {}) }` and returns `bot` including `uid`.

Run: `cd phaser-game && npm run typecheck && npm test && npm --prefix ../functions run test:emulator`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A phaser-game/src functions
git commit -m "Challenge a bot: delayed accept in its play window, friendly bot ticket (XP only)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Client — profile screen and entry points

**Files:**
- Create: `phaser-game/src/scenes/ProfileScene.ts`
- Modify: `phaser-game/src/main.ts` (register the scene — find where `KickedScene` is added: `grep -n "KickedScene" phaser-game/src/main.ts`)
- Modify: `phaser-game/src/scenes/GameScene.ts` (`OpponentInfo` gains `uid?: string`; found at the interface used by `GameSceneData.opponent`)
- Modify: `phaser-game/src/scenes/MatchmakingScene.ts`, `ResultScene.ts`, `GoalsScene.ts`, `phaser-game/src/ui/invite.ts`

**Interfaces:**
- Consumes: `economy.profile(uid)` and `economy.startBotMatch(friendBot)` (Tasks 5/7), `social.request({ uid })`, `social.view?.friends`, `challengeFriend`, `PlayerProfile`.
- Produces: scene key `'Profile'` started with `{ uid: string; back: string }` (`back` is the scene key to return to).

There are no UI unit tests in this project. Verification is in the browser (Step 6).

- [ ] **Step 1: `OpponentInfo.uid`**

In `GameScene.ts` find `export interface OpponentInfo` and add `uid?: string;`. In `MatchmakingScene.startBot`, when `server?.bot`, set `uid: b.uid` (extend the local `BotOpponent` typing in `remote.ts` return as `BotOpponent & { uid: string }`). For online opponents, the object built near line 421 (`opponent: { name: p?.name ?? 'Opponent', ... }`): add `uid: p?.uid` after checking `PeerProfile` has the field: `grep -n "interface PeerProfile" -A12 phaser-game/src/net/protocol.ts`. If `uid` is not on `PeerProfile`, use the `opponentUid` that `startMatch('online', { matchId, opponentUid })` already receives (`GameScene.ts:348`) and store it in the match data the Result scene reads.

- [ ] **Step 2: ProfileScene**

```ts
// phaser-game/src/scenes/ProfileScene.ts
import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { economy } from '../economy';
import { ACHIEVEMENTS, ARCHERS } from '../economy/data';
import type { PlayerProfile } from '../economy/profile';
import { social } from '../social';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { challengeFriend } from '../ui/invite';
import { coverBackground } from '../ui/view';
import { backButton, makeButton, toast } from '../ui/widgets';

const ago = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** Another player's profile. Humans and bots arrive through the same function and look the same. */
export class ProfileScene extends Phaser.Scene {
  constructor() {
    super('Profile');
  }

  create(data: { uid: string; back: string }) {
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'bg_defeat'));
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 2, GAME_H * 2, 0x0a1430, 0.7);
    backButton(this, () => this.scene.start(data.back));
    const status = this.add.text(GAME_W / 2, GAME_H / 2, 'Loading…', bodyText(34, CSS.white, 800)).setOrigin(0.5);
    void economy.profile(data.uid).then((p) => {
      if (!this.scene.isActive()) return;
      if (!p) return void status.setText('Player not found');
      status.destroy();
      this.draw(p);
    });
  }

  private draw(p: PlayerProfile) {
    const L = 120;
    this.add.image(L + 90, 260, ARCHERS[p.character].avatar).setDisplaySize(200, 200);
    this.add.text(L + 230, 190, p.name, gameLabel(60, CSS.goldTitle));
    const online = p.presence.state !== 'offline';
    this.add.text(L + 230, 262, `${p.country}  ·  LV ${p.level}  ·  POWER ${p.power}`, bodyText(32, CSS.white, 900));
    this.add.text(L + 230, 308, online ? 'Online' : `Last seen ${ago(Date.now() - p.presence.lastSeen)}`, bodyText(28, online ? CSS.lime : CSS.secondary, 700));
    const total = p.wins + p.losses;
    const rate = total ? Math.round((p.wins / total) * 100) : 0;
    this.add.text(L, 400, `Wins ${p.wins}   Losses ${p.losses}   Win rate ${rate}%${p.weekRank ? `   Week rank #${p.weekRank}` : ''}`, bodyText(32, CSS.white, 1500));
    this.add.text(L, 450, `Member since ${new Date(p.joinedAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`, bodyText(26, CSS.secondary, 900));

    this.add.text(L, 520, 'RECENT MATCHES', gameLabel(34, CSS.goldTitle));
    p.recent.slice(0, 10).forEach((m, i) => {
      this.add.text(L, 570 + i * 38, `${m.won ? 'W' : 'L'}  ${m.scores[0]}–${m.scores[1]}  vs ${m.opponent}  ·  ${ago(Date.now() - m.at)}`, bodyText(26, m.won ? CSS.lime : CSS.danger, 1100));
    });

    const x2 = GAME_W / 2 + 80;
    this.add.text(x2, 520, 'COLLECTION', gameLabel(34, CSS.goldTitle));
    this.add.text(x2, 570, p.collection.archers.map((a) => `${ARCHERS[a.id].name} ${a.level}`).join('\n'), bodyText(26, CSS.white, 800));
    const names = p.collection.achievements.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.text).filter(Boolean);
    this.add.text(x2 + 420, 570, `${names.length} achievements`, bodyText(26, CSS.secondary, 600));

    const mine = social.view?.friends?.[p.uid];
    if (mine) {
      makeButton(this, GAME_W - 380, 330, 300, 100, 'CHALLENGE', () => challengeFriend(this, p.uid, p.name), { skin: 'lime', size: 36 });
    } else {
      const sent = !!social.view?.requestsOut?.[p.uid];
      const btn = makeButton(this, GAME_W - 380, 330, 300, 100, sent ? 'REQUEST SENT' : 'ADD FRIEND', async () => {
        const r = await social.request({ uid: p.uid });
        if (r.ok) toast(this, r.friends ? 'You are friends now' : 'Request sent', CSS.white);
        else toast(this, r.reason, CSS.danger);
      }, { skin: 'primary', size: 32 });
      if (sent) btn.setAlpha(0.6);
    }
  }
}
```
Notes for the implementer: the colour tokens (`CSS.lime`, `CSS.danger`, `CSS.secondary`, `CSS.goldTitle`) and helpers (`backButton`, `makeButton`, `toast`) are the ones used by `KickedScene`/`ResultScene` — run `grep -n "export const CSS" -A20 phaser-game/src/ui/theme.ts` and use the closest existing token if one named here does not exist. `social.view` is the `SocialClient`'s doc (field name: check `private view` / getter in `social/client.ts`, line ~37); use the public accessor it exposes.

Register: in `main.ts` add `ProfileScene` to the scene list next to `KickedScene` and the import.

- [ ] **Step 3: Entry points**

- `ResultScene.player(...)` (line ~165): make the opponent's avatar interactive when `r.opponent.uid` exists and the mode is not `'cpu'`: after the existing avatar is created, `avatar.setInteractive({ useHandCursor: true }).on('pointerup', () => this.scene.start('Profile', { uid: r.opponent.uid, back: 'Result' }))`. The Result scene was started with `r` as data, so returning to it needs the data: store `this.r` in a module-level `let lastResult: MatchResult | null` in `ResultScene.ts` and have `create(r?: MatchResult)` use `r ?? lastResult!`.
- `GoalsScene.boardRow(...)` (line ~78): rows other than mine get `.setInteractive().on('pointerup', () => this.scene.start('Profile', { uid: r.uid, back: 'Goals' }))` (the row already receives the `LeaderEntry`; pass `uid` through — `boardRow` takes a `LeaderRow` today, so widen its parameter to `LeaderRow & { uid?: string }` and give the pinned "me" row no handler).
- `FriendsScene`: tapping a friend's name opens Profile with `back: 'Friends'` (use the same handler on the existing row text).

- [ ] **Step 4: Local friend duel against a bot**

In `ui/invite.ts` `challengeFriend`, no change: it already waits on `watchInvite`. In `MatchmakingScene.create(data)`, at the top, branch on the private room prefix:

```ts
if (data?.privateRoom?.startsWith('l:') && data.friendUid) return void this.startFriendBot(data.friendUid);
```
and add:

```ts
/** A challenge to a friend who is played by the server's bot account: a local match with a friendly ticket (XP only). */
private async startFriendBot(friendUid: string) {
  this.state = 'pickingBot';
  this.status.setText('Opponent found!');
  const server = await economy.startBotMatch(friendUid);
  if (this.state !== 'pickingBot' || !this.scene.isActive()) return;
  if (!server?.bot) return this.showOffline('Could not start the match. Try again soon');
  const b = server.bot;
  const opponent: OpponentInfo = { name: b.name, level: b.level, character: b.character, archerLevel: b.archerLevel, uid: b.uid };
  this.state = 'found';
  this.showOpponent(opponent.name, opponent.level, opponent.character);
  const difficulty: Difficulty = opponent.level >= 10 ? 'hard' : opponent.level >= 3 ? 'normal' : 'easy';
  const data: GameSceneData = { mode: 'bot', difficulty, character: profile.character, opponent, tour: economy.tourIndex, ticket: server.matchId };
  this.time.delayedCall(1200, () => this.state === 'found' && this.go('Game', data));
}
```
Call order: `create` must have built `this.status`/`showOpponent`'s widgets before this runs; place the branch **after** the existing UI construction (after the reel/status are created, just before the connect logic at ~line 188-200) rather than at the very top.

- [ ] **Step 5: Unit-level safety**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 6: Check it in the browser (project rule)**

Run the dev server and the Firebase emulators the way `phaser-game/README.md` documents (`npm run dev`; use `?profile=botprofile` for a throwaway save). Walk: play a bot match → Result → tap the opponent → profile loads (name, level, power, 10 recent matches, collection) → ADD FRIEND → "Request sent" → wait/force the answer due (emulator: set `bots/{id}.pending.<uid>.at` to the past) → open FRIENDS → the bot is a friend, shows online or last seen → CHALLENGE (set the bot's `activeFrom` to the current UTC hour first) → waiting popup → "accepted" in 3–12 s → friendly match starts → finish it → Result pays XP only. Also open the weekly board and tap a row. Compare a human profile (two tabs) and the bot's profile side by side: same layout and fields. Record what you saw; say plainly what you could not check (phone, real Photon).

- [ ] **Step 7: Commit**

```bash
git add -A phaser-game/src
git commit -m "Profile screen with Add friend and Challenge; tap an opponent or a board row to open it

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Admin — BOT tag everywhere

**Files:**
- Modify: `functions/src/adminViews.ts` (`playersList`, a `botPlayerView`; `leaderboardGet` already tags bots with `bot: true`)
- Modify: `functions/src/admin.ts` (`players.find` for a bot, friend entries, write guard in `adminCall`)
- Modify: `site/admin.html` (badge, filter)
- Test: `functions/test/admin.emulator.test.ts` (extend; it already has `owner`, `player`, `aDb`, `BOT_IDS`)

**Interfaces:**
- Consumes: `BOT_IDS`, `upgradeBotDoc`, `botPresence`, `profileOfBot` (earlier tasks).
- Produces (admin responses only, key name `bot` like the existing leaderboard rows): `players.list {kind?: 'all' | 'bots' | 'humans'}` rows carry `bot: boolean` (bot rows: `{ id, bot: true, name, level, wins, losses, coins: 0, gems: 0, banned: false }`); `players.find {query}` with a bot's uid or exact name returns `{ ok: true, player: { uid, bot: true, settings: { skill, style, activeFrom, activeHours, lapsed, pending, joinedAt }, profile } }`, read-only; a human's `friends` entries carry `bot`; every write action whose `uid` argument is a bot id is refused.

- [ ] **Step 1: Failing emulator tests**

Append inside the existing `describe` in `functions/test/admin.emulator.test.ts`:

```ts
  it('bots appear in the list with a bot flag, filterable; humans never carry it', async () => {
    await player.eco('startMatch', { mode: 'bot' }); // makes sure the roster exists
    const all = (await owner.admin('players.list', { limit: 50 })).rows;
    expect(all.some((r: { bot: boolean }) => r.bot)).toBe(true);
    const bots = (await owner.admin('players.list', { kind: 'bots', limit: 50 })).rows;
    expect(bots.length).toBeGreaterThan(0);
    expect(bots.every((r: { bot: boolean }) => r.bot)).toBe(true);
    const humans = (await owner.admin('players.list', { kind: 'humans', limit: 50 })).rows;
    expect(humans.length).toBeGreaterThan(0);
    expect(humans.every((r: { bot: boolean }) => r.bot === false)).toBe(true);
  });

  it('looking up a bot shows its hidden settings; no write reaches a bot', async () => {
    const botId = BOT_IDS[0]!;
    const r = await owner.admin('players.find', { query: botId });
    expect(r.ok).toBe(true);
    expect(r.player.bot).toBe(true);
    expect(r.player.settings).toMatchObject({ lapsed: expect.any(Boolean), skill: expect.any(Number), style: expect.any(String) });
    await rejects(owner.admin('players.grant', { uid: botId, kind: 'coins', amount: 100, reason: 'test grant' }), 'failed-precondition');
    await rejects(owner.admin('players.ban', { uid: botId, reason: 'test ban' }), 'failed-precondition');
  });
```
Run: `npm --prefix functions run test:emulator` → FAIL.

- [ ] **Step 2: Implement**

In `adminViews.ts`:

```ts
import { BOT_IDS, BotDoc, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
const kindOf = (v: unknown): 'all' | 'bots' | 'humans' => (v === 'bots' || v === 'humans' ? v : 'all');

async function botRows(c: ViewCtx) {
  const snaps = await c.db.getAll(...BOT_IDS.map((id) => c.db.doc(`bots/${id}`)));
  return snaps
    .filter((s) => s.exists)
    .map((s) => ({ id: s.id, d: upgradeBotDoc(s.id, s.data() as BotDoc, c.now) }))
    .sort((a, b) => b.d.level - a.d.level)
    .map(({ id, d }) => ({ id, bot: true, name: d.name, level: d.level, wins: d.wins, losses: d.losses, coins: 0, gems: 0, banned: false }));
}
```
In `playersList`: read `const kind = kindOf(c.data.kind);` first; if `kind === 'bots'` return `{ ok: true, rows: await botRows(c), next: null, total: BOT_IDS.length }` (use the same keys the function already returns for rows, next cursor and total; copy them from its final `return`). Otherwise run the existing query, set `bot: false` on every human row, and when `kind === 'all' && !after` append `await botRows(c)` to the rows of that first page.

In `admin.ts`:
- Import `BOT_IDS, BotDoc, upgradeBotDoc`, `profileOfBot`.
- In `'players.find'`, before `findUser`: look up a bot by uid or exact name and return its view:

```ts
const botSnap = BOT_IDS.includes(q)
  ? await c.db.doc(`bots/${q}`).get()
  : (await c.db.collection('bots').where('name', '==', q).limit(1).get()).docs[0];
if (botSnap?.exists) {
  const d = upgradeBotDoc(botSnap.id, botSnap.data() as BotDoc, c.now);
  return {
    ok: true,
    player: {
      uid: botSnap.id, bot: true,
      settings: { skill: d.skill, style: d.style, activeFrom: d.activeFrom, activeHours: d.activeHours, lapsed: d.lapsed, pending: d.pending, joinedAt: d.joinedAt },
      profile: profileOfBot(botSnap.id, d, { now: c.now, weekRank: null }),
    },
  };
}
```
- In `playerView`, where the social/friends list is read (if it lists friends: `grep -n "friends" functions/src/admin.ts`), map each friend to `{ uid, since, bot: BOT_IDS.includes(uid) }`. If `playerView` does not currently return friends, add `friends: Object.entries((social.get('friends') ?? {}) as Record<string, { since: number }>).map(([uid, f]) => ({ uid, since: f.since, bot: BOT_IDS.includes(uid) }))` from a `social/${uid}` read added to its `Promise.all`.
- In `adminCall`, right after `const ctx: Ctx = {...}`:

```ts
if (action.write && typeof ctx.data.uid === 'string' && BOT_IDS.includes(ctx.data.uid)) {
  throw new HttpsError('failed-precondition', 'Bots have no account to change');
}
```

In `site/admin.html`: render `<span class="badge">BOT</span>` (reuse the page's existing small-badge class; find it with `grep -n "banned\|flagged" site/admin.html | head`) when `row.bot` in the players table, in each friend entry and in the player view header; add a `<select id="kind">` (All / Bots / Humans) next to the sort control that adds `kind` to the `players.list` call; in the bot's view show `settings` as read-only rows and hide the grant/flag/ban/device buttons when `player.bot`.

- [ ] **Step 3: Run**

Run: `npm --prefix functions run test:emulator`
Expected: PASS.

- [ ] **Step 4: Walk the page** against the emulators as the owner and as support (as the earlier admin work did; see `ONLINE_AND_ACCOUNTS.md` §1.z): badge in the list, filter works, a bot's view shows the hidden settings, the grant button on a bot is hidden or refused, a human friend list marks the bot friend. Record what you saw, and say you did not check production.

- [ ] **Step 5: Commit**

```bash
git add -A functions site
git commit -m "Admin: BOT tag in lists, friends and profile view; bots/humans filter; bots are read-only

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Leak audit, docs, QA log, final verification

**Files:**
- Modify: `phaser-game/docs/ONLINE_AND_ACCOUNTS.md` (§2.1 and the "Not built" line, new profile action §), `Documentation/PROJECT_DOCUMENTATION.md` (§3 row "Server bot accounts…" and "Admin panel"), `Documentation/QA_TEST_PLAN.md` (cases + §17/§18), `Documentation/DECISIONS.md` (new entry), store listing note in `PLAY_STORE_RELEASE.md` (a one-line reminder: say matches can include computer-controlled opponents in the listing and privacy policy)
- Test: add the leak tests below to the emulator suite

- [ ] **Step 1: Leak-check tests (emulator)**

Append to `functions/test/bots.emulator.test.ts` inside the `describe` (add `import { doc, getDoc, getFirestore, connectFirestoreEmulator, setDoc } from 'firebase/firestore';` and, from `firebase-admin/firestore`, `Timestamp` to the existing import, at the top):

```ts
  it('clients cannot read or write bots/', async () => {
    const db = getFirestore(a.app);
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    await expect(getDoc(doc(db, 'bots', BOT_IDS[0]!))).rejects.toThrow();
    await expect(setDoc(doc(db, 'bots', BOT_IDS[0]!), { name: 'x' })).rejects.toThrow();
  });

  it('bot and human presence docs have the same fields', async () => {
    // A human's doc: the heartbeat fields the client writes, plus level/archer/power that the function adds on a social call.
    await aDb.doc(`presence/${b.uid}`).set({ name: 'Bee', state: 'online', at: Timestamp.now() });
    await b.eco('social');
    const human = (await aDb.doc(`presence/${b.uid}`).get()).data()!;
    await a.eco('social'); // tops up the presence of a's bot friends (befriended in the friend-request test above)
    const botFriend = Object.keys(await friendsOf(a.uid)).find((id) => BOT_IDS.includes(id));
    expect(botFriend).toBeDefined();
    const bot = (await aDb.doc(`presence/${botFriend}`).get()).data()!;
    expect(Object.keys(bot).sort()).toEqual(Object.keys(human).sort());
    expect(Object.keys(bot).sort()).toEqual(['archer', 'at', 'level', 'name', 'power', 'state']);
  });

  it('a repeated friend request gets the same refusal for a bot as for a human', async () => {
    const botId = await botWhoAnswers(b.uid, 'ignore');
    await b.eco('friendRequest', { uid: botId });
    const botAgain = (await b.eco('friendRequest', { uid: botId })).result;
    const other = mk('bots-c');
    await signInAnonymously(other.auth);
    await other.eco('load');
    await b.eco('friendRequest', { uid: other.uid });
    const humanAgain = (await b.eco('friendRequest', { uid: other.uid })).result;
    expect(botAgain).toEqual(humanAgain); // both: { ok: false, reason: 'Request already sent' }
    await deleteApp(other.app);
  });
```
Run `npm --prefix functions run test:emulator` → PASS. (Out-of-window challenge wording is already pinned by the Task 7 test, which asserts the invite stays `open` and has an ordinary room.)

- [ ] **Step 2: Docs**

- `ONLINE_AND_ACCOUNTS.md` §2.1: replace the "Not built" bullet with what is now built (profiles, friend requests with lazy answers, presence top-up, challenges via Cloud Tasks and a friendly bot ticket, bot history ring, lapsed bots, `tickRoster` pairing) and keep an honest "not checked on a phone / not deployed" line; document the `profile` action, the `EcoSnapshot.recent` ring and the new `bots/{id}` fields; mention the `botAnswerInvite` task queue and that Cloud Tasks must be enabled with the enqueuer role for the functions service account (list the exact `gcloud` steps in the deploy notes: `gcloud services enable cloudtasks.googleapis.com --project stick-archer-ea654`, then grant `roles/cloudtasks.enqueuer` to the function's runtime service account).
- `PROJECT_DOCUMENTATION.md` §3: update the server-bot row (🟡, what was built, what was observed in the browser and on the emulator, **not deployed**, not on a phone) and the Admin row (BOT tag + filter).
- `QA_TEST_PLAN.md`: add cases (P0/P1) for: profile of a bot vs a human looks the same; add-friend answers (accept after delay / decline / never); presence of a bot friend in and out of its window; challenge in/out of window and an XP-only friendly bot match; history agrees on both sides after a bot match; admin BOT badge/filter; plus a regression pass of the Smoke set. Log this run in §18 and any bug found in §17.
- `DECISIONS.md`: entry "Bots have their own profile builder; profiles are shared" with the reasons (rejected: shadow accounts, lazy seed-only history), the Cloud Tasks choice (a client timer was rejected because a modified app could read it), the `l:` room prefix limit (a reverse engineer can see it), the 10% lapsed rule and the XP-only friendly bot match.

- [ ] **Step 3: Full verification (CLAUDE.md §2)**

Run, in order, and report the real output:

```bash
cd phaser-game && npm run typecheck && npm test
npm --prefix ../functions run test:emulator
```
Expected: all pass. Then repeat the Task 8 browser walk once more end to end and run the **Smoke** set from `QA_TEST_PLAN.md`.

- [ ] **Step 4: Commit**

```bash
git add -A Documentation phaser-game/docs functions phaser-game/src
git commit -m "Docs, QA log and leak checks for bot players

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-review against the spec

- §1 profile contract → Tasks 1, 4, 5 (`profile` action, two builders, contract test, player ring in Task 3, entry points in Task 8).
- §2 history and growth → Task 2 (fields, backfill, collection, lapsed, `archerLevelFor`), Task 3 (rings agree, pairing tick, main-archer switch, card-cost growth, irregularity via days off and streaks comes from `matchesThisHour` plus the per-hour sleep branch).
- §3 friends, presence, challenges → Tasks 6 and 7 (lazy answers, 70/15/15, presence top-up and the FRIENDS refresh check, Cloud Tasks delay 3–12 s, in-window only, local AI match, XP only).
- §4 admin, leak checks, tests, docs, rollout → Tasks 9 and 10; nothing deployed.
- Deviation to confirm with the owner: the friendly bot match uses a `bot` ticket with `friendly: true` rather than a Photon room (the spec said the match is "played by the existing AI", this is how).
- Not covered (spec "out of scope"): how a bot plays, bot-sent gifts or requests, bot editing and the dashboard split.
