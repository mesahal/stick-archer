# Shop Storefront + Chest-Skip Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the two-tab Shop with one scrolling storefront of known-contents items, and remove the gem chest skip, so nothing bought with money-derived gems ever opens an unseen random reward.

**Architecture:** The shared economy engine (`src/economy/economy.ts`) gets three new known-contents purchases (wild cards, coin packs, gear packs) exposed through `protocol.ts` (server `eco` function) and `remote.ts` (client facade). `ShopScene` becomes a single `makeScrollList` of section builders; a small `storeTile` wrapper around `shopTile` refuses a tile whose contents text is empty or contains "?".

**Tech Stack:** TypeScript, Phaser 3.90, Vitest, Vite. All commands run in `phaser-game/`.

## Global Constraints

- Halal rule 2 (ECONOMY.md §11.6): real money and gems never buy a chest or any random reward. Chests come only from play.
- Halal rule 1: every paid item lists its exact contents before the buyer pays. No "?" slots.
- Halal rule 4: "Save n%" is computed from real prices; no invented "was" prices, fake timers or false scarcity. A timer is shown only where it is real (Daily deals reset at 00:00 UTC).
- Real money buys gems only (DECISIONS "Real money buys gems and nothing else"). Coin bundles are priced in gems.
- Gear is sold for coins only (`DEALS.gear`, ECONOMY.md §9.2 slot 4).
- Wild cards: 10 / 10 / 5 cards for Common / Rare / Epic at 20 / 60 / 75 gems, once per rarity per UTC day.
- Coin packs: 10,000 / 50,000 / 150,000 coins for 100 / 500 / 1,500 gems (flat 100 coins per gem).
- Gameplay/economy rules that apply to local and online play live only in the shared engine, so both referees stay identical.
- Definition of done (CLAUDE.md §2): `npm run typecheck` and `npm test` pass, behaviour checked in the browser (`npm run dev`, `?profile=<name>`), docs updated in the same change, status reported honestly.
- Commits end with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

## Deviations from the spec (and why)

- **`buyCoinPack(i)` is a new method; `buyCoinBundle` is unchanged.** The daily slot-1 bundle keeps its once-a-day `sold[0]` flag; the shop's Coins section is unlimited. (Spec §4.2 said "takes a size"; this is the clean reading.)
- **Daily deals has no "Free coins" tile.** No such action exists (the hourly chest already pays free coins). The section is the existing four slots, the Refresh button, and a disabled "Watch ad" button.
- **A purchase restarts the scene and restores the scroll offset** instead of patching the tile in place. Same visible result, same pattern as today's `restartWithToast`.

## File Structure

| File | Responsibility |
|---|---|
| `src/economy/data.ts` | `DEALS` gains `wildCards`, `coinPacks`; new `WILD_RARITIES`; `SKIP_MINUTES_PER_GEM` removed |
| `src/economy/economy.ts` | `deals.wild` state + migration; `buyWildCard`, `buyCoinPack`, `buyGearPack`; `skipChest`/`skipCost` removed |
| `src/economy/protocol.ts` | New actions; `skipChest` removed |
| `src/economy/remote.ts` | Facade wrappers for the new actions; `skipChest`/`skipCost` removed |
| `src/native/events.ts` | Analytics for the new actions; `skipChest` case removed |
| `src/economy/storeRules.ts` (new) | Pure `assertKnownContents()` |
| `src/ui/storeTile.ts` (new) | `storeTile()` = `shopTile` + contents check |
| `src/ui/scrollList.ts` | `ScrollList.offset()` getter |
| `src/ui/chests.ts` | Gem "OPEN NOW" button and "Open N" bar label removed |
| `src/scenes/ShopScene.ts` | Rewritten as the scrolling storefront |
| Docs | ECONOMY.md, DECISIONS.md, PROJECT_DOCUMENTATION.md, QA_TEST_PLAN.md, spec |

---

### Task 1: Remove the gem chest skip

**Files:**
- Modify: `src/economy/economy.ts` (remove `skipCost`, `skipChest`, the `SKIP_MINUTES_PER_GEM` import at line 43)
- Modify: `src/economy/data.ts:226` (remove `SKIP_MINUTES_PER_GEM`)
- Modify: `src/economy/protocol.ts` (lines 14, 44, 324)
- Modify: `src/economy/remote.ts` (lines 182, 281)
- Modify: `src/native/events.ts:42-43`
- Modify: `src/ui/chests.ts` (the popup action ~L146-175, the card bar ~L336-345)
- Modify: `src/economy/economy.test.ts:194-199`
- Test: `src/economy/protocol.test.ts`

**Interfaces:**
- Produces: `Economy`/`EconomyFacade` no longer have `skipChest`/`skipCost`; `runAction` throws `ArgError('unknown action skipChest')`.

- [ ] **Step 1: Write the failing tests**

In `src/economy/protocol.test.ts`, add inside `describe('runAction (server economy)', ...)`:

```ts
  it('a gem chest skip no longer exists (halal rule 2)', () => {
    const s = run(null, 'load').state;
    expect(() => run(s, 'skipChest', { i: 0 })).toThrow(ArgError);
  });
```

In `src/economy/economy.test.ts`, replace the block at lines 194-199:

```ts
    const cost = eco.skipCost(1);
    expect(cost).toBe(Math.ceil(CHESTS[prof.eco.chests[1]!.tier].minutes / 10));
    expect(eco.skipChest(1).ok).toBe(false);
    prof.gems = cost;
    expect(eco.skipChest(1).ok).toBe(true);
    expect(prof.gems).toBe(0);
```

with:

```ts
    // Gems can't skip a chest's timer (halal rule 2): the only ways in are waiting or, later, an ad.
    expect((eco as unknown as Record<string, unknown>).skipChest).toBeUndefined();
    expect((eco as unknown as Record<string, unknown>).skipCost).toBeUndefined();
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/economy/protocol.test.ts src/economy/economy.test.ts`
Expected: FAIL — the protocol test does not throw (skipChest still handled), the economy test finds `skipChest` defined.

- [ ] **Step 3: Remove the engine, protocol, facade and analytics code**

`src/economy/economy.ts`: delete `SKIP_MINUTES_PER_GEM,` from the import list (line 43), and delete these two methods (lines 623-634):

