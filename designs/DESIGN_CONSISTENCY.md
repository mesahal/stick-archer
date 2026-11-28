# Design Consistency Guide

> Cricket League-tier polish rules for all Stick Archer screens.
> Reference: [`00_design_system.svg`](00_design_system.svg) · [`specs/00_foundations.md`](specs/00_foundations.md)

**Last updated:** 2026-08-05

---

## 1. Premium rules (Cricket League adapted)

| # | Rule | Requirement |
|---|------|-------------|
| 1 | Palette lock | Only tokens from foundations §1 — no orphan hex values. **Phaser meta screens (since 2026-11-28):** the royal-blue tokens in `phaser-game/src/ui/theme.ts` (`ROYAL`, `PANEL`, `INSET`, `TILE`, `RARITY_GRADIENT`) — see §2.3 |
| 2 | Button chrome | Buttons on boards use painted `assets/chrome/btn_shell_{primary,success,danger,gold,warning}.png` (9-slice enamel). Keep §2.1 label rule. Secondary/ghost stays hollow white stroke. |
| 3 | Card / modal recipe | One plate recipe for both, vector not painted — see §2.0 |
| 4 | Typography | Display 120 · H1 72 · H2 52 · Body 36 · Small 28 · Caption 22. Runtime titles/CTAs on restyled screens use the Lilita One game label — see "Game-label type" below |
| 5 | Shadows | All floating UI uses `shadowSoft` or `shadowDeep` |
| 6 | Currency chrome | ProfileBadge on every meta screen |
| 7 | Background tiers | Meta: `gBgVert` or menu composite · In-game: gameplay visible · Results: radial mood |
| 8 | ASCII label text | SVG label text uses ASCII only (no em dash / middle dot in XML) |
| 9 | Button labels | Icon on the left rail · label centred on the **whole** plate · `btnLabelShadow` under the ink — see §2.1 |
| 10 | Boards carry screen text only | A screen board renders **only what a player sees** — see §2.2 |

---

## 2. Standard `<defs>` block

Copy into every screen SVG `<defs>` section. Use these **exact IDs**:

```xml
<linearGradient id="gPrimary" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#4DA3FF"/>
  <stop offset="100%" stop-color="#1F73D9"/>
</linearGradient>
<linearGradient id="gSuccess" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#5BD980"/>
  <stop offset="100%" stop-color="#258F44"/>
</linearGradient>
<linearGradient id="gDanger" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#FF7070"/>
  <stop offset="100%" stop-color="#D63232"/>
</linearGradient>
<linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#FFE066"/>
  <stop offset="100%" stop-color="#E6B800"/>
</linearGradient>
<linearGradient id="goldTitle" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#FFF3A0"/>
  <stop offset="55%" stop-color="#FFD933"/>
  <stop offset="100%" stop-color="#C9990A"/>
</linearGradient>
<linearGradient id="gPanel" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#252B45"/>
  <stop offset="100%" stop-color="#181D30"/>
</linearGradient>
<!-- Locked / empty / recessed card plate — the counterpart to gPanel -->
<linearGradient id="gPanelDeep" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#1A1F33"/>
  <stop offset="100%" stop-color="#0E1220"/>
</linearGradient>
<linearGradient id="cardSheen" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.13"/>
  <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.02"/>
  <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
</linearGradient>
<linearGradient id="gBgVert" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#1A2552"/>
  <stop offset="55%" stop-color="#0F1A38"/>
  <stop offset="100%" stop-color="#0A0E1C"/>
</linearGradient>
<linearGradient id="hpFull" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0%" stop-color="#33B859"/>
  <stop offset="100%" stop-color="#5BD980"/>
</linearGradient>
<linearGradient id="hpLow" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0%" stop-color="#F28C1A"/>
  <stop offset="100%" stop-color="#F23F3F"/>
</linearGradient>
<filter id="shadowSoft" x="-20%" y="-20%" width="140%" height="140%">
  <feGaussianBlur in="SourceAlpha" stdDeviation="6"/>
  <feOffset dx="0" dy="4"/>
  <feComponentTransfer><feFuncA type="linear" slope="0.45"/></feComponentTransfer>
  <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
<filter id="shadowDeep" x="-30%" y="-30%" width="160%" height="160%">
  <feGaussianBlur in="SourceAlpha" stdDeviation="10"/>
  <feOffset dx="0" dy="8"/>
  <feComponentTransfer><feFuncA type="linear" slope="0.55"/></feComponentTransfer>
  <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
<!-- Button label ink shadow — light label on a dark/saturated plate -->
<filter id="btnLabelShadow" x="-25%" y="-50%" width="150%" height="220%">
  <feDropShadow dx="0" dy="3" stdDeviation="2" flood-color="#0A0E1C" flood-opacity="0.55"/>
</filter>
<!-- Button label ink shadow — dark label on a gold/light plate -->
<filter id="btnLabelShadowLight" x="-25%" y="-50%" width="150%" height="220%">
  <feDropShadow dx="0" dy="2" stdDeviation="1.5" flood-color="#FFFFFF" flood-opacity="0.55"/>
</filter>
```

