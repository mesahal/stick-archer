# UI Audit — every screen, modal and component

**Date:** 2026-08-02 · **Method:** static read of all runtime UI builders
(`Assets/Scripts/UI/*`, `UIManager`, `GameUISetup`, `MainMenuController`,
`RoundTransition`, `KillFeed`) against `designs/specs/00_foundations.md` and
`Assets/Scripts/UI/UIDesignSystem.cs`.

> **Verification status: PLAY-MODE TESTED.** Originally written from code alone,
> then re-verified by driving the Unity Editor (2022.3.55f1, Simulator = Galaxy
> Note20 Ultra, landscape) through Main Menu → Settings → Daily Rewards →
> matchmaking → arena → pause → results. Console finished at **0 errors, 2
> warnings**. Ratings in §1 are now based on real screenshots, not code reading.
> Testing overturned several code-only conclusions — see §1.5.

---

## 1. Scoreboard — how each surface rates

Scale: 10 = ships as-is at Cricket League polish · 5 = functional, visibly
homemade · 1 = broken/placeholder.

| # | Surface | Rating | One-line verdict |
|---|---|---|---|
| 1 | Main Menu | **7.5** | Strongest screen. Painted shells, Inter, profile badge, logo. Held back by post-hoc layout patching in code. |
| 2 | Character Select | **7** | Good card system, gold selection state, stat bars. Scaler mismatch vs menu (see G-1). |
| 3 | Lobby / Matchmaking | **7** | Avatar shuffle + settle is a genuinely premium touch. Cards bind by name and silently no-op if a node is renamed. |
| 4 | Game HUD | **6** | Painted shells applied, but the charge meter colour is wrong (H-1) and the layout is hard-coded pixel nudges. |
| 5 | Pause Menu | **5.5** | Quit-only card with two hidden slots, no visible close affordance, footer text carries the instruction. |
| 6 | Round Transition | **6.5** | Nice swipe wipe and colour states, but a size-restore bug (R-1) and a stray non-Inter arena label. |
| 7 | Results (Victory/Defeat) | **7** | Painted plates, confetti, rewards strip. Layout is re-placed in code at runtime, over the prefab. |
| 8 | Settings modal | **6.5** | Clean rows and toggles, but the slider is hand-built with off-token metrics and a 28px handle. |
| 9 | Daily Rewards | **7** | Best-in-repo state handling (painted-plate dimming, live countdown). |
| 10 | Level Up modal | **7** | Thin and correct; inherits prefab quality. |
| 11 | Error modal | **6.5** | Correct structure and animation; never gets the readable-label pass others get. |
| 12 | Confirm dialog | **3** | **Off-brand.** Flat colours, no painted shells, no press animation, no chrome polish. Sticks out badly. |
| 13 | Headshot feedback | **2.5** | **Worst element in the game.** Raw default-font red text, no shadow, no shell. |
| 14 | Kill feed | **3** | Default font, no styling. Spec says the HUD has no kill feed — likely dead. |
| 15 | Difficulty select | **6** | Well built, but unreachable — VS Computer was removed from the funnel. |

### 1.5 What Play-mode testing changed

Running it moved several ratings and **overturned four code-only conclusions**.
This section is the honest record.

| Screen | Code-only | Observed | Why it moved |
|---|---|---|---|
| Main Menu | 7.5 | **7** | Art is better than the code suggested, but the bottom ~40% of the screen is dead empty below PLAY — the composition is entirely in the top half. |
| Settings | 6.5 | **8** *(after fixes)* | Toggles, banners and layout are genuinely good. Two real bugs found and fixed (below). |
| Daily Rewards | 7 | **7.5** | Gold-framed modal, tiered chest cards, live countdowns — reads premium. |
| Results | 7 | **6** | Score card is excellent; the rewards strip beneath it was **white text on a light cream plate** — effectively unreadable. |
| Pause | 5.5 | **4** *(before fix)* → **7** *(after)* | Worse than code suggested: a flat untextured slab next to Settings' gold-framed card. Root cause found and fixed. |
| Game HUD | 6 | **6.5** | Top bar is strong. Charge meter colour bug confirmed and fixed; its label/shell are still wrong. |
| Lobby | 7 | **n/a — never appears** | See L-5. |

**Four things testing proved that reading could not:**

1. **L-5 · The lobby screen never appeared on the real path.** Pressing PLAY showed
   "Waiting for opponent..." as small grey text under a dimmed PLAY button — no
   spinner, no opponent card, no cancel. `UIManager` lives only in GameArena, so
   `UIManager.Instance?.ShowLobby(...)` was a null no-op in MainMenu. An entire
   designed screen (spec 04, avatar shuffle, match-found settle) was dead code on
   the main funnel. **FIXED** — extracted to `Assets/Scripts/UI/MatchmakingScreen.cs`,
   a self-bootstrapping presenter owning its own overlay canvas (same pattern as
   `DailyRewardsScreen` / `LevelUpModal`), so it is scene-independent.
   `UIManager`'s lobby methods now forward to it and its ~150-line duplicate
   implementation was deleted. Verified in Play mode: the screen shows, the avatar
   reel runs, and it tears down on arena load.
