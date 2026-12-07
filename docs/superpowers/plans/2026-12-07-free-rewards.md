# Free Rewards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Free Coins popup with Cricket League's Free Rewards design: an hourly "Collect in" timer button plus a four-row rewarded-ad ladder (150 coins, 250 coins, a Silver pack, 5 gems) that resets 12 hours after its first claim.

**Architecture:** The ladder is a new rewarded-ad placement `ladder` in the shared economy engine (`phaser-game/src/economy/`), so the device and the `eco` Cloud Function agree on every rule and the server pays only after AdMob confirms the ad. The popup reads `economy.ladderState()` / `economy.ladderRows()` and plays ads through the existing `watchAd`. The free 12-hour chest and the `claim2x` / `bonusgems` placements are removed.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest (`npm test` in `phaser-game/`), Firebase Functions (shares `phaser-game/src/economy`), Firebase emulator tests in `functions/test/`.

## Global Constraints

Copied from `docs/superpowers/specs/2026-12-07-free-rewards-design.md`:

- Popup title is **FREE REWARDS**. Timer button, then four ladder rows, then a "Resets in" footer.
- Ladder rewards: row 1 = 150 coins, row 2 = 250 coins (both × tour multiplier, rounded), row 3 = one Silver (`basic`) chest roll paid at once and shown in the chest reveal (no slot), row 4 = 5 gems.
- Rows unlock strictly in order. The window is 12 hours from the first claim of the window; after it, the ladder starts at row 1.
- Ladder ads do **not** count toward the 6-ads-a-day total. Per-placement cap for `ladder`: 8 a day.
- The hourly reward stays: 100 coins, 60 minutes, no ad.
- The free 12-hour chest (600 coins + 5 gems), `claim2x` and `bonusgems` are removed. The saved field `last12hClaim` stays in saves and snapshots, unread.
- Home badge = (hourly ready ? 1 : 0) + (next ladder row offered and `ads.available()` ? 1 : 0). Maximum 2.
- Every reward is a fixed amount shown on its row. Nothing is random except the Silver pack contents (published odds).
- Ads stay opt-in; the server pays only after AdMob's callback; ads need an account; the web build says ads are in the Android app.
- Definition of done (CLAUDE.md §2): `npm run typecheck` and `npm test` pass in `phaser-game/`; behaviour checked in the browser; Smoke set and touched P0/P1 cases run and logged in `Documentation/QA_TEST_PLAN.md` §18; docs updated in the same change; honest status (🟡 for partial).

## File Structure

| File | Change |
|---|---|
| `phaser-game/src/economy/ads.ts` | `ladder` placement, `ADS.ladder*`, `TOTAL_EXEMPT`, `AdsState.ladder`; later the old placements and `used` removed |
| `phaser-game/src/economy/economy.ts` | `ladderState()`, `ladderRows()`, `adOffer`/`adGrant` for `ladder`; later the 12-hour chest and old ad cases removed |
| `phaser-game/src/economy/remote.ts` | `AdGrantReply` gains `contents?` |
| `phaser-game/src/native/adFlow.ts` | `AdFlowResult` gains `contents?` |
| `phaser-game/src/ui/watchAd.ts` | toast rules for `ladder` |
| `phaser-game/src/ui/modals.ts` | `openDailyRewards` rewritten |
| `phaser-game/src/scenes/MenuScene.ts` | Free Coins badge count |
| `phaser-game/src/state/save.ts`, `src/config.ts`, `src/economy/protocol.ts` | 12-hour chest removed |
| Tests | `ads.test.ts`, `economy.test.ts`, `remote.test.ts`, `protocol.test.ts`, `native/adFlow.test.ts`, `functions/test/ads.emulator.test.ts` |
| Docs | `ECONOMY.md`, `PROJECT_DOCUMENTATION.md` §3, `QA_TEST_PLAN.md`, `DECISIONS.md`, `ONLINE_AND_ACCOUNTS.md` |

Run all commands from `/Users/bs01100/projects/my/stick-archer/phaser-game` unless a step says otherwise. The working tree has unrelated uncommitted changes (`GameScene.ts`, docs, art); **stage only the files each task names**, never `git add -A`.

---

### Task 1: Ladder rules in the economy engine

**Files:**
- Modify: `phaser-game/src/economy/ads.ts`
- Modify: `phaser-game/src/economy/economy.ts` (`adOffer` ~line 972, `adGrant` ~line 1016, new methods after `adGrant`)
- Test: `phaser-game/src/economy/ads.test.ts`

**Interfaces:**
- Produces (later tasks rely on these exact names):
  - `AdPlacement` includes `'ladder'`; `ADS.ladderCoins: readonly [150, 250]`, `ADS.ladderGems: 5`, `ADS.ladderRows: 4`, `ADS.ladderWindowMs: number`; `TOTAL_EXEMPT: readonly AdPlacement[]`.
  - `AdsState.ladder: { windowStart: number; step: number }`.
  - `Economy.ladderState(): { step: number; remainingMs: number }` — `step` = rows claimed in the current window (0 when no window or it ended), `remainingMs` = time left in the window (0 when `step` is 0).
  - `Economy.ladderRows(): { kind: 'coins' | 'pack' | 'gems'; coins: number; gems: number }[]` — four entries.
  - `adOffer('ladder', String(row))` with `row` 1 to 4; `adGrant('ladder', ticketId)` returns `{ ok: true, coins, gems, contents? }` where `contents: ChestContents` is present only for row 3.

- [ ] **Step 1: Write the failing tests**

Append to `phaser-game/src/economy/ads.test.ts` (inside the file, after the last `describe` block closes; the file already imports `ADS`, `DAY_MS`, `migrateEco` and defines `setup`, `win`, `watch`):

