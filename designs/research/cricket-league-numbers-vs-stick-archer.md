# Cricket League vs Stick Archer: the numbers side by side

Date: 2026-12-26. **CL** = the default `gameConfig` shipped in Cricket League 1.38.0 (see
[cricket-league-teardown.md](cricket-league-teardown.md) §5). **SA** = our values in `phaser-game/src/economy/data.ts` and
[ECONOMY.md](../../phaser-game/docs/ECONOMY.md).

Caveat: CL's server can override these defaults, and some tables have A/B arms (we read the `Control` / `default` arm).
They agree with every CL screenshot we checked, so treat them as close to live, not guaranteed.

Legend: ✅ same · 🔧 our *estimate* is wrong, and CL's real number is now known · ⚖️ deliberate difference (keep, or decide again on purpose)

---

## 1. What already matches

| Item | CL | SA | |
|---|---|---|---|
| Tour unlock levels | 0 / 3 / 5 / 8 / 10 / 12 / 14 / 16 | 1 / 3 / 5 / 8 / 10 / 12 / 14 / 16 | ✅ |
| Gem packs | 200 / 600 / 1,400 / 3,000 / 8,000 / 20,000 at price steps 2 / 5 / 10 / 20 / 50 / 60 | same amounts, $0.99 … $59.99 | ✅ (CL also A/B tests +10–30% bonus arms) |
| Wild cards, first stack | Common 5 for 100 · Rare 4 for 600 · Epic 4 for 2,000 gems | same | ✅ |
| Weekly league prizes (bottom league) | 5,000 / 2,500 / 1,000 / 250 coins | same | ✅ |
| XP, first two levels | 136, 240 | 136, 240 | ✅ |
| Level 2 reward | 20 gems | 20 gems | ✅ |
| Silver chest (CL Common box, tier 1) | 3 h, 100 coins, 3 cards | 3 h, 100 coins, 3 cards | ✅ |
| Common card steps, levels 1–4 and 6–10 | 4 · 6 · 10 · 20 · **50** · 100 · 150 · 200 · 250 | 4 · 6 · 10 · 20 · **40** · 100 · 150 · 200 · 250 | ✅ except one step (below) |
| Common coin steps, levels 6–10 | 40k · 80k · 150k · 220k | 40k · 80k · 150k · 220k | ✅ |

## 2. Our estimates that CL's data corrects 🔧

These are numbers ECONOMY.md marks `est.` or fitted between screenshots. Each change is drop-in: same shape, real value.

### 2.1 Card steps (CL stores them as running totals; these are the steps)

| Rarity | CL steps (total) | SA steps (total) |
|---|---|---|
| Common | 4 · 6 · 10 · 20 · **50** · 100 · 150 · 200 · 250 (790) | 4 · 6 · 10 · 20 · 40 · 100 · 150 · 200 · 250 (780) |
| Rare | 4 · 6 · **10** · 15 · **25 · 40 · 60 · 80 · 100** (340) | 4 · 6 · 8 · 15 · 20 · 30 · 45 · 65 · 90 (283) |
| Epic | 3 · 4 · 6 · 10 · **14** · 20 · **25 · 30 · 50** (162) | 3 · 4 · 6 · 10 · 15 · 20 · 30 · 45 · 60 (193) |
| Legendary | **CL has no Legendary rarity.** Some Epics get levels 11–12 (+10, +20 cards) | 2 · 3 · 4 · 6 · 8 · 12 · 18 · 25 · 35 (113), all est. |

### 2.2 Coin steps: CL has three tables per rarity

CL gives each player card one of three upgrade tables, cheapest first, by the city it unlocks in (`minTier`).
Our single estimated table sits inside CL's range at the low end:

| Rarity | CL cheap / mid / dear table, total coins to level 10 | SA total |
|---|---|---|
| Common | 522,500 / 822,000 / 1,221,000 | 536,500 |
| Rare | 3,565,000 / 5,560,000 / 8,040,000 | 1,170,000 |
| Epic | 17,550,000 / 25,550,000 / 37,400,000 | 3,190,000 |

