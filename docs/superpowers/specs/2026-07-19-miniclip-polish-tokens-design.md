# Miniclip-Tier Visual Polish — Design System Update

**Date:** 2026-07-19
**Status:** Approved (via visual-companion mockups)

## Problem

Comparing our screens against Miniclip Cricket League reference screenshots showed our UI reads
as "flat sticker" rather than "premium toy": subtle 2-stop gradients, near-invisible borders
(8-12% white), tight small shadows, currency icons flush inside pills, plain-text section headers,
small inline button icons, and uniform card borders regardless of content. None of this needs new
infrastructure — `designs/DESIGN_CONSISTENCY.md` and `UIPrefabKitBuilder.cs` already define the
gradient/card/button recipes; the *values* just need to move from "subtle" to "toy-like bold,"
plus two genuinely new shape primitives (medallion icon, boxy banner) are needed.

## Approved changes (validated via visual-companion mockups, this session)

### 1. Button gradient/bevel — "Option A: moderate boost"
- 3-stop gradient (bright top ~40% lighter, mid at true color, dark bottom ~25% darker) instead
  of today's 2-stop gradient.
- Border: solid white @ 30-35% opacity, 2px, instead of today's 15% highlight overlay only.
- Shadow: offset "step" shadow (a solid-color shadow a few px down matching a darker shade of the
  button's own color) + a soft blur shadow underneath, instead of today's single soft shadow.
- Applies to: `BuildGradientButton` / `BuildInlineGradientButton` in `UIPrefabKitBuilder.cs`, and
  the equivalent runtime builders in `DifficultySelect.cs` / `RuntimeSettings.cs` /
  `SettingsPanel.cs`.

### 2. Card border/shadow — matching "Option A" boost
- Border: white @ ~30% opacity, 2px (was 8-12%).
- Shadow: bigger blur + offset (~14-24px blur, vs today's 6px `shadowSoft`), so cards read as
  floating rather than flush with the background.
- A thin horizontal highlight gradient across the top edge (subtle, not a hard line).
- Applies to: `BuildCharacterCard`, `BuildResultCard`, `BuildRewardsStrip`, `BuildPanelCard`,
  and the Modal shell recipe.

### 3. Currency medallion — icon breaks the pill frame
- Coin/gem icon rendered at ~1.5x the pill's content height, positioned so it visually overlaps
  the pill's left edge (partially outside, partially inside) rather than sitting flush inside.
- Uses the existing real icon assets (`UI/Icons/coin`, `UI/Icons/gem` via `UIArtProvider`), not
  placeholder shapes.
- **Layout fix required** (flagged during mockup review): the pill's text needs enough left
  padding to clear the larger medallion — use ~64px left padding (medallion diameter + margin),
  not the ~44px that caused text/icon overlap in the first mockup pass.
- Applies to: `ProfileBadge` (main menu, character select, lobby), `BuildCurrencyBlock`,
  `RewardPill` (Daily Rewards), any other coin/gem display.

### 4. Boxy banner + tab — new shape primitive
- Straight rounded-rect (not slanted/trapezoid), border-radius ~18px, with an optional rounded
  "tab" pill inset on the right edge for a timer/callout (e.g. "2h 09m").
- New shared builder method, e.g. `BuildSectionBanner(string title, string tabText = null)`,
  usable for section headers (AUDIO/CONTROLS in Settings) and event-style banners (Daily Deals).
- A companion "special/event card" recipe (crest icon + title pill + stat rows on a boxy rounded
  card) for one-off promotional content — lower priority since we have no tour/event feature yet,
  but the shape recipe should exist for when Progression/LiveOps work reaches that stage.

### 5. Outlined + shadowed titles over art backgrounds
- For any TMP title/header sitting on a gradient/art background (not a flat solid card), add an
  outline (dark, ~0.15-0.2 face dilate/outline width) and a drop shadow, instead of flat color
  fill only.
- Applies to: screen titles that sit directly over background art — Main Menu title (already
  close via vertex gradient, just needs the outline treatment made consistent), Lobby title,
  Result screen titles (already have this — use as the reference recipe).

### 6. Primary CTA buttons — bigger, icon bleeds off the edge
- The main menu's two primary CTAs (`PLAY ONLINE`, `VS COMPUTER`) get a larger footprint and
  their icon rendered oversized, overlapping the button's edge (like the medallion trick),
  instead of a small inline glyph next to the label.
- This is specifically for *primary/hero* actions, not every button — secondary/icon buttons
  keep their current inline-icon treatment.

### 7. Rarity-style color-coded card borders
- Card border color varies by "tier" instead of one flat white-translucent border for everything:
  e.g. Common = white @ 30%, Rare = blue with a soft outer glow, Epic = purple with a soft outer
  glow.
- Requires a `CardTier` parameter (or similar) threaded through `BuildCharacterCard` and any other
  card builder that wants tiered visual treatment — most immediately useful for Character Select
  (character rarity) and future Login Rewards / card-pack style content.
- Where no tier concept exists yet (e.g. Lobby cards), default to Common/current treatment.

## Scope

This pass updates **`designs/DESIGN_CONSISTENCY.md`** (the token source of truth) and
**`Assets/Editor/UIPrefabKitBuilder.cs`** (the shared builder methods), then rebuilds the prefab
kit so every screen using these shared recipes picks up the change automatically. Runtime-only
UIs that duplicate the button recipe locally (`DifficultySelect.cs`, `RuntimeSettings.cs`,
`SettingsPanel.cs` — already touched in the prior UI-polish pass) get the same gradient/border/
shadow values applied by hand, since they can't inherit from the builder.

## Out of scope

- No new art assets needed — reuses existing `UIArtProvider` gradient/icon sprites.
- Card-pack / rarity *data* (actual tier definitions per character/reward) — this pass only adds
  the *visual capability* to render a tier-colored border; wiring real tier data to real content
  is a separate, later task.
- The "special/event card" shape (item 4's companion) is defined but not wired into any screen
  yet — no tour/event feature exists to attach it to.