Screen-specific gradients (e.g. victory radial BG) may be added **after** this block with unique IDs.

Two of those extras are shared by the **DuelCard** (§3) across boards 08 and 09 — reuse these IDs rather than authoring a third variant:

```xml
<!-- Winner wash behind the avatar — reads as "lit" without a second gold frame -->
<radialGradient id="winnerGlow" cx="50%" cy="50%" r="50%">
  <stop offset="0%" stop-color="#FFD933" stop-opacity="0.22"/>
  <stop offset="60%" stop-color="#FFD933" stop-opacity="0.07"/>
  <stop offset="100%" stop-color="#FFD933" stop-opacity="0"/>
</radialGradient>
<!-- Loser art is drained, not just dimmed — dimming alone still read as "also a winner" -->
<filter id="loserGrey">
  <feColorMatrix type="saturate" values="0.12"/>
</filter>
```

### 2.0 Plate recipes — one modal, one card

Everything that reads as a raised surface is built the same way. Three rects, no painted PNG,
so nothing warps at any size:

```xml
<!-- CARD -->
<rect width="W" height="H" rx="R" fill="url(#gPanel)"/>
<rect width="W" height="H" rx="R" fill="url(#cardSheen)"/>
<rect x="1.5" y="1.5" width="W-3" height="H-3" rx="R-1.5" fill="none"
      stroke="rgba(255,255,255,0.30)" stroke-width="3"/>
```

```xml
<!-- MODAL — a card plus a dim, a gold top accent and shadowDeep -->
<rect width="1920" height="1080" fill="#000000" opacity="0.65"/>
<g transform="translate(X,Y)" filter="url(#shadowDeep)">
  <rect width="W" height="H" rx="32" fill="url(#gPanel)"/>
  <g clip-path="url(#modalClip)">
    <rect width="W" height="H" fill="url(#cardSheen)"/>
    <rect width="W" height="6" fill="url(#gGold)"/>
  </g>
  <rect x="1.5" y="1.5" width="W-3" height="H-3" rx="30.5" fill="none"
        stroke="rgba(255,255,255,0.30)" stroke-width="3"/>
</g>
```

| Token | Value |
|---|---|
| Plate fill | `url(#gPanel)` — active · `url(#gPanelDeep)` — locked / empty / recessed |
| **Radius R** | **short side <= 320 -> `rx 24`; above -> `rx 32`.** Inset border is `R - 1.5` |
| Hairline | white @ 30%, 3px. A rarity/state colour (`gGold`, `rRare`, `rEpic`) *replaces* it |
| Dim | `#000000` @ **0.92** on every modal — `UIDesignSystem.ModalScrimAlpha`, applied by `ModalChrome.ApplyScrim`. Was 0.65 (Settings shipped 0.92): at 0.65 the gold menu title read through beside the card. Changed 2026-11-27. |
| Shadow | `shadowDeep` on modals, `cardShadow`/`shadowSoft` on cards |

