# Design — Economy, Roster, Tours & Progression

**Date:** 2026-08-02 · **Status:** Approved design, not yet implemented
**Supersedes the open parts of:** [`Documentation/FEATURES_COINS_GEMS_LEVEL.md`](../../../Documentation/FEATURES_COINS_GEMS_LEVEL.md)
**Reference:** [`Documentation/CRICKET_LEAGUE_REFERENCE.md`](../../../Documentation/CRICKET_LEAGUE_REFERENCE.md)

---

## 1. Why this exists

Stick Archer already earns currency well and spends it almost not at all.

| Currency | Earn paths in code today | Spend paths in code today |
|---|---|---|
| Coins | match 10, win +25, level-up 50×level, hourly chest 100, 12h chest 600 | **one** — unlock Soldier, 500, once |
| Gems | 12h chest, 5 | **zero** |

An idle player collects ~100/hr plus ~1,200/day from chests against a single 500-coin
sink. Coins stop meaning anything inside a day; gems have never had anything to buy.

This spec closes that: a **roster to buy and upgrade** (the coin sink), **tours** that
pace access and multiply rewards, and **four gem sinks**. The win condition
(first to 5) and the 10s bot fallback are unchanged — both already ship.

### 1.1 Design stance

Follow Cricket League's structure wherever it fits a 1v1 archery duel. One deliberate
deviation is recorded in §11.

---

## 2. The loop

```
Play match (in a Tour) ──► coins + XP ──► level up ──► unlock next Tour
        │                                                      │
        └──► chest ──► coins / gems                            ▼
                                                    higher coin multiplier
   coins ──► unlock & upgrade archers ──► higher Power ──► win more
   gems  ──► daily deals · chest skips · Epic archer · coin bundles
```

**Tour** is the connective tissue: it is simultaneously the matchmaking bracket, the
reward multiplier and the visual theme, gated by account level — the same role cities
play in Cricket League.

---

## 3. Currencies

### 3.1 Coins (soft)

| Source | Amount | RemoteConfig key | Status |
|---|---|---|---|
| Match played | 10 × tour multiplier | `coins_per_match` | exists |
| Match won | +25 × tour multiplier | `coins_per_win` | exists |
| Level up | 50 × level | `coins_per_level_up` | exists (hard-coded) |
| Hourly chest | 100 | `coins_hourly_login` | exists |
| 12-hour chest | 600 | `coins_12h_login` | exists |
| Reward chest | 150–1,200 by tier × tour | `chest_coins_<tier>` | new |
| XP overflow past level 50 | 1 coin per XP | `overflow_xp_to_coins` | new |
| Gem → coin bundle | 100 gems → 10,000 | `gem_coin_bundle_rate` | new |

**Sinks:** archer unlocks, archer upgrades, coin-priced daily deals. Full detail §4.

### 3.2 Gems (hard)

| Source | Amount | Status |
|---|---|---|
| 12-hour chest | 5 | exists |
| Level milestone (every 5th level) | 10 | new |
| Gold / Epic reward chests | 3–15 | new |
| IAP packs | — | Phase 5 |

| Sink | Cost |
|---|---|
| Chest skip | `ceil(remaining_minutes / 10)` gems |
| Daily deal (premium slot) | 50–400 |
| Epic archer direct purchase | 450 |
| Coin bundle | 100 gems → 10,000 coins |

**Rule (unchanged):** every mutation goes through `ProfileManager.AddCoins` /
`TrySpendCoins` / `AddGems` / `TrySpendGems` with a `reason` string. No balance may go
negative; `TrySpend*` returns `false` and changes nothing when unaffordable.

---

## 4. Roster — the coin sink

**6 archers × 10 upgrade levels.** The roster is **data, not code**: a
`ScriptableObject` table (`ArcherDefinition[]`). Adding a seventh archer is a row plus
art, never a code change.

### 4.1 Catalogue

| # | Rarity | Archer | Unlock | Notes |
|---|---|---|---|---|
| 0 | Common | Adventurer | free | owned at install (current default) |
| 1 | Common | Soldier | 500 coins | keeps today's `SoldierUnlockCost` |
| 2 | Rare | TBD art | 2,500 coins | |
| 3 | Rare | TBD art | 4,000 coins | |
| 4 | Rare | TBD art | 6,000 coins | |
| 5 | Epic | TBD art | 12,000 coins **or** 450 gems **or** 125 cards | |

