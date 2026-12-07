# Challenges Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle CHALLENGES into cards with a persistent points bar that pays an instant pack, and a swap flow with a confirm popup (1 free swap a day, then 2 swaps paid by a rewarded ad).

**Architecture:** All rules live in the shared `Economy` engine (`src/economy/economy.ts`), which both the device and the `eco` Cloud Function run, so the server owns points, packs and swaps. The ad swap is a new `swap` rewarded-ad placement that reuses the existing ticket → AdMob callback → `adGrant` flow; `adGrant` performs the swap. The pack is a new random action `openChallengePack` that reuses `rollChest('silver', …)` (the Gold odds table) and the existing chest reveal.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest, Firebase Functions (`functions/`, shares `src/economy/*`).

**Spec:** `docs/superpowers/specs/2026-12-07-challenges-redesign-design.md`

## Global Constraints

- Points: 15 per daily challenge, 40 for the weekly. Pack bar: 300 points, overflow carries over, `packsReady` counts unopened packs.
- Swaps: 3 a day in all, 1 free (`CHALLENGES.freeSwaps`), the other 2 each need one rewarded ad (placement `swap`, cap 2 a day, counted in the shared total of 6).
- Weekly challenge is never swappable. A finished (`progress >= target`) or claimed challenge is never swappable.
- No gems are ever charged for a swap (halal rule 2, DECISIONS.md "Money and gems never buy uses").
- Chest tier keys: `'silver'` is the one **shown** as Gold (`CHESTS.silver.label`). The pack uses `'silver'`.
- Gameplay-rule changes in both referees (`GameScene.ts`, `net/match.ts`) are **not** involved here; this is economy/UI only.
- Do not touch the uncommitted files already modified in the working tree (`Documentation/DECISIONS.md`, `Documentation/QA_TEST_PLAN.md`, `src/scenes/GameScene.ts`, `src/scenes/ShopScene.ts`) except where a task below says to add to `DECISIONS.md` / `QA_TEST_PLAN.md`; if they are still dirty then, append only and commit just your hunks (`git add -p`).
- All commands run from `/Users/bs01100/projects/my/stick-archer/phaser-game` unless stated. Definition of done: `npm run typecheck` and `npm test` pass.

## File Structure

| File | Change |
|---|---|
| `src/economy/data.ts` | `CHALLENGES` constants; `ChallengeDef` gets `desc` + `points` |
| `src/economy/ads.ts` | `swap` placement, cap 2 |
| `src/economy/economy.ts` | state fields + migration; points on claim; swap rules; `openChallengePack`; `swap` ad offer/grant |
| `src/economy/protocol.ts` | `openChallengePack` action (random, server-run) |
| `src/economy/remote.ts` | facade `openChallengePack` |
| `src/native/events.ts` | analytics for the pack |
| `src/ui/watchAd.ts` | `swap` wording |
| `src/scenes/ChallengesScene.ts` | rewritten card layout, points bar, swap popup |
| `src/economy/economy.test.ts`, `src/economy/ads.test.ts` | new tests |
| `../functions/test/ads.emulator.test.ts` | ad-swap emulator case |
| docs | ECONOMY.md §9.3/§11.3, PROJECT_DOCUMENTATION.md §3, ONLINE_AND_ACCOUNTS.md, QA_TEST_PLAN.md, DECISIONS.md |

---

### Task 1: Data and state (points, swaps counter, migration)

**Files:**
- Modify: `src/economy/data.ts` (the Challenges block, ~lines 250–280)
- Modify: `src/economy/economy.ts` (`EcoState`, `defaultEco`, `migrateEco`, `ensureDaily`, the `rerolled` field)
- Test: `src/economy/economy.test.ts`

**Interfaces:**
- Produces: `CHALLENGES = { dailyPoints: 15, weeklyPoints: 40, packPoints: 300, swapsPerDay: 3, freeSwaps: 1 }`; `ChallengeDef.desc: string`, `ChallengeDef.points: number`; `EcoState.points: number`, `EcoState.packsReady: number`, `EcoState.daily.swaps: number` (replaces `daily.rerolled`).

- [ ] **Step 1: Write the failing tests** — append inside `describe('daily deals, challenges and achievements', …)` in `src/economy/economy.test.ts`, and add `CHALLENGES` to the import from `./data`:

```ts
  it('challenge defs carry points and a description', () => {
    const { eco } = setup();
    expect(eco.challengeDef('win2')).toMatchObject({ points: CHALLENGES.dailyPoints });
    expect(eco.challengeDef('win2').desc.length).toBeGreaterThan(5);
    expect(eco.challengeDef('w_win15').points).toBe(CHALLENGES.weeklyPoints);
  });

  it('a fresh eco starts with no points, no packs and no swaps used', () => {
    const e = defaultEco();
    expect(e).toMatchObject({ points: 0, packsReady: 0 });
    expect(e.daily.swaps).toBe(0);
  });

  it('migrates the old once-a-day flag: rerolled true means one swap used', () => {
    const old = { daily: { challenges: [], rerolled: true, matches: 0, practice: 0, spun: false, smash: null } } as never;
    expect(migrateEco(old, false).daily.swaps).toBe(1);
    expect(migrateEco({ daily: { rerolled: false } } as never, false).daily.swaps).toBe(0);
    expect('rerolled' in migrateEco(old, false).daily).toBe(false);
    expect(migrateEco({ points: 120.7, packsReady: 2 } as never, false)).toMatchObject({ points: 120, packsReady: 2 });
  });

  it('points and packs survive the day roll; swaps reset', () => {
    const { prof, eco, advance } = setup();
    eco.ensureDaily();
    prof.eco.points = 130;
    prof.eco.packsReady = 1;
    prof.eco.daily.swaps = 2;
    advance(DAY_MS);
    eco.ensureDaily();
    expect(prof.eco).toMatchObject({ points: 130, packsReady: 1 });
    expect(prof.eco.daily.swaps).toBe(0);
  });
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/economy/economy.test.ts -t "challenge defs carry points|fresh eco starts|migrates the old|survive the day roll"`
Expected: FAIL (`CHALLENGES` not exported / `points` undefined).

