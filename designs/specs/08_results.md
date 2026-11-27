# 08/09 — Results (Victory & Defeat) (build spec)

Blueprints: [`08_results_victory.svg`](../08_results_victory.svg) + [`09_results_defeat.svg`](../09_results_defeat.svg). Driven by [`UIManager.ShowResult(bool localPlayerWon)`](../../Assets/Scripts/UIManager.cs). Confetti = [`ConfettiBurst.cs`](../../Assets/Scripts/UI/ConfettiBurst.cs). Read [`00_foundations.md`](00_foundations.md). Scene: `GameArena`.

**One panel, two states.** `ShowResult` sets the title to "VICTORY!" (Gold) or "DEFEAT" (Silver), fills the score, and toggles `victoryEffects` on a win. Build it once.

> ⚠️ **Button names matter.** `UIManager.WireButtons()` finds the result buttons by exact child name: **`RematchButton`** and **`MenuButton`**. Name them precisely or they won't wire.

> 🟡 **Status: the duel-card layout below has been rebuilt in code (2026-11-14) but is not yet Play-mode verified.** `UIPrefabKitBuilder.BuildScreenResultVictory()` / `BuildScreenResultDefeat()` now build a `DuelCard` per side (via the new `BuildDuelCard()`), a 120pt title, and a 280×190 `ScoreCardSlot`, with `UIManager.BindDuelCard()` filling name/tagline/stats/avatar at runtime. This was done without access to the Unity Editor, so it has **not been compiled, prefab-regenerated, or Play-mode tested** — run `Stick Archer/UI/Build Cricket League Style Prefab Kit` and verify against the checklist below before trusting this status. One known approximation: Unity UI has no `feColorMatrix saturate()` equivalent, so the lose-state avatar desaturation is a flat grey tint, not a true saturation filter. Feature status lives in [`PROJECT_DOCUMENTATION.md`](../../Documentation/PROJECT_DOCUMENTATION.md) §3.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `gPanelDeep`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

---

## The duel layout (2026-08-05)

The result screen reuses the **Lobby duel composition** (board [`04_lobby.svg`](../04_lobby.svg)): two character cards facing each other with the score parked in the gutter between them. A bare "5 — 2" made the player decode who took the match; two cards with a **WINNER** / **DEFEATED** ribbon say it before the number is read.

The card is the same component the Lobby and Character Select use — avatar well, name, tagline, SPEED/POWER bars — with a **state layer** on top. Only the state layer differs between 08 and 09; the two boards are the same geometry with the win/lose sides swapped.

**The cards only show data the build already has** — avatar sprite, display name, chosen character, and that character's stat block. There is no hits / accuracy / damage column, because nothing in the codebase tracks those (see [`GAMEPLAY_SYSTEMS.md`](../../Documentation/GAMEPLAY_SYSTEMS.md)). Don't add one to the prefab before the counters exist.

Two knock-on changes the cards paid for:
- **Title 200pt → 120pt.** The cards own the middle band now; a 200pt title left no room for them.
- **ScoreCard 960×240 strip → 280×190 medal**, dropped into the 340px gutter between the cards.

---

## Hierarchy
```
Canvas (GameArena) › (full-screen, NOT under Safe)
└─ ResultPanel          (full-rect; starts INACTIVE)        → UIManager.resultPanel
   ├─ Background  Image (bg_victory / bg_defeat)             → UIManager.resultBackground
   ├─ VictoryEffects  full-rect + ConfettiBurst (INACTIVE)   → UIManager.victoryEffects
   ├─ Title       TMP "VICTORY!"                             → UIManager.resultTitleText
   ├─ YouCard         DuelCard, state = win on 08 / lose on 09
   ├─ OpponentCard    DuelCard, state = lose on 08 / win on 09
   ├─ ScoreCardSlot   280x190 medal (holds the existing `ResultCard` prefab)
   │  ├─ Label    TMP "FINAL SCORE"
   │  ├─ Score    TMP "5 — 2"                                → UIManager.resultScoreText
   │  └─ Caption  TMP "ROUNDS WON"
   ├─ RewardsSlot   vector plate (+coins, level/XP)
   ├─ RematchButton  btn_shell_success  (EXACT name)         (auto-wired → OnRematchPressed)
   └─ MenuButton     btn_shell_primary  (EXACT name)         (auto-wired → OnMenuPressed)
```

