# Stick Archer economy — Phaser build

> **Status: approved 2026-11-27; built** (`src/economy/`, status in
> `Documentation/PROJECT_DOCUMENTATION.md` §3): roster of 20 (phase A of C, 2026-12-15; art in progress), power stats,
> 8 tours, chests, daily deals, challenges, achievements, match rewards, server authority
> through the `eco` Cloud Function (§13, deployed to `stick-archer-ea654` in asia-south1), anti-cheat, friends,
> private duels and gifts (§10). Not built: Remote Config (§14.2; the tables are constants in
> `src/economy/data.ts`), IAP and ads (§11).
> Modelled on Miniclip's *Cricket League*, with the changes in §1.
>
> **2026-12-26, numbers from CL's shipped config:** Cricket League 1.38.0's bundled default config replaced three sets of estimates
> (designs/research/cricket-league-numbers-vs-stick-archer.md §4, items 1–3): card steps for Common / Rare / Epic (Common Lv5→6
> is 50, not 40), Common upgrade coins at CL's cheapest table (500 / 1,000 / 3,000 … 220,000, so the first upgrades are cheaper),
> and chest timers Gold **8 h** and Platinum **12 h** (CL's boxes are exactly 3 h / 8 h / 12 h; 4 h 4 m and 8 h 12 m were countdowns
> caught mid-timer). A chest already unlocking keeps the time it started with. Rare / Epic coins stay below CL's, because we charge
> no entry fees. The §12 pacing model was not re-run for this change.
>
> **2026-12-15, roster phase A (supersedes the older "roster of 7", "four tours" and tour 5–8 notes below):** the roster is **20 archers, 7 bows, 8 arrows and 8 tours** (target 60 archers in three phases; DECISIONS "Roster size"). 13 new archers (names our own): Common SCOUT, WOODSMAN, TRAPPER, SAILOR, NOMAD, MILITIA; Rare FALCONER, DUELIST, MERCENARY; Epic SAMURAI, WARLOCK, ASSASSIN; Legendary DRAGOON, so the rarities are **Common 8 / Rare 6 / Epic 4 / Legendary 2**. Duel stats still depend on rarity only (§4.2), so a new archer changes the collection and the look, not the balance. **No draw gating:** any archer can drop at any tour; "Find it in Tour N" on a locked roster card is a display hint (`unlockTour`), not a rule. Chests, wild cards and daily gem cards pick uniformly inside a rarity, so with the bigger pools **each single archer's card is rarer**: a given Rare archer gets about 1 card in 6 of the Rare cards (was 1 in 3), a Common 1 in 8 (was 1 in 2), an Epic 1 in 4 (was every Epic card, there was one), a Legendary 1 in 2 (was all). Collecting the whole roster takes longer; the days to max one archer you already own do not change. Pacing was **not** re-run (see §12). New bows ASHWOOD (Common, +2 HP, +1 speed) and GALE (Epic, +8 HP, +5.5 speed) and new arrows FLINT (Common), BRONZE (Rare), THUNDER (Epic); gear draws pick uniformly inside a rarity too. Tours 5–8 (frozen pass, desert ruins, volcano rim, sky citadel) are built (§5). Art: the new archers, gear and arenas are generated separately; until their files land the game ships placeholders only on dev machines (art.test.ts is the guard).
>
> **2026-12-15, the owner's tour prize ladder (supersedes slice (b) at tours 1–4 and the "tours 5–8 payouts decided" note):** a win pays **50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins at tours 1–8** (a loss pays 0), `matchMult` 0.5 / 1 / 2 / 5 / 10 / 20 / 50 / 100 on `coinsPerWin` 100. CL's net wins (100 … 240,000) assume an entry fee that cancels most of a prize; we stake nothing (§11.6), so copying them floods coins and makes coin-bought items too easy, and the gem coin packs (50 coins a gem) would stop mattering. Tour 8 pays 20 times tour 4. Chests, ads and the wheel use `mult`, not `matchMult`, so they do not change. Engaged income from wins at tour 4 falls (about 30,000 to 5,000 coins a day at 10 wins) and at tour 1 from 1,000 to 500, while a tour 7–8 player earns more than the old 4,500–5,000. Every coin-gated step (upgrades, unlocks) is slower for a tour 1–4 player and faster for a tour 7–8 player. **Pacing was not re-run**; the figures quoted in §12 for tours 1–8 are history. Existing saves are untouched (coins are balances). A client built before this change shows the old amount on its Tours cards while the server pays the new one.
>
> **2026-12-14, Cricket League parity slice (b):** a rewarded match pays only a win, at Cricket League's *net* win per tour (their prize minus entry fee): 100 / 250 / 1,000 / 3,000 coins in tours 1–4 (planned 10,000 / 30,000 / 95,000 / 240,000 in tours 5–8), and a loss pays 0 coins. Hourly chest 100, Free Rewards ladder rows 1–2 150 / 250 at tour 1 rising evenly to 750 / 850 at tour 8, result-screen ad +100 × tour, friend gift 100, start 2,000 coins and 20 gems. Plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md`; observed CL numbers: `Documentation/CRICKET_LEAGUE_REFERENCE.md` §17. The 2026-12-07 note below is superseded for these numbers.
>
> **2026-12-15, chests match Cricket League's packs (plan `docs/superpowers/plans/2026-12-15-chest-cl-parity.md`):** card rarity is now rolled **per pack, not per card** (CL's odds screens: "17% a Rare" means the pack has a 17% chance of one Rare), Gold has 2 to 3 gems and Platinum 3 to 4 (was a fixed 2 and 4), Gold unlocks in 4 h 4 m, and the gear in a chest is a list of Common bows and arrows (§8) instead of one grant. Basic, Gold (CL Deluxe) and Platinum (CL Elite) are CL's seen numbers; **Epic (CL Superstar) stays an estimate**, CL never showed it. Our uses per bow or arrow are also an estimate. Platinum coins stay 600 × tour (CL says "up to 900"). Only chests changed.
>
> **2026-12-14, parity slice (c):** chests are sized to Cricket League's packs (3 / 9 / 20 / 45 cards, 3 h / 4 h / 8 h / 12 h; est. for the top two), the single-card gem prices are CL's (10 / 75 / 250 / 600, one card per deal), coins cost 50 per gem, the challenge pack bar is 500 points and opens Epic-table contents, challenge coins are 300–1,000, and the wheel pays 250 or 10,000 coins, 10 gems, a Silver / Gold / Platinum chest or gear. Plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md` §6–§7.
>
> **2026-12-14, parity slice (d):** archer upgrade cards and coins are Cricket League's steps (Common Lv1→2 4 cards / 1,500 coins … Lv8→9 200 cards / 150,000 coins; Rare 4 cards / 50,000 coins at Lv1→2; Epic 4 cards / 150,000 coins at Lv2→3; the steps between and Legendary are fitted), coin unlocks are Rare 50,000 · Epic 150,000 · Legendary 400,000, the Archers screen shows CL's small SKILL scale (Common 1 → 45, Rare 10 → 68, Epic 20 → 99, Legendary 30 → 120 est.) while matchmaking and bots keep using the real strength index, and a new upgrade-points bar pays fixed rewards. No saves are rescaled (§4.4). Plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md` §3–§5.
>
> **2026-12-14, parity slice (e):** the account XP curve is Cricket League's: **136 XP from level 1, +117 a level (about 10,000 at level 85)**, and the level cap is **100** (it was 100 + 50 per level, cap 50). Everything else about levels is unchanged until a CL screenshot shows it: 500 × level coins per level, 10 gems every 5th, 25 XP a match + 75 for a win, tour unlock levels 1 / 3 / 6 / 10 (planned 15 / 22 / 32 / 45). Plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md` §2.
>
> **2026-12-14, parity slice (f):** the gem packs are Cricket League's amounts per price step, **200 / 600 / 1,400 / 3,000 / 8,000 / 20,000 gems for $0.99 / $2.99 / $5.99 / $11.99 / $29.99 / $59.99** (they were 80 … 6,500 for $0.99 … $49.99), so a dollar buys about 2.5 to 2.6 times the gems it did. The Epic and Legendary archers cost 1,000 and 2,500 gems (were 450 and 1,200). The Starter Bundle gives 720 gems (was 300). Play product ids became `gems_200` … `gems_20000`: nothing had been created in the Play Console yet, so no live product changed. Plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md` §8.
>
> **2026-12-14, tours 5–8 payouts decided:** a win at the planned tours 5 / 6 / 7 / 8 pays **3,500 / 4,000 / 4,500 / 5,000 coins** (a loss pays 0), not CL's 10,000 / 30,000 / 95,000 / 240,000. CL's amounts are net of an entry fee that cancels most of a prize; with no stake they would pay 100,000 to 2.4 million coins a day. Tour 8 now earns about 1.7 times tour 4. See §5 and DECISIONS.
>
> **2026-12-14, parity slice (j), shop prices read off the level-85 account (CRICKET_LEAGUE_REFERENCE.md §17.12):** **wild cards** cost about 20 / 150 / 500 gems a card, so the three wild cards are now **5 cards for 100, 4 for 600, 4 for 2,000 gems** (was 10 / 10 / 5 cards for 100 / 750 / 1,250), still once per rarity per day. The shop **gear packs** (bows and arrows) are now bought with **gems in three stacks** (bows 5 / 15 / 35, arrows 10 / 50 / 100) at CL's bat and ball prices, instead of one small pack for coins; a stack picker opens from the tile. Gems buy a known item, so §11.6 still holds. Not matched: CL's bats and balls carry Skill / Range / Timing / Delivery stats and 2 items a tier; ours keep one bow and one arrow per tier with their existing HP, speed, damage and wind effects (a new stat set would change duel balance and both referees). No coin sink was removed except the old coin gear pack.
>
> **2026-12-14, parity slice (i), from the level-85 account (CRICKET_LEAGUE_REFERENCE.md §17.10–17.11):** Common Lv6→7 is **100 cards / 40,000 coins** and Lv9→10 **250 / 220,000** (Common cards now 4·6·10·20·40·100·150·200·250); Rare Lv4→5 **15 cards / 100,000** (the later Rare coins follow: 120k, 140k…); Epic Lv1→2 **150,000** coins. The PLATINUM chest (CL's Elite) is **13 cards, 600 coins, 4 gems, 8 h 12 m**. The daily wheel pays **35% coins, 43% gems, 22% a pack** (10 wedges: coins 250/500/1,000/10,000, gems 3/5/10, Silver/Gold/Platinum chest; the gear and card wedges are gone). Friends show a title by level (Trainee 4, Virtuoso 22, Expert 29, Professional 55). Pacing was **not** re-run with the model (its script timed out); by hand the Common card total moves 770→780, Rare 280→283, Common coins −40,000, and a Platinum chest carries 7 fewer cards, so days-to-max barely move. Not adopted: tiered league prizes and clubs (bigger features), Fortune Shot odds, the P-bar crown reward.
>
> **2026-12-14, parity slice (h), from a live first session on a real phone (CRICKET_LEAGUE_REFERENCE.md §17.9):** the tours unlock at levels **1 / 3 / 5 / 8** (planned tours 5–8: 10 / 12 / 14 / 16; they were 1 / 3 / 6 / 10 / 15 / 22 / 32 / 45), a **loss pays 50 XP** (was 25; a win stays 100, an estimate because a win was not seen), the XP bar needs **136 at level 1 and 240 at level 2** (it is now a gentle curve, about 10,000 at level 85), and **reaching level 2 pays 20 gems and no coins**. The engaged player reaches tour 4 on day 3 and the planned tour 8 on day 9.
>
> **2026-12-14, parity slice (g):** the weekly leaderboard now pays **Cricket League's League-tab prizes in coins**: 1st 5,000 · 2nd 2,500 · 3rd–6th 1,000 · 7th–20th 250, collected once from the RANK screen after the week closes (§9.9). CL's Country and World tabs (gem prizes) are not built.
>
> **2026-12-07 rescale:** every flat coin number is ×10 (prices, chests, hourly, ladder, deals, challenges, wheel, gifts), and a rewarded match pays by a new, much steeper per-tour `matchMult` (§5): a win is 50 / 125 / 500 / 1,500 coins in tours 1–4, about half of what Cricket League's entry-fee tours net per win. Still no entry fee and nothing staked (DECISIONS.md "No entry fees"). Gem prices and amounts are unchanged. Starting coins 2,500.
> Supersedes the Unity-era `FEATURES_COINS_GEMS_LEVEL.md` (removed with the Unity project; in git
> history), the source of several tables reused here. Decisions:
> `Documentation/DECISIONS.md` ("strong power", "server-authoritative economy", "economy scope").
>
> **Every number here is a Remote Config default (§14), not a constant.** Pacing figures (§12)
> come from an expected-value model of these exact tables.

---

## 1. Goals, and what we change from Cricket League

**Goals:** a free player always has something worth doing in 2 minutes; paying is a shortcut,
never the only door; a match is still decided mostly by aim and timing.

| Cricket League | Stick Archer | Why |
|---|---|---|
| Coins, gems, player cards | ✅ same three resources | proven loop |
| Cards + coins unlock and upgrade characters | ✅ same | collection is the long-term spine |
| **Strong stat growth from upgrades** | ✅ adopted — up to +45% health, +30% damage, +9% arrow speed at Common level 10 (§4) | owner decision: upgrades must feel powerful |
| Cities (tours) gated by level, higher = more coins | ✅ 8 tours (§5) | |
| Timed card packs | ✅ 4 chest tiers, 4 slots (§8) | |
| Daily deals, rotating offers, gem IAP ladder | ✅ (§9, §11) | |
| Challenges, achievements, friends | ✅ (§9, §10) | owner decision |
| — | **Headshot always kills**, whatever the target's health | the counterweight to strong power: skill can beat stats |
| Leagues / trophies | ✅ weekly coin prizes for the top 20 (§9.9, 2026-12-14); no trophies or tiers | CL's League tab prizes, coins only |
| Elite Pass | ⏸ not now | owner decision — later phases |
| Equipment (bats, balls) | ✅ **bows and arrows** (§4.6), consumable, capped well below archer levels | owner decision 2026-11-30, reverses the earlier ❌ (DECISIONS "Bows and arrows change gameplay") |
| Entry fees in some modes | ❌ off | punishes losing streaks — the players most likely to quit |
| Friendly matches with rewards | **Friendly duels pay XP only** | stops two friends farming coins off each other |
| Pack odds in small print | **Odds screen in-app** (§8) | Google Play and several countries require disclosure |
| Bots fill empty queues | **Disguised bots matched to your power** (§5) | owner decision; fairness comes from the power match |
| Client-side wallet | **Server owns every balance** (§13) | real money needs it |

---

## 2. The loop

```
                ┌──────── coins · XP · chest (on a win) ────────┐
 play a duel ───┤                                                │
                └──► level up ──► new tour ──► bigger coin multiplier
                                                                 │
 chest ──► cards + coins ──► unlock / upgrade archers ──► more Power ──► win more, higher tours
 challenges · achievements · friend gifts · daily chests ──► coins / gems / cards
 gems ──► wild cards · card bundles · coin packs · daily deals
 real money ──► gems (only)            rewarded ads ──► coins · gems · a free chest skip
```

Coins pace the early game; **cards pace the long game** — they are the one thing that can only
come from chests, deals and goals, and the one thing money never buys directly.

---

## 3. Currencies

Three resources. Every change goes through one server function with a `reason` (§13); no
balance can go negative; every gem sink has a free route.

### 3.1 Coins (soft)

| Faucet | Amount | Cap / gate | Key |
|---|---|---|---|
| Match played (online, bot) | 0 (a loss pays no coins) | rewarded-match cap §7 | `coins_per_match` |
| Match won (online, bot) | 100 × tour match × (100 at tour 1, 3,000 at tour 4, §5) | same | `coins_per_win` |
| Practice vs computer | **0** — training only (owner decision 2026-11-29) | — | — |
| Chests | 100 / 170 / 700 / 1,500 × tour | slots + timers §8 | `chest_coins_<tier>` |
| Hourly chest | 100 | 60 min cooldown, server time | `coins_hourly` |
| Free Rewards ladder | 150 / 250 at tour 1 → 750 / 850 at tour 8 | 4 rewarded ads in order, 12 h window (§11.3) | — |
| Level up | 500 × new level | per level | `coins_per_level_up` |
| XP past level 100 | 10 coins per XP | — | `overflow_xp_to_coins` |
| Rewarded ad "double reward" | +100 × tour | 5/day | `rewarded_coins` |
| Daily challenges | 300–1,000 each | 3/day | §9 |
| Friend gifts | 100 each | receive ≤ 10/day | `gift_coins` |
| Surplus cards on a maxed archer | 50 / 100 / 250 / 600 per card | — | `card_overflow_coins_<rarity>` |
| Gem → coin bundle | 100 gems → 5,000 coins (50 coins per gem) | 1/day in daily deals | `gem_coin_bundle_rate` |

| Sink | Cost |
|---|---|
| Archer unlock (coin route) | Common 5,000 · Rare 50,000 each · Epic 150,000 · Legendary 400,000 (§4.4) |
| Archer upgrade | a per-level table, Common 500 … 220,000 up to Legendary 200,000 … 1,300,000 (§4.4) |
| Daily deal: targeted cards | 400–3,000 (§9.2) |

### 3.2 Gems (hard)

| Faucet | Amount | Cap | Key |
|---|---|---|---|
| Free Rewards ladder (row 4) | 5 | once per 12 h window | — |
| Gold / Epic chest | 3 / 15 | slots | `chest_gems_<tier>` |
| Every 5th level | 10 | — | `gems_per_milestone_level` |
| Weekly challenge | 10 | 1/week | `challenge_gems_weekly` |
| Achievements | 2–25 each | one-time (§9.4) | |
| Rewarded ad "bonus gems" | 2 | 1/day | `rewarded_gems` |
| **Link a Google account** | **100, once** | once per account | `gems_account_link` |
| IAP | 80 – 6,500 | §11 | |

| Sink | Cost |
|---|---|
| Wild card (§9.8) | 100 / 600 / 2,000 gems (Common +5 / Rare +4 / Epic +4 cards; slice j), once per rarity per day |
| Coin pack (§9.8) | 100 / 500 / 1,500 gems → 5,000 / 25,000 / 75,000 coins |
| Targeted card deal | one card for 10 / 75 / 250 / 600 gems by rarity (§9.2) |
| Coin bundle | 100 gems → 5,000 coins |
| Epic archer direct buy | 1,000 gems |
| Legendary archer direct buy | 2,500 gems |
| Extra daily-deal refresh | 20 gems, 1/day |

### 3.3 Archer cards

One count **per archer**, including archers you don't own yet (they fill your unlock bar).
Earned from chests (main source), daily deals, achievements and challenges. Spent on unlocks and
upgrades together with coins. Cards for a maxed archer convert to coins automatically. **Never
sold for money directly** — money buys gems, gems buy card bundles.

---

## 4. Archers and power

### 4.1 Roster

A data table (`ARCHERS` in `data.ts`), so adding an archer is a row plus art (4 sprites, a portrait; `art.test.ts` checks the files).
20 archers since phase A (2026-12-15). Duel stats depend only on the rarity (§4.2); the names are our own.
"Find it in" is the tour shown on a locked card, display only: **no archer is gated to a tour in the draws.**

| Rarity | Archers (Find it in Tour) | Unlock |
|---|---|---|
| Common (8) | ADVENTURER (owned at install), SOLDIER (1), SCOUT (1), WOODSMAN (1), TRAPPER (2), SAILOR (2), NOMAD (3), MILITIA (3) | 5,000 coins (Adventurer free) |
| Rare (6) | RANGER (1), HUNTER (2), KNIGHT (3), FALCONER (3), DUELIST (4), MERCENARY (5) | 50,000 coins |
| Epic (4) | SHADOW (4), SAMURAI (5), WARLOCK (6), ASSASSIN (7) | 150,000 coins **or** 1,000 gems |
| Legendary (2) | PHOENIX (8), DRAGOON (8) | 400,000 coins **or** 2,500 gems |

Pools: a chest card, a wild card or a daily gem card picks the rarity first, then uniformly among that rarity's archers
(`archersOf`, `rollChest`), so every extra archer makes each card of its rarity rarer. 60 archers is the target in phases B and C (20 more each).

Buying with coins keeps any cards already collected; they go into the upgrade track. Each unlock
also grants 1 card of that archer.

### 4.2 Stats

Three stats per archer, all **whole numbers** (changed 2026-12-06 to read like Cricket League's
stat bars; before that they were multipliers and seconds). They replace the fixed values
(`MAX_HP = 100`, `DAMAGE`) in `src/config.ts`:

| Stat | Meaning |
|---|---|
| **Health** | HP at the start of a round |
| **Damage** | HP a **body** hit takes off (a leg hit is half) |
| **Arrow speed** | Index where 100 = the Common level-1 arrow; the bow's speed stacks on top (§4.6) |

| Rarity | Health (+ per level) | Damage (+ per level) | Arrow speed (+ per level) |
|---|---|---|---|
| Common | 100 (+5) | 30 (+1) | 100 (+1) |
| Rare | 110 (+6) | 32 (+1) | 102 (+1) |
| Epic | 120 (+6) | 35 (+1) | 104 (+1) |
| Legendary | 130 (+7) | 37 (+1) | 106 (+1) |

At level 10: Common 145 / 39 / 109, Rare 164 / 41 / 111, Epic 174 / 44 / 113, Legendary
193 / 46 / 115. The numbers live in `RARITY_BASE` (`src/economy/data.ts`).

**A headshot always kills**, whatever the target's health — the rule that keeps a skilled shot
stronger than any stat line. **Draw time is no longer an archer stat**: every archer takes 1.5 s
to full power, with any bow (a bow now gives extra health instead, §4.6). Arrow speed scales both ends of the charge range
(`6–18` → `6·s – 18·s`), so a faster arrow flies flatter, drops less and feels less wind. The
trajectory preview, the host's speed check and the AI already read the per-player factor.

### 4.3 Skill

Shown on every archer card and used in matchmaking (it was called Power, on a 1,000-point scale,
before 2026-12-06; the code still calls it `powerOf`):

```
Skill = round(100 × ∛( health/100 × damage/30 × arrowSpeed/100 × gear factor ))
```

The cube root (a geometric mean) keeps the old product's ordering but reads like an average of the
three stats: a Common level 1 with Starter gear is **100**. The Archers screen shows it as
`SKILL: 100 +3 (out of 127)` — the gain for the next level, and the archer's level-10 value.

| Rarity | Level 1 | Level 5 | Level 10 |
|---|---|---|---|
| Common | 100 | 112 | 127 |
| Rare | 106 | 119 | 136 |
| Epic | 113 | 126 | 142 |
| Legendary | 119 | 133 | 150 |

What that means in a duel (body hits to kill, full-power shots, no misses; every draw is 1.5 s):

| | vs Common L1 | vs Common L10 | vs Legendary L10 |
|---|---|---|---|
| **Common L1** (30 dmg) | 4 hits (6.0 s) | 5 hits (7.5 s) | 7 hits (10.5 s) |
| **Common L10** (39 dmg) | 3 hits (4.5 s) | — | — |
| **Legendary L10** (46 dmg) | 3 hits (4.5 s) | — | — |

Strong, as intended — which is why matchmaking matches on Power, the strength index above (§5) and headshots ignore it.
Because the scale is about 100–150, a band of ±15% on the old scale is about **±5%** now (the cube
root shrinks percentages by a third); the bot band is **±2%** (§5).

### 4.3b The Skill number players read

The Archers screen shows `SKILL: n +gain (out of max)` on Cricket League's small linear scale (`skillOf`, `src/economy/stats.ts`): Common 1 → 45, Rare 10 → 68, Epic 20 → 99, Legendary 30 → 120 (est.) over levels 1–10, plus a few points for gear (a third of the gear's gain in the strength index). The two scales order archers the same way but space them differently (a Rare level 1 and an Epic level 1 are 10 Skill points apart and about 7 Power points apart), so a band of Skill points would not mean the same thing as the Power bands in §5. **Matchmaking, bots, presence and the Friends and Profile "Power" still use the strength index (`powerOf`)**; the plan's idea of matching on the display scale was dropped for that reason.

