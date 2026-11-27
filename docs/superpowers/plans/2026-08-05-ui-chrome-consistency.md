# UI Chrome Consistency Pass — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every SVG board (and the prototype HTML shell) use one vector recipe for cards, modals, buttons, ProfileBadge, and dim overlays so designs are a consistent source of truth.

**Architecture:** Recipe-first. Lock canonical markup in `00_design_system.svg` + `DESIGN_CONSISTENCY.md`, then rewrite each board’s chrome in place without moving layout footprints (so `index.html` hotspots stay valid). No Unity/C# work in this plan.

**Tech Stack:** SVG (1920×1080 boards), HTML/CSS prototype shell (`designs/index.html`), `xmllint` for well-formedness. No automated UI test suite — verification is xmllint + grep gates + visual spot-check in the prototype.

## Global Constraints

- Spec: [`docs/superpowers/specs/2026-08-05-ui-chrome-consistency-design.md`](../specs/2026-08-05-ui-chrome-consistency-design.md)
- SVG/HTML only — do not modify Unity prefabs, C#, or Play-mode runtime in this plan
- Keep plate W×H and `translate(x,y)` origins stable (hotspot footprints)
- Icon content PNGs stay (`gem.png`, `coin.png`, etc.); remove only `btn_shell_*.png` and `panel_shell_*.png` from board markup
- Dim overlays must be `#000000` @ `0.65`
- Buttons: vector fill + white@40% highlight + white@30–35% 2px border + §2.1 label rule
- Cards: `gPanel`/`gPanelDeep` + `cardSheen` + inset hairline (or rarity stroke replacing hairline)
- Do not commit unless the user explicitly asks (repo rule)

### Canonical snippets (copy into boards)

**Vector primary pill** (example 400×128 — scale W/H/rx/label y per instance; `rx = H/2`):

```xml
<rect width="400" height="128" rx="64" fill="url(#gPrimary)"/>
<rect x="2" y="2" width="396" height="42" rx="62" fill="rgba(255,255,255,0.40)"/>
<rect x="1" y="1" width="398" height="126" rx="63" fill="none"
      stroke="rgba(255,255,255,0.32)" stroke-width="2"/>
<!-- optional icon at x=clamp(round(0.06*W),16,36) -->
<text x="200" y="82" text-anchor="middle" font-size="44" font-weight="800"
      fill="#FFFFFF" letter-spacing="3" filter="url(#btnLabelShadow)">PLAY</text>
```

**Vector gold pill** — same geometry; fill `url(#gGold)`; label `#141A29` + `btnLabelShadowLight`.

**Vector success / danger** — fill `url(#gSuccess)` / `url(#gDanger)`; white label + `btnLabelShadow`.

**Secondary / ghost** (hollow):

```xml
<rect width="W" height="H" rx="H/2" fill="none" stroke="#FFFFFF" stroke-width="3"/>
```

**Disabled** — wrap Neutral plate in `opacity="0.4"` with fill `#737380`, or use Neutral fill on the rect.

**Card plate** (active):

```xml
<rect width="W" height="H" rx="R" fill="url(#gPanel)"/>
<rect width="W" height="H" rx="R" fill="url(#cardSheen)"/>
<rect x="1.5" y="1.5" width="W-3" height="H-3" rx="R-1.5" fill="none"
      stroke="rgba(255,255,255,0.30)" stroke-width="3"/>
```

**ProfileBadge full** — copy the group from `designs/01_main_menu.svg` lines ~140–152 (`translate` as needed; requires `avaClip` in defs).

**Label y formula:** `H/2 + 0.36 × font-size` (e.g. H=128, font=44 → y ≈ 80).

---

### Task 1: Lock the reference sheet + consistency guide

**Files:**
- Modify: `designs/00_design_system.svg`
- Modify: `designs/DESIGN_CONSISTENCY.md`

**Interfaces:**
- Consumes: recipes in spec §3
- Produces: canonical visual samples every later task copies

- [ ] **Step 1: Ensure standard defs exist in `00_design_system.svg`**

In `<defs>`, add if missing (exact IDs from `DESIGN_CONSISTENCY.md` §2):

```xml
<linearGradient id="gPanelDeep" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#1A1F33"/>
  <stop offset="100%" stop-color="#0E1220"/>
</linearGradient>
<linearGradient id="cardSheen" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.13"/>
  <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.02"/>
  <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
</linearGradient>
```