2. **S-5 was misdiagnosed.** The chips' plate is on a child `Body`, so
   `chip.GetComponent<Image>()` was null and the styling silently no-oped. On top
   of that the chip `Button` uses `Transition = ColorTint` with
   `normalColor = white`, so Unity's Selectable rewrites the plate colour every
   state change — *any* tint-based fix was doomed. Selection state had **never**
   worked: Adventurer was hardcoded gold and Soldier hardcoded blue regardless of
   the actual pick. Now fixed via plate swap + `Transition.None`.
3. **S-1 was fixed in dead code.** `Screen_Settings` authors its own Slider with a
   **22×22** handle, so `BuildSliderControl` never ran. The fix now normalises
   whichever slider is present.
4. **P-2's root cause.** `EnsureOverlayFromCatalog()` returns early when the scene
   already has a pause overlay — and it was the *only* caller of
   `CLChromePolish.Apply` for that screen. Hence the flat slab.

**Also observed, outside UI scope — and reproducible:** matches stall. Seen twice,
once at 0–2 (~8 min with no further kills) and once at **0–4, match point**
(~4 min, both archers alive, score frozen). The AI simply stops scoring. This is
a gameplay bug, not a UI one, but it blocks reaching the results screen and is
worth a look in `AIController` / `PracticeGameManager` round-reset. Not
investigated here. **Resolved 2026-11-27:** not a hang — the AI's solver had no landing shot at full power
in some low-gravity rounds; see `Documentation/DECISIONS.md` "AI falls back to weaker charges".

**Weighted overall: ~6.2 / 10.** The painted-art layer (Pack C / Wave E shells,
Inter, gold language) is genuinely good and consistently applied on the *main*
path. What breaks the illusion is the periphery: overlays built with raw
`new GameObject` + default TMP that never went through `CLChromePolish`, plus
two cross-cutting inconsistencies (G-1, G-2) that make the app feel like two
different products depending on which button you pressed.

---

## 2. Global issues (affect every screen)

### G-1 · Canvas scaler `match` is split 0.5 / 1.0 across nine canvases — **device responsiveness bug**

The game is **landscape-locked** (`ProjectSettings.asset:11` `defaultScreenOrientation: 3`,
portrait autorotate off). All UI is authored at 1920×1080.

| Canvas | match | file |
|---|---|---|
| MainMenu scene canvas | 0.5 | `Assets/Scenes/MainMenu.unity:243` |
| GameArena scene canvases (×2) | 0.5 | `Assets/Scenes/GameArena.unity:6351, 8405` |
| Runtime main menu | 0.5 | `MainMenuController.cs:273` |
| Runtime lobby | 0.5 | `UIManager.cs:419` |
| Runtime pause | 0.5 | `PauseMenuUI.cs:314` |
| Daily rewards | 0.5 | `DailyRewardsScreen.cs:54` |
| Level up | 0.5 | `LevelUpModal.cs:92` |
| Error modal | 0.5 | `ErrorModalUI.cs:199` |
| **Settings** | **1.0** | `RuntimeSettings.cs:33` |
| **Character select** | **1.0** | `RuntimeCharacterSelect.cs:45` |
| **Difficulty select** | **1.0** | `DifficultySelect.cs:27` |

With `match = 0.5` on a 20:9 phone (2400×1080) the scale factor is
`(2400/1920)^0.5 × (1080/1080)^0.5 = 1.118`, so the canvas is only **966
reference-pixels tall** instead of 1080. Anything centre-anchored more than
±483 from centre is **off-screen**, and top/bottom-anchored content is pushed
57px further into the bezel at each edge. `match = 1.0` never crops vertically
on a phone, which is why the three screens that use it look right.

Net effect: opening Settings from the main menu visibly re-scales the whole UI.
That single inconsistency reads as "unfinished" more than any individual layout
issue on this list.

**Fix:** one shared canvas factory, one match value, one set of sorting layers.

### G-2 · Sorting orders are ad-hoc magic numbers

`400` char select · `410` difficulty · `450` daily rewards · `500` lobby ·
`500` pause · `520` settings · `600` level up · `650` error. Lobby and pause
**collide at 500**; `ConfirmDialog.ResolveTopCanvas()`
(`ConfirmDialog.cs:69-78`) picks `>=` the highest, so ties resolve by scene
iteration order — non-deterministic. No named layer constants exist.

