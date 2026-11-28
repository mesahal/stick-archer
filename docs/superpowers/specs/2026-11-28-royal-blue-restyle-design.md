# Royal-blue meta-screen restyle — design

**Date:** 2026-11-28 · **Status:** approved in chat, awaiting spec review
**Reference:** Cricket League screenshots reviewed 2026-11-28 (numbers in
`phaser-game/docs/ECONOMY.md` Appendix A; style notes in `designs/moodboard_cl/README.md`).
Style principles only. No Miniclip art, names or layouts are copied.

## 1. Goal

Make the Phaser build's meta screens read as a polished mobile game in the Cricket League
manner: saturated blue screens, full-portrait character cards, bright shop tiles with ribbons,
separate currency pills. Keep Stick Archer's archery theme, its art and the landscape layout.

### Decisions already made

| Question | Decision |
|---|---|
| Orientation | Stay landscape, 1920 × 1080 |
| Palette | Deep royal blue (option B), a little darker than Cricket League so it suits the dusk arenas |
| Scope | All meta screens: Home, Archers + archer detail, Shop, Goals, the header, bottom nav, modals, Matchmaking, Result. The in-match HUD (`GameScene`) is out of scope |
| Card art | Generate 7 new bust portraits; fall back to sprite crops |
| Build approach | Theme tokens + a few new vector widgets in `src/ui/` (not a PNG frame kit, not an HTML overlay) |

### Out of scope

The in-match HUD, gameplay, economy rules and numbers, online code, new mechanics from
Appendix A (spin wheel, leagues, season pass), in-game sprite changes, portrait orientation.

## 2. Palette (`src/ui/theme.ts`)

New tokens; existing names keep working so untouched code doesn't break.

| Token | Value | Use |
|---|---|---|
| `bgTop` / `bgBottom` | `#2456b8` / `#10265a` | Screen overlay gradient over `menu_bg` (replaces the near-black dim) |
| `panelTop` / `panelBottom` | `#2a63c4` / `#1d4aa0` | Panels, modals, tiles |
| `panelBorder` | `#ffffff` at 0.9 | 3 px border on cards and tiles |
| `panelHighlight` | `#6fb0ff` | 2 px highlight along a panel's top edge |
| `inset` | `#16306b` | Recessed rows, empty slots, progress tracks |
| `navBg` | `#0e1a3d` | Bottom nav and dark name strips |

Rarity card backgrounds keep the existing rarity colours in `RARITY_STYLE`
(`src/economy/data.ts`) so chests, odds and cards stay consistent. Each becomes a two-stop
gradient, light at the top:

| Rarity | Top → bottom |
|---|---|
| Common | `#a9b8d6` → `#5f6f93` (steel) |
| Rare | `#5aa6ff` → `#2462c9` |
| Epic | `#b878ff` → `#6a2fc4` |
| Legendary | `#ffc04a` → `#e0701a` |

Gold, the green CTA, danger red and gem blue stay as they are. Inter `bodyText` stays as it is.

*Revised 2026-11-28:* the display face (`gameLabel`, `plainLabel`) is now **Fredoka** (OFL,
`public/assets/fonts/Fredoka-Variable.ttf`) instead of Lilita One, and buttons are drawn in code
(Cricket League-style rounded rectangles, sentence-case labels, grey when disabled, optional
two-line price) — see DECISIONS "Fredoka and drawn buttons".

## 3. Widgets (`src/ui/`)

Each is a function that returns a `Phaser.GameObjects.Container`, built from `Graphics`
(gradients via `fillGradientStyle`), so it's sharp at any size and needs no new PNGs.
Gradient and bevel drawing lives in one helper, `src/ui/paint.ts`, used by all of them.

### 3.1 `paint.ts`

- `panel(g, x, y, w, h, opts)`: rounded rect with a vertical gradient, border and top
  highlight; `opts` picks colours, radius and border width.
- `ribbon(scene, x, y, text, color)`: corner ribbon ("+60%", "NEW").
- `flag(scene, x, y, text)`: angled "2X VALUE"-style flag.

### 3.2 `archerCard(scene, x, y, w, h, id, state)`