- [ ] **Step 3: Implement the data** — in `src/economy/data.ts` replace the `ChallengeDef` interface and the two arrays. Keep every existing id, text, metric, target and reward exactly; add `desc` (new) and fill `points` by mapping:

```ts
/** Challenges screen rules (docs/superpowers/specs/2026-12-07-challenges-redesign-design.md). */
export const CHALLENGES = {
  dailyPoints: 15,
  weeklyPoints: 40,
  /** Points that fill the bar and give one pack. */
  packPoints: 300,
  /** Swaps a day in all; the first `freeSwaps` are free, the rest need a rewarded ad. */
  swapsPerDay: 3,
  freeSwaps: 1,
} as const;

export interface ChallengeDef {
  id: string;
  text: string;
  /** One line under the title: what to do, in plain words. */
  desc: string;
  metric: ChallengeMetric;
  target: number;
  coins: number;
  gems?: number;
  cards?: number;
  /** Added to the points bar when claimed. */
  points: number;
}
type RawChallenge = Omit<ChallengeDef, 'points'>;
const withPoints = (list: RawChallenge[], points: number): ChallengeDef[] => list.map((c) => ({ ...c, points }));

export const DAILY_CHALLENGES: ChallengeDef[] = withPoints([
  { id: 'win2', text: 'Win 2 duels', desc: 'Win 2 duels against players or bots', metric: 'wins', target: 2, coins: 100 },
  { id: 'win4', text: 'Win 4 duels', desc: 'Win 4 duels against players or bots', metric: 'wins', target: 4, coins: 200 },
  { id: 'hs5', text: 'Land 5 headshots', desc: 'Land 5 headshots over any number of duels', metric: 'headshots', target: 5, coins: 150 },
  { id: 'hs3one', text: 'Land 3 headshots in one match', desc: 'Hit 3 headshots inside a single duel', metric: 'headshotsOneMatch', target: 3, coins: 200 },
  { id: 'flawless', text: 'Win without losing a round', desc: 'Win a duel 5–0', metric: 'flawless', target: 1, coins: 200 },
  { id: 'toptour', text: 'Win a duel in your highest tour', desc: 'Win a duel in the highest tour you have unlocked', metric: 'winTopTour', target: 1, coins: 150 },
  { id: 'bird', text: 'Hit a bird', desc: 'Shoot a bird out of the sky in a duel', metric: 'birds', target: 1, coins: 50 },
  { id: 'chest2', text: 'Open 2 chests', desc: 'Open 2 chests from your slots', metric: 'chestsOpened', target: 2, coins: 100, cards: 5 },
  { id: 'play5', text: 'Play 5 duels', desc: 'Play 5 duels, win or lose', metric: 'plays', target: 5, coins: 100 },
  { id: 'rarewin', text: 'Win with a Rare-or-better archer', desc: 'Win a duel with a Rare, Epic or Legendary archer', metric: 'winRarePlus', target: 1, coins: 150 },
  { id: 'friend1', text: 'Play a friend', desc: 'Finish a friendly duel with a friend', metric: 'friendDuels', target: 1, coins: 100 },
  { id: 'gift3', text: 'Send 3 gifts', desc: 'Send 3 gifts to your friends', metric: 'giftsSent', target: 3, coins: 50 },
  { id: 'smash2', text: 'Hit 2 Target Smash birds', desc: 'Hit 2 birds in today’s Target Smash', metric: 'smashCards', target: 2, coins: 100 },
], CHALLENGES.dailyPoints);
export const WEEKLY_CHALLENGES: ChallengeDef[] = withPoints([
  { id: 'w_win15', text: 'Win 15 duels', desc: 'Win 15 duels this week', metric: 'wins', target: 15, coins: 0, gems: 10 },
  { id: 'w_hs30', text: 'Land 30 headshots', desc: 'Land 30 headshots this week', metric: 'headshots', target: 30, coins: 0, gems: 10 },
  { id: 'w_chest10', text: 'Open 10 chests', desc: 'Open 10 chests this week', metric: 'chestsOpened', target: 10, coins: 0, gems: 10, cards: 20 },
], CHALLENGES.weeklyPoints);
```