### G-3 · Type scale is documented but not enforced

`UIDesignSystem` defines Display 120 / H1 72 / H2 52 / Body 36 / Small 28 /
Caption 22. Actual hard-coded sizes found in runtime builders:

`220`, `240`, `110`, `96`, `72`, `64`, `56`, `44`, `40`, `40`, `36`, `34`, `34`,
`30`, `28`, `26`, `26`, `24`, `22`, `22`, `22`, `20`, `18`, `16`, `14`.

Only 6 of ~25 land on a token. `UIDesignSystem.Font*` is referenced by **zero**
runtime UI scripts — grep confirms no call sites. The token file is decorative.

### G-4 · Two prefab catalogs and two `Screen_MainMenu` prefabs

`Assets/Resources/UIPrefabCatalog.asset` (the one `UIPrefabCatalog.Get()`
loads) and `Assets/Art/UI/UIPrefabCatalog.asset` (unused, and already drifted —
it has no `profileBadgePrefab`). Likewise `Assets/Resources/UI/Screens/Screen_MainMenu.prefab`
exists alongside `Assets/Art/UI/Prefabs/Screens/Screen_MainMenu.prefab`, and
`MainMenuController.cs:246` falls back to the Resources copy. Two sources of
truth for the same screen is how the menu drifts from the kit.

### G-5 · Layout is patched in C# on top of the prefabs, not authored in them

`UIManager.PolishResultLayout` (`UIManager.cs:671-704`), `GameUISetup.NormalizeHudChrome`
(`GameUISetup.cs:357-465`), `GameUISetup.PolishPlayerPanelChrome`,
`MainMenuController.PolishFreeCoinsChipLayout` / `PolishPlayButtonLayout`, and
`ProfileBadge.NormalizeLayout` all re-place rects at runtime with magic pixel
offsets (`-210f`, `195f`, `-16f`, `-78f`, `-144f`, `280f`…). This works, but it
means the prefabs no longer describe what ships, every layout change is a code
change, and nothing is previewable in the Editor. It is the root cause of most
of the per-screen findings below.

### G-6 · Button press feedback never cancels itself

`ButtonAnimator.OnButtonPressed` (`ButtonAnimator.cs:121`) calls
`StopCoroutine("AnimatePress")` — the **string** overload — but starts the
coroutine with `StartCoroutine(AnimatePress(index))`, the IEnumerator overload.
Unity's string overload only stops coroutines started by string name, so this
stops nothing. Rapid taps stack concurrent scale animations that fight each
other and can leave a button at the wrong scale.

Also: the punch is wired to `onClick`, i.e. it fires on **release**, after the
action. Premium mobile UI punches on pointer-down.

---

## 3. Per-surface findings

### 3.1 Main Menu — 7.5/10
`MainMenuController.cs` · `designs/specs/01_main_menu.md`

- **M-1** `PolishMainMenuCopy` / `PolishFreeCoinsChipLayout` / `PolishPlayButtonLayout`
  (lines 102-222) re-lay out the subtitle, chip and PLAY label every launch,
  overriding the prefab. The chip is force-positioned at `(40, -144)` with a
  fixed `248×56`, so the label ellipsises rather than the chip growing. — G-5.
- **M-2** FREE COINS chip label is 22px (`:194`) while the profile badge beside
  it is 28px (`ProfileBadge.cs:214`) and the currency values are 26px
  (`ProfileBadge.cs:294`). Three sizes in one 200px-tall corner.
- **M-3** The chip is a `Button` with **no** `ButtonAnimator` (`:395-397`), so
  it is the only tappable thing on the menu with no press response.
- **M-4** Play icon and difficulty dropdown are built then immediately hidden
  (`:83`, `:207`, `:511`). Dead nodes still cost a draw call and confuse the
  next reader.
- **M-5** No `SafeAreaFitter` on the menu root — only the HUD gets one
  (`GameUISetup.cs:363`). The profile badge at `(40, -40)` sits under the
  notch/camera cutout on most modern phones in landscape.

### 3.2 Character Select — 7/10
`RuntimeCharacterSelect.cs` · `designs/specs/02_character_select.md`

- **C-1** Scaler `match = 1.0` (`:45`) vs the menu's `0.5` → visible re-scale
  on entry. — G-1.
- **C-2** Card art rect is hard-set to `300×300` at `(0, 100)` (`:156-159`),
  overriding the prefab for both characters regardless of sprite aspect.
- **C-3** Locked-state copy mixes separators: `"TAP TO UNLOCK - 500 COINS"`
  (hyphen) vs `"REQUIRES LV 5 · 500 COINS"` (middle dot) in adjacent branches
  of the same method (`:227-229`).
- **C-4** Tapping a locked card you can't afford does nothing at all
  (`:186-187` returns silently) — no shake, no toast, no "not enough coins".
  Dead-end tap.