```ts
describe('Free Rewards ladder', () => {
  const HOUR = 3_600_000;
  const row = (eco: Economy, n: number, id: string) => watch(eco, 'ladder', String(n), id);

  it('rows pay in order: 150 coins, 250 coins, a Silver pack, 5 gems', () => {
    const { prof, eco } = setup();
    expect(eco.ladderState()).toEqual({ step: 0, remainingMs: 0 });
    expect(eco.ladderRows().map((r) => r.kind)).toEqual(['coins', 'coins', 'pack', 'gems']);
    expect(row(eco, 1, 'a')).toMatchObject({ ok: true, coins: 150, gems: 0 });
    expect(prof.coins).toBe(150);
    expect(row(eco, 2, 'b')).toMatchObject({ ok: true, coins: 250 });
    expect(prof.coins).toBe(400);
    const pack = row(eco, 3, 'c') as { ok: true; coins: number; gems: number; contents?: { coins: number } };
    expect(pack).toMatchObject({ ok: true, coins: 0, gems: 0 });
    expect(pack.contents).toBeDefined(); // the Silver pack, rolled and paid by the server
    expect(prof.coins).toBeGreaterThanOrEqual(400 + pack.contents!.coins);
    const gemsBefore = prof.gems;
    expect(row(eco, 4, 'd')).toMatchObject({ ok: true, coins: 0, gems: 5 });
    expect(prof.gems).toBe(gemsBefore + 5);
    expect(eco.ladderState().step).toBe(4);
    expect(eco.adOffer('ladder', '1').ok).toBe(false); // all collected: wait for the reset
  });

  it('refuses a row out of order, claimed twice, or unknown', () => {
    const { eco } = setup();
    expect(eco.adOffer('ladder', '2')).toMatchObject({ ok: false, reason: 'Collect the one before first' });
    for (const bad of ['0', '5', 'x', '1.5']) expect(eco.adOffer('ladder', bad)).toMatchObject({ ok: false, reason: 'Unknown reward' });
    expect(row(eco, 1, 'a').ok).toBe(true);
    expect(eco.adOffer('ladder', '1')).toMatchObject({ ok: false, reason: 'Already collected' });
  });

  it('the window ends 12 hours after the first claim, then the ladder starts again', () => {
    const { eco, advance } = setup();
    expect(row(eco, 1, 'a').ok).toBe(true);
    advance(ADS.ladderWindowMs - 1_000);
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: 1_000 });
    advance(1_000);
    expect(eco.ladderState()).toEqual({ step: 0, remainingMs: 0 });
    expect(row(eco, 1, 'b')).toMatchObject({ ok: true, coins: 150 });
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: ADS.ladderWindowMs });
  });

  it('a new UTC day does not reset a window in progress', () => {
    const { eco, advance } = setup(); // starts 01:00 UTC
    advance(12 * HOUR); // 13:00
    expect(row(eco, 1, 'a').ok).toBe(true);
    advance(11 * HOUR); // 00:00 the next day: the daily counters reset
    eco.ensureDaily();
    expect(eco.ladderState()).toEqual({ step: 1, remainingMs: HOUR });
    expect(row(eco, 2, 'b')).toMatchObject({ ok: true, coins: 250 });
  });

  it('the coin rows scale with the tour', () => {
    const { prof, eco } = setup();
    prof.level = 3;
    prof.eco.tour = 1; // Canyon, x1.2
    expect(eco.tour.mult).toBe(1.2);
    expect(eco.ladderRows().map((r) => r.coins)).toEqual([180, 300, 0, 0]);
  });

  it('ladder ads do not use up the 6-ad daily total', () => {
    const { eco } = setup();
    for (let i = 1; i <= 4; i++) expect(row(eco, i, `l${i}`).ok).toBe(true);
    for (let i = 0; i < 3; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true); // 4 + 3 = 7 ads, still offered
    }
  });

  it('a ticket for a row is refused once that row is no longer the next one', () => {
    const { eco } = setup();
    const r = eco.adRequest('ladder', '1', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('ladder', 'a').ok).toBe(true);
    expect(eco.adGrant('ladder', 'a')).toMatchObject({ ok: false }); // replay
    expect(eco.adRequest('ladder', '1', 'b')).toMatchObject({ ok: false, reason: 'Already collected' });
  });

  it('an older save migrates to an empty ladder, and a damaged one is clamped', () => {
    expect(migrateEco({} as never, false).ads.ladder).toEqual({ windowStart: 0, step: 0 });
    const e = migrateEco({ ads: { ladder: { windowStart: 'x', step: 99 } } } as never, false);
    expect(e.ads.ladder).toEqual({ windowStart: 0, step: ADS.ladderRows });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/economy/ads.test.ts -t "Free Rewards ladder"`
Expected: FAIL (TypeScript/runtime errors such as `eco.ladderState is not a function` and `'ladder'` not assignable to `AdPlacement`).

- [ ] **Step 3: Implement `ads.ts`**

Replace the top of `phaser-game/src/economy/ads.ts` (everything up to and including `zeroCounts`/`defaultAds`/`migrateAds`) with:

```ts
// Rewarded ads (ECONOMY.md §11.3): the shared rules. Pure data, so the device and the eco function agree.
export const AD_PLACEMENTS = ['double', 'skip', 'claim2x', 'bonusgems', 'swap', 'ladder'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const isAdPlacement = (v: unknown): v is AdPlacement => AD_PLACEMENTS.includes(v as AdPlacement);

/** Placements that do not count toward `ADS.dailyTotal`: the Free Rewards ladder has its own cap. */
export const TOTAL_EXEMPT: readonly AdPlacement[] = ['ladder'];

export const ADS = {
  /** Rewarded ads a day, all placements together except `TOTAL_EXEMPT` ones. */
  dailyTotal: 6,
  perDay: { double: 5, skip: 1, claim2x: 3, bonusgems: 1, swap: 2, ladder: 8 } as Record<AdPlacement, number>,
  /** `double`: coins × the tour multiplier of the match it follows. */
  doubleCoins: 35,
  claim2xCoins: 100,
  bonusGems: 2,
  /** Free Rewards ladder: rows 1 and 2 are coins (× tour), row 3 is a Silver pack, row 4 is gems. */
  ladderCoins: [150, 250] as const,
  ladderGems: 5,
  ladderRows: 4,
  /** The ladder starts again this long after its first claim of a window. */
  ladderWindowMs: 12 * 60 * 60_000,
  /** A ticket must be granted within this long of being requested. */
  ticketTtlMs: 10 * 60_000,
  /** claim2x / bonusgems are offered this long after the chest was claimed. */
  claimWindowMs: 10 * 60_000,
} as const;

export interface AdsState {
  /** UTC day the counters belong to. */
  day: number;
  count: Record<AdPlacement, number>;
  /** The one open ticket per placement: its id, what it is for (match id / chest slot / chest kind / ladder row), when asked. */
  open: Partial<Record<AdPlacement, { id: string; ref: string; at: number }>>;
  /** The last match that paid coins, for `double`. */
  lastMatch: { id: string; coins: number; used: boolean } | null;
  /** The chest claim (its timestamp) an ad bonus was already taken for. */
  used: { hourly: number; twelve: number };
  /** Free Rewards ladder: when the current window began (0 = none) and how many rows are claimed in it. */
  ladder: { windowStart: number; step: number };
}

export const zeroCounts = (): Record<AdPlacement, number> => ({ double: 0, skip: 0, claim2x: 0, bonusgems: 0, swap: 0, ladder: 0 });

export const defaultAds = (): AdsState => ({ day: -1, count: zeroCounts(), open: {}, lastMatch: null, used: { hourly: 0, twelve: 0 }, ladder: { windowStart: 0, step: 0 } });

export function migrateAds(raw: Partial<AdsState> | undefined): AdsState {
  const d = defaultAds();
  if (!raw || typeof raw !== 'object') return d;
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
  const lm = raw.lastMatch;
  return {
    day: typeof raw.day === 'number' ? raw.day : -1,
    count: Object.fromEntries(AD_PLACEMENTS.map((p) => [p, n(raw.count?.[p])])) as Record<AdPlacement, number>,
    open: raw.open && typeof raw.open === 'object' ? { ...raw.open } : {},
    lastMatch: lm && typeof lm.id === 'string' ? { id: lm.id, coins: n(lm.coins), used: !!lm.used } : null,
    used: { hourly: n(raw.used?.hourly), twelve: n(raw.used?.twelve) },
    ladder: { windowStart: n(raw.ladder?.windowStart), step: Math.min(ADS.ladderRows, n(raw.ladder?.step)) },
  };
}
```

