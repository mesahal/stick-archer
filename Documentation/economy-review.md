# Stick Archer — economy & combat review sheet

> Review copy for the owner (2026-11-29). Numbers come from `phaser-game/src/economy/data.ts`,
> `phaser-game/src/economy/stats.ts` and `phaser-game/docs/ECONOMY.md`, which stay the source of truth.
> Write corrections inline (e.g. `> CHANGE: …`) and Claude will apply them to the code and ECONOMY.md.

**"× tour"** = multiplied by the tour's coin multiplier: Forest 1.0 · Canyon 1.2 · Fortress 1.45 · Duel Grounds 1.75.
Rows marked *(planned)* are not built yet.

---

## 1. Ways to EARN

### 1.1 Coins

| Action | Amount | Limit |
|---|---|---|
| Play an online or bot match (lose) | 10 × tour | 40 paid matches/day |
| Win an online or bot match | 35 × tour (10 + 25) | same |
| Practice vs computer | **0** — training only (no coins, XP, chest or record) | — |
| Friendly duel with a friend | **0** (XP only) | — |
| Open a chest | Silver 150 · Gold 350 · Platinum 700 · Epic 1,200 (× tour) | 4 chest slots |
| Hourly free coins | 100 | every 60 min |
| 12-hour free coins | 600 (+5 gems) | every 12 h |
| Level up (profile) | 50 × new level (Lv 2 = 100, Lv 10 = 500) | each level |
| XP after max level 50 | 1 coin per XP | — |
| Daily challenge | 50–200 each | 3 a day |
| Friend gift | 20 each | collect up to 10/day |
| Extra cards on a maxed archer | 5 / 10 / 25 / 60 per card (Common / Rare / Epic / Legendary) | — |
| Shop coin bundle | 10,000 coins for 100 gems | 1/day |
| *(planned)* Rewarded ad "Double coins" | +35 × tour | 5/day |
| *(planned)* Rewarded ad on hourly chest | +100 | 3/day |

### 1.2 Gems

| Action | Amount | Limit |
|---|---|---|
| 12-hour free coins | 5 | 2/day |
| Platinum / Epic chest | 3 / 15 | per chest |
| Every 5th profile level | 10 | Lv 5, 10, 15… |
| Weekly challenge | 10 each | 3 a week |
| Achievements | 5–50 each (19 achievements) | one time each |
| **Link a Google account** | **100** | once |
| *(planned)* Rewarded ad "Bonus gems" | 2 | 1/day |
| *(planned)* Gem packs (Google Play) | 80 / 250 / 500 / 1,200 / 2,500 / 6,500 for $0.99 / $2.99 / $4.99 / $9.99 / $19.99 / $49.99 | — |

### 1.3 Cards and XP

| Source | Amount |
|---|---|
| Chest cards | Silver 8 · Gold 20 · Platinum 45 · Epic 100 (rarity mix in §3) |
| Daily challenge "Open 2 chests" | +5 cards |
| Weekly challenge "Open 10 chests" | +20 cards |
| Achievement "Unlock a new archer" | +20 cards |
| Shop daily deals | cards for coins or gems (§2) |
| XP per match | lose 25 · win 100 (practice 0; friendly duel same as online) |

### 1.4 Daily and weekly challenges

| Daily (3 offered a day) | Reward |
|---|---|
| Win 2 duels | 100 coins |
| Win 4 duels | 200 coins |
| Land 5 headshots | 150 coins |
| Land 3 headshots in one match | 200 coins |
| Win without losing a round | 200 coins |
| Win a duel in your highest tour | 150 coins |
| Hit a bird | 50 coins |
| Open 2 chests | 100 coins + 5 cards |
| Play 5 duels | 100 coins |
| Win with a Rare-or-better archer | 150 coins |
| Play a friend | 100 coins |
| Send 3 gifts | 50 coins |

