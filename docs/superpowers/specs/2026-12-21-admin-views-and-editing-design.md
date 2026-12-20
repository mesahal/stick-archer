# Admin panel: sidebar order, player-style views, editable shop/catalog (design, 2026-12-21)

**Status:** Stage 1 built and deployed 2026-12-21; Stages 2 to 4 built 2026-12-21 (one registry for all three, see DECISIONS.md and ECONOMY.md §14.1c). Original status: design. Owner request: fix the sidebar order; make Shop, Catalog and Games look like the Players section
(icons, components); make shop, catalog stats and tours/chests editable from the panel (today only match payouts and
chest contents are). Built in four stages, each merged and deployed on its own (CLAUDE.md §5).
Related: `2026-12-13-economy-overrides-design.md` (the whitelist/bounds/tunables pattern this extends),
`2026-12-13-admin-panel-design.md`, `Documentation/ADMIN_PANEL_RUNBOOK.md`.

## Stage 1: sidebar and player-style views (page only: `site/admin.js`, `admin.css`; no function or game change)

**Sidebar order** (owner's pick): Dashboard, Players, Games, Leaderboard, Shop, Catalog, Audit log; Settings stays on
the account block. Default landing tab becomes Dashboard. `ALL_TABS` order is the single source for the sidebar, so
the change is the object order plus `let tab = 'dashboard'` and the `tabs()` fallback.

**Shared components** (small helpers beside `tile`, `playerCell`, `cur`, `tag`; styled with the existing tokens only):
- `itemTile(kind, id)`: a 32 px tile like `ptile`. Archers use `/img/archers/<id>.jpg`; bows, arrows, chests, packs and
  tours have no art on the site, so they get an inline-SVG glyph on a rarity-tinted tile (same ICONS approach as the nav).
- `rarityTag(r)`: tag coloured by rarity (common/rare/epic/legendary).
- `statChips(...)`: the existing `.chip` for HP / speed / multipliers; `coin()`/`gem()` pills for every price.
- `itemCard(...)`: a `.card` with header (tile, name, tags) and a `kv` table, the shape `playerCard` already uses.
- `cardGrid(items)`: responsive grid of item cards. The card shows all the detail inline (no click-through); Stages 2-4 put the edit inputs on the same card.

**Per tab:**
- **Catalog**: Archers, Bows, Arrows become card grids (tile, rarity tag, stat chips, price pills, "owned by / selected by"
  line). Tours and chests become the same cards. The tables go away. Ownership counts and Recount stay.
- **Shop**: products as tiles with price pills (coin packs, gem deals, wild cards, gear, real-money packs with the
  Play id as a small code); purchases list uses `playerCell` for the buyer. Chests move to the Catalog.
- **Games**: rows show both players like Players (avatar tile, name link, BOT tag; no archer icon, match records carry none), a result chip (win/abandon/forfeit)
  and coin pills for payouts; filters and paging unchanged.

Nothing else on the server or in the game changes, so Stage 1 needs only `--only hosting`.

## Stage 2: editable shop prices and deals (server + app)
Extends `config/economy` (`tunables.ts`: `Tunables`, `parseOverride`, `boundsOf`) with the deal numbers in `DEALS`
(coin bundle and packs, refresh gems, wild cards, pick/gem card deals, gear prices; **not** the gem-pack real-money
products, which Play owns, and not odds). Same rules: whole numbers, 0.25x to 4x of the default, unknown keys refused,
a bad stored doc is ignored whole. `eco` passes the tunables into the engine; the server returns them on `load` and the
Shop scene draws from them so the screen shows what the server charges. Old app builds show built-in prices until
updated: the panel says so beside the form. Edit forms reuse the Stage 1 cards (inline number inputs, reason box,
Save / Reset, audit with before/after). The engine runs in the browser too, so tests include a golden replay that
`defaultTunables()` changes nothing.

## Stage 3: editable archer, bow and arrow stats (server + both referees + app)
New whitelist section: per archer unlock coins/gems and the per-rarity base (`RARITY_BASE`: hp, body, speed), per bow
(extra HP, speed x), per arrow (damage x, wind x). Gameplay values, so **both** referees must read the same numbers:
local `GameScene.ts` and online `net/match.ts` take them from the signed loadout / match setup, not from the page, and
bounds are tighter (0.5x to 2x) because they change duel balance. Online matches carry the stat set used so both peers
agree. Specified in detail before building; this is the riskiest stage and gets its own QA cases.

## Stage 4: tours and chests (server + app)
Tour unlock level and multipliers, chest unlock minutes (contents are already editable). Same whitelist and bounds.

## Error handling, testing
- Every write goes through `config.set` (owner only, audited, reason required); support role sees the views read-only.
- Stage 1: no logic change, so browser walk at 1440 / 820 / 390 px with real `admin.js` against the emulators or the
  stubbed-Firebase harness used for earlier UI passes; QA cases added under §15b.
- Stages 2-4: unit tests for bounds and defaults, emulator test (set, play/buy, see new number; delete doc, default again),
  `typecheck` + `npm test` in `phaser-game/` and `functions/`.
- Docs per CLAUDE.md §3: QA plan, ADMIN_PANEL_RUNBOOK, ECONOMY.md, PROJECT_DOCUMENTATION §3, DECISIONS.md.

## Out of scope
Odds tables, level curve, anti-cheat limits, real-money gem packs, uploading art, creating new archers from the panel.