CL's cheap Common: 500 · 1,000 · 3,000 · 8,000 · 20,000 · 40,000 · 80,000 · 150,000 · 220,000.
Our first steps (1,500 / 3,000 / 6,000 / 12,000 / 24,000) cost more than CL's at the start.
**Rare and Epic look 3–8× cheaper than CL only because CL's match income is also far bigger.** Read §3 before copying these.

### 2.3 Chest timers and contents

| Our tier | SA | CL equivalent (tier 1 → tier 8) |
|---|---|---|
| Silver | 3 h · 100 × tour coins · 3 cards | Common box: 3 h · 100 → 350 coins · 3 → 6 cards |
| Gold | **4 h 4 m** · 170 × tour · 2–3 gems · 9 cards | Rare box: **8 h** · 150 → 400 coins · 2–3 gems · 6 → 12 cards · 1–3 balls |
| Platinum | **8 h 12 m** · 600 × tour · 3–4 gems · 13 cards | Epic box: **12 h** · 300 → 800 coins · 3–4 gems · 10 → 17 cards · 1 bat + 2–5 balls |
| Epic | 12 h · 1,500 × tour · 15 gems · 45 cards (est.) | — (CL has only **3** timed box types) |

- 🔧 **CL has no 4 h 4 m or 8 h 12 m timers.** Its boxes are exactly 3 h / 8 h / 12 h, so those readings were countdowns caught mid-timer. Gold → 8 h and Platinum → 12 h is the real mapping.
- 🔧 CL boxes get more **cards** per city (Common 3 → 6), while their **coins** rise only gently (100 → 350, about 3.5×). We scale coins by `mult` (up to 3.6×) and keep cards flat: the reverse emphasis.
- ⚖️ Our 45-card Epic chest has no CL counterpart. CL's biggest box at the top city holds 17 cards.
- CL's rare-card chance per box also rises by city (Common box 8.7% → 24%, Rare box 60% → 80%, Epic box 15% → 41% plus an Epic chance of 3% → 5.5%).
- ⚖️ CL lets players skip a timer for **1 gem per 10 minutes** (a 3 h box = 18 gems). We have no gem skip (halal rule 7). Keep.

### 2.4 Account XP

| | CL | SA |
|---|---|---|
| XP per level 1–12 | 136 · 240 · 305 · 350 · 450 · 700 · 1,000 · 1,400 · 1,800 · 2,500 · 3,000 · 3,600 | 136 · 240 · 344 · 448 · 552 … (+104 a level, slowly curving) |
| Late levels | **flat 10,000 a level from about level 20** | reaches about 10,000 only at level 85 |
| Total to level 100 | 880,981 | about 570,000 |
| XP per match | **scales by city**: win 70 → 700, loss 50 → 350 (tier 1 → tier 8) | flat: win 100, loss 50 |
| Level-up reward | **10 gems every level** (15–20 on some), **no coins** | 500 × level coins, plus 10 gems every 5th level |

- 🔧 "About 10,000 at level 85" in §6 came from one profile screenshot. CL actually reaches 10,000 by level 20 and stays flat. Its early levels are steeper, but higher cities pay up to 7× the XP per match, so the progression feels similar.
- 🔧 Level-ups in CL pay **gems, not coins**. Over 100 levels that is about 1,100 gems and 0 coins. Ours pays about 2.5 million coins and 200 gems, a large coin faucet that CL doesn't have.

### 2.5 Daily missions

CL: 3 a day, 1 free replace, unlocked at level 3. Rewards are **100–500 coins or 1–6 gems**, plus Mega Pack points (40 / 80 / 180 / 280 / 500 by level band).
SA: 3 a day, rewards **300–1,000 coins**, no gems. Ours pay 2–3× CL in coins and never gems.

## 3. Deliberate differences ⚖️ (decide again only on purpose)

### 3.1 Match coins: entry fees change everything