| Weekly | Reward |
|---|---|
| Win 15 duels | 10 gems |
| Land 30 headshots | 10 gems |
| Open 10 chests | 10 gems + 20 cards |

### 1.5 Achievements (one time each)

| Achievement | Reward |
|---|---|
| First win | 5 gems |
| First headshot | 5 gems |
| Win 10 duels | 10 gems |
| Win 100 duels | 25 gems |
| Win 1,000 duels | 50 gems |
| Land 100 headshots | 10 gems |
| Land 1,000 headshots | 25 gems |
| Win 5–0 | 10 gems |
| Unlock a new archer | 20 cards |
| Unlock every Rare | 25 gems |
| Max an archer to level 10 | 25 gems |
| Reach the Duel Grounds | 10 gems |
| Reach level 10 | 10 gems |
| Reach level 25 | 15 gems |
| Reach level 50 | 25 gems |
| Open 50 chests | 15 gems |
| Link a Google account | 100 gems |
| Add 5 friends | 10 gems |
| Win 10 friendly duels | 10 gems |

---

## 2. Ways to SPEND

| Spend on | Coins | Gems |
|---|---|---|
| **Unlock archer** (needs its unlock cards too, or buy directly) | Soldier 500 · Ranger 2,500 · Hunter 4,000 · Knight 6,000 · Shadow 12,000 · Phoenix 30,000 | Shadow 450 · Phoenix 1,200 (direct buy) |
| **Upgrade archer** | doubles each level (§4.2) | — |
| Skip a chest timer | — | 1 gem per 10 minutes left |
| Shop: cards for an archer you pick | Common 20 cards / 400 · Rare 6 / 1,000 · Epic 3 / 1,500 · Legendary 1 / 3,000 | — |
| Shop: gem card bundle | — | per card: Common 2 · Rare 6 · Epic 15 · Legendary 40 |
| Shop: coin bundle | — | 100 gems → 10,000 coins |
| Shop: refresh daily deals | — | 20 (1/day) |
| Match entry fee | **none** — no coins at stake | — |

---

## 3. Chests

| Chest | Unlock time | Coins | Gems | Cards | Card rarity mix |
|---|---|---|---|---|---|
| Silver | 15 min | 150 | 0 | 8 | 100% Common |
| Gold | 1 h | 350 | 0 | 20 | 85% Common · 15% Rare |
| Platinum | 3 h | 700 | 3 | 45 | 70% C · 24% R · 5% Epic · 1% Legendary |
| Epic | 8 h | 1,200 | 15 | 100 | 55% C · 30% R · 12% E · 3% L |

- **Only a win gives a chest.** Normal win odds: Silver 55% · Gold 30% · Platinum 13% · Epic 2%.
- **A 5–0 win** improves them to 20% · 40% · 32% · 8%.
- **4 slots.** With all 4 full, no chest is given.
- **Skip:** 1 gem per 10 minutes left.

---

## 4. Archers, cards and upgrades

### 4.1 Starting stats (level 1)

| Rarity | Archers | Health | Damage × | Draw time (s) | Cards to unlock |
|---|---|---|---|---|---|
| Common | Adventurer (free), Soldier | 100 | 1.00 | 1.5 | 20 |
| Rare | Ranger, Hunter, Knight | 110 | 1.08 | 1.4 | 50 |
| Epic | Shadow | 120 | 1.15 | 1.3 | 125 |
| Legendary | Phoenix | 130 | 1.22 | 1.2 | 250 |

**Each upgrade level** (max level 10) adds **+5% health, +4% damage, −3% draw time**, measured from the level-1 value.

### 4.2 Upgrade cost (level L → L+1)