- [ ] **Step 2: Rewrite the Card / Panel sample (section 04)**

Replace the sample that uses `stroke="rgba(255,255,255,0.06)" stroke-width="1"` with the full card plate recipe (320×220, `rx="24"`) + sheen + inset hairline.

- [ ] **Step 3: Bump button highlight to 40%**

In section 03 PRIMARY Idle, change the highlight rect from `rgba(255,255,255,0.15)` to `rgba(255,255,255,0.40)`. Keep the §2.1 label rule comment.

- [ ] **Step 4: Replace ProfileBadge 480×72 sample with 414×88**

Remove the “ProfileBadge 480x72” glass bar. Insert a titled sample “ProfileBadge 414x88” using the main-menu geometry (shell + avatar ring + star + gem/coin). If `avaClip` / avatar PNG paths are awkward on the reference sheet, a vector stand-in circle is fine as long as sizes match.

- [ ] **Step 5: Fix premium checklist copy**

Change the line that says `card stroke 8-12%` to point at the plate recipe (`gPanel` + `cardSheen` + white@30% 3px hairline).

- [ ] **Step 6: Update `DESIGN_CONSISTENCY.md` button language**

In §2 / premium rules / any note that treats painted `btn_shell_*.png` as acceptable on boards, state: **boards draw vector buttons only**; Unity may still 9-slice shells until a later pass. Keep §2.1 label rule. Leave the audit matrix for Task 8 (re-score after boards change).

- [ ] **Step 7: Validate**

Run: `xmllint --noout designs/00_design_system.svg`  
Expected: no output, exit 0.

---

### Task 2: P0 — `17_chests.svg`

**Files:**
- Modify: `designs/17_chests.svg`

**Interfaces:**
- Consumes: card plate + vector button snippets from Task 1 / Global Constraints
- Produces: first board with zero painted shells

- [ ] **Step 1: Add missing defs**

Ensure `cardSheen` exists in `<defs>` (file already has `gPanelDeep`).

- [ ] **Step 2: Fix dim**

Change the full-screen darken from `opacity="0.6"` to `opacity="0.65"` on `#0A0E1C` or switch to `#000000` @ `0.65` to match other modals/overlays.

- [ ] **Step 3: Replace ProfileBadge**

Replace the currency-only `480×88` bar at `translate(1400,40)` with the full 414×88 ProfileBadge from main menu (adjust translate so the right edge stays near 1880 — e.g. `translate(1466,40)` for a 414-wide badge: 1466+414=1880). Keep values `65` / `8,420` / level `12`. Add `avaClip` if missing.

- [ ] **Step 4: Convert three painted slot plates to vector**

For slots at `translate(110|550|990,230)`, replace:

```xml
<image ... panel_shell_modal.png ... width="400" height="560" .../>
```

with:

```xml
<rect width="400" height="560" rx="32" fill="url(#gPanel)"/>
<rect width="400" height="560" rx="32" fill="url(#cardSheen)"/>
```

Keep the existing rarity/state stroke rects (`gGold` / `gSuccess` / none for queued). Empty slot already uses `gPanelDeep` — add `cardSheen` optionally; keep dashed empty treatment.

- [ ] **Step 5: Convert SKIP / OPEN buttons to vector**

Replace `btn_shell_primary` (300×72) and `btn_shell_success` (300×80) with vector pills (primary / success). Keep gem icon + “SKIP 7” / “OPEN” labels centred on the plate. Free-skip green outline strip may stay as a compound offer-style control (success stroke), or become secondary hollow — prefer keeping the green stroke treatment since it is an ad strip, not a primary CTA.

- [ ] **Step 6: Disabled START UNLOCK**

Replace white@10% ghost with Neutral disabled recipe (`#737380` group @ 0.4) or secondary hollow @ 0.4 — not a random fill-opacity pill.

- [ ] **Step 7: Validate**

```bash
xmllint --noout designs/17_chests.svg
rg -n 'btn_shell_|panel_shell_' designs/17_chests.svg || true
```

Expected: xmllint OK; no matches for shell PNGs.

---

### Task 3: P0 — `19_gem_shop.svg`

**Files:**
- Modify: `designs/19_gem_shop.svg`

**Interfaces:**
- Consumes: card plate + vector button + ProfileBadge snippets
- Produces: consistent gem pack row