## Elements (anchored px, +y up; center anchor unless noted)

| Element | Anchor | Pos | Size | Content |
|---|---|---|---|---|
| Background | stretch | 0,0 | stretch | `UIArtProvider.BgVictory` / `BgDefeat`, then `ResultGlow` `#14213F` @ 25% over it |
| VictoryEffects | stretch | 0,0 | stretch | empty full-rect + `ConfettiBurst`. **Start INACTIVE** (script enables on win). |
| Title | center | 0,415 | 1400,200 | TMP, **Display 120**, Black, Center, tracking +12. Gold vertex gradient + `#3A2200` outline on win; cool silver `#E8ECF5→#8C93A6`, **no outline**, on lose. |
| **YouCard** | center | -450,110 | 560,448 | DuelCard — see below. Win state on 08, lose state on 09. |
| **OpponentCard** | center | 450,110 | 560,448 | DuelCard — lose state on 08, win state on 09. |
| ScoreCardSlot | center | 0,110 | 280,190 | Vector plate (`gPanel` + sheen). Hairline is **`gGold` 4px on 08, white @30% 3px on 09** — on defeat the gold frame belongs to the winner card, not the medal. Slot shrinks from 960×240; `UIManager.PolishResultLayout()` currently hard-codes `Place("ScoreCardSlot", (0,20), (960,240))` and must be updated with it. |
| Label | (in medal) | — | — | TMP "FINAL SCORE", 19 Bold, Gold, Center, tracking +3 |
| Score | (in medal) | — | — | TMP "5 — 2", Display 70 Black, white, Center → `resultScoreText`. Em-dash white @35%; on defeat the opponent figure is `#F23F3F`. |
| Caption | (in medal) | — | — | TMP "ROUNDS WON", 14 Bold, white @40%, tracking +3 |
| RewardsStrip | center | 0,**-212** win / **-230** lose | 1040,140 | Same vector plate recipe. See rewards table. |
| Ad offer (win only) | center | 0,-337 | 1040,78 | Opt-in rewarded video, FEATURES §8.3 — **proposal, not built** |
| RematchButton | bottom-center | -260,94 win / -260,96 lose | 460,100 | `btn_shell_success`, label "REMATCH", `Icons/play` |
| MenuButton | bottom-center | 260,94 win / 260,96 lose | 460,100 | `btn_shell_primary`, label "MAIN MENU", `Icons/home` |

### DuelCard — 560×448, two states

> **Name it `DuelCard`, not `ResultCard`.** `ResultCard` is already taken in the prefab kit — it's the FINAL SCORE plate that fills `ScoreCardSlot` (`UIPrefabKitBuilder.BuildResultCard()`, wired through `UIPrefabCatalog.resultCard`). That prefab stays; it just shrinks to the 280×190 medal.

Base is the Lobby `CharacterCard` geometry. Card-local coordinates, origin top-left, +y down:

| Part | Local pos | Notes |
|---|---|---|
| Plate | 0,0 560×448 rx 32 | `gPanel`; **win** adds `cardSheen`, **lose** overlays `gPanelDeep` inset 4 (recessed, matches locked-card language) |
| Hairline | inset 2 / 1.5 | **win** `gGold` 4px · **lose** white @18% 3px |
| Winner wash | ellipse c(280,150) r 230×165 | `winnerGlow` radial, gold 22% → 0. **Win only** — lights the card without a second gold frame |
| Avatar well | c(280,140) r 78 | 156px **portrait** (`AvatarP1/P2`, not the full-body idle sprite), circle-clipped. **Win**: gold `#FFD933` 3px ring, gold @10% backing. **Lose**: `#6B7386` ring, group @62%, art through `feColorMatrix saturate 0.12` |
| Trophy badge | c(335,85) r 28 | **Win only.** `#141A29` disc, 3px `gGold` ring, `Icons/trophy` 36px. Sits 45° off the avatar ring. |
| Name | 280,284 centered | 46 ExtraBold, tracking +3. White on win, white @55% on lose. |
| Tagline | 280,318 centered | 18 Medium, tracking +2. White @60% win / @35% lose. Character name (ADVENTURER / SOLDIER). |
| Divider | 60→500 @ y346 | White @12% win / @10% lose, 2px |
| Stat rows | y 386 / 424 | Lobby geometry verbatim: label @x0, track 250×14 rx7 `#0F1421` @x86, value @x352. Fill = `gGold` (Speed) / `gSuccess` (Power) on win, flat `#4A5168` on lose. |
| Ribbon | 160,-26 240×52 rx26 | Overhangs the top cap. **WINNER**: `gGold` fill, white @45% inner stroke, `#141A29` 26pt Black label, tracking +5. **DEFEATED**: `#241726` fill, `#F23F3F` 3px stroke @75%, `#FF8A8A` 24pt Black label, tracking +4. |

> **Why the DEFEATED ribbon is an outline, not a filled danger plate:** a solid red plate out-shouts the gold WINNER ribbon it is supposed to lose to. The loser side loses saturation everywhere — drained art, grey bars, hollow ribbon.

### RewardsStrip (progression)

**Do not overlap the cards.** 28px gap below the card bottom on win, 46px on lose.

| State | Columns | Notes |
|-------|---------|-------|
| **Victory** | +{coins} COINS · +{xp} XP · optional `LEVEL UP!` pill | Gold accents; show LEVEL UP only if `LeveledUpLastMatch` |
| **Defeat** | +{coins} COINS · +{xp} XP | Muted white/gold; no level-up pill |

Icons: `coin`, XP chevrons (or `icons/xp`). Data from `ProfileManager.LastRewardCoins`, `LastRewardXp`, `LeveledUpLastMatch`.

Strip is authored **1040×130** — the slot must be **1040×140**. A 960×120 slot clipped the sub-labels; that regression is fixed on both boards, don't reintroduce it.

## Wiring — `UIManager`
Assign `resultPanel`, `resultBackground`, `victoryEffects` (the ConfettiBurst object), `resultTitleText`, `resultScoreText`. The two buttons are auto-wired by name in `WireButtons()` — just name them **`RematchButton`** / **`MenuButton`** and parent them under `resultPanel`.

`ShowResult(bool localPlayerWon)` drives the card states: `YouCard` = win state when `localPlayerWon`, `OpponentCard` = the inverse. Card names come from the same source the HUD uses — `player1NameText` / `MatchSession.OpponentDisplayName`, falling back to `"RIVAL"` in Practice.

> **Heads-up:** today both `OnRematchPressed` and `OnMenuPressed` return to the Main Menu (no true rematch yet). Buttons work; "Rematch" just re-enters the menu. A real rematch is a later code change.

## Verify
Win a Practice match to `scoreToWin` (5): ResultPanel appears, "VICTORY!" in gold, confetti falls. **Your card sits left with a gold frame, WINNER ribbon and trophy badge; the rival card sits right, drained grey, DEFEATED ribbon.** Score medal between them reads "FINAL SCORE 5 — 2 / ROUNDS WON". Lose: "DEFEAT" in silver, the states swap sides, opponent score figure tinted red, no confetti. Score medal + rewards strip are dark vector plates with a visible hairline (not stretched `panel_shell_*`). Rematch/Main Menu use painted `btn_shell_*`. Both buttons return to MainMenu. Confirm `victoryEffects` is **off** on a loss, and that the rewards strip sub-labels ("COINS · 995 TOTAL", "70 / 200 XP") are not clipped.