| Level → | 1→2 | 2→3 | 3→4 | 4→5 | 5→6 | 6→7 | 7→8 | 8→9 | 9→10 | **Total** |
|---|---|---|---|---|---|---|---|---|---|---|
| Common cards | 2 | 4 | 8 | 15 | 30 | 60 | 120 | 250 | 500 | 989 |
| Common coins | 100 | 200 | 400 | 800 | 1,600 | 3,200 | 6,400 | 12,800 | 25,600 | 51,100 |
| Rare cards | 1 | 2 | 4 | 8 | 15 | 30 | 60 | 125 | 250 | 495 |
| Rare coins | 250 | 500 | 1,000 | 2,000 | 4,000 | 8,000 | 16,000 | 32,000 | 64,000 | 127,750 |
| Epic cards | 1 | 1 | 2 | 4 | 8 | 15 | 30 | 60 | 125 | 246 |
| Epic coins | 500 | 1,000 | 2,000 | 4,000 | 8,000 | 16,000 | 32,000 | 64,000 | 128,000 | 255,500 |
| Legendary cards | 1 | 1 | 1 | 2 | 4 | 8 | 15 | 30 | 60 | 122 |
| Legendary coins | 1,000 | 2,000 | 4,000 | 8,000 | 16,000 | 32,000 | 64,000 | 128,000 | 256,000 | 511,000 |

### 4.3 Power (the matchmaking strength number)

Power = 1000 × (health ÷ 100) × damage × (1.5 ÷ draw time)

| | Level 1 | Level 10 |
|---|---|---|
| Common (Adventurer) | 1,000 (100 HP, 1.00×, 1.50 s) | ~2,700 (145 HP, 1.36×, 1.10 s) |
| Legendary (Phoenix) | ~1,980 (130 HP, 1.22×, 1.20 s) | ~5,350 (189 HP, 1.66×, 0.88 s) |

---

## 5. Combat rules

| Rule | Value |
|---|---|
| Win a match | first to **5 kills** |
| Body hit | **30 × shooter's damage** |
| Leg hit | **15 × shooter's damage** |
| **Headshot** | **always kills**, whatever the health or upgrades |
| Example: Lv 1 Common vs Lv 1 Common | 4 body hits **or** 7 leg hits **or** 1 headshot |
| Example: Lv 1 Common vs Lv 10 Legendary (189 HP) | 7 body hits, or still **1 headshot** |
| Draw (charge) | hold to draw; full power after the archer's draw time (1.5 s → 0.88 s) |
| Arrow speed | 6 → 18 m/s by charge (not upgradable) |
| Aim | the bow sways automatically (−30° to +58°); timing the release is the skill |
| Each round | new random wind (±0.96 m/s²) and gravity (0.5–1.5 × normal), never shown |
| After a kill | 2 s, then both archers respawn |
| Matchmaking | pairs similar Power; a bot fills in after 10–15 s |

---

## 6. Profile level and tours

| Item | Rule |
|---|---|
| XP to next level | 100 + (level − 1) × 50 (Lv 1→2: 100 XP · Lv 9→10: 500 XP) |
| Max level | 50 |
| Tours unlock at | Forest Lv 1 · Canyon Lv 3 · Fortress Lv 6 · Duel Grounds Lv 10 |
| Tour coin multiplier | 1.0 · 1.2 · 1.45 · 1.75 |

---

## 7. Planned monetization (not built)

| Item | Rule |
|---|---|
| Rewarded ads | opt-in, max 6/day: Double coins (+35 × tour, 5/day) · Chest speed-up (1/day) · Hourly 2× (+100, 3/day) · Bonus gems (+2, 1/day) |
| Interstitial ads | max one every 3rd match end, 90 s apart; never in the first 24 h, after a friendly duel, during a match, or after a loss in the first 3 matches of a session |
| Gem packs | Handful 80 / $0.99 · Pouch 250 / $2.99 · Bag 500 / $4.99 · Chest 1,200 / $9.99 · Crate 2,500 / $19.99 · Vault 6,500 / $49.99 |
| Starter bundle | $2.99 once: 300 gems + 5,000 coins + 50 cards for a Rare of your choice |
| Halal rules | money buys gems only; never random chests; no entry fees or stakes; honest prices; ad categories filtered |