- [ ] **Step 1: Fix dim**

Change `opacity="0.68"` to `opacity="0.65"` on the overlay rect.

- [ ] **Step 2: Replace undersized badge**

Replace `300×88` currency bar with full ProfileBadge 414×88 (or coin+gem full badge). Keep `avaClip` / icons consistent with main menu.

- [ ] **Step 3: Rebuild six pack cards**

For each pack (268×400 or 268×428 MOST POPULAR):

1. Use plate recipe with `rx="24"` (short side 268 ≤ 320)
2. Default packs: white@30% 3px inset hairline (not stroke on outer rect @10% 2px)
3. Bag / Crate / Vault: rarity stroke *replaces* hairline (`rRare` / soft blue / `rEpic`) as today
4. MOST POPULAR: gold stroke replaces hairline; keep tab
5. Add `cardSheen` on every pack
6. Keep content positions (title, gem art, amounts, +% MORE chips)

- [ ] **Step 4: Unify all six price CTAs to vector**

Every `$x.xx` button becomes a vector primary (or gold for MOST POPULAR). Remove ghost white@12% pills and any remaining `btn_shell_*`. Size stays 200×64, `rx="32"`.

- [ ] **Step 5: Convert offer strip buy buttons**

Top offer cards’ gold/primary buy pills that still use `btn_shell_*` → vector gold/primary. Keep W×H.

- [ ] **Step 6: Validate**

```bash
xmllint --noout designs/19_gem_shop.svg
rg -n 'btn_shell_|panel_shell_|0\.68|rgba\(255,255,255,0\.10\)' designs/19_gem_shop.svg || true
```

Expected: xmllint OK; no shell PNGs; no 0.68 dim; no weak 0.10 card strokes on pack plates (decorative inner lines elsewhere OK if clearly not the plate border).

---

### Task 4: P0 — `13_roster.svg`

**Files:**
- Modify: `designs/13_roster.svg`

**Interfaces:**
- Consumes: card plate + vector button + ProfileBadge
- Produces: roster cards on the shared recipe

- [ ] **Step 1: Replace glass ProfileBadge**

Replace the 480×72 translucent bar at top-right with full ProfileBadge 414×88 (match main menu values).

- [ ] **Step 2: Fix owned/locked card plates**

For each 520×360 archer card:

- Owned active: `gPanel` + `cardSheen` + inset white@30% 3px (`rx="32"`)
- Locked: `gPanelDeep` + `cardSheen` + rarity stroke replacing hairline
- Remove single-rect `stroke="rgba(255,255,255,0.10)" stroke-width="2"` plate borders

Keep portrait / bars / CTA positions.

- [ ] **Step 3: CTA buttons**

- `UPGRADE` on `gPrimary` flat rect → full vector primary pill (252×48, `rx="24"`) with highlight + border + label shadow (already has shadow)
- `EQUIP` ghost white@10% → secondary hollow (white stroke 3px) OR primary outline — prefer secondary hollow for non-primary action
- Locked unlock CTAs: vector gold or primary per existing cost language; keep medallion price exceptions for ≤120-wide dual-price pills

- [ ] **Step 4: Validate**

```bash
xmllint --noout designs/13_roster.svg
rg -n 'btn_shell_|panel_shell_|rgba\(255,255,255,0\.10\)' designs/13_roster.svg || true
```

Expected: xmllint OK; no shells; plate borders not using 0.10/2px recipe.

---

### Task 5: P1 — Meta screens button conversion

**Files:**
- Modify: `designs/01_main_menu.svg`
- Modify: `designs/02_character_select.svg`
- Modify: `designs/04_lobby.svg`
- Modify: `designs/14_archer_detail.svg`
- Modify: `designs/15_shop_daily_deals.svg`
- Modify: `designs/16_tour_select.svg`

**Interfaces:**
- Consumes: vector button snippet; card recipe already OK on many of these
- Produces: meta funnel free of `btn_shell_*`

- [ ] **Step 1: `01_main_menu.svg`**

- PLAY 400×128 `btn_shell_primary` → vector primary  
- FREE COINS 268×64 `btn_shell_gold` → vector gold (keep chest icon left rail; label centred)  
- Rail entry cards already vector — leave footprint; only fix if hairline/sheen missing  
- Scrub comments that only describe old painted shells if misleading