```ts
  skipCost(i: number): number {
    return Math.ceil(this.chestRemainingMs(i) / 60_000 / SKIP_MINUTES_PER_GEM);
  }

  skipChest(i: number): Result<{ contents: ChestContents }> {
    const c = this.e.chests[i];
    if (!c) return { ok: false, reason: 'Empty slot' };
    const cost = this.skipCost(i);
    if (this.prof.gems < cost) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= cost;
    return this.grantChest(i);
  }
```

`src/economy/data.ts`: delete the line `export const SKIP_MINUTES_PER_GEM = 10;` (line 226).

`src/economy/protocol.ts`:
- line 14: change `'openChest' | 'skipChest' | 'rerollChallenge'` to `'openChest' | 'rerollChallenge'`
- line 44: remove `'skipChest', ` from the `RANDOM_ACTIONS` set
- line 324: delete `case 'skipChest': result = eco.skipChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;`

`src/economy/remote.ts`: delete line 182 (`skipCost(i: number) { ... }`) and line 281 (`skipChest(i: number) { ... }`).

`src/native/events.ts`: delete these two lines (42-43):

```ts
    case 'skipChest':
      return [{ name: 'chest_skipped', params: { method: 'gems' } }];
```

- [ ] **Step 4: Replace the chest popup's gem button**

In `src/ui/chests.ts`, replace the whole `else { ... }` branch of the popup (the `makeButton(... 'OPEN NOW' ...)` block through the `m.root.once(... DESTROY ...)` line, ~L146-175) with a disabled ad button and the countdown:

```ts
  } else {
    // No gem skip (halal rule 2). A rewarded ad will speed this up once ads exist (ECONOMY.md §11.3).
    const speed = makeButton(scene, 0, btnY, 380, 110, 'WATCH AD', () => toast(scene, 'Speed-up ads are coming soon'), { skin: 'primary', size: 34 });
    speed.setEnabled(false);
    c.add(speed);
    const tick = () =>
      note.setText(state === 'waiting' ? 'Another chest is unlocking — this one waits its turn' : `Opens in ${formatCountdown(economy.chestRemainingMs(i))}`);
    tick();
    const ev = scene.time.addEvent({ delay: 1000, loop: true, callback: tick });
    m.root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
  }
```

Then fix the now-unused names: run `npx tsc --noEmit` and remove any unused variable it reports in that function (likely `opening`, `revealing` if no longer set, and unused imports such as `showChestReveal` if only used here — check each with `grep -n` before deleting; `openChest` for a *ready* chest still uses them, so keep whatever that path needs).

In the same file, in the chest-card `tick` (~L336-345) replace:

```ts
      } else if (st === 'unlocking') {
        timer.setText(formatCountdown(economy.chestRemainingMs(i))).setColor(CSS.white);
        action.setText(`Open ${economy.skipCost(i)}`);
      } else {
        timer.setText(unlockTime(CHESTS[slot.tier].minutes)).setColor(CSS.white);
        action.setText(others ? `Open ${economy.skipCost(i)}` : 'Unlock');
      }
      const showClock = st !== 'ready';
      const showGem = st === 'unlocking' || (st === 'waiting' && others);
```

with:

```ts
      } else if (st === 'unlocking') {
        timer.setText(formatCountdown(economy.chestRemainingMs(i))).setColor(CSS.white);
        action.setText('Unlocking…');
      } else {
        timer.setText(unlockTime(CHESTS[slot.tier].minutes)).setColor(CSS.white);
        action.setText(others ? 'Waiting…' : 'Unlock');
      }
      const showClock = st !== 'ready';
      const showGem = false; // no chest action costs gems any more
```

- [ ] **Step 5: Typecheck and run the full tests**

Run: `npm run typecheck && npm test`
Expected: PASS, no unused-symbol errors. If `tsc` reports a leftover reference to `skipChest`/`skipCost`/`SKIP_MINUTES_PER_GEM`, remove it.

- [ ] **Step 6: Commit**