> The existing `RuntimeCharacterSelect.SoldierUnlockLevel = 5` level gate is **removed**.
> Gating unlocks by both level *and* coins was double-gating; tours now carry the pacing.

### 4.2 Upgrades

Levels **1 → 10** per archer. Cost to go from level *L* to *L+1*:

```
upgradeCost(rarity, L) = base(rarity) × L
base: Common 100 · Rare 250 · Epic 500
```

| Rarity | Full 1→10 | Count | Subtotal |
|---|---|---|---|
| Common | 4,500 | 2 | 9,000 |
| Rare | 11,250 | 3 | 33,750 |
| Epic | 22,500 | 1 | 22,500 |
| **Upgrades total** | | | **65,250** |
| **Unlocks total** | | | **25,000** |
| **Grand total** | | | **90,250 coins** |

### 4.3 Stat effect — deliberately shallow

Each upgrade level grants **+2%** to that archer's stat block (speed, power, health),
so level 10 is **+18%** over level 1. Rarity sets the *base* stats; upgrades narrow but
never erase the gap.

This is intentionally small. Skill must still decide matches — a maxed roster should
feel like an edge, not a guarantee. `Power` (§6.2) exists so the bot can mirror it.

---

## 5. Tours

Eight tours, gated by account level. Each is a matchmaking bracket, a reward
multiplier and a theme.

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

Tours are a data table. **Tours 5–8 ship when their art lands**; nothing else waits on
them. Until then the table simply ends at 4.

**Entry fees:** designed but **off by default** (`tour_entry_fee_enabled = false`).
Cricket League charges entry in some modes; it is a strong coin sink but punishes
losing streaks. Ship without, enable later if the economy runs hot.

---

## 6. Matchmaking

Unchanged in spirit — first to 5, 10s bot fallback — with tour added as the bracket.

### 6.1 Human pairing

1. Player presses PLAY → match runs in the **currently selected tour**. Selection
   persists in the profile and **defaults to the highest unlocked tour**; the player may
   pick any lower unlocked tour from the tour screen (lower tours pay less but are the
   same difficulty, since the bot mirrors Power either way).
2. Photon room matched on room properties `tour` and a **level band** (±3 levels).
3. Band widens by ±3 every 2s.
4. At **10s**, no human found → spawn bot. *(Existing behaviour; the widening band is new.)*

### 6.2 Bot fallback — mirrors the player

This is what actually guarantees fairness, because most matches early in a game's life
are bot matches.

The bot is generated **at the player's own Power**:

```
Power = archerBaseStats(rarity) × (1 + 0.02 × (upgradeLevel − 1))
```

The bot picks a roster archer and an upgrade level whose Power lands within ±5% of the
player's, in the player's tour, and keeps its existing human-like behaviour
(`AIController`, `BotOpponentRoster` for name + avatar). A new player never faces a
maxed roster; a maxed player never faces a trivial bot.

> **Known bug, must fix before this ships:** matches currently stall — observed twice in
> Play-mode testing, once at 0–2 (~8 min) and once at 0–4 match point (~4 min), both
> archers alive and the score frozen. Tracked in
> [`designs/UI_AUDIT.md`](../../../designs/UI_AUDIT.md) §1.5. A stalled match blocks the
> entire reward loop this spec depends on.

---

## 7. Level progression

### 7.1 Curve

Keep the existing formula:

```
XpToAdvance(level) = 100 + (level − 1) × 50      // 100, 150, 200, …
```

**Cap: level 50.** Total XP to reach it: **63,700**.

### 7.2 XP rebalance

Current rates make the cap too distant. Raise them:

| Key | Today | New |
|---|---|---|
| `xp_per_match` | 20 | 25 |
| `xp_per_win` | 50 | 75 |

Win = 100 XP, loss = 25 XP. At a 50% win rate (62.5 avg):

| Milestone | XP | Matches | Approx hours @2.5min |
|---|---|---|---|
| Tour 8 unlocked (L45) | 51,700 | ~830 | ~35 h |
| Level cap (L50) | 63,700 | ~1,020 | ~42 h |

Both are RemoteConfig-tunable — treat these as the starting point, not the truth.

### 7.3 Level rewards