- [ ] **Step 4: Implement `economy.ts`**

4a. In `adOffer`, replace the two cap lines

```ts
    if (AD_PLACEMENTS.reduce((n, p) => n + a.count[p], 0) >= ADS.dailyTotal) return { ok: false, reason: 'No more ads today' };
    if (a.count[placement] >= ADS.perDay[placement]) return { ok: false, reason: 'No more of these ads today' };
```

with:

```ts
    const counted = AD_PLACEMENTS.filter((p) => !TOTAL_EXEMPT.includes(p));
    if (!TOTAL_EXEMPT.includes(placement) && counted.reduce((n, p) => n + a.count[p], 0) >= ADS.dailyTotal) return { ok: false, reason: 'No more ads today' };
    if (a.count[placement] >= ADS.perDay[placement]) return { ok: false, reason: 'No more of these ads today' };
```

and add `TOTAL_EXEMPT` to the existing import: `import { ADS, AD_PLACEMENTS, AdPlacement, AdsState, TOTAL_EXEMPT, defaultAds, migrateAds, zeroCounts } from './ads';`

4b. In the `adOffer` `switch`, add this case after the `case 'swap'` block:

```ts
      case 'ladder': {
        const row = Number(ref);
        if (!Number.isInteger(row) || row < 1 || row > ADS.ladderRows) return { ok: false, reason: 'Unknown reward' };
        const { step } = this.ladderState();
        if (step >= ADS.ladderRows) return { ok: false, reason: 'All collected, wait for the reset' };
        if (row <= step) return { ok: false, reason: 'Already collected' };
        if (row > step + 1) return { ok: false, reason: 'Collect the one before first' };
        const r = this.ladderRows()[row - 1];
        return { ok: true, coins: r.coins, gems: r.gems };
      }
```

4c. Change the `adGrant` signature and body. Replace

```ts
  adGrant(placement: AdPlacement, ticketId: string): Result<{ coins: number; gems: number }> {
```

with

```ts
  adGrant(placement: AdPlacement, ticketId: string): Result<{ coins: number; gems: number; contents?: ChestContents }> {
```

then replace the chain

```ts
    } else if (placement === 'claim2x') a.used.hourly = p.lastHourlyClaim;
    else if (placement === 'swap') this.doSwap(open.ref);
    else a.used.twelve = p.last12hClaim;
    a.count[placement]++;
    delete a.open[placement];
    this.commit();
    return { ok: true, coins: offer.coins, gems: offer.gems };
```

with

```ts
    } else if (placement === 'claim2x') a.used.hourly = p.lastHourlyClaim;
    else if (placement === 'swap') this.doSwap(open.ref);
    else if (placement === 'ladder') {
      if (this.ladderState().step === 0) a.ladder = { windowStart: now, step: 0 }; // first claim of a new window
      a.ladder.step++;
      if (this.ladderRows()[Number(open.ref) - 1].kind === 'pack') {
        contents = this.rollChest('basic', this.tour.mult); // the Silver pack
        this.pay(contents);
      }
    } else a.used.twelve = p.last12hClaim;
    a.count[placement]++;
    delete a.open[placement];
    this.commit();
    return { ok: true, coins: offer.coins, gems: offer.gems, ...(contents ? { contents } : {}) };
```

and declare `let contents: ChestContents | undefined;` on the line right after `const p = this.prof;` in `adGrant`.

4d. Add these two methods directly after `adGrant` (before `ackRefund`):

```ts
  /** The ladder as the popup draws it: rows claimed in this window, and the time left in it. */
  ladderState(): { step: number; remainingMs: number } {
    const l = this.e.ads.ladder;
    const left = l.windowStart ? l.windowStart + ADS.ladderWindowMs - this.now() : 0;
    if (left <= 0) return { step: 0, remainingMs: 0 };
    return { step: l.step, remainingMs: left };
  }

  /** What each ladder row gives right now (the coin rows scale with the tour). */
  ladderRows(): { kind: 'coins' | 'pack' | 'gems'; coins: number; gems: number }[] {
    const m = this.tour.mult;
    return [
      { kind: 'coins', coins: Math.round(ADS.ladderCoins[0] * m), gems: 0 },
      { kind: 'coins', coins: Math.round(ADS.ladderCoins[1] * m), gems: 0 },
      { kind: 'pack', coins: 0, gems: 0 },
      { kind: 'gems', coins: 0, gems: ADS.ladderGems },
    ];
  }
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/economy/ads.test.ts`
Expected: PASS, all tests (the old `claim2x` tests still pass; they are removed in Task 3). If "the coin rows scale with the tour" fails because `prof.level = 3` does not unlock Canyon, read `unlockedTours()` in `economy.ts` and set whatever it needs (the tour unlock level is in `TOURS`, `src/economy/data.ts`); the assertion on `[180, 300, 0, 0]` stays.

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add phaser-game/src/economy/ads.ts phaser-game/src/economy/economy.ts phaser-game/src/economy/ads.test.ts
git commit -m "Add the Free Rewards ad ladder to the economy engine

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Free Rewards popup, ad reply plumbing and home badge

