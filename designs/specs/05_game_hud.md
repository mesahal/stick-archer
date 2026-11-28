# 05 — In-Game HUD (build spec)

Blueprint: [`designs/05_game_hud.svg`](../05_game_hud.svg) — **rebuilt 2026-08-03**; the previous board file was lost and this is a reconstruction from the builder, not the original art. Driven by [`UIManager.cs`](../../Assets/Scripts/UIManager.cs) (the game calls its methods). Read [`00_foundations.md`](00_foundations.md). Scene: `Assets/Scenes/GameArena.unity`. **No kill feed.**

The game already calls `UIManager.Instance` → `UpdateScore`, `SetPlayerHealth`, `UpdateChargeMeter`. You build the visuals and assign the matching fields.

**Round display:** the shipped HUD *does* show a round counter (`RoundBadge` → `roundNumberText`, rendered `"{round} / {scoreToWin}"`, top-center). Nothing calls `UpdateRound` directly — `UpdateScore` drives it, since both game managers score first-to-N and the round is simply `p1 + p2 + 1`. `UIManager.CurrentRound` is the single source of truth; the pause menu footer reads it rather than deriving its own (they used to disagree). Leave `roundNumberText` unassigned only if you deliberately remove the badge.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

---

## Hierarchy
```
Canvas (GameArena) › Safe
└─ GameHUDPanel                                  → UIManager.gameHUDPanel
   ├─ P1Hud   (top-left)
   │  ├─ ScoreCircle circle_128 + TMP            → UIManager.player1ScoreBadge
   │  ├─ Name      TMP
   │  ├─ HealthTrack pill_bar (BgPanelDeep)
   │  │  └─ HealthFill Image                      → UIManager.player1HealthBar
   │  └─ HealthText TMP                           → UIManager.player1HealthText
   ├─ P2Hud   (top-right, mirrored)              → player2ScoreBadge / player2HealthBar / player2HealthText
   ├─ ChargeMeter  Slider (track + fill, bottom-left) → UIManager.chargeMeter
   ├─ FireBtn      round hold-to-fire button (bottom-right) → HudFireButton → TouchControls
   └─ PauseBtn     IconBtn (pause, top-right, below P2Hud) → UIManager.pauseButton
(also present, hidden until needed: ResultPanel → spec 08, OpponentLeftPanel)
ScoreText (P1/P2) — keep two TMPs (can be hidden) → UIManager.player1ScoreText / player2ScoreText
```
> `player1ScoreText`/`player2ScoreText` are still read by `GameManager`/`PracticeGameManager` for the score-pop and by results. Keep two TMP objects assigned even if you visually rely on the score circles — you can assign both score text fields and score badge fields to the same TMP objects.

## Elements (anchored px, +y up; under Safe)

| Element | Anchor | Pos | Size | Content |
|---|---|---|---|---|
| P1Hud | top-left (0,1) | 40,-40 | 540,120 | `Card` pill/rounded, BgPanel |
| P2Hud | top-right (1,1) | -40,-40 | 540,120 | mirror (portrait on right) |
| ChargeMeter | bottom-left (0,0) | 28,28 | 520,140 | painted `hud_shell_charge` — see below |
| FireBtn | bottom-right (1,0) | -28,28 | 184,184 | gold ring + dark disc, `Icons/bow` + "HOLD" — see below |
| RoundBadge | top-center (.5,1) | 0,-40 | 180,60 | capsule shell; `"{round} / {scoreToWin}"` TMP + "ROUND" caption — assign `roundNumberText` |
| PauseBtn | top-right (1,1) | -20,-152 | 88,88 | `IconBtn` + `Icons/pause`. **Not** -20,-20 — see the collision note below |

> **PauseBtn vs P2Hud collide in the builder.** `BuildScreenGameHUD()` anchors both to the
> top-right corner at `(-20,-20)`: P2Hud at 540x120 and PauseBtn at 88x88. P2's mirrored
> score medal lands at x 1796-1884 and the pause button at x 1812-1900, so the button sits
> on the medal. An earlier revision of this table repeated the same anchor for both and hid
> the problem. The board (`05_game_hud.svg`) draws pause at `(1812,152)`, below the panel;
> the builder still needs the same move.

