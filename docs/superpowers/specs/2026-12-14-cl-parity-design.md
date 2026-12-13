# Cricket League numeric parity: design

**Status:** draft for owner sign-off. No code is changed by this document.
**Source numbers:** `Documentation/CRICKET_LEAGUE_REFERENCE.md` §17 (observed 2026-11-28 → 12-07).
**Plan:** slices (b)–(g) at the end, each shipped on its own.

## Goal and limits

Every economy and progression number should be as close to Cricket League (CL) as the game's rules allow:
tours, archers, account levels, coins, cards, chests and shop. Three limits apply:

- **Halal guardrails stay** (ECONOMY.md §11.6). Nothing is staked, money buys gems only, nothing random is
  sold for gems or money, and gems never skip a timer.
- **Saves are migrated and never lose value** (§9 below).
- **Only numbers and structure are copied.** No CL names, art or text. Our names (Silver/Gold/Platinum/Epic
  chests, Forest…Duel Grounds tours, our archers) stay.

Values marked **est.** were not visible in any screenshot. They are fitted from the neighbouring values
and are replaced when the owner sends the missing screens (§11).

## 1. Tours and match pay

CL charges an entry fee and pays 2× the fee to the winner. We can't stake, so **a win pays CL's net win
and a loss pays nothing.**

| Tour | CL fee → prize | CL net win | Ours now (win / loss) | **New win / loss** | `matchMult` (win = 100 ×) |
|---|---|---|---|---|---|
| 1 Forest | 100 → 200 | 100 | 50 / 20 | **100 / 0** | 1 |
| 2 Canyon | 250 → 500 | 250 | 125 / 50 | **250 / 0** | 2.5 |
| 3 Fortress | 1,000 → 2,000 | 1,000 | 500 / 200 | **1,000 / 0** | 10 |
| 4 Duel Grounds | 3,000 → 6,000 | 3,000 | 1,500 / 600 | **3,000 / 0** | 30 |
| 5 (art needed) | 10,000 → 20,000 | 10,000 | planned 5,000 | **3,500 / 0 (decided, see DECISIONS)** | 35 |
| 6 (art needed) | 30,000 → 60,000 | 30,000 | planned 15,000 | **4,000 / 0** | 40 |
| 7 (art needed) | 105,000 → 200,000 | 95,000 | planned 47,500 | **4,500 / 0** | 45 |
| 8 (art needed) | 260,000 → 500,000 | 240,000 | planned 120,000 | **5,000 / 0** | 50 |

- **Code.** `MATCH_REWARDS.coinsPerMatch` goes from 20 to 0, `coinsPerWin` from 30 to 100, and `matchMult` is unchanged.
- **Expected value.** CL's 50% player nets 0 coins a match and ours nets +0.5 × fee, so ours progresses
  faster from matches. The pacing model (§10) decides whether upgrade costs carry the correction.
  Win numbers stay equal to CL's, because those are what the player sees.
- **Reversal.** This undoes the 2026-12-07 "about half of CL" choice (DECISIONS.md entry needed).
- **Tour unlock levels** stay 1 / 3 / 6 / 10 / 15 / 22 / 32 / 45 until the CL screenshot arrives (est.).

## 2. Account level and XP

| | CL | Ours now | **New** |
|---|---|---|---|
| XP for level 1 → 2 | 136 | 100 | **136** |
| XP at level 85 | 10,000 | — (cap 50) | **≈ 10,000** |
| Curve | not seen beyond two points | `100 + (L−1)×50` | **`136 + (L−1)×117`** (est.; a straight line through both points) |
| Cap | above 85 | 50 | **100** (est.) |
| XP per match / win | not seen | 25 / +75 | unchanged until seen |
| Level-up reward | not seen | 500 × level coins, 10 gems every 5th | unchanged until seen |

Raising the cap moves the "XP beyond the cap pays coins" rule to level 100. Milestone gems continue every 5th level.