- Rarity gradient background, the portrait filling the card from the top (masked to the
  card's rounded rect).
- Rare and above: a 6 px frame in the rarity colour (`RARITY_FRAME` in `theme.ts`), locked or
  not, so rarity reads at a glance. Common keeps the white frame.
- Top-right badge: the archer's level, large (46 px) on an ink tab.
- Top-left: the rarity word on a tab in the rarity colour, for Rare and above.
- Bottom: a dark `navBg` strip with the name, then "LV n" in gold and a card-progress pill
  (`17 / 50`) filled in the rarity colour (Common: gem blue; full: green).
- `state`:
  - `owned`
  - `upgradable`: green pill with "UPGRADE" and an up arrow
  - `locked`: dark grey silhouette under a rarity-colour wash, white lock, pill
    "`n / goal` TO UNLOCK" (no "LV")

*Revised 2026-11-28 after a side-by-side with Cricket League's team screen: their locked cards
keep the rarity colour, and their level number and rarity tab are larger. They also say "Find it
in Tour N+"; we don't, because our cards are not tied to tours (ECONOMY.md §8).*
  - `inUse`: white glow border with an "IN USE" tag
- Returns the container with a `hit` area that the caller wires up.

### 3.3 `shopTile(scene, x, y, w, h, spec)`

- Panel gradient with a white border, title at the top, big amount, item art in the middle,
  green price button at the bottom.
- Optional corner ribbon (`bonus: '+60%'`), optional flag (`flag: '2X VALUE'`), optional
  sold state (greyed, "SOLD").
- The price button accepts gem, coin or real-money labels.

### 3.4 `currencyBar(scene, rightX, y)`

Replaces `makeProfileBadge` everywhere. It shows two dark pills:

- gems, with a green "+" that opens the Shop
- coins, with a green "+" that opens the Shop

*Changed during the build:* the level moved from the bar to a star badge on the avatar button,
because three pills collided with the Home title. That matches `DESIGN_CONSISTENCY.md` §3,
ProfileBadge: "the number sits in the star".

The amounts refresh on the same events the badge uses today.

### 3.5 `tabStrip(scene, x, y, labels, active, onPick)`

Raised tabs: the active one is a light-blue gradient, the others are darker with a bottom
shadow.

### 3.6 Bottom nav (`src/ui/shell.ts`)

Same four tabs and badges. The background becomes `navBg`, the active tab keeps its green
fill, and a 6 px lighter top edge makes it look raised. The header uses `currencyBar`, and
the background overlay uses the new gradient.

## 4. Screens

| Screen | Changes |
|---|---|
| Home (`MenuScene`) | Tour panel becomes a bright card: tour name banner, coin multiplier, big green PLAY ONLINE, practice buttons below. The selected archer stands on the left on a soft glow. Chest slots become `inset` plates reading "FREE SLOT" |
| Archers (`ArchersScene`) | Grid of `archerCard`s (4 per row). Tapping one opens archer detail |
| Archer detail (modal) | Big portrait card on the left; on the right the name, rarity, level, Power, three stat bars (Health, Damage, Draw speed) with the next-level gain in green, then the UPGRADE button with its coin and card cost, or the unlock cost |
| Shop (`ShopScene`) | `tabStrip` (DAILY DEALS · GEMS). Daily deals as three `shopTile`s with the reset timer; gems as six `shopTile`s with bonus ribbons (still marked "Google Play version") |
| Goals (`GoalsScene`) | `tabStrip` (CHALLENGES · ACHIEVEMENTS). Rows like Cricket League's Free Rewards list: reward icon and amount on the left, progress, and a green CLAIM button or a grey one when not ready |
| Modals (`makeModal`, daily rewards, settings, account, confirm, chest reveal, odds) | Panel recipe in royal blue, white border, gold title |
| Matchmaking, Result | Same overlay and panel recipe; the victory and defeat backgrounds stay |

Layout positions may move to fit the new widgets; behaviour and data stay the same.

## 5. Portraits

- **Output:** `phaser-game/public/assets/portraits/<archerId>.png`, square 512 × 512, a
  transparent or soft-gradient background, head and shoulders facing slightly to the side.
  Loaded in `BootScene` as `portrait_<id>`.
- **Style lock:** the same cartoon look as `public/assets/chars/*_idle.png`: thick dark
  outlines, cel shading, saturated colours. Adventurer and Soldier must match their sprites
  (brown spiky hair and teal hood; steel helmet with gold trim). The other five each get a
  distinct look that fits their name and rarity:
  - Ranger: green
  - Hunter: brown leather
  - Knight: gold plate
  - Shadow: dark purple hood
  - Phoenix: flame-red and gold
- **Process:** generate candidates and put them in `designs/generated_portraits/` for the
  owner to review. Only approved images are copied into `public/assets/portraits/`.
- **Fallback:** if an archer has no `portrait_<id>` texture, `archerCard` crops the idle sprite
  (top 45 %) with the archer's existing tint. The restyle ships either way.

## 6. Docs

- `designs/DESIGN_CONSISTENCY.md`: replace the navy/gold palette lock with the royal-blue
  tokens and add the card and tile recipes.
- `designs/moodboard_cl/README.md`: update the "keeps its own Pack C navy/gold" line.
- `Documentation/DECISIONS.md`: new entry, "Meta screens move from navy/gold to royal blue
  (2026-11-28)", with the reason (owner wants Cricket League polish; navy read as flat and dark).
- `phaser-game/README.md`: add `ui/paint.ts` and `assets/portraits/` to the layout.
- `Documentation/PROJECT_DOCUMENTATION.md` §3: update the UI status honestly (🟡 if portraits
  are still placeholders).

## 7. Testing

- `npm run typecheck` and `npm test` pass in `phaser-game/`. The widgets are visual, so no
  new unit tests, except one pure test for the sprite-crop fallback rectangle if it's
  extracted as a function.
- Browser check of each screen with `?profile=restyle`. Pump the game loop when the pane is
  hidden. Take screenshots of Home, Archers, archer detail, Shop (both tabs), Goals (both tabs),
  daily rewards, Matchmaking and Result.
- Check that a locked card, an upgradable card, a sold deal and a claimable goal each render
  their state.
- Play one practice match to confirm the HUD and gameplay are untouched.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Generated portraits don't match the sprite style | Owner review gate; sprite-crop fallback |
| Gradients in `Graphics` cost draw calls on low-end phones | Draw each panel once (no per-frame redraw); measure on the Home screen |
| Royal blue clashes with `menu_bg.jpg` (a night scene) | The overlay at 0.75–0.85 alpha keeps silhouettes; repaint the background later if needed |
| Text contrast on bright tiles | Every label keeps the `gameLabel` ink stroke |
