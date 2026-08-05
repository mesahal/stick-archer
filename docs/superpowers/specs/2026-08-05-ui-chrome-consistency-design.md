# UI Chrome Consistency Pass — Design Spec

**Date:** 2026-08-05  
**Status:** Approved for planning  
**Scope:** SVG + HTML design boards only (source of truth). Unity runtime follows in a later pass.  
**Approach:** Recipe-first full chrome sweep (cards, modals, buttons, ProfileBadge, dim, ghost/disabled).

---

## 1. Problem

`designs/DESIGN_CONSISTENCY.md` documents one plate recipe and one button-label rule, and its audit matrix claims every board passes. A static read of the boards shows otherwise:

- `17_chests.svg` still paints `panel_shell_modal.png` on slot cards (an intentional exception in `Documentation/DECISIONS.md` that now conflicts with the “one recipe” goal).
- `19_gem_shop.svg` and `13_roster.svg` use weak card borders (`white@10%`, 2px) and skip `cardSheen` + the inset hairline.
- Gem-shop price CTAs mix ghost outline pills and stretched `btn_shell_*.png` on the same row.
- Most screens still draw primary CTAs with `assets/chrome/btn_shell_*.png` + `preserveAspectRatio="none"`.
- ProfileBadge drifts: full 414×88 avatar badge on some boards, currency-only 480×88 / 300×88 / 480×72 variants elsewhere; `00_design_system.svg` still shows the stale 480×72 form.
- Modal / overlay dims vary (`0.60`, `0.65`, `0.68`).
- Stale XML comments still say “painted panel_shell_modal” on boards that are already vector.
- The reference sheet’s own card sample and premium checklist still describe the old “stroke 8–12%” language.

SVG/HTML are the source of truth for Unity. Leaving them inconsistent means every later implementation pass re-litigates chrome.

---

## 2. Goals

1. One vector recipe for every raised card and every modal on every board.
2. One vector recipe for every pressable CTA (no painted `btn_shell_*.png` on boards).
3. One ProfileBadge geometry (full or documented coin-only variant).
4. One dim opacity: `#000000` @ `0.65`.
5. `00_design_system.svg` and `DESIGN_CONSISTENCY.md` describe what the boards actually show.
6. `index.html` keeps working (hotspot footprints unchanged unless a plate size must change — avoid that).
7. All SVGs remain well-formed (`xmllint --noout`).

**Non-goals:** Unity prefab/C# updates, Play-mode verification of runtime UI, gameplay HUD art redesign, changing screen layouts or hotspot coordinates for content reasons.

---

## 3. Canonical recipes

### 3.1 Shared `<defs>`

Every screen board keeps the standard defs block from `DESIGN_CONSISTENCY.md` §2 (exact IDs):  
`gPrimary`, `gSuccess`, `gDanger`, `gGold`, `goldTitle`, `gPanel`, `gPanelDeep`, `cardSheen`, `gBgVert`, `hpFull`, `hpLow`, `shadowSoft`, `shadowDeep`, `btnLabelShadow`, `btnLabelShadowLight`.  
Screen-specific gradients may follow with unique IDs.

### 3.2 Card plate

```xml
<rect width="W" height="H" rx="R" fill="url(#gPanel)"/>
<rect width="W" height="H" rx="R" fill="url(#cardSheen)"/>
<rect x="1.5" y="1.5" width="W-3" height="H-3" rx="R-1.5" fill="none"
      stroke="rgba(255,255,255,0.30)" stroke-width="3"/>
```

| Token | Value |
|-------|--------|
| Active fill | `url(#gPanel)` |
| Locked / empty / recessed | `url(#gPanelDeep)` |
| Radius R | short side ≤ 320 → `rx 24`; above → `rx 32` |
| Hairline | white @ 30%, 3px inset; rarity/state colour (`gGold`, rare, epic) *replaces* it |
| Shadow | `shadowSoft` or `shadowDeep` on floating cards |

Stadium HUD capsules and ghost pills remain `rx = height/2` (not cards).

**Never** paint plates with `panel_shell_card.png` / `panel_shell_modal.png` on boards — including `17_chests.svg`.

### 3.3 Modal

Card recipe plus:

- Full-screen dim: `#000000` opacity `0.65`
- 6px gold top accent (`url(#gGold)`), clipped to the plate
- Outer group uses `filter="url(#shadowDeep)"`
- Typical shell sizes stay as today (e.g. Settings / Error ~800×600-class; Pause 680×720) — no re-layout

### 3.4 Buttons (vector only)

Remove all `assets/chrome/btn_shell_*.png` references from screen boards. Draw:

1. Fill rect: `url(#gPrimary|gSuccess|gDanger|gGold)` or Neutral `#737380` for disabled  
2. Top highlight strip: white @ **40%**, height ≈ `0.33 × H`, same `rx` as the plate (clipped or inset)  
3. Border: white @ 30–35%, 2px (gold plates may rely on the gold fill; dark ink uses `btnLabelShadowLight`)  
4. Optional icon on the left rail: `x = clamp(round(0.06×W), 16, 36)`, vertically centred  
5. Label: `x = W/2`, `text-anchor="middle"`, `y = H/2 + 0.36×font-size`, ink shadow filter per plate