The radius rule keys off the **short** side on purpose: cards laid out in a row share a short
side, so a 268x400 gem pack and the 268x428 "most popular" beside it stay visually paired.
Stadium shapes are exempt — the HUD player capsule (540x120 `rx 60`) and ghost pill buttons
are `rx = height / 2` by design, not cards.

**Never paint these with `panel_shell_card.png` / `panel_shell_modal.png`.** Both are 360x512
(aspect 0.70). Before 2026-08-03 every modal and most cards stretched one of them to a
different aspect — the results score card was drawn at 7.43, a **10.6x** warp. As of
2026-08-05 every board (including `17_chests.svg`) uses the vector recipe.
See `Documentation/DECISIONS.md`.

### 2.1 Button recipe (boards)

Primary CTAs on boards use the painted chrome shells (same assets as Unity):

```xml
<image xlink:href="assets/chrome/btn_shell_primary.png" href="assets/chrome/btn_shell_primary.png"
       x="0" y="0" width="W" height="H" preserveAspectRatio="none"/>
```

| Variant | Asset |
|---------|--------|
| Primary | `btn_shell_primary.png` |
| Success | `btn_shell_success.png` |
| Danger | `btn_shell_danger.png` |
| Gold | `btn_shell_gold.png` |
| Warning | `btn_shell_warning.png` |
| Secondary | hollow white stroke 3px (no shell) |
| Disabled | same shell as the idle variant, root group `opacity="0.4"` |

Cards and modals stay **vector** (§2.0). Only buttons use the enamel shells — those pills are authored to stretch; plate shells are not.

### 2.1 Labels

One rule for every pressable on every board — CTAs, chips, price pills, ghost/disabled plates.
Visual reference: section 03 in [`00_design_system.svg`](00_design_system.svg).

| Part | Rule |
|------|------|
| Label x | `W / 2` with `text-anchor="middle"` — centred on the **whole plate**. Never nudged right to make room for the icon. |
| Label y | `H / 2 + 0.36 × font-size` — optical centre for all-caps Inter (cap height ≈ 0.727em), not the box centre. |
| Label ink shadow | `btnLabelShadow` for light ink · `btnLabelShadowLight` for dark ink on gold/light plates (a black shadow on gold reads as dirt). |
| Icon x | left rail: `round(0.06 × W)`, clamped to 16-36 |
| Icon y | `(H - iconSize) / 2` |

**Two documented exceptions**, both because centring would collide with the icon:

- **Currency medallion pills** (the pattern below) — the value stays padded right of the
  medallion. Applies to the ≤120-wide dual-price pills on `13_roster.svg`.
- **Compound offer strips** — the rewarded-ad rows on `08`/`09`/`12` are banners with a
  divider and their own value chip, not a single icon+label button. Their label stays
  left-aligned beside the video glyph.

Where a plate carries a cost cluster *and* a verb (`14_archer_detail.svg` UPGRADE), the cost
cluster is compressed onto the left rail so the verb can still sit on the plate's true centre.

**Runtime equivalent:** the Unity recipe is [`specs/00_foundations.md`](specs/00_foundations.md)
§4A — icon left-anchored, label stretched across the full button rect with `Center` alignment
(not laid out after the icon), plus a TMP Underlay at the same offset as the SVG filter.

### 2.2 Boards carry screen text only

A screen board is a picture of the game, so every rendered `<text>` on it must be text a
player would actually see. Annotation goes in XML comments — they document the same thing and
never render. Stripped from all 19 screen boards on 2026-08-03:

| Removed | Was on |
|---|---|
| Board caption strip (`01 — MAIN MENU · 1920x1080 · ...`) | all 19 — now a `<!-- BOARD: ... -->` comment |
| Ghosts of elements hidden at runtime (dashed RESUME / SETTINGS slots, the disabled StatusText) | 04, 06 |
| Spec legends and swatches (round-colour states) | 07 |
| Audit exhibits (the two on-cooldown CLAIM treatments) | 12 |
| Formulas shown as UI (`ceil(64 min / 10) = 7 gems`, `Full 1 -> 10: 989 cards + 4,500 coins`) | 14, 17 |
| Designer rationale set in body copy ("Money buys gems only...", "Chests drop cards at random...") | 15, 17, 19 |
| Production notes inside real copy (`x2.10 · art pending` -> `x2.10`) | 16 |