**Inside P1Hud** (anchored within 540×120):
| Child | Pos | Size | Content |
|---|---|---|---|
| ScoreCircle | left 60,0 | 96,96 | `circle_128` Gold score circle + TMP score only (42, #1A1A1A) — assign `player1ScoreBadge`; no separate badge |
| Name | 130,30 | 280,30 | TMP, Small, Bold, white. Show player name only; no level badge. |
| HealthTrack | 130,-18 | 380,24 | `pill_bar`, BgPanelDeep |
| HealthFill | (child of track) | stretch | Image `Gradients/hp_full` (green→lime) when HP > 30%; swap to `hp_low` (orange→red) below threshold — horizontal fill left→right; assign `player1HealthBar` |
| HealthText | over track | 380,24 | TMP, FontHudLabel 14, white, Center — assign `player1HealthText` |

Do not include the old arrows-remaining row below the health bar.

**ChargeMeter** (Slider, non-interactable): Root = `Chrome/hud_shell_charge` sliced at **520×140** — still the native aspect of the 512×138 art (never 720×72, which crushes the gold rim and tick marks into a flat pill). Everything inside is the old 720×194 authoring scaled by `k = 520/720`, so the fill cannot slide off the painted trough: well 528×28 → **381×20** at y −4.3, CHARGE label y 68 → 49. Point sizes are floored at 13 rather than scaled (a straight 0.72× put MAX!/RELEASE at 10, unreadable on a phone). Fill = white `Shapes/pill_bar` (never `hp_full` — sprite×tint turns max charge olive). `ChargeMeterUI` sets `fillAmount` and tints green→gold→red; tip marker (`▼`) follows the fill tip. Assign the Slider to `UIManager.chargeMeter`.

> **Placement lives on the outer `ChargeMeter` slot, not the nested kit meter.** `GameUISetup.EnsureChargeMeter` instantiates `HUD_ChargeMeter` *inside* the scene's slot, and baked `GameArena.unity` carried an 800×80 bottom-centre slot from the pre-kit HUD — corner-anchoring only the nested meter parks it in that slot's corner, still centre screen. `PolishChargeMeter` moves the slot and stretches the meter to fill it.

**FireBtn** (bottom-right, 184×184): gold ring (`Shapes/circle_128`, `Gold`) with a dark disc inset 6px (`#141A29` @ 0.96), white `Icons/bow` 84×84 at y +12, and a "HOLD" caption (18 Bold, white @ 0.8) at y −50. Gold marks it as the only interactive element on the play field; the icon stays white so it doesn't double up on gold. The dark inset child is named **`Disc`, not `Fill`** — `CLChromePolish.ApplyShellSprite` hides children called `Fill` as legacy gradient layers.

Press-and-hold draws the bow, release fires — the same gesture as holding anywhere on the arena, given a visible thumb target. `HudFireButton` forwards to `TouchControls.SetHoldFromButton` rather than to the archer directly: `TouchControls.HandleTouches` drops any touch that starts on a UI graphic, so a button press would otherwise never reach the bow, and both game managers disable `TouchControls` at match end, which has to silence the button too.

## Arena layer on the board

The board's gameplay layer is not a mock — it is `ArenaGenerator.BuildRandomized()` +
`SpawnProps()` drawn through the real camera. `GameArenaBootstrap` sets `orthographicSize`
5.5 at the origin, so the view is 11 world units tall and, at the 1080-tall board scale,

    98.18 px per world unit    screenX = 960 + wx * 98.18    screenY = 540 - wy * 98.18

| Piece | World | On the board |
|---|---|---|
| Background (`UI/Backgrounds/menu_bg`) | `ArenaBackground.plate` — one fixed plate shared with the main menu, not a random roll | full-bleed 1920x1080, `xMidYMid slice` |
| Ground | 40x1 collider at y -5.0, **no art** — `MakeGround()` attaches no sprite | invisible; the arena background supplies the floor |
| Spawn platforms (`platform_top`) | x -/+5.5, 3.5 x 0.6, top surface rolled from -2.8..1.4 (kept within 3.0 of each other) | x 248 / 1328, 344x59. Board freezes one roll: p1Y -1.2, p2Y +0.4 |
| Centre pillar (`platform_pillar`) | x 0, top ~bow line, height to `groundY`, width `min(h * aspect, 1.8)` | x 872, y 471, 177x511 |
| Crates | two 0.6 boxes at x -/+3.0 resting on the ground | 59x59 at x 636 / 1225, y 923 |
| Archers | sheet sprites, 1080x1440 @ 512 PPU = 2.11 x 2.81 units | 207x276, feet on each platform's top surface |

Art is mirrored into `designs/assets/platforms/` and `designs/assets/sprites/` from
`Assets/Art/`. Re-copy those if the source art changes — the board should never drift onto
stand-in art (an earlier pass used the *menu* `hero_cutout.png` and had no platforms at all).

## Wiring — `UIManager` (on the GameArena HUD object; it already exists)
Assign: `gameHUDPanel`, `player1ScoreText`/`player2ScoreText`, `player1ScoreBadge`/`player2ScoreBadge`, `player1HealthBar`/`player2HealthBar` (the fills), `player1HealthText`/`player2HealthText`, `chargeMeter` (the Slider), `pauseButton`. Leave `roundNumberText` empty unless a separate round display is reintroduced.
- `pauseButton` is auto-wired in `UIManager.Start()` to `PauseMenuUI.TogglePause()` — just assign it (build the Pause overlay per spec 06).
- `windText` stays on `UIManager` but is left unassigned: the wind badge was removed from the HUD on 2026-08-05. `WindSystem` still pushes arrows sideways and routes through `UIManager.UpdateWind()`, which no-ops on a null reference.
- `FireBtn` needs no `UIManager` field. `GameUISetup.EnsureFireButton()` builds it at runtime (baked `GameArena.unity` has no such node, so it must not depend on a kit rebuild) and `HudFireButton` finds `TouchControls` itself.

## Verify
Start **VS Computer**. Health bars deplete + recolor on hits; the charge meter sits in the **bottom-left** corner (not centre) and fills green→red while drawing the bow, resetting on release; the **bottom-right** round FireBtn draws the bow while held and fires on release, and holding empty arena space still works; score badges bump on a kill; no wind badge under the round badge; no brown band along the bottom of the arena; top-center pause button opens the pause menu (spec 06).