- [ ] **Step 2: `02_character_select.svg`**

- CONFIRM / continue CTA `btn_shell_primary` → vector primary  
- Subcards using weak `stroke@14%` → plate recipe or rarity stroke  
- Scrub stale painted-shell header comments

- [ ] **Step 3: `04_lobby.svg`**

- CANCEL `btn_shell_danger` → vector danger  
- Verify player cards already use plate recipe; fix if flat  
- Scrub comments

- [ ] **Step 4: `14_archer_detail.svg`**

- UPGRADE `btn_shell_primary` 500×100 → vector primary; keep cost cluster on left rail, verb centred  
- Secondary hollow actions (if any) stay hollow  
- Ensure hero/stat card uses plate recipe

- [ ] **Step 5: `15_shop_daily_deals.svg`**

- Price CTAs `btn_shell_primary` / `btn_shell_gold` → vector  
- SOLD OUT → disabled Neutral@0.4  
- Currency bar 480×88 → full ProfileBadge 414×88  
- Deal cards already have sheen/hairline — leave sizes

- [ ] **Step 6: `16_tour_select.svg`**

- SELECT / PLAY CTA `btn_shell_primary` → vector primary  
- Tour cards: add sheen + proper hairline where only weak stroke exists (keep image thumbs)  
- Coin-only badge already has avatar — verify size matches 340×88 coin-only or leave if already correct geometry

- [ ] **Step 7: Validate batch**

```bash
xmllint --noout designs/01_main_menu.svg designs/02_character_select.svg designs/04_lobby.svg \
  designs/14_archer_detail.svg designs/15_shop_daily_deals.svg designs/16_tour_select.svg
rg -n 'btn_shell_|panel_shell_' designs/01_main_menu.svg designs/02_character_select.svg \
  designs/04_lobby.svg designs/14_archer_detail.svg designs/15_shop_daily_deals.svg designs/16_tour_select.svg || true
```

Expected: all xmllint OK; no shell PNG matches.

---

### Task 6: P1 — Modals + results + chest open

**Files:**
- Modify: `designs/03_settings_modal.svg`
- Modify: `designs/06_pause_menu.svg`
- Modify: `designs/08_results_victory.svg`
- Modify: `designs/09_results_defeat.svg`
- Modify: `designs/10_error_modal.svg`
- Modify: `designs/11_level_up.svg`
- Modify: `designs/12_login_rewards.svg`
- Modify: `designs/18_chest_open.svg`

**Interfaces:**
- Consumes: vector buttons; modals already mostly on plate recipe
- Produces: overlay funnel free of `btn_shell_*`

- [ ] **Step 1: Settings (`03`)**

- Adventurer/Soldier chips and RESET `btn_shell_*` → vector gold/primary/danger as appropriate  
- Selected chip = gold fill; unselected = primary or secondary hollow (selection must be visible)  
- Modal plate: verify dim 0.65, gold accent, sheen, hairline  
- Rewrite header comments to say vector modal recipe

- [ ] **Step 2: Pause (`06`)**

- QUIT `btn_shell_danger` → vector danger  
- Comments: vector modal, not painted shell

- [ ] **Step 3: Results (`08`, `09`)**

- REMATCH success + MENU primary → vector  
- Rewarded-ad compound strips: keep exception (left-aligned label)  
- Score/rewards cards: verify sheen + hairline (already present on victory)  
- Scrub painted-shell comments

- [ ] **Step 4: Error / Level Up / Login Rewards (`10`, `11`, `12`)**

- All `btn_shell_*` → vector (gold RETRY keeps dark ink)  
- CLAIM success buttons → vector success  
- Verify dim 0.65 + modal recipe  
- Scrub comments

- [ ] **Step 5: Chest open (`18`)**

- CONTINUE / primary CTA → vector primary  
- Loot cards: verify plate recipe  
- Dim 0.65 already — confirm

- [ ] **Step 6: Validate batch**

```bash
xmllint --noout designs/03_settings_modal.svg designs/06_pause_menu.svg \
  designs/08_results_victory.svg designs/09_results_defeat.svg \
  designs/10_error_modal.svg designs/11_level_up.svg \
  designs/12_login_rewards.svg designs/18_chest_open.svg
rg -n 'btn_shell_|panel_shell_' designs/03_settings_modal.svg designs/06_pause_menu.svg \
  designs/08_results_victory.svg designs/09_results_defeat.svg \
  designs/10_error_modal.svg designs/11_level_up.svg \
  designs/12_login_rewards.svg designs/18_chest_open.svg || true
```