- **C-5** Deselected-but-available cards sit at `alpha 0.9` (`:209`) — a 10%
  difference that reads as a rendering glitch rather than a state.

### 3.3 Lobby / Matchmaking — 7/10
`UIManager.cs:384-539` · `designs/specs/04_lobby.md`

- **L-1** Every binding is `Find("Inner/Name")`, `Find("Inner/Art")`,
  `Find("Inner/SearchSpinner")` (`:453-476`). Rename any node in the prefab and
  the lobby silently renders "SEARCHING..." forever. No warning is logged.
- **L-2** `OnCancelSearch` (`:509`) re-enables Play by scanning **every** Button
  in the scene for two hard-coded names. Fragile and O(n) over the whole scene.
- **L-3** Sorting order 500 collides with the pause menu. — G-2.
- **L-4** No timeout affordance in the UI — `MatchmakingTimer` handles the 10s
  bot fallback, but the panel shows an indefinite spinner with no progress cue.

### 3.4 Game HUD — 6/10
`GameUISetup.cs` · `UIManager.cs` · `designs/specs/05_game_hud.md`

- **H-1 · Charge meter renders the wrong colours.** `PolishChargeMeter` assigns
  the **green health gradient** to the charge fill (`GameUISetup.cs:330`,
  `HpFull ?? PillBar`), and `ChargeMeterUI.SetCharge` then multiplies it by the
  green→gold→red charge gradient (`ChargeMeterUI.cs:50`). Sprite × tint means
  the "red" max-charge state renders as **dark olive/brown**, not red. There is
  no neutral charge-fill sprite in `UIArtProvider` — the spec's
  `Gradients/charge_meter` was never wired; `UIArtProvider.ChargeMeter` points
  at `hud_shell_charge`, the outer *chrome*, which is used for the shell.
  This is the most visible in-game defect on the list.
- **H-2** Wind badge text is 14px and 18px (`GameUISetup.cs:455, 460`) — below
  the 22px Caption token and, at 0.42× device scale on a small phone, close to
  unreadable.
- **H-3** Player name font size is clamped to `20-24` (`:218`) while the design
  token for HUD labels is 14 and Small is 28. Third scale in the same panel.
- **H-4** P2's health bar is mirrored with `localScale.x = -1` (`:196-200`) and
  the health text is then un-mirrored with a second `-1`. Negative scale on UI
  breaks `preserveAspect`, sliced borders and any future child. A mirrored
  `fillOrigin` would be the correct mechanism.
- **H-5** All HUD positions are magic numbers (`-210f`, `195f`, `-78f`, `36f`,
  `720×72`…). — G-5.
- **H-6** `TouchControls.HUD_TOP_FRACTION = 0.12f` (`TouchControls.cs:15`) is a
  fixed fraction unrelated to actual HUD bounds or safe area. The dead zone
  won't match the HUD on any device whose aspect differs from 16:9.
- **H-7** `SetPlayerHealth` hard-codes `"/ 100"` in the label
  (`UIManager.cs:219`) while taking `maxHealth` as a parameter. Any max-HP
  change silently lies to the player.

### 3.5 Pause Menu — 5.5/10
`PauseMenuUI.cs` · `designs/specs/06_pause_menu.md`

- **P-1** RESUME and SETTINGS are built then hidden every open
  (`ApplyQuitOnlyLayout`, `:117-137`), leaving a card sized for three buttons
  showing one. The card is not re-sized.
- **P-2** The only resume affordance is tapping the dim, communicated by
  appending `"- Tap outside to continue"` to a status string
  (`:196`). No X button, no visible control. This is the clearest
  "not-a-shipping-game" moment in the app.
- **P-3** Status line packs round, score and the instruction into one
  hyphen-separated run: `"Round 2 / 5 - Score 1 - 0 - Tap outside to continue"`
  — five hyphens, ambiguous parse.
- **P-4** `FindBestSettingsPanel()` (`:384-408`) is dead code; `OnSettings`
  ignores it and calls `RuntimeSettings.Show()` (`:168`).
- **P-5** Sorting order 500 collides with lobby. — G-2.

### 3.6 Round Transition — 6.5/10
`RoundTransition.cs` · `GameUISetup.cs:638-687`

- **R-1 · Size-restore bug.** `BuildExtras` sets the hero number to **220**
  (`:73`), `DoFlash` restores it to **240** (`:355`). After any flash the round
  number is 9% larger for the rest of the match.
- **R-2** `arenaNameText` is created in `GameUISetup.SetupRoundDisplay`
  (`:677-681`) with the **default TMP font** (LiberationSans), size 36 and a
  raw `Color(1, 0.8, 0.2)` — never routed through `UIFontProvider` or
  `UIDesignSystem.Gold`. Every other label on screen is Inter. When an arena
  name is set, it is visibly a different typeface.