```bash
git add src/economy src/native/events.ts src/ui/chests.ts
git commit -m "Remove the gem chest skip (halal rule 2)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Engine — wild cards, coin packs, gear packs

**Files:**
- Modify: `src/economy/data.ts` (the `DEALS` object, ~L229-238)
- Modify: `src/economy/economy.ts` (`EcoState.deals` type L91, `defaultEco` L195, `migrateEco` L215-217, `ensureDaily` L818, `refreshDeals` L935, new methods after `buyGearDeal`)
- Test: `src/economy/economy.test.ts`

**Interfaces:**
- Produces (data.ts):
  - `export const WILD_RARITIES = ['common', 'rare', 'epic'] as const;`
  - `export type WildRarity = (typeof WILD_RARITIES)[number];`
  - `DEALS.wildCards: Record<WildRarity, { cards: number; gems: number }>`
  - `DEALS.coinPacks: { coins: number; gems: number }[]`
- Produces (Economy):
  - `buyWildCard(rarity: WildRarity, id: ArcherId): Result<{ cards: number }>`
  - `buyCoinPack(i: number): Result<{ coins: number }>`
  - `buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId): Result<{ uses: number }>`
  - `EcoState.deals.wild: [boolean, boolean, boolean]` (index = position in `WILD_RARITIES`)

- [ ] **Step 1: Write the failing tests**

Append to `src/economy/economy.test.ts`:

```ts
describe('shop storefront purchases (all known contents)', () => {
  it('a wild card gives its fixed cards to an archer of that rarity, once a day per rarity', () => {
    const { prof, eco, advance } = setup();
    prof.gems = 59;
    expect(eco.buyWildCard('rare', 'ranger').ok).toBe(false); // 60 gems
    prof.gems = 200;
    expect(eco.buyWildCard('rare', 'ranger')).toEqual({ ok: true, cards: 10 });
    expect(prof.gems).toBe(140);
    expect(prof.eco.archers.ranger.cards).toBe(10);
    expect(eco.buyWildCard('rare', 'hunter').ok).toBe(false); // already bought Rare today
    expect(eco.buyWildCard('epic', 'shadow')).toEqual({ ok: true, cards: 5 }); // 75 gems
    expect(prof.gems).toBe(65);
    advance(DAY_MS);
    expect(eco.buyWildCard('rare', 'hunter').ok).toBe(true);
  });

  it('a wild card only fits an archer of its own rarity', () => {
    const { prof, eco } = setup();
    prof.gems = 500;
    expect(eco.buyWildCard('epic', 'ranger').ok).toBe(false);
    expect(eco.buyWildCard('common', 'phoenix').ok).toBe(false);
    expect(prof.gems).toBe(500);
  });

  it('a paid refresh keeps the wild-card limits', () => {
    const { prof, eco } = setup();
    prof.gems = 500;
    eco.buyWildCard('rare', 'ranger');
    expect(eco.refreshDeals().ok).toBe(true);
    expect(eco.buyWildCard('rare', 'ranger').ok).toBe(false);
  });

  it('every wild rarity has an archer to receive it', () => {
    for (const r of WILD_RARITIES) expect(Object.values(ARCHERS).some((a) => a.rarity === r)).toBe(true);
  });

  it('coin packs sell fixed coins for gems at a flat rate, no daily limit', () => {
    const { prof, eco } = setup();
    expect(DEALS.coinPacks.map((p) => p.coins / p.gems)).toEqual([100, 100, 100]);
    prof.gems = 99;
    expect(eco.buyCoinPack(0).ok).toBe(false);
    prof.gems = 100 + 500 + 1500;
    expect(eco.buyCoinPack(0)).toEqual({ ok: true, coins: 10_000 });
    expect(eco.buyCoinPack(1)).toEqual({ ok: true, coins: 50_000 });
    expect(eco.buyCoinPack(2)).toEqual({ ok: true, coins: 150_000 });
    expect(eco.buyCoinPack(2).ok).toBe(false); // out of gems, not out of stock
    expect(prof.gems).toBe(0);
    expect(prof.coins).toBe(210_000);
    expect(eco.buyCoinPack(3).ok).toBe(false);
    expect(prof.eco.deals.sold[0]).toBe(false); // the daily slot-1 deal is untouched
  });

  it('gear packs sell a chosen bow or arrow for coins, no daily limit, never the Starter gear', () => {
    const { prof, eco } = setup();
    prof.coins = 599;
    expect(eco.buyGearPack('bow', 'oak').ok).toBe(false); // Common: 5 uses for 600
    prof.coins = 600 + 1500;
    expect(eco.buyGearPack('bow', 'oak')).toEqual({ ok: true, uses: 5 });
    expect(eco.bowCount('oak')).toBe(5);
    expect(eco.buyGearPack('arrow', 'steel')).toEqual({ ok: true, uses: 3 }); // Rare: 3 uses for 1,500
    expect(eco.arrowCount('steel')).toBe(3);
    expect(prof.coins).toBe(0);
    prof.coins = 1e6;
    expect(eco.buyGearPack('bow', 'training').ok).toBe(false);
    expect(eco.buyGearPack('arrow', 'wooden').ok).toBe(false);
    expect(eco.buyGearPack('bow', 'oak').ok).toBe(true); // no daily cap
  });

  it('an old save without wild-card flags gets all three unset', () => {
    const old = { ...defaultEco(), deals: { sold: [true, false, true, false], refreshes: 0, gemArcher: 'ranger', gear: { kind: 'bow', id: 'oak' } } } as unknown as Parameters<typeof migrateEco>[0];
    expect(migrateEco(old, false).deals.wild).toEqual([false, false, false]);
  });
});
```

Update the import line at the top of the same file:

```ts
import { ARCHERS, CHESTS, DEALS, matchCoins, SMASH, MAX_ARCHER_LEVEL, upgradeCards, upgradeCoins, WILD_RARITIES } from './data';
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/economy/economy.test.ts -t "storefront"`
Expected: FAIL — `buyWildCard is not a function` (and `DEALS.coinPacks` undefined).

- [ ] **Step 3: Add the data**

In `src/economy/data.ts`, before `export const DEALS = {` add:

```ts
/** Rarities a Wild Card can be bought for (ECONOMY.md §9.8); index = its flag in `deals.wild`. */
export const WILD_RARITIES = ['common', 'rare', 'epic'] as const;
export type WildRarity = (typeof WILD_RARITIES)[number];
```

and inside `DEALS` (after `refreshGems: 20,`) add:

```ts
  /** Shop wild cards: fixed cards for an archer of that rarity you pick, once per rarity per day. */
  wildCards: { common: { cards: 10, gems: 20 }, rare: { cards: 10, gems: 60 }, epic: { cards: 5, gems: 75 } } as Record<WildRarity, { cards: number; gems: number }>,
  /** Shop coin packs, gems → coins at a flat 100 coins per gem; no daily limit. */
  coinPacks: [{ coins: 10_000, gems: 100 }, { coins: 50_000, gems: 500 }, { coins: 150_000, gems: 1500 }] as { coins: number; gems: number }[],
```

- [ ] **Step 4: Add the state, migration and methods**

In `src/economy/economy.ts`:

Add `WILD_RARITIES, WildRarity` to the existing import from `./data`.

Change the type at line 91 to:

```ts
  deals: { sold: [boolean, boolean, boolean, boolean]; refreshes: number; gemArcher: ArcherId; gear: GearItemRef; wild: [boolean, boolean, boolean] };
```

`defaultEco` (line 195):

```ts
    deals: { sold: [false, false, false, false], refreshes: 0, gemArcher: 'ranger', gear: { kind: 'bow', id: 'oak' }, wild: [false, false, false] },
```

`migrateEco`: after the `e.deals.sold = ...` line (216) add:

```ts
  e.deals.wild = [0, 1, 2].map((i) => !!e.deals.wild?.[i]) as EcoState['deals']['wild'];
```

`ensureDaily` (line 818):

```ts
      e.deals = { sold: [false, false, false, false], refreshes: 0, gemArcher: this.rollGemArcher(day, 0), gear: this.rollGearDeal(day, 0), wild: [false, false, false] };
```

`refreshDeals` (line 935) — keep the wild flags:

```ts
    this.e.deals = { sold: [false, false, false, false], refreshes: n, gemArcher: this.rollGemArcher(this.e.day, n, this.e.deals.gemArcher), gear: this.rollGearDeal(this.e.day, n), wild: this.e.deals.wild };
```

Add after `buyGearDeal()`:

```ts
  /** Shop wild card: fixed cards for an archer of the card's own rarity, once per rarity per day. */
  buyWildCard(rarity: WildRarity, id: ArcherId): Result<{ cards: number }> {
    this.ensureDaily();
    const slot = WILD_RARITIES.indexOf(rarity);
    if (slot < 0) return { ok: false, reason: 'Unknown wild card' };
    if (ARCHERS[id].rarity !== rarity) return { ok: false, reason: `Pick a ${rarity} archer` };
    if (this.e.deals.wild[slot]) return { ok: false, reason: 'Sold out today' };
    const { cards, gems } = DEALS.wildCards[rarity];
    if (this.prof.gems < gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= gems;
    this.addCards(id, cards);
    this.e.deals.wild[slot] = true;
    this.commit();
    return { ok: true, cards };
  }

  /** Shop coin pack i: fixed coins for gems; unlimited. */
  buyCoinPack(i: number): Result<{ coins: number }> {
    const p = DEALS.coinPacks[i];
    if (!p) return { ok: false, reason: 'Unknown pack' };
    if (this.prof.gems < p.gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= p.gems;
    this.prof.coins += p.coins;
    this.commit();
    return { ok: true, coins: p.coins };
  }

  /** Shop gear pack: uses of a chosen bow or arrow for coins (prices: DEALS.gear); unlimited, never Starter gear. */
  buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId): Result<{ uses: number }> {
    const rarity = kind === 'bow' ? BOWS[id as BowId]?.rarity : ARROWS[id as ArrowId]?.rarity;
    const offer = rarity && rarity !== 'starter' ? DEALS.gear[rarity as Rarity] : undefined;
    if (!offer) return { ok: false, reason: 'Not for sale' };
    const [uses, coins] = offer;
    if (this.prof.coins < coins) return { ok: false, reason: 'Not enough coins' };
    this.prof.coins -= coins;
    this.addGear(kind === 'bow' ? { kind: 'bow', id: id as BowId, n: uses } : { kind: 'arrow', id: id as ArrowId, n: uses });
    this.commit();
    return { ok: true, uses };
  }
```

If `tsc` says `Rarity`, `BowId` or `ArrowId` are not imported in this file, add them to the `./data` import (they are exported there; `BOWS`/`ARROWS` are already imported).

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/economy/economy.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/economy/data.ts src/economy/economy.ts src/economy/economy.test.ts
git commit -m "Add wild-card, coin-pack and gear-pack purchases to the economy engine

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Server protocol, client facade and analytics

**Files:**
- Modify: `src/economy/protocol.ts` (action union L12-16, switch near L325-328)
- Modify: `src/economy/remote.ts` (after L202)
- Modify: `src/native/events.ts` (~L44-47)
- Test: `src/economy/protocol.test.ts`

**Interfaces:**
- Consumes: `Economy.buyWildCard / buyCoinPack / buyGearPack` from Task 2; `isBowId`, `isArrowId`, `WILD_RARITIES` from `data.ts`.
- Produces (EconomyFacade): `buyWildCard(rarity: WildRarity, id: ArcherId)`, `buyCoinPack(i: number)`, `buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId)`.

- [ ] **Step 1: Write the failing tests**

Add to `src/economy/protocol.test.ts` inside the main `describe`:

```ts
  it('the shop purchases run on the server and refuse bad arguments', () => {
    const s = run(null, 'load').state;
    s.gems = 1000;
    s.coins = 5000;
    const wild = run(s, 'buyWildCard', { rarity: 'rare', id: 'ranger' });
    expect(wild.result).toMatchObject({ ok: true, cards: 10 });
    expect(wild.state.gems).toBe(940);
    const pack = run(wild.state, 'buyCoinPack', { i: 0 });
    expect(pack.result).toMatchObject({ ok: true, coins: 10_000 });
    expect(pack.state.coins).toBe(15_000);
    const gear = run(pack.state, 'buyGearPack', { kind: 'bow', id: 'oak' });
    expect(gear.result).toMatchObject({ ok: true, uses: 5 });
    expect(gear.state.coins).toBe(14_400);
    expect(() => run(s, 'buyWildCard', { rarity: 'legendary', id: 'phoenix' })).toThrow(ArgError);
    expect(() => run(s, 'buyCoinPack', { i: 99 })).toThrow(ArgError);
    expect(() => run(s, 'buyGearPack', { kind: 'bow', id: 'nope' })).toThrow(ArgError);
  });
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/economy/protocol.test.ts -t "shop purchases"`
Expected: FAIL — `unknown action buyWildCard`.

- [ ] **Step 3: Wire the protocol**

`src/economy/protocol.ts`:

Change the import on line 2 to also bring `isArrowId`, `isBowId` (already imported), `WILD_RARITIES` and `DEALS`:

```ts
import { ARCHER_IDS, ArcherId, CHEST_SLOTS, DEALS, isArrowId, isBowId, TOURS, WILD_RARITIES } from './data';
```

In the `EcoAction` union change the `buyGearDeal` line to:

```ts
  | 'equipBow' | 'equipArrow' | 'buyGearDeal'
  /** Shop storefront: wild cards, coin packs, gear packs (known contents; docs/ECONOMY.md §9.8). */
  | 'buyWildCard' | 'buyCoinPack' | 'buyGearPack'
```

Add cases after `case 'buyGearDeal': ...`:

```ts
    case 'buyWildCard': {
      const rarity = WILD_RARITIES.find((r) => r === a.rarity);
      if (!rarity) throw new ArgError('bad rarity');
      result = eco.buyWildCard(rarity, archer(a.id));
      break;
    }
    case 'buyCoinPack': result = eco.buyCoinPack(int(a.i, 0, DEALS.coinPacks.length - 1, 'pack')); break;
    case 'buyGearPack': {
      if (a.kind === 'bow' && isBowId(a.id)) result = eco.buyGearPack('bow', a.id);
      else if (a.kind === 'arrow' && isArrowId(a.id)) result = eco.buyGearPack('arrow', a.id);
      else throw new ArgError('bad gear');
      break;
    }
```

`src/economy/remote.ts`: add after the `buyGearDeal()` line (import `WildRarity` from `./data` beside the existing data imports):

```ts
  buyWildCard(rarity: WildRarity, id: ArcherId) { return this.det(() => this.engine.buyWildCard(rarity, id), { action: 'buyWildCard', args: { rarity, id } }); }
  buyCoinPack(i: number) { return this.det(() => this.engine.buyCoinPack(i), { action: 'buyCoinPack', args: { i } }); }
  buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId) { return this.det(() => this.engine.buyGearPack(kind, id), { action: 'buyGearPack', args: { kind, id } }); }