Expected: xmllint OK; no shell matches.

---

### Task 7: Light pass — HUD / round + `index.html`

**Files:**
- Modify: `designs/05_game_hud.svg` (only if off-recipe chrome found)
- Modify: `designs/07_round_transition.svg` (only if needed)
- Modify: `designs/index.html` (only if CSS/comments contradict §2.1)

**Interfaces:**
- Consumes: nothing new
- Produces: confirmation gameplay boards don’t reintroduce shell PNGs

- [ ] **Step 1: Grep HUD / round for shells**

```bash
rg -n 'btn_shell_|panel_shell_' designs/05_game_hud.svg designs/07_round_transition.svg || true
```

If none, skip edits. If any, convert with vector recipes without moving HUD footprints.

- [ ] **Step 2: Confirm `index.html` button CSS**

Keep icon-left / label-centre rules (already present). Do not change hotspot coordinates unless a Task 2–6 plate size was forced to change (should not happen).

- [ ] **Step 3: Spot-check META map**

Ensure every board id in the aside still matches an SVG filename. No status-dot policy change required.

---

### Task 8: Docs + global gates

**Files:**
- Modify: `Documentation/DECISIONS.md`
- Modify: `designs/DESIGN_CONSISTENCY.md` (audit matrix)
- Touch specs under `designs/specs/` only if a board’s visible chrome description is now wrong

**Interfaces:**
- Consumes: completed board state from Tasks 1–7
- Produces: docs that match the SoT

- [ ] **Step 1: Update DECISIONS**

Newest-first entry:

1. Reverse the “`17_chests` keeps painted `panel_shell_modal`” exception — all boards use the vector plate recipe.  
2. Record: design boards no longer reference `btn_shell_*.png`; Unity may still 9-slice those assets until a separate runtime pass. SVG is intentionally ahead of runtime.

- [ ] **Step 2: Re-score audit matrix**

In `DESIGN_CONSISTENCY.md` §5, update columns honestly after the pass. Boards that meet palette/defs/shadow/badge/btn-label recipes get `yes`. Do not leave a blanket pass if a Light board was skipped for a known reason — note `n/a` or partial.

- [ ] **Step 3: Global grep + xmllint**

```bash
xmllint --noout designs/*.svg designs/icons/*.svg
rg -n 'btn_shell_|panel_shell_' designs/[0-9]*.svg designs/00_design_system.svg || true
rg -n 'opacity="0\.6"|opacity="0\.68"|opacity="0\.70"|opacity="0\.72"' designs/[0-9]*.svg || true
```

Expected:

- xmllint: all OK  
- shell PNG: zero matches on boards  
- dim: no 0.60 / 0.68 / 0.70 / 0.72 on full-screen dims (ignore unrelated opacities on icons/art)

- [ ] **Step 4: Manual prototype check**

Open `designs/index.html` in a browser. Spot-check: Design System, Chests, Gem Shop, Roster, Settings, Results Victory. Confirm cards/modals/buttons look like one family and hotspots still highlight the right plates.

- [ ] **Step 5: Stop for user review**

Summarize files changed. Do not commit unless asked.

---

## Spec coverage checklist

| Spec requirement | Task |
|------------------|------|
| Canonical defs + design system samples | 1 |
| Card plate recipe on boards | 2, 3, 4, 5 |
| Modal dim/accent/shadow | 2, 6 |
| Vector buttons, no `btn_shell_*` | 2–6 |
| ProfileBadge 414×88 / coin-only | 2, 3, 4, 5 |
| Dim 0.65 | 2, 3, 6, 8 |
| Reverse `17_chests` exception | 2, 8 |
| `index.html` intact | 7 |
| Audit matrix + DECISIONS | 8 |
| xmllint + grep gates | each task + 8 |
| Unity out of scope | Global Constraints |

## Self-review notes

- No Unity tasks (matches non-goals).  
- TDD adapted to xmllint/grep — project has no UI test framework.  
- Button/card snippets are inlined in Global Constraints so tasks can be read out of order.  
- Commits are user-gated per repo rule (overrides writing-plans “frequent commits” default).
