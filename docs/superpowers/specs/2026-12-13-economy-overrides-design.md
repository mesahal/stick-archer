# Editable economy numbers: `config/economy` (design only, 2026-12-13)

**Status:** slice (c) shop prices, unlock costs, tours, chest timers and duel stats built 2026-12-21 (ECONOMY.md §14.1c; the client plumbing in design point 5 already existed). Slice (a) and (b) built 2026-12-13 (match rewards and chest contents; see ECONOMY.md §14.1b). Shop deal prices and upgrade costs (slice c) are not built. The "Why it is not built yet" section below explains why the work was held back first; it was started once the owner asked for it, with the client plumbing included (the server sends the numbers on `load`, the tour cards and chest popups draw from them).
Related: `phaser-game/docs/ECONOMY.md` (the numbers), `docs/superpowers/specs/2026-12-13-admin-panel-design.md`
(the Config tab this would extend), `phaser-game/src/economy/guard.ts` (`readConfig`, the pattern to copy).

## Goal
Let the owner change a few economy numbers (match coins, chest contents, shop deal prices, upgrade costs) from the
admin panel without shipping a new app build, with bounds that make a typo harmless, and with every default
unchanged when nothing is set. Guest/offline play keeps the built-in numbers.

## What exists today
- The tables are module constants in `phaser-game/src/economy/data.ts` (`MATCH_REWARDS`, `CHESTS`, `DEALS`,
  `UPGRADE_COIN_BASE`, `UPGRADE_CARDS`, `UNLOCK_CARDS`, `OVERFLOW_COINS`, `SMASH`, `SPIN_PRIZES`, `CHALLENGES`,
  `TOURS`, …). `economy.test.ts` pins their values.
- The **same** pure engine (`Economy` in `economy.ts`) runs in two places: on the server inside
  `runAction` (`protocol.ts`, called by the `eco` function) and in the browser build, where it predicts
  non-random actions and runs the whole game for guests.
- 21 scene and UI files (`ShopScene`, `ToursScene`, `ResultScene`, `ui/chests.ts`, …) import `data.ts` directly to
  **draw** prices, tour rewards (`matchCoins` is "shown on the tour cards"), chest contents and costs.
- The server already takes settings through `runAction`'s context: `config: cfg` from `readConfig(config/anticheat)`,
  lenient (a missing or malformed value becomes the default).

## Design
1. **A whitelist, not "any number".** `config/economy` holds `{ v: 1, matchCoinsPerMatch?, matchCoinsPerWin?,
   xpPerMatch?, xpPerWin?, chests?: { basic|silver|gold|epic: { coins?, gems?, cards? } }, dealPrices?: {...},
   upgradeCoinBase?: { common|rare|epic|legendary }, unlockCards?: {...} }`. Anything not listed (odds tables,
   level curve, anti-cheat limits, `MIN_MATCH_MS`) stays a constant. Odds are excluded on purpose: they change what
   the game *is*, and the pinned tests exist to stop that by accident.
2. **Bounds.** Every field must be a whole number between 0.25x and 4x of its default (computed from `data.ts`, so
   the bound moves with the code); the doc must have `v: 1`; unknown keys are refused. A pure
   `parseEconomyOverride(raw): {ok, value} | {ok:false, field}` does this for the admin write (strict: refuse),
   and `readEconomy(raw): Tunables` for the server read (lenient: any invalid field means **the whole doc is
   ignored**, never half applied).
3. **A `Tunables` object, defaults from `data.ts`.** `defaultTunables()` builds the effective numbers from the
   existing constants; `applyOverride(defaults, override)` returns a new frozen object. `Economy` takes it as an
   optional constructor argument (default `defaultTunables()`) and reads `this.t.matchCoinsPerWin` etc. in place of
   the module constants (about 45 references in `economy.ts`, plus `bots.ts`, `stats.ts`'s reads of `RARITY_BASE`
   are out of scope as they are not whitelisted).
4. **Server.** `eco` reads `config/economy` once per call beside `config/anticheat`, passes
   `ctx.economy: Tunables` into `runAction`, which hands it to `engineFor`. Default when the doc is missing:
   `defaultTunables()`, so behaviour is byte-identical.
5. **Client.** The server returns the effective tunables in the `load`/`claimDevice` answer (`result.tunables`, plus a
   hash `tv`), `RemoteEconomy` stores them on the client `Economy`, and the drawing code reads prices through
   `economy.t` instead of `data.ts`. Guests and offline play use `defaultTunables()`. A stale client (old build,
   or before the first `load`) shows defaults and the server's answer still wins on the next snapshot.
6. **Admin.** `config.set` gets `doc: 'economy'` (owner only), parsed by `parseEconomyOverride`, audited like the
   other config docs, with `before`/`after`. The Config tab shows each number beside its default and bound.
7. **Rollout order** (smallest safe step first): (a) server + `Economy` plumbing with all defaults and a golden
   replay test; (b) expose match rewards and chest contents (the server rolls these; the client only displays
   results it is told); (c) shop deal prices and upgrade costs (displayed before the action, so they need the
   client plumbing in point 5 first).

## Tests that must exist before any of it ships
- `defaultTunables()` deep-equals the `data.ts` constants (so a future edit of one cannot silently desync).
- A **golden replay**: the same seeded action sequences run with and without `defaultTunables()` passed produce identical
  snapshots; every existing `economy.test.ts` / `protocol.test.ts` case passes unchanged.
- Bounds: 0.25x and 4x pass, 0 and 4.01x fail, strings, floats, unknown keys and a missing `v` fail.
- `readEconomy` with a half-valid doc returns the defaults for everything.
- Emulator: set a value through `config.set`, play a match, see the new payout; delete the doc, see the default again.
- Client: with `tunables` from the server, the shop shows the same price the server charges.

## Why it is not built yet
The task allowed building it only if every existing test stays green **and** default behaviour stays identical.
The server half could be done that way (steps 1 to 4), but on its own it is worse than nothing: the players'
screens read `data.ts` directly (`matchCoins` on the tour cards, prices in the shop, chest contents), so changing a
number on the server would make the game **show one price and charge another**. Avoiding that needs step 5, which
edits about 20 scenes and the snapshot/protocol, and that cannot be verified here without a device pass over every
screen. Doing 1 to 4 now would only add an unused code path to the engine the browser build also runs, which is the
risk the owner's notes warn about, for no visible gain. So the design stops here; the next step is rollout (a),
then (b), as its own task with the Smoke set and the economy QA cases (§4–§9 of `QA_TEST_PLAN.md`) re-run.

## Open questions for the owner
- Is 0.25x to 4x the right bound, or should some fields (gems) be tighter?
- Should a change apply at once, or at the next UTC midnight so a deal that is on screen does not change price under a finger?
- Should the number a player was *shown* be honoured for a few minutes after a change (a grace window)?