**Files:**
- Modify: `phaser-game/src/economy/remote.ts:16` (`AdGrantReply`)
- Modify: `phaser-game/src/native/adFlow.ts:5` (`AdFlowResult`)
- Modify: `phaser-game/src/ui/watchAd.ts`
- Modify: `phaser-game/src/ui/modals.ts` (`openDailyRewards`, lines ~215-303, and its imports)
- Modify: `phaser-game/src/scenes/MenuScene.ts` (~line 32 and imports)
- Test: `phaser-game/src/native/adFlow.test.ts`

**Interfaces:**
- Consumes (Task 1): `economy.ladderState()`, `economy.ladderRows()`, `economy.adOffer('ladder', ref)`, placement `'ladder'`.
- Produces: `AdFlowResult` / `AdGrantReply` success shape `{ ok: true; coins: number; gems: number; contents?: ChestContents }`; `watchAd(scene, 'ladder', String(row))` resolves to that result.

- [ ] **Step 1: Write the failing test**

In `phaser-game/src/native/adFlow.test.ts`, add inside `describe('runAdFlow', ...)`:

```ts
  it('passes the pack contents of a ladder grant through', async () => {
    const contents = { coins: 40, gems: 0, cards: {}, overflowCoins: 0 };
    const d = mk({ grant: async () => ({ ok: true as const, coins: 0, gems: 0, contents }) });
    expect(await runAdFlow('ladder', '3', d)).toEqual({ ok: true, coins: 0, gems: 0, contents });
  });
```

Run: `npx vitest run src/native/adFlow.test.ts`
Expected: FAIL at typecheck/compile (`contents` does not exist on the grant reply type). If vitest does not typecheck, expect the test to pass at runtime; in that case the failing signal is `npm run typecheck` in Step 4. Either way proceed.

- [ ] **Step 2: Add `contents` to the reply types**

In `phaser-game/src/economy/remote.ts`, add `import type { ChestContents } from './economy';` with the other imports (if `./economy` is already imported there, add `ChestContents` to that import) and change line 16 to:

```ts
export type AdGrantReply = { ok: true; coins: number; gems: number; contents?: ChestContents } | { ok: false; reason: string; pending?: boolean };
```

In `phaser-game/src/native/adFlow.ts`, add `import type { ChestContents } from '../economy/economy';` and change line 5 to:

```ts
export type AdFlowResult = { ok: true; coins: number; gems: number; contents?: ChestContents } | { ok: false; reason: string };
```

- [ ] **Step 3: `watchAd.ts` — no coin toast for the pack**

In `phaser-game/src/ui/watchAd.ts`, replace the success branch

```ts
    if (r.ok) {
      Sfx.coins();
      toast(scene, placement === 'skip' ? 'Chest ready!' : placement === 'swap' ? 'Challenge swapped!' : r.gems ? `+${r.gems} gems` : `+${r.coins} coins`, CSS.gold);
    } else toast(scene, r.reason, CSS.danger);
```

with

```ts
    if (r.ok) {
      Sfx.coins();
      // A pack (ladder row 3) is shown by the chest reveal, so it gets no toast.
      if (!r.contents) toast(scene, placement === 'skip' ? 'Chest ready!' : placement === 'swap' ? 'Challenge swapped!' : r.gems ? `+${r.gems} gems` : `+${r.coins} coins`, CSS.gold);
    } else toast(scene, r.reason, CSS.danger);
```

- [ ] **Step 4: Rewrite the popup**

In `phaser-game/src/ui/modals.ts`, replace the whole block from the comment `// ── Free coins — a big "collect all" on top, one row per timed reward ──...` through the closing `}` of `openDailyRewards` (just before `// ── Country picker`) with:

```ts
// ── Free Rewards — a timer button for the hourly coins, then a four-step ad ladder ───────
export function openDailyRewards(scene: Phaser.Scene, onClosed?: () => void) {
  const W = 900;
  const H = 820;
  const m = makeModal(scene, W, H, 'FREE REWARDS', onClosed);
  const c = m.content;
  let open = true;

  // Timer button: a grey countdown, green once the hourly coins are ready. Rebuilt when that flips
  // (the amount line of a button can't be relabelled); the countdown is its label.
  const timerY = m.headerY + 110;
  let timer: Button | null = null;
  let timerReady: boolean | null = null;
  const refreshTimer = () => {
    const ready = canClaim('hourly');
    if (ready !== timerReady) {
      timerReady = ready;
      timer?.destroy();
      timer = ready
        ? makeButton(scene, 0, timerY, 460, 120, 'COLLECT NOW', () => {
          if (!economy.claimTimedChest('hourly').ok) return;
          Sfx.coins();
          Sfx.vibrate(40);
          toast(scene, `+${ECONOMY.hourlyCoins} coins`, CSS.gold);
          refresh();
        }, { skin: 'lime', size: 30, price: { text: `${ECONOMY.hourlyCoins}`, icon: 'coin' } })
        : makeButton(scene, 0, timerY, 460, 120, 'COLLECT IN', () => {}, { skin: 'lime', size: 30 });
      if (!ready) timer.setEnabled(false);
      c.add(timer);
    }
    if (!ready && timer) timer.setLabel(`COLLECT IN ${formatCountdown(chestRemainingMs('hourly'))}`);
  };

  // The ladder: claimed rows read "Collected", the next row is green, later rows are grey.
  const ROW_W = W - 100;
  const rowsTop = timerY + 135;
  const ladder = scene.add.container(0, 0);
  c.add(ladder);
  let drawnStep = -1;
  const drawLadder = () => {
    const { step } = economy.ladderState();
    if (step === drawnStep) return;
    drawnStep = step;
    ladder.removeAll(true);
    economy.ladderRows().forEach((r, i) => {
      const y = rowsTop + i * 112;
      const done = i < step;
      const next = i === step;
      const g = scene.add.graphics();
      g.fillStyle(next ? 0x1a3a8a : 0x0e1f4f, next ? 0.95 : 0.75).fillRoundedRect(-ROW_W / 2, y - 50, ROW_W, 100, 16);
      ladder.add(g);
      const ix = -ROW_W / 2 + 80;
      const icon = r.kind === 'pack'
        ? chestImage(scene, ix, y, 'basic', 84)
        : r.kind === 'gems'
          ? scene.add.image(ix, y, 'gem').fitSize(64)
          : scene.add.image(ix, y, coinStackTexture(scene)).fitSize(i === 0 ? 64 : 84);
      const label = scene.add
        .text(-ROW_W / 2 + 170, y, r.kind === 'pack' ? 'Silver pack\nOpens immediately' : r.kind === 'gems' ? `${r.gems}` : `${r.coins}`, r.kind === 'pack' ? plainLabel(24, CSS.secondary) : gameLabel(38))
        .setOrigin(0, 0.5);
      if (done) {
        icon.setAlpha(0.45);
        label.setAlpha(0.45);
      }
      ladder.add([icon, label]);
      if (done) {
        ladder.add(scene.add.text(ROW_W / 2 - 50, y, 'Collected', gameLabel(32)).setOrigin(1, 0.5));
        return;
      }
      const btn = makeButton(scene, ROW_W / 2 - 150, y, 250, 76, '▶ COLLECT', () => {
        void watchAd(scene, 'ladder', String(i + 1)).then((res) => {
          if (!open || !res.ok) return;
          if (res.contents) playChestReveal(scene, 'basic', res.contents, () => open && refresh());
          else refresh();
        });
      }, { skin: 'lime', size: 28 });
      btn.setEnabled(next && economy.adOffer('ladder', String(i + 1)).ok);
      ladder.add(btn);
    });
  };

  const footer = scene.add.text(0, H / 2 - 56, '', plainLabel(24, CSS.secondary)).setOrigin(0.5);
  c.add(footer);

  const refresh = () => {
    if (!open) return;
    refreshTimer();
    drawLadder();
    const { step, remainingMs } = economy.ladderState();
    footer.setText(step > 0 ? `Resets in ${formatCountdown(remainingMs)}` : 'Watch an ad to start');
  };
  refresh();
  const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: refresh });
  m.root.once(Phaser.GameObjects.Events.DESTROY, () => {
    open = false;
    ev.remove();
  });
  return m;
}
```