- **R-3** `FlashText` calls `StopAllCoroutines()` (`:320`), which also kills the
  in-flight `DoSwipeWipe`, leaving `RoundTransition_Wipe` active mid-screen.
- **R-4** Decorative arrows are guillemet glyphs `»` / `«` in a text label
  (`:103-106`) rather than sprites — subject to font fallback.

### 3.7 Results (Victory / Defeat) — 7/10
`UIManager.cs:541-866` · `designs/specs/08_results.md`

- **RS-1** `PolishResultLayout` (`:671`) hard-places the score card, rewards
  strip and both CTAs at fixed offsets, discarding whatever the prefab authored.
  Buttons are forced to `460×100`, off the 640×140 / 560×90 token pair.
- **RS-2** `EnsureResultMenuButtonContrast` (`:770`) exists purely to repair
  "an old outline prefab still cached" — a workaround for prefab drift (G-4)
  living permanently in the presenter.
- **RS-3** Defeat's rewards strip is dimmed with `alpha 0.7` on a `CanvasGroup`
  (`:645`) while the same concept elsewhere uses `0.4` (`DailyRewardsScreen.cs:206`)
  and `UIDesignSystem.DisabledAlpha` is `0.4`. Three values for one state.
- **RS-4** Score markup embeds raw hex in the string: `<color=#FFFFFF66>` and
  `<color=#F23F3F>` (`:372-373`) instead of `UIDesignSystem.Danger`.

### 3.8 Settings modal — 6.5/10
`RuntimeSettings.cs` · `designs/specs/03_settings_modal.md`

- **S-1** `BuildSliderControl` (`:281`) hand-builds a slider with a **28×28**
  handle (`:330`). The spec's minimum touch target is 96×96
  (`UIDesignSystem.MinTouch`). It's a ~3.5× miss on the one control users drag.
- **S-2** Track is `anchor 0.2–0.8` of the row height with `offsetMin 8 / -8`
  (`:296-308`) — arbitrary fractions, not the 4pt grid.
- **S-3** Toggle knob travel is `±26f` (`:242`) hard-coded, independent of the
  toggle's actual width. A wider toggle in the prefab leaves the knob short.
- **S-4** `EnsureInjectedCharacterRow` (`:127`) builds ADVENTURER/SOLDIER chips
  in code as a fallback with 22px labels and flat `#242938` fills — no painted
  shell, off-brand versus every other chip in the app.
- **S-5** Selected chip uses a flat `UIDesignSystem.Gold` fill with **white**
  text (`:168`, `:182`). White on `#FFD933` fails contrast badly — everywhere
  else the codebase deliberately switches to dark ink on gold
  (`CLChromePolish.cs:242`, `PauseMenuUI.cs:249`). This one was missed.
- **S-6** Scaler `match = 1.0`. — G-1.

### 3.9 Daily Rewards — 7/10
`DailyRewardsScreen.cs` · `designs/specs/12_login_rewards.md`

- **D-1** `Refresh()` runs 4× per second (`:162`) and rewrites every label and
  `CanvasGroup` even when nothing changed. Countdown text only changes at 1Hz.
- **D-2** Non-claimable non-painted fallback tints the button to
  `white @ 12%` (`:220`) — near-invisible, versus the painted path's `0.4`
  alpha (`:206`). Two disabled looks.
- **D-3** Countdown string switches format at the hour boundary
  (`"2h 5m"` → `"59m 30s"`, `:189-191`), so the text width jumps.

### 3.10 Level Up modal — 7/10
`LevelUpModal.cs`

- **LU-1** Reward copy is built by string concat `$"+{coins} COINS"` (`:104`)
  with no coin icon, while the results rewards strip and profile badge both
  pair the number with `Icons/coin`. Inconsistent currency presentation.
- **LU-2** No auto-dismiss and no dim-tap close — `ContinueButton` only
  (`:110`). Every other modal in the app closes on dim tap.
- **LU-3** Queued level-ups show back-to-back with no transition between them
  (`ShowNext`, `:52`).

### 3.11 Error modal — 6.5/10
`ErrorModalUI.cs` · `designs/specs/10_error_modal.md`

- **E-1** Gets `CLChromePolish.Apply` (`:177`) but never
  `EnsureReadableButtonLabel` on show, unlike the pause menu which re-applies
  its contrast pass on every open (`PauseMenuUI.cs:94`). RETRY resolves to
  `BtnGold` via `ResolveButtonShell` (`CLChromePolish.cs:141`) — a light plate —
  so its label depends on polish having run before the shell swap.
- **E-2** `ShowConnectionError` builds the body with `\n\n` literals (`:131-134`),
  producing a 3-paragraph block in a card sized by the prefab. No length guard.