- **Every level:** `50 × level` coins *(exists)*
- **Every 5th level:** +10 gems *(new)*
- **Gate levels (1/3/6/10/15/22/32/45):** tour unlock celebration in the level-up modal
- **At level 50:** further XP converts **1 XP → 1 coin**, so matches never stop paying.
  This replaces today's uncapped level growth.

### 7.4 Economy sanity check

Daily active player, ~20 matches in tour 3 (×1.45), chests claimed:

| Source | Coins/day |
|---|---|
| Matches | ~650 |
| Hourly chests (~4 claims) | ~400 |
| 12h chests (×2) | 1,200 |
| **Total** | **~2,250** |

Full roster (90,250) ≈ **40 days**. Gems ≈ 10/day + milestones ≈ 300/month, so the Epic
archer at 450 gems is ~6 weeks — or buyable in coins. That is the intended pacing.

---

## 8. Reward chests

| Tier | Timer | Coins (× tour) | Gems |
|---|---|---|---|
| Basic | 15 min | 150 | — |
| Silver | 1 h | 350 | — |
| Gold | 3 h | 700 | 3 |
| Epic | 8 h | 1,200 | 15 |

- **4 chest slots.** A win grants a chest if a slot is free; full slots mean no chest
  (the pressure to open is the point).
- Only **one chest unlocks at a time**; the rest queue.
- **Skip cost:** `ceil(remaining_minutes / 10)` gems.
- **Tier roll** — explicit, so it can be tuned and tested:
  | Condition | Basic | Silver | Gold | Epic |
  |---|---|---|---|---|
  | Win | 55% | 30% | 13% | 2% |
  | Win 5–0 (flawless) | 20% | 40% | 32% | 8% |

  Losses grant no chest. Tour does **not** change the tier odds — it multiplies the
  coin payout only (§8 table), so climbing tours is rewarding without making low tours
  pointless to replay.

This is the largest build in the spec — roughly as much UI as phases 1–3 combined.

---

## 9. Shop & daily deals

Three slots, rotating every 24h at UTC midnight, seeded by day so all clients agree
without a server:

| Slot | Content | Priced in |
|---|---|---|
| 1 | Coin bundle | gems |
| 2 | Archer upgrade discount, or cosmetic | coins |
| 3 | Premium item (Epic archer, gem-only cosmetic) | gems |

Purchased slots stay visibly sold-out until the next rotation.

---

## 10. Data model

`PlayerProfile` → **schemaVersion 2**. Additive only; `LocalProfileStore` migrates on load.

```csharp
public int   schemaVersion = 2;

// NEW
public int[] archerLevels = { 1 };   // upgrade level per owned archer, 1..10
public ChestSlot[] chestSlots = new ChestSlot[4];
public long  dailyDealsSeedDay = 0;  // UTC day number the current rotation was seeded
public int[] purchasedDealSlots = {};

[Serializable]
public struct ChestSlot
{
    public int  tier;             // 0 = empty, 1..4 = Basic..Epic
    public long unlockStartTicks; // 0 = not started
}
```

**Migration (v1 → v2):** `archerLevels` fills to `ownedCharacters.Length` with 1s;
chest slots empty; deals reseed. No existing field is renamed or removed — the current
save must keep loading, which is why this is additive.

**Derived, never stored:** current tour and unlocked-tour list derive from `level`, so
they can never drift from it.

---

## 11. Deliberate deviation from Cricket League

> ⚠️ **SUPERSEDED 2026-08-02.** The project owner elected full Cricket League parity: archer
> cards now drive both unlocks and upgrades. See
> [`Documentation/FEATURES_COINS_GEMS_LEVEL.md` §3](../../../Documentation/FEATURES_COINS_GEMS_LEVEL.md)
> and the reversal record in [`Documentation/DECISIONS.md`](../../../Documentation/DECISIONS.md).
> The reasoning below is kept because it names the real costs that decision re-accepts.

**No duplicate-card / shard system.** Cricket League upgrades cards by collecting
duplicates plus coins. That needs chests to drop cards, a shard balance per archer, and
a second progress bar on every card.

Here, upgrades cost **coins only**. Rationale: it is a large system, and it makes
upgrades feel gated by luck rather than play. If true parity is wanted later, shards
slot in as a second upgrade cost without changing the roster table.

---

## 12. RemoteConfig keys