### 4.4 Unlock and upgrade costs

Cricket League's steps (parity slice d, 2026-12-14; CL's shipped config 2026-12-26). Index = the level you are leaving (Lv1→2 first).
Card steps for Common, Rare and Epic and the Common coin steps are **CL 1.38.0's bundled `upgradeTemplates`** (designs/research/
cricket-league-numbers-vs-stick-archer.md). `est.` = our own number, not taken from CL.

```
cards  Common     4 · 6 · 10 · 20 · 50 · 100 · 150 · 200 · 250               = 790
       Rare       4 · 6 · 10 · 15 · 25 · 40 · 60 · 80 · 100                  = 340
       Epic       3 · 4 · 6 · 10 · 14 · 20 · 25 · 30 · 50                    = 162
       Legendary  2 · 3 · 4 · 6 · 8 · 12 · 18 · 25 · 35 (all est.; CL has no Legendary) = 113
coins  Common     500 · 1,000 · 3,000 · 8,000 · 20,000 · 40,000 · 80,000 · 150,000 · 220,000 = 522,500 (CL's cheapest Common table)
       Rare       50,000 · 55,000 · 65,000 · 100,000 · 120,000 · 140,000 · 170,000 · 220,000 · 300,000 (est.) = 1,220,000
       Epic       150,000 · 150,000 · 190,000 · 240,000 · 300,000 · 380,000 · 480,000 · 600,000 · 750,000 (est.) = 3,240,000
       Legendary  200,000 · 260,000 · 330,000 · 420,000 · 530,000 · 670,000 · 840,000 · 1,050,000 · 1,300,000 (all est.) = 5,600,000
unlock by cards      removed (2026-12-06): archers are unlocked with coins or gems only. The engine and
                     server reject the route ("Bad route"); locked cards show LOCKED, no progress bar
unlock by coins      Common 5,000 · Rare 50,000 · Epic 150,000 · Legendary 400,000 (gems unchanged: 450 / 1,200)
```