## 3. Archers: cards and coins per upgrade

Max level stays **10**, which matches CL's Common (skill 1 → 45 at +5 a level).

**Cards per step** (index = level you are leaving):

| Rarity | CL seen | Ours now | **New** |
|---|---|---|---|
| Common | 4, 6, ?, 20, ?, ?, ?, 200, ? | 2·4·8·15·30·60·120·250·500 | **4·6·10·20·40·70·120·200·300** |
| Rare | 4, 6, … | 1·2·4·8·15·30·60·125·250 | **4·6·10·15·25·40·60·90·130** (est. past step 2) |
| Epic | unlock 3, then 4 | 1·1·2·4·8·15·30·60·125 | **3·4·6·10·15·20·30·45·60** (est. past step 2) |
| Legendary | none seen | 1·1·1·2·4·8·15·30·60 | **2·3·4·6·8·12·18·25·35** (est.) |

**Coins per step:**

| Rarity | CL seen | Ours now | **New** |
|---|---|---|---|
| Common | Lv2→3 3,000; Lv8→9 150,000 | 1,000 × 2^(L−1): 2,000 … 128,000 … 256,000 | **1,500 · 3,000 · 6,000 · 12,000 · 24,000 · 50,000 · 80,000 · 150,000 · 250,000** |
| Rare | Lv1→2 50,000 (20,000 at Lv2 ⚠ unconfirmed) | 2,500 base: 2,500 … 640,000 | **50,000 · 60,000 · 80,000 · 110,000 · 150,000 · 200,000 · 280,000 · 400,000 · 550,000** (est.) |
| Epic | Lv2→3 150,000 | 5,000 base | **100,000 · 150,000 · 200,000 · 275,000 · 375,000 · 500,000 · 700,000 · 950,000 · 1,300,000** (est.) |
| Legendary | — | 10,000 base | **200,000 · 300,000 · 400,000 · 550,000 · 750,000 · 1,000,000 · 1,400,000 · 1,900,000 · 2,600,000** (est.) |

- **Code.** `upgradeCoins` becomes a lookup in a new explicit table, `UPGRADE_COINS`.
- **Unlocks.** We unlock archers with coins or gems only (card route removed 2026-12-06); CL appears to
  unlock with cards (Epic `1/3`).
  - Proposal: **keep coins/gems**, and re-price the coin unlocks to CL-scale (Rare 50,000 · Epic 150,000 ·
    Legendary 400,000 est.; the second Common stays 5,000).
  - Restoring the card route is a separate owner decision.
- **Overflow** (surplus cards on a maxed archer): unchanged.

## 4. Skill number shown to players

CL shows a small linear skill: Common 1 → 45, Rare 10 → 68, Epic 20 → 99. Ours is a 100-based index
(100 → 150).

- **New `skillOf`**, separate from the duel stats:
  - Common `1 + 5(L−1)` → 1…46, shown capped at 45.
  - Rare `10 + 6.4(L−1)` → 10…68.
  - Epic `20 + 8.8(L−1)` → 20…99.
  - Legendary `30 + 10(L−1)` → 30…120 (est.).
  - Gear adds a few points on top.
- **What it touches:** the Archers screen ("out of"), the friends list, presence and bot targeting.
  Matchmaking bands become absolute points (about ±5 skill) instead of percentages.
- **Duel stats** (`RARITY_BASE`) and headshots are unchanged. This is a display and matching number only,
  so it doesn't change online rules or the referee.

## 5. Upgrade points (new; CL has it)

- **Points per upgrade:** Common +10, Rare +50, Epic +100, Legendary +200 (est.).
- **Bar targets:** 30, 150, 300, 500, then +250 each (est. past 150).
- **Reward per bar:** a fixed, listed reward that alternates 10 gems and a Gold chest's coins (est.; CL's
  reward icon was a gem). No random contents, so it is halal-clean.

