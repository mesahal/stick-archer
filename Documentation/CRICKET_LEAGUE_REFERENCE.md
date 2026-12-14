# Cricket League (Miniclip) — Feature Reference & Stick Archer Adoption Guide

> **Purpose:** Study Miniclip's *Cricket League* to decide which commercial/meta features
> to bring into Stick Archer. This is a **reference document**, not a clone spec — archery
> mechanics stay; the meta shell is what we borrow from.
>
> **Sources:** App Store / Google Play listings, Miniclip-published descriptions, IGN &
> GamingOnPhone guides (2024–2025). Features evolve with seasons; verify in-game before
> copying exact numbers.
>
> **Last updated:** 2026-08-02 (Stick Archer status columns corrected against shipped code)

**Related:** [PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md) · [ECONOMY.md](../phaser-game/docs/ECONOMY.md)

---

## 1. What Cricket League is

| Attribute | Detail |
|-----------|--------|
| **Developer / publisher** | Miniclip |
| **Genre** | Real-time **1v1** multiplayer sports (cricket) |
| **Session length** | ~3–5 minutes per match (2-over format) |
| **Platforms** | iOS, Android (100M+ downloads cited in press) |
| **Core fantasy** | Quick duel → earn currency → upgrade roster → climb leagues |
| **Stick Archer parallel** | Same **1v1 duel scale** and **mobile F2P meta** pattern |

Cricket League succeeds because the **skill moment is simple** (timing bat/bowl) but the **retention layer is deep** (collection, upgrades, tours, seasons, ranked).

---

## 2. Main navigation (shell structure)

Bottom tab bar — five primary destinations:

| Tab | Purpose |
|-----|---------|
| **Home** | Play button, seasonal banners, quick events (Spin & Win, Score Smash, Challenges) |
| **Friends** | Social graph, gifts, account link for cloud save + gem bonus |
| **Team** | Roster of collectible player cards, upgrades, mastery |
| **Shop** | IAP, daily deals, card packs, equipment (bats, balls), currencies |
| **Leagues** | Ranked standings: League / Country / World tiers |

**Home hub promos** (rotating): Koukaburra Season, Free Coins, Score Smash, Challenges, Spin & Win, Offers.

### Stick Archer equivalent (proposed)

| Cricket League | Stick Archer today | Proposed |
|----------------|-------------------|----------|
| Home | Main Menu (Play, Practice, badge) | Add event carousel + primary CTA |
| Friends | — | P4 — friends list, gifts |
| Team | Character select (2 chars) | Expand to roster + upgrades |
| Shop | API only (`ProfileManager`) | P3/P4 — shop UI |
| Leagues | — | P4 — ranked leaderboard |

---

## 3. Core gameplay features

### 3.1 Match format

| Feature | Cricket League | Stick Archer today |
|---------|----------------|-------------------|
| Format | 2 overs (bat + bowl phases) | First to 5 kills |
| Duration | 3–5 min | ~2–4 min (varies) |
| Roles | Both players bat **and** bowl | Both players shoot only |
| Tutorial | 3 practice balls on first launch | — (FTUE not built) |
| Difficulty ramp | 1-over matches early → 2-over unlocked by level | Practice AI difficulties ✅ |
| Real-time PvP | ✅ worldwide matchmaking | ✅ Photon random room |
| Offline / AI | Effectively online-first | ✅ Practice vs AI |
| Low-bandwidth polish | Claims 2G/3G smooth play | Not optimized yet (P0/P5) |

### 3.2 Skill & variety (in-match)

| Feature | Cricket League | Stick Archer parallel |
|---------|----------------|----------------------|
| Simple controls | Tap/hold timing | Tap/hold charge + auto sway ✅ |
| Special deliveries | Doosra, sling, in/out swing | Wind + gravity per round ✅ |
| Equipment affecting play | Ball types change odds | **Not yet** — arrow types / bows (future) |
| Multiple stadiums | 8 tour cities (visual + unlock) | 6 arena layouts ✅ (could add themed skins) |
| Character roster | 25+ collectible players | 2 characters ✅ |

**Adoption idea:** Treat **arrow types** or **bow perks** like cricket **ball types** — meta upgrade that slightly changes physics (not raw damage pay-to-win).

---

## 4. Progression & economy

### 4.1 Currencies

| Currency | Earned from | Spent on |
|----------|-------------|----------|
| **Coins** | Match wins, hourly login, ads, packs | Player upgrades, match entry fee (some modes), shop |
| **Gems** | Achievements, IAP, friends link, packs | Daily deals, premium packs, speed-ups |

*(All four gem faucets are now matched in our design — see FEATURES §2.2.)*

**Stick Archer today:** coins, gems, XP and account level all exist (`PlayerProfile`,
`ProfileManager`), earned from matches, level-ups and the hourly/12h chests. The **spend**
side is the gap — one coin sink (Soldier, 500) and **zero gem sinks**. No match entry fee.
Full breakdown: [ECONOMY.md](../phaser-game/docs/ECONOMY.md).

### 4.2 Player / character progression