**The line to draw:** onboarding and status copy a real game would print *stays*
("Win a match to earn a chest", "Cards drop from reward chests", "Daily deals refresh in
6h 12m"). Anything addressed to the team, not the player, goes.

[`00_design_system.svg`](00_design_system.svg) is exempt — it is a reference sheet, not a
screen, and its labels are its content.

**Board title and status** are not lost with the caption strip: the prototype shell
([`index.html`](index.html)) prints both in its header from `META`.

**Runtime shadow tiers** (uGUI has no native blur — approximate softness by layering):
- `shadowTight` — existing single offset copy, black @ 35%, offset (0, -4 to -6).
- `shadowAmbient` — NEW second copy behind `shadowTight`, black @ 18%, offset (0, -12 to -16),
  same shape sprite scaled up ~1.06-1.08x. Use together on cards/hero buttons for a "floating" feel.

**Frame-breaking pattern** — the ProfileBadge avatar and the currency medallions both overhang
their shell rather than sitting flush inside it. Applies to the avatar (left cap) and to the
level star (bottom-right of the avatar).

**Medallion icon pattern** — currency icon breaks the pill's frame: icon rendered at ~1.4-1.5x
the pill's content height, anchored so it overlaps the pill's left edge rather than sitting flush
inside. Pill content (value text) needs extra left padding (icon width + margin) to avoid overlap.

**Section banner** — boxy rounded-rect (`rounded_24`/`rounded_32`, NOT a slanted/trapezoid clip),
with an optional rounded pill "tab" inset on the right for a timer/callout.

**Rarity border tiers** — card border color by tier instead of one flat value:
- Common: white @ 30% (the default/current treatment)
- Rare: `#4DA3FF` @ 70%, with a soft outer glow (larger, lower-opacity duplicate of the border
  shape, blue-tinted)
- Epic: `#C77DFF` @ 70%, same glow treatment, purple-tinted

### 2.3 Royal-blue recipes (Phaser build, 2026-11-28)

| Element | Recipe |
|---|---|
| Screen | `menu_bg` shown as is, with **no overlay** (owner, 2026-11-28: the art must stay visible). The blue lives in the panels, tiles and cards |
| Panel / modal | `#2a63c4 → #1d4aa0`, 4 px white border at 0.9, 3 px `#6fb0ff` top highlight, soft shadow; modal title gold in a darker `#1b3f8f → #16306b` band |
| Inset (empty slots, claimed rows) | `#102552 → #16306b`, 2 px `#6fb0ff` at 0.35, no shadow |
| Shop tile | `#4f9bff → #2b6fd6`, 4 px white border, 12% gloss on the top half, green price button; orange "+n%" ribbon, red "2X VALUE" flag |
| Archer card | rarity gradient (common `#a9b8d6 → #5f6f93`, rare `#5aa6ff → #2462c9`, epic `#b878ff → #6a2fc4`, legendary `#ffc04a → #e0701a`), bust portrait filling the top, 96 px dark name strip, level badge top-right, progress pill or green UPGRADE pill; locked = greyscale + lock |
| Currency | gem and coin as separate dark pills, each with a green "+" that opens the Shop; the level is a star on the avatar button (no "LV" pill) |
| Tabs | raised: active `#6fb0ff → #2f78e0`, inactive `#1f4ea8 → #173d86` |
| Bottom nav | `#0e1a3d` bar; active tab a raised green block |

Code: `phaser-game/src/ui/paint.ts` bakes these into cached canvas textures (Phaser's gradient fill
doesn't work on rounded rects); widgets in `phaser-game/src/ui/widgets.ts`.
Spec: `docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md`.

---

## 3. Shared components

| Component | Size | Used on |
|-----------|------|---------|
| ProfileBadge | 414x88 (340x88 coin-only) | Main Menu / meta — **88 avatar circle with a 4px gold ring breaking the left cap, level star pinned to its bottom-right, then gem/coin blocks** on a rounded-rect shell (radius 26, `gPanel` + 4px `gGold`). Never the stadium `hud_shell_pill`, never the 1920 profile plate. **No "LV" text** — the number sits in the star. Reworked 2026-08-02: the old form was a 600-wide stadium pill reading `★ LV n`, which cost width and read as a different component from every button beside it. |
| RewardsStrip | 1040x88 | Victory, Defeat |
| Modal shell | 800x600 card + 92% dim | Settings, Error, Level Up, Login Rewards |
| Character card | 660x700 | Char Select, Lobby |
| DuelCard | 560x448 | Victory, Defeat — the Lobby character card (avatar well, name, tagline, SPEED/POWER rows at the same local geometry) plus a **win/lose state layer**: `gGold` 4px hairline + `winnerGlow` wash + trophy corner badge + gold WINNER ribbon, or `gPanelDeep` inset + white @18% hairline + art through `feColorMatrix saturate 0.12` + hollow DEFEATED ribbon. Added 2026-08-05 so the results screen states the outcome as a duel instead of a bare score line; the two boards are one geometry with the sides swapped. Geometry table in [`specs/08_results.md`](specs/08_results.md). **The loser ribbon is an outline, never a filled `gDanger` plate** — a solid red plate out-shouts the gold ribbon it is meant to lose to. Not to be confused with the existing `ResultCard` prefab, which is the FINAL SCORE plate. |
| Primary button | 640x140 / 500x120 | All screens |
| Icon button | 96x96 circle | Gear, Pause, Back |
| Entry card | 320x164 | Main Menu rails (ARCHERS · TOURS · CHESTS · SHOP) — **vector** plate (`gPanel` + `cardSheen` + 2px white @ 30%), 6px accent bar along the top, painted-art medallion on the left (glow r46 @ 15% · well r38 · ring 3px), title + status to its right, hairline, then a segmented meter with one segment per unit. Accent colour rides the bar/ring/meter, never the frame — four gold frames competed with the gold title. Rebuilt 2026-08-02; geometry table in [`specs/01_main_menu.md`](specs/01_main_menu.md). |

Visual reference: Section 04-05 in [`00_design_system.svg`](00_design_system.svg).

---

## 4. Background tiers

| Tier | Screens | Treatment |
|------|---------|-------------|
| Meta composite | 01, 02, 04 | `gBgVert` + mountains (menu-style) |
| Modal overlay | 03, 10, 11, 12 | `gBgVert` + black @ 92% dim |
| Gameplay | 05, 06, 07 | Sky/arena visible; HUD uses dark panels |
| Results mood | 08, 09 | Purple (win) / crimson (lose) radial |

---

## 5. Audit matrix

Re-scored 2026-08-05 after the vector chrome pass.
`Btn label` = the §2.1 rule (centred label + left-rail icon + `btnLabelShadow`).
`Vector` = no `panel_shell_*` on plates; cards/modals use the plate recipe. Buttons use `btn_shell_*`.
`n/a` under Badge/Btn means the board has no such chrome by design.

| Screen | SVG | Palette | Defs IDs | Shadow | Badge | Btn label | Vector | Pass |
|--------|-----|---------|----------|--------|-------|-----------|--------|------|
| 00_design_system | yes | yes | yes | yes | comp | yes | yes | yes |
| 01_main_menu | yes | yes | yes | yes | yes | yes | yes | yes |
| 02_character_select | yes | yes | yes | yes | yes | yes | yes | yes |
| 03_settings_modal | yes | yes | yes | yes | n/a | yes | yes | yes |
| 04_lobby | yes | yes | yes | yes | yes | yes | yes | yes |
| 05_game_hud | yes | yes | yes | yes | n/a | n/a | yes | yes |
| 06_pause_menu | yes | yes | yes | yes | n/a | yes | yes | yes |
| 07_round_transition | yes | yes | yes | yes | n/a | n/a | yes | yes |
| 08_results_victory | yes | yes | yes | yes | n/a | yes | yes | yes |
| 09_results_defeat | yes | yes | yes | yes | n/a | yes | yes | yes |
| 10_error_modal | yes | yes | yes | yes | n/a | yes | yes | yes |
| 11_level_up | yes | yes | yes | yes | n/a | yes | yes | yes |
| 12_login_rewards | yes | yes | yes | yes | n/a | yes | yes | yes |
| 13_roster | yes | yes | yes | yes | yes | yes | yes | yes |
| 14_archer_detail | yes | yes | yes | yes | yes | yes | yes | yes |
| 15_shop_daily_deals | yes | yes | yes | yes | yes | yes | yes | yes |
| 16_tour_select | yes | yes | yes | yes | coin | yes | yes | yes |
| 17_chests | yes | yes | yes | yes | yes | yes | yes | yes |
| 18_chest_open | yes | yes | yes | yes | n/a | yes | yes | yes |
| 19_gem_shop | yes | yes | yes | yes | yes | yes | yes | yes |

`coin` = documented coin-only ProfileBadge (340×88 with avatar), not the full gem+coin badge.

---

## 6. Cricket League comparison

| CL pattern | Stick Archer equivalent |
|------------|-------------------------|
| Gradient buttons with depth | `gPrimary` + highlight + `shadowSoft` |
| Gold selected card border | Character card gold stroke when selected |
| Currency always visible | ProfileBadge avatar + level star / coins / gems |
| Dark meta shell | `gBgVert` backgrounds |
| Post-match rewards row | RewardsStrip below score card |
| Modal overlays | Dim + gPanel card + top accent |

---

## 7. Validation

```bash
xmllint --noout designs/*.svg designs/icons/*.svg
```

All files must pass before Unity implementation begins.


## ModalChrome — header placement on the painted modal shell (2026-11-27)

`panel_shell_modal` is 9-sliced with a **72-unit** border; its gold inner line is ~34 units in
and the corners are a large curve. Close buttons and titles must sit **inside the corner
slice**, not against the raw card edge. `ModalChrome.PlaceHeader(card, close, title)` puts the
close disc's top-right corner 72 units in from the card's top-right and centres the title on
the same line. Use it for every modal that wears the shell (Settings and Daily Rewards do).

## Game-label type — Lilita One display face (2026-11-27)

> **Phaser build, 2026-11-28:** the display face is now Fredoka and buttons are drawn in code —
> see `Documentation/DECISIONS.md` "Fredoka and drawn buttons". The Unity notes below are history.

Casual-game screens (reference: Cricket League shop) use a rounded display face with a
sticker edge. Runtime type now has **two faces**:

| Face | Use | API |
|---|---|---|
| **Game label** — Lilita One, white face, `#0E1428` outline 0.28, hard drop shadow (underlay offset −0.9, softness 0) | Modal titles, button labels, header pills, reward amounts, section captions (tint the vertex colour, e.g. `Gold`) | `UIFontProvider.ApplyGameLabel(tmp)` |
| **Display plain** — Lilita One, no outline | Secondary copy on the same card: row labels, values, text links | `UIFontProvider.ApplyDisplayPlain(tmp, color)` |
| Inter (unchanged) | Body copy, subtitles, timers, HUD | `UIFontProvider.Apply(tmp, …)` |

Rules:
- The game-label look lives in **one shared material preset**
  (`TextMesh Pro/Resources/Fonts & Materials/LilitaOne SDF - Game Label.mat`, baked by
  *Tools → Design Sync → 0b – Bake Missing Fonts*). Never set `outlineWidth`/`outlineColor` on a
  Lilita label — `TMPSafe.SetOutline` ignores them for that reason.
- **Restyling a kit button label? Use `UIFontProvider.FreshButtonLabel(button)` first.** Kit
  button labels carry an Inter material instance from `CLChromePolish`; swapping their font in
  place rendered scrambled glyphs.
- Lime CTA: `btn_shell_lime` (`UIArtProvider.BtnLime`) — `btn_shell_success` hue-shifted
  emerald → lime, same 9-slice borders. Used for "collect"-type actions (Daily Rewards CLAIM).
- Rolled out on **Settings and Daily Rewards only** so far; other screens still use Inter.
