# Plan: tour win prizes, the owner's ladder (NOT YET APPLIED)

**Status:** drafted 2026-12-14, waiting for the owner to finish discussing the economy area by area. **Do not implement until the
owner says so.** When they do, they may have changed the numbers below; ask which ladder is final.

The change was tried once on branch `cl-tour-prizes` (merge `e41e081`), then **reverted on `main` by `8509988`** at the owner's
request. Nothing of it is live: the interrupted `firebase deploy` never got past its permission check, and `main` is back to the
state of `afcd5a8`. The reverted commit `362fa04` holds the exact working edit and can be read with `git show 362fa04`
(or cherry-picked with `git cherry-pick 362fa04` if the ladder is unchanged).

## 1. The decision and why

The owner proposed a win prize of **50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins** at tours 1 to 8 (a loss pays 0).

Reasoning to carry into the docs, in the owner's words, simplified: Cricket League (CL) charges an entry fee that cancels most of a
prize, so its listed "net win" (100 / 250 / 1,000 / 3,000 / 10,000 / 30,000 / 95,000 / 240,000) is not real income. We charge no fee
(halal rule, ECONOMY.md §11.6), so a win is pure income. If wins paid CL's numbers, coins would flood and coin-bought items would be
too easy, and gem coin packs (50 coins per gem) would stop mattering. So wins are set lower on purpose.

The wider rule the owner gave: match CL's numbers where we can; use a similar kind of number where we cannot; tag each as matched,
similar or different on purpose. The owner reviews one coin or economy area at a time and says whether it is okay, then it is fixed.
This plan is only the tour prize area.

## 2. Current state (before the change)

| Tour | Name | Unlock level | `mult` (chests, ads, wheel) | `matchMult` | Win pays |
|---|---|---|---|---|---|
| 1 | Forest | 1 | 1.0 | 1 | 100 |
| 2 | Canyon | 3 | 1.2 | 2.5 | 250 |
| 3 | Fortress | 5 | 1.45 | 10 | 1,000 |
| 4 | Duel Grounds | 8 | 1.75 | 30 | 3,000 |
| 5 | planned | 10 | 2.1 | 35 | 3,500 |
| 6 | planned | 12 | 2.5 | 40 | 4,000 |
| 7 | planned | 14 | 3.0 | 45 | 4,500 |
| 8 | planned | 16 | 3.6 | 50 | 5,000 |

Win coins = `round((MATCH_REWARDS.coinsPerMatch 0 + coinsPerWin 100) × matchMult)` (`matchCoins` in `phaser-game/src/economy/data.ts`).
`matchMult` is used only for coins (`economy.ts` `matchCoinsOf`, `bots.ts` bot income, `tunables.ts`, `ToursScene.ts` card). Chests, ads and
the wheel use `mult`, not `matchMult`, so they do not change.

## 3. The change

In `phaser-game/src/economy/data.ts`:

- `TOURS[0..3].matchMult`: 1 → **0.5**, 2.5 → **1**, 10 → **2**, 30 → **5**.
- `PLANNED_TOURS[0..3].matchMult`: 35 → **10**, 40 → **20**, 45 → **50**, 50 → **100**.
- Rewrite the doc comment above `PLANNED_TOURS` (it quotes the 3,500 to 5,000 decision): say the ladder is the owner's, 2026-12-14, and why.
- Leave `coinsPerWin` 100, `coinsPerMatch` 0, `mult`, unlock levels and the tunables' bounds alone. (Tunables allow `coinsPerWin` between a quarter and 4× its default, so the server can still scale all of it.)

Tour 1 pays 50: check that nothing assumes a whole-number multiplier; `Math.round` already handles 0.5.

## 4. Tests to update on purpose (they pin the old numbers)

`phaser-game/src/economy/`:
- `economy.test.ts`: "a win pays 100 coins × tour…" → 50; "tour multipliers apply once the tour is selected" → 500 at tour 4; "planned tours 5-8 payouts" block → `[1000, 2000, 5000, 10000]`, add `TOURS.map(win) = [50,100,200,500]`, replace the "no jump above 20%" rule with the owner's steps (max ratio 2.5, and tour 8 / tour 4 = 20). Beware an apostrophe inside a single-quoted test title (it broke the file last time; skip the apostrophe).
- `protocol.test.ts`: every expected win of 100 at tour 1 becomes 50 (the `mode === 'cpu' ? 0 : …` line, the `[100,100,100,0]` anti-cheat list, and the two `coins).toBe(100)` lines).
- `tunables.test.ts`: the override test pays `(10 + 60) × 0.5 = 35` coins at tour 1 (xp stays 150).
- Run `npm run typecheck` and `npm test` in `phaser-game/` (539 passed, 1 skipped before), and `npx tsc --noEmit` plus `npm test` in `functions/` (42 unit tests; the emulator suite needs JDK 21 and a working emulator download, which stalled in the last session, so say plainly if it could not run).