The estimated steps were tuned so the pacing check below lands near the old targets; they move when CL screenshots show the real ones. The tables are `UPGRADE_CARDS` and `UPGRADE_COINS` in `src/economy/data.ts` (the coin cost is now a table, not
`base × 2^(L−1)`). **No save is rescaled:** levels, cards and coins keep their meaning, and cards beyond what a
level needs still turn into coins when the archer is maxed, so the plan's `rescaleToV2` migration turned out to be
unnecessary (DECISIONS "Cricket League parity, slice (d)").

**Surplus cards** on a level-10 archer convert to coins at 50 / 100 / 250 / 600 per card.

### 4.4b Upgrade points

Cricket League's "P" bar, shown at the top of the Archers screen as `UPGRADE POINTS 0/30 · 5 gems`. Every upgrade adds points by the archer's rarity: **Common +10 · Rare +50 · Epic +100 · Legendary +200** (CL showed +10 / +50 / +100). A full bar pays its **fixed, listed reward** (never random) and the extra points carry into the next bar:

| Bar | Points | Reward |
|---|---|---|
| 1 | 30 | 5 gems |
| 2 | 150 | 2,500 coins |
| 3 | 300 | 10 gems |
| 4 | 500 | 5,000 coins |
| 5 and after | 750 | 15 gems (the last bar repeats) |

Bar sizes 30 and 150 were seen in CL; the rest, and every reward, are estimates. State: `eco.upgrade { points, bar }`; the reward is paid by `upgrade` itself and returned as `bonus`. Constants: `UPGRADE_POINTS` in `data.ts`.

### 4.5 What this changes in the online duel

- The referee (`src/net/match.ts` `reportHit`) computes damage from the **shooter's damage ×**
  and checks it against the **victim's health**, instead of the fixed `DAMAGE` / `MAX_HP`.
- A player's archer and level travel with them into the room as a **loadout token signed by the
  server** (§13.4), so a modified client can't claim a maxed archer it doesn't own. The host
  verifies the signature before the match starts.
- `validateFire` (`src/net/protocol.ts`) keeps its speed check unchanged — arrow speed isn't a
  stat — and gains a draw-time check: a shot can't be released sooner after the previous one than
  that archer can draw. *(Since §4.6 the speed check is per seat: `18.05 × the bow's speed ×`.)*

Each rarity brings a signature ability (PROJECT_DOCUMENTATION §4 Combat): Common Steady Aim, Rare Hawk Eye, Epic Heavy Arrow, Legendary Split Shot. It comes from the archer's rarity, so `src/economy/data.ts` is unchanged.

### 4.6 Bows and arrows (equipment)

**Owner decision 2026-11-30**, after Cricket League's bats and balls. Each player equips one bow
and one arrow. They change the duel, in practice, bot and online play alike.

| Bow | Rarity | Extra health | Arrow speed |
|---|---|---|---|
| Training Bow | Starter (∞) | — | — |
| Oak Longbow | Common | +3 HP | +2 |
| Ashwood Bow (phase A) | Common | +2 HP | +1 |
| Falcon Bow | Rare | +6 HP | +4 |
| Storm Bow | Epic | +9 HP | +6 |
| Gale Bow (phase A) | Epic | +8 HP | +5.5 (stored ×1.055) |
| Dragonbone Bow | Legendary | +12 HP | +8 |

| Arrow | Rarity | Damage (body hit, for a 30-damage archer) | Wind resistance |
|---|---|---|---|
| Wooden Arrow | Starter (∞) | — | — |
| Iron Arrow | Common | +1 HP | +10 |
| Flint Arrow (phase A) | Common | +1 HP (×1.02) | +5 |
| Steel Arrow | Rare | +2 HP | +20 |
| Bronze Arrow (phase A) | Rare | +2 HP (×1.06) | +15 |
| Obsidian Arrow | Epic | +4 HP | +30 |
| Thunder Arrow (phase A) | Epic | +3 HP (×1.10) | +25 |
| Starfire Arrow | Legendary | +5 HP | +40 |

Whole numbers, more is better (changed 2026-12-06; before that a bow cut draw time by 3–12% and an
arrow's wind showed as `−10%`, which players couldn't read). Extra health is HP added to the
archer's Health for the match. Arrow speed is index points on the archer's 100 scale (stored as a
×1.02–×1.08 multiplier). Damage is the arrow's ×1.04–×1.15 on a body hit, shown as HP. **Wind
resistance +10 means the wind pushes this arrow 10% less** (stored as a wind × of 0.90); the
popup says so in words under the number. The archer popup tags the real effect for that archer,
e.g. `Arrow speed +8 bow`.

- **Stacking:** extra health adds to the archer's Health; arrow speed, damage and wind multiply the
  archer's own stats (§4.2). Arrow speed scales both ends of the charge range (`6–18` → `6·s – 18·s`),
  so a fast bow also reaches further. Wind resistance scales the wind's push on that arrow only.
  Headshots still always kill.
- **Draws:** a rarity with two bows (Common, Epic) or two arrows picks uniformly between them (`gearOfRarity`); the shop gear packs list every non-starter item (6 bows, 7 arrows).
- **Caps:** the Legendary pair is the ceiling: +12 HP, +8 arrow speed, +5 damage, +40 wind
  resistance. A level-10 archer alone gives +93 HP, +9 damage and +9 arrow speed, so archers stay
  the main curve.
- **Consumable, as in CL:** Starter items are unlimited. Every other item has a count (`x12`), and
  equipping it uses **1 per bot or online match** when the match starts (the server's
  `startMatch`). Practice and friendly duels use the gear but don't use it up. At 0 the slot falls
  back to the Starter item.
- **Where counts come from:** chests (§8), the daily spin (§9.6), Target Smash (§9.7) and a daily
  deal for coins (§9.2). **Money and gems never buy counts** (§11.6 rule 2 covers the random
  sources; the coin deal has known contents).
- **Skill** (§4.3) includes the gear: the bow's extra health and speed and the arrow's damage go into
  the Skill cube root with the archer's stats, plus a wind value of `1 + 0.25 × (1 − arrow wind ×)`.
  The Legendary pair adds about +15 Skill points to a level-1 Common, so bots (§5) are matched with
  the gear counted.
- **Online fairness:** the signed loadout token (§13.4) carries the bow and arrow too, so a
  modified client can't claim gear it doesn't have.

---

## 5. Tours and matchmaking

| Tour | Name | Unlock at level | Coin × (chests, ads, wheel) | Match × (win = 100 ×) | Arena art |
|---|---|---|---|---|---|
| 1 | Forest | 1 | 1.00 | 0.5 → 50 coins | ✅ |
| 2 | Canyon | 3 | 1.20 | 1 → 100 | ✅ |
| 3 | Fortress | 5 | 1.45 | 2 → 200 | ✅ |
| 4 | Duel Grounds | 8 | 1.75 | 5 → 500 | ✅ |
| 5 | Frozen Pass | 10 | 2.10 | 10 → 1,000 | `arena_frozen` (phase A art) |
| 6 | Desert Ruins | 12 | 2.50 | 20 → 2,000 | `arena_ruins` (phase A art) |
| 7 | Volcano Rim | 14 | 3.00 | 50 → 5,000 | `arena_volcano` (phase A art) |
| 8 | Sky Citadel | 16 | 3.60 | 100 → 10,000 | `arena_sky` (phase A art) |

The win prizes are the owner's ladder (2026-12-15 banner above). Unlock levels 10 / 12 / 14 / 16 are as seen in Cricket League; the settings of tours 5–8 are our own.

- The player picks any unlocked tour. The tour sets the arena, the coin multiplier and the queue.
  HOME's PLAY opens the tour picker (`ToursScene`): one card per tour with its arena, the coins a
  won match pays there (`matchCoins`, the same helper the engine pays with) and its level lock.
  Practice (HOME → Practice → Easy/Normal/Hard) uses the last picked tour's arena.
- **Matchmaking:** same tour, **Skill within ±5%** (was ±15% on the old Power scale), widening by about 3 points of percentage every
  3 s. After a random wait (`botFallbackMs`, `src/net/protocol.ts`), a disguised bot (owner decision) takes the seat — signed in, one of
  the 60 server bot accounts near your Power, whose own record takes the result
  (ONLINE_AND_ACCOUNTS.md §2.1).
- **Which bot you get:** `pickBot` (`src/economy/bots.ts`) takes the 6 non-lapsed bots whose Power (gear included) is nearest yours,
  skips the last 5 bots you met, and picks one at random. Nothing is matched to your win rate: the bot shoots by its **own** fixed
  skill (its profile record), through `playStyleFor(skill, uid)` (`src/game/playStyle.ts`). Its Sit chance, notice time and needless-sit
  chance come from its own style (`duckChance`, `duckReact`, `falseDuck` in `playStyleFor`); Practice and made-up opponents still use the
  level tier (`AI_DUCK_CHANCE`, level ≥ 10 hard, ≥ 3 normal, else easy; `src/game/duck.ts`). Only the offline fallback (no server
  bot) builds a made-up opponent: an archer within ±5% of your Power, shooting with the old tiered AI.
- Tours 5–8 are in `TOURS` (data.ts); the tour picker is a swipe carousel, so eight cards fit. Their arena files are `public/assets/bg/arena_<name>.jpg`; `art.test.ts` fails until they exist.

---

## 6. Account level and XP

- Curve (2026-12-14, refitted by slice h): `XP to next level = 136 + 104 × (L − 1) + 0.1618 × (L − 1)(L − 2)` (built: `xpToAdvance`, `MATCH_REWARDS.xpFirst` / `xpStep` / `xpCurve`): 136 at level 1, **240 at level 2** (both read off a live CL profile bar), 344 at level 3 and about 10,000 at level 85 (the CL point). Levels 3 to 81 now cost a little less than slice (e)'s straight line (344 against 370 at level 3), but every level still costs more than the pre-parity 100 + 50 × (L − 1), so a saved level is never invalidated. No level costs less than before, so every saved level and its banked XP stay valid and nobody drops a level; a player at the old cap simply keeps climbing.
- **XP per match:** **50, +50 for a win** (a loss pays 50, a win 100). CL's loss at Tour 1 was seen paying 50; its win XP was not seen, so the win total keeps 100 (est.). Was 25 + 75.
- **Level cap 100** (was 50); XP beyond it pays 10 coins per XP. Reaching level 100 takes about 570,000 XP in total, so the cap is a long-term goal: an engaged free player (about 1,500 XP a day) reaches level 8 (tour 4) on day 3, level 16 on day 9 and the cap after about 380 days.
- **Level-up reward:** **level 2: 20 gems and no coins** (seen in CL); every other level keeps 500 × level coins and +10 gems every 5th (est. until more CL levels are seen; `LEVEL_UP_SEEN` in `data.ts`). **Tour gate levels:** a celebration screen naming the new tour.

---

## 7. Match rewards by mode

| Mode | Coins | XP | Chest on win | Counts for challenges |
|---|---|---|---|---|
| Online duel | win only: 100 × tour match × (a loss pays 0) | 50 + 50 win | ✅ | ✅ |
| Disguised bot | same as online | same | ✅ | ✅ |
| Practice vs computer | 0 | 0 | ❌ | ❌ — training only; not in the win/loss record either (2026-11-29) |
| Friendly (private) duel | 0 | 50 + 50 win | ❌ | only "play a friend" |
| Left / lost connection | 0 | 0 | ❌ | ❌ — and counts as a loss |

**Rewarded-match cap:** 40 online/bot matches per day pay full rewards; after that, XP only.
This stops scripted farming without touching a normal player (an engaged player plays ~20).
Practice pays nothing at all since 2026-11-29 (it used to pay 50%, capped at 10 a day), so it
needs no cap.

**Anti-cheat (built 2026-11-28, signed in only):** bot and practice matches run on the phone, so
the server can't know who won — the goal is that a modified client earns no more than a dedicated
honest player. Every match needs a **server ticket** from its start (`startMatch`); a report pays
only with an unused ticket, at least **20 s** after it was issued and within 30 min, inside the
caps above. A report without one (offline, too fast, reused) only counts in the win/loss record.
**Offline matches pay nothing.** Online duels pay only if both players registered the match and
their reports agree (§13.2). Spec: `docs/superpowers/specs/2026-11-28-anti-cheat-design.md`.

