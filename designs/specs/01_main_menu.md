# 01 — Main Menu (build spec)

Blueprint: [`designs/01_main_menu.svg`](../01_main_menu.svg). Read [`00_foundations.md`](00_foundations.md) first (Canvas, recipes, prefabs).

Scene: `Assets/Scenes/MainMenu.unity`. Reuse the existing Canvas + `MainMenuController`; rebuild via prefab kit (`UIPrefabKitBuilder.BuildScreenMainMenu`).

All positions are **anchoredPosition (x,y)** in 1920×1080 px. "+y is up." Sizes are **sizeDelta (w,h)**.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

> **Play funnel:** Single **PLAY** CTA → matchmaking (spec 04). Character pick is in Settings, not here. See `docs/superpowers/specs/2026-07-30-unified-play-matchmaking-design.md`.

---

## Hierarchy

```
Canvas  (Screen Space-Overlay, scaler 1920×1080 @0.5)
├─ BG                Image  UI/Backgrounds/menu_bg   (stretch, full-bleed)
└─ Safe              stretch 0,0–1,1
   ├─ Gear           icon button (top-left)
   ├─ Title          TMP  "STICK ARCHER"          (top band)
   ├─ Hero           image  archer cut-out (transparent PNG), standing on the arena floor
   ├─ PlayOnlineButton  button  label "PLAY"      (directly below the hero)
   ├─ ProfileBadge   avatar + level star, then gem/coin blocks (top-right)
   └─ FreeCoinsChip  gold chip  "FREE COINS"      (under profile)
```

**Removed from funnel:** `VsComputerButton` / difficulty picker. Runtime still hides a leftover VsComputer node if an old prefab is present.

**Removed from the screen (art review 2026-08-02):** `LogoEmblem` (bow-and-crossed-arrows
crest), `Subtitle` ("BATTLE OF THE BOWS"), `StatusText` (blank at rest — the lobby owns
search status), `FooterL` ("v1.0.0") and `FooterR` ("© Stick Archer 2026"). The hero
cut-out now carries the centre of the screen and the wordmark sits alone at the top.

---

## Elements

| Element | Anchor | Pivot | Pos (x,y) | Size (w,h) | Content / settings |
|---|---|---|---|---|---|
| **BG** | stretch | .5,.5 | 0,0 | stretch | Image `Art/UI/Backgrounds/menu_bg.png` |
| **ProfileBadge** | top-right (1,1) | 1,1 | 0,0 | 0,0 | ProfileBadgeSlot → ProfileBadge pill at **-40,-40** (hangs left from the right edge). **Total 414×88.** Same internal layout as before (avatar breaks left cap of shell, gems/coins). |
| **Title** | top (.5,1) | .5,1 | 0,-140 | 1600,140 | "STICK ARCHER" · 104pt ExtraBold · `goldTitle` · spacing 8 · no subtitle beneath |
| **Hero** | center (.5,.5) | .5,**0** (feet) | 0,**-275** | **369,540** | Transparent archer cut-out — the app-icon hero art on alpha, supplied by the art owner (`designs/assets/icons/hero_cutout.png`, source aspect 900:1316). Feet planted on the arena floor at y=815; seated with a warm backlight glow + soft contact ellipse. **No disc, no ring** — it must read as part of the painted plate, not a badge over it. Decorative, not interactive. |
| **PlayOnlineButton** | center (.5,.5) | .5,.5 | 0,**-386** | **400,128** | Label **PLAY**, primary shell, play icon. Sized to its own label — the old 640×160 was ~60% wider than the word needed. |
| **FreeCoinsChip** | top-right (1,1) | 1,1 | -40,-152 | **268,64** | Gold shell · chest icon **36** at x=18 · label **20pt** — sits under the profile badge |
| **Gear** | top-left (0,1) | 0,1 | 60,-60 | 96,96 | Opens Settings (character + audio) |

## Wiring — `MainMenuController`

| Field | Assign |
|---|---|
| `playOnlineButton` | **PlayOnlineButton** → starts matchmaking (`BeginLobby` + `ConnectAndPlay`) |
| `practiceButton` | unused (hidden if present) |
| `difficultyDropdown` | unused |

Character is read from `CharacterSelectUI.SelectedCharacter` at spawn time — set in Settings.

---

## Board status (2026-08-02)

[`01_main_menu.svg`](../01_main_menu.svg) is now the **design source of truth** — it shows the
menu we are building, not a snapshot of the current build. The separate
`01_main_menu-target.svg` was folded into it; one screen, one board.

**Shipped:** title, hero cut-out, PLAY, profile badge, Free Coins chip, gear.
**Planned:** the left rail (ARCHERS · TOURS), the right rail (CHESTS · SHOP), the tour line
under PLAY, and the notification pips. Rationale for rails-not-a-bottom-row is in the SVG
header comment. Status per feature: [`PROJECT_DOCUMENTATION.md` §3](../../Documentation/PROJECT_DOCUMENTATION.md#3-implementation-status-matrix).

### Rail entry card — 320×164 (rebuilt 2026-08-02)

Shared recipe, four instances. Full spec in
[`DESIGN_CONSISTENCY.md` §3 "Entry card"](../DESIGN_CONSISTENCY.md).

| Part | Geometry (card-local) |
|---|---|
| Plate | `320×164` r24, `gPanel` fill + `cardSheen` overlay, 2px white @ 30% stroke, `cardShadow` |
| Accent bar | 6px along the top edge, clipped to `cardClip`. Blue `rRare` / gold `gGold` / green `gSuccess` / violet `rGem` |
| Medallion | glow `r46` accent @ 15% · well `r38` `#0F1730` · art ~54 square · ring 3px in the accent, all at `cx66 cy62` |
| Title | `x126 y58`, 27/800, letter-spacing 1 |
| Status | `x126 y88`, 17/600. Green on CHESTS, gold on SHOP — these carry state, not decoration |
| Divider | `x25 y116`, 270×1.5, white @ 10% |
| Meter | `x25 y132`, 270 wide, 10 tall, r5, 6px gaps. One segment per unit: 6 archers · 8 tours · 4 chest slots · 3 daily deal slots |
| Pip | `(286,24)` r16 on a `#0F1730` r17 backing, breaking the top-right corner |

**Art:** ARCHERS uses `avatar_p1.png` (the player's own archer), TOURS `trophy.png`,
CHESTS `chest_mega.png`, SHOP `gem.png` — all painted. Do not put `bow.png` or `globe.png`
back in these medallions; they are 1.7k/4.4k flat glyphs and read as a different kit beside
the painted chest and gem.

**Do not** paint the plate with `panel_shell_card.png` — see
[`DECISIONS.md`](../../Documentation/DECISIONS.md) on stretching painted shells.


## ProfileBadge row + footers (2026-11-27, Play-mode verified)
- The pill is now **content-sized** (`ProfileBadge.ReflowRow`): `[★ LV n]`, `[gem n]`, `[coin n]`
  separated by one 36-unit gap each, 56-unit end padding. The fixed 600-wide layout pinned gems
  and coins right in 64px columns, leaving ~150 units between "LV 3" and the gem but ~26 + the
  column tail between gem and coin. FREE COINS stays right-aligned under it at -40.
- `FooterLeft`/`FooterRight` use `UIDesignSystem.TextVersion`, raised from white@25% to @45%.