## 5. Docs to update in the same change (CLAUDE.md §3)

- `phaser-game/docs/ECONOMY.md`: add a banner at the top (above the slice (j) banner) for the owner's ladder; update the §5 tour table (`Match ×` column: 0.5 / 1 / 2 / 5 / 10 / 20 / 50 / 100 → 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000). Older banners and §12 text that quote 100 / 250 / 1,000 / 3,000 or 3,500 to 5,000 are history; do not rewrite them, but make the new banner say it supersedes them.
- `Documentation/DECISIONS.md`: new entry "Tour win prizes: 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins" (reverses slice (b) at tours 1 to 4 and the 3,500 to 5,000 decision); bump "Last updated".
- `Documentation/QA_TEST_PLAN.md`: a run-log row in §18; extend case R9 if it quotes the old payouts.
- `Documentation/PROJECT_DOCUMENTATION.md` §3: one line on the parity row.
- `Documentation/CRICKET_LEAGUE_REFERENCE.md`: nothing (it records what CL shows).

## 6. What the change does to pacing (state this honestly in the docs; it was NOT re-run)

At 10 wins a day, win coins at tour 4 fall from 30,000 to 5,000 a day and at tour 1 from 1,000 to 500. Tour 8 pays 10,000 a win, more than the
old 5,000. Every coin-gated step (archer upgrades up to 150,000 to 220,000 coins, unlocks 5,000 to 400,000) gets slower for a tour 1 to 4
player, while a tour 7 to 8 player is faster. Other coin sources are unchanged: chests (100 coins at tour 1 up to about 600 a Platinum
chest times `mult`), hourly 100, ads 150/250 to 750/850, challenges 300 to 1,000, wheel 250 to 10,000. Existing saves are untouched
(no migration needed; coins are balances, not formulas).

Before or after shipping, re-run a pacing estimate for an engaged free player (about 20 matches a day, 50% wins, 5 chests a day) and
write days-to-max for Common, Rare, Epic and Legendary, and days to reach tour 8, into ECONOMY.md §12. The earlier model
(`pace.py`) was in a scratchpad and is gone; rebuild a small, fast script from ECONOMY.md §12 and the tables in `data.ts`
(`UPGRADE_CARDS`, `UPGRADE_COINS`, `CHESTS`, `DEALS`, `SPIN_PRIZES`, `MATCH_REWARDS`). If the new ladder makes upgrades too slow, the owner
decides whether to change upgrade coin costs or other coin sources; do not change them in this task.

## 7. Verify, then ship (CLAUDE.md §2 and §5)

1. Branch from `main`; never work on `main`.
2. Browser: start `phaser-game-local` (no Firebase keys; never the plain `phaser-game` server, which uses `.env.local` and the live project).
   Open `?profile=<name>` and check the Tours cards show 50 / 100 / 200 / 500 and that a bot-match win pays 50 at tour 1.
3. Gate on the merged result: typecheck and tests in `phaser-game/` and `functions/`.
4. Merge to `main`, scan the diff for secrets, `git push origin main`.
5. `firebase deploy --project prod --only functions` (the functions bundle `src/economy/`). Never plain `default`. No data-switch changes.
6. `firebase functions:list --project prod` and `firebase functions:log --project prod`; record the deploy in
   `Documentation/PROJECT_DOCUMENTATION.md` §3 and push that docs commit.
7. Report what was merged, pushed and deployed, and what was not exercised live (no matches or accounts were created on the live project).

## 8. Notes for whoever picks this up

- The old Android builds read tour prizes from their own bundled data; the **server** pays coins, so a client built before this change will
  show the old amount on its Tours cards while the server pays the new one. Mention this in the report; the owner ships Android builds.
- Do not tap Buy buttons in the Cricket League app to read prices; use the item pictures (see `Documentation/CRICKET_LEAGUE_REFERENCE.md` §17.12).
- Other economy areas the owner will review one by one afterwards (each is its own task): chests, hourly and ad coins, challenges, the wheel,
  upgrade costs, unlock costs, shop coin packs, league prizes. Do not change them here.