```

`src/native/events.ts`: extend the `deal_purchased` case:

```ts
    case 'buyCoinBundle':
    case 'buyPickCards':
    case 'buyGemCards':
    case 'buyWildCard':
    case 'buyCoinPack':
    case 'buyGearPack':
      return [{ name: 'deal_purchased', params: { deal: req.action } }];
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npm run typecheck && npm test`
Expected: PASS. (`economy` in `src/economy/index.ts` is an `EconomyFacade`, so the scene sees the new methods with no further wiring.)

- [ ] **Step 5: Commit**

```bash
git add src/economy/protocol.ts src/economy/remote.ts src/economy/protocol.test.ts src/native/events.ts
git commit -m "Wire wild-card, coin-pack and gear-pack purchases through the server protocol

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Storefront scene

**Files:**
- Create: `src/economy/storeRules.ts`
- Create: `src/economy/storeRules.test.ts`
- Create: `src/ui/storeTile.ts`
- Modify: `src/ui/scrollList.ts` (add `offset()`)
- Rewrite: `src/scenes/ShopScene.ts`

**Interfaces:**
- Produces: `assertKnownContents(contents: string): string` (returns it, or throws); `storeTile(scene, x, y, w, h, spec: StoreTileSpec): Phaser.GameObjects.Container` where `StoreTileSpec = Omit<ShopTileSpec, 'amount'> & { contents: string }` (shown in the tile's amount line).
- Consumes: `economy.buyWildCard / buyCoinPack / buyGearPack / buyCoinBundle / buyPickCards / buyGemCards / buyGearDeal / refreshDeals` and `ScrollList.offset()`.

- [ ] **Step 1: Write the failing test for the contents rule**

Create `src/economy/storeRules.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { assertKnownContents } from './storeRules';

describe('store contents rule (halal rule 1)', () => {
  it('accepts a plain list of what you get', () => {
    expect(assertKnownContents('300 gems · 5,000 coins')).toBe('300 gems · 5,000 coins');
  });
  it('refuses empty contents', () => {
    expect(() => assertKnownContents('')).toThrow();
    expect(() => assertKnownContents('   ')).toThrow();
  });
  it('refuses mystery contents', () => {
    expect(() => assertKnownContents('x2 ? cards')).toThrow();
    expect(() => assertKnownContents('Random reward')).toThrow();
    expect(() => assertKnownContents('Mystery pack')).toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/economy/storeRules.test.ts`
Expected: FAIL — cannot find module `./storeRules`.

- [ ] **Step 3: Implement the rule, the tile wrapper and the scroll getter**

Create `src/economy/storeRules.ts`:

```ts
/**
 * Halal rule 1 (ECONOMY.md §11.6): every paid item states exactly what the buyer gets, and
 * nothing in the shop is a mystery or a random reward. Returns the text so it can wrap a value.
 */
export function assertKnownContents(contents: string): string {
  if (!contents.trim()) throw new Error('A store tile must state its contents');
  if (/[?]|random|mystery|chance|lucky/i.test(contents)) throw new Error(`A store tile cannot sell unknown contents: "${contents}"`);
  return contents;
}
```

Create `src/ui/storeTile.ts`:

```ts
import Phaser from 'phaser';
import { assertKnownContents } from '../economy/storeRules';
import { ShopTileSpec, shopTile } from './widgets';

/** A shop tile that must state its contents (shown under the title) and a price. */
export type StoreTileSpec = Omit<ShopTileSpec, 'amount'> & { contents: string };

export function storeTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, s: StoreTileSpec) {
  const { contents, ...rest } = s;
  return shopTile(scene, x, y, w, h, { ...rest, amount: assertKnownContents(contents) });
}
```

In `src/ui/scrollList.ts` add to the `ScrollList` interface:

```ts
  /** Current scroll offset in px, so a scene can restore it after a rebuild. */
  offset(): number;
```

and to the returned object (after `scrollTo`):

```ts
    offset: () => offset,
```

- [ ] **Step 4: Run the rule tests**

Run: `npx vitest run src/economy/storeRules.test.ts`
Expected: PASS.

- [ ] **Step 5: Rewrite the scene**

Replace the whole of `src/scenes/ShopScene.ts` with part 1 followed by part 2 below.

Part 1 — imports, constants, class head and helpers:

```ts
import Phaser from 'phaser';
import { GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHER_IDS, ARCHERS, ARROW_IDS, ARROWS, BOW_IDS, BOWS, DEALS, RARITY_STYLE, WILD_RARITIES, WildRarity } from '../economy/data';
import { formatNumber, profile } from '../state/save';
import { buildShell, NAV_H, untilUtcMidnight } from '../ui/shell';
import { pinToEdge, screenEdges } from '../ui/view';
import { makeScrollList, ScrollList } from '../ui/scrollList';
import { addPanel } from '../ui/paint';
import { bodyText, CSS, gameLabel, INSET, RARITY_FRAME } from '../ui/theme';
import { gearArt, gearDef, gearEffects, gearFrame, GearItem } from '../ui/gear';
import { storeTile } from '../ui/storeTile';
import { archerAvatar, makeButton, makeModal, queueToast, toast } from '../ui/widgets';

/** Gem packs (ECONOMY.md §11.2) — real purchases need Google Play, so they're shown, not sold. */
const GEM_PACKS: [string, number, string][] = [
  ['HANDFUL', 80, '$0.99'],
  ['POUCH', 250, '$2.99'],
  ['BAG', 500, '$4.99'],
  ['CHEST', 1200, '$9.99'],
  ['CRATE', 2500, '$19.99'],
  ['VAULT', 6500, '$49.99'],
];

/** "+n%" more gems per dollar than the Handful pack; null when under 5%. */
function gemBonus(gems: number, price: string): string | null {
  const base = 80 / 0.99;
  const pct = Math.round((gems / Number(price.slice(1)) / base - 1) * 100);
  return pct >= 5 ? `+${pct}%` : null;
}

const LIST_X = 150;
const LIST_W = GAME_W - 300;
/** Column centres for rows of 4 and of 3 tiles. */
const X4 = [GAME_W / 2 - 660, GAME_W / 2 - 220, GAME_W / 2 + 220, GAME_W / 2 + 660];
const X3 = [GAME_W / 2 - 520, GAME_W / 2, GAME_W / 2 + 520];
const SOON = 'Purchases come with the Google Play release';

/**
 * SHOP: one scrolling storefront (docs/superpowers/specs/2026-12-07-shop-storefront-design.md).
 * Every tile states what it gives; nothing here sells a chest or a random reward (ECONOMY.md §11.6).
 */
export class ShopScene extends Phaser.Scene {
  private list!: ScrollList;

  constructor() {
    super('Shop');
  }

  create(data?: { scroll?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Shop');
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'SHOP', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const top = 170;
    this.list = makeScrollList(this, LIST_X, top, LIST_W, screenEdges(this).bottom - NAV_H - 20 - top);
    let y = top + 50;
    y = this.featured(y);
    y = this.dailyDeals(y);
    y = this.wildCards(y);
    y = this.gear(y);
    y = this.gems(y);
    y = this.coins(y);
    this.list.setContentHeight(y - top + 20);
    this.list.scrollTo(data?.scroll ?? 0);
  }

  // ── helpers ───────────────────────────────────────────────────────────
  private put<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.list.content.add(o);
    return o;
  }

  /** A section header band; returns the y to start the section's tiles at. */
  private band(y: number, label: string, timer = false): number {
    this.put(addPanel(this, GAME_W / 2, y, LIST_W, 64, INSET));
    this.put(this.add.text(LIST_X + 40, y, label, gameLabel(30, CSS.white)).setOrigin(0, 0.5));
    if (timer) {
      // Real timer: deals reset at 00:00 UTC.
      const t = this.put(this.add.text(LIST_X + LIST_W - 40, y, '', bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5));
      const tick = () => t.setText(`New deals in ${untilUtcMidnight()}`);
      tick();
      this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    }
    return y + 40;
  }

  /** Restart the scene (so every balance and SOLD mark redraws), keeping the scroll position. */
  private after(text: string) {
    queueToast(this, text, CSS.gold);
    this.scene.restart({ scroll: this.list.offset() });
  }

  private buy(fn: () => { ok: boolean; reason?: string }, text: string) {
    return () => {
      const r = fn();
      if (!r.ok) return toast(this, r.reason ?? 'Not possible', CSS.danger);
      Sfx.coins();
      this.after(text);
    };
  }

```

Part 2 — continue the same class directly after `buy()` (do not close the class after part 1):

```ts
  // ── 1. Featured (real-money offers: placeholders until Play Billing, piece #2) ──
  private featured(y: number): number {
    y = this.band(y, 'FEATURED');
    const cy = y + 190;
    const soon = () => toast(this, SOON);
    this.put(storeTile(this, GAME_W / 2 - 260, cy, 480, 340, {
      title: 'STARTER BUNDLE',
      contents: '300 gems · 5,000 coins · 50 cards',
      art: (c) => c.add(this.add.image(0, 20, 'gem').fitSize(120)),
      price: '$2.99',
      onBuy: soon,
    }));
    this.put(storeTile(this, GAME_W / 2 + 260, cy, 480, 340, {
      title: "ARCHER'S CACHE",
      contents: '500 gems · 40 cards · 5,000 coins',
      art: (c) => c.add(this.add.image(0, 20, 'coin').fitSize(120)),
      price: '$9.99',
      onBuy: soon,
    }));
    return cy + 190;
  }

  // ── 2. Daily deals (existing four slots; ECONOMY.md §9.2) ──
  private dailyDeals(y: number): number {
    y = this.band(y, 'DAILY DEALS', true);
    const cy = y + 250;
    const sold = profile.eco.deals.sold;
    const W = 420;
    const H = 500;

    this.put(storeTile(this, X4[0], cy, W, H, {
      title: 'COIN BUNDLE',
      contents: `${formatNumber(DEALS.coinBundle.coins)} coins`,
      art: (c) => c.add(this.add.image(0, 10, 'coin').fitSize(180)),
      price: `${DEALS.coinBundle.gems}`,
      priceIcon: 'gem',
      onBuy: this.buy(() => economy.buyCoinBundle(), 'Purchased!'),
      sold: sold[0],
    }));

    this.put(storeTile(this, X4[1], cy, W, H, {
      title: 'CARDS — YOU CHOOSE',
      contents: 'Cards for any archer',
      art: (c) => {
        c.add(this.add.image(0, -10, 'star').fitSize(150));
        c.add(this.add.text(0, 100, 'Common 20 · Rare 6 · Epic 3 · Legendary 1', bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: 'CHOOSE',
      priceIcon: 'star',
      onBuy: () => this.pickArcher(),
      sold: sold[1],
    }));

    const g = economy.gemDeal();
    const rs = RARITY_STYLE[ARCHERS[g.id].rarity];
    this.put(storeTile(this, X4[2], cy, W, H, {
      title: `${rs.label} CARDS`,
      titleTag: RARITY_FRAME[ARCHERS[g.id].rarity],
      contents: `+${g.cards} ${ARCHERS[g.id].name} cards`,
      art: (c) => {
        c.add(this.add.circle(0, 20, 96, rs.color));
        c.add(archerAvatar(this, 0, 20, g.id, 170));
      },
      price: `${g.gems}`,
      priceIcon: 'gem',
      onBuy: this.buy(() => economy.buyGemCards(), 'Purchased!'),
      sold: sold[2],
    }));

    const gd = economy.gearDeal();
    const item: GearItem = gd.kind === 'bow' ? { kind: 'bow', id: gd.id } : { kind: 'arrow', id: gd.id };
    const gdef = gearDef(item);
    this.put(storeTile(this, X4[3], cy, W, H, {
      title: gd.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
      titleTag: gearFrame(gdef.rarity),
      contents: `${gdef.name.replace(/ (BOW|ARROW)$/, '')} x${gd.uses}`,
      art: (c) => {
        c.add(gearArt(this, item, 0, 10, 180));
        c.add(this.add.text(0, 120, gearEffects(item).map((e) => `${e.label.toLowerCase()} ${e.value}`).join('  ·  '), bodyText(18, CSS.white, 800)).setOrigin(0.5));
      },
      price: formatNumber(gd.coins),
      priceIcon: 'coin',
      onBuy: this.buy(() => economy.buyGearDeal(), 'Purchased!'),
      sold: sold[3],
    }));

    const by = cy + H / 2 + 60;
    const refresh = makeButton(this, GAME_W / 2 - 230, by, 400, 76, `REFRESH  ${DEALS.refreshGems}`, () => {
      const r = economy.refreshDeals();
      if (!r.ok) return toast(this, r.reason, CSS.danger);
      Sfx.click();
      this.after('Deals refreshed');
    }, { skin: 'primary', size: 28, icon: 'gem' });
    refresh.setEnabled(profile.eco.deals.refreshes < 1);
    this.put(refresh);
    // Rewarded ads don't exist yet (piece #3); the slot is reserved so the layout doesn't move later.
    const ad = makeButton(this, GAME_W / 2 + 230, by, 400, 76, 'WATCH AD · SOON', () => toast(this, 'Rewarded ads are coming soon'), { skin: 'primary', size: 28 });
    ad.setEnabled(false);
    this.put(ad);
    return by + 70;
  }

  // ── 3. Wild cards: pick the archer yourself (ECONOMY.md §9.8) ──
  private wildCards(y: number): number {
    y = this.band(y, 'WILD CARDS · YOU PICK THE ARCHER');
    const cy = y + 190;
    WILD_RARITIES.forEach((rarity, i) => {
      const { cards, gems } = DEALS.wildCards[rarity];
      const rs = RARITY_STYLE[rarity];
      this.put(storeTile(this, X3[i], cy, 480, 340, {
        title: `${rs.label} WILD CARD`,
        titleTag: RARITY_FRAME[rarity],
        contents: `+${cards} cards for any ${rarity} archer`,
        art: (c) => c.add(this.add.image(0, 20, 'star').fitSize(130)),
        price: `${gems}`,
        priceIcon: 'gem',
        onBuy: () => this.pickWildArcher(rarity),
        sold: profile.eco.deals.wild[i],
      }));
    });
    return cy + 190;
  }

  // ── 4. Gear: fixed packs of a chosen bow or arrow, coins only ──
  private gear(y: number): number {
    y = this.band(y, 'GEAR');
    const items: GearItem[] = [
      ...BOW_IDS.filter((id) => BOWS[id].rarity !== 'starter').map((id) => ({ kind: 'bow', id }) as GearItem),
      ...ARROW_IDS.filter((id) => ARROWS[id].rarity !== 'starter').map((id) => ({ kind: 'arrow', id }) as GearItem),
    ];
    const H = 420;
    items.forEach((item, i) => {
      const def = gearDef(item);
      const [uses, coins] = DEALS.gear[def.rarity as keyof typeof DEALS.gear];
      const cy = y + 215 + Math.floor(i / 4) * (H + 30);
      this.put(storeTile(this, X4[i % 4], cy, 420, H, {
        title: item.kind === 'bow' ? 'BOW PACK' : 'ARROW PACK',
        titleTag: gearFrame(def.rarity),
        contents: `${def.name.replace(/ (BOW|ARROW)$/, '')} x${uses}`,
        art: (c) => {
          c.add(gearArt(this, item, 0, 20, 150));
          c.add(this.add.text(0, 100, gearEffects(item).map((e) => `${e.label.toLowerCase()} ${e.value}`).join('  ·  '), bodyText(18, CSS.white, 800)).setOrigin(0.5));
        },
        price: formatNumber(coins),
        priceIcon: 'coin',
        onBuy: this.buy(() => economy.buyGearPack(item.kind, item.id), `+${uses} ${def.name}`),
      }));
    });
    return y + Math.ceil(items.length / 4) * (H + 30) + 20;
  }

  // ── 5. Gems (real money; placeholders until Play Billing, piece #2) ──
  private gems(y: number): number {
    y = this.band(y, 'GEMS · PLAY STORE VERSION');
    GEM_PACKS.forEach(([name, gems, price], i) => {
      const cy = y + 170 + Math.floor(i / 3) * 330;
      this.put(storeTile(this, X3[i % 3], cy, 480, 300, {
        title: name,
        contents: `${formatNumber(gems)} gems`,
        art: (c) => c.add(this.add.image(0, 10, 'gem').fitSize(70 + i * 10)),
        price,
        onBuy: () => toast(this, SOON),
        bonus: gemBonus(gems, price) ?? undefined,
      }));
    });
    return y + 2 * 330 + 20;
  }

  // ── 6. Coins, priced in gems (real money buys gems only) ──
  private coins(y: number): number {
    y = this.band(y, 'COINS');
    DEALS.coinPacks.forEach((p, i) => {
      this.put(storeTile(this, X3[i], y + 170, 480, 300, {
        title: ['BAG OF COINS', 'VAULT OF COINS', 'TON OF COINS'][i],
        contents: `${formatNumber(p.coins)} coins`,
        art: (c) => c.add(this.add.image(0, 10, 'coin').fitSize(90 + i * 25)),
        price: formatNumber(p.gems),
        priceIcon: 'gem',
        onBuy: this.buy(() => economy.buyCoinPack(i), `+${formatNumber(p.coins)} coins`),
      }));
    });
    return y + 340;
  }

  /** Daily slot 2: pick the archer to get cards for (coins). */
  private pickArcher() {
    const m = makeModal(this, 1500, 760, 'CHOOSE AN ARCHER');
    const c = m.content;
    ARCHER_IDS.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[def.rarity];
      const [n, price] = DEALS.pickCards[def.rarity];
      const x = -540 + (i % 4) * 360;
      const y = -150 + Math.floor(i / 4) * 290;
      c.add(this.add.circle(x, y - 40, 58, rs.color));
      c.add(archerAvatar(this, x, y - 40, id, 100));
      c.add(this.add.text(x, y + 34, `${def.name}  +${n}`, gameLabel(26, rs.css)).setOrigin(0.5));
      c.add(
        makeButton(this, x, y + 96, 240, 72, formatNumber(price), () => {
          const r = economy.buyPickCards(id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          m.close();
          this.after(`+${r.cards} ${def.name} card${r.cards === 1 ? '' : 's'}`);
        }, { skin: 'lime', size: 26, icon: 'coin' }),
      );
    });
  }

  /** Wild card: pick which archer of that rarity gets the cards, then it is paid for. */
  private pickWildArcher(rarity: WildRarity) {
    const { cards, gems } = DEALS.wildCards[rarity];
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === rarity);
    const m = makeModal(this, 1500, 560, `CHOOSE A ${RARITY_STYLE[rarity].label} ARCHER`);
    const c = m.content;
    ids.forEach((id, i) => {
      const def = ARCHERS[id];
      const rs = RARITY_STYLE[rarity];
      const x = (i - (ids.length - 1) / 2) * 400;
      c.add(this.add.circle(x, -60, 70, rs.color));
      c.add(archerAvatar(this, x, -60, id, 120));
      c.add(this.add.text(x, 40, `${def.name}  +${cards}`, gameLabel(28, rs.css)).setOrigin(0.5));
      c.add(
        makeButton(this, x, 120, 260, 76, `${gems}`, () => {
          const r = economy.buyWildCard(rarity, id);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          m.close();
          this.after(`+${r.cards} ${def.name} cards`);
        }, { skin: 'lime', size: 28, icon: 'gem' }),
      );
    });
  }
}
```

The final file is part 1 (imports, constants, class head, helpers) immediately followed by part 2 (the six sections, the two pickers and the closing `}` of the class).

- [ ] **Step 6: Typecheck and test**

Run: `npm run typecheck && npm test`
Expected: PASS. Common fixes if `tsc` complains: an unused import (remove it); `DEALS.gear[def.rarity as keyof typeof DEALS.gear]` is fine because Starter gear is filtered out above; if `makeButton`'s return lacks `setEnabled` in `put`'s generic, call `this.put(refresh)` as shown (it is a `Container`).

- [ ] **Step 7: Check it in the browser**

Run `npm run dev`, open `http://localhost:5173/?profile=shoptest` (the app prints the actual port). Tip from memory: a hidden browser pane has no `requestAnimationFrame`, so pump `window.__game.loop.step(...)` if the scene looks frozen. Use the dev tools to give the test profile currency, then verify:
1. SHOP shows Featured → Daily deals → Wild cards → Gear → Gems → Coins, and the page scrolls to the Coins section with the nav bar still visible.
2. Buy a Rare wild card (pick Ranger): gems drop by 60, +10 Ranger cards, tile shows SOLD, scroll position is unchanged after the rebuild.
3. Buy a coin pack twice: gems drop each time, coins rise, no SOLD mark.
4. Buy a gear pack; the Archers → Bows tab shows the uses.
5. The Refresh button still works once; wild-card SOLD marks survive it.
6. A chest popup has no gem "Open now" button; the card bar never shows a gem price.
7. `read_console_messages` shows no errors.
Record exactly what was and was not seen (phone not checked unless it was).

- [ ] **Step 8: Commit**

```bash
git add src/economy/storeRules.ts src/economy/storeRules.test.ts src/ui/storeTile.ts src/ui/scrollList.ts src/scenes/ShopScene.ts
git commit -m "Rebuild the Shop as one scrolling storefront of known-contents tiles

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Docs and QA log

**Files:**
- Modify: `phaser-game/docs/ECONOMY.md` (§3.2 sink table, §8, §9.2, new §9.8, §11.6, §16)
- Modify: `Documentation/DECISIONS.md` (new record)
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3 (the Economy row)
- Modify: `Documentation/QA_TEST_PLAN.md` (shop cases, §18 run log, §17 if a bug was found)
- Modify: `docs/superpowers/specs/2026-12-07-shop-storefront-design.md` (the three deviations)

- [ ] **Step 1: ECONOMY.md**

- §3.2 "Sink" table: delete the row `| Chest skip | ceil(remaining minutes / 10) gems |`; add rows `| Wild card | 20 / 60 / 75 gems (Common / Rare / Epic), once per rarity per day |` and `| Coin pack | 100 / 500 / 1,500 gems → 10,000 / 50,000 / 150,000 coins |`.
- §8 (chests): replace any text saying gems skip or open a chest with: chests open only by waiting out the timer or, once ads exist, a rewarded-ad speed-up; **no gem skip** (halal rule 2).
- §11.6: under "Owner decisions still open", delete the **Paid chest skips** bullet and add under Firm rules: `7. **No paid chest skip.** Decided 2026-12-07: gems (which can be bought) never skip a chest timer.`
- New §9.8 "Shop storefront": the section order, tile list, the three prices above, the once-per-day wild-card rule, "gear packs are coins only, Starter gear is never sold", and "Gems and Featured are placeholders until Play Billing".
- §16 "Screens needed": change the Shop row to `Shop | one scrolling storefront: Featured, Daily deals, Wild cards, Gear, Gems, Coins (§9.8)`.
- Search the file for `skip` and `Open now`; fix every remaining statement that a gem skip exists.

- [ ] **Step 2: DECISIONS.md**

Append a record titled `## No gem chest skip, and no random packs in the shop`, **Date:** 2026-12-07. Body: why (gems can be bought, so paying them to open an unseen random chest or buying a random pack is money for chance, halal rule 2), what was removed (gem skip in `economy.ts`, protocol, UI) and what is not sold (Cricket League's League/Champion/Superstar packs, piggy bank with "?" rewards), and **How to apply:** if someone proposes a gem skip or card packs, the options that stay halal are showing the exact contents before the purchase, or free skips (waiting, rewarded ad).

- [ ] **Step 3: PROJECT_DOCUMENTATION.md and the spec**

- §3 Economy row: change "Shop daily deals" to the scrolling storefront; add one sentence: shop rebuilt 2026-12-07 (wild cards, coin packs, gear packs, no gem chest skip), seen in the browser per Task 4 step 7 (state exactly what was seen); keep status 🟡 (Gems and Featured are placeholders until Play Billing; ads not built).
- Spec: replace §4.2's "`buyCoinBundle` takes a size" with "`buyCoinPack(i)` is new; `buyCoinBundle` is unchanged"; in §3 table drop "Free coins" from Daily deals and mention the disabled "Watch ad" button; in §4.3 say a purchase restarts the scene and restores the scroll offset.

- [ ] **Step 4: QA_TEST_PLAN.md**

Add shop cases (P0/P1) matching the behaviours checked in Task 4 step 7: storefront scroll, wild card once-a-day per rarity and wrong-rarity refusal, coin pack no limit, gear pack, refresh keeps wild SOLD marks, no gem button on chests, no "?" tile. Run the **Smoke** set and the shop cases, log the run in §18 (date, what passed, what was not checked), and log any bug found in §17.

- [ ] **Step 5: Final verification**

Run: `npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ../Documentation ../docs phaser-game/docs 2>/dev/null || git add Documentation docs
git commit -m "Document the storefront, wild cards, coin packs and the removed chest skip

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

(Run `git status` first and add only the doc files this task touched; do not add unrelated working-tree changes.)