**Anti-cheat v2 (built 2026-11-29):** at most **3 paid matches a day against the same opponent**
(a player in online duels, or the same server bot), then XP only. Bot matches pay XP only for
**7 days** after a pattern no human produces (more than 30 paid bot matches in an hour, or 20
straight 5–0 bot wins each under 40 s; written to `flags/{uid}`, delete it to clear early). Every
match start carries a **Play Integrity** token; its verdict is logged in `integrity/{uid}` and will
cut unverified matches to XP only once `config/anticheat.integrity` is switched to `enforce`
(it starts at `log`). XP only = XP, record and challenge progress count; no coins, no chest. Spec:
`docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md`.

---

## 8. Chests

Players see the tiers as **Silver · Gold · Platinum · Epic** (owner request, 2026-11-28). The code
and saved data keep the original keys `basic · silver · gold · epic`, so the tables below name both.

| Tier (shown / key) | CL pack | Unlock time | Coins (× tour) | Gems | Cards |
|---|---|---|---|---|---|
| Silver / `basic` | Basic | 3 h | 100 | — | 3 |
| Gold / `silver` | Deluxe | 8 h | 170 | 2 to 3 | 9 |
| Platinum / `gold` | Elite | 12 h | 600 | 3 to 4 | 13 |
| Epic / `epic` | Superstar (est.) | 12 h | 1,500 | 15 | 45 |

- **4 slots.** A win earns a chest if a slot is free. One chest unlocks at a time; the rest wait.
  Each filled slot is painted in its tier's colour (silver, gold, platinum, purple) with a matching
  recoloured chest, and every filled slot glints every few seconds.
- **Slot cards (HOME):** a 2×2 grid of portrait cards under FREE COINS. Each card shows the timer
  on a band across the top (full unlock time while waiting, the countdown while unlocking,
  "Ready!"), the chest large in the middle with its tier name, and the action on a bar at the
  bottom: **Unlock**, **Unlocking…** / **Waiting…**, or a green **Open!**. No chest action costs gems. The unlocking
  chest wears a **"Speed up! ▶"** bubble for the ad skip (§11.3); it shows only while the day's one
  free skip is available, and tapping it plays the ad and finishes that chest.