Update the imports at the top of `modals.ts`: add `import { coinStackTexture } from './paint';`, `import { chestImage } from './chests';` and `import { playChestReveal } from './chestReveal';` (check first with `grep -n "from './paint'\|from './chests'\|from './chestReveal'" src/ui/modals.ts`; if `./paint` is already imported, add `coinStackTexture` to that import). Then run the typecheck and remove any import it reports as unused because the old popup was its only user (likely `ChestKind`, `adReward`, `Sfx` stays used).

If `grep -n "from './modals'" src/ui/chests.ts` shows `chests.ts` imports `modals.ts`, the new import is circular; that is fine here because `chestImage` is only called at runtime inside the function, but confirm with `npm run build` in Step 7.

- [ ] **Step 5: Home badge**

In `phaser-game/src/scenes/MenuScene.ts`, replace

```ts
    const freeReady = (['hourly', 'twelve'] as const).filter((k) => canClaim(k)).length;
    if (freeReady > 0) {
      // One count for how many kinds of free coins can be collected right now (hourly, every 12 hours).
```

with

```ts
    // One count for what can be collected right now: the hourly coins, and the next ad-ladder row.
    const { step } = economy.ladderState();
    const ladderNext = step < ADS.ladderRows && ads.available() && economy.adOffer('ladder', String(step + 1)).ok;
    const freeReady = (canClaim('hourly') ? 1 : 0) + (ladderNext ? 1 : 0);
    if (freeReady > 0) {
```

Add imports to `MenuScene.ts` if missing: `import { ADS } from '../economy/ads';` and `import { ads } from '../native/ads';` (`economy` and `canClaim` are already imported there).

- [ ] **Step 6: Run tests and typecheck**

Run: `npm run typecheck && npm test`
Expected: both pass.

- [ ] **Step 7: Check it in the browser**