| Feature | Cricket League | Stick Archer |
|---------|----------------|--------------|
| Collectible roster | 25+ characters (Common/Rare/Epic) | 2 shipped; **6 (Common/Rare/Epic) approved**, collected via cards |
| Card upgrades | Spend coins to level cards → better stats | **Approved:** 10 levels/archer, +2% stats each, **cards + coins (CL parity)** |
| Mastery (2025) | Per-player challenge tracks → coins, gems, gear | — |
| Team building | Pick squad for matches | Pre-match character select ✅ |
| Unlock gating | Tours locked by **account level** | Unlock API + one gated character ship; tour table approved, no shop UI |

### 4.3 Tours / locations (content gating)

Eight iconic cities: Mumbai (free start), Karachi, Adelaide, Dubai, Johannesburg, Dhaka, Melbourne, London.

- Unlocked by **reaching account levels**
- Higher tours = **more coin rewards**
- Visual stadium change per tour

**Stick Archer parallel — approved:** 8 tours gated by account level (1/3/6/10/15/22/32/45), each a matchmaking bracket, a coin multiplier (1.00→3.60) and a theme. Four arena backgrounds exist; tours 5–8 ship when their art lands. Detail: [ECONOMY.md](../phaser-game/docs/ECONOMY.md).

### 4.4 Post-match rewards

| Reward type | Cricket League | Stick Archer |
|-------------|----------------|--------------|
| Base coins for playing | ✅ | ✅ `GrantMatchRewards` |
| Win bonus | ✅ | ✅ |
| Performance packs | Basic / Deluxe / Elite player packs (timed unlock) | **Approved:** 4 timed chest tiers, 4 slots, gem skip |
| XP / level | ✅ | ✅ |

**Adoption priority:** **Timed loot packs** after good performances — strong retention, medium build effort (P4).

---

## 5. Retention systems (daily / hourly)

| System | How it works | Stick Archer status |
|--------|--------------|---------------------|
| **Hourly free coins** | Login every hour → 100 coins | ✅ 100 coins, 60 min |
| **12-hour mega reward** | 600 coins + 5 gems + Basic Pack (often ad-gated) | ✅ 600 coins + 5 gems (no pack, no ad gate yet) |
| **Daily Deals** | Rotating gem-priced offers in shop | ⬜ approved (3 slots, UTC-midnight rotation) |
| **Daily login streak** | Escalating rewards | ⬜ |
| **Challenges / quests** | Complete tasks for currency | ⬜ |
| **Spin & Win** | Wheel mini-game (IAP spins too) | ⬜ |
| **Score Smash** | Limited-time score event mode | ⬜ |

These are the **highest ROI retention** features Cricket League uses — Stick Archer has analytics to measure them once built (P1 ✅). The two login chests now ship; note they are **wall-clock cooldowns, not calendar-day resets**, so there is no streak mechanic.

---

## 6. Social features

| Feature | Cricket League | Stick Archer |
|---------|----------------|--------------|
| Friends list | ✅ dedicated tab | ⬜ |
| Play with friends | Invite / rematch | ⬜ (Photon rooms possible) |
| Gifts | Exchange gifts with friends | ⬜ |
| Account link bonus | Gems for linking (Facebook etc.) | Cloud save seam exists 🟡 |
| Leaderboards | League / Country / World | ⬜ |
| Chat | Limited social in friends | ⬜ |

**Adoption note:** Friends + private rooms are natural fits for Photon; gifts need economy design to avoid inflation.

---

## 7. Live ops & seasons

| Feature | Description |
|---------|-------------|
| **Seasonal events** | e.g. "Premier League Finals Season" — themed UI, prizes |
| **Elite Pass** | ~$5 seasonal battle-pass track (premium + free tiers) |
| **Event modes** | Score Smash, Koukaburra Season, limited challenges |
| **Mastery** | Per-character challenge ladders (2025) |
| **Remote-tunable offers** | Welcome Kit, Power Hit Offer, Golden Spin Wheel |

**Stick Archer fit:** `RemoteConfig` + `Analytics` already exist (P1). Elite Pass maps directly to **P4 battle pass** in our roadmap.

---

## 8. Monetization (hybrid F2P)

### 8.1 Ad types (typical for this genre)

| Ad placement | Purpose |
|--------------|---------|
| Rewarded video | Double match coins, 12h reward, free pack |
| Interstitial | Between matches (frequency capped) |
| Banner | Menu (lower priority on modern Miniclip titles) |

**Stick Archer:** `RemoteConfig.interstitial_frequency` reserved; no SDK wired (P3).

### 8.2 IAP catalog (examples from store)

| Product type | Examples |
|--------------|----------|
| Soft currency | Bunch/Pile of Coins |
| Hard currency | Bunch/Bag/Pile of Gems |
| Bundles | Welcome Kit, Epic Batsman packs |
| Season pass | Elite Pass |
| Gacha / random | Card packs, Golden Spin Wheel |
| Consumable boosts | Power Hit Offer, special balls |

**Design principle:** Cricket League sells **convenience and collection**, not guaranteed wins. Stick Archer should keep **skill-first** — cosmetics, arrow skins, arena themes, XP boosts, not raw damage.

---

## 9. Onboarding (FTUE)

Cricket League first session:

1. Short **batting/bowling tutorial** (3 balls each)
2. First real match vs auto-matched opponent (1 over)
3. Immediate **currency shower** (gems + ~2000 coins)
4. Guided **first upgrade** / pack open
5. Unlock roadmap shown (tours, 2-over matches)

**Stick Archer gap:** No FTUE (P2 remaining). **High priority** — biggest D1 retention lever in the reference game.

---

## 10. Technical / production notes

| Area | Cricket League approach | Stick Archer implication |
|------|-------------------------|-------------------------|
| 3D vs 2D | Full 3D characters + stadiums | Stay 2D — art cost lower |
| Matchmaking | Dedicated backend (not Photon) | Photon OK for MVP; scale later |
| Cloud save | Account-linked progress | `CloudProfileStore` seam ready |
| Analytics | Heavy funnel + live ops | P1 instrumentation ✅ |
| Store compliance | Random items disclosed in store | Plan gacha legality if adding packs |
| Network | Optimized for weak networks | P0 perf + reconnect work |

---

## 11. Full feature checklist (study sheet)

Use this table when deciding **yes / no / later** for Stick Archer.

See **[ECONOMY.md](../phaser-game/docs/ECONOMY.md)** for the full coins / gems / level spec (Cricket League–inspired).

| # | Feature | Cricket League | Stick Archer now | Suggested phase | Priority |
|---|---------|:--------------:|:----------------:|:---------------:|:--------:|
| 1 | Real-time 1v1 online | ✅ | ✅ | — | — |
| 2 | Quick sessions (≤5 min) | ✅ | ✅ | — | — |
| 3 | Simple skill controls | ✅ | ✅ | — | — |
| 4 | vs AI practice | partial | ✅ | — | — |
| 5 | First-time tutorial | ✅ | ⬜ | P2 | **High** |
| 6 | Account level + XP | ✅ | ✅ | — | — |
| 7 | Coins from matches | ✅ | ✅ | — | — |
| 8 | Premium currency (gems) | ✅ | 🟡 wallet, no sinks | P4 | **High** |
| 9 | Post-match reward UI | ✅ | ✅ | — | — |
| 10 | Character collection (25+) | ✅ | 🟡 (2 of 6 designed) | P4 | **High** |
| 11 | Per-character upgrades | ✅ | ⬜ approved — **cards + coins, CL parity** | P4 | **High** |
| 12 | Equipment meta (balls/bats) | ✅ | ⬜ **not adopted** | — | — |
| 13 | Themed locations / tours | ✅ | 🟡 4 arena bgs exist; 8-tour table approved | P4 | **High** |
| 14 | Loot packs (timed) | ✅ | ⬜ approved — 4 slots, drops coins/gems/**cards** | P4 | **High** |
| 15 | Hourly / 12h login rewards | ✅ | ✅ | — | — |
| 16 | Daily deals shop | ✅ | ⬜ approved design (3 slots) | P4 | Med |
| 17 | Daily quests / challenges | ✅ | ⬜ daily ×3 + weekly specced (FEATURES §8.4) | P4 | **High** |
| 18 | Shop UI | ✅ | ⬜ | P3/P4 | **High** |
| 19 | Rewarded ads | ✅ | ⬜ placements + caps specced (FEATURES §8.3) | P3 | **High** |
| 20 | Interstitial ads | ✅ | ⬜ policy specced (FEATURES §8.4) | P3 | Med |
| 21 | IAP currency packs | ✅ | ⬜ 6-tier gem ladder specced (FEATURES §8.2) | P3 | **High** |
| 22 | Season / Elite Pass | ✅ | ⬜ | P4 | Med |
| 23 | Limited-time events | ✅ | ⬜ | P4 | Med |
| 24 | Friends + gifts | ✅ | ⬜ | P4 | Low–Med |
| 25 | Ranked leagues (local/global) | ✅ | ⬜ | P4 | **High** |
| 26 | Play with friends | ✅ | ⬜ | P4 | Med |
| 27 | Cloud save + link bonus | ✅ | 🟡 seam only — **blocks the 100-gem link bonus** | P2 | **High** |
| 28 | Mastery / per-char challenges | ✅ | ⬜ | P5+ | Low |
| 29 | Spin & Win / mini-games | ✅ | ⬜ | P5+ | Low |
| 30 | Match entry fee (coins) | ✅ | ⬜ | Optional | Low |
| 31 | Reconnect / resilient net | ✅ | ⬜ | P0 | **High** |
| 32 | Gacha random packs | ✅ | ⬜ chest odds approved; **disclosure undecided** | P4 | Controversial |

**Legend:** ✅ = shipped · 🟡 = partial · ⬜ = not built

---

## 12. Recommended adoption order for Stick Archer

Ordered by **retention impact ÷ build cost**, aligned with existing roadmap phases:

### Phase A — Finish commercial foundation (before new meta)

1. **P0** Store-ready build (icons, SDK 34, signing)
2. **P0** Network reconnect / lobby timeout
3. **Fix 04–10** Remaining UI screens to Cricket-League-level polish

### Phase B — First retention loop (copy Cricket League's first week)

4. **FTUE tutorial** — 30s aim + fire + one practice kill (Cricket League's 3-ball tutorial)
5. ~~**Post-match rewards card**~~ — ✅ done, `RewardsStrip` on victory and defeat
6. ~~**Daily login**~~ — ✅ done, hourly coin drip + 12h chest (rewarded-ad variant still pending)
6b. **Give coins somewhere to go** — the roster is now the critical path; the earn loop
    outpaces the single 500-coin sink by roughly 4:1 per day.

### Phase C — Monetization (when DAU justifies it)

7. **Rewarded ads** — double coins on victory
8. **Interstitials** — every N matches (`RemoteConfig.interstitial_frequency`)
9. **Shop UI** — gem packs + a daily rotating offer. **No remove-ads SKU** — CL doesn't sell one; see `DECISIONS.md`
10. ~~**Second premium currency (gems)**~~ — ✅ wallet shipped ahead of its sinks. Treat the
    shop as the thing that makes gems mean something, not the other way round.

### Phase D — Long-term meta (Cricket League's "Team" + "Leagues" tabs)

11. **Ranked leaderboard** — weekly coin-won ranking (League / Region / Global)
12. **Character roster expansion** — 4–6 archers with unlock costs
13. **Arrow/bow equipment** — cosmetic + slight physics variety (not raw damage)
14. **Arena tours** — themed backgrounds gated by level
15. **Daily quests** — "Win 3 matches", "Land 5 headshots"
16. **Season pass (Elite Pass)** — 30-day free + premium track
17. **Friends + private room** — Photon room codes

### Phase E — Optional / later

- Loot packs with timer
- Mastery per character
- Spin & Win
- Match entry fees (risky for casual audience)

---

## 13. Stick Archer translations (cricket → archery)

When implementing, **rename the fantasy** but keep the **economic loop**:

| Cricket League concept | Stick Archer translation |
|------------------------|--------------------------|
| Player card | Archer hero (Adventurer, Soldier, …) |
| Upgrade card level | Hero rank / star level |
| Ball type | Arrow type (normal, fire, heavy…) |
| Bat skin | Bow skin (cosmetic) |
| Stadium / Tour | Arena biome (Forest, Castle, Desert…) |
| 2-over match | Best-of-5 kills (already similar length) |
| Bowling special | Wind gust + gravity modifier round |
| Deluxe pack | "Quiver Pack" — hero shards + coins |
| Elite Pass | "Archer's Season" battle pass |
| League ranking | "Trophy Road" by weekly wins |

---

## 14. What NOT to copy blindly

| Cricket League pattern | Why skip or defer |
|------------------------|-------------------|
| 25+ characters at launch | Art cost; ship 4–6 first |
| Pay-to-win stat bundles | Kills skill-based reputation |
| Heavy gacha / random IAP | Regulatory + player trust; disclose if added |
| 3D stadium production | Stick Archer is 2D; use parallax biomes instead |
| Both bat **and** bowl roles | Archery is symmetric — no phase switch needed |
| Match entry fees early | Can frustrate before economy is fun |

---

## 15. How to use this document

1. **Review §11 checklist** — mark yes/no/later for each row in a design meeting.
2. **Pick a phase from §12** — don't build Phase D before FTUE + daily login.
3. **Update designs** — new screens (Shop, Leagues, Daily) need `designs/*.svg` first.
4. **Update** [PROJECT_DOCUMENTATION.md §2](PROJECT_DOCUMENTATION.md#2-development-plan--roadmap) when priorities change.
5. **Play Cricket League** for 2–3 sessions and validate anything marked "High priority."

---

## 16. External references

- [Google Play — Cricket League](https://play.google.com/store/apps/details?id=com.miniclip.cricketleague)
- [App Store — Cricket League](https://apps.apple.com/app/cricket-league/id1580603339)
- [IGN — Getting started guide](https://in.ign.com/cricket-league/245606/guide/cricket-league-guide-how-to-get-started)
- [IGN — Main menu features](https://in.ign.com/cricket-league/246008/guide/exploring-the-various-features-of-cricket-league)
- [GamingOnPhone — Beginners guide (economy & packs)](https://gamingonphone.com/guides/cricket-league-beginners-guide-tips-and-strategies/)

---

## 17. Numbers observed in the live game (2026-11-28 → 2026-12-07)

Transcribed on 2026-12-13 from 86 phone screenshots of CL version 1.37.0, taken on two
Bangladesh accounts. Prices are in BDT. **Vet** is a Facebook-linked level-85 account (130,840–138,990 coins,
41–45 gems). **New** is a level-1 guest (2,000 coins, 20 gems). The screenshots stay out of the repo
because the art is Miniclip's. This section is the source for the parity spec
(`docs/superpowers/specs/2026-12-14-cl-parity-design.md`). "Not seen" means no screenshot showed it.

### 17.1 Tours (Vet, 2026-12-07)

| Tour | Entry fee | Prize | Net win | Players online |
|---|---|---|---|---|
| 1 | 100 | 200 | 100 | 1,750–3,074 |
| 2 | 250 | 500 | 250 | 4,840–14,736 |
| 3 | 1,000 | 2,000 | 1,000 | 2,566 |
| 4 | 3,000 | 6,000 | 3,000 | 1,928 |
| 5 | 10,000 | 20,000 | 10,000 | 596 |
| 6 | 30,000 | 60,000 | 30,000 | 296 |
| 7 | 105,000 | 200,000 | 95,000 | 103 |
| 8 | 260,000 | 500,000 | 240,000 | 122 |

- A loss costs the entry fee.
- Locked roster cards read "Find it in Tour N+".
- **Not seen:** the unlock level of each tour, and the XP a match pays.

### 17.2 Account

- **New account:** 2,000 coins, 20 gems. Level 1 needs 136 XP. Clubs unlock at level 6.
- **Level 85:** needs 10,000 XP. The cap is above 85.
- **Linking Facebook:** 100 gems.
- **Vet profile:** 3,588 matches, 1,732 wins (48%), 11,991,700 coins earned (about 3,300 a match), best win streak 11.
- **Not seen:** the level-up reward and the level cap.

### 17.3 Players (characters)

| Rarity | Skill at Lv1 | Gain per level | Skill at max | Max level |
|---|---|---|---|---|
| Common | 1 | +5 | 45 | 10 |
| Rare | 10 | +8 (shown +7 at Lv2) | 68 | not seen |
| Epic | 20 | +10 (Lv2 = 30) | 99 | not seen |

Upgrade steps seen (cards needed, then coins):

| Rarity | Step | Cards | Coins | Upgrade points |
|---|---|---|---|---|
| Common | Lv1→2 | 4 | not seen | +10 |
| Common | Lv2→3 | 6 | 3,000 | +10 |
| Common | Lv4→5 | 20 | not seen | +10 |
| Common | Lv8→9 | 200 | 150,000 | +10 |
| Rare | Lv1→2 | 4 | 50,000 | +50 |
| Rare | Lv2→3 | 6 | 20,000 ⚠ | +50 |
| Epic | unlock | 3 | — | — |
| Epic | Lv2→3 | 4 | 150,000 | +100 |

- ⚠ One shot labels the same player Epic Lv1 1/3 and another Rare Lv2 costing 20,000. The 20,000 is unconfirmed.
- A card count can exceed its target (`452/200`) when the player is short of coins.
- An extra stat (a delivery type) unlocks at level 5.
- **Upgrade points bar:** each upgrade adds points (above), and a full bar pays a reward. It is `0/30` on New and `90/150` on Vet.
- **Roster:** at least 6 bowlers on Vet. Epic cards appear from Tour 1.

### 17.4 Packs (chests)

- **Slots:** 4.
- **Basic, Tour 1:** 3 cards + 100 coins, "chance of Rare". Unlock 3 h. One opening paid 50 + 100 + 100 coins plus a player card, and an optional ad card.
- **Deluxe, Tour 4:** 9 cards + 300 coins + 2 Common balls + 2–3 gems, chance of Rare and Epic. Unlock about 4 h.
- **Speed-ups:** an ad skips 1 h 30 m. Gems open a pack now (10, 18 or 25 gems by time left); not adopted.
- **Elite Pass:** packs unlock 2× faster.
- **Not seen:** Elite and Superstar contents and timers, and per-tour pack scaling.

### 17.5 Free rewards and retention

- **Hourly:** 100 coins.
- **Ad ladder (resets every 12 h):** 150 → 250 → pack (opens immediately) → 5 gems on New, and 750 → 850 → pack → 5 gems on Vet.
- **Spin & Win:** free once a day. Wedges: Basic, Deluxe and Elite packs, 10,000 coins, 10 gems; one spin paid 250 coins. Extra spins cost BDT 72 (not adopted).
- **Daily challenges:** 300–1,000 coins (or 1 gem) + 15 points each. 500 points pays a Superstar pack. One free replace a day, then 6 gems.
- **Season pass:** 30 points a tier. The free track starts with 200 coins, then a card, then a ball. The Elite track gives an Epic card and 15 gems a tier.
- **Fortune Shot:** mini-game. "Play on" costs 200 gems (not adopted).

### 17.6 Shop

- **Daily deals:** free 100 coins; an ad for 150 (New) or 750 (Vet); Basic pack for 9 gems.
- **Single cards:** Common 10 gems, Rare 75 gems, Epic 250 gems.
- **Gem packs:** 200 / 600 / 1,400 / 3,000 / 8,000 / 20,000 gems for BDT 145 / 360 / 729 / 1,450 / 3,645 / 7,290. The bonus shown is +0 / 20 / 40 / 50 / 60 / 100%, and every pack was doubled (X2) on 2026-12-07.
- **Coin packs:** 10,000 / 30,000 / 70,000 / 150,000 / 400,000 / 1,000,000 coins on the same price ladder, which is **50 coins per gem**.
- **Card packs (Tour 8):** League 90, Champion 390, Superstar 790 gems (random; not adopted).
- **Bundles:** Common player pack (50 cards + 25 balls) for BDT 360. Epic player pack (20,000 coins + 1 Epic card + 200 gems) for BDT 290. Any purchase removes ad breaks.
- **Piggy bank:** 225 gems + 2,000 coins + 2 cards, opened for 200 gems (not adopted).

### 17.7 Leagues (weekly, ranked by coins earned)

| Tab | 1st | 2nd | Next places | After that |
|---|---|---|---|---|
| League (Rookie, ~28 players) | 5,000 coins | 2,500 | 3–6: 1,000 | 7–20: 250 |
| Country | 500 gems | 250 | 3–10: 75 | 11–50: 15 |
| World | 1,750 gems | 1,200 | 3–10: 700 | 11–99: 300 |

### 17.8 Equipment

- **Bats:** Starter ∞, then counts such as x2 and x10.
- **Balls:** Default ∞, then counts such as x36, x75 and x87.
- **Tiers:** blue, gold and purple.
- **Not seen:** effect numbers and shop prices.

### 17.9 Live first-session walkthrough (2026-12-14, fresh install on the owner's Redmi)

Driven over USB debugging (adb screenshots and taps) on a **fresh guest account**: no Facebook or Play Games
sign-in (both cancelled), notifications declined, nothing bought, no ad watched. Three matches were played (all
lost; the timing-based batting could not be automated well enough to win one), so **the XP and prize of a win
were not seen**. Account: Guest, country BD.

**Sequence**
1. Miniclip splash → a Google Play Games profile prompt (Cancel keeps a guest; it appears twice) → a loading bar with a percentage (about 30 s on first launch).
2. "Welcome to Cricket League" with a big **Play** button; the line under it says pressing Play accepts the Terms & Conditions and Privacy Policy.
3. **Forced hands-on tutorial before any menu**, about 4 minutes: "Pull and release to swing the bat!" → "Awesome! Let's try facing a bowler… keep pulling to increase the power" → **Hit 3 balls** (an EARLY / LATE meter says TOO EARLY / TOO LATE) → "Drag the marker over the dotted circle. The ball will land inside the smaller circle" → "Tap on the Bowl button" → "Time your delivery in the green or blue (Perfect!) zone" → **Bowl 3 deliveries** → "Congratulations! You are ready for a real match!" → Play.
4. Home: **20 gems, 2,000 coins, level 1**, a Challenges button (with a "!"), Free Coins (badge 5), **4 chest slots** (all "FREE SLOT"), Play, and tabs Home / Friends / Team / Shop / Leagues. Opening Friends or Leagues first shows "Connect to Facebook: Get Free 100 Gems! · Play with your friends instantly · Safely save your progress! · Exchange Gifts!".

**Numbers**

| Thing | Seen |
|---|---|
| Free Rewards | `100 Collect now!` then ad rows **150 · 250 · pack (opens immediately) · 5 gems** (matches the New-account ladder in §17.5) |
| Tour card | Mumbai (Tour 1): Prize **200**, Players online **750**, Entry fee **100** |
| **Tour unlock levels** | Tour 2 **3** · Tour 3 **5** · Tour 4 **8** · Tour 5 **10** · Tour 6 **12** · Tour 7 **14** · Tour 8 **16** |
| Match | One over each way (6 balls), batting then bowling (or the reverse), found an opponent within seconds, pot 200 shown before the first ball; the entry fee comes off the wallet at once (2,000 → 1,900) |
| Loss | 0–4: wallet unchanged after the fee, **no popup, no pack**, straight back to Home; Rematch and Continue buttons |
| Tie | 0–0 was declared a **loss** (the opponent shown as WINNER) and the fee was lost |
| **XP** | Profile bar `50/136` after one loss, so **a loss at Tour 1 pays 50 XP** |
| **Level 2** | reached after three losses; the bar then read **`14/240`**, so level 2 needs **240** XP (level 1 needs 136; a straight line of 117 would give 253) |
| **Level-up reward** | gems **20 → 40** at level 2, no coins, no popup |
| Profile | "Unlock Clubs at level 6!"; tabs Overall / Batting / Bowling / Trophies; Matches played, Coins earned, Wins, Win rate, win streaks, World best, Country best |
| Team | Starts with 3 players, all level 1 with `1/4` cards: Vikas (batsman), Bhaskar (fast bowler), Suhas (off spinner). The roster shows ~25 locked bowlers each tagged "Find it in Tour N+" (N from 1 to 8), and locked batsmen from Tour 2+. P bar `0/30` with a gem icon. Balls tab: 8 balls (Default ∞ plus 7 at x0); Bats: 6; **Customize**: fan, bowler and victory celebrations, some locked behind Unlock |
| Shop | Daily deals: Free Coins 100 · Free Rewards 150 (ad) · a **Deluxe pack for 29 gems** · single cards **10 gems (Common) and 250 gems (Epic)**; card packs 90 / 390 / 790 gems; wild cards, bats, balls; gems and coins on the same BDT ladder (+0 to +100% bonus shown against a struck-through "was"); **Cosmetics** (a kit, an effect, a celebration, BDT 360 each, a 23 h 48 min timer); a Players tab with bundles |
| Leagues | Rookie league "B": 1st 5,000 · 2nd 2,500 · 3rd–6th 1,000 · 7th–20th 250 coins, a **Last Week's Result** button, Season ends in 10 h 13 min; the fresh account was placed **#49**, so the league already held more than 48 players; the leaders had 1,000 / 700 / 600 coins |

**Not reached:** the Challenges screen (the button animates when tapped but nothing opened in three tries at level 1 and 2), a win's XP and pack, Friends content, Settings, the Country and World tabs.

### 17.10 The owner's level-85 account, read-only (2026-12-14)

The owner restored their Facebook account on the phone (level 85, 61 gems, 155,595 coins) and I only **opened
screens**: no upgrade, purchase, pack, ad, spin, club join or collect was pressed. Several buttons sit next to
destructive ones (REMOVE under Danny's card), so I tapped only UPGRADE-to-open and close buttons.

**Upgrade steps newly seen** (cards in the bar's denominator, coins on the button, points on the P badge)

| Player | Step | Cards | Coins | P | Skill gain |
|---|---|---|---|---|---|
| Kabili, Common | Lv6 → 7 | **100** (had 700) | **40,000** | +10 | +5 |
| Danny, Common | Lv9 → 10 | **250** (had 250) | **220,000** | +10 | +5 (40 → 45) |
| Hardeep, Rare | Lv4 → 5 | **15** (had 120) | **100,000** | +50 | **+6** (32 → 38) |
| Byron, Epic | Lv1 → 2 | **3** (had 5) | **150,000** | +100 | +10 (20 → 30) |

Together with §17.3: Common 4 / 6 / ? / 20 / ? / **100** / ? / 200 / **250** cards and ? / 3,000 / ? / ? / ? / **40,000** / ? / 150,000 / **220,000** coins; Rare Lv1 → 2 is 4 cards and 50,000 coins, **Lv4 → 5 is 15 cards and 100,000**; Epic **Lv1 → 2 and Lv2 → 3 both cost 150,000 coins** (3 and 4 cards). A Rare's skill gains read +8, +7, +7, +6 (10, 18, 25, 32, 38). The P bar on this account read `90/150` and its reward icon is a **crown** (a VIP card), not coins or gems.

**Packs** (the info popup and its "?" odds screen)

| Pack | Contents | Unlock | Open now |
|---|---|---|---|
| Basic, Tour 1 | 3 cards + 100 coins | 3 h | 18 gems at 2 h 59 m |
| Deluxe, Tour 4 | 9 cards + 300 coins + 2 balls + 2–3 gems | 4 h 4 m | 25 gems at 4 h 4 m |
| **Elite, Tour 4** | **13 cards + 600 coins**, guaranteed **1 Rare**, bonus **1 Common bat + 3 Common balls + 3–4 gems** | **8 h 12 m** | 50 gems at 8 h 12 m |

The "Open now" price is **one gem per 10 minutes left, rounded up** (492 min = 50, 489 min = 49, 179 = 18, 95 = 10); an ad skips 1 h 30 m. The odds screen reads: **Basic**: guaranteed coins and Common cards, 17% a Rare, 1% an Epic. **Deluxe**: guaranteed coins, gems, Common cards, 1 to 3 custom balls; 70% a Rare, 2% a VIP card. **Elite**: guaranteed up to 900 coins, gems, Common cards and 1 Rare; 26% an extra Rare, 3% an Epic, 90% up to 5 balls, 10% 1 bat.

**Leagues come in tiers, and the prize currency changes.** The account sits in **Grand Master** ("GM"): 1st **150 gems**, 2nd **80**, 3rd–6th **50**, 7th–20th **15 gems** (Rookie pays 5,000 / 2,500 / 1,000 / 250 **coins**, §17.7). The week's leaders had 3,262,562 / 2,852,700 / 1,818,960 coins won; this account was #54 with 45,267 and finished last week #90 with 237. A "Last Week's Result" popup lists the closed board.

**Other screens:** Daily Challenges (Superstar Pack bar 130/500; 500 coins + 15 pts, 300 coins + 15, 1 gem + 15; the screen took about 7 s to open). Super Over season: 40 points a tier, tier 6 here, free track Basic pack at tier 4, 500 coins at tier 5, 2 mystery cards at tier 6, Elite track 20 gems at tiers 4 and 5 and a spin at tier 6, season ends in 4 d 6 h. Clubs: up to **12 members**, tabs Clubs / Create / World. Shop (restored account): Epic Batsman Pack (20,000 coins + 1 Epic card + 200 gems, BDT 290, 2× value) and a full piggy bank (225 gems + 2,000 coins + 2 cards, open for 200 gems). Roster seen: Suhas L8, James L8, Kabili L6, Saad L6 (Common bowlers), Brad L2 and Joshua, Lakshya, Leo, Mike (Epic bowlers), Danny L9 and Vikas L7 (Common batsmen), Hardeep L4 (Rare batsman), Byron, CJ, Kane, Virudh (Epic batsmen). Still unseen: a win's XP and pack.

### 17.11 Rest of the level-85 account: mini-games, odds, social, profile (read-only, 2026-12-14)

Same rule as §17.10: screens opened and closed, nothing played, bought, sent or collected (Play Free in Score Smash,
Spin, Send and Challenge in Friends, Join in Clubs and every Buy button were left alone). Every screen on this
account took **5 to 10 seconds** to open after a tap.

| Screen | Seen |
|---|---|
| **Spin & Win** | Prizes: 1 Elite pack, 1 Deluxe pack, 2 kinds of Basic pack, **gems ×10 and ×3**, **coins ×10,000 / 5,000 / 1,000 / 500 / 250**. The "?" odds: **35% coins, 43% gems, 22% a pack**. One free spin a day ("Come back every day for a free spin!") |
| **Fortune Shot** | Rules: each target gives a different prize; hit a card to add it and play another round; the Unlucky Card or a miss ends the game with **no prize**; exit any time to claim; bats are not used up. Odds: **75% of winning a prize; when winning 25% coins, 10% gems, 20% balls, 20% bats, 25% player cards** |
| **Score Smash** | "Today target scores": 27 runs = **800 coins**, **28 runs = Top prize (a bat)**, 29–30 runs = gems; button "Play Free" |
| Friends | "Invite Friends" by Facebook or WhatsApp: **"Get 1,500 coins for each Facebook friend who joins!"**; each friend shows a **level title**: level 4 **Trainee**, 22 **Virtuoso**, 29 **Expert**, 55 **Professional**; per friend a gift button ("Send") and "Challenge"; "Send to all" (badge 4) |
| Clubs | List with Join buttons, **12 members** a club, tabs Clubs / Create / World, search and a filter |
| Options | Account (Logout, Facebook, Google sign-in), Controls (Swipe or Pullback), **Sound effects only** (a tick box), Haptic, "Notifications when friends come online", "Show my online status to friends", game ID, version 1.37.0, Help, Credits, More Games. There is no music option |
| Profile | Level star 85 with `2814/10000` XP (it was `834/10000` an hour earlier: **11 matches, 8 won, gave about 1,980 XP**, so XP per match is not a flat 50 / 100 and probably rises with the tour), 3,599 matches, 1,740 wins (48%), 12,030,500 coins earned, best streak 11, World best #6323, Country best #129; tabs **Batting** (balls faced 17,494, sixes 7,823, fours 2,085, strike rate 404.5, ducks 150, dismissals 616…), **Bowling** (balls 17,559, wickets 615, wides 607, no balls 256, maidens 120…) and **Trophies** (World, Country and League rows, each "Last week" and "All time" with gold / silver / bronze counts) |
| Home extras | Super Over (season pass, §17.10), Score Smash, Fortune Shot, Spin & Win, a rotating **Offer** tile (2 d 21 h → 1 w 1 d, "x40"), Challenges bar with the Superstar pack, Free Coins (badge 5), Clubs tab, "NEW OFFER" flag on Shop |

**Not seen (and why):** wild card, bat and ball prices (the Buy button may buy at once; I did not risk the owner's gems), the Players-tab bundle prices beyond §17.6, a win's XP and pack.

### 17.12 Shop: wild cards, bats and balls (phone, level-85 account, 2026-12-14)

Read by tapping each item's **picture** (it opens a "Buy more" popup showing the price). One slip: a tap on a Buy button
bought 5 Flames bats for 25 gems before this method was found; nothing else was bought.

**Wild cards** (upgrade any player of that rarity): Common 5 / 25 / 52 cards for 100 / 500 / 1,000 gems (about 20 a card); Rare 4 / 28 / 58 for 600 / 4,200 / 8,400 (150 a card, 145 at the top stack); Epic 4 / 16 / 32 for 2,000 / 8,000 / 15,000 (500 a card, 469 at the top).

**Bats** (stacks of 5 / 15 / 35, gems; each bat shows Skill, Range and a bonus against a bowler type):
| Bat | Tier | Skill | Range | Bonus | 5 / 15 / 35 |
|---|---|---|---|---|---|
| Flames | Common | +10 | 0 | none | 25 / 65 / 105 |
| Star | Common | 0 | +5 | +10 vs Leg spinner | 20 / 45 / 100 |
| Lotus | Rare | +10 | 0 | +20 vs Medium fast | 60 / 145 / 320 |
| Elephant | Rare | +10 | +10 | +10 vs Off spinner | 55 / 120 / 255 |
| Snake | Epic | +15 | +20 | +15 vs Fast bowler | 100 / 240 / 495 |
| Tiger | Epic | +20 | 0 | +20 vs Leg spinner | 120 / 300 / 535 |

**Balls** (stacks of 10 / 50 / 100, gems; Timing, Delivery, Skill): Kingfisher (Common; 0/0/+10) 15 / 50 / 80; Lizard (Common; 0/+12/0) 15 / 50 / 80; Lion (Rare; 0/+12/+10) 30 / 130 / 230; Highness (Rare; +20/0/+10) 25 / 100 / 180; Tempest (Epic; +20/+12/+15) 50 / 200 / 350; Cobra (Epic; 0/+15/+20) 60 / 250 / 390. The account holds 72 Kingfisher and 62 Lizard balls, and 12 Star bats after the purchase above.

Everything is bought with gems only. Our guardrails allow this (gems buy known items, not chance). **Gap against ours:** our wild cards cost 10 / 75 / 250 gems a card (stacks 10 / 10 / 5), CL's cost about 20 / 150 / 500, so ours are about half.