- [ ] **Step 4: Implement the state** — in `src/economy/economy.ts`:
  - `EcoState`: add after `ads: AdsState;` → `/** Challenge points toward the next pack (0–299). */ points: number; /** Packs the bar has earned and the player has not opened. */ packsReady: number;`
  - `EcoState.daily`: replace `rerolled: boolean;` with `/** Challenge swaps used today (CHALLENGES.freeSwaps are free, the rest need an ad). */ swaps: number;`
  - `defaultEco()`: add `points: 0, packsReady: 0,` after `ads: defaultAds(),` and change `rerolled: false` to `swaps: 0` in `daily`.
  - `migrateEco`: after `e.daily = { ...d.daily, ...(raw?.daily ?? {}) };` add:

```ts
  const oldFlag = (raw?.daily as { rerolled?: boolean } | undefined)?.rerolled;
  delete (e.daily as { rerolled?: boolean }).rerolled;
  e.daily.swaps = Math.min(CHALLENGES.swapsPerDay, Math.max(0, Math.floor(Number(raw?.daily?.swaps ?? (oldFlag ? 1 : 0)) || 0)));
  e.points = Math.max(0, Math.floor(Number(raw?.points) || 0));
  e.packsReady = Math.max(0, Math.floor(Number(raw?.packsReady) || 0));
```
  - `ensureDaily`: change `rerolled: false` to `swaps: 0` in the new-day `e.daily = {…}` line.
  - `rerollChallenge` (still references `d.rerolled`): temporarily change `if (d.rerolled)` → `if (d.swaps >= 1)` and `d.rerolled = true` → `d.swaps++` so it compiles (Task 2 rewrites it).
  - Add `CHALLENGES` to the import from `./data` at the top of `economy.ts`.

- [ ] **Step 5: Run tests + typecheck**

Run: `npx vitest run src/economy && npm run typecheck`
Expected: PASS, no type errors. (Existing "one free swap a day" test still passes through the temporary edit.)

- [ ] **Step 6: Commit**

```bash
git add src/economy/data.ts src/economy/economy.ts src/economy/economy.test.ts
git commit -m "Add challenge points, descriptions and a swap counter to the economy state"
```

---

### Task 2: Engine rules (points on claim, swaps, ad swap, pack)

**Files:**
- Modify: `src/economy/ads.ts`
- Modify: `src/economy/economy.ts` (`claimChallenge`, `rerollChallenge`, `adOffer`, `adGrant`, new `openChallengePack`)
- Test: `src/economy/economy.test.ts`, `src/economy/ads.test.ts`

**Interfaces:**
- Consumes: Task 1 (`CHALLENGES`, `points`, `packsReady`, `daily.swaps`).
- Produces: `Economy.claimChallenge(id)` result now has `points: number`; `Economy.rerollChallenge(id): Result` (free swap only); `Economy.swapState(): { used: number; left: number; freeLeft: boolean }`; `Economy.adOffer('swap', challengeId)`; `Economy.adGrant('swap', ticketId)` swaps the challenge named by the ticket's ref; `Economy.openChallengePack(): Result<{ contents: ChestContents }>`; `AdPlacement` includes `'swap'`.

- [ ] **Step 1: Write the failing tests.** In `src/economy/economy.test.ts` replace the existing `'one free swap a day'` test with:

```ts
  it('the free swap is used once; a second plain swap is refused', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    const first = prof.eco.daily.challenges[0].id;
    expect(eco.rerollChallenge(first).ok).toBe(true);
    expect(prof.eco.daily.challenges[0].id).not.toBe(first);
    expect(prof.eco.daily.challenges[0].progress).toBe(0);
    expect(prof.eco.daily.swaps).toBe(1);
    expect(eco.rerollChallenge(prof.eco.daily.challenges[1].id)).toMatchObject({ ok: false, reason: 'Watch an ad to swap again' });
  });

  it('a finished, a claimed or the weekly challenge cannot be swapped', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.daily.challenges = [
      { id: 'win2', progress: 2, claimed: false },
      { id: 'hs5', progress: 5, claimed: true },
      { id: 'play5', progress: 1, claimed: false },
    ];
    expect(eco.rerollChallenge('win2').ok).toBe(false);
    expect(eco.rerollChallenge('hs5').ok).toBe(false);
    expect(eco.rerollChallenge(prof.eco.weekly.id).ok).toBe(false);
    expect(prof.eco.daily.swaps).toBe(0);
    expect(eco.rerollChallenge('play5').ok).toBe(true);
  });

  it('claiming adds points; the bar turns 300 points into a pack and keeps the overflow', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.points = 290;
    prof.eco.daily.challenges = [{ id: 'win2', progress: 2, claimed: false }, { id: 'hs5', progress: 0, claimed: false }, { id: 'play5', progress: 0, claimed: false }];
    expect(eco.claimChallenge('win2')).toMatchObject({ ok: true, points: CHALLENGES.dailyPoints });
    expect(prof.eco).toMatchObject({ points: 5, packsReady: 1 });
  });

  it('a weekly claim adds 40 points', () => {
    const { prof, eco } = setup();
    eco.ensureDaily();
    prof.eco.weekly.progress = eco.challengeDef(prof.eco.weekly.id).target;
    eco.claimChallenge(prof.eco.weekly.id);
    expect(prof.eco.points).toBe(CHALLENGES.weeklyPoints);
  });

  it('opening a challenge pack pays Gold-table contents once and uses up the pack', () => {
    const { prof, eco } = setup();
    expect(eco.openChallengePack()).toMatchObject({ ok: false, reason: 'No pack to open' });
    prof.eco.packsReady = 2;
    const r = eco.openChallengePack();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.contents.coins).toBeGreaterThan(0);
    expect(Object.values(r.contents.cards).reduce((s, n) => s + (n ?? 0), 0)).toBe(CHESTS.silver.cards);
    expect(prof.eco.packsReady).toBe(1);
    expect(prof.coins).toBe(r.contents.coins);
    expect(prof.eco.totals.chestsOpened).toBe(0); // a pack is not a slot chest
  });
```