Start the dev server with `preview_start` using the entry in `.claude/launch.json` (create it if missing, per the tool's description), then open `?profile=fr1&fakeads=1` (the `fakeads=1` flag makes `fakeAdsOn()` pay locally without AdMob; confirm in `src/native/adsMode.ts`). The hidden pane has no animation frames, so pump them with `__game.loop.step(...)` as noted in the memory file `phaser_browser_testing.md`.

Check and write down what you saw:
1. Home: Free Coins badge shows 1 (hourly) or 2 (hourly plus ladder, when fake ads are on).
2. Open FREE REWARDS: green "COLLECT NOW 100" when ready; after claiming, a grey "COLLECT IN 59m 59s" that counts down.
3. Ladder: row 1 green, rows 2 to 4 grey; footer reads "Watch an ad to start".
4. Tap row 1: +150 coins toast, row 1 shows "Collected", row 2 turns green, footer reads "Resets in 11h 59m".
5. Rows 2, 3, 4: row 3 plays the chest reveal; row 4 gives +5 gems; after row 4 all four read "Collected".
6. Screenshot at 20:9 and at 4:3 (`resize_window`), confirm nothing overlaps.

If something is wrong, fix it and re-check before committing.

- [ ] **Step 8: Commit**

```bash
git add phaser-game/src/economy/remote.ts phaser-game/src/native/adFlow.ts phaser-game/src/native/adFlow.test.ts phaser-game/src/ui/watchAd.ts phaser-game/src/ui/modals.ts phaser-game/src/scenes/MenuScene.ts
git commit -m "Redesign the Free Coins popup as Free Rewards with the ad ladder

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Remove the 12-hour chest and the `claim2x` / `bonusgems` placements

**Files:**
- Modify: `phaser-game/src/economy/ads.ts`, `phaser-game/src/economy/economy.ts`, `phaser-game/src/economy/protocol.ts:335-337`, `phaser-game/src/state/save.ts:169-178`, `phaser-game/src/config.ts:66-70`, `phaser-game/src/ui/modals.ts`, `phaser-game/src/scenes/MenuScene.ts`
- Test: `economy.test.ts`, `ads.test.ts`, `remote.test.ts`, `protocol.test.ts`, `native/adFlow.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.
- Produces: `AdPlacement = 'double' | 'skip' | 'swap' | 'ladder'`; `Economy.claimTimedChest(kind: 'hourly')`; `chestRemainingMs(now?: number): number` and `canClaim(): boolean` in `save.ts` (no `kind` argument); `ECONOMY.hourlyCoins` and `ECONOMY.hourlyCooldownMs` stay.

- [ ] **Step 1: Update the tests first (they will fail until the code changes)**

`phaser-game/src/economy/economy.test.ts`, replace the `timed chests` block with:

```ts
describe('timed chests', () => {
  it('the hourly reward pays once per cooldown on the engine clock', () => {
    const { prof, eco, advance } = setup();
    expect(eco.claimTimedChest('hourly')).toEqual({ ok: true, coins: 100, gems: 0 });
    expect(prof.coins).toBe(100);
    expect(eco.claimTimedChest('hourly').ok).toBe(false);
    advance(60 * 60 * 1000);
    expect(eco.claimTimedChest('hourly').ok).toBe(true);
  });

  it('the 12-hour chest is gone', () => {
    const { eco } = setup();
    expect(eco.claimTimedChest('twelve' as never)).toMatchObject({ ok: false });
  });
});
```

`phaser-game/src/economy/ads.test.ts`:
- Delete the whole `it('claim2x and bonusgems: ...')` test.
- Replace the three tests `refuses a ticket that is not the open one, and a replay`, `refuses an expired ticket`, `asking again for the same thing reuses the open ticket` with:

```ts
  it('refuses a ticket that is not the open one, and a replay', () => {
    const { eco } = setup();
    const r = eco.adRequest('ladder', '1', 'a');
    expect(r.ok).toBe(true);
    expect(eco.adGrant('ladder', 'wrong').ok).toBe(false);
    expect(eco.adGrant('ladder', 'a').ok).toBe(true);
    expect(eco.adGrant('ladder', 'a')).toMatchObject({ ok: false }); // replay
  });

  it('refuses an expired ticket', () => {
    const { eco, advance } = setup();
    eco.adRequest('ladder', '1', 'a');
    advance(ADS.ticketTtlMs + 1);
    expect(eco.adGrant('ladder', 'a').ok).toBe(false);
  });

  it('asking again for the same thing reuses the open ticket', () => {
    const { eco } = setup();
    expect(eco.adRequest('ladder', '1', 'a')).toMatchObject({ ok: true, ticketId: 'a', reused: false });
    expect(eco.adRequest('ladder', '1', 'b')).toMatchObject({ ok: true, ticketId: 'a', reused: true });
  });
```

- Replace the `caps: 3 claim2x a day...` test with:

```ts
  it('caps: 6 ads a day in total (ladder aside), reset at UTC midnight', () => {
    const { prof, eco, advance } = setup();
    for (let i = 0; i < 5; i++) {
      eco.reportMatch(win(`d${i}`));
      expect(watch(eco, 'double', `d${i}`, `x${i}`).ok).toBe(true);
    }
    prof.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 };
    eco.startChest(0);
    expect(watch(eco, 'skip', '0', 's1').ok).toBe(true); // the sixth
    eco.reportMatch(win('d9'));
    expect(eco.adOffer('double', 'd9')).toMatchObject({ ok: false, reason: 'No more ads today' });
    expect(eco.adOffer('ladder', '1').ok).toBe(true); // the ladder is not part of the total
    advance(DAY_MS);
    eco.reportMatch(win('d10'));
    expect(eco.adOffer('double', 'd10').ok).toBe(true);
  });
```

- In the `Free Rewards ladder` describe added in Task 1, add:

```ts
  it('claim2x and bonusgems are no longer placements', () => {
    expect(isAdPlacement('claim2x')).toBe(false);
    expect(isAdPlacement('bonusgems')).toBe(false);
    expect(isAdPlacement('ladder')).toBe(true);
  });
```

  and change the file's import `import { ADS } from './ads';` to `import { ADS, isAdPlacement } from './ads';`.

`phaser-game/src/economy/remote.test.ts` (~line 225-229), replace

```ts
    // COLLECT NOW: both timed rewards at once
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(facade.claimTimedChest('twelve').ok).toBe(true);
    expect(prof.coins).toBe(250 + 100 + 600);
```

with

```ts
    // COLLECT NOW: the hourly reward
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(250 + 100);
```

`phaser-game/src/economy/protocol.test.ts`, replace the test `requestAdTicket opens a ticket; grantAdReward pays only when the ad was confirmed` with:

```ts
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
```

`phaser-game/src/native/adFlow.test.ts`: in the existing tests replace `runAdFlow('claim2x', 'hourly', d` with `runAdFlow('ladder', '1', d` (all occurrences), `d` coin amounts stay `100` (the stub grants are independent of the real rules), and replace `runAdFlow('bonusgems', 'twelve', d)` with `runAdFlow('ladder', '4', d)`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL (the 12-hour chest still works, `claim2x` is still a placement, protocol still accepts `twelve`).

- [ ] **Step 3: Remove the old engine pieces**

`phaser-game/src/economy/ads.ts`: set `AD_PLACEMENTS = ['double', 'skip', 'swap', 'ladder'] as const`; in `ADS` set `perDay: { double: 5, skip: 1, swap: 2, ladder: 8 } as Record<AdPlacement, number>,` and delete `claim2xCoins`, `bonusGems` and `claimWindowMs` (and the comment above `claimWindowMs`); delete the `used` field and its comment from `AdsState`; make `zeroCounts` return `{ double: 0, skip: 0, swap: 0, ladder: 0 }`; remove `used: ...` from `defaultAds` and from `migrateAds`.

`phaser-game/src/economy/economy.ts`:
- Delete `case 'claim2x': ...` and `case 'bonusgems': ...` from `adOffer`.
- In `adGrant` the chain must end as:

```ts
    if (placement === 'double') a.lastMatch!.used = true;
    else if (placement === 'skip') {
      const c = this.e.chests[Number(open.ref)]!;
      c.startedAt = now - CHESTS[c.tier].minutes * 60_000;
    } else if (placement === 'swap') this.doSwap(open.ref);
    else if (placement === 'ladder') {
      if (this.ladderState().step === 0) a.ladder = { windowStart: now, step: 0 }; // first claim of a new window
      a.ladder.step++;
      if (this.ladderRows()[Number(open.ref) - 1].kind === 'pack') {
        contents = this.rollChest('basic', this.tour.mult); // the Silver pack
        this.pay(contents);
      }
    }
```

- Replace `claimTimedChest` with:

```ts
  // ── timed chest (hourly) ────────────────────────────────────────────────
  claimTimedChest(kind: 'hourly'): Result<{ coins: number; gems: number }> {
    if (kind !== 'hourly') return { ok: false, reason: 'Unknown reward' };
    const p = this.prof;
    const now = this.now();
    if (p.lastHourlyClaim + ECONOMY.hourlyCooldownMs > now) return { ok: false, reason: 'Not ready yet' };
    p.coins += ECONOMY.hourlyCoins;
    p.lastHourlyClaim = now;
    this.commit();
    return { ok: true, coins: ECONOMY.hourlyCoins, gems: 0 };
  }
```

Keep `last12hClaim` in `EcoProfile` (line ~145) so saves and snapshots still load; nothing reads it.

`phaser-game/src/economy/remote.ts`: change `claimTimedChest(kind: 'hourly' | 'twelve')` to `claimTimedChest(kind: 'hourly')`.

`phaser-game/src/economy/protocol.ts`: replace `if (a.kind !== 'hourly' && a.kind !== 'twelve') throw new ArgError('bad kind');` with `if (a.kind !== 'hourly') throw new ArgError('bad kind');`.

`phaser-game/src/config.ts`: delete `twelveCoins: 600,`, `twelveGems: 5,` and `twelveCooldownMs: 12 * 60 * 60 * 1000,` from `ECONOMY`.

`phaser-game/src/state/save.ts`: replace lines 169-178 (`ChestKind`, `chestRemainingMs`, `canClaim`, `hasClaimableChest`) with:

```ts
export function chestRemainingMs(now = nowMs()): number {
  return Math.max(0, profile.lastHourlyClaim + ECONOMY.hourlyCooldownMs - now);
}

export const canClaim = () => chestRemainingMs() === 0;
export const hasClaimableChest = () => canClaim();
```

Then update the callers the compiler flags: in `modals.ts` use `canClaim()` and `chestRemainingMs()` (no argument) and drop the `ChestKind` import if it is still imported; in `MenuScene.ts` use `canClaim()`. Leave the `last12hClaim` field in `save.ts` (lines 27 and 78) and `snapshot.ts` untouched.

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run typecheck && npm test`
Expected: both pass. A failure in `remote.test.ts` about notices or rollback totals after the hourly claim means an assertion still counted the 600 coins; adjust the number to match (the hourly claim adds 100).

- [ ] **Step 5: Search for leftovers**

Run: `grep -rnE "claim2x|bonusgems|twelve|claimWindowMs|used\.(hourly|twelve)" src ../functions/src ../functions/test --include='*.ts'`
Expected: matches only in the two negative tests added above (`'twelve'` in `economy.test.ts` / `protocol.test.ts`, `claim2x`/`bonusgems` in `ads.test.ts`), in `last12hClaim`-named fields (`last12hClaim` contains `12h`, not `twelve`, so it will not match), and in `functions/test/ads.emulator.test.ts`, which Task 4 fixes.

- [ ] **Step 6: Re-check the popup in the browser**

Reload `?profile=fr1&fakeads=1`: the popup and the badge behave as in Task 2 Step 7, and a profile saved before this change still loads (open an existing `?profile=` slot that has `last12hClaim` set, and confirm no error in the console with `read_console_messages`).

- [ ] **Step 7: Commit**

```bash
git add phaser-game/src/economy phaser-game/src/state/save.ts phaser-game/src/config.ts phaser-game/src/ui/modals.ts phaser-game/src/scenes/MenuScene.ts phaser-game/src/native/adFlow.test.ts
git commit -m "Remove the free 12-hour chest and the claim2x and bonusgems ad bonuses

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Server test, docs and QA

**Files:**
- Modify: `functions/test/ads.emulator.test.ts`
- Modify: `phaser-game/docs/ECONOMY.md`, `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`, `Documentation/PROJECT_DOCUMENTATION.md`, `Documentation/QA_TEST_PLAN.md`, `Documentation/DECISIONS.md`

**Interfaces:**
- Consumes: Tasks 1 to 3 (placement `ladder`, refs `'1'` to `'4'`).

- [ ] **Step 1: Update the emulator test**

In `functions/test/ads.emulator.test.ts`:

Replace the first test with:

```ts
  it('a ticket is paid only after the callback recorded it, and only once', async () => {
    const t = await p.call('requestAdTicket', { placement: 'ladder', ref: '1' });
    expect(t.result).toMatchObject({ ok: true, live: false });
    const ticketId = t.result.ticketId as string;
    const before = (await p.call('load')).state.coins as number;
    // AdMob has not confirmed the ad yet: pending, nothing paid, and the state does not move.
    const early = await p.call('grantAdReward', { placement: 'ladder', ticketId });
    expect(early.result).toMatchObject({ ok: false, pending: true });
    expect(early.state.coins).toBe(before);
    // The callback (adReward) records the ad for this account.
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const paid = await p.call('grantAdReward', { placement: 'ladder', ticketId });
    expect(paid.result).toMatchObject({ ok: true, coins: 150 });
    expect(paid.state.coins).toBe(before + 150);
    // The ticket doc is consumed, so a replay pays nothing.
    expect(await exists(ticketId)).toBe(false);
    const again = await p.call('grantAdReward', { placement: 'ladder', ticketId });
    expect(again.result).toMatchObject({ ok: false });
    expect(again.state.coins).toBe(before + 150);
  });
```

Replace the third test (`a ticket recorded for one account is worthless to another`) with (row 2, because the first test already took row 1 on account `p`):

```ts
  it('a ticket recorded for one account is worthless to another', async () => {
    const t = await p.call('requestAdTicket', { placement: 'ladder', ref: '2' });
    expect(t.result.ok).toBe(true);
    const ticketId = t.result.ticketId as string;
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const stolen = await q.call('grantAdReward', { placement: 'ladder', ticketId });
    expect(stolen.result).toMatchObject({ ok: false, pending: true });
    // ...and the owner can still collect it.
    const mine = await p.call('grantAdReward', { placement: 'ladder', ticketId });
    expect(mine.result).toMatchObject({ ok: true, coins: 250 });
  });
```

Replace the last test with:

```ts
  it('a ticket request is refused when that row is not the next one', async () => {
    const r = await q.call('requestAdTicket', { placement: 'ladder', ref: '3' });
    expect(r.result).toMatchObject({ ok: false, reason: 'Collect the one before first' });
  });
```

Leave the `swap` test as it is (it does not use the removed placements).

- [ ] **Step 2: Run the emulator tests**

Run (from the repo root): `cd functions && npm run test:emulator`
Expected: all tests in `ads.emulator.test.ts` pass. This needs the Firebase emulators (Java and `firebase-tools`) installed. If it cannot run here, say so plainly in the final report and in the QA log; do not mark the server path verified.

- [ ] **Step 3: Update `ECONOMY.md`**

Edit `phaser-game/docs/ECONOMY.md` (read each spot before editing; find them with `grep -n "12-hour\|Hourly chest\|claim2x\|bonusgems\|Free coins on the home" phaser-game/docs/ECONOMY.md`):

- Coins table: delete the `| 12-hour chest | 600 | 12 h cooldown | coins_12h |` row. Add the row `| Free Rewards ladder | 150 / 250 (× tour) | 4 rewarded ads in order, 12 h window (§11.3) | — |`.
- Gems table: delete the `| 12-hour chest | 5 | 2/day | gems_12h |` row. Add `| Free Rewards ladder (row 4) | 5 | once per 12 h window | — |`.
- §9.1 "Timed chests": replace the body with:

```
Hourly: 100 coins, 60 minutes, no ad. The free 12-hour chest (600 coins + 5 gems) was removed on
2026-12-07 for the Free Rewards ad ladder (§11.3). The hourly timer is on server time (§13) so
changing the phone's clock can't refill it.
```

- §11.3 table: delete the `Hourly chest: "Claim 2×"` and `12-hour chest: "Bonus gems"` rows and add:

```
| Free Rewards ladder (row 1 150 coins, row 2 250 coins, row 3 a Silver pack that opens at once, row 4 5 gems; coins × tour) | Fixed amounts, in order | 8 (two 12-hour windows of 4) |
```

and replace the paragraph starting `At most **6 rewarded ads a day** in total.` with:

```
At most **6 rewarded ads a day** in total, **not counting the Free Rewards ladder**, which has its own
cap (4 per 12-hour window, 8 a day). The ladder starts again 12 hours after its first claim of a window.
```

  Also in the "Built 2026-12-07" paragraph replace the sentence about "The two chest bonuses are offered for 10 minutes after the chest was claimed (once per claim)" with "The Free Rewards ladder (`ladder`) replaced the two chest bonuses; its rows unlock in order." Design: add `docs/superpowers/specs/2026-12-07-free-rewards-design.md` to the design references.
- The Cricket League comparison row (`Free coins on the home screen`): in the "ours" column write `Hourly 100 coins + the four-row Free Rewards ad ladder (§9.1, §11.3)`.

- [ ] **Step 4: Update the other docs**

`phaser-game/docs/ONLINE_AND_ACCOUNTS.md`: run `grep -n -i "placement\|claim2x\|bonusgems\|1.y" phaser-game/docs/ONLINE_AND_ACCOUNTS.md`; in the "1.y Rewarded ads" section replace the placement list with `double`, `skip`, `swap`, `ladder`, state that `ladder` takes the row number (`"1"` to `"4"`) as `ref`, that row 3's grant reply carries `contents` (the Silver pack), and that `claimTimedChest` accepts only `hourly`. If the section lists the old placements nowhere, add one line under the section saying the above.

`Documentation/PROJECT_DOCUMENTATION.md` §3: in the row that starts `Settings page, Profile popup, Free coins popup (Cricket League-style)` replace the Free-coins wording with `Free Rewards popup (hourly timer button + four-row rewarded-ad ladder, Cricket League-style)` and keep the status 🟡. Append to that row's notes: `Redesigned 2026-12-07 and checked in the browser with fake ads; no real ad has been shown and the server path is covered by emulator tests only (<state what actually ran in Step 2>).` Also fix the `free rewa…` mention in the Economy row (line 65) if it still says free 12-hour chests.

`Documentation/QA_TEST_PLAN.md`:
- §10: replace case F1 (`Fresh save → FREE COINS → Collect now | +700 coins +5 gems once`) with `Fresh save → FREE REWARDS → COLLECT NOW | +100 coins once; the button turns into a COLLECT IN countdown`; replace F3 with `Hourly after 60 min | +100 coins`.
- §10: read the section, continue its numbering, and add P0/P1 cases (all type `B`/`E` as the neighbours use): ladder rows pay in order (150, 250, Silver pack reveal, 5 gems); a later row's button is grey and does nothing; "Collected" shows on claimed rows; footer "Resets in 11h 59m" after the first claim and "Watch an ad to start" before; after 12 hours the ladder starts at row 1; badge counts hourly plus the next ladder row (max 2) and drops the ladder part on the web build; ladder ads do not use up the 6-ad total; old save with a claimed 12-hour chest loads.
- §S (rewarded ads): delete S-22 and S-23; rewrite S-24 as `Watch ads until the caps bind | 6 ads a day in total (double 5, skip 1, swap 2), the ladder separate (8); nothing offered afterwards; back after UTC midnight`.
- §18 run log: add a row dated 2026-12-07 for this change with the cases actually run (the browser checks of Task 2 Step 7 and Task 3 Step 6, Smoke set), pass/fail counts, and what could not be verified (real ad, emulator if not run). Log any bug found in §17.

`Documentation/DECISIONS.md`: append a section at the end:

```
## Free Rewards: the 12-hour chest became an ad ladder, outside the 6-ad total

**Date:** 2026-12-07 (owner). Spec: `docs/superpowers/specs/2026-12-07-free-rewards-design.md`.

The Free Coins popup now copies Cricket League's Free Rewards: an hourly timer button and a four-row rewarded-ad ladder (150 coins, 250 coins, a Silver pack, 5 gems, rows in order, reset 12 hours after the first claim). The free 12-hour chest (600 coins + 5 gems) and the `claim2x` / `bonusgems` ad bonuses were removed.

**Why the ladder is outside the 6-ad daily total:** inside it, a player who also watched match-result ads would be cut off at row 3 or 4 and the ladder would look broken. It has its own cap (4 per window, 8 a day), so the 6 still limits every other placement. Revisit if ad fatigue or account-safety data says 14 ads a day is too many.

**Why the free 12-hour chest was dropped:** the owner chose the ladder to replace it; rewards stay opt-in and fixed (halal rule 2: the only random part is the Silver pack's contents, with published odds, and it is free).
```

- [ ] **Step 5: Run the whole suite and the definition of done**

Run: `npm run typecheck && npm test`
Expected: both pass. Then re-read the definition of done in `CLAUDE.md` §2 and confirm each box: tests, browser check described, QA Smoke set and touched P0/P1 cases run and logged, docs updated in this change, status wording honest.

- [ ] **Step 6: Commit**

```bash
git add functions/test/ads.emulator.test.ts phaser-game/docs Documentation/PROJECT_DOCUMENTATION.md Documentation/QA_TEST_PLAN.md Documentation/DECISIONS.md
git commit -m "Document the Free Rewards ladder and update the server tests

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

`Documentation/DECISIONS.md` and `Documentation/QA_TEST_PLAN.md` already have other uncommitted edits from earlier work on this branch. Before committing them, run `git diff Documentation/DECISIONS.md Documentation/QA_TEST_PLAN.md` and, if they contain changes unrelated to this feature, commit only your hunks with `git add -p`.