- **E-3** OK and RETRY have no visual hierarchy — neither is marked primary.
- **E-4** Sorting order 650 puts it above the level-up modal (600) but the
  bootstrap creates its canvas as a child of the modal's own `DontDestroyOnLoad`
  GameObject (`:190`), so it survives scene loads and can stack.

### 3.12 Confirm dialog — 3/10 ⚠️
`ConfirmDialog.cs`

The single most off-brand surface in the app.

- **CD-1** Built entirely from flat `Color` fills — `#1F2438` card
  (`:36`), `UIDesignSystem.Danger` and `Color(0.30, 0.32, 0.40)` buttons
  (`:55-61`). **No painted `btn_shell_*` or `panel_shell_*`** while every other
  modal uses them.
- **CD-2** `CLChromePolish.Apply` is **never called** on it. No gloss, no gold
  rim, no drop shadows, no title underlay.
- **CD-3** No `ButtonAnimator` on either button — no press feedback.
- **CD-4** Sizes are off-token throughout: card `820×460`, buttons `320×96`
  (token: 560×90), title 44 (token H2 52), body 26 (token 28), label 30
  (token 36).
- **CD-5** Parents itself into whatever canvas has the highest sorting order
  (`:15`, `:69-78`) rather than owning one. With a `>=` tie-break it is
  non-deterministic which canvas wins. — G-2.
- **CD-6** The destructive action ("RESET PROGRESS", wired from
  `RuntimeSettings.cs:192`) is on the **left** and cancel on the right — the
  inverse of the platform convention, on the only irreversible action in the game.

### 3.13 Headshot feedback — 2.5/10 ⚠️
`GameUISetup.cs:689-717`

The lowest-quality thing the player sees, and it appears at the game's peak
moment.

- **HS-1** Raw `TextMeshProUGUI` with the **default font** — never routed
  through `UIFontProvider`. Inter everywhere else, LiberationSans here.
- **HS-2** Hard-coded `fontSize = 96f` and `Color(1, 0.2, 0.1)` (`:707, 710`) —
  neither a token; `UIDesignSystem.Danger` is `#F23F3F`.
- **HS-3** No outline, no drop shadow, no underlay. Flat red text over a bright
  gameplay scene — it will disappear against the sky or the arena depending on
  where it lands.
- **HS-4** No shell, no burst, no scale punch of its own — it relies entirely on
  `HeadshotFeedback`'s alpha fade.

### 3.14 Kill feed — 3/10
`KillFeed.cs`

- **KF-1** Fallback entries use default-font TMP at 22px with no outline
  (`:74-75`) over live gameplay.
- **KF-2** Player names are hard-coded `"Player 1"` / `"Player 2"` (`:38-39`)
  while the HUD shows `"YOU"` / the real opponent name
  (`UIManager.ApplyMatchSessionNames`).
- **KF-3** Colours are raw literals (`:43-44`), not `UIDesignSystem`.
- **KF-4** `designs/specs/00_foundations.md` §6 states "HUD has **no** kill
  feed". Nothing assigns `feedContainer`, so this is almost certainly dead code
  that should be deleted, not styled.

### 3.15 Difficulty select — 6/10
`DifficultySelect.cs`

- **DS-1** **Unreachable.** `MainMenuController.cs:70-75` hides the VS Computer
  button and removes all its listeners; nothing else calls
  `DifficultySelect.Show`. 197 lines of maintained-looking dead UI.
- **DS-2** Dim is `black @ 0.92` (`:38`) versus the `0.65` the spec specifies
  and `0.7` `ConfirmDialog` uses. Nearly opaque.
- **DS-3** Scaler `match = 1.0`. — G-1.

### 3.16 Shared components

**ProfileBadge — 7/10**
- **PB-1** `NormalizeLayout` (`:177`) hides the XP bar entirely (`:191`) —
  the spec (`00_foundations.md` §F) says "No XP bar", but `Refresh()` still
  computes and writes `_xpFill` every profile change (`:120-126`). Dead work.
- **PB-2** Level 28px / currency 26px / (built path) level 30px (`:344`) — the
  self-build and the wire-existing paths disagree on size.
- **PB-3** `CurrencyColumnWidth = 64f` sized for "~4 digits at 26pt" (`:28`).
  Coins are formatted `N0`, so `10,000` is 6 glyphs and overflows
  (`overflowMode = Overflow`, `:297`) into the gem block.

**CLChromePolish — 7.5/10** (the best-engineered file here)
- **CP-1** `ResolveButtonShell` (`:118-146`) routes by **substring match on the
  object name and the label text**. `"Menu"` maps to Primary — so *any* button
  whose label contains "menu" becomes blue. `"Settings"` maps to Gold. This is
  string-matching as a design system; a `ButtonStyle` enum on the prefab is the
  real fix.
