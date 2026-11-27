# Economy & Progression — Coins, Gems, Roster, Tours, Level

> **Phaser build (2026-11-27):** the economy for the Phaser game is
> [`phaser-game/docs/ECONOMY.md`](../phaser-game/docs/ECONOMY.md). It reuses many tables here, but
> **reverses §3.5** (strong upgrade power instead of +2% per level) and moves balances to a server.
> See DECISIONS "Phaser economy". This document remains the Unity design record.

> **Product/design source of truth for the economy.** What each currency is for, where it
> comes from, what it is spent on, and how progression paces access to content.
>
> **Structure follows Miniclip *Cricket League*** — sections here map 1:1 onto
> [`CRICKET_LEAGUE_REFERENCE.md`](CRICKET_LEAGUE_REFERENCE.md) §4 (progression & economy),
> §5 (retention) and §8 (monetization), adapted for a 1v1 archery duel.
>
> **Last updated:** 2026-08-02 (full Cricket League parity pass — archer cards adopted, monetization ladder specced)
> **Full forward plan:** [`docs/superpowers/specs/2026-08-02-economy-progression-design.md`](../docs/superpowers/specs/2026-08-02-economy-progression-design.md) — roster, tours, chests and shop. **Its §11 (no shards) is superseded by §3 here.**

---

## 0. How to read this document

