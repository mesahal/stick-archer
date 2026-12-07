# Shop storefront and chest-skip removal — design

**Date:** 2026-12-07. **Status:** implemented 2026-12-07 (uncommitted at the time of writing); see the plan and ECONOMY.md §9.8.
**Scope:** piece #1 (storefront) and piece #4 (chest cleanup) of the full-store plan. Pieces
#2 (Play Billing) and #3 (rewarded ads) get their own specs, built in that order afterwards.

## 1. Goals

- Replace the two-tab Shop with one scrolling storefront (Cricket League's structure, adapted to
  our 1920×1080 landscape screen).
- Every purchasable item passes the halal guardrails in ECONOMY.md §11.6.
- Remove the gem chest skip, so no money-bought currency is ever spent on an unseen chest.

## 2. Decisions taken

| Decision | Choice | Why |
|---|---|---|
| Layout | One long scrolling page, 3–4 tiles per row | Best discovery and selling; `scrollList` already exists |
| Chest skip | **No gem skip.** Chests open by waiting or by a rewarded ad | Gems can be bought; paying them to open an unseen random chest is doubtful (halal rule 2). Reverses "Open N gems" in ECONOMY.md §8 |
| Random packs | **Not sold** (Cricket League's League/Champion/Superstar packs) | Money or gems for chance (rule 2) |
| Piggy bank, cosmetic skins | Out of scope for now | No art or economy design; piggy bank only works if every reward is listed |
| Real money buys | Gems only (unchanged) | DECISIONS "Real money buys gems and nothing else" |
| Coin bundles | Sold for gems at a flat 100 coins per gem | Fixed contents, keeps "gems only" IAP, gives gems a sink |
| Remove-ads SKU | Not added (unchanged) | Halal-neutral; rejected on business grounds in DECISIONS |

## 3. Sections, in order

| # | Section | Tiles | Price |
|---|---|---|---|
| 1 | Featured | Starter Bundle (300 gems + 5,000 coins + 50 cards for a Rare archer you pick, once per account); daily Limited offer with "Save n%" computed from real gem prices | $2.99 / e.g. $9.99. Shows "Google Play version" until piece #2 |
| 2 | Daily deals (timer to UTC midnight) | Coin bundle, archer cards (choose), gem card bundle, gear pack, refresh; plus a disabled Watch-ad button until piece #3 (no "Free coins" tile: no such action exists) | unchanged (ECONOMY.md §9.2) |
| 3 | Wild cards | Common / Rare / Epic: pick the archer, confirm; 10 / 10 / 5 cards; once per rarity per day | 20 / 60 / 75 gems (proposal) |
| 4 | Gear | All bows and arrows as fixed packs of uses | `DEALS.gear` coin prices (Common 5 uses / 600 … Legendary 1 / 9,000) |
| 5 | Gems | Handful, Pouch, Bag, Chest, Crate, Vault | $0.99–$49.99 (§11.2). Placeholder until piece #2 |
| 6 | Coins | 10,000 / 50,000 / 150,000 coins | 100 / 500 / 1,500 gems (proposal) |

Section headers are bands. A timer appears only where it is real (Daily deals).

### Rules for every tile

- It states its **contents and price**. No "?" slots, no random rewards.
- "Save n%" is computed from real prices, never typed in. No invented "was" prices, fake timers
  or false scarcity.
- No entry fees, stakes or prize pools.

## 4. Implementation

The economy engine is shared: `economy.ts` runs on the device and, through `protocol.ts`, in the
server's `eco` function. Each new purchase is one engine method plus one protocol case.

1. **Chest cleanup.** Delete `skipCost` / `skipChest` from `economy.ts`, `remote.ts`, and the
   `protocol.ts` action list and `RANDOM_ACTIONS`; remove the "Open N 💎" button from the chest UI.
   The server rejects `skipChest` from old clients. The rewarded-ad "Speed up!" bubble stays (it
   only toasts "coming soon" until piece #3). Change or remove the tests of the gem skip.
2. **New purchases (known contents):**
   - `buyWildCard(rarity, archerId)`: gems, fixed card count, once per rarity per day.
   - `buyCoinPack(i)` is new (10k / 50k / 150k); `buyCoinBundle` and the daily slot-1 deal are unchanged.
   - `buyGear(id)`: the shelf at `DEALS.gear` coin prices; separate from the daily rolled deal,
     so buying from the shelf does not mark it sold.
   - Prices and limits live in `DEALS` in `data.ts`, not in the scene.
3. **Storefront scene.** `ShopScene.ts` becomes one `scrollList` of section builders (`featured`,
   `dailyDeals`, `wildCards`, `gear`, `gems`, `coins`). Remove the tab strip and
   `scene.restart({ tab })`; a purchase restarts the scene and restores the scroll offset (`ScrollList.offset()`).
   A single `storeTile()` wrapper around `shopTile` requires a `contents` string and a `price`, so
   a tile without them cannot be built. This is the halal check in code.

## 5. Tests

- Vitest per new engine method: price taken, cards or uses granted, daily limit, not enough gems,
  wrong archer.
- A test that no purchasable item lists random contents.
- Protocol tests: `skipChest` is rejected; the new actions are accepted.
- `npm run typecheck` and `npm test` in `phaser-game/`.

## 6. Docs to update in the same change

| Doc | Change |
|---|---|
| `phaser-game/docs/ECONOMY.md` | §8 and §11.6 (skip removal; close the "paid chest skips" open decision); shop section (layout, prices) |
| `Documentation/DECISIONS.md` | Record "no gem chest skip" and its halal reason |
| `Documentation/PROJECT_DOCUMENTATION.md` §3 | Shop status, 🟡 until billing exists |
| `Documentation/QA_TEST_PLAN.md` | Shop cases; log the run (§18) |
| `phaser-game/README.md` | Only if files move |

## 7. Verification

Check in the browser with `npm run dev` and `?profile=<name>`: scroll the whole page, buy a wild
card, a coin bundle and a gear pack, confirm each balance, check the daily limit and that the chest
has no gem skip. Run the Smoke set and the shop P0/P1 cases from the QA plan. Say plainly if a phone
could not be checked.

## 8. Follow-on pieces

- **#2 Play Billing:** gem ladder, Starter Bundle, Limited offer through Play Billing with
  server-side verification and refund handling. Needs Play Console products (owner step).
- **#3 Rewarded ads:** chest speed-up, "double coins", and the Watch-ad tile, under the tester ad
  rules in ECONOMY.md §11.7 (`ads_live` off by default).

## 9. Open items

- Wild-card and coin-bundle prices are proposals; tune in `DEALS` after play.
- Whether a Rare archer's Starter Bundle choice screen reuses the existing archer picker is
  decided in the implementation plan.