- **CP-2** `PolishTitle` (`:358`) has three overlapping size conditions
  (`< 42` return, `>= 48`, `>= 72`, `>= 100`) that are hard to reason about and
  don't align to the token scale.
- **CP-3** Creates hidden marker GameObjects (`__CLChrome`, `__CLModal`) for
  idempotency (`:261`, `:382`) — a component flag would cost nothing.

**SafeAreaFitter — 8/10**
- **SA-1** Correct implementation, but only ever attached to the **HUD root**
  (`GameUISetup.cs:363`). No menu, modal, or result screen uses it. On a
  landscape phone the camera cutout is on a long edge, exactly where the profile
  badge, gear button and pause button live.

**UIDesignSystem — tokens exist, unused**
- See G-3. Zero runtime references to `Font*`, `Space*`, `Corner*`,
  `BtnPrimarySize`, `MinTouch`.

---

## 4. Recommended fix order

**Tier 1 — cross-cutting, changes how the whole app feels** — ✅ **done in this pass**
1. ✅ G-1 canvas scaler unification (`UIOverlay`, one match value, named layers) — also fixes G-2.
2. ✅ H-1 charge meter colour.
3. ✅ CD-* Confirm dialog rebuilt on the shared chrome.
4. ✅ HS-* / R-2 Headshot + arena label restyled to Inter + tokens + shadow.
5. ✅ G-6 / R-1 the two animation state bugs.
6. ✅ S-1 slider touch target (44px knob + full-row drag) — **seen working**.
7. ✅ S-5 chip selection — now a gold-enamel vs flat-pill swap; **toggles correctly on tap**.
8. ✅ P-2/P-1 pause card gets the painted shell + a visible X close; footer copy cleaned.
9. ✅ RS-5 (new) rewards strip moved off the light plate onto the dark modal shell.

**Verification per fix:**

| Fix | Evidence |
|---|---|
| G-1/G-2 canvas unification | Compiled; Settings/CharSelect no longer re-scale vs the menu. |
| H-1 charge meter | **Seen**: mid-charge renders true gold, full renders true red (was muddy olive). |
| S-1 slider | **Seen**: round 44px knob replaces the 22px ellipse. |
| S-5 chips | **Seen**: tapping ADVENTURER/SOLDIER swaps gold ⇄ flat pill. |
| P-2 pause | **Seen**: gold-framed card + X button, matching Settings. |
| RS-5 rewards strip contrast | **Seen**: now a dark navy plate with gold rim; "+10", "LEVEL 2" and the XP line are readable (was white-on-cream). |
| RS-6 rewards strip sizing | Compiled only. Verifying it revealed the strip's sub-labels were *clipped* by the plate edge (slot forced to 960×120 vs the prefab's 1040×130); the slot now matches the prefab, but the confirming match stalled at 0–4. **Seen 2026-11-27** on two completed matches (Defeat): the strip is unclipped and legible ("+10 / COINS · 1,175 TOTAL / LEVEL 3"). |
| CD-* confirm dialog | Compiled only — reachable via Settings ▸ Reset Progress; not opened (destructive). |
| G-6 / R-1 anim bugs | Compiled only — both are state bugs needing rapid taps / a headshot flash to observe. |

**Tier 2 — done in the second pass**
- ✅ **L-5** lobby screen now appears (`MatchmakingScreen`) — **seen working**.
- ✅ **Charge meter** label centred + painted shell applied — **seen working**.
- ✅ **Lobby status/subtitle overlap** — "Finding opponent..." rendered straight through
  "BATTLE OF THE BOWS". The line is redundant (the title already reads FINDING OPPONENT /
  MATCH FOUND, the card reads SEARCHING...), so it was retired rather than reshuffling a
  fixed layout. **Seen working.**

**Tier 2 — still open**
7. **Main Menu composition** — the bottom ~40% is empty below PLAY. Agreed direction:
   *rebalance the existing layout only* (move the logo/title/PLAY cluster down and enlarge
   so the composition fills the frame). No new features, no new screens.
8. P-1 tighten the pause card so the quit-only layout isn't mostly void. Needs the Editor:
   the GameArena scene carries its own baked pause overlay, and the last runtime resize
   stranded the glyph and status line, so this wants the card and its children moved
   together where the result can be seen.
9. RS-3 defeat rewards strip at `alpha 0.7` — left as is on purpose. It is de-emphasis, not
   a disabled control; dropping it to `DisabledAlpha` (0.4) would make the earned coins/XP
   hard to read. Revisit only with the screen in front of you.
10. M-2 FREE COINS chip label size — code says 22pt, spec 01 says 20pt, the audit wanted it
    closer to the badge's 26pt. Not touched until the main-menu direction (item 7) is settled.

