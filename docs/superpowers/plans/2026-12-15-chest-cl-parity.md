# Plan: chests (packs) match Cricket League (NOT YET APPLIED)

**Status:** drafted 2026-12-15 at the owner's request ("make the chests rewards exactly same with cl"). **Do not implement until the
owner says so**; they review one economy area at a time. Confirm the open questions in section 6 first.

## 1. Source (CL, `Documentation/CRICKET_LEAGUE_REFERENCE.md` §17.4 and §17.12 "Packs")

| Pack | Contents | Unlock | Odds screen |
|---|---|---|---|
| Basic (Tour 1) | 3 cards + 100 coins | 3 h | guaranteed coins and Common cards; **17% a Rare, 1% an Epic** |
| Deluxe (Tour 4) | 9 cards + 300 coins + 1 to 3 custom balls + 2 to 3 gems | 4 h 4 m | guaranteed coins, gems, Common cards, 1 to 3 balls; **70% a Rare, 2% a VIP card** |
| Elite (Tour 4) | 13 cards + 600 coins ("up to 900"), **1 guaranteed Rare**, bonus 1 Common bat + 3 Common balls + 3 to 4 gems | 8 h 12 m | **26% an extra Rare, 3% an Epic, 90% up to 5 balls, 10% 1 bat** |
| Superstar | **never seen** (only as the 500-point challenge reward) | unknown | unknown |

Not copied (halal rule, ECONOMY.md §11.6): "open now" for gems (1 gem per 10 min left). The ad skip of 1 h 30 m stays as is.

## 2. Current state (`phaser-game/src/economy/data.ts`, `economy.ts`)

- `CHESTS`: basic SILVER 3 cards/100 coins/0 gems/180 min; silver GOLD 9/170/2/240; gold PLATINUM 13/600/4/492; epic EPIC 45/1500/15/720.
  Coins are multiplied by the tour `mult` when opened (Tour 4 = 1.75, so GOLD gives about 300).
- `CHEST_RARITY_SPLIT` is a **per-card** rarity split (`rollChest`, `economy.ts` about line 870): each of the N cards rolls its own rarity.
  Basic is 100% Common, silver 85/15 Common/Rare, gold 70/24/5/1, epic 55/30/12/3.
- `CHEST_GEAR_USES` {1, 2, 4, 8}: one bow-or-arrow grant per chest, rarity from the same split (`rollGear`).
- Win and flawless drop odds `CHEST_ODDS_WIN/FLAWLESS`: ours, CL's are unseen. Leave them.

## 3. The model change (the important part)

CL's odds are **per pack, not per card**: "17% a Rare" means the pack has a 17% chance to contain one Rare card, the rest are Common.
Replace the per-card split with a per-pack roll:

- `CHEST_PACK_ODDS[tier] = { guaranteed: { rare?: n }, chance: { rare?: p, epic?: p, legendary?: p } }`.
- `rollChest`: start with `cards` Common, swap `guaranteed` ones to the stated rarity, then for each `chance` entry roll once and, on a hit,
  swap one more Common card to that rarity. Total card count never changes. Archer is uniform within the rarity (as now).
- Keep `CHEST_RARITY_SPLIT` only if something else reads it (`rollGear` does); otherwise remove it. Do not leave two competing sources.
- Odds must stay published (ECONOMY.md §11.6 rule on random rewards): update the odds table in ECONOMY.md §8.

Proposed values (our key, shown name, then the CL pack):

| Key | Shown | Cards | Coins (× tour `mult`) | Gems | Minutes | Guaranteed | Chance (per pack) |
|---|---|---|---|---|---|---|---|
| basic | SILVER = Basic | 3 | 100 | 0 | 180 | none | Rare 17%, Epic 1% |
| silver | GOLD = Deluxe | 9 | 170 (about 300 at Tour 4) | 2 to 3 | 244 | none | Rare 70%, Epic 2% |
| gold | PLATINUM = Elite | 13 | 600 | 3 to 4 | 492 | 1 Rare | extra Rare 26%, Epic 3% |
| epic | EPIC = Superstar | 45 | 1,500 | 15 | 720 | est. | est., keep as is |