In `src/economy/ads.test.ts` add inside the `describe` (uses the file's `watch` helper):

```ts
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
    expect(eco.adOffer('swap', ids()[0]).ok).toBe(false); // no swaps left; the ad cap of 2 is spent too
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
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/economy/economy.test.ts src/economy/ads.test.ts`
Expected: FAIL (`openChallengePack` not a function, `'swap'` not a placement, `points` missing from claim).

- [ ] **Step 3: Implement.** `src/economy/ads.ts`:
  - `AD_PLACEMENTS = ['double', 'skip', 'claim2x', 'bonusgems', 'swap'] as const;`
  - `perDay: { double: 5, skip: 1, claim2x: 3, bonusgems: 1, swap: 2 }`
  - `zeroCounts` → `{ double: 0, skip: 0, claim2x: 0, bonusgems: 0, swap: 0 }`
  - Update the comment on `perDay`: per-placement caps now add up to 12; the total of 6 still binds.

  `src/economy/economy.ts`:

  (a) In `claimChallenge`, change the return type to `Result<{ coins: number; gems: number; cards: number; points: number }>`, and before `this.commit();` add `this.addPoints(def.points);`, and return `{ ok: true, coins: def.coins, gems: def.gems ?? 0, cards: def.cards ?? 0, points: def.points }`.

  (b) Add after `claimChallenge`:

```ts
  /** Adds challenge points; every full bar becomes one unopened pack and the overflow carries over. */
  private addPoints(n: number) {
    const e = this.e;
    e.points += n;
    while (e.points >= CHALLENGES.packPoints) {
      e.points -= CHALLENGES.packPoints;
      e.packsReady++;
    }
  }

  /** Opens one earned pack: Gold-table contents, paid at once, shown by the chest reveal. */
  openChallengePack(): Result<{ contents: ChestContents }> {
    this.ensureDaily();
    if (this.e.packsReady < 1) return { ok: false, reason: 'No pack to open' };
    const contents = this.rollChest('silver', this.tour.mult); // 'silver' is the tier shown as Gold
    this.pay(contents);
    this.e.packsReady--;
    this.commit();
    return { ok: true, contents };
  }
```

  (c) Replace the whole `rerollChallenge` method (and its doc comment) with:

```ts
  /** Swaps used today and what is left (the first CHALLENGES.freeSwaps are free, the rest need an ad). */
  swapState() {
    this.ensureDaily();
    const used = this.e.daily.swaps;
    return { used, left: Math.max(0, CHALLENGES.swapsPerDay - used), freeLeft: used < CHALLENGES.freeSwaps };
  }

  /** Why this daily challenge can't be swapped now (null = it can). `viaAd`: the ad-paid kind of swap. */
  private swapBlock(id: string, viaAd: boolean): string | null {
    const d = this.e.daily;
    const i = d.challenges.findIndex((c) => c.id === id);
    if (i < 0 || d.challenges[i].claimed || d.challenges[i].progress >= this.challengeDef(id).target) return "Can't swap this one";
    if (d.swaps >= CHALLENGES.swapsPerDay) return 'No swaps left today';
    if (viaAd && d.swaps < CHALLENGES.freeSwaps) return 'Use your free swap first';
    if (!viaAd && d.swaps >= CHALLENGES.freeSwaps) return 'Watch an ad to swap again';
    const taken = new Set(d.challenges.map((c) => c.id));
    if (!this.dailyPool().some((c) => !taken.has(c.id))) return 'Nothing to swap to';
    return null;
  }

  private doSwap(id: string) {
    const d = this.e.daily;
    const i = d.challenges.findIndex((c) => c.id === id);
    const taken = new Set(d.challenges.map((c) => c.id));
    const pool = this.dailyPool().filter((c) => !taken.has(c.id));
    d.challenges[i] = { id: pool[Math.floor(this.rng() * pool.length)].id, progress: 0, claimed: false };
    d.swaps++;
  }

  /** The free swap of an unfinished daily challenge (once a day). Further swaps go through the `swap` ad. */
  rerollChallenge(id: string): Result {
    this.ensureDaily();
    const why = this.swapBlock(id, false);
    if (why) return { ok: false, reason: why };
    this.doSwap(id);
    this.commit();
    return { ok: true };
  }
```

  (d) `adOffer`: add this case to the `switch (placement)` (before the closing brace):

```ts
      case 'swap': {
        const why = this.swapBlock(ref, true);
        return why ? { ok: false, reason: why } : { ok: true, coins: 0, gems: 0 };
      }
```

  (e) `adGrant`: in the `if (placement === 'double') … else if … else a.used.twelve = …` chain, add a branch before the final `else`:

```ts
    else if (placement === 'swap') this.doSwap(open.ref);
```
  so the chain reads `… else if (placement === 'claim2x') a.used.hourly = p.lastHourlyClaim; else if (placement === 'swap') this.doSwap(open.ref); else a.used.twelve = p.last12hClaim;`

- [ ] **Step 4: Run tests + typecheck**

Run: `npx vitest run src/economy && npm run typecheck`
Expected: PASS. Typecheck may flag exhaustive spots for the new placement or `claimChallenge` result type; fix them in this task (they will be `watchAd.ts`/`adFlow` unions — handled in Task 3 if they are outside `src/economy`, in which case leave and continue).

- [ ] **Step 5: Commit**

```bash
git add src/economy/ads.ts src/economy/economy.ts src/economy/economy.test.ts src/economy/ads.test.ts
git commit -m "Add challenge points, packs and ad-paid swaps to the economy engine"
```

---

### Task 3: Server action, facade, analytics, ad wording

**Files:**
- Modify: `src/economy/protocol.ts` (`EcoAction`, `RANDOM_ACTIONS`, `applyAction` switch)
- Modify: `src/economy/remote.ts`
- Modify: `src/native/events.ts`
- Modify: `src/ui/watchAd.ts`
- Test: `src/economy/protocol.test.ts` (follow its existing style), `../functions/test/ads.emulator.test.ts`

**Interfaces:**
- Consumes: Task 2 (`Economy.openChallengePack`, `'swap'` placement).
- Produces: `economy.openChallengePack(): Promise<Result<{ contents: ChestContents }>>` on the facade; wire action name `'openChallengePack'`.

- [ ] **Step 1: Write the failing test.** Open `src/economy/protocol.test.ts`, find an existing test that runs a random action such as `spin` or `openChest` through the protocol function and copy its setup into a new test:

```ts
  it('openChallengePack is a server-run random action and refuses without a pack', () => {
    expect(RANDOM_ACTIONS.has('openChallengePack')).toBe(true);
    // Use the same helper the neighbouring spin/openChest test uses to call an action on a fresh state.
    const none = run({ action: 'openChallengePack' });
    expect(none.result).toMatchObject({ ok: false, reason: 'No pack to open' });
  });
```
  (`run` stands for the file's existing helper; if it has another name, use that — read the file's top 40 lines first and mirror it exactly. Import `RANDOM_ACTIONS` from `./protocol` if not already.)

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/economy/protocol.test.ts`
Expected: FAIL (`'openChallengePack'` unknown action).

- [ ] **Step 3: Implement.**
  - `protocol.ts`: in the `EcoAction` union add `'openChallengePack'` on the `'reportMatch' | … | 'rerollChallenge'` line; add `'openChallengePack'` to the `RANDOM_ACTIONS` set; add to the switch next to `claimChallenge`: `case 'openChallengePack': result = eco.openChallengePack(); break;`
  - `remote.ts`: next to `rerollChallenge` (~line 329) add: `openChallengePack() { return this.rnd(() => this.engine.openChallengePack(), { action: 'openChallengePack' }); }`
  - `events.ts`: add before `case 'claimAchievement':` → `case 'openChallengePack': return [{ name: 'challenge_pack_opened', params: {} }];`
  - `watchAd.ts`: in `adReward` add `if (placement === 'swap') return 'SWAP';` after the `skip` line; in the success toast change `placement === 'skip' ? 'Chest ready!' : …` to `placement === 'skip' ? 'Chest ready!' : placement === 'swap' ? 'Challenge swapped!' : r.gems ? …`.
  - `functions/test/ads.emulator.test.ts`: add a case in the `describe` (same style as the claim2x one; `p`, `recordAd`, `accountHash`, `exists` exist in that file):

```ts
  it('an ad swap needs the free swap used first, then replaces the challenge once the ad is confirmed', async () => {
    const loaded = await p.call('load');
    const ids = (loaded.state.eco.daily.challenges as { id: string }[]).map((c) => c.id);
    const early = await p.call('requestAdTicket', { placement: 'swap', ref: ids[0] });
    expect(early.result).toMatchObject({ ok: false, reason: 'Use your free swap first' });
    const free = await p.call('rerollChallenge', { id: ids[0] });
    expect(free.result).toMatchObject({ ok: true });
    const second = (free.state.eco.daily.challenges as { id: string }[])[1].id;
    const t = await p.call('requestAdTicket', { placement: 'swap', ref: second });
    expect(t.result).toMatchObject({ ok: true });
    const ticketId = t.result.ticketId as string;
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const paid = await p.call('grantAdReward', { placement: 'swap', ticketId });
    expect(paid.result).toMatchObject({ ok: true });
    const now = (paid.state.eco.daily.challenges as { id: string }[]).map((c) => c.id);
    expect(now).not.toContain(second);
    expect(paid.state.eco.daily.swaps).toBe(2);
  });
```

- [ ] **Step 4: Run everything**

Run: `npm run typecheck && npm test`
Then, from `/Users/bs01100/projects/my/stick-archer/functions`: `npm run test:emulator` (needs the Firebase emulator; this is how the project runs its emulator tests — see `phaser-game/README.md`). If the emulator can't start here, say so plainly in the report instead of claiming it passed.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/economy/protocol.ts src/economy/remote.ts src/native/events.ts src/ui/watchAd.ts src/economy/protocol.test.ts ../functions/test/ads.emulator.test.ts
git commit -m "Wire the challenge pack and ad swap through the server action and ad flow"
```

---

### Task 4: Challenges screen (cards, points bar, swap popup)

**Files:**
- Rewrite: `src/scenes/ChallengesScene.ts`

**Interfaces:**
- Consumes: `economy.openChallengePack()`, `economy.rerollChallenge(id)`, `economy.swapState()`, `economy.adOffer('swap', id)`, `watchAd(scene, 'swap', id)`, `CHALLENGES`, `chestImage` and `showOdds` from `src/ui/chests.ts`, `playChestReveal` from `src/ui/chestReveal.ts`, `makeModal` from `src/ui/widgets.ts`.
- Produces: nothing for other tasks.

World is 1920×1080. Budget: title y=92, bar y 190–290, four cards of height 130 with 12 px gaps starting y=312 (ends ≈ 880), back button bottom-left stays.

- [ ] **Step 1: Replace `src/scenes/ChallengesScene.ts` with:**

```ts
import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { CHALLENGES } from '../economy/data';
import { economy } from '../economy';
import type { ChallengeState } from '../economy/economy';
import { profile } from '../state/save';
import { goTo, untilUtcMidnight } from '../ui/shell';
import { bodyText, CSS, gameLabel, INSET, PANEL } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { chestImage, showOdds } from '../ui/chests';
import { playChestReveal } from '../ui/chestReveal';
import { watchAd } from '../ui/watchAd';
import { backButton, currencyBar, makeButton, makeIconButton, makeModal, progressPill, restartWithToast, showQueuedToast, toast } from '../ui/widgets';

const CARD_W = 1400;
const CARD_H = 130;
const CARD_GAP = 12;
const CARD_X = GAME_W / 2 - CARD_W / 2;
const CARD_Y0 = 312;

/** CHALLENGES (from HOME): the points bar, three daily challenges and the weekly one (docs/ECONOMY.md §9.3). */
export class ChallengesScene extends Phaser.Scene {
  constructor() {
    super('Challenges');
  }

  create() {
    economy.ensureDaily();
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
    this.cameras.main.fadeIn(220, 10, 14, 28);
    const edge = screenEdges(this);
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'CHALLENGES', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const wallet = currencyBar(this, edge.right - 40, 66, () => goTo(this, 'Shop')).setDepth(40);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => goTo(this, 'Menu')).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);
    this.input.keyboard?.on('keydown-ESC', () => goTo(this, 'Menu'));

    this.add.text(CARD_X + CARD_W, 158, `New in ${untilUtcMidnight()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    this.pointsBar(GAME_W / 2, 232);
    const rows = [...profile.eco.daily.challenges, profile.eco.weekly];
    rows.forEach((c, i) => this.card(c, CARD_X, CARD_Y0 + i * (CARD_H + CARD_GAP), i === rows.length - 1));

    showQueuedToast(this);
    const offNotice = economy.onNotice((msg) => toast(this, msg, CSS.danger));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
  }

  /** The persistent points bar: "Challenge Pack" fills as challenges are claimed; a full bar gives an instant pack. */
  private pointsBar(cx: number, cy: number) {
    const e = profile.eco;
    const w = CARD_W;
    const h = 110;
    addPanel(this, cx, cy, w, h, PANEL);
    chestImage(this, cx - w / 2 + 84, cy, 'silver', 110);
    this.add.text(cx - w / 2 + 170, cy - 28, 'CHALLENGE PACK', gameLabel(34, CSS.goldTitle)).setOrigin(0, 0.5);
    this.add.image(cx - w / 2 + 190, cy + 22, 'star').fitSize(40);
    progressPill(this, cx - w / 2 + 170 + 20 + 330, cy + 22, 700, 34, e.points, CHALLENGES.packPoints, `${e.points}/${CHALLENGES.packPoints}`);
    const q = this.add.container(cx + w / 2 - 330, cy);
    q.add(this.add.circle(0, 0, 24).setStrokeStyle(4, 0xffffff));
    q.add(this.add.text(0, 1, '?', gameLabel(30)).setOrigin(0.5));
    q.setSize(56, 56).setInteractive({ useHandCursor: true }).on('pointerup', () => {
      Sfx.click();
      showOdds(this);
    });
    if (e.packsReady > 0) {
      makeButton(this, cx + w / 2 - 150, cy, 260, 84, e.packsReady > 1 ? `OPEN (${e.packsReady})` : 'OPEN', () => {
        void economy.openChallengePack().then((r) => {
          if (!this.sys.isActive()) return;
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          playChestReveal(this, 'silver', r.contents, () => this.scene.restart());
        });
      }, { skin: 'lime', size: 32, shine: true });
    } else {
      this.add.text(cx + w / 2 - 150, cy, 'Claim challenges\nto fill the bar', { ...bodyText(20, CSS.secondary, 800), align: 'center' }).setOrigin(0.5);
    }
  }

  private card(c: ChallengeState, x: number, y: number, weekly: boolean) {
    const def = economy.challengeDef(c.id);
    const done = c.progress >= def.target;
    addPanel(this, x + CARD_W / 2, y + CARD_H / 2, CARD_W, CARD_H, c.claimed ? INSET : { ...PANEL, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
    const dim = c.claimed ? 0.5 : 1;
    this.add.image(x + 70, y + CARD_H / 2, def.gems ? 'gem' : def.cards ? 'star' : 'coin').fitSize(84).setAlpha(dim);
    this.add.text(x + 140, y + 30, weekly ? `WEEKLY · ${def.text}` : def.text, gameLabel(32, c.claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
    this.add.text(x + 140, y + 66, def.desc, bodyText(21, CSS.secondary, 700)).setOrigin(0, 0.5).setAlpha(dim);
    progressPill(this, x + 140 + 330, y + 102, 660, 26, c.progress, def.target);

    // Reward box: what it pays plus the points it adds to the bar.
    const rx = x + 920;
    this.add.rectangle(rx + 150, y + CARD_H / 2, 300, 96, 0x0c1a55, 0.55).setStrokeStyle(2, 0xffffff, 0.12);
    this.add.text(rx + 150, y + 26, 'REWARD', bodyText(16, CSS.tertiary, 800)).setOrigin(0.5);
    const reward = [def.coins ? `${def.coins} coins` : '', def.gems ? `${def.gems} gems` : '', def.cards ? `${def.cards} cards` : ''].filter(Boolean).join(' + ');
    this.add.text(rx + 150, y + 58, reward, bodyText(22, CSS.gold, 800)).setOrigin(0.5);
    this.add.image(rx + 110, y + 98, 'star').fitSize(26);
    this.add.text(rx + 130, y + 98, `+${def.points} points`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);

    const bx = x + CARD_W - 150;
    if (c.claimed) {
      this.add.text(bx, y + CARD_H / 2, 'DONE', gameLabel(30, CSS.tertiary)).setOrigin(0.5);
    } else if (done) {
      makeButton(this, bx, y + CARD_H / 2, 200, 76, 'CLAIM', () => {
        const r = economy.claimChallenge(c.id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.coins();
        restartWithToast(this, r.points ? `Reward claimed! +${r.points} points` : 'Reward claimed!', CSS.gold);
      }, { skin: 'lime', size: 30 });
    } else if (!weekly && economy.swapState().left > 0) {
      makeIconButton(this, x + CARD_W - 40, y + 40, 'retry', 64, () => this.swapPopup(c));
    }
  }

  /** The confirm popup: the free swap asks "Yes"; later ones ask for a rewarded ad (never gems). */
  private swapPopup(c: ChallengeState) {
    const s = economy.swapState();
    const m = makeModal(this, 820, 470, 'REPLACE A CHALLENGE', undefined, 200);
    const body = s.freeLeft
      ? 'Are you sure you want to replace this challenge?\nYou can only replace 1 challenge per day for free'
      : `Watch an ad to replace this challenge\n(${s.left} swap${s.left === 1 ? '' : 's'} left today)`;
    m.content.add(this.add.text(0, -40, body, { ...bodyText(28, CSS.secondary), align: 'center' }).setOrigin(0.5));
    m.content.add(makeButton(this, -190, 120, 300, 90, 'MAYBE LATER', () => m.close(), { skin: 'danger', size: 30 }));
    m.content.add(makeButton(this, 190, 120, 300, 90, s.freeLeft ? 'YES' : 'WATCH AD', () => {
      m.close();
      if (s.freeLeft) {
        void economy.rerollChallenge(c.id).then((r) => {
          if (!this.sys.isActive()) return;
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.click();
          this.scene.restart();
        });
        return;
      }
      const offer = economy.adOffer('swap', c.id);
      if (!offer.ok) return toast(this, offer.reason, CSS.danger);
      void watchAd(this, 'swap', c.id).then((r) => {
        if (r.ok && this.sys.isActive()) this.scene.restart();
      });
    }, { skin: 'lime', size: 30 }));
  }
}
```

  Notes for the implementer: `makeModal` content is centred on (0,0) like in `modals.ts` `confirm`; `makeModal(scene, w, h, title, onClosed, depth)` and `m.content.add` / `m.close` are used exactly as `confirm()` does at `src/ui/modals.ts:206`. If a helper (`chestImage`, `showOdds`, `playChestReveal`, `makeIconButton`) has a different signature than assumed, `npm run typecheck` will say so; adapt the call, not the helper.

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Check in the browser** (project rule: describe what you saw). Start the dev server with the `preview_start` tool using the entry in `.claude/launch.json` (create it per the tool's instructions if absent, `npm run dev` in `phaser-game`, Vite port from `vite.config.ts`), open `?profile=chal-test&fakeads=1`, go HOME → CHALLENGES. In the page console set up states with `__game` / the exposed profile (see memory note "Phaser Browser Testing": the hidden pane has no rAF, pump `__game.loop.step`). Verify and screenshot:
  1. The bar shows `0/300`, 3 daily cards + the weekly card, each with a description, reward box and `+15 points` / `+40 points`.
  2. Tap ↻ on a daily card → popup "Are you sure you want to replace this challenge? … 1 challenge per day for free" → MAYBE LATER closes; YES swaps (challenge changes, progress 0). Now ↻ shows the ad text popup with "(2 swaps left today)"; with `?fakeads=1` WATCH AD swaps through the local fake server; after 3 swaps ↻ is gone.
  3. Complete a challenge (set `profile.eco.daily.challenges[0].progress` to its target, reload scene), CLAIM → toast "+15 points", bar `15/300`. Set `profile.eco.points = 290` then claim another → bar `5/300`, OPEN button appears; OPEN → chest reveal with a Gold-table pack, then the scene restarts with no OPEN.
  4. Layout at 20:9 and 4:3 (`resize_window`): nothing overlaps the back button or wallet.
  Fix anything wrong and re-check. If a step can't be verified (e.g. real ad), say so.

- [ ] **Step 4: Commit**

```bash
git add src/scenes/ChallengesScene.ts
git commit -m "Redesign the Challenges screen: cards, points bar and swap popup"
```

---

### Task 5: Docs and QA

**Files:**
- Modify: `docs/ECONOMY.md` (§9.3, §11.3, §18 config list lines ~912–919)
- Modify: `docs/ONLINE_AND_ACCOUNTS.md` ("1.y Rewarded ads" and the actions table)
- Modify: `../Documentation/PROJECT_DOCUMENTATION.md` (§3 row that mentions "daily/weekly challenges" — add a short 🟡 note: built and browser-checked, ad swap not checked with a real ad, `eco` not redeployed)
- Modify: `../Documentation/QA_TEST_PLAN.md` (challenge cases + log the run in §18)
- Modify: `../Documentation/DECISIONS.md` (new entry at the end)
- Modify: `../docs/superpowers/specs/2026-12-07-challenges-redesign-design.md` (Status line)

- [ ] **Step 1: ECONOMY.md.** In §9.3 replace "One free re-roll per day." with: "**Points bar:** each claimed challenge adds points (daily 15, weekly 40) to a persistent bar of 300; a full bar gives one pack that opens at once (Gold-chest odds, §8, no slot), overflow carries over. **Swaps:** 3 a day on daily challenges — the first free, the other two each one rewarded ad (§11.3); never gems. A finished or claimed challenge and the weekly can't be swapped." In §11.3's table add a row `| Challenge: swap | A new daily challenge (swaps 2 and 3 of the day) | 2 |` and change the sentence "The per-placement caps add up to 10" to "12". In the config key list add `challenge_points_daily` 15 · `challenge_points_weekly` 40 · `challenge_pack_points` 300 · `challenge_swaps_per_day` 3 · `rewarded_cap_swap` 2 (note: these are the constants in `data.ts` / `ads.ts`; Remote Config is not wired yet, so say "constants" if the neighbouring keys are described that way).
- [ ] **Step 2: ONLINE_AND_ACCOUNTS.md.** Add `swap` to the placements list (ref = the challenge id; grant performs the swap), and `openChallengePack` to the action table as a random, server-run action.
- [ ] **Step 3: QA_TEST_PLAN.md.** Add cases under the challenges area (P1): points add on claim; pack at 300 with overflow; OPEN reveals and consumes; free swap popup (Maybe Later / Yes); ad swap popup and swaps 2–3; ↻ hidden after 3; finished/weekly can't swap; old save with `rerolled` loads as one swap used. Log this run in §18 with what was and wasn't checked (real ad: not checked; signed-in/emulator: say whether run).
- [ ] **Step 4: DECISIONS.md.** Append: "## Challenge swaps cost an ad, not gems — **Date:** 2026-12-07 (owner). Cricket League charges gems for extra swaps; we use a rewarded ad (placement `swap`, 2 a day, inside the shared 6) so no gems are paid for a re-roll. The points bar pays an instant pack from the published Gold odds table (earned, never bought). **Why:** halal rule 2 and the 2026-12-07 'No gem chest skip' decision. **Ad cap:** the 6 a day is our own guess (account-safety, economy, fatigue), not copied from Cricket League — a search found no published limit for it; it lives in `ADS` and can be raised."
- [ ] **Step 5: Verify and commit.**

Run: `npm run typecheck && npm test`
Expected: PASS (report the test count).

```bash
git add docs ../Documentation ../docs/superpowers
git commit -m "Document the challenge points bar and ad swaps; add QA cases"
```
(If the pre-existing uncommitted edits in `Documentation/DECISIONS.md` / `QA_TEST_PLAN.md` are still there, stage only your own hunks with `git add -p`.)

---

## Self-Review

- **Spec coverage:** points + 300 bar + overflow (T1, T2); pack from Gold table, no slot, odds `?` (T2, T4); swap rules, free + 2 ad swaps, 3 max, finished/weekly blocked (T2); ad placement `swap`, cap 2, server-run swap after the callback (T2, T3); card layout, ribbon-style title, description, reward box, ↻, confirm popups (T4); migration of `rerolled` (T1); tests unit + emulator + browser (T1–T4); docs (T5); no gems (T2 test asserts gems 0). **Known deviation:** guests see the existing "Ads need an account" / "Rewarded ads are in the Android app" toast after tapping WATCH AD, not a custom "Sign in to swap more" popup; the free swap works for guests.
- **Placeholders:** none; Task 3 Step 1 and Task 4's helper notes tell the implementer to mirror existing helpers because exact local names (`run` in `protocol.test.ts`) were not read; they must read the file first.
- **Type consistency:** `swapState()`, `openChallengePack()`, `CHALLENGES`, `daily.swaps`, `'swap'` placement are named identically in every task.