**This doc is not the status doc.** [`PROJECT_DOCUMENTATION.md` §3](PROJECT_DOCUMENTATION.md#3-implementation-status-matrix)
is the single source of truth for what is built. Inline markers here are a reading aid only;
if they ever disagree with §3, §3 wins.

| Marker | Meaning |
|---|---|
| **SHIPPED** | Exists in code today and reachable by a player |
| **APPROVED** | Design signed off by the project owner, not yet coded |
| **OPEN** | Needs a product decision before it can be built (see §13) |

Implementation source of truth per area:

| Area | Code |
|---|---|
| Profile fields & save schema | [`Progression/PlayerProfile.cs`](../Assets/Scripts/Progression/PlayerProfile.cs) |
| All currency & XP mutations | [`Progression/ProfileManager.cs`](../Assets/Scripts/Progression/ProfileManager.cs) |
| Persistence | [`Progression/LocalProfileStore.cs`](../Assets/Scripts/Progression/LocalProfileStore.cs) |
| Server-tunable values | [`Analytics/RemoteConfig.cs`](../Assets/Scripts/Analytics/RemoteConfig.cs) |
| Currency UI | [`UI/ProfileBadge.cs`](../Assets/Scripts/UI/ProfileBadge.cs), [`UI/DailyRewardsScreen.cs`](../Assets/Scripts/UI/DailyRewardsScreen.cs), [`UI/LevelUpModal.cs`](../Assets/Scripts/UI/LevelUpModal.cs) |
| The one coin sink today | [`UI/RuntimeCharacterSelect.cs`](../Assets/Scripts/UI/RuntimeCharacterSelect.cs) |

---

## 1. The loop

Cricket League's retention loop, translated:

```
Play match (in a Tour) ──► coins + XP ──► level up ──► unlock next Tour
        │                                                      │
        └──► chest ──► coins / gems / CARDS                    ▼
                              │                     higher coin multiplier
                              ▼
   cards + coins ──► unlock & upgrade archers ──► higher Power ──► win more
   gems  ──► card bundles · daily deals · chest skips · coin bundles
   money ──► gems (only)                                  ads ──► coins / gems
```

**Tour** is the connective tissue — simultaneously the matchmaking bracket, the reward
multiplier and the visual theme, gated by account level. That is exactly the role cities
play in Cricket League.

**Cards** are the collection spine: chests drop them, they unlock archers *and* level them,
and they are the one thing money cannot buy directly (§8.1). Coins pace the early game; cards
pace the long one.

### 1.1 Honest state of the loop today

The earn half is built; the spend half is not.

| Currency | Earn paths SHIPPED | Spend paths SHIPPED |
|---|---|---|
| **Coins** | match 10 · win +25 · level-up 50×level · hourly chest 100 · 12h chest 600 | **one** — unlock Soldier, 500 coins, once |
| **Gems** | 12h chest, 5 | **zero** |

An idle player collects ~100/hr plus ~1,200/day from chests against a single 500-coin
sink. **Coins stop meaning anything inside a day, and gems have never had anything to buy.**
Closing this is the entire purpose of the approved roster/cards/tours/chests plan (§3, §4, §6)
and the monetization layer that sits on top of it (§8).

---

## 2. Currencies

### 2.1 Coins (soft)

- **Display name:** Coins · **Icon:** `Resources/UI/Icons/coin.png` · **Token:** Gold `#FFD933` (`UIDesignSystem.Gold`)

**Earn:**

| Source | Amount | RemoteConfig key | Status |
|---|---|---|---|
| Match played | 10 (× tour multiplier) | `coins_per_match` | SHIPPED *(multiplier APPROVED)* |
| Match won | +25 (× tour multiplier) | `coins_per_win` | SHIPPED *(multiplier APPROVED)* |
| Level up | 50 × level | `coins_per_level_up` | SHIPPED **hard-coded** — see §10.1 |
| Hourly chest | 100 | `coins_hourly_login` | SHIPPED **hard-coded** — see §10.1 |
| 12-hour chest | 600 | `coins_12h_login` | SHIPPED **hard-coded** — see §10.1 |
| Reward chest | 150–1,200 by tier (× tour) | `chest_coins_<tier>` | APPROVED |
| XP overflow past level 50 | 1 coin per XP | `overflow_xp_to_coins` | APPROVED |
| Gem → coin bundle | 100 gems → 10,000 coins | `gem_coin_bundle_rate` | APPROVED |
| **Rewarded ad — double match reward** | +35 (a win's worth) | `rewarded_coins` | APPROVED — §8 |
| **Daily challenge** | 50–200 | `challenge_coins_<id>` | APPROVED — §8.4 |
| **Surplus cards on a maxed archer** | 5 / 10 / 25 coins per card by rarity | `card_overflow_coins_<rarity>` | APPROVED — §3.4 |

**Spend:**

| Sink | Cost | Status |
|---|---|---|
| Archer unlock (coin route) | 500 – 12,000 by rarity | SHIPPED for Soldier (500) only; rest APPROVED |
| Archer upgrade (level 1→10) | `base(rarity) × L` **plus archer cards** — §3.3 | APPROVED |
| Coin-priced daily deal | varies | APPROVED |
| Tour entry fee | 50/match | APPROVED but **off by default** (`tour_entry_fee_enabled = false`) |

### 2.2 Gems (hard)

- **Display name:** Gems · **Icon:** `Resources/UI/Icons/gem.png` · **Token:** `UIDesignSystem.GemLight`

**Earn:**

Cricket League's gem faucets, matched:

| Source | Amount | CL parallel | Status |
|---|---|---|---|
| 12-hour chest | 5 | 12h mega reward | SHIPPED |
| Level milestone (every 5th level) | 10 | level rewards | APPROVED |
| Gold / Epic reward chests | 3 / 15 | card packs | APPROVED |
| **Account link** (Google / Apple / Facebook) | **100, once** | CL's signature link bonus | APPROVED — **blocked on cloud save** |
| **Achievements** | 1–5 each | achievements | APPROVED — §8.4 |
| **Weekly challenge** | 10 | challenges | APPROVED — §8.4 |
| **Rewarded ad** | 2 (cap 1/day) | rare in CL | APPROVED — §8.3 |
| **IAP gem packs** | 80 – 6,500 | Bunch / Bag / Pile of Gems | APPROVED ladder — §8.2 |

**Spend:** *(none shipped — gems are currently a dead balance in the UI)*

| Sink | Cost | Status |
|---|---|---|
| Chest skip | `ceil(remaining_minutes / 10)` gems | APPROVED |
| Daily deal, premium slot | 50–400 | APPROVED |
| **Archer card bundle** (daily deal) | 60 – 400 by rarity | APPROVED — §3.4 |
| Epic archer direct purchase | 450 | APPROVED |
| Coin bundle | 100 gems → 10,000 coins | APPROVED |

**F2P principle:** every gem sink must have a coin or time alternative, so non-payers are
never blocked from core gameplay. The Epic archer honours this — 450 gems *or* 12,000 coins
*or* 125 collected cards. Cards are what keep this promise intact once shards exist (§3.2):
anything gems buy, play eventually earns.

### 2.3 Archer cards (collectible resource)

*(Cricket League parallel: player cards. Status: APPROVED, not built.)*

Cards are the third economy resource and behave like a per-archer currency rather than a
global balance. **Cards both unlock and upgrade** an archer, exactly as in Cricket League:
collect enough and the archer opens; keep collecting and it levels up.

| Property | Rule |
|---|---|
| Stored as | one count per archer id (not a single pooled balance) |
| Earned from | reward chests (main source), daily deals, achievements |
| Spent on | archer unlocks (§3.2) and upgrades (§3.3), alongside coins |
| Surplus at max level | auto-converts to coins — 5 / 10 / 25 per card by rarity |
| Tradeable / giftable | no |

Cards are **never sold for real money directly** — IAP sells gems, gems buy card bundles in
the daily deal. That keeps one layer of indirection between the wallet and the roster, which
is both CL's structure and the safer regulatory position.

### 2.4 Mutation rules (SHIPPED, enforce on every new sink)

- Every change goes through `ProfileManager.AddCoins` / `TrySpendCoins` / `AddGems` /
  `TrySpendGems` with a `reason` string — currency can never be edited from a random call site.
  Cards get the same treatment when they land: `AddCards(archerId, n, reason)` /
  `TrySpendCards(archerId, n, reason)`. No exceptions, no direct field writes.
- `TrySpend*` returns `false` and changes **nothing** when unaffordable. No balance may go negative.
- `reason` is required for analytics attribution (`match_win`, `daily_hourly`, `daily_12h`,
  `unlock_character`, …).
- UI must show cost and current balance before confirming a purchase. No refunds.

> ⚠️ One shipped call site used to violate this — fixed, see §14.1.

---

## 3. Roster — the main sink

*(Cricket League parallel: player cards. Status: APPROVED, not built.)*

The roster consumes **cards and coins together**, matching Cricket League. Coins alone can
unlock an archer; only cards can max one.

**6 archers × 10 upgrade levels.** The roster is **data, not code** — a `ScriptableObject`
table (`ArcherDefinition[]`). Adding a seventh archer is a row plus art, never a code change.

| # | Rarity | Archer | Unlock | Status |
|---|---|---|---|---|
| 0 | Common | Adventurer | free | SHIPPED — owned at install |
| 1 | Common | Soldier | 500 coins | SHIPPED |
| 2 | Rare | TBD art | 2,500 coins **or** 50 cards | APPROVED |
| 3 | Rare | TBD art | 4,000 coins **or** 50 cards | APPROVED |
| 4 | Rare | TBD art | 6,000 coins **or** 50 cards | APPROVED |
| 5 | Epic | TBD art | 12,000 coins **or** 450 gems **or** 125 cards | APPROVED |

### 3.2 Unlocking — two routes to the same archer

Cricket League lets you *collect your way* into a player card. We match that. An archer opens
when **either** condition is met:

| Route | Cost | Feel |
|---|---|---|
| **Buy** | the coin price above | deliberate, saved-for |
| **Collect** | `unlockCards(rarity)` cards of that archer | incidental, from chests |

```
unlockCards:  Common 20 · Rare 50 · Epic 125
```

Cards for a **locked** archer still accumulate — that is the whole point of the collect route,
and it is what makes chest drops feel meaningful before you own anything. The roster screen
shows `17 / 50` progress on locked cards.

Buying an archer with coins **does not consume** the cards already collected for it; they roll
straight into the upgrade track.

### 3.3 Upgrades — cards **and** coins

Levels **1 → 10** per archer. Each step costs both:

```
coinCost(rarity, L)  = base(rarity) × L        base: Common 100 · Rare 250 · Epic 500
cardCost(rarity, L)  = per the table below
```

| Step | Common | Rare | Epic |
|---|---|---|---|
| 1→2 | 2 | 1 | 1 |
| 2→3 | 4 | 2 | 1 |
| 3→4 | 8 | 4 | 2 |
| 4→5 | 15 | 8 | 4 |
| 5→6 | 30 | 15 | 8 |
| 6→7 | 60 | 30 | 15 |
| 7→8 | 120 | 60 | 30 |
| 8→9 | 250 | 125 | 60 |
| 9→10 | 500 | 250 | 125 |
| **Total cards** | **989** | **495** | **246** |
| **Total coins** | **4,500** | **11,250** | **22,500** |

**Full-roster cost:**

| Rarity | Count | Upgrade cards | Upgrade coins | Unlock coins |
|---|---|---|---|---|
| Common | 2 | 1,978 | 9,000 | 500 (Adventurer free) |
| Rare | 3 | 1,485 | 33,750 | 12,500 |
| Epic | 1 | 246 | 22,500 | 12,000 |
| **Total** | **6** | **3,709 cards** | **65,250** | **25,000** |

**Grand total: 3,709 cards + 90,250 coins** — unchanged on the coin side from the pre-cards
design, so the coin economy's ~40-day arc still holds. Cards are what now stretch the *last*
few levels of each archer well past it.

Coins alone no longer finish the roster — **cards are the real pacing gate**, which is exactly
how Cricket League controls progression.

> The card figure counts **upgrades only**. Taking the collect route to an unlock (§3.2)
> consumes a further 20 / 50 / 125 cards for that archer instead of coins — so the true card
> cost depends on which route the player takes per archer. Both routes are intended; neither
> is the "correct" one.

### 3.4 Where cards come from

| Source | Yield | Notes |
|---|---|---|
| Reward chests | 8 – 100 per chest by tier | the main faucet — see §6.2 |
| Daily deal card bundle | 10 – 40 cards for 60–400 gems | targeted: you pick the archer |
| Achievements | 5 – 25 | one-off |
| Archer unlock | +1 card of that archer | so a bought archer starts its track |

**Surplus rule.** Cards for an archer already at level 10 auto-convert to coins at
**5 / 10 / 25 per card** (Common / Rare / Epic). No dead drops, and it gives late-game chests
a floor value — CL does the same thing and it matters more than it sounds.

### 3.5 Stat effect — deliberately shallow

> **Superseded for the Phaser build** by strong power (`phaser-game/docs/ECONOMY.md` §4).
> The text below is the Unity design.

Each upgrade level grants **+2%** to that archer's stat block (speed, power, health), so
level 10 is **+18%** over level 1. Rarity sets the *base* stats; upgrades narrow but never
erase the gap. Skill must still decide matches — a maxed roster should feel like an edge,
not a guarantee.

This shallowness is what makes the card grind acceptable. Cricket League can afford steep
card curves because cards are the *only* progression; here the duel itself carries the game,
so cards pace collection without deciding fights.

> The shipped `RuntimeCharacterSelect.SoldierUnlockLevel = 5` gate is **removed** when this
> lands. Gating unlocks by level *and* coins was double-gating; tours carry the pacing now.
> Recorded in [`DECISIONS.md`](DECISIONS.md).

---

## 4. Tours — content gating

*(Cricket League parallel: the eight cities. Status: APPROVED, not built.)*

Eight tours gated by account level. Each is a matchmaking bracket, a reward multiplier and a theme.

| Tour | Name | Level gate | Coin × | Art |
|---|---|---|---|---|
| 1 | Forest | 1 | 1.00 | ✅ `arena_bg_forest` |
| 2 | Canyon | 3 | 1.20 | ✅ `arena_bg_canyon` |
| 3 | Fortress | 6 | 1.45 | ✅ `arena_bg_fortress` |
| 4 | Duel Grounds | 10 | 1.75 | ✅ `arena_bg_duel` |
| 5 | TBD | 15 | 2.10 | ⬜ needs art |
| 6 | TBD | 22 | 2.50 | ⬜ needs art |
| 7 | TBD | 32 | 3.00 | ⬜ needs art |
| 8 | TBD | 45 | 3.60 | ⬜ needs art |

Tours are a data table — **tours 5–8 ship when their art lands**; nothing else waits on them.
Until then the table simply ends at 4.

**Matchmaking impact:** the player's tour becomes a Photon room property alongside a level
band (±3, widening every 2s). The **10s bot fallback is unchanged** and already ships. The bot
is generated at the player's own Power:

```
Power = archerBaseStats(rarity) × (1 + 0.02 × (upgradeLevel − 1))
```

within ±5%, so a new player never faces a maxed roster and a maxed player never faces a
trivial bot. Since most matches early in a game's life are bot matches, this is what actually
guarantees the economy feels fair.

---

## 5. Account level & XP

*(Cricket League parallel: account level unlocking tours.)*

**Account level** reflects total XP from playing and gates content unlocks. Per-archer
upgrade level (§3) is a separate, coin-driven track.

### 5.1 Curve — SHIPPED, unchanged

```
XpToAdvance(L) = 100 + (L − 1) × 50      // 100, 150, 200, 250, …
```

Multi-level rollover in a single grant is SHIPPED (`ProfileManager.AddXp`).

### 5.2 XP sources

| Source | Today | Approved | Key |
|---|---|---|---|
| Match played | 20 | **25** | `xp_per_match` |
| Match won | +50 | **+75** | `xp_per_win` |

Win = 100 XP, loss = 25 XP. At a 50% win rate (62.5 avg):

| Milestone | XP | Matches | Approx hours @2.5min |
|---|---|---|---|
| Tour 8 unlocked (L45) | 51,700 | ~830 | ~35 h |
| Level cap (L50) | 63,700 | ~1,020 | ~42 h |

Both keys are RemoteConfig-tunable — treat these as a starting point, not the truth.

### 5.3 Level bounds

| Rule | Today | Approved |
|---|---|---|
| Minimum | 1 (SHIPPED — `PlayerProfile.level = 1`) | unchanged |
| Maximum | **uncapped** — `AddXp` advances while XP covers the next threshold | **cap at 50** via `max_account_level` |
| Overflow XP at cap | n/a | **1 XP → 1 coin**, so matches never stop paying |

Until the cap ships, **no "MAX" state may be displayed anywhere** — the code has no maximum.

### 5.4 Level rewards

| Reward | Status |
|---|---|
| `50 × level` coins every level | SHIPPED |
| +10 gems every 5th level | APPROVED |
| Tour unlock celebration at gate levels (1/3/6/10/15/22/32/45) | APPROVED |
| Level-up modal — new level, coin bonus, unlocks, tap to dismiss | SHIPPED — [`UI/LevelUpModal.cs`](../Assets/Scripts/UI/LevelUpModal.cs) |

---

## 6. Post-match rewards & chests

### 6.1 Match rewards — SHIPPED

```
coins = coins_per_match (10) + (won ? coins_per_win (25) : 0)
xp    = xp_per_match  (20) + (won ? xp_per_win  (50) : 0)
```

Granted by `ProfileManager.GrantMatchRewards(won, mode)` from **both** `GameManager` (online)
and `PracticeGameManager` (practice / bot fallback). Shown by the `RewardsStrip` on **victory
and defeat** (defeat muted to 0.7 alpha).

### 6.2 Reward chests — APPROVED

*(Cricket League parallel: timed player packs. This is the largest single build in the plan —
roughly as much UI as the roster, tours and shop combined.)*

| Tier | Timer | Coins (× tour) | Gems | **Cards** |
|---|---|---|---|---|
| Basic | 15 min | 150 | — | 8 |
| Silver | 1 h | 350 | — | 20 |
| Gold | 3 h | 700 | 3 | 45 |
| Epic | 8 h | 1,200 | 15 | 100 |

**Card rarity split per chest** — the guaranteed-rarity structure Cricket League uses, so
higher tiers feel categorically better rather than just bigger:

| Tier | Common | Rare | Epic |
|---|---|---|---|
| Basic | 100% | — | — |
| Silver | 85% | 15% | — |
| Gold | 70% | 25% | 5% |
| Epic | 55% | 33% | 12% |

Within a rarity, the specific archer is drawn uniformly across **all archers of that rarity,
owned or not** — locked archers accumulate progress toward their unlock (§3.2). Coin and gem
amounts are multiplied by the tour; **card counts are not**, so climbing tours accelerates
coins without trivialising collection.

- **4 chest slots.** A win grants a chest if a slot is free; full slots mean no chest — the
  pressure to open is the point.
- Only **one chest unlocks at a time**; the rest queue.
- **Skip cost:** `ceil(remaining_minutes / 10)` gems.
- **Tier roll:**

  | Condition | Basic | Silver | Gold | Epic |
  |---|---|---|---|---|
  | Win | 55% | 30% | 13% | 2% |
  | Win 5–0 (flawless) | 20% | 40% | 32% | 8% |

  Losses grant no chest. Tour does **not** change tier odds — it multiplies the coin payout
  only, so climbing tours rewards without making low tours pointless to replay.

> **Compliance OPEN:** these are randomised paid-skippable rewards. Several jurisdictions
> require published odds. No decision recorded on in-app odds disclosure — see §13.

---

## 7. Retention systems

*(Cricket League parallel: §5 of the reference.)*

| System | Rule | Status |
|---|---|---|
| **Hourly chest** | 100 coins, 60 min cooldown | SHIPPED — `ProfileManager.ClaimHourly` |
| **12-hour chest** | 600 coins + 5 gems, 12 h cooldown | SHIPPED — `ProfileManager.Claim12h` |
| Claim UI + countdown | `DailyRewardsScreen` + `Screen_LoginRewards` prefab, entered from the Main-Menu "FREE COINS" chip | SHIPPED |
| "Watch ad → double" on claim | — | OPEN — blocked on ads (§8) |
| **Daily deals** | 3 slots, rotating every 24h at UTC midnight, seeded by day so all clients agree without a server | APPROVED |
| Daily login streak | escalating rewards | Out of scope for now |
| Quests / challenges | — | Out of scope for now |

**Cooldown semantics (SHIPPED):** a never-claimed reward is available immediately
(`lastClaimTicks == 0` → available). Cooldowns are wall-clock from the last claim, stored as
UTC ticks — **not** calendar-day based, so there is no midnight reset and no streak concept.

**Daily deals slots (APPROVED):**

| Slot | Content | Priced in | Why |
|---|---|---|---|
| 1 | Coin bundle | gems | the gem → coin route |
| 2 | **Targeted archer card bundle** (10–40 cards, player picks the archer) | coins | the shop's coin sink, and the antidote to random chest drops |
| 3 | Premium item (Epic archer, gem-only cosmetic) | gems | the aspirational slot |

Purchased slots stay visibly sold-out until the next rotation.

**Slot 2 is the important one.** Chests drop cards at random across the whole roster; slot 2
is where a player converts coins into progress on the archer they actually want. Without it,
collection is pure luck and the coin surplus has nowhere to go. Rare/Epic card bundles may be
gem-priced instead when the rotation rolls them (§2.2).

---

## 8. Monetization

*(Cricket League parallel: §8 of the reference — hybrid F2P, ads + IAP.)*

> **Status: PROPOSAL awaiting your approval.** Nothing here is built. The numbers below are a
> concrete CL-modelled starting point to react to, not a decision already taken. Everything is
> RemoteConfig-tunable once built.

### 8.1 The shape

Cricket League runs **hybrid F2P**: ads carry the non-paying majority, IAP carries revenue,
and gems are the bridge between them. Gems are the *only* thing real money buys — money never
buys coins, cards or archers directly. That indirection is deliberate and we keep it.

```
real money ──► gems ──┬──► card bundles ──► roster
                      ├──► coin bundles ──► upgrades
                      ├──► chest skips   ──► time
                      └──► daily deals
     ads ──────────► coins, gems, chest skips  (same rewards, slower)
```

Every paid shortcut must also be reachable by playing. That is the F2P principle in §2.2, and
it is what keeps the game from reading as pay-to-win given upgrades affect stats (§3.5).

### 8.2 IAP — gem packs

CL's ladder shape: a cheap entry SKU at par value, rising bonus % as packs get larger.

| Pack | Gems | Price (USD) | Gems per $ | Bonus vs entry |
|---|---|---|---|---|
| Handful | 80 | $0.99 | 81 | — |
| Pouch | 250 | $2.99 | 84 | +3% |
| Bag | 500 | $4.99 | 100 | +24% |
| Chest | 1,200 | $9.99 | 120 | +49% |
| Crate | 2,500 | $19.99 | 125 | +55% |
| Vault | 6,500 | $49.99 | 130 | +61% |

**Non-gem SKU:**

| SKU | Price | Contents | Notes |
|---|---|---|---|
| Starter Bundle | $2.99 | 300 gems + 2,000 coins + one Rare archer | **once per account**, offered after the first 3 matches |

The Starter Bundle is the highest-converting SKU in this genre and the one worth building
first. Price it below the Bag so it reads as obviously good value.

**No "Remove Ads" SKU** — matching Cricket League, which doesn't sell one. Rewarded ads are
opt-in *rewards* the player actively wants, and interstitials are fenced hard enough (§8.4)
that there is little worth paying to remove. Selling it would also cannibalise interstitial
revenue from exactly the segment most likely to buy gems. Recorded in [`DECISIONS.md`](DECISIONS.md).

### 8.2b Rotating limited offers

CL's shop always carries a **timed bundle** above the plain ladder, and it converts far better
than the ladder alone — it is framed as a discount against a struck-through value, and it
expires.

| Property | Rule |
|---|---|
| Slots | 1 featured offer at a time |
| Rotation | daily, seeded by UTC day like the daily deals (§7) |
| Contents | a gem + card + coin mix, e.g. *Archer's Cache* — 500 gems · 40 cards · 5,000 coins |
| Price | $4.99 – $19.99 depending on the roll |
| Framing | "SAVE n%" against the equivalent à-la-carte gem cost |
| Limit | one purchase per rotation |

The saving must be **real** — computed against what the same contents would cost in gems at
ladder rates. A fake discount is the fastest way to lose a paying player's trust.

### 8.3 Rewarded ads — the free-player faucet

| Placement | Reward | Daily cap |
|---|---|---|
| Post-match: "Double your reward" | +35 coins (a win's worth) | 5 |
| Chest: "Skip for free" | one free skip | 1 |
| Hourly chest: "Claim 2×" | +100 coins | 3 |
| 12-hour chest: "Bonus gems" | +2 gems | 1 |

**Global cap: 6 rewarded views/day** across all placements, so the ad-watching path stays a
supplement rather than an alternative career. Every rewarded ad is **opt-in** — never
auto-play, never a countdown the player must sit through to continue.

**Placement matters as much as the reward.** Following CL, each offer sits *inline at the
moment the reward is granted*, not buried in a menu — see the design boards:
[`08_results_victory.svg`](../designs/08_results_victory.svg) (double coins),
[`12_login_rewards.svg`](../designs/12_login_rewards.svg) (2× the claim),
[`17_chests.svg`](../designs/17_chests.svg) (free skip beside the gem skip, so the paid and
free routes past the same timer are visible together).

### 8.4 Interstitials, challenges & achievements

**Interstitials** — the one placement that can genuinely hurt retention, so it is fenced:

- Every **3rd** match end (`interstitial_frequency`, currently a stale default of `2` read by
  nothing — set it to 3 when ads land).
- **Never** after a defeat in the player's first 3 matches of a session.
- **Never** during FTUE, and never in the first 24 h after install.
- Minimum 90 s between any two interstitials.

**Challenges** (CL parallel: daily/weekly challenges) — the currency faucet that gives players
a reason to open the app:

| Cadence | Example | Reward |
|---|---|---|
| Daily ×3 | "Win 2 matches", "Land 5 headshots", "Claim a chest" | 50–200 coins |
| Weekly ×1 | "Win 10 matches" | 10 gems |

**Achievements** — one-off, no reset: first headshot, first online win, first archer unlocked,
first maxed archer. 1–5 gems or 5–25 cards each.

### 8.5 Still genuinely open

| Question | Why it's not answered here |
|---|---|
| Ad mediation partner | A vendor/integration choice, not a design one |
| Revenue targets (ARPDAU / conversion / LTV) | Needs real DAU; without them §5.2's pacing can't be validated |
| Receipt validation & refund handling | Depends on the server-authority decision (§9.3) |
| Age rating & ad-content filtering | Depends on the mediation partner |
| Regional pricing | Store-tier defaults are fine to start |

**Hard dependency:** server-authoritative balances must land **before** any of this ships.
Balances are currently plaintext on the device (§9.3) — selling gems into a wallet anyone can
edit is not a risk worth taking.

---

## 9. Data model

### 9.1 Shipped (`PlayerProfile`)

```csharp
public int   schemaVersion = 1;   // ⚠ stale — see §14.2
public int   coins = 0;
public int   gems  = 0;
public long  lastHourlyClaimTicks = 0;   // DateTime.UtcNow.Ticks; 0 = never claimed
public long  last12hClaimTicks    = 0;
public int   level = 1;
public int   xp    = 0;           // within the current level
public int   matchesPlayed, matchesWon, totalKills;
public int[] ownedCharacters = { 0 };
```

Persisted as plain JSON at `Application.persistentDataPath/profile.json`, written atomically
(temp file + replace) so a crash mid-write cannot corrupt the save.

### 9.2 Approved additions — schema v2

```csharp
public int   schemaVersion = 2;

public int[] archerLevels = { 1 };   // upgrade level per archer id, 1..10
public int[] archerCards  = { 0 };   // collected cards per archer id — indexed by id,
                                     // NOT by owned-ness: locked archers accumulate too
public ChestSlot[] chestSlots = new ChestSlot[4];
public long  dailyDealsSeedDay = 0;  // UTC day number the rotation was seeded
public int[] purchasedDealSlots = {};
public int[] claimedAchievements = {};
public long  lastChallengeResetUtcDay = 0;
public int   adViewsToday = 0;       // against the §8.3 global cap
public long  adViewsDayUtc = 0;

[Serializable]
public struct ChestSlot
{
    public int  tier;             // 0 = empty, 1..4 = Basic..Epic
    public long unlockStartTicks; // 0 = not started
}
```

**`archerCards` is indexed by archer id across the whole catalogue**, not by the owned list.
A player can hold 30 cards for an archer they have never unlocked — that is the collect route
in §3.2 and the array must be sized for the full roster from day one, or the unlock progress
has nowhere to live.

**Migration v1 → v2:** additive only. `archerLevels` and `archerCards` fill to the catalogue
length with 1s and 0s respectively; chest slots empty; deals reseed. No existing field is
renamed or removed — the current save must keep loading.

**Derived, never stored:** current tour and the unlocked-tour list derive from `level`, so they
can never drift from it.

### 9.3 Economy integrity

Balances live in **plaintext JSON on the device** and are trivially editable. This is an
accepted risk while the game is pre-revenue and the economy is cosmetic-adjacent, but it is a
decision, not an oversight — recorded in [`DECISIONS.md`](DECISIONS.md). `CloudProfileStore`
(behind `CLOUD_SAVE_ENABLED`) is the seam where server authority would land, and **must** land
before IAP ships (§8).

---

## 10. RemoteConfig keys

Defaults in [`Analytics/RemoteConfig.cs`](../Assets/Scripts/Analytics/RemoteConfig.cs).
Authoritative list of what is actually wired: [`PROJECT_DOCUMENTATION.md` §7](PROJECT_DOCUMENTATION.md#7-tunable-config-remoteconfig-keys).

**Wired today:** `score_to_win`, `round_reset_delay_sec`, `coins_per_match`, `coins_per_win`,
`xp_per_match`, `xp_per_win`, `interstitial_frequency` *(unused)*, `rewarded_coins` *(unused)*.

### 10.1 ⚠ Shipped economy values that are NOT tunable

These are `const` in C# and require a rebuild to change:

| Value | Amount | Where |
|---|---|---|
| Hourly chest coins | 100 | `ProfileManager.HourlyRewardCoins` |
| 12h chest coins | 600 | `ProfileManager.TwelveHourRewardCoins` |
| 12h chest gems | 5 | `ProfileManager.TwelveHourRewardGems` |
| Level-up coin bonus | 50 × level | `ProfileManager.LevelUpCoins` |
| Soldier unlock cost | 500 | `RuntimeCharacterSelect.SoldierUnlockCost` |
| Soldier unlock level | 5 | `RuntimeCharacterSelect.SoldierUnlockLevel` |

This matters: **chests are the largest coin faucet in the game** (~1,200/day vs ~650 from
matches at 20 matches/day), and live-ops currently cannot touch them.

### 10.2 Keys to add

`coins_per_level_up`, `coins_hourly_login`, `coins_12h_login`, `gems_12h_login`,
`gems_per_milestone_level`, `milestone_level_interval`, `max_account_level`,
`overflow_xp_to_coins`, `tour_entry_fee_enabled`, `tour_coin_multipliers`,
`archer_unlock_costs`, `archer_upgrade_base`, `upgrade_stat_step`, `chest_slot_count`,
`chest_timer_minutes_<tier>`, `chest_coins_<tier>`, `chest_gems_<tier>`,
`chest_skip_gems_per_10min`, `gem_coin_bundle_rate`, `mm_level_band`,
`mm_band_widen_seconds`, `mm_bot_timeout_seconds`.

**Cards (§3):** `card_unlock_count_<rarity>`, `card_upgrade_costs_<rarity>` (the 9-step
table), `card_overflow_coins_<rarity>`, `chest_cards_<tier>`, `chest_card_rarity_split_<tier>`.

**Monetization (§8):** `rewarded_coins`, `rewarded_gems`, `rewarded_daily_cap`,
`rewarded_cap_<placement>`, `interstitial_frequency`, `interstitial_min_seconds`,
`interstitial_grace_hours`, `starter_bundle_enabled`, `challenge_coins_<id>`,
`challenge_gems_weekly`, `achievement_rewards`.

**Every number in this document is a default, not a constant.**

---

## 11. Analytics

Taxonomy: [`PROJECT_DOCUMENTATION.md` §8](PROJECT_DOCUMENTATION.md#8-analytics-event-taxonomy).

**Shipped:** `currency_earned` / `currency_spent` (params `amount`, `balance`, `reason`),
`level_up` (`level`), `match_end_reward` (`mode`, `local_won`, `coins`, `xp`).
User properties `level` and `coins` are set on every change.

**Gaps:**

- `currency_earned` / `currency_spent` carry **no `currency_type`** param, so coin and gem
  flows are indistinguishable in reporting. Add `currency_type: coin | gem`.
- No `gems` user property, so gem balance cannot be used for segmentation.

**Events to add with their features:**

| Event | Params |
|---|---|
| `archer_unlocked` | `archer_id`, `rarity`, `cost`, `currency` (`coins` \| `gems` \| `cards`) |
| `archer_upgraded` | `archer_id`, `from_level`, `to_level`, `coin_cost`, `card_cost` |
| `cards_earned` / `cards_spent` | `archer_id`, `rarity`, `amount`, `balance`, `reason` |
| `cards_overflow_converted` | `archer_id`, `cards`, `coins_granted` |
| `ad_watched` | `placement`, `reward_type`, `amount`, `views_today` |
| `iap_purchased` | `sku`, `price_usd`, `gems`, `is_first_purchase` |
| `challenge_completed` / `achievement_claimed` | `id`, `coins`, `gems`, `cards` |
| `tour_unlocked` | `tour_id`, `level` |
| `chest_earned` / `chest_opened` / `chest_skipped` | `tier`, `slot`, `gems_spent` |
| `deal_purchased` | `slot`, `item_id`, `price`, `currency` |
| `login_reward_claimed` | `type` (hourly \| 12h), `coins`, `gems` |
| `match_start` (extend) | `tour_id`, `opponent_is_bot`, `power_delta` |

`power_delta` is how the §4 bot-mirroring claim gets verified in the wild.

---

## 12. Alignment with Cricket League

The economy now tracks Cricket League closely. What matches, and the few places we still differ:

### 12.1 Matched

| Cricket League | Stick Archer |
|---|---|
| Coins from matches, hourly + 12h login chests | ✅ same, same amounts (100 / 600 + 5 gems) |
| Gems as the only real-money purchase | ✅ §8.1 — money buys gems, gems buy everything else |
| **Duplicate cards + coins drive upgrades** | ✅ §3.3 — adopted in full |
| **Cards also unlock characters** | ✅ §3.2 — collect route alongside the coin route |
| Timed card packs / chests with rarity splits | ✅ §6.2 — 4 tiers, 4 slots, gem skip |
| Tours gated by account level, higher = more coins | ✅ §4 — 8 tours, ×1.00 → ×3.60 |
| Rotating daily deals | ✅ §7 — 3 slots, UTC-midnight reseed |
| Account link gem bonus | ✅ §2.2 — 100 gems (blocked on cloud save) |
| Challenges + achievements as currency faucets | ✅ §8.4 |
| Rewarded ads and interstitials | ✅ §8.3, §8.4 |
| Rotating timed offers in the shop | ✅ §8.2b |
| **No remove-ads SKU** | ✅ matched — CL doesn't sell one either |
| IAP gem ladder with rising bonus % | ✅ §8.2 |

### 12.2 Still deliberately different

| Cricket League | Stick Archer | Why |
|---|---|---|
| Match entry fees in some modes | **Designed but off by default** | Strong coin sink, but it punishes losing streaks — the players most likely to churn. Enable via `tour_entry_fee_enabled` once real retention data exists. |
| Equipment meta (bats, balls) affecting play | **Not adopted** | Arrow/bow types would change the skill expression of the core duel. The +2% upgrade step (§3.5) is the deliberate ceiling on stat influence. |
| Deep per-card stat scaling | **+2% per level, +18% at max** | CL can afford steep power curves because cards *are* the game; here the duel carries it. Cards pace collection without deciding fights. |
| Character-level unlock gating | **Tours gate by level; cards/coins gate archers** | Gating one unlock by both level and cost was double-gating. |

**Not adopted for now:** battle pass, leaderboards, clans, seasons, Spin & Win. Catalogued in
[`CRICKET_LEAGUE_REFERENCE.md`](CRICKET_LEAGUE_REFERENCE.md) §12 as later phases.

---

## 13. Open product decisions

| # | Question | Options | Blocks |
|---|---|---|---|
| 1 | Sign off the **§8.2 IAP ladder** as specced? | approve · adjust prices · adjust gem counts | Monetization build |
| 2 | Sign off the **§8.3 rewarded-ad placements and caps**? | approve · fewer placements · lower caps | Monetization build |
| 2b | Sign off dropping the **remove-ads SKU** (CL parity)? | approve · add it back at $4.99 | Monetization build |
| 3 | Sign off the **§3.3 card curve** (989 / 495 / 246 cards to max)? | approve · gentler · steeper | Roster build |
| 4 | Starter gems for **existing** saves on the v2 migration? | 0 · 10 · one-time grant | schema v2 |
| 5 | Publish chest odds in-app? | Yes (safest — several jurisdictions require it) · No | Chests (§6.2) |
| 6 | Revenue targets (ARPDAU / conversion / LTV) to balance against | — | Validating §5.2 and §8 |
| 7 | Server authority for balances before IAP? | **Required** (recommended) · accept client trust | §9.3, §8 |
| 8 | Ad mediation partner | — | §8.3 |

**Resolved, do not re-litigate:** rewards show on **both** result screens; level cap **50**
with 1 XP → 1 coin overflow; account level only, no per-character account level; **cards +
coins drive upgrades (CL parity — reversed from the earlier coins-only decision)**; entry fees
off by default; Soldier's level gate removed when the roster lands; **money buys gems only**,
never cards or archers directly.

---

## 14. Known defects in shipped economy code

### 14.1 ~~Level-up coins bypass `AddCoins`~~ — fixed 2026-11-14

[`ProfileManager.AddXp`](../Assets/Scripts/Progression/ProfileManager.cs) used to write
`Profile.coins += reward;` directly instead of calling `AddCoins(reward, "level_up")`, which
violated the §2.3 rule and meant no `currency_earned` event fired for level-up coins. Now
routed through `AddCoins(reward, "level_up")`, so the event fires like every other faucet.

### 14.2 `schemaVersion` is stale

`PlayerProfile.schemaVersion` is still `1` although `gems`, `lastHourlyClaimTicks` and
`last12hClaimTicks` were added after v1 shipped. `JsonUtility` defaults the missing fields to
`0` so nothing crashes, but the version field now lies and the v2 migration cannot distinguish
a true v1 save from a v1-labelled one. Resolve alongside open decision #1.

### 14.3 Match stall blocks the whole loop

Matches have been observed stalling in Play mode — twice, once at 0–2 (~8 min) and once at 0–4
match point (~4 min), both archers alive and the score frozen. Tracked in
[`designs/UI_AUDIT.md`](../designs/UI_AUDIT.md) §1.5. **Every reward in this economy is gated
behind a match completing**, so this outranks any economy work.

---

## 15. Feature stories & acceptance criteria

| ID | Player story | Status | Acceptance criteria |
|---|---|---|---|
| ECO-01 | I earn coins and XP when I finish a match. | ✅ | Loss grants `coins_per_match` + `xp_per_match`; win adds the win keys; rewards persist. |
| ECO-02 | I can spend coins only when I can afford it. | ✅ API / 🟡 one sink | `TrySpendCoins` returns false with no balance change; successful spend logs analytics and saves. |
| ECO-03 | I have a gems wallet. | ✅ wallet / ⬜ sinks | `gems` field, `AddGems`, `TrySpendGems`, badge display and persistence all exist. **No sink exists yet.** |
| ECO-04 | I know every way coins can be earned. | ✅ | §2.1 — five shipped sources, all documented. |
| ECO-05 | I know every way gems can be earned. | 🟡 | §2.2 — one shipped source (12h chest); the rest await §3/§6. |
| ECO-06 | My level starts valid and progresses predictably. | ✅ | Minimum 1; curve `100 + (L−1)×50`; multi-level rollover works. |
| ECO-07 | I understand the max-level rule. | ✅ | Code is uncapped; no "MAX" UI until `max_account_level` ships. Cap of 50 approved. |
| ECO-08 | New content unlocks at required levels. | 🟡 | Only Soldier @ LV5 exists; tour table approved, not built. |
| ECO-09 | I see a satisfying level-up moment. | ✅ | `OnLevelUp` opens `LevelUpModal` with new level and coin bonus; blocks input until dismissed. |
| ECO-10 | I see rewards clearly after a match. | ✅ | `RewardsStrip` shows coins + XP on victory and defeat without overlapping the score card. |
| ECO-11 | I can claim timed login rewards. | ✅ | Hourly and 12h timers persist across launches; ready/locked states and countdowns display; claims grant once per cooldown. |
| ECO-12 | I can complete quests for extra rewards. | ⬜ | Out of scope (§12). |
| ECO-13 | I can spend in a shop / daily deals. | ⬜ | Approved (§7); shop screen not built. |
| ECO-16 | I collect cards for archers I don't own yet, and see how close I am. | ⬜ | Cards accrue per archer id regardless of ownership; roster shows `n / unlockCards` on locked archers; reaching the threshold unlocks without coins. |
| ECO-17 | Cards I can't use are never wasted. | ⬜ | Cards for a level-10 archer auto-convert to coins at the §3.4 rate and log `cards_overflow_converted`. |
| ECO-18 | I can buy gems, and anything gems buy I could also earn. | ⬜ | Every gem sink has a coin, card or time route (§2.2). Real money buys gems only — never cards or archers (§8.1). |
| ECO-19 | Ads are always my choice. | ⬜ | Every rewarded ad is opt-in; interstitials respect the §8.4 fences (never post-defeat early in a session, never in FTUE, ≥90 s apart) and the global 6/day rewarded cap holds. |
| ECO-14 | Live-ops can tune the economy without a rebuild. | 🟡 | Match keys are tunable; **chest, level-up and unlock values are not** (§10.1). |
| ECO-15 | Save migration is safe. | 🟡 | v1 saves load; `schemaVersion` is stale (§14.2) and the v2 starter-gem rule is undecided (§13 #1). |

---

## 16. Verification checklist

Run in Play mode (Practice needs no Photon setup) after any economy change:

- [ ] Fresh profile starts `coins=0`, `gems=0`, `level=1`, `xp=0`, owns character 0 only
- [ ] Win a practice match → coins and XP increase; badge updates live
- [ ] Level-up fires the modal and a `level_up` analytics event
- [ ] Insufficient coins → `TrySpendCoins` returns false, balance unchanged, UI shows the locked state
- [ ] Hourly claim unavailable until 60 min elapsed; countdown text ticks
- [ ] 12h claim grants both coins and gems; gem count on the badge rises
- [ ] Relaunch the app → all balances and claim timers persist in `profile.json`
- [ ] Changing `coins_per_win` via RemoteConfig affects the next match with no rebuild

---

## 17. References

- [`CRICKET_LEAGUE_REFERENCE.md`](CRICKET_LEAGUE_REFERENCE.md) — the feature study this doc's structure follows
- [`docs/superpowers/specs/2026-08-02-economy-progression-design.md`](../docs/superpowers/specs/2026-08-02-economy-progression-design.md) — full approved plan, build phases, asset manifest
- [`PROJECT_DOCUMENTATION.md` §3](PROJECT_DOCUMENTATION.md#3-implementation-status-matrix) — authoritative status
- [`DECISIONS.md`](DECISIONS.md) — why the deviations in §12 were chosen
- [`GAMEPLAY_SYSTEMS.md` §11](GAMEPLAY_SYSTEMS.md) — post-match reward flow in code
- [`Assets/Scripts/Progression/README.md`](../Assets/Scripts/Progression/README.md) — code architecture
- [`designs/specs/11_progression_economy.md`](../designs/specs/11_progression_economy.md) — which screen shows which currency