## 6. Chests (packs)

CL packs hold far fewer cards than ours, matching its lower card tables.

| Ours (shown / key) | CL equivalent | Now: time · coins · cards · gems · gear | **New** |
|---|---|---|---|
| Silver / `basic` | Basic | 15 min · 1,500 × tour · 8 · 0 · 2 | **3 h · 100 × tour · 3 · 0 · 1** |
| Gold / `silver` | Deluxe | 1 h · 3,500 · 20 · 0 · 4 | **4 h · 170 × tour · 9 · 2 · 2** (about CL's 300 coins at the 1.75 tour; built) |
| Platinum / `gold` | Elite | 3 h · 7,000 · 45 · 3 · 6 | **8 h · 700 × tour · 20 · 5 · 4** (est.) |
| Epic / `epic` | Superstar | 8 h · 12,000 · 100 · 15 · 10 | **12 h · 1,500 × tour · 45 · 15 · 8** (est.) |

- **Unchanged:** 4 slots, tier odds on a win, rarity split inside a chest, one free ad skip a day.
- **Ad skip:** stays **one finish-the-chest skip a day**. CL's skip is 1 h 30 m; ours finishing the
  chest is simpler and already built.
- **Pacing risk:** much longer timers plus fewer cards slow card income several-fold. The pacing model
  (§10) must still give an engaged free player a maxed Rare in about 6 weeks, or the card tables in §3
  move.

## 7. Free coins, deals, challenges, spin

| Item | CL | Ours now | **New** |
|---|---|---|---|
| Hourly coins | 100 | 1,000 | **100** |
| Free Rewards ladder | 150 / 250 (new account) … 750 / 850 (level 85) · pack · 5 gems | 1,500 / 2,500 × tour · pack · 5 gems | **150 / 250 at Tour 1, rising linearly to 750 / 850 at Tour 8** · Silver pack · 5 gems |
| Result-screen ad | — | +350 × tour | **+100 × tour** (est.) |
| Daily deal: gem cards (per card) | Common 10 · Rare 75 · Epic 250 | 2 · 6 · 15 · 40 | **10 · 75 · 250 · 600 (Legendary est.)** |
| Wild cards | listed, price not seen | 20 / 60 / 75 gems | the gem-card price × the count |
| Coin packs, coin bundle | 50 coins per gem | 100 coins per gem | **50 coins per gem** (100 gems → 5,000 … ) |
| Pick-cards coin deal | — | 4,000 … 30,000 | unchanged |
| Challenge rewards | 300–1,000 coins or 1 gem, +15 pts | 100–200 coins, +15 pts | **300–1,000 coins** by difficulty, +15 pts |
| Challenge pack bar | 500 pts → top pack | 300 → Gold pack | **500 → Epic chest contents** |
| Challenge swap | 1 free, then 6 gems | 1 free, then ad | unchanged (a gem swap re-rolls a random reward) |
| Spin & Win | packs, 10,000 coins, 10 gems | 5,000 / 15,000 × tour, gear, cards, chest, 5 gems | **Silver / Gold / Platinum chest, 10,000 coins, 10 gems**, plus our gear wedges; odds published |
| Friend gift | — | 200 coins | **100** |
| Start balance | 2,000 coins, 20 gems | 2,500 coins | **2,000 coins, 20 gems** |

## 8. Gem packs (Google Play)

Copy CL's gem amounts per price step. Prices go to the nearest Play USD tiers (BDT 145 ≈ $1.19).

| Pack | Now | **New** | Price |
|---|---|---|---|
| Handful | 80 | **200** | $0.99 |
| Pouch | 250 | **600** | $2.99 |
| Bag | 500 | **1,400** | $5.99 |
| Chest | 1,200 | **3,000** | $11.99 |
| Crate | 2,500 | **8,000** | $29.99 |
| Vault | 6,500 | **20,000** | $59.99 |

- **Play Console:** the owner changes the products there. The code changes the amounts in `purchases.ts`.
- **Starter Bundle:** rescaled to CL's Epic bundle shape: 200 gems + 20,000 coins + 1 Epic card's worth.
  An exact list needs owner sign-off.
- **Gem sinks:** chest skip and random packs stay off the shop.
- **Direct buys:** the gem-buy of an Epic or Legendary archer scales with gem amounts, to 1,000 and 2,500 (est.).

## 9. Save migration

Add `eco.scale` (missing = 1). On load, a v1 save becomes v2 once, through the pure function `rescaleToV2`.

- **Coins and gems** are kept.
- **Archer levels and cards** are kept. Cards above what the new table needs to reach level 10 convert to
  coins at the overflow rate.
- **Account level** = max(old level, level from `totalXp` on the new curve). Unlocked tours never relock.
- **Chests, gear counts and challenge progress** are kept. A chest already unlocking keeps its old timer.
  New chests use the new contents.
- **Server bots** go through the same function.
- **Earlier gem buyers** keep what they got and are not topped up to the new pack sizes (DECISIONS entry).

## 10. Pacing check (must pass before shipping slices c–d)

Re-run ECONOMY.md §12's expected-value model on the new tables. It needs to show three things:

- An engaged free player reaches Tour 4 within the first week and Tour 8 in about 6–8 weeks.
- The first Rare is maxed in about 6 weeks, and the Legendary is a half-year goal.
- Free players' unspent coins don't grow week over week.

For comparison, CL's level-85 sample earned about 3,300 coins a match over 3,588 matches.

## 11. Screens still needed from CL

| Needed | Replaces est. in |
|---|---|
| A locked tour card | §1 unlock levels |
| A match result | §2 XP per match |
| A level-up popup | §2 reward |
| Elite and Superstar pack popups; a Basic pack at Tour 3 or later | §6 |
| Upgrade popups for Common Lv3, 5–7 and 9, and Rare/Epic Lv3+ | §3 |
| The full Team list | roster size per rarity |

## 12. Slices

Each slice gets its own branch, tests, docs and deploy (CLAUDE.md §5).

- **b.** Tours, match pay, hourly, ladder, result-screen ad, start balance, gifts. **Built and deployed 2026-12-14.**
- **c.** Chests, spin, challenges, gem card prices, wild cards, coin rate. **Built 2026-12-14.**
- **d.** Upgrade cards and coins, unlock prices, skill display, upgrade points. **Built 2026-12-14**; matching bands stayed on Power and no migration was needed (see DECISIONS). The estimated Rare / Epic / Legendary steps in §3 were retuned by the pacing check, so ECONOMY.md §4.4 is the authority for the numbers.
- **e.** XP curve and level cap. **Built 2026-12-14** (no "recompute from total XP" step: it could only lower a level, see DECISIONS).
- **f.** Gem pack amounts and the Starter Bundle (owner edits Play Console). **Built 2026-12-14**; the Starter Bundle keeps its shape with 720 gems (CL's bundle shape is an open owner decision), the product ids were renamed, and the owner still has to create the products.
- **g.** Weekly league prizes. **Built 2026-12-14 for the League tab only** (5,000 / 2,500 / 1,000 / 250 coins to the top 20); the Country and World gem tabs were not built (see DECISIONS).

## 13. Slice (h): numbers read off a live first session (2026-12-14)

Built from `CRICKET_LEAGUE_REFERENCE.md` §17.9: tours unlock at levels 1 / 3 / 5 / 8 (planned 10 / 12 / 14 / 16), a loss pays 50 XP, the XP curve passes 136 and 240, and reaching level 2 pays 20 gems and no coins. This **replaces the est. values** in §2 (curve and tour levels) and in the "Screens still needed" list items 1 (locked tour card) and 3 (level-up popup, partly). Still est.: a win's XP, the level-up reward from level 3, tour payouts for tours 5–8.