- **Chest popup:** tapping a chest that isn't ready opens a popup (chest art, contents, the best
  rarity it can hold, `?` → odds) with one action: **Unlock** when no other chest is unlocking,
  otherwise a **Watch ad** button over the countdown: the free skip of §11.3 for the unlocking chest
  (it reads "No ads left" once the day's skip is used; it is disabled for a waiting chest).
  A ready chest opens straight away.
- **Opening:** a full-screen reveal (`src/ui/chestReveal.ts`): "Tap to open!", a burst of light,
  then one reward per tap — coins, gems, each archer's cards from lowest rarity to highest, then
  bonus coins from maxed archers — each flipping out of the chest with its total or card bar
  filling up, a rewards-left counter, and a "You got:" summary. The economy has already paid out
  when it starts, so closing early (Android back) loses nothing.
- **Unlock time is fixed when the timer starts** (2026-12-14: the chest remembers it, so resizing the table never changes a running chest; a save from before keeps the old 15 min / 1 h / 3 h / 8 h for a chest already unlocking).
- **No gem skip** (decided 2026-12-07, halal rule 2: gems can be bought, so paying them to open an unseen random chest is money for chance; DECISIONS "No gem chest skip"). A chest opens when its timer ends, or sooner by **one free skip a day** from a rewarded ad (§11.3).
- **Tier odds on a win:** Silver 55% · Gold 30% · Platinum 13% · Epic 2%. A 5–0 win: 20 / 40 / 32 / 8.
- **Card rarities inside a chest, per pack** (`CHEST_PACK_ODDS`): the chest has `cards` cards, all Common except the ones below. **Sure** cards are always rare or better; each **chance** is rolled once for the whole chest and, on a hit, turns one more Common card into that rarity. The card total never changes.

  | Tier | Sure cards | Chance of one more |
  |---|---|---|
  | Silver | none | Rare 17% · Epic 1% |
  | Gold | none | Rare 70% · Epic 2% |
  | Platinum | 1 Rare | Rare 26% · Epic 3% |
  | Epic (est.) | 13 Rare · 5 Epic · 1 Legendary | Legendary 35% |

  Silver, Gold and Platinum are CL's Basic, Deluxe ("VIP card" read as Epic) and Elite numbers. Epic is ours: the old per-card 55 / 30 / 12 / 3 split averaged to these counts. Within a rarity, the archer is drawn evenly across **all** archers of that rarity, owned or not. Tours multiply coins, **not** cards or gems. Gems are rolled evenly inside the range.
- **Gear inside a chest (§4.6, `CHEST_GEAR`):** CL's bats and balls, as our bows and arrows. One **item** is 3 uses for a bow and 5 uses for an arrow (our numbers, est.; CL sells balls in stacks of 10 / 50 / 100). Silver: none. Gold: 1 to 3 Common arrows. Platinum: 1 Common bow and 3 Common arrows sure, then 90% for 1 to 5 more arrows and 10% for another bow. Epic (est.): 1 Common bow and 3 to 5 Common arrows sure, 50% for 1 to 2 Rare arrows, 25% for 1 Rare bow. Which Common bow or arrow it is, is fixed by rarity (§4.6). The reveal shows each grant; the first is `contents.gear` and the rest `contents.extraGear`, so an older app build shows one item and does not crash.
- **Odds screen:** every chest has an "odds" button showing the tier odds and the per-pack rarity table above. Chests can't be
  bought with money or gems — only earned. Their timer is shortened only by waiting or a rewarded ad.

---

## 9. Retention

### 9.1 Timed chests (built)

Hourly: 100 coins (CL parity 2026-12-14; it was 1,000), 60 minutes, no ad. The free 12-hour chest (600 coins + 5 gems) was removed on
2026-12-07 for the Free Rewards ad ladder (§11.3). The hourly timer is on server time (§13) so
changing the phone's clock can't refill it.

### 9.2 Daily deals

Three slots, new every day at 00:00 UTC, chosen by the server:

| Slot | Offer | Price |
|---|---|---|
| 1 | Coin bundle — 5,000 coins | 100 gems |
| 2 | **Cards for an archer you choose** — Common 20 · Rare 6 · Epic 3 · Legendary 1 card | 4,000 · 10,000 · 15,000 · 30,000 coins |
| 3 | One card for a rolled archer (Cricket League's single-card deal) | 10 / 75 / 250 / 600 gems by rarity (Legendary is est.) |
| 4 | **Gear pack** (§4.6) for a bow or arrow the server rolls (rarity: Common 55% · Rare 30% · Epic 12% · Legendary 3%; bow or arrow 50/50) — Common 5 · Rare 3 · Epic 2 · Legendary 1 uses | 6,000 · 15,000 · 40,000 · 90,000 coins (coins only) |

One purchase per slot per day; a sold slot shows "Sold". 20 gems refreshes all four once a day:
the sold marks clear and slot 3 always moves to a **different** archer (before 2026-11-29 it could
re-roll the same one, ~1 in 6 — QA B14).
**Slot 2 is the important one:** chests scatter cards across the roster; slot 2 is where coins
become progress on the archer you actually want.

### 9.3 Challenges

Opened from HOME's CHALLENGES button, under PRACTICE (its badge counts rewards ready to claim);
the RANK tab (formerly GOALS) holds the leaderboard and achievements. 3 daily (new at 00:00 UTC) + 1 weekly (Monday), drawn from these pools:

| Daily | Reward |
|---|---|
| Win 2 duels | 500 coins |
| Win 4 duels | 1,000 coins |
| Land 5 headshots | 700 coins |
| Hit 3 headshots in one match | 1,000 coins |
| Win without losing a round | 1,000 coins |
| Win a duel in your highest tour | 700 coins |
| Hit a bird | 300 coins |
| Open 2 chests | 500 coins + 5 cards |
| Play 5 duels | 500 coins |
| Win a duel with a Rare-or-better archer | 700 coins |
| Play a friend (private duel) | 500 coins |
| Send 3 gifts | 300 coins |

| Weekly | Reward |
|---|---|
| Win 15 duels | 10 gems |
| Land 30 headshots | 10 gems |
| Open 10 chests | 10 gems + 20 cards |

Rules: online and bot duels count; practice counts for nothing; friendly duels
count only for "play a friend".

**Points bar (2026-12-07):** each claimed challenge adds points to a persistent bar (daily 15, weekly 40).
At 500 the bar gives one **Challenge Pack**, which opens at once (no slot, no timer) in the chest reveal
with the Epic chest's contents and published odds (§8); extra points carry over, and an unopened pack
waits (the OPEN button on the bar). **Swaps:** 3 a day on daily challenges. The first is free; swaps 2
and 3 each need one rewarded ad (§11.3), never gems. A finished or claimed challenge and the weekly
can't be swapped, and the new challenge starts at 0 (points already earned stay).
Constants: `CHALLENGES` in `src/economy/data.ts`.

### 9.4 Achievements

One-time, no reset. Tracked by the server from match reports.

| Achievement | Reward |
|---|---|
| First win | 5 gems |
| First headshot | 5 gems |
| Win 10 / 100 / 1,000 duels | 10 / 25 / 50 gems |
| 100 / 1,000 headshots | 10 / 25 gems |
| Flawless win (5–0) | 10 gems |
| Unlock your first new archer | 20 cards (that archer) — still pays once the archer is bought |
| Unlock every Rare | 25 gems |

`eco.totals.winStreak` / `bestStreak` (shown on Profile): wins in a row now / the longest run. Any counted loss (online, bot, friend duel) resets the current one; practice vs the computer is ignored. They pay nothing.
`eco.weekStats` (matches, wins, headshots, flawless, best streak) is the Profile's CURRENT WEEK view; it resets when the week rolls (Monday 00:00 UTC).
| Max an archer to level 10 | 25 gems |
| Reach tour 4 / tour 8 | 10 / 25 gems |
| Reach level 10 / 25 / 50 | 10 / 15 / 25 gems (level 100 has none yet) |
| Open 50 chests | 15 gems |
| Add 5 friends | 10 gems |
| Win 10 friendly duels | 10 gems |
| Link a Google account | 100 gems (the link bonus) |

### 9.5 Not in scope now

Login streaks, limited-time event modes, league tiers and trophies, season pass. (The spin wheel
and a daily mini-game moved into scope on 2026-11-30: §9.6, §9.7.)
(The weekly leaderboard of coins won in verified online wins and its coin prizes are built — §9.9, ONLINE_AND_ACCOUNTS.md §3.1.) They slot in
later without changing anything here. Cricket League's numbers for the spin wheel, leagues and
season pass are recorded in Appendix A as a starting point.

### 9.9 Weekly league prizes

Cricket League pays its weekly rankings; its League tab pays **coins**, which is what we copied (parity slice g,
2026-12-14). The board is the existing one (RANK → LEADERBOARD, ranked by coins won in verified online wins and
capped server-bot wins; ONLINE_AND_ACCOUNTS.md §3.1), and a week runs Monday 00:00 UTC to the next.

| Final place | Prize |
|---|---|
| 1st | 5,000 coins |
| 2nd | 2,500 coins |
| 3rd – 6th | 1,000 coins |
| 7th – 20th | 250 coins |

- **Collecting:** after the week closes, RANK shows a **LAST WEEK #n 🪙 prize** button while I have an uncollected prize. It
  calls the `eco` action `claimLeaguePrize`, and the **function** reads my row on that week's closed board and counts the rows
  with more coins (ties share a place); the device is never trusted for the rank. Only the week just ended can be collected
  (an unclaimed prize lapses when the next week closes), once per week (`eco.league.claimedWeek`).
- **Conditions:** at least **3 ranked wins** that week (one lucky win on a new account is not a prize), a signed-in account,
  and no active anti-cheat flag (§7). Bots can sit on the board and push players down, as they do on the screen, but they are
  never paid.
- **Halal check:** nothing is staked or bought to enter, the prizes are known and fixed, and they come from the game, so
  rules 1–3 of §11.6 hold. They are small next to a day's income at tour 4 (about 37,000 coins).
- **Not built:** CL's **Country** (gems: 500 / 250 / 75 / 15) and **World** (gems: 1,750 / 1,200 / 700 / 300) tabs. They pay a
  scarce currency to ranks 11–99 of millions of players; with our board that would be gems for anyone who wins a few
  matches, farmable with guest accounts. Revisit with a real player count, a country on each row and a Google-linked or
  minimum-activity condition.

### 9.6 Spin & Win (free, once a day)

**One free spin per UTC day.** Nothing (money, gems or coins) ever buys a spin, so there is no
stake (§11.6 rule 2). An extra spin from a rewarded ad can come once those exist (§11.3); until
then there is no second spin. The server rolls the prize (`spin` action) and the wheel turns to it.

| Slice | Prize | Odds |
|---|---|---|
| 1 | 250 coins (× tour) | 24% |
| 2 | 5 uses of a Common bow or arrow | 18% |
| 3 | 10 archer cards (Gold-chest rarities, §8) | 13% |
| 4 | 3 uses of a Rare bow or arrow | 11% |
| 5 | 10,000 coins (× tour) | 5% |
| 6 | A Silver chest | 12% |
| 7 | A Gold chest | 8% |
| 8 | 10 gems | 3% |
| 9 | 2 uses of an Epic bow or arrow | 4% |
| 10 | A Platinum chest | 2% |

A chest prize goes into a free slot (with no free slot its contents are paid at once).

The odds button on the wheel shows this table.

### 9.7 Daily Target Smash (mini-game)

**Once per UTC day**, free. A solo arena from the day's seed, with no opponent: a steady stream of
birds (one every 1.6–3.2 s, the same flock for everyone that day) crosses the sky and the player has
**no arrow limit** (birds keep coming for 20 minutes). Each bird hit is decided by the server (`smashHit`) and is either:

- **a prize** — it joins the winnings so far, and the player may keep shooting or **cash out**; or
- **a cross** — everything won so far is lost and the run, and the day, is over. There is no paid
  "play on": gems never buy another try at a random reward (§11.6 rule 2).

**One cross is hidden among the first 6 birds hit.** When the run starts the server draws which hit
(1–6) is the cross and keeps it (`crossAt`); the client is never told. So the real chance rises by
itself (1/6, 1/5, 1/4, 1/3, 1/2) with no table and no number shown, like Fortune Shot's one unlucky
card. Surviving 5 hits pays out automatically, since the 6th could only be the cross, so a run is
at most 5 prizes. Nothing is shown about how many birds there are. Hidden odds are acceptable here
because nothing is bought and the winnings are free (§11.6); chest odds stay public.

After **5 prizes** the run cashes out by itself. Cashing out (`claimSmash`, the EXIT button,
or leaving the scene) pays everything held and ends the day. A run left
unfinished (app closed) is cashed out the next time Smash opens, and the day is over. Prizes are
rolled when each bird is hit (not at the start), held on the server, and only paid at cash-out, so
quitting the app can't be used to re-roll. Two hits closer than 0.6 s are refused (arrows can't fly
that fast). Equipped gear applies, but Smash doesn't use any of it up. Every release shows a timing
label (EARLY · GOOD · PERFECT · LATE, §5 of the project doc) — feedback only.

**Screen** (modelled on Cricket League's Fortune Shot): opening Smash shows a welcome card with the
rules and PLAY — the run (`startSmash`) starts only on PLAY, and closing the card goes HOME with
nothing used. In play: EXIT top-left (asks first: an EXIT? popup lists the rewards held, CONTINUE or EXIT to collect), no ladder or odds on screen,
and a REWARDS tray along the bottom with one card per
prize held. A cross shows a YOU LOST! card.

Each bird hit, prize or cross, counts for the `smashCards` metric (daily challenge "Hit 2 Target
Smash birds", 100 coins).

| Bird prize | Odds |
|---|---|
| 3,000 coins (× tour) | 40% |
| 3 uses of a Common bow or arrow | 25% |
| 2 uses of a Rare bow or arrow | 15% |
| 5 archer cards (Gold-chest rarities) | 15% |
| 2 gems | 5% |

---

### 9.8 Shop storefront

One scrolling page (spec: `docs/superpowers/specs/2026-12-07-shop-storefront-design.md`). Every tile
states its contents and price; nothing sells a chest, a random pack or a mystery reward (§11.6).
Sections, top to bottom:

| Section | Tiles | Price |
|---|---|---|
| Featured | Starter Bundle (720 gems + 50,000 coins + 50 cards for a Rare archer you pick), shown only while its 72 hours are open (after the 3rd match, once per account); the Limited offer / Archer's Cache is deferred | the store's own price (Google Play) |
| Daily deals | the four slots of §9.2, Refresh (20 gems, once a day), and no ad button (rewarded ads live in the §11.3 placements, not in the shop) | as §9.2; the timer is real (00:00 UTC) |
| Wild cards | Common / Rare / Epic: you pick an archer of that rarity; +5 / +4 / +4 cards (slice j, CL's first stacks) | 100 / 600 / 2,000 gems; **once per rarity per UTC day**; a paid refresh keeps these limits |
| Gear | every non-Starter bow and arrow in three stacks: bows 5 / 15 / 35 uses, arrows 10 / 50 / 100 (slice j; the daily slot-4 deal in §9.2 still sells its own small pack for coins) | **gems**, `DEALS.gearPacks`: bow Common 22 / 55 / 100, Rare 58 / 133 / 288, Epic 110 / 270 / 515, Legendary 165 / 405 / 770; arrow Common 15 / 50 / 80, Rare 28 / 115 / 205, Epic 55 / 225 / 370, Legendary 85 / 340 / 555 (Common to Epic average CL's two items per tier; Legendary is 1.5× Epic, est.); no daily limit; Starter gear is never sold |
| Gems | Handful … Vault (§11.2), real purchases through Google Play, plus a Restore purchases button | the store's own localized price; the `+n%` ribbon is computed from the store's real price in micros |
| Coins | 5,000 / 25,000 / 75,000 coins | 100 / 500 / 1,500 gems (flat 50 coins per gem), no daily limit |

Not in the shop on purpose: card packs (random), a piggy bank (its rewards were hidden), a chest
skip, a remove-ads purchase (§11.2). Tunables live in `DEALS` (`data.ts`): `wildCards`, `coinPacks`,
`gear`. The tile builder `storeTile` (`src/ui/storeTile.ts`) refuses a tile with empty contents or
text such as "?" / "random" / "mystery" (`src/economy/storeRules.ts`).

## 10. Friends and private duels

- **Adding friends:** a short friend code (8 characters, shown on the Account screen), or "Add" on
  a recent opponent (last 20), or **ADD FRIEND on the Result screen** after an online or bot-fallback match
  (`r.mode` `'online'` or `'bot'`; signed in, opponent known, not a friendly duel; labels Add friend / Request sent /
  Accept friend / Friends). The button is identical for a human and a bot opponent and sends the match
  context `after: { won, margin }`. Requests must be accepted. Up to 100 friends.
- **Friends list:** name, level, Power of their favourite archer, and online / in a match /
  offline.
- **Private duel:** "Challenge" sends an invite that lasts 60 s; accepting opens a private room
  (hidden from random matchmaking). Same rules as a normal duel; rewards per §7 (XP only).
  Both players can rematch.
- **Gifts:** send 20 coins to each friend once a day (free — the coins come from the game, not
  your wallet). Received gifts wait in an inbox for 7 days; you can collect at most 10 a day.
- **Bot friends** (numbers in `src/economy/botFriends.ts` and `functions/src/botFriends.ts`; never shown to
  players, and nothing new is stored on a bot, everything derives from its id):
  - *Answer.* Friendliness 0.2–0.9 from a hash of the bot id is the base chance to accept. The match nudges it:
    the bot lost to the player +0.12, a close game (|margin| <= 1) +0.06, the player won by 3 or more -0.12;
    clamped to 5–95%. About 55–60% accept overall. Of the rest 40% decline and 60% stay silent (the request just
    sits pending); a lapsed bot never answers. Seeded per (bot, requester, **epoch week**; weeks start on a
    Thursday), so asking again cannot re-roll.
  - *Timing,* always inside the bot's play hours: an awake bot answers ~12% in 20 s–2.5 min (only when more than
    2.5 min of its window is left), ~68% in 3 min–3 h (never past the window end), ~20% 20–30 h later; a sleeping
    bot answers after its next window opens. The answer is applied on the player's next social call; see the
    quick-answer refresh in ONLINE_AND_ACCOUNTS.md.
  - *Gifts.* Sent lazily on any social call, no scheduled job: chance 20%–80% by friendliness (+20 points if the
    player gifted that bot yesterday), seeded per (bot, player, UTC day), only after the bot's window opened that
    day, never from a lapsed bot, never on the day the bot became a friend. Amount `SOCIAL.giftCoins` (100).
    **At most 2 bot gifts per player per UTC day** (`BOT_GIFTS_PER_DAY`); the 10-claims-a-day and inbox-50 caps
    still apply. Why the cap: uncapped, ~20 bot friends would fill the 10-a-day claim cap every day, about 1,000
    free coins a day against about 500 a day of income for a tour-1 player.
  - *Challenges.* An online player with a bot friend that is in its window may get a friendly-duel invite from it
    (chance 2%–6% per 10-minute run by friendliness, at most one a UTC day, never while the player has an open
    invite or challenge, never in a match). Accepting runs a local friendly duel (XP only, 40/day cap).
- **Abuse limits:** private duels never pay coins, chests or normal challenge progress; gifts are
  capped on both ends; friend requests are rate-limited (20/day).

**Built 2026-11-28** (signed in only; spec `docs/superpowers/specs/2026-11-28-friends-design.md`):
FRIENDS is the 5th bottom tab (friends list with online / in a match / offline, CHALLENGE, GIFT;
REQUESTS with your code, ADD BY CODE and recent opponents; GIFTS inbox with COLLECT ALL). The
friend code is shown there rather than on the Account screen. Challenges pop up on any menu screen
for 60 s and are declined automatically during a match. A friendly duel runs in a private room
keyed by the invite (no bot fallback; 30 s to join), goes through the same anti-cheat as online
duels and counts toward the 40/day cap — past the cap it pays **no XP** either. Friend
challenges ("Play a friend", "Send 3 gifts") are only rolled for players with accounts **and at
least one friend** — also by the free swap (QA B5, 2026-11-29); the
achievements "Add 5 friends" and "Win 10 friendly duels" are added. Presence is a Firestore
heartbeat (every 60 s; offline after 150 s), not the Realtime Database.

---

## 11. Monetization

### 11.1 Shape

Hybrid free-to-play: ads carry the free majority, purchases carry revenue, gems connect them.
**Real money buys gems only** — never coins, cards or archers directly. Every paid shortcut has a
free route (§3).

### 11.2 Gem packs (Google Play)

| Pack | Gems | Price (USD) | Gems per $ |
|---|---|---|---|
| Handful | 200 | $0.99 | 202 |
| Pouch | 600 | $2.99 | 201 |
| Bag | 1,400 | $5.99 | 234 |
| Chest | 3,000 | $11.99 | 250 |
| Crate | 8,000 | $29.99 | 267 |
| Vault | 20,000 | $59.99 | 334 |

These are Cricket League's gem amounts per price step (BDT 145 / 360 / 729 / 1,450 / 3,645 / 7,290 there), at
Play's nearest USD prices; the owner sets the real prices in the Play Console, and regional pricing covers BDT.
The `+n%` ribbon is still computed from the store's own prices, so Bag shows about +16% and Pouch none.

**Starter Bundle** — $2.99, once per account, offered after the 3rd match for 72 h: 720 gems +
50,000 coins + 50 cards for a Rare archer of your choice (the coins are exactly its unlock price). The
gems follow the pack ladder (Pouch ×2.4 → 300 became 720, still 1.2× the Pouch). Cricket League's own
bundle is shaped differently (20,000 coins + one Epic card + 200 gems for about $2.40); adopting that shape
is left for the owner to decide.

**Limited offer** — one featured bundle at a time, rotating daily (e.g. *Archer's Cache*:
500 gems + 40 cards + 5,000 coins for $9.99), shown as "Save n%". The saving is **calculated
against real gem prices** — never a made-up "was" price. One purchase per rotation.

**No "Remove ads" purchase** (existing decision): rewarded ads are opt-in, and interstitials are
fenced too tightly to be worth paying to remove.

**Built 2026-12-07 (code only; no real purchase has been made):** Play products `gems_200`,
`gems_600`, `gems_1400`, `gems_3000`, `gems_8000`, `gems_20000` (consumable; renamed from `gems_80` … `gems_6500` on 2026-12-14) and `starter_bundle`
(non-consumable). The Limited offer / Archer's Cache is deferred (it needs several extra products
and a computed "Save n%" valuation). Flow: the app buys with an obfuscated account id (a hash of the
uid, `accountHash`), sends the purchase token to the `eco` action `redeemPurchase`, and the server
checks it with the Play Developer API, writes the ledger doc `purchases/{sha256(token)}` and credits
`economy/{uid}` in one transaction, and only then consumes the purchase. Nothing is credited on the
device. Design: `docs/superpowers/specs/2026-12-07-play-billing-design.md`.

### 11.3 Rewarded ads (opt-in, never forced)

| Where | Reward | Per day |
|---|---|---|
| Result screen: "Double your coins" | +100 × tour | 5 |
| Chest: "Skip free" | one skip | 1 |
| Challenges: swap | A new daily challenge (swaps 2 and 3 of the day; ref = the challenge id) | 2 |
| Free Rewards ladder (home: FREE COINS) | Row 1 150 coins, row 2 250 coins at tour 1 (rising evenly to 750 / 850 at tour 8), row 3 a Silver pack that opens at once, row 4 5 gems; rows in order, ref = the row number | 8 (two 12-hour windows of 4) |

At most **6 rewarded ads a day** in total, **not counting the Free Rewards ladder**, which has its own
cap (4 per 12-hour window, so 8 a day). The ladder starts again 12 hours after its first claim of a
window (a new UTC day does not reset it). Decision and reasoning: DECISIONS.md "Free Rewards".

**Built 2026-12-07 (code only; no real ad has been shown):** rewards are fixed and shown on their
button, never random. The result-screen button reads "Watch ad +N" (N = 100 × the tour multiplier,
not a literal doubling of the match payout; once per match, only after a match that paid coins). The
Free Rewards ladder (`ladder`) replaced the two chest bonuses of the first build, and "Skip
free" finishes the unlocking chest. Ads need an account (the server pays them), and the web build
says they are in the Android app. A ticket from the server is bound to the ad through AdMob's
server-side verification, and the reward is paid only after AdMob's callback confirms it
(ONLINE_AND_ACCOUNTS.md "1.y Rewarded ads"). Design:
`docs/superpowers/specs/2026-12-07-rewarded-ads-design.md`; the ladder:
`docs/superpowers/specs/2026-12-07-free-rewards-design.md`.

### 11.4 Interstitial ads

At most one every 3rd match end and 90 s apart; never in the first 24 h after install, never in
the tutorial, never after a loss in the player's first 3 matches of a session, never after a
friendly duel.

### 11.5 Is strong power fair enough?

Paying makes you stronger faster — that is the Cricket League model you chose. It stays
acceptable because:

1. **Matchmaking pairs similar Power** (§5), so a payer mostly meets other strong rosters.
2. **Headshots ignore stats** — a well-timed shot beats any upgrade.
3. **Everything gems buy, play earns** — a payer is ahead, never in a different game (§12 shows
   payers are ~2.5× faster, not unreachable).
4. **Cards can't be bought with money directly**, and chests can't be bought at all.

### 11.6 Halal guardrails

The owner wants the game's income to be halal. These rules apply on top of everything above, and
any new way of earning must pass them. They follow common scholarly positions on gambling
(*maysir*), selling the unknown (*gharar*) and promoting haram goods. The final plan should still be
checked with a scholar the owner trusts.

**Firm rules**

1. **Every paid item has known contents.** Gem packs, bundles, deals and any future pass list
   exactly what the buyer gets before they pay.
2. **No money for chance.** Real money, and gems, never buy a chest or any other random reward.
   Chests come only from play (§8). This already holds; keep it that way.
3. **No stakes, no prize pools.** No entry fees for tournaments or duels, and no betting coins or
   gems on a result. Match rewards come from the game, never from the other player.
4. **Honest prices.** "Save n%" is computed from real gem prices (§11.2); no invented "was"
   prices, fake timers or false scarcity.
5. **Ads are filtered.** Before ads go live, block these AdMob sensitive categories: gambling and
   betting, alcohol, dating, sexual or suggestive content, and interest-based lending or loans.
   Also block crypto/trading ads. Check the Ad review center regularly and block anything that
   slips through. If filtering can't keep them out reliably, drop interstitials first, then
   rewarded ads.
6. **No music.** Decided 2026-11-28: the game has sound effects only, with no music track and no
   music setting (DECISIONS "No music in the game").
7. **No paid chest skip, no random packs.** Decided 2026-12-07: gems (which can be bought) never
   skip a chest timer, and the shop sells no card packs or other random rewards (DECISIONS
   "No gem chest skip, and no random packs in the shop").

**Owner decisions still open**

- **"Remove ads" purchase.** §11.2 says no; reconsider it if interstitials stay, since it's a clean,
  known-content sale.

**Halal-friendly income to favour:** gem packs and fixed bundles (§11.2), cosmetic items sold at a
clear price (outfits, bow skins, arrow trails), a season pass whose rewards are all listed up
front, and rewarded ads only with the filters above.

### 11.7 Testers never see live ads

The owner's previous game had its ad account suspended for 30 days after real ads reached
the 12 devices in a 14-day Play closed test. Invalid-traffic checks flag a small group of
devices that open the same app over and over. Only production players may ever be served
**live** ads. Everyone else gets Google's **test** ads.

**Trap:** Play's closed testing track ships the *same release build* that later goes to
production. A build-time "release = live ads" switch would serve live ads to testers. So the
switch is decided at **runtime by the server**, and it defaults to test ads.

Rules (all of them, not one):

1. **Test ads by default.** The client loads Google's official test ad unit IDs unless the
   server explicitly says live. If config is missing, a call fails or the device is offline,
   the client shows test ads (or no ads). It never shows live ones.
2. **Global switch `ads_live`, off until production.** Server-owned (Remote Config, or a field
   the `eco` function returns). It stays **off** for the whole closed and open test. Turn it on
   only when the production release is rolled out.
3. **Testers stay on test ads even after launch.** The server keeps an allow-list of tester
   accounts (uids) and returns test mode for them whatever `ads_live` says. Debug builds,
   emulators and `?profile=` sessions are always test mode, hard-coded in the client.
4. **Register test devices in AdMob.** Add every tester phone's advertising ID under AdMob test
   devices, and pass the IDs to the SDK, so AdMob itself serves test ads to them as a second net.
5. **Never tap your own ads**, live or not. Don't ask friends to tap them either.
6. **Check before turning on `ads_live`.** On a tester device, confirm that ads show the
   "Test Ad" label, and that the AdMob dashboard shows no live impressions from the test period.

**Built 2026-12-07:** the client loads Google's test rewarded unit by default (`chooseAd`). The answer to
`requestAdTicket` carries `live` from the server doc `config/ads` (`live`, `testUids`, `testDevices`; a
missing or malformed doc means test), and debug builds are always test. `live` is true only when the
doc says so, the uid is not in `testUids`, and a live unit id is configured at build time
(`VITE_ADMOB_REWARDED_UNIT`). `testDevices` are passed to the AdMob SDK.

**Editing it (2026-12-13):** `config/ads` and `config/anticheat` are edited from the admin panel's
Config tab (`/admin`, ONLINE_AND_ACCOUNTS.md §1.z) instead of by hand in the Firebase console. The panel
validates strictly (right types, known fields only), asks for a reason, writes an `adminLog` row with the
old and new value, and refuses to turn `live` on unless the typed words `GO LIVE` are sent. The server
still reads the docs leniently, so a hand edit in the console keeps working. Admin coin/gem grants
(±100,000 coins, ±500 gems per action) bypass the economy rules on purpose and are audited the same way.

---

## 12. Pacing model

Expected values from the tables above (no luck). Assumptions:

| Player | Matches/day | Wins | Chests opened/day | Daily chests claimed | Ads/day | Buys gems |
|---|---|---|---|---|---|---|
| Casual free | 8 | 50% | 3 | 2 hourly + 1 × 12 h | 3 | — |
| Engaged free | 20 | 50% | 8 (spends gems on card bundles) | 4 hourly + 1.5 × 12 h | 6 | — |
| Light payer | as engaged | | | | | 500 gems/month ($5) |
| Payer | as engaged | | | | | 6,500 gems/month ($50) |

Daily income (engaged free player): **~4,700 coins at tour 1 → ~12,600 at tour 8, ~16 gems,
~146 cards** (118 Common, 23 Rare, 4.3 Epic, 0.9 Legendary). Casual: ~2,200 coins, ~10 gems,
~55 cards.

**Days to max one archer** (focusing it from day 1, using the daily slot-2 deal; payers spend
their gems on that archer's cards):

| | Common | Rare (unlock / max) | Epic (unlock / max) | Legendary (unlock / max) |
|---|---|---|---|---|
| Casual free | 24 | 6 / 62 | 28 / 88 | 186 / 275 |
| Engaged free | 13 | 4 / **40** | 18 / 51 | 129 / 191 |
| Light payer | 11 | 3 / 28 | 13 / 39 | 90 / 133 |
| Payer | 7 | 1 / 16 | 6 / 30 | 32 / 61 |

**(History: written before the 2026-12-15 prize ladder and roster phase A; the win prizes, the pools and the tour count below are superseded by the banner at the top, and the pacing was not re-run.)** **Tours (slice h, 2026-12-14):** with tours at levels 3 / 5 / 8 / 10 / 12 / 14 / 16 and 1,500 XP a day, an engaged player reaches tour 2 and 3 on day 1, tour 4 on **day 3**, the planned tour 5 on day 4 and the planned tour 8 on **day 9**, and level 100 after about 380 days; the days to max an archer do not move (Rare 49, Legendary 165 with the daily deal, because four tours cap the income). **Tours 5–8: decided 2026-12-14 (§5): 3,500 / 4,000 / 4,500 / 5,000 a win, instead of CL's net wins of 10,000 to 240,000, which would have paid up to 2.4 million coins a day.** With them, the engaged player's income at tour 8 is about 61,000 coins a day (tour 4: 37,000), the whole roster's coins (about 14 million) take about 230 days at that rate, and cards and the daily deal gate the rest. (Older notes:) (pre-parity) an engaged player reaches tour 4 on day 3 and tour 8 (level 45) around day 42; a
casual player day 6 and ~day 104. (Superseded by slice h, above: tour 4 on day 3, planned tour 8 on day 9.)

Targets met: the first Rare maxes in ~6 weeks for an engaged free player; the Legendary is a
half-year goal; payers are ~2.5× faster. Maxing the *whole* roster takes an engaged free player
well over a year — there's always a next thing.

**Re-run after the Cricket League parity slices (2026-12-14).** The tables above are the pre-parity ones;
this is the same kind of expected-value model for the **four tours that exist** (no luck, a script kept out of
the repo: 20 matches a day at 50% wins, 5 chests a day because the 3–12 h timers allow about that, 4 hourly
claims, 1.5 ladder windows, 3 challenges, the wheel, and the daily pick-cards deal bought when it costs
under 12,000 coins). Results: the engaged free player reaches level 10 and tour 4 on **day 3**; daily coins are
about **5,800 at tour 1 and 36,800 at tour 4** (a win alone pays 3,000 there); chests give about 31 / 6.5 / 1.2 / 0.3
Common / Rare / Epic / Legendary cards a day across the roster.

| Days to unlock and max one archer | Common | Rare | Epic | Legendary |
|---|---|---|---|---|
| Engaged free, buying the daily deal | 22 | 49 | 93 | 165 |
| Engaged free, never buying it | 50 | 130 | 163 | 427 |

Rare lands at about 7 weeks (target ~6) and the Legendary at about 5½ months (target half a year), so the
estimated steps in §4.4 were tuned to this. The Epic and Legendary "with the deal" figures ignore the deal's
15,000 / 30,000-coin price, so they are optimistic; coins gate them, not cards. **Tours 5–8 were a flood
risk** (CL's net wins of 10,000 to 240,000 are 100k to 2.4M coins a day at 10 wins, more than the whole roster
costs); that was settled on 2026-12-14 with 3,500 / 4,000 / 4,500 / 5,000 a win (§5), so this section's four-tour
numbers stay roughly right.

Re-run the model whenever a table changes; it's the check that the tables still agree.

---

## 13. Server authority (Firebase)

### 13.1 What changes

Today the profile is client-owned and merged across devices (`src/account/merge.ts`). For an
economy with real money, **the server owns every balance**:

- `profiles/{uid}` economy fields (coins, gems, totalXp, cards, archer levels, chests, deals,
  challenges, achievements, purchases) become **server-write-only** in `firestore.rules`.
- The client keeps only settings and preferences (selected archer, difficulty, name) — the merge
  logic stays for those.
- Every economy action is a **Cloud Function** call; the client shows the server's answer.

### 13.2 Functions

| Function | Does | Guards |
|---|---|---|
| `reportMatch` | grants match coins/XP, rolls the chest, advances challenges and achievements | per-mode daily caps (§7); one grant per match id; online: both players report and the server grants when they agree, or accepts the host's report with the caps |
| `claimTimedChest` | hourly / 12 h | server clock |
| `startChest` / `openChest` | chest slots | server clock (`skipChest` was removed 2026-12-07; an old client's call is refused) |
| `unlockArcher` / `upgradeArcher` | spend coins/cards/gems | costs from Remote Config, checked server-side |
| `buyDeal` / `refreshDeals` | daily deals | server-seeded rotation, one buy per slot |
| `claimChallenge` / `rerollChallenge` / `openChallengePack` / `claimAchievement` | goals (the pack roll and the free swap are server-run) | progress tracked server-side from `reportMatch` |
| `sendGift` / `claimGifts` | friends | caps both ends |
| `friendRequest` / `respondFriend` / `invitePrivateDuel` | social | rate limits |
| `grantAdReward` | rewarded ads | daily caps; verified with the ad network's server-side callback |
| `verifyPurchase` | Google Play receipt → gems | Google Play Developer API; each purchase token used once |
| `issueLoadout` | signs archer + level for matchmaking | short expiry (10 min) |

**Built (2026-11-28):** one callable `eco` (`functions/src/index.ts`) with an `action` name
instead of one function per row: `load`, `selectArcher`, `selectTour`, `unlock`, `upgrade`,
`claimTimedChest`, `startChest`, `openChest`, `buyCoinBundle`, `buyPickCards`,
`buyGemCards`, `buyWildCard`, `buyCoinPack`, `buyGearPack`, `redeemPurchase`, `ackRefund`, `refreshDeals`, `claimChallenge`, `rerollChallenge`, `claimAchievement`,
`reportMatch`, `reportMatches` (offline queue, max 20), `startMatch` (match ticket / online
registration), `issueLoadout` (signed loadout, §13.4), the social actions (`social`,
`friendRequest`, `respondFriend`, `removeFriend`, `sendGift`, `claimGifts`, `invite`,
`respondInvite`, `cancelInvite` — `src/economy/socialServer.ts`), plus `transferOut` /
`transferIn` for the Google-conflict "keep this device" choice. Online duels: both players register the match id;
a loss pays at once, a win waits for the opponent's report and pays when they agree (one winner,
mirrored scores) or after 5 min of silence; two claimed wins pay
both as a loss. A player who left or dropped sends an **abandon** report (`abandon: true`, never
with `won`): a loss on the record with no coins or XP, stored as a *conceding* report, so the
opponent's win agrees whatever scores the leaver last saw and pays at once. A concession in the
first 20 s is still stored on the match (it pays the leaver nothing either way), so it concedes too
(QA B9, 2026-11-29). Leaving a bot match
uses up its ticket without paying. A match the app was closed in is queued at the next launch
and sent once signed in. Held wins live in `economy/{uid}.pendingWins` and settle on the player's next call. The action list and argument checks are in
`src/economy/protocol.ts` (pure, unit-tested; the function wraps it in a Firestore transaction).
Server clock and server randomness decide timers and rolls. Online matches are still accepted on
both players' agreeing reports (above). Social, ads,
purchases are not built. Verified on the Firebase emulator (14 tests) and deployed 2026-11-28 to
`stick-archer-ea654` (function `eco` in asia-south1, `maxInstances: 10`), with a live spot check.

### 13.3 Offline play and refunds

- Matches played offline count only in the win/loss record when they reach the server: no coins,
  XP, chest or goal progress (owner decision 2026-11-28). Offline practice counts for nothing,
  like any practice (2026-11-29).
- **Refunds / chargebacks (built 2026-12-07):** `voidedPurchasesSweep` runs every 6 hours, reads
  Google Play's voided purchases and takes back exactly what the purchase gave. **The gem balance
  may go negative**, which blocks every gem spend (each spend already checks `gems < price`)
  until play earns it back; a bundle's coins and cards are taken back only down to zero. The player
  sees a one-time notice. Repeat cases are not yet flagged or banned (follow-up).

### 13.4 Signed loadouts (online fairness)

**Built 2026-11-28.** Before matchmaking, `issueLoadout` returns a token
`{uid, archer, level, exp: +10 min}` signed with ECDSA P-256 (`src/economy/loadout.ts`, Web Crypto).
It travels in the room profile; each client checks the opponent's token against the public key
(`VITE_LOADOUT_PUBLIC_JWK`) and uses its level — a missing, forged or someone else's token means
**level 1**. This stops a modified client claiming a stronger archer than it owns. A hacked
**host** can still cheat inside its own match (it is the referee). Keys: `npm --prefix functions
run gen-loadout-key` prints a pair; the private half is the Functions secret `LOADOUT_PRIVATE_JWK`.
The emulator uses a committed dev pair (`functions/.secret.local`).

### 13.5 Cost (approximate — check current Firebase pricing)

Requires the pay-as-you-go **Blaze** plan. At ~40 function calls and ~3 database operations per
call per player per day:

| Daily players | Function calls / month | Rough monthly cost |
|---|---|---|
| 1,000 | ~1.2 M | ~$0–10 (mostly inside free tiers) |
| 10,000 | ~12 M | ~$50–100 |

---

## 14. Data and tunables

### 14.1 Firestore documents

| Document | Contents | Written by |
|---|---|---|
| `economy/{uid}` (built) | coins, gems, level, xp, totalXp, wins, losses, selected archer, paid match ids, timed-chest claims, `eco` state (archers, chests, deals, daily/weekly challenges, achievements, totals), version | server (`eco` function); the owner can read and delete it |
| `profiles/{uid}` (built) | difficulty, displayName, prefsAt | client (preferences only) |
| `transfers/{ticket}` (built) | from uid, expiresAt (5 min) | server |
| `matches/{matchId}` (built) | players, join times, each player's report | server |
| `profiles/{uid}/purchases/{token}` | SKU, gems, status | server |
| `social/{uid}` (built) | code, friends, requests in/out, daily request/gift/collect counters, gift inbox, open challenge | server; owner reads |
| `codes/{code}` (built) | uid | server only |
| `invites/{id}` (built) | from, fromName, to, room, expiresAt (60 s), status | server; its two players read |
| `leaderboards/{week}/players/{uid}` (built) | name, coins (coins paid by counted wins this week — the rank), wins (verified online wins + up to 10 server-bot wins a day), level, archer, at, photo (Google photo URL of a Google-linked winner, else null) — server bots have rows too | server; any signed-in player reads, owner may delete |
| `bots/{id}` (built) | a server bot account: name, country, level, xp, archer + level, wins, losses, style, skill, play window, weekly wins | server only |
| `presence/{uid}` (built) | name, state (online / match), at — by the player; level, archer, power — by the server | any signed-in player reads |

### 14.1b Owner-editable numbers (built 2026-12-13, first slice; not Remote Config)

The admin panel's Config tab edits a Firestore doc, `config/economy`, instead of Remote Config. Only these
sixteen numbers can be changed so far (`src/economy/tunables.ts`): **rewarded matches** `coinsPerMatch` (0),
`coinsPerWin` (100), `xpPerMatch` (25), `xpPerWin` (75), and for each chest tier (`basic` SILVER, `silver` GOLD,
`gold` PLATINUM, `epic`) its `coins`, `gems` and `cards`. Each may be set from a quarter to four times its
default (rounded down / up; a default of 0 may go up to 10), as a whole number; anything else is refused when
saved. Shop prices, tours, unlock costs, duel stats and chest timers were added on 2026-12-21 (§14.1c). Everything else in this document (odds, level curve, upgrade costs, ads, anti-cheat limits) is still a constant in `data.ts`.

- **How it applies:** `eco` reads the doc on every call and passes the numbers into `runAction` (like
  `config/anticheat`), so a change takes effect on the next call, for everyone signed in. A missing doc, or one
  that fails the checks as a whole, means the built-in numbers; it is never half applied. Existing payouts and
  the pinned tests are unchanged with no doc (`tunables.test.ts` replays seeded games with and without the
  defaults and compares them).
- **What the player sees:** `load` and `claimDevice` return the effective numbers; the device keeps them in
  memory (not saved) and draws the tour cards' win reward and the chest contents from them. A device learns a
  change the next time it opens the game; until then its cards show the old win reward while the server pays
  the new one (the result screen always shows what was paid). Guests and signed-out play use the built-in
  numbers. Not covered yet: the Shop deal prices and upgrade costs, and the **bot accounts**, which keep the
  built-in match numbers (their coins and XP are simulated, not paid).
- **Audit:** `config.set` with `doc: 'economy'` is owner-only and audited with before and after like the other config docs.

### 14.1c More owner-editable numbers by path (built 2026-12-21)

`config/economy` also takes `n`, a map of dotted paths to numbers (`{ "v": 1, "n": { "shop.refreshGems": 30, "tours.2.level": 6 } }`),
validated by one registry in `tunables.ts` (`tunableFields()`), the same on the server, in the engine and in the app. The paths:
**shop** `shop.coinBundle.{coins,gems}`, `shop.coinPacks.<i>.{coins,gems}`, `shop.refreshGems`, `shop.wildCards.<rarity>.{cards,gems}`,
`shop.pickCards.<rarity>.<0 cards|1 coins>`, `shop.gemCards.<rarity>.<0 cards|1 gems per card>`, `shop.gear.<rarity>.<0 uses|1 coins>`,
`shop.gearPacks.<bow|arrow>.<rarity>.<stack>.<0 uses|1 gems>`; **archers** (each archer on its own, starting from its rarity's shipped numbers, 2026-12-21 later): `archers.<id>.unlockCoins` (and `unlockGems` where gems can buy it), `overflowCoins` (what a spare card pays at the top level), `upgradePoints` (the points bar), `upgradeCards.<0-8>` and `upgradeCoins.<0-8>` (the cost to leave level 1 to 9), and the stats `hp`, `body`, `speed` at level 1 with their per-level steps `hpStep`, `bodyStep`, `speedStep`;
**tours** `tours.<i>.{level,mult,matchMult}`; **chest timers** `chestMinutes.<tier>`; **gear stats** `stats.bows.<id>.{hp,speed}`, `stats.arrows.<id>.{dmg,wind}`. The first release of this section had the base stats per rarity (`stats.rarity.<rarity>.<hp|body|speed>`); a stored doc that still holds them is accepted and applied to every archer of that rarity, then the archer's own numbers win.

- **Ranges:** money, counts, minutes and unlock costs: a quarter to four times the default, whole numbers (as in §14.1b). Tour multipliers: a
  quarter to four times, three decimals. Tour levels: 2 to 100, strictly rising; tour 1 stays at level 1. **Duel stats are tighter** because they
  change how a duel plays: an archer's level 1 hp, damage and speed 0.5x to 2x (whole) and each per-level step 0 up to twice (at least 3); upgrade cards at least 1; a bow's extra HP 0 up to twice (at least 6); bow speed and
  arrow damage and wind multipliers 0.75x to 1.25x (three decimals). A bad value refuses the whole save (`n.<path>` is named); a stored doc
  that fails as a whole is ignored by the server.
- **Not editable:** odds (gear deal rarity, chest and wheel odds), the level and XP curve, per-level stat steps, the real-money gem packs (the Play
  Console owns those), challenge and achievement numbers, anti-cheat limits. "Cards to unlock" is not a game number: archers unlock for coins or gems (the admin used to show a per-rarity figure that nothing reads).
- **How it applies:** as §14.1b: the server reads the doc on every `eco` call and charges and pays the new numbers at once; `statsFor` (the one place
  both referees and the Archers screen get a duel's numbers) and the unlock, shop, tour and chest screens read the device's copy of the effective
  numbers (`liveTunables()`), set from `load`/`claimDevice`. **A device keeps the old numbers until it next loads, and an installed app build
  from before 2026-12-21 never reads the new sections**, so it shows the shipped prices and stats while the server charges the new ones. A guest or
  offline device uses the shipped numbers.
- **Not covered:** the bot accounts (their level and card spending in `bots.ts` read the shipped upgrade-card table) and the profile "tour" shown for other players keep the shipped tour levels and stats (their coins and XP are simulated).
- **Online duels:** each peer derives both archers' stats from its own copy of the numbers. Two peers on different copies (one loaded before an
  edit, the other after, or an old build) can draw different max HP for the same archer; the referee host's numbers decide hits and deaths. Edit duel
  stats rarely and expect a short mismatch window (DECISIONS.md).

### 14.2 Remote Config keys (defaults are the numbers in this document)

- **Match:** `coins_per_match` 10 · `coins_per_win` 25 · `xp_per_match` 25 · `xp_per_win` 75 ·
  `daily_rewarded_matches` 40 ·
  `score_to_win` 5.
- **Level:** `max_account_level` 100 · `coins_per_level_up` 500 · `gems_per_milestone_level` 10 ·
  `milestone_level_interval` 5 · `overflow_xp_to_coins` 1.
- **Tours:** `tour_levels` [1,3,5,8,10,12,14,16] · `tour_coin_multipliers` [1,1.2,1.45,1.75,2.1,2.5,3,3.6].
- **Archers:** `archer_base_stats_<rarity>` · `upgrade_step_health` 0.05 · `upgrade_step_damage` 0.04 ·
  `upgrade_step_draw` 0.03 · `card_upgrade_costs_<rarity>` · `coin_upgrade_base_<rarity>` ·
  `card_unlock_count_<rarity>` · `archer_unlock_coins` · `card_overflow_coins_<rarity>`.
- **Chests:** `chest_slot_count` 4 · `chest_minutes_<tier>` · `chest_coins_<tier>` ·
  `chest_gems_<tier>` · `chest_cards_<tier>` · `chest_rarity_split_<tier>` · `chest_tier_odds_win` ·
  `chest_tier_odds_flawless`.
- **Timed chests:** `coins_hourly` 100 · `coins_12h` 600 · `gems_12h` 5.
- **Deals:** `deal_card_counts` · `deal_card_coin_prices` · `deal_gem_per_card` ·
  `gem_coin_bundle_rate` · `deal_refresh_gems` 20.
- **Goals:** `challenge_pool_daily` · `challenge_pool_weekly` · `challenge_swaps_per_day` 3 (1 free) · `challenge_points_daily` 15 · `challenge_points_weekly` 40 · `challenge_pack_points` 300 ·
  `achievements`.
- **Social:** `gift_coins` 200 · `gift_receive_cap` 10 · `gift_expiry_days` 7 · `max_friends` 100 ·
  `friend_requests_per_day` 20 · `invite_seconds` 60.
- **Matchmaking:** `mm_power_band` 0.05 · `mm_band_widen` 0.03 · `mm_widen_seconds` 3 ·
  `mm_bot_seconds` 10 · `bot_power_band` 0.02.
- **Ads & IAP:** `rewarded_daily_cap` 6 · `rewarded_cap_<placement>` · `rewarded_coins` 35 ·
  `rewarded_gems` 2 · `interstitial_every_n` 3 · `interstitial_min_seconds` 90 ·
  `interstitial_grace_hours` 24 · `starter_bundle_enabled` · `gems_account_link` 100.

---

## 15. Analytics and targets

**Events:** `currency_earned` / `currency_spent` (with `currency_type`, `reason`, `balance`) ·
`match_end` (`mode`, `tour`, `won`, `opponent_is_bot`, **`power_delta`**, `headshot_decided`) ·
`archer_unlocked` · `archer_upgraded` · `cards_earned` / `cards_spent` / `cards_overflow` ·
`chest_earned` / `chest_opened` / `chest_skipped` (`ad` only) · `deal_purchased` ·
`challenge_completed` / `challenge_rerolled` · `achievement_claimed` · `friend_added` ·
`private_duel` · `gift_sent` / `gift_claimed` · `ad_watched` (`placement`) ·
`iap_purchased` (`sku`, `first_purchase`) · `tour_unlocked` · `level_up`.

**Wired (2026-11-28, Android app only — `src/native/events.ts`):** `match_end` (`mode`, `won`,
`opponent_is_bot`, `score`, `opponent_score`, `headshots`, `abandon`, `paid`), `currency_earned`
from matches, `chest_earned`, `level_up`, `tour_unlocked`, `archer_unlocked`, `archer_upgraded`,
`chest_opened`, `chest_skipped`, `deal_purchased`, `challenge_completed` / `challenge_rerolled`,
`achievement_claimed`, plus `timed_reward_claimed`. Not yet: `power_delta` and `headshot_decided`
on `match_end`, `currency_spent`, card events, friend/gift events, ads and IAP events.

**Watch:**

| Measure | Healthy starting target |
|---|---|
| Day-1 / 7 / 30 retention | 35% / 12% / 5% |
| Paying players | 1.5–3% |
| Matches decided by a large power gap (> 30%) | under 15% |
| Upsets: lower-Power player wins | 30–40% |
| Free players' coins sitting unspent | not growing week over week |

`power_delta` and upset rate are how we know whether "strong power" has become "pay to win".

---

## 16. Screens needed

| Screen | Purpose |
|---|---|
| Shop | one scrolling storefront: Featured, Daily deals, Wild cards, Gear, Gems, Coins (§9.8) |
| Roster | all archers, owned/locked, card bars (`17 / 50`), Power |
| Archer detail | Cricket League's player popup, rotated for landscape (built 2026-12-06): the photo card on the left with only the card count (`0 / 2`) under the photo, and Upgrade / Use (or the Unlock routes) stacked beneath it; on the right the name, kind, `POWER: n +gain (out of max at Lv 10)`, `Level n`, "Upgrade available", and a STATS panel (icon, name, green next-level gain, value, bar scaled against the best archer at Lv 10) |
| Chest bar (on the menu) | 4 slots, timers, ad speed-up (pending), open |
| Chest opening | full-screen, one reward per tap, then a summary (§8) |
| Chest odds | the §8 tables |
| Tour select | tours, lock levels, multipliers |
| Challenges (from HOME) | points bar + pack, 3 daily + weekly cards, progress, claim, swap (free, then by ad) |
| Rank: leaderboard | this week's top 20 by coins won online (server bots included) + my rank |
| Rank: achievements | list with progress |
| Friends | list, presence, challenge, gift, add by code, requests |
| Gift inbox | collect gifts |
| Level-up / tour unlock | celebration |

**Art needed:** 5 new archers (4 + Legendary) with idle/charge/fire/ragdoll poses and avatars;
arena backgrounds for tours 5–8; chest art for 4 tiers (closed/open); card frames per rarity;
shop pack icons.

---

## 17. Compliance

- **Random rewards:** chests show their odds in-app (§8) and can't be bought.
- **Age rating:** stylised archery combat → target 13+ and stay out of the Google Play *Families*
  program (which restricts ads and data). Pick an ad network certified for that audience.
- **Account deletion:** in-app (built) plus a web page (`site/delete-account.html`, built and deployed 2026-11-28), as Google Play requires. Server cleanup: ONLINE_AND_ACCOUNTS.md.
- **Refunds:** handled via voided purchases (§13.3). Prices use Google Play's regional tiers.
- **Privacy:** declare Firebase (auth, database, analytics) and the ad network in the Play Data
  Safety form and privacy policy. Policy: `site/privacy.html`; form answers drafted in
  `Documentation/PLAY_STORE_RELEASE.md` §3 — keep the two in step.

---

## 18. Open questions (need data, not opinions)

- Revenue targets (revenue per daily player, payer conversion, lifetime value) to tune §11 and §12
  against.
- Ad mediation partner.
- Whether the 15% Power band leaves queues too empty at launch player counts — tune
  `mm_power_band` from real wait times.

---

## 19. Suggested build order

1. Server authority: Cloud Functions, server-owned balances, rules, offline queue.
2. Roster and power: archer table, stats in the duel, upgrades, Roster and Archer screens,
   signed loadouts.
3. Chests: slots, timers, opening, odds screen.
4. Shop: daily deals, gem packs, purchase verification, starter bundle, rewarded ads.
5. Challenges and achievements.
6. Friends, presence, private duels, gifts.
7. Tours 5–8 and the Legendary, as art lands.

---

## Appendix A. Cricket League reference (screenshots, 2026-11-28)

> **Superseded for numbers (2026-12-13):** the full set of observed CL numbers (all 8 tours, upgrade
> steps, packs, shop, leagues) is in `Documentation/CRICKET_LEAGUE_REFERENCE.md` §17, and the proposed
> move to CL's numbers is `docs/superpowers/specs/2026-12-14-cl-parity-design.md` (draft, awaiting
> owner sign-off; nothing in this document has changed yet). The notes below are kept for history.

What the live game showed on 2026-11-28, from 20 phone screenshots of two accounts: a brand-new
guest account (2,000 coins, 20 gems) and a Facebook-linked account (130,840 coins, 41 gems, level
85). **This is reference only.** It records what Cricket League does, not what we adopt. The
decisions in §1 and the numbers in §3–§11 still apply. The screenshots aren't in the repo because
the art belongs to Miniclip. Prices are in BDT because the account is in Bangladesh.

### A.1 Covered by this design (for comparison)

| Cricket League | Observed | Ours |
|---|---|---|
| Link account bonus | Facebook link: 100 gems, plus friends, cloud save and gifts | Google link: 100 gems (§3.2) |
| Free coins on the home screen | 100 coins free, then rewarded-ad steps: 150 → 250 coins (new) or 750 → 850 (level 85), a pack that opens immediately, 5 gems | Hourly 100 coins + the four-row Free Rewards ad ladder (§9.1, §11.3) |
| Daily deals | Free 100 coins · ad for 150 coins · basic pack 9 gems · single cards by rarity: Common 10 · Rare 75 · Epic 250 gems | 3 slots (§9.2) |
| Card counts on cards | `1/4`, `1/3`, `2/3`; an over-full count like `452/200` shows when coins are short | `17 / 50` (§16) |
| Locked roster | Silhouettes with "Find it in Tour N+" | Roster screen (§16) |
| Gem IAP ladder | 200 gems BDT 145 · 600 (+20%) 360 · 1,400 (+40%) 729 · 3,000 (+50%) 1,450 · 8,000 (+60%) 3,645 · 20,000 (+100%) 7,290 | §11.2 |
| Coin IAP | 150,000 · 400,000 · 1,000,000 coins (+50% to +100%) | ❌ money buys gems only (§11.1) |
| Remove ads | "Make any purchase to remove ad breaks" | ❌ no remove-ads (§11.2) |
| Character bundles | Common pack: 50 cards + 25 ball items, BDT 360, "2X value", 6 d 23 h timer · Epic batsman pack: 20,000 coins + 1 epic card + 200 gems, BDT 290 | Starter bundle / limited offer (§11.2); we don't sell cards for money |

### A.2 Not in this design yet

| Mechanic | What it showed | Notes for us |
|---|---|---|
| **Tour entry fee and prize** | Tour 1 (Mumbai): entry 100 coins, prize 200 coins; "Players online: 1,750" | Entry fees are ❌ in §1. A "players online" count per tour is worth considering on Tour select (§16) |
| **Spin & Win** | One free spin a day; prizes: Basic pack · Deluxe pack · Elite pack · 10,000 coins · 10 gems | Built as a free daily spin (§9.6); CL also sells spins for money (BDT 72 seen 2026-11-30), which we don't |
| **Bats and balls tabs** | Starter bat/ball ∞, special ones with counts (x2, x87), rarity cards; each changes strength | Adopted as bows and arrows (§4.6) |
| **Mystery-card timing mini-game** | Timing meter EARLY/LATE with "GOOD", four "?" cards that pay prizes | Adopted as Daily Target Smash (§9.7) |
| **Season pass ("Super Over Season")** | ~3-week season; points per match; 30 points per tier; free track (e.g. 200 coins, a card, a ball item) and paid Elite track (an epic card, 15 gems per tier); Elite also makes packs unlock **2× faster** | Deferred (§1, §9.5). 2× faster unlocking would act on our chest timers (§8) |
| **Upgrade-reward bar ("P" points)** | Every upgrade gives P points (e.g. +10); a bar (`0/30`, `90/150`) pays a reward when full | Not designed. Cheap to add: it rewards spending, which our coin sinks need (§12) |
| **Weekly leagues** | Three tabs, ranked by coins earned this week, season ends weekly. **League** (Rookie tier, ~28 players): 1st 5,000 · 2nd 2,500 · 3rd–6th 1,000 · 7th–20th 250 coins. **Country**: 1st 500 · 2nd 250 · 3rd–10th 75 · 11th–50th 15 gems. **World**: 1st 1,750 · 2nd 1,200 · 3rd–10th 700 · 11th–99th 300 gems. "Last week's result" button | Deferred (§1). Ranking by coins earned rewards grinding, not skill; if we add leagues, consider wins or a rating instead |
| **Per-character skill and stat bars** | Card shows skill `35 (out of 45)` and +5 on upgrade; five stat bars (e.g. Accuracy, Planning, Timing, plus one per delivery type); a separate **Mastery** tab | We use three stats and Power (§4.2–4.3). Showing them as bars with the upgrade gain in green would read well on Archer detail |
| **Upgrade cost at high level** | One upgrade at level 8 cost 150,000 coins | Ours, level 9 → 10: 25,600 (Common) to 256,000 (Legendary) (§4.4) |
| **Profile stats** | Matches, wins, win rate, current and best win streak, coins earned, world best / country best; clubs unlock at level 6; level 1 needs 136 XP | Not designed. Win streak is also a natural challenge (§9.3) |

### Gear on screen (2026-12-01)
Matchmaking shows "Your gear: <bow> + <arrow>" once an opponent is found; the result screen shows what is left of each non-Starter item ("FALCON BOW 2 left"). A chest's info popup lists "xN Gear" (CHEST_GEAR_USES). A flying arrow's trail takes its arrow's colour (`ARROW_TRAIL` in `src/ui/gear.ts`).