| Variant | Fill | Label |
|---------|------|--------|
| Primary | `gPrimary` | white + `btnLabelShadow` |
| Success | `gSuccess` | white + `btnLabelShadow` |
| Danger | `gDanger` | white + `btnLabelShadow` |
| Gold | `gGold` | `#141A29` + `btnLabelShadowLight` |
| Secondary | hollow, white stroke 3px, no fill gradient | white + `btnLabelShadow` |
| Disabled | Neutral `#737380` @ opacity 0.4 on the group | white + `btnLabelShadow` |

**Documented exceptions (unchanged):**

- Currency medallion pills (≤120-wide dual-price on roster) — value padded right of medallion  
- Compound offer strips on results / login rewards — banner + divider + value chip, left-aligned label beside video glyph  
- Cost cluster + verb on archer detail UPGRADE — cost on left rail, verb on plate centre  

Icon *content* PNGs (`gem.png`, `coin.png`, `play.png`, etc.) stay. Only chrome shells leave the boards.

### 3.5 ProfileBadge

| Variant | Size | When |
|---------|------|------|
| Full | 414×88 | Meta screens that show level + gems + coins |
| Coin-only | 340×88 | When gems are omitted by design |

Geometry (match `01_main_menu.svg`):

- Shell: rounded rect `rx 26`, `gPanel` fill, 4px `gGold` stroke  
- Avatar: 88 circle breaking the left cap, 4px gold ring  
- Level star pinned bottom-right of avatar; **number only** (no “LV” text)  
- Gem / coin icons + values to the right  

Replace: currency-only 480×88 bars without avatar (`15`, `17`), thin 480×72 glass bars (`13`, design-system sample), undersized 300×88 (`19`).

### 3.6 Dim

Every modal / full-screen dim overlay uses `opacity="0.65"` on `#000000` (or equivalent black). Fix `17` (`0.6`) and `19` (`0.68`).

---

## 4. Board application plan

Layout positions and hotspot footprints stay put so `index.html` links keep lining up.

| Priority | Boards | Work |
|----------|--------|------|
| P0 | `00_design_system`, `17_chests`, `19_gem_shop`, `13_roster` | Update reference sheet; convert chest slots to vector plates; rebuild gem packs + roster cards; unify CTAs |
| P1 | `01`, `02`, `03`, `04`, `06`, `08`, `09`, `10`, `11`, `12`, `14`, `15`, `16`, `18` | Replace every `btn_shell_*.png` with vector buttons; scrub stale painted-shell comments |
| P2 | Badge / dim on `13`, `15`, `17`, `19` (and any other drift found) | Full ProfileBadge or documented coin-only; dim → 0.65 |
| Light | `05_game_hud`, `07_round_transition` | No card/modal CTA rewrite unless something is clearly off-recipe; leave gameplay chrome as-is |

**Per chrome type**

- Cards missing sheen/hairline → full plate recipe; existing rarity colours replace the hairline  
- Modals already vector → verify dim / gold accent / `shadowDeep` only  
- Ghost / disabled → secondary hollow or Neutral@0.4 — no one-off white@12% pills unless they *are* the secondary outline  
- Comments → describe the vector recipe, not the old painted kit  

---

## 5. Docs contract (same change)

| File | Update |
|------|--------|
| `designs/00_design_system.svg` | Card sample, button highlight @40%, ProfileBadge 414×88, checklist text, missing defs |
| `designs/DESIGN_CONSISTENCY.md` | Buttons are vector-only on boards; audit matrix re-scored; keep ProfileBadge sizes |
| `Documentation/DECISIONS.md` | Reverse `17_chests` painted-shell exception; record that boards no longer use `btn_shell_*.png` (Unity may still 9-slice them until a later pass) |
| `designs/specs/NN_*.md` | Only if a board’s *visible* chrome meaningfully changes |
| `designs/index.html` | No nav/hotspot changes unless a footprint must move; keep §2.1 button CSS rule |

`Documentation/PROJECT_DOCUMENTATION.md` §3 is unchanged unless this pass ships a new player-facing feature (it does not).

---

## 6. Validation

```bash
xmllint --noout designs/*.svg designs/icons/*.svg
```

Grep gates after the pass:

- Zero `btn_shell_` and `panel_shell_` in `designs/[0-9]*.svg` and `designs/00_design_system.svg`  
- Dim overlays use `0.65`  
- Raised card plates that use `gPanel` / `gPanelDeep` also include `cardSheen` (except documented non-card stadium chrome)

Manual: open `designs/index.html`, spot-check P0 boards (design system, chests, gem shop, roster) plus one modal and one results board.

---

## 7. Done criteria

- [ ] Reference sheet shows current recipes  
- [ ] All boards + icons pass `xmllint`  
- [ ] No painted plate/button shells on boards  
- [ ] ProfileBadge / dim / ghost CTA patterns match the guide  
- [ ] Audit matrix in `DESIGN_CONSISTENCY.md` reflects reality  
- [ ] Prototype shell still navigates; P0 boards look consistent  

**Not claiming done:** Unity runtime matching the new SoT.

---

## 8. Risks / notes

- Converting enamel PNG buttons to vector gradients will change look slightly vs current boards; that is intentional so SVG matches the design-system button section.  
- Hotspot boxes in `index.html` are percentage-based on plate footprints — keep W×H and translate origins stable.  
- Icon PNGs under `designs/assets/` remain; only chrome shells are removed from markup.  
- Unity may keep using painted shells until a separate implementation pass; DECISIONS will say SVG is ahead of runtime on purpose for this change.