**Item 7 is blocked on a design call, not on code.** This audit says "rebalance the existing
layout" (logo + title + subtitle + PLAY, moved down and enlarged).
[`specs/01_main_menu.md`](specs/01_main_menu.md) describes a different menu — logo, subtitle
and footers removed, a hero cut-out in the centre, PLAY shrunk to 400×128 at y −386 — and
lists it as shipped, but neither `MainMenuController` nor `Screen_MainMenu.prefab` has a
`Hero` node; `designs/assets/icons/hero_cutout.png` exists but was never imported under
`Assets/`. Pick one before anyone moves the cluster.

**Tier 2 — third pass (2026-11-10) — 🟡 written, NOT compiled or Play-tested**

The Unity Editor was not installed on the machine for this pass
(`~/Unity/Hub/Editor/2022.3.55f1/Unity.app` is gone), so none of the following has been
compiled, let alone seen. Treat as unverified until the next Editor session.

- 🟡 **C-4** locked-card tap now shakes the card and shows why (`REACH LV 5 TO UNLOCK` /
  `NEED n MORE COINS`) instead of doing nothing — `RuntimeCharacterSelect.RejectLockedTap`.
- 🟡 **C-3** both lock lines use the middle-dot separator.
- 🟡 **H-7** health label uses the `maxHealth` argument instead of a literal `/ 100`.
- 🟡 **PB-3** profile badge abbreviates balances from 10,000 up (`12.3K`, `1.2M`, truncated,
  never rounded up) so they stay inside the 64px currency column.
- 🟡 **L-6** lobby cards show the painted card shell: `MatchmakingScreen.RevealCardShell`
  turns off the `Border` and `Inner` fills that were covering `CardBg` (only when the painted
  shell sprite loads). **Look at this one first** — the shell has a gold nameplate tab at the
  top centre and nobody has seen how it sits behind the avatar at 560×640.
- 🟡 **L-7** the "AI" glyph was the middle of the 150pt `STICK ARCHER` watermark showing
  between the cards; the node is hidden at runtime and removed from the builder.
- 🟡 **L-8** opponent card no longer shows SPEED / POWER rows; the YOU card shows the picked
  archer's real ratings (`RuntimeCharacterSelect.SpeedOf/PowerOf`) instead of the prefab's
  placeholder 7 / 10.
- ✅ **L-9** (2026-11-27, Play-mode verified) the YOU card's SPEED / POWER rows overhung the
  painted shell by ~45px (label and value clipped). `MatchmakingScreen.FitStatRows()` re-fits
  label / bar / value to the card's real width at runtime.
- ✅ **R-1** (2026-11-27, Play-mode verified) result DuelCards showed the full-body idle sprite as
  a tiny figure in the round well; `UIManager.BindDuelCard()` now uses the portrait avatars
  (`UIArtProvider.AvatarP1/P2`) like the lobby. The defeat "0 / 10" I first reported was a
  misread of low-res text — the values are the real 9 / 10 and 6 / 10.
- 🟡 **SA-1** lobby content is wrapped in a `SafeArea` at runtime
  (`SafeAreaFitter.WrapContent`), backdrop left full-bleed. Main menu, character select, HUD
  and pause already had one in their prefabs. Settings, results, level-up, daily rewards and
  the error modal are centred cards with nothing anchored to a screen edge, so they were
  left alone.
- 🟡 **H-3** HUD player name uses `UIDesignSystem.FontCaption` (22) instead of a 20–24 clamp.
  **H-2 is moot** — the wind badge left the HUD on 2026-08-05.
- 🟡 **D-2** daily-reward claim button dims with `UIDesignSystem.DisabledAlpha` (same 0.4,
  now the token's first call site).
- 🟡 **PB-2** self-built profile badge level text is 28pt, matching the wire-existing path.

`UIPrefabKitBuilder.BuildScreenLobby` carries the same lobby changes (SafeArea, no watermark,
no opponent stats, shell visible), but the kit has **not** been rebuilt — `Screen_Lobby.prefab`
on disk is still the 2026-07-30 build and the runtime pass is what applies today.

**Tier 3 — structural debt (do before the next UI feature)**
13. G-5 move layout back into the prefabs; delete the runtime `Polish*Layout` passes.
    This is the single highest-leverage item on the list — it is the root cause of most
    Tier-2 findings and the reason nothing is previewable in the Editor.
14. G-4 delete the duplicate catalog and duplicate `Screen_MainMenu`.
15. CP-1 replace string-matching shell resolution with a typed style component.
16. G-3 make `UIDesignSystem.Font*` actually load-bearing (it currently has zero call sites).
17. Delete dead UI: `DifficultySelect`, `KillFeed`, `PauseMenuUI.FindBestSettingsPanel`.