Existing: `coins_per_match`, `coins_per_win`, `xp_per_match`, `xp_per_win`.

New: `coins_per_level_up`, `gems_per_milestone_level`, `milestone_level_interval`,
`max_account_level`, `overflow_xp_to_coins`, `tour_entry_fee_enabled`,
`tour_coin_multipliers`, `archer_unlock_costs`, `archer_upgrade_base`,
`upgrade_stat_step`, `chest_slot_count`, `chest_timer_minutes_<tier>`,
`chest_coins_<tier>`, `chest_gems_<tier>`, `chest_skip_gems_per_10min`,
`gem_coin_bundle_rate`, `mm_level_band`, `mm_band_widen_seconds`, `mm_bot_timeout_seconds`.

Every number in this spec is a default, not a constant.

## 13. Analytics

Existing `currency_earned` / `currency_spent` / `level_up` cover most of it. Add:

| Event | Params |
|---|---|
| `archer_unlocked` | `archer_id`, `rarity`, `cost`, `currency` |
| `archer_upgraded` | `archer_id`, `from_level`, `to_level`, `cost` |
| `tour_unlocked` | `tour_id`, `level` |
| `chest_earned` / `chest_opened` / `chest_skipped` | `tier`, `slot`, `gems_spent` |
| `deal_purchased` | `slot`, `item_id`, `price`, `currency` |
| `match_start` | add `tour_id`, `opponent_is_bot`, `power_delta` |

`power_delta` is how we verify §6.2 actually keeps matches fair in the wild.

---

## 14. Asset manifest — what you need to provide

Everything below is art/audio; none of it blocks Phase 1 code.

**Archers (blocks §4 — highest priority)**
- 4 archer sprite sets, one per new archer (ids 2–5), each with `idle` / `charge` /
  `fire` / `ragdoll`, matching the existing `Player1_Adventurer` set's size and pivot.
- 6 portrait avatars (128²) for roster cards, HUD and matchmaking — 2 exist
  (`avatar_p1`, `avatar_p2`), 4 needed.

**Tours (blocks §5 tours 5–8)**
- 4 arena backgrounds matching `arena_bg_forest` / `_canyon` / `_fortress` / `_duel`.
- 8 tour thumbnails (256²) for the tour-select screen.

**Chests (blocks §8)**
- 4 chest icons — Basic / Silver / Gold / Epic. Two exist (`chest_hourly`, `chest_mega`)
  and can be reused for two tiers.

**Shop & roster UI (blocks §4, §9)**
- 3 rarity frames — Common / Rare / Epic (9-sliced, in the existing `Chrome` style).
- Upgrade/star pip icon.
- Gem-bundle and coin-bundle icons.
- "Sold out" / owned ribbon.

Existing and reusable: `coin`, `gem`, `lock`, `star`, `check`, all `btn_shell_*` and
`panel_shell_*` chrome.

---

## 15. Build phases

| Phase | Scope | Depends on |
|---|---|---|
| **1** | Roster table, upgrade costs, Shop/Roster UI, profile schema v2 | archer art (can stub with existing 2) |
| **2** | Tours: gates, multipliers, MM bracket, bot Power mirror | **match-stall bug fixed first** |
| **3** | Daily deals, Epic gem purchase, coin bundles | Phase 1 |
| **4** | Chests: slots, timers, gem skip | Phase 1, chest art |
| **5** | IAP gem packs | real DAU |

Phase 1 alone fixes the stated problem — coins become meaningful. Phases 2–4 are
retention depth.

---

## 16. Out of scope

Quests/challenges, battle pass, leaderboards, clans, seasons, Spin & Win, rewarded ads.
All are in `CRICKET_LEAGUE_REFERENCE.md` §12 as later phases; none are needed to make
the currency loop work.

---

## 17. Doc updates required on implementation

- `Documentation/PROJECT_DOCUMENTATION.md` §3 — status matrix is the single source of truth.
- `Documentation/FEATURES_COINS_GEMS_LEVEL.md` — correct the stale rows (it still claims
  gems are absent from `PlayerProfile` and that hourly/12h chests are unbuilt; both shipped).
- `Documentation/GAMEPLAY_SYSTEMS.md` — reward formulas and tour multipliers.
- `Documentation/DECISIONS.md` — the no-shards deviation (§11) and the removal of the
  Soldier level gate (§4.1).