| City / tour | CL prize / fee | CL net win | CL expected per match at 50% wins | SA win (no fee) | SA expected at 50% |
|---|---|---|---|---|---|
| 1 | 200 / 100 | +100 | **0** | 50 | 25 |
| 2 | 500 / 250 | +250 | **0** | 100 | 50 |
| 3 | 2,000 / 1,000 | +1,000 | **0** | 200 | 100 |
| 4 | 6,000 / 3,000 | +3,000 | **0** | 500 | 250 |
| 5 | 20,000 / 10,000 | +10,000 | **0** | 1,000 | 500 |
| 6 | 60,000 / 30,000 | +30,000 | **0** | 2,000 | 1,000 |
| 7 | 200,000 / 105,000 | +95,000 | **−5,000** | 5,000 | 2,500 |
| 8 | 500,000 / 260,000 | +240,000 | **−10,000** | 10,000 | 5,000 |

The fee is exactly half the prize (more in the top cities). **A 50% player earns nothing from matches in CL.** Match coins only
move between winners and losers; CL's real coin income is chests, missions, ads and level-ups. Its huge upgrade costs (§2.2) are
paid by players who win more than half their matches.
We have no fees (halal rule 3), so every win is new coins. That is why our costs *must* stay lower than CL's. Copying CL's
Rare and Epic tables without its fees would make them several times harder to reach.

### 3.2 Bots and difficulty by city

CL's `tiers` table shifts AI skill by city: **+35 / +20 / +10 / 0 / −10 / −20 / −30 / −40** on accuracy, timing and prediction.
The first cities are padded easy and the last ones are hard. Matchmaking waits 20 s in cities 1–4 and up to 40–120 s in cities 5–8.
SA picks the nearest-Power bot with its own fixed skill, and the tour doesn't change bot difficulty. **Idea worth stealing:** a per-tour
bot-skill offset, so tour 1 feels winnable and tour 8 feels elite, without touching Power matching.

### 3.3 Leagues

CL has 10 leagues: promote the top 50% → 10%, demote the bottom 20%, coin multiplier 1.0 → 1.4, +0 → +3 cards per box, and prizes that
grow per league (the bottom league pays 5,000 / 2,500 / 1,000 / 250 coins, a higher one 25,000 / 15,000 / 5,000 / 1,500). We copied only the
bottom league's prizes. CL also has Country and World boards paying gems (World: 1,750 / 1,200 / 700 / 300). ECONOMY §9.9 explains why
we haven't built those.

### 3.4 Other CL systems with numbers we don't have

Trophy Road (90 milestones up to 19,500 trophies), Piggy Bank (from level 12), Season Pass, Fortune Shot / Score Smash,
gear stacks bought with gems (CL balls 10 / 50 / 100 and bats 5 / 15 / 35, the same stacks we use), and bigger wild-card stacks
(Common 25 for 500 / 52 for 1,000 gems; Rare 28 for 4,200 / 58 for 8,400; Epic 16 for 8,000 / 32 for 15,000).

## 4. Suggested changes (not applied; the owner decides)

Low risk, still CL parity (estimates → real values):
1. Common card step 5: 40 → **50**. Rare and Epic card steps → CL's (§2.1).
2. Chest timers: Gold 4 h 4 m → **8 h**, Platinum 8 h 12 m → **12 h** (or rename the tiers to CL's three).
3. Common coin table → CL's cheap table (500 … 220,000), which makes the first upgrades cheaper.

Bigger, needs a pacing re-run first (ECONOMY §12 hasn't been re-run since 2026-12-15):
4. XP curve to CL's shape (steeper early, flat 10,000 from level 20) **together with** XP per match scaled by tour.
5. Level-up rewards: coins → about 10 gems a level. This removes a large coin faucet and adds about 900 gems over 100 levels.
6. Chest cards rising by tour instead of only coins.
7. A per-tour bot skill offset (§3.2). It touches both referees: `GameScene.ts` and `match.ts`.

Keep as is: no entry fees, no gem skip, win-only match coins, lower Rare and Epic costs (they follow from no fees), and our own
Legendary rarity.