Notes: (a) Epic and Legendary rarity cards: CL says "VIP card" in Deluxe, taken as Epic. (b) The Elite coin tops out at "up to 900":
keep 600 × `mult` unless the owner picks another rule. (c) Gem ranges (2 to 3, 3 to 4) need `gems` to become `[min, max]` in
`CHESTS` and the tunables (`tunables.ts` line 18 builds `chests` from `CHESTS`; its bounds are quarter to 4× default, so keep a single
number there or extend the schema and tests). Simplest: add `gemsMax` beside `gems` and roll between them.

## 4. Gear drops (CL's balls and bats)

Replace the one-grant `CHEST_GEAR_USES` with a per-tier gear list, e.g. `CHEST_GEAR[tier] = [{ kind, rarity, min, max, chance }]`:
- Basic: none (CL lists no gear).
- Deluxe: 1 to 3 Common arrows (CL "balls"), uses per CL stack scale (a few uses each).
- Elite: guaranteed 1 Common bow ("bat") and 3 Common arrows; 90% up to 5 arrows more; 10% 1 bow.
- Epic: keep an estimate (1 Common bow plus a few arrows, higher rarity chance).
Uses per grant is our own number (CL's balls are stacks of 10 / 50 / 100 in the shop): use 5 uses per arrow and 3 per bow as a start
and say "est." in the docs. `GearGrant` / `ChestContents.gear` is a single item today: it must become an array. That touches
`economy.ts`, `protocol.ts` result shape, `remote.ts`, the chest reveal UI (grep `contents.gear` in `src/scenes/`), and tests.
**Old clients** (Android builds already out) expect `gear` as one object: keep `gear` as the first grant and add `extraGear` for the
rest, so an older build still shows one item and does not crash.

## 5. Files, tests, docs, ship

- Code: `data.ts` (tables), `economy.ts` (`rollChest`, `rollGear`, `openChest`), `tunables.ts` and its test, chest reveal scene.
- Tests that pin the old numbers: `economy.test.ts` (chest contents, rarity split, gear), `protocol.test.ts` (chest opening),
  `tunables.test.ts`. Add: guaranteed Rare in an Elite across many seeds, Basic Rare rate near 17%, card total always equals `cards`,
  gem within range, `gear` array content. Run `npm run typecheck` and `npm test` in `phaser-game/` (539 passed, 1 skipped before)
  and `npx tsc --noEmit` plus `npm test` in `functions/`.
- Docs (CLAUDE.md §3): ECONOMY.md (§8 odds and contents, new banner), DECISIONS.md (per-pack odds replace per-card split; Superstar
  stays an estimate), QA_TEST_PLAN.md (chest cases and a §18 run row), PROJECT_DOCUMENTATION.md §3 (one line).
- Browser check on `phaser-game-local` only: open each tier with a seeded profile, confirm the reveal shows every item.
- Ship (CLAUDE.md §5): branch, merge to `main`, push, `firebase deploy --project prod --only functions` (the economy is bundled),
  check `functions:list` and `functions:log`, record the deploy in PROJECT_DOCUMENTATION.md §3. No `config/*` changes.
- Existing saves: chests already in slots keep their tier and timer; only their contents (rolled at opening) change. No migration.

## 6. Open questions for the owner before building

1. Elite coins: 600 × `mult`, or scale toward CL's "up to 900"?
2. Superstar (Epic chest): keep my estimate, or send a screenshot of its info popup (the "?" odds screen) for the exact numbers?
3. Gear: arrows (balls) and bows (bats) per pack as above, with our own uses per grant, OK?
4. Gem ranges: add `gemsMax`, or round to one number (Gold 2, Platinum 4)?
