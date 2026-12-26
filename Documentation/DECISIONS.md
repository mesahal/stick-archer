# Stick Archer — Decision Records

> Non-obvious architectural decisions, reverts, and deliberate trade-offs, so nobody
> (human or agent) re-litigates them from scratch. Add an entry whenever you deliberately
> reverse a prior approach or pick a non-default setting that isn't self-explanatory
> from the code around it. Newest first.

**Last updated:** 2026-12-26 (numbers from Cricket League's shipped config).

> Entries dated before 2026-11-27 mostly describe the **removed Unity project** (C# classes,
> prefabs, `Assets/…` paths, Unity-era docs). Those files live in git history before the
> "Remove the Unity project" commit.

---

## Upgrade steps and chest timers come from Cricket League's shipped config; Rare and Epic coins stay ours (2026-12-26)
**Date:** 2026-12-26. Owner approved the three low-risk items in `designs/research/cricket-league-numbers-vs-stick-archer.md` §4.
- **Source:** the default `gameConfig` bundled in Cricket League 1.38.0 (static read of the APK's assets; `designs/research/cricket-league-teardown.md` §5), not screenshots. It agrees with every screenshot we had, so where they differed the screenshot was the odd one out.
- **Changed:** card steps for Common / Rare / Epic are CL's (`upgradeTemplates` stores running totals; we store the steps); Common coins are CL's **cheapest** of three Common tables (CL picks one per card by the city it unlocks in). The old "3,000 coins at Lv2→3" screenshot was a card on CL's mid table, so the first steps are now 500 / 1,000 / 3,000. Gold and Platinum chests unlock in 8 h and 12 h (CL's boxes are exactly 3 / 8 / 12 h; the 4 h 4 m and 8 h 12 m readings were countdowns already running).
- **Kept on purpose:** Rare and Epic coin tables stay 3-8x below CL's. CL charges an entry fee of half the prize, so a 50% player earns nothing from matches there; we charge none (halal rule), so every win is new coins. Copying CL's costs without its fees would make those archers far slower than in CL. Legendary stays (CL has none). One table per rarity, not three.
- **Not re-run:** the §12 pacing model. Rare cards to level 10 rose 283 → 340, Epic fell 193 → 162, and early Common coins fell; admin overrides of these fields (`config/economy`), if any, still win over the new defaults.

## E2E drives the canvas through the scene graph, and damage has one formula (2026-12-22)
**Date:** 2026-12-22. Owner asked whether every scenario was tested end to end with Playwright; it was not.
- **Playwright talks to `window.__game`, not to pixels.** The game is one canvas, so `e2e/helpers.ts` finds a button by its label (or texture, or `name`) in the Phaser display list and fires `pointerdown`/`pointerup` on it. Pixel clicks would break on every layout change; reading the scene graph breaks only when a label disappears, which a player would notice too. `clickReal` uses the real mouse where the popup's dim layer must block the tap (spam tests). `closeButton`, `backButton` and the bottom tabs got `name`s (`close`, `back`, `tab:<Scene>`) because they have no text.
- **The admin E2E stubs Firebase in the page.** The real `admin.js` runs, but its three gstatic imports are replaced (`e2e/adminStub.ts`), so no emulator or JDK is needed in the browser job. Server behaviour stays covered by `functions/test/admin*.test.ts`.
- **`hitDamage` is the one damage formula.** Local (`GameScene`) and online (`net/match.ts`) each had their own copy of head/body/limb/Heavy; they are now one function in `game/abilities.ts`, and `refereeParity.test.ts` also fails if either file inlines `DAMAGE.body` again. Behaviour is unchanged.
- **CI never deploys and holds no secrets.** The workflow only tests; shipping stays the manual step in AGENTS.md §5.

## Shop, tour, unlock and duel-stat numbers are editable from the admin panel, by dotted path (2026-12-21)
**Date:** 2026-12-21. Owner: "the things that i want to configurable like shop, catalog needs to be editable from admin panel", then all of shop prices, archer/bow/arrow stats and tours/chests. Design: `docs/superpowers/specs/2026-12-21-admin-views-and-editing-design.md`.
- **Reverses** the 2026-12-13 decision to hold the shop prices back (economy-overrides design, "Why it is not built yet": the screens would show one price and charge another). What changed: the plumbing it asked for already existed (`liveTunables`, sent on `load`), so the rest is reading it where the screens and `statsFor` read `data.ts` today.
- **One registry, dotted paths (`config/economy.n`).** Instead of a nested schema per section, `tunables.ts` flattens `Tunables` and derives every field's range from its default (`tunableFields()`); the server's strict parser, the device's lenient check and the admin form all use it, so a new editable number is one line in `defaultTunables()` plus one range rule. The original `match` and `chests` shapes stay as they were so a stored doc keeps working.
- **The price shown can lag the price charged.** The server applies a change at once; a device learns it on its next `load`, and an app build from before this change never learns it. Accepted (the original design's open question asked for no grace window); the panel says so beside the forms.
- **Duel stats are shared state without a handshake.** Both referees read stats through `statsFor`, which now reads the device's live numbers. Two peers with different copies (loaded before and after an edit, or an old build) draw different max HP for the same archer; the host referee's numbers decide hits. Not fixed with a version handshake because online duels are rare edits away from each other and the ranges are narrow (0.5x to 2x base stats, 0.75x to 1.25x gear multipliers). **How to apply:** edit duel stats at a quiet hour and rarely; if mismatches show up, add the stats hash to the match hello.
- **Per-archer level settings (same day, follow-up).** Owner: "for every archer several things ... like each level cards". The shared per-rarity tables became per-archer lists under `archers.<id>.*` (upgrade cards and coins for levels 1 to 9, stats and per-level steps, spare-card coins, upgrade points), each seeded from the archer's rarity so nothing changes until an edit. 20 archers x 29 numbers is about 600 more fields; the registry makes that free on the server and the form adds a "Copy to other <rarity> archers" button so a tier can still be tuned in one go. `stats.rarity.*` (the first per-rarity version) is still accepted from a stored doc and expanded to the rarity's archers, so an earlier save keeps working. The admin's old "Unlock cards" figure was removed: nothing in the game reads it.
- **Not editable on purpose:** odds, the level/XP curve, per-level steps, the real-money packs (Play owns them), anti-cheat limits.
- **Admin art is the game's own (same day, follow-up).** Owner: use the actual chest, arrow and bow design. `site/img/gear/*.png` and `site/img/chests/*.png` are copies of `phaser-game/public/assets/gear` and `icons/chest_{silver,hourly,mega}.png`; the page recolours the hourly/mega chests per tier with the same canvas recipe as `tierChestTexture` in `ui/paint.ts` (tier colours copied into `CHEST_ART` in `site/admin.js`). **How to apply:** a new bow, arrow or chest tier needs its sprite copied into `site/img/` and, for a chest, a `CHEST_ART` row; the file name is `<kind>_<id>.png`. Tours follow the same rule: `site/img/arenas/arena_*.jpg` are 640x360 copies of `phaser-game/public/assets/bg/arena_*.jpg`, and `TOUR_LOOK` in `site/admin.js` mirrors `TOUR_COLORS` and the `TOURS` order (the server's catalog drops each tour's `bg`).

---

## Which accounts are bots is data (`bots/_roster`), and the app can't reach the bot module (2026-12-20)
Owner: bots must be indistinguishable from players. A bundle audit found the bot-id formula and its seed in the shipped web/Android bundle (`playStyle.ts` imported `hashStr` from `economy/bots.ts`, which pulled the module, and its top-level id list, into the app), so anyone could list all 60 bot ids.
- `hashStr` / `mulberry32` moved to `economy/hash.ts`; the id formula moved to `economy/botIds.ts` (server and migration only). `bundleLeak.test.ts` walks the import graph from `main.ts` and fails if `bots.ts`, `botIds.ts` or `botFriends.ts` become reachable. **How to apply:** the app imports seeded randomness from `hash.ts`, never from `bots.ts`.
- The server reads the roster from `bots/_roster` (`functions/src/roster.ts`, cached 60 s). An empty database is seeded with the original 60 ids, so this release changes nothing for players. `BotDoc.traitSeed` (absent = own id) pins the derived behaviour (friendliness, friend answers, gifts, made-up past, lapse) to the old id so a re-key cannot change how a bot acts.
- **Re-key tooling built (2026-12-20), not yet run live:** `functions/src/rekey.ts` + `scripts/rekey-bots.ts` (dry run by default, local backup, typed confirmation, two passes around the roster flip, `--finalize` deletes the old docs later). `config/bots.paused` stops the three bot jobs during a run; **eco is not paused**, so a human bot match in the one-minute window could write to an old bot doc: pass 2 keeps the bot that has played more. Runbook: the spec, §8.
- **Re-key RUN on production 2026-12-20** (owner: the app is not launched, so apply now): 437 documents rewritten (bots 60, codes 60, social 60, leaderboards 224, economy 18, matches 15), the roster flipped to 60 new random ids, then `--finalize` deleted the 120 old bot and social docs; a dry run afterwards found 0 documents mentioning an old id. Point-in-time recovery was **off** (1 h retention) and was not enabled; the only rollback is the local backup file. Because nothing was launched, no player data was at risk.
- **Was not yet done (now done, see above):** running the re-key on production (new random ids, rewriting every reference); see `docs/superpowers/specs/2026-12-20-bot-rekey-design.md`. Until it runs, the 60 ids in the data are still the leaked ones; an old app build still contains the formula.

---

## Bot matches leave a match record, so the admin shows them like human duels

**Date:** 2026-12-19. Owner: "i want bots as similar to human in admin panel also" (after a bot match paid coins on the leaderboard but the Games tab stayed empty).
- Until now only two-human duels wrote `matches/{id}`; a bot match was a ticket only. Now settling a ticketed bot match also writes `matches/b-<ticket id>` in the same transaction (the player vs the bot, winner, reason, payout). Friend challenges to a server-played friend record as `friend`. Practice still writes nothing.
- **Why a `b-` id and a guard:** a client names the `matchId` of an online report, so a settled bot record with a human-looking shape could be replayed as an online duel whose opponent never reports (a held win that pays on timeout). `runAction` therefore never loads or writes a `b-` id on behalf of a client; only the bot branch writes them. **How to apply:** do not give another feature a doc id that starts `b-` in `matches`.
- **Cost:** one extra small write per bot match, deleted by the 90-day TTL. `stats.matches.total` now includes bot records; `online`/`friend` (shown on the Dashboard) are unaffected except that friend counts friend duels against a server friend. The admin tags bots BOT because the panel is the one place allowed to say which opponent is a bot.

## Feature switches: Sit per match type, and four game parts, with different defaults

**Date:** 2026-12-19. Owner: "different toggles for different features": split Sit, and add Spin & Win, Target Smash, Challenges, Online + Friends.
- `config/features` now has eight booleans (`phaser-game/src/economy/featureFlags.ts`, shared by the app and the admin function so the keys cannot drift). Sit is one switch per match type (practice, bot, online, friend). **Defaults differ on purpose:** Sit is off unless `true`, the four game parts are **on unless `false`**, because they exist today and a missing doc or key must never hide them.
- **Legacy:** the first doc had one `sit`. It still decides every per-match Sit key that is missing, so the live doc kept working with no migration. `config.set` is strict and now requires all eight keys, so the old shape is refused; an admin panel against an older function hides the card.
- **App switches, not server blocks:** they hide HOME entries and redirect `online` to the server bot. `eco` does not check them and old app builds ignore the new keys; a real block would need server checks. **How to apply:** gate a new game part with a key in `featureFlags.ts`, default it on, and keep it in the admin card.
- `online` off reuses the "Photon refused" path (a normal-looking search that ends with a bot) so players never see an error; friend duels are refused with a toast.

## Admin panel adopts the game theme, one dark theme

**Date:** 2026-12-19. Owner chose a "game-like theme"; built from `docs/superpowers/plans/2026-12-19-admin-ui-polish.md`.
- `/admin` now uses the game's royal-blue and gold look (enamel buttons, raised panels, coin/gem chips, toasts, a styled confirm dialog). **Single dark theme:** the old light/dark pair was dropped because the game has no light mode.
- **Tokens mirror `phaser-game/src/ui/theme.ts`** and live at the top of `site/admin.css`; change both together. **How to apply:** new admin UI uses those tokens; do not add brand hex values elsewhere.
- **Fredoka (the game's current display font) is for titles only** (brand, `h1`, stat values, modal titles, buttons, currency pills) so tables and forms stay readable; self-hosted in `site/fonts/`. It was Lilita One in the first version; the game moved to Fredoka (`theme.ts` FONT_DISPLAY).
- **Same components as the game (same day, follow-ups):** an earlier pass copied `btn_*.png` and `panel_modal.png`, but the game no longer loads those (buttons and panels are painted in `phaser-game/src/ui/paint.ts` and `widgets.ts`), so they were dropped. The admin redraws the current recipes in CSS: flat button body with a darker lip and dark outline and a white outlined label (same skin colours as `BUTTON_COLORS`: blue default, lime `.primary` because lime is the game's default skin, red `.danger`, grey disabled; proportions copied from `buttonTexture`: 2 px outline, 3 px lip, about 10 px radius), the dark navy currency pill with the real `coin.png` / `gem.png` icons (`site/img/`, copied from `phaser-game/public/assets/icons`), the royal modal and sign-in panel with a 5 px white edge and a darker gold-titled header band, and the dark toast pill. **How to apply:** when `widgets.ts`/`paint.ts`/`theme.ts` change a recipe, change `site/admin.css` (section "game recipes") with it. Nav, pager and icon buttons stay plain on purpose.
- Styles moved out of `admin.html` into `site/admin.css`. Behaviour is unchanged: `say()` shows toasts instead of the message bar, and `ask()` replaces `window.confirm` (the typed GO LIVE box stays).

## Chest card rarity is rolled per pack, as Cricket League shows it

**Date:** 2026-12-15. Owner: "make the chests rewards exactly same with cl", then built from `docs/superpowers/plans/2026-12-15-chest-cl-parity.md` with that plan's defaults for its four open questions.
- CL's odds screens give a chance **per pack** ("17% a Rare"), but we rolled a rarity **per card**, so a 3-card chest could never match. `CHEST_RARITY_SPLIT` is gone; `CHEST_PACK_ODDS` holds sure cards and one chance roll per rarity (ECONOMY.md §8). One table, no second source: the Spin card prize keeps its old Gold split as `SPIN_CARD_SPLIT` so the wheel did not change.
- **Superstar stays an estimate** (our Epic chest): CL never showed it. Its sure counts are the old per-card split averaged. **Platinum coins stay 600 × tour**, not scaled to CL's "up to 900". Gear uses per item (3 a bow, 5 an arrow) are ours.
- `gear` stays the first grant and `extraGear` carries the rest, because Android builds already out read one `gear` object.
- **Not copied:** CL's gems-to-open (halal rule, §11.6). Chests in slots keep their tier and timer; only contents, rolled at opening, changed.

## Roster phase A: 20 archers of a 60 target, our own names, no draw gating

**Date:** 2026-12-15. Owner answers: names, rarities, tours and gear stats OK as proposed; question 3 = **A**.
- **Size:** Cricket League shows 60 players (20 batsmen + 40 bowlers). We have one role, so 60 is one roster, reached in phases: **A = 20 archers** (13 new), B = 40, C = 60. Each archer is about 5 images (4 sprites + a portrait), so more than 13 at once is too much art to review. Phase A also adds 2 bows, 3 arrows and tours 5-8 (frozen pass, desert ruins, volcano rim, sky citadel).
- **Own names, not CL's:** SCOUT, WOODSMAN, TRAPPER, SAILOR, NOMAD, MILITIA, FALCONER, DUELIST, MERCENARY, SAMURAI, WARLOCK, ASSASSIN, DRAGOON. No CL asset or name is used. Rarities Common 8 / Rare 6 / Epic 4 / Legendary 2 (we keep a Legendary tier CL does not show). Art follows the royal-blue restyle: all male, rarity colour behind each portrait; existing archers are not recoloured to fake variety.
- **No draw gating (option A):** any archer can drop at any tour; chests, wild cards and the daily gem card pick uniformly inside a rarity. `unlockTour` in `ARCHERS` is display only ("Find it in Tour N" on locked cards). Reason: a filter would be a new rule the server, the bots and old clients all have to share, for little gain. **Cost:** with bigger pools each archer's card is rarer (a given Rare archer 1 in 6 Rare cards, was 1 in 3; Epic and Legendary were a single archer each), so the whole roster takes longer to collect. Pacing was not re-run.
- **Duel balance:** stats depend on rarity only (`RARITY_BASE`), new gear sits inside the rarity bands (Ashwood a little under Oak, Gale a little under Storm, Flint / Bronze / Thunder between their neighbours), so no referee rule changed; both referees already read gear and archers by id.
- **Old clients:** the server pays and the bots pick archers from the shared tables, so a build that predates phase A can be handed an archer id it does not know. New builds fall back to the Soldier for an unknown id from a peer, a bot or a profile (`archerOrUnknown`), but **old builds do not**: ship the Android build with the art before the functions deploy, or accept that old builds may fail on a bot or profile with a new archer.
- **Placeholders:** bow anchors for the new archers and the new bows are provisional copies (marked `TODO(anchors)` in `src/game/geometry.ts`) until the final sprites are measured.

## Tour win prizes: 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins

**Date:** 2026-12-14 (owner's ladder; applied 2026-12-15 with roster phase A, the owner having said it goes first). **Reverses** slice (b) (CL's net wins 100 / 250 / 1,000 / 3,000 at tours 1-4) and the 3,500-5,000 at tours 5-8 below. An earlier attempt (commit 362fa04) was reverted on `main` before it deployed.
- CL's prize numbers only work because its entry fee takes most of a win back. We stake nothing (halal rule, ECONOMY.md §11.6), so a win is pure income; lower wins keep coin-bought items from becoming too easy and keep the gem coin packs (50 coins a gem) relevant.
- `matchMult` on `coinsPerWin` 100: 0.5 / 1 / 2 / 5 / 10 / 20 / 50 / 100. Tour 8 pays 20 times tour 4 (the guard test allows steps of at most 2.5x). `mult` (chests, ads, wheel) is unchanged. `PLANNED_TOURS` is gone; tours 5-8 are in `TOURS`.
- **Cost, honestly:** engaged income from wins at tour 4 falls from about 30,000 to 5,000 coins a day (10 wins) and at tour 1 from 1,000 to 500, so coin-gated upgrades and unlocks are slower for tour 1-4 players and faster at tours 7-8. Pacing was **not** re-run. Other coin areas (chests, hourly, challenges, wheel, upgrade costs) are reviewed separately and untouched.
- Old Android builds read the prize from their bundled table: they show the old amount while the server pays the new one.

---

## Cricket League parity, slice (j): wild card and gear prices, gear for gems

**Date:** 2026-12-14. Owner: "yes" to slice (j). Prices read off the shop (CRICKET_LEAGUE_REFERENCE.md §17.12). Wild cards follow CL's first stacks; gear packs move from coins to gems in three stacks, so a coin hoard no longer buys gear (the daily slot-4 deal still does).
- **Not done on purpose:** CL's gear stats (Skill, Range, Timing, Delivery, bonus against a bowler type). Copying them would change duel balance and both referees (`GameScene.ts`, `net/match.ts`); the gear keeps its own HP, speed, damage and wind effects. CL's second item per tier is not added either (ours has one bow and one arrow a tier).
- **Slip recorded:** while reading the shop, a tap on a Buy button bought 5 bats for 25 of the owner's gems. Item pictures open the price popup without buying.

## Cricket League parity, slice (i): exact upgrade steps, Elite pack, wheel odds

**Date:** 2026-12-14. Owner: "Yes, slice (i)". Numbers read read-only off the level-85 account (CRICKET_LEAGUE_REFERENCE.md §17.10–17.11).
- Tables took CL's seen steps; neighbours were nudged so no step gets cheaper going up (Epic's first two coin steps are equal, as in CL).
- The wheel now matches CL's 35/43/22 split of coins/gems/packs. It is still free, once a day, odds published, so it is no stake. Gear and card wedges were dropped to make room.
- **Not done on purpose:** the pacing script was too slow to re-run; changes are small (see ECONOMY.md banner). Tiered leagues with gem prizes, clubs, Fortune Shot odds stay out until the owner asks.

## Tours 5-8 pay 3,500 / 4,000 / 4,500 / 5,000 coins a win, not Cricket League's 10,000-240,000
**Date:** 2026-12-14. Owner: "decide now". Answers the open point in the slice (h) entry below.

- **Why CL's numbers cannot be copied:** a CL tour's prize is twice its entry fee, so over a 50% record the fee and the prize cancel: its tours are *not* a coin income. Ours stakes nothing (halal rule 3) and a loss pays 0, so the same figures would pay 100,000 coins a day at tour 5 and 2.4 million at tour 8, about 6 days to the whole roster (modelled: Legendary maxed in 90 days, the roster's coins in 6 days at tour-8 income).
- **What was chosen:** 3,500 / 4,000 / 4,500 / 5,000 a win at tours 5-8 (`matchMult` 35 / 40 / 45 / 50; constant `PLANNED_TOURS` in `data.ts`, appended to `TOURS` when the arenas exist). Tour 4 stays at CL's 3,000, so the curve is CL's through tour 4 and flat-ish after: +17%, +14%, +12%, +11%. Tour 8 earns about 1.7 times tour 4 (61,000 against 37,000 coins a day for an engaged player), and the whole roster's coins last about 230 days at that rate. The other tour multipliers (chests, ads, wheel: 2.1 / 2.5 / 3.0 / 3.6) are unchanged; they scale small amounts.
- **Guard:** a unit test fails if a planned tour pays more than 20% over the one before, or tour 8 pays twice tour 4, so a later edit cannot quietly restore the flood.
- **What it costs:** the tour cards will show 3,500 to 5,000 where CL shows 20,000 to 500,000. That is the honest difference between a game with an entry fee and one without; the unlock levels (10 / 12 / 14 / 16) do follow CL.
- **Nothing is live yet:** tours 5-8 are not selectable (no arena art), so no player's payout changed today.

---

## Cricket League parity, slice (h): numbers read off a live first session
**Date:** 2026-12-14. Owner asked for the gaps found in a real-phone walkthrough to be built (`CRICKET_LEAGUE_REFERENCE.md` §17.9).

- **Tour unlock levels are 1 / 3 / 5 / 8 here** (CL: 1 / 3 / 5 / 8 / 10 / 12 / 14 / 16; the last four are for tours 5-8, which still have no art). They were 1 / 3 / 6 / 10 and a planned 15 / 22 / 32 / 45, which were estimates. This is the largest pacing change of the whole parity work: an engaged free player now reaches tour 4 on day 3 (it was 5 after slice e) and a planned tour 8 on **day 9** (it was 94).
- **A loss pays 50 XP** (seen: `50/136` after one loss); a **win keeps its 100 XP total** because CL's win XP was not seen. If a win turns out to pay more (likely, as in most games), raise `xpPerWin`; the owner can already change it in the admin panel's Config tab, within a quarter to four times.
- **The XP curve is refitted**, because the profile bar read **136 at level 1 and 240 at level 2** while slice (e)'s straight line gave 253. It is now a gentle curve through 136, 240 and about 10,000 at level 85. Between levels 3 and 81 it is slightly cheaper than the slice (e) line and always dearer than the pre-parity curve, so no saved level is invalidated; a player whose banked XP now exceeds the cheaper bar simply levels up on the next match.
- **Reaching level 2 pays 20 gems and no coins** (seen: gems 20 to 40, wallet unchanged apart from the fee). Only level 2 is known, so `LEVEL_UP_SEEN` holds that one level and every other level keeps 500 x level coins and +10 gems every 5th; nothing was invented for the levels between.
- **Not done, deliberately:** a forced tutorial, cosmetics for money, clubs, and a "players online" count on the tour card. They are content or social features, not numbers; the live count would also have to be real, and ours is not. A match tie in CL is a loss for the player who did not win the toss-up; ours has no ties.
- **Tours 5-8 payouts:** decided separately the same day (the entry above this one).
**Not seen yet:** a win's XP and its pack, the Challenges screen, the level-up reward beyond level 2.

---

## Cricket League parity, slice (g): weekly prizes in coins for the top 20, no gem tabs
**Date:** 2026-12-14. Owner chose to build the optional slice; the plan is `docs/superpowers/specs/2026-12-14-cl-parity-design.md` §12.

- **What was built:** CL's League-tab prizes, in coins (1st 5,000 · 2nd 2,500 · 3rd-6th 1,000 · 7th-20th 250), on the board we already have, whose 20 rows match the 20 paid places. This reverses the earlier "reward-free leaderboard" choice (the 2026-11-28 board shipped with no rewards on purpose, and the owner noted that ranking by coins earned rewards grinding rather than skill). The prizes are small (7th-20th is under 1% of a day's income at tour 4, 1st about 14%), so the grinding incentive is mild, and the 3-ranked-wins condition keeps one lucky win from paying.
- **Not built, on purpose: CL's Country and World tabs.** They pay **gems** (up to 1,750) to ranks up to 99 of millions of players. Our board has a few dozen players and 60 server bots, so "top 99" would mean gems for anyone with a handful of wins, and guest accounts are free and each can win 10 bot matches a day. Gems are now worth far more (slice f: one card = 10-250 gems). If this is wanted later it needs a real player count, a country on each board row, and a stricter condition (a Google-linked account, a minimum number of matches).
- **The rank is read by the server, never sent by the device.** `claimLeaguePrize {week}` makes the function look up the player's row on that closed week and count the rows with more coins; the engine pays once per week, only for the week just ended, only to an account without an active anti-cheat flag. An unclaimed prize therefore lapses after one week. The client reads the closed board only to decide whether to draw the button.
- **Bots occupy places.** They are on the board (so the screen and the prize agree on who is 3rd) and are never paid; a human can finish 5th behind three bots and still get 1,000.
- **Known weakness:** two colluding accounts can still climb the board together (ONLINE_AND_ACCOUNTS.md §2); the same daily and per-opponent caps limit it, and the most it can win a week is 5,000 coins per account.
**Slices done:** (b) to (g). Everything marked est. in the parity spec still waits for six more CL screenshots.

---

## Cricket League parity, slice (f): gem packs at CL's amounts, product ids renamed, Starter Bundle gems scaled
**Date:** 2026-12-14. Owner approved the plan in `docs/superpowers/specs/2026-12-14-cl-parity-design.md` (§8).

- **Gem packs** are 200 / 600 / 1,400 / 3,000 / 8,000 / 20,000 gems, CL's amounts per price step, at the nearest Play USD prices ($0.99 / 2.99 / 5.99 / 11.99 / 29.99 / 59.99). A dollar now buys about 2.5 times the gems (Handful 202 a dollar, Vault 334). This is what makes the one-card gem deals (10 / 75 / 250 gems) of slice (c) affordable.
- **Product ids were renamed** from `gems_80` ... `gems_6500` to `gems_200` ... `gems_20000`, because an id that says 80 and grants 200 would mislead whoever sets up the Play Console. It was safe only because **no Play product existed yet** (PLAY_STORE_RELEASE.md B5 was still open); the app and server now accept only the new ids. **If the owner had already created the old products, say so and the ids go back.**
- **Gem prices for archers** are 1,000 (Epic) and 2,500 (Legendary), about 2.2 times the old 450 / 1,200, in line with the pack ladder and CL's 250-gem Epic card. Both are estimates.
- **The Starter Bundle keeps its shape** (a chosen Rare archer: 50,000 coins, which is its unlock price, plus 50 cards) and its price ($2.99); its gems went from 300 to **720**, the same 1.2 times the Pouch it had before. The plan's idea of copying CL's bundle (20,000 coins + one Epic card + 200 gems) was **not** done: it needs the owner to decide whether a bundle may contain a single named card, so this is left open.
- **Money still buys gems only.** No coin pack, no card pack and no chest was added, whatever CL sells (halal rules 1 and 2 unchanged); the shop's `+n%` ribbon is still computed from the store's real prices.
**Needs the owner:** create the seven products in the Play Console with the new ids and prices (PLAY_STORE_RELEASE.md B5). Nothing was bought or can be bought until then. Slice left: (g) weekly league prizes, optional.

---

## Cricket League parity, slice (e): account XP is 136 + 117 a level, level cap 100
**Date:** 2026-12-14. Owner approved the plan in `docs/superpowers/specs/2026-12-14-cl-parity-design.md` (§2).

- **The curve is a straight line through the two CL points we saw**: 136 XP at level 1 and 10,000 at level 85 (`xpFirst` 136, `xpStep` 117). CL's real curve between them may bend; one more screenshot (the XP bar at a mid level) would show it.
- **No save is touched.** Every level costs at least what it did (136 against 100, +117 against +50), so a saved `level` with its banked `xp` is always still valid, and nobody drops a level. The plan's "recompute the level from total XP" step was left out because it could only ever lower a level. A player at the old cap of 50 with nothing banked keeps climbing.
- **There is now one curve**: the device's `state/save.ts` had its own copy of the old formula, and it now re-exports the engine's, so the screen and the server cannot disagree.
- **The cap is 100** (CL's players pass 85). Past it, XP still pays 10 coins each; the level-up coins (500 x level) and gems every 5th level are unchanged until CL's real rewards are seen, so levels 51-100 add about 1.9 million coins and 100 gems over the long run.
- **Cost, accepted:** early levels take about twice the XP, so an engaged free player reaches tour 4 on day 5 instead of day 3, and level 45 (the planned tour 8) on day 94 instead of day 42. That also postpones the tours 5-8 coin flood noted in slice (d).
**Not changed:** XP per match (25, +75 for a win), tour unlock levels, the achievement levels (10 / 25 / 50). Slices left: (f) gem packs, (g) league prizes.

---

## Cricket League parity, slice (d): upgrade steps, Skill display, upgrade points, no save migration
**Date:** 2026-12-14. Owner approved the plan in `docs/superpowers/specs/2026-12-14-cl-parity-design.md` (§3-§5, §9).

- **Upgrade steps are CL's where seen, fitted elsewhere.** Seen: Common 4 / 6 / 20 / 200 cards and 3,000 / 150,000 coins, Rare 4 cards and 50,000 coins, Epic 4 cards and 150,000 coins. The rest, and Legendary, are estimates and were **tuned with a pacing model** (`ECONOMY.md` §12 re-run): the first draft (Rare 1.88M coins) made the first Rare take 75 days; the shipped estimates give about 7 weeks, Epic about 3 months and Legendary about 5.5 months for an engaged free player on four tours. The coin cost is now a per-level table, not `base x 2^(L-1)`.
- **Unlock coins** are Rare 50,000 each, Epic 150,000, Legendary 400,000; the gem routes (450 / 1,200) wait for the gem-pack slice.
- **SKILL on the Archers screen uses CL's small scale** (`skillOf`), but **matchmaking, bots, presence, Friends and Profile keep the strength index (`powerOf`)**. The plan was to re-express the matching bands in Skill points; the two scales order archers alike but space them differently (a Rare and an Epic at level 1 are 10 Skill points and about 7 Power points apart), so a band of points would have changed who gets matched. Friends and Profile still say "Power" so the two numbers are not confused.
- **Upgrade points** (CL's "P" bar) are built: Common +10, Rare +50, Epic +100, Legendary +200; bars 30 / 150 / 300 / 500 / 750 pay 5 gems / 2,500 coins / 10 gems / 5,000 coins / 15 gems, fixed and listed (halal rule 1). Only 30 and 150 were seen in CL.
- **No save migration (`rescaleToV2`) was written, deliberately.** The plan assumed cards beyond a new table would need converting to coins. They do not: levels, cards and coins keep their meaning, an archer's leftover cards already become coins the moment it is maxed, and a lower card table only helps players who hold cards. A migration that changed nothing would be dead code; the new `eco.upgrade` field is added by the ordinary additive `migrateEco`.
**Not changed:** account XP curve and level cap (slice e), gem pack amounts and the gem unlock prices (slice f). **Open for tours 5-8:** their planned net-win payouts (up to 240,000 a win with a loss paying 0) would flood coins; revisit before their art ships.

---

## Cricket League parity, slice (c): chests, single-card gem prices, 50 coins per gem, the wheel
**Date:** 2026-12-14. Owner approved the plan in `docs/superpowers/specs/2026-12-14-cl-parity-design.md` (§6-§7).

- **Chests** follow CL's packs: Silver 3 cards + 100 coins in 3 h, Gold 9 cards + 170 coins (about 300 at the 1.75 tour, CL's Deluxe) + 2 gems in 4 h; Platinum 20 cards + 700 coins + 5 gems in 8 h and Epic 45 cards + 1,500 coins + 15 gems in 12 h are **estimates** (CL's Elite / Superstar contents were never seen). Gear uses 1 / 2 / 4 / 8.
- **A chest remembers its unlock time** (`ChestSlot.ms`, set when the timer starts). Without it the resize would have changed running chests: a Silver chest that was ready (15 min) would have gone back to 3 h. A save from before keeps the old times for a chest already unlocking.
- **Gems buy single cards at CL's prices** (10 / 75 / 250; Legendary 600 is an estimate), one card per deal, and **coins cost 50 per gem** (100 gems = 5,000 coins). Wild cards keep their card counts and are priced at the same per-card rate (100 / 750 / 1,250 gems). This makes a gem much more valuable against coins than before (it was 1,000 coins per gem), and a new player's 20 gems buy nothing in the shop, as in CL. Gem pack amounts are slice (f).
- **Challenges** pay 300-1,000 coins (they were 500-2,000), and the pack bar is 500 points, opening **Epic-table** contents. Swaps stay free / by ad, never gems (CL charges 6 gems to swap; a gem swap re-rolls a random reward, halal rule 2).
- **The wheel** pays 250 or 10,000 coins, 10 gems, a Silver / Gold / Platinum chest, or gear. The Legendary gear wedge was dropped to keep 10 wedges readable; odds stay published.
**Not changed (still to decide):** Target Smash still pays 3,000 coins a bird, which is now large next to a 100-coin hourly chest; archer unlock and upgrade coin prices (slice d); gem pack amounts (slice f). Existing players keep their balances. A chest already in a slot keeps its tier and (if unlocking) its old timer, but its contents are rolled when it is opened, so they come from the new table.

---

## Cricket League parity: a win pays their net win, a loss pays nothing
**Date:** 2026-12-14. Owner: make the numbers as close to Cricket League (CL) as possible, within the halal rules.

CL charges an entry fee and pays 2x it to the winner. We still stake nothing (§11.6 rule 3, "No entry fees"), so the closest honest copy is: **a win pays CL's net win** (prize minus fee: 100 / 250 / 1,000 / 3,000 coins in tours 1-4) **and a loss pays 0 coins** (`coinsPerMatch` 0, `coinsPerWin` 100). This reverses the 2026-12-07 choice to pay about half of CL's net win, and the 20 coins a played match gave. Also moved to CL's size in the same slice: hourly chest 1,000 -> 100, Free Rewards ladder rows 1-2 from 1,500 / 2,500 x tour to 150 / 250 at tour 1 rising evenly to 750 / 850 at tour 8, result-screen ad 350 -> 100 x tour, friend gift 200 -> 100, a new account starts with 2,000 coins and 20 gems (was 2,500 and 5).
**Why:** a stakeless 50% player now earns about +0.5 x fee a match where CL's nets 0, so progress is faster than CL's; if the pacing model says too fast, the upgrade costs (later slices) carry the correction, not the win number the player sees on the tour card.
**Not changed:** existing players keep their balances (no migration in this slice); only new payouts differ. Everything else stays in the slice plan: `docs/superpowers/specs/2026-12-14-cl-parity-design.md`.

---

## Bots ride the sway; the release is a goal the sway passes
**Date:** 2026-12-13. Owner: bots must play like people and agree with their profile; accuracy fixed per bot (no catch-up).

- **Sway riding, not steering.** A human's bow oscillates and is released when it looks right; the old AI steered straight
  to the solved angle. Server-played accounts now keep the sway (`aimOverride` stays null). Practice, made-up opponents and
  `?autoplay=1` keep the old tiers.
- **A per-shot goal, released on crossing, not "first frame inside a band".** The first version released the moment the
  sway entered a tolerance band, which always lands on the band's edge, on the side the sway came from: a systematic lean,
  found by logging the release angles in the browser (4.7–5.8° against a 0.5° solution). Now each shot draws a goal
  uniformly within ±tolerance of the solved angle and lets go as the sway crosses it.
- **Re-aim for the power it has.** The draw keeps rising while the bot waits for the sway, as a person's does, so the
  planner re-solves the angle for the current draw (0.05 steps) instead of firing a short-draw angle at full power.
- **Calibrated in a simplified duel simulator** (a hit wins the round, equal Power, against the Normal AI), not against
  humans; `npm run calibrate:ai`, pinned by an on-demand test (`CALIBRATE=1`). Real win rates against people show up in the
  admin panel's bot records over time.
- **The skill number is visible to anyone reading the app or its traffic** (`play: { s }`): the aim is players who cannot tell.

---

## Bot reaction times are log-normal (2026-12-19)
Owner: bots must feel like people. The uniform `centre ± spread` reaction gave a flat band with no slow tail; people are right-skewed.
`reactionSeconds` keeps the mean at `reactionCentre` so the calibration (win rate vs the Normal AI) is unchanged; only the shape differs. Floor 0.35 s, ceiling 4 s.
The log-normal's width is `0.58 × spread / centre` (0.58 = the std of the old uniform draw per unit of spread), so the variability matches the old draw;
the plan's first version (`spread / centre`) was wider than the old draw and was shrunk to this.

---

## Bots misread the wind a little, each in their own way (2026-12-19)
Owner: bots must feel like people. A bot solved the exact angle for the true wind, so its misses were symmetric noise. Now each bot
has a fixed `windRead` (about 1 ± 0.2–0.3, from its uid): it aims for `windRead ×` the real wind while the arrow flies in the real
one, so it misses with the wind, as people do. Calibration (`npm run calibrate:ai`) was re-checked; the existing traits are pinned by a test.
**Limit seen in practice:** the solver returns an angle inside a wide window of hitting angles (full draw, short range), so in the arena
checked the believed and the true angle were identical (to 0.5°) even with the wind scaled 20×; the effect only shows on shots where the
window is narrow (long range, strong wind). The calibration did not move.

---

## Bots warm up and react to the score (2026-12-19)
Owner: bots must feel like people. Accuracy was fixed per bot with a random walk of its own. Now the first four shots of a match are
looser (up to +20% tolerance), a point it scores lifts `form` by 0.15 and a point it concedes drops it by 0.15 (both ±1). Only the
tolerance/mistime knobs `form` already drove are affected. **Sized by calibration:** the plan's first sizes (+30% warm-up, −0.25 on a
conceded point) cost about 5.5 points of win rate at every skill (4× sample: 39.0 / 47.7 / 56.8 against 44.7 / 53.2 / 62.7), +20% alone
still cost about 4.5 (40.3 / 48.6 / 57.9); +20% with −0.15 gives 42.8 / 50.5 / 60.2 (targets 42 / 52 / 62). `CALIBRATION` was not touched.

---

## Bots sit like people, not like a forecast (2026-12-19)
Owner: bots must feel like people. The computer sat for 15 / 35 / 60% of threatening arrows by a tier from the bot's *level*, with a perfect
0.45 s forecast, and never for an arrow that would miss. Server-played accounts now use their own style: `duckChance` (0.08–0.52 by skill),
a per-bot notice time `duckReact` (0.3–0.6 s) and `falseDuck` (2–8% per enemy arrow that will miss). **Effect:** high-level bots are easier
to hit than before (0.6 → at most 0.52, usually less). Practice and made-up opponents are unchanged.

---

## The bot's search wait is skewed, not 10–15 s flat (2026-12-19)
Owner: the wait before a bot takes the seat was uniform 10–15 s. It is now 8–28 s skewed to the short end (median about 11.5 s, mean about
13.7 s). **Cost:** the average wait is about 1.2 s longer and 1 search in 4 is longer than 18 s; if players complain, lower `BOT_FALLBACK_MAX_MS`.

---

## Friend after a match: bots answer by style plus the match

**Date:** 2026-12-20. Owner: add a friend request after an online match, and bots must answer and behave as friends the way people do (spec `docs/superpowers/specs/2026-12-20-friend-after-match-design.md`, §11 overrides its body).
- **Why not the flat 70/15/15.** Every bot had the same personality and the answer ignored the game just played. Now each bot has a friendliness (0.2–0.9 from a hash of its id) and the result nudges it (the bot lost, a close game, the player won big), so a bot you just beat narrowly is likelier to accept than one you crushed. Timing is human too: always inside the bot's play hours, mostly minutes to hours, sometimes a day later, and some requests are never answered. Seeded per (bot, requester, epoch week) so asking again cannot re-roll; it is an epoch week (weeks start Thursday), not an ISO week. `after` is client-supplied; faking it only moves the odds with one bot, which we accept.
- **Gifts are lazy, with a cap of 2 a day.** A bot gift is rolled on any social call, so no scheduled job is needed and nothing runs for players who are away. Capped at 2 bot gifts per player per UTC day (`BOT_GIFTS_PER_DAY`) because uncapped, about 20 bot friends would fill the 10-a-day claim cap every day: roughly 1,000 free coins a day against roughly 500 a day of income for a tour-1 player. None on the day a bot became a friend.
- **One scheduled job, for challenges only.** A challenge popup is only worth sending to a player who is online right now, so `botFriendsPing` (every 10 min) reads recent `presence`. At most one a UTC day, never during a match. Known limitation: one that lands while the player is on Result/Matchmaking/Game is auto-declined by the client and still uses up the day.
- **Quick answers poll only recent requests.** The 60 s heartbeat calls `social` only while a request younger than 10 minutes is waiting and the player is not in a match; without the limit a human who never answers would cost one social call a minute forever.
- **Stored bots never change.** Friendliness, answers, gifts and challenge odds are all derived from the bot id and the date; no field was added to `bots/{id}` and no `config/*` switch was added.

---

## Bot players: their own profile builder, shared profile type, Cloud Tasks for the delay
**Date:** 2026-12-13. Owner: bots must look like real players everywhere a player can look; only the admin panel says "bot".

- **Two builders, one type, a contract test.** `profileOfPlayer` and `profileOfBot` build the same `PlayerProfile`
  (no bot flag). Rejected: giving each bot a full `economy/{uid}` (60 more economies to simulate, rules and `eco`
  grow) and generating history lazily from a seed (a match you just played would be missing from its history).
- **Bots keep `bots/{id}`, server-only.** Collection and achievements are derived (level + fixed per-bot seed
  + the real unlock rules), so they only grow; history rings are stored and written with every match, on both sides.
- **Bots play each other** in `botsTick`. Single-bot ticks named opponents who had no matching record.
- **A challenge to a bot is answered by a delayed Cloud Task**, not a client timer: a modified app could read a
  timer, and a per-minute scheduler is too coarse for a 60 s invite. The queue is `locations/asia-south1/…` (the
  default is us-central1). The room id starts `l:` so the client plays it locally; a reverse engineer can see that.
- **A friend duel against a bot uses a `friendly` bot ticket**, not a Photon room (a bot cannot join one): XP only,
  like a human friend duel; no board row, no pair count.
- **~10% of bots lapse** (stop playing, "last seen days ago", never matched): a roster that is always active looks fake.
- **Names must be unique**: the first deployed roster had two bots named "NightShot"; the later one is renamed
  by `ensureBots`. This changes that bot's derived collection (nothing showed it before profiles existed).
- **Admin lists real players by default**; bots are `kind: 'bots'` (merging 60 bots into page one broke paging).
- **Store/privacy:** the listing and privacy policy should say matches can include computer-controlled opponents.

---

## Admin panel: Firestore `config/*` docs, a ban doc, a static page
**Date:** 2026-12-13. Owner asked for an admin panel.

- **`config/*` docs, not Firebase Remote Config.** Remote Config is not built, and the server already reads
  `config/ads` and `config/anticheat` with fail-safe defaults (missing or malformed means test ads, default
  anti-cheat). The panel edits those same docs, so nothing about how the server reads them changed.
  Economy tunables stay compile-time constants for now: the same pure engine runs in the browser build and
  `economy.test.ts` pins its numbers, so making them editable needs its own design.
- **A `bans/{uid}` doc, not just disabling the Auth user.** A disabled user's ID token stays valid for
  about an hour. `eco` and `photonAuth` read the ban doc on every call, so a ban works at once. The cost is
  one extra read per `eco` call.
- **A static page, not a bundled app.** `site/admin.html` + `admin.js` need no build step and match the other
  `site/` pages. The gate is in the `admin` function (claim + Google provider + recent sign-in for writes),
  never in the page.
- **Live ads need the typed words `GO LIVE`.** Closed-test devices got an account banned for live ads
  before; flipping the switch should be deliberate. Testers in `testUids` still get test ads.
- **Support is its own claim and the lower role wins.** `admin: true` keeps meaning the owner (so the existing
  setup and `grant-admin.mjs` keep working); the limited role is `adminRole: 'support'` and takes precedence if
  both are present, so a downgrade done by setting the new claim cannot be undone by a leftover `admin: true`.
  Only the server decides (a per-action `owner` flag in `ACTIONS`); the page merely hides buttons.
- **Editable economy numbers, built in slices: match rewards and chest contents first (2026-12-13).** The server sends the effective numbers on `load` and the tour cards and chest popups draw from them, so the screen and the payout agree after the next app open. The bounds are a quarter to four times the default so a typo cannot break the economy; an invalid doc is ignored as a whole. Bot accounts and the Shop's deal prices and upgrade costs stay constants until their own slices.
- **(History) Editable economy numbers were first designed, deliberately not built.** The server half alone makes the app show one
  price and charge another (21 UI files read `data.ts` directly), and the client half is a cross-app change that
  needs a device pass. Spec: `docs/superpowers/specs/2026-12-13-economy-overrides-design.md`.
- **Admin lists are read-only and read the catalog from the code.** `catalog.get` returns `data.ts` as deployed rather than a copy in Firestore, so the page can never show numbers the server is not using. Ownership counts are a capped scan stored in `stats/catalog` instead of a count per request (a scan reads every save).
- **Resetting a device releases the lock, it does not kick.** After `players.resetDevice` the holder is not
  signed out; see ONLINE_AND_ACCOUNTS.md §1.z for why.
- **Match records are logging only, and a deleted player's uid stays in them.** `winner`/`reason`/`payouts`
  are written beside the referee's data and never read by it, so payouts and the pinned numbers cannot move.
  On account deletion the uid is left in `matches/` (unlike `purchases`, which gets `'deleted'`): rewriting
  `players` would break the per-opponent pair counts and the concession logic, and a random uid with no
  account behind it names nobody. Instead the records expire after 90 days (`expireAt` TTL) and the privacy
  pages say so. `winner: null` means disputed or unverified, not a draw.

---

## Bows and arrows change gameplay; the bow is drawn as its own layer
**Date:** 2026-11-30. Owner decision. **Reverses** ECONOMY.md §1 "Equipment (bats, balls) ❌".

After Cricket League's Bats/Balls tabs, the owner wants equipment with real strength, used up like
CL's balls (Starter ∞, others counted, 1 use per bot/online match), in online duels too. The old
objection (a second power curve doubles pay-to-win pressure) is handled by:
- **Caps:** the Legendary pair is −12% draw, +8% speed, +15% damage, −40% wind, well under an
  archer's level-10 +36% damage / −27% draw. Headshots still always kill.
- **Power counts gear**, so bots are matched with it; the signed loadout carries it online.
- **Money and gems never buy uses** (halal rule 2): chests, the free spin, Target Smash and a
  coin-priced deal only.

**The equipped bow must be visible in the duel** (owner choice over "card only"), so archers are
re-drawn **without** a bow and the bow is a separate sprite at a per-pose hand anchor, with the
string drawn in code. Archers still on old art keep their painted bow and get no bow layer
(`ArcherDef.bowLayer`), so no one shows two bows during the switch. Spin & Win is **free only**:
CL sells spins for money, which halal rule 2 forbids. Art is generated in Google Flow on the
owner's mdsahal.info account.

---

## Photon: Chennai, Firebase-verified players, native Google picker on Android
**Date:** 2026-11-28.

- **One Photon region, `in` (Chennai)**, for every player: closest to the first players
  (Bangladesh) and a small player base isn't split across regions. Far-away players get more ping,
  acceptable for a turn-paced duel.
- **Photon Custom Authentication through `photonAuth`** (owner choice over "trust the client"):
  the Photon UserId is the Firebase uid Firebase vouches for, so nobody can sit in a room as
  someone else and players without the game can't use the 20-player plan. Anonymous Photon
  clients are off, so a build without Firebase can't play online over Photon (it gets the bot).
- **`photon-realtime` from npm** (Exit Games). Its npm build forces Node's `ws`; Vite aliases `ws`
  to the browser WebSocket and `photonSdk.ts` resets the SDK to the native socket.
- **Android Google sign-in = native picker + JS SDK link** (`skipNativeAuth`): one Firebase user
  model for web and app (conflict handling, delete re-auth). Firebase JS moved 11 → 12 for the
  plugin. Never resolve a promise with a Capacitor plugin object (`await` calls `.then()` on it).

## Live Firebase project: `stick-archer-ea654`, everything in asia-south1
**Date:** 2026-11-28.

- **Region: asia-south1 (Mumbai)** for both Firestore and the `eco` function — the closest Google
  region to the first players (Bangladesh). The function was `us-central1` before; a function in a
  different region from its database adds a cross-continent hop to every call. The Firestore
  location can never change, so moving later means a new project.
- **`maxInstances: 10`** on `eco`: a bug or abuse spike queues/fails instead of scaling the bill
  without limit. Raise it when real traffic needs more.
- **`.firebaserc`: `default` stays `demo-stick-archer`** (emulator only, can't reach a real
  project); the live project is the `prod` alias, so every live command says `--project prod` on
  purpose.
- Container images older than 1 day are deleted (Artifact Registry cleanup policy) so storage
  stays inside the free tier.
- The production loadout private key exists only as the `LOADOUT_PRIVATE_JWK` secret (no copy on
  disk). To rotate: `gen-loadout-key`, set the secret, update `VITE_LOADOUT_PUBLIC_JWK`, redeploy.

## Android: Capacitor, com.mdsahal.stickarcher, landscape immersive

**Date:** 2026-11-28. Owner decisions (app ID follows the owner's other Play apps, `com.mdsahal.*`).

- **Capacitor 8**, not a Trusted Web Activity (needs hosting, no offline) or Cordova; the
  `android/` project is committed, the web build inside it is not.
- **Landscape only + immersive fullscreen** (`MainActivity`), matching the game's 16:9 layout;
  wider phones get side bars from Phaser's FIT scaling.
- **Back button:** popup → close, match → pause, HOME → leave the app, other screens → HOME
  (`src/native/back.ts`, pure and tested).
- **Splash is solid royal blue + the icon badge**, not the menu photo: photographic PNG splashes
  added ~10 MB to the APK. Portrait splash drawables are deleted (landscape-locked app).
- **Honest limits instead of broken buttons:** Google sign-in shows "Coming soon on Android"
  (the popup flow can't run in a WebView); CHALLENGE is disabled without a cross-device
  transport (no SharedWorker in the Android WebView, Photon not built).
- No keystore is created by tooling; release signing reads the owner's git-ignored
  `android/keystore.properties`, which the pre-commit hook also blocks.

---

## Friends: Firestore presence, FRIENDS tab, no XP past the cap

**Date:** 2026-11-28. Owner decisions (scope "all of ECONOMY.md §10"; FRIENDS as a 5th tab).

- **Presence is a Firestore heartbeat** (60 s; offline after 150 s), not the Realtime Database
  that ECONOMY.md §14.1 named: one database, the emulator already runs it, and online /
  in a match / offline is all the list shows. The server writes level/archer/power into it so a
  modified client can't show a fake level.
- **All social writes go through the `eco` function** — gifts pay coins and progress goals, so
  the server must decide them; players only read their own `social` doc and their invites.
- **Friendly duels pay no XP past the 40/day cap** (normal matches still give XP there): XP gives
  level-up coins and gems, so two friends must not be able to farm it.
- **Friend challenges are rolled only with accounts** — local-mode players can't have friends.
- A friendly duel keeps `mode: 'online'` in the game scenes (networking, rematch) with a
  `friendly` flag; only the economy report uses mode `friend`.

Spec: `docs/superpowers/specs/2026-11-28-friends-design.md`.

---

## Anti-cheat: bounded farming, offline pays nothing

**Date:** 2026-11-28. Owner decisions.

Bot and practice matches are simulated on the phone, so no server can know who won them; the
goal is **bounded farming** — a modified client earns at most what a dedicated honest player can
(the daily caps), not zero cheating. Hence: a server **ticket** per match, a 20 s minimum match
length, single-use tickets; online duels pay only when **both** players' reports agree (two
claimed wins pay both as a loss; a silent opponent for 5 min counts as a forfeit). **Offline
matches pay nothing** and only count in the win/loss record (owner: "no reward on offline match,
only stat") — this replaces "offline matches queue and pay on reconnect" from the server-economy
entry below. Archer levels in duels come from **server-signed loadouts**; a missing or forged
one plays at **level 1** rather than refusing the match. Not addressed: a hacked host inside its
own match. Spec: `docs/superpowers/specs/2026-11-28-anti-cheat-design.md`.

---

## Server-authoritative economy

**Date:** 2026-11-28. Owner decision. **Supersedes** "Economy balances are client-trusted
plaintext JSON — accepted, but only until IAP" (below) for signed-in players.

The server owns every balance: one callable Cloud Function `eco` (an `action` name, not 15
functions) runs the same pure engine the device uses (`src/economy/protocol.ts` → `Economy`)
inside a Firestore transaction on `economy/{uid}`, which clients can read but not write. Choices:

- **Predict, then confirm:** deterministic actions apply on the device at once and the server
  confirms (a refusal rolls back); actions with a roll wait for the server. Keeps the screens
  synchronous and instant without trusting the device.
- **Versioned snapshots:** answers older than the state already shown are ignored, except a
  `load`, which is a full resync. A guest → Google transfer bumps the version past both accounts.
- **Offline:** matches queue (max 20) and pay on reconnect; spending is refused. Simpler and safer
  than replaying offline spending.
- **Fresh start:** local progress from before accounts is not uploaded — it can't be trusted.
- **No Firebase config → local economy**, unchanged, so the game still runs anywhere.
- Cloud save (`profiles/{uid}`) shrank to preferences only; the add-the-deltas merge is gone.

Spec: `docs/superpowers/specs/2026-11-28-server-economy-design.md`.

---

## Meta screens: navy/gold → royal blue

**Date:** 2026-11-28. Owner decision. **Reverses** the "Pack C navy/gold" palette lock
(`designs/DESIGN_CONSISTENCY.md` rule 1, `designs/moodboard_cl/README.md`) for the Phaser meta screens.

The owner wants Cricket League-level polish, and the dark navy/gold menus read as flat and dark
next to it. Home, Archers, Shop, Goals, popups, Matchmaking and Result moved to a royal-blue
palette with full-portrait archer cards, bright shop tiles, separate gem/coin pills and raised
tabs. **Kept:** landscape layout (the duel needs the width) and the in-match HUD. Panels are baked
into canvas textures (`phaser-game/src/ui/paint.ts`) because Phaser's gradient fill doesn't work
on rounded rects. Archer cards use bust portraits generated in the owner's Google Flow project (all male, by owner
request), with each archer's rarity colour as the background so they blend into the card; the
sprite-crop fallback in `src/ui/paint.ts` stays for any archer without one (`src/ui/portraits.ts`). Spec: `docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md`.

---

## Unity project removed — the Phaser build is the game

**Date:** 2026-11-27. Owner decision. **Supersedes** "Phaser web build" below on one point: Unity
is no longer kept alongside as the art source.

The Phaser build (`phaser-game/`) now covers everything the Unity version did plus online duels,
accounts and the economy, so the Unity project (`Assets/`, `Packages/`, `ProjectSettings/`, its C#
code, Unity-only docs, build leftovers) was deleted rather than maintained twice. What was kept:
the decision log, the Cricket League study, art prompts, UI mockups and specs (`designs/`), and the
raw generated art packs. `phaser-game/public/assets/` is now the art source of truth, and
`scripts/import_art.py` (which cropped art out of `../Assets`) was removed with it. The gameplay
rules from the Unity-era `GAMEPLAY_SYSTEMS.md` are summarised in `PROJECT_DOCUMENTATION.md` §4–5.

**If you need something from Unity** (an original high-resolution sprite, a C# reference
implementation): `git show <commit before removal>:Assets/...`.

---

## Phaser economy: strong upgrade power, balanced by headshots and Power matchmaking

**Date:** 2026-11-27. Owner decision. **Reverses** `FEATURES_COINS_GEMS_LEVEL.md` §3.5
("+2% per level, deliberately shallow") for the Phaser build.

Upgrades now follow Cricket League: by level 10 an archer has +45% health, +36% damage and −27%
draw time. A maxed Legendary has ~5× a starter's Power rating. The shallow design was fairer but
gave little reason to collect and spend. Strong power is kept in check by:

- **A headshot always kills**, whatever the target's health.
- **Matchmaking by Power** (±15%, widening), with disguised bots generated at the player's own
  Power.
- **Everything gems buy, play earns.** Payers are ~2.5× faster in the pacing model, not in a
  different game.

Upgrade **coin** costs now double per level like card costs. At today's coin income the old
linear table was paid off within days. The `power_delta` and upset-rate metrics
(`phaser-game/docs/ECONOMY.md` §15) are how we'll know if this tips into pay-to-win. Full design:
`phaser-game/docs/ECONOMY.md`.

---

## Phaser economy: the server owns every balance (Firebase Cloud Functions)

**Date:** 2026-11-27. Owner decision; resolves `FEATURES_COINS_GEMS_LEVEL.md` §13 #7.

Before any real-money sale, coins, gems, cards, archer levels, chests and goals move to
server-write-only Firestore fields changed only by Cloud Functions. Google Play receipts are
verified there, and refunds are clawed back. The client-side three-way merge
(`phaser-game/src/account/merge.ts`) stays only for preferences. Online matches carry a
server-signed loadout so nobody can claim an archer they don't own. This needs Firebase's
pay-as-you-go plan (roughly $50–100/month at 10k daily players). Detail: ECONOMY.md §13.

---

## Phaser economy scope: challenges, achievements, friends in; leagues and season pass later

**Date:** 2026-11-27. Owner decision.

In addition to the Cricket League core (cards, archers, tours, chests, deals, shop, ads), the
Phaser economy includes daily/weekly challenges, achievements, and friends with private duels and
gifts. Private duels pay XP only, so two friends can't farm coins. Trophy leagues and a season
pass are deferred. The design leaves room for both without changing existing tables.

---

## Online duel: a lost connection is a loss, and refereeing never waits for the screen

**Date:** 2026-11-27. Phaser build (`phaser-game/src/net/`).

- **Dropping out for more than 15 s counts as a loss, with no rewards, even if the opponent dropped
  too.** With no server, nobody can tell who disconnected first. Treating it as "no contest"
  would let anyone dodge a losing match by turning Wi-Fi off. The design doc's original C8
  ("both drop → void") was changed to this.
- **Match logic runs on the network timer, not Phaser's render loop.** Phaser stops rendering in
  a hidden tab, and the host's device referees hits. When drawing stalls, the network tick runs the
  simulation instead, so a host in a background tab doesn't freeze the match for the opponent.
  Found in two-tab testing, where the hidden guest tab ran at 1 fps.

---

## Phaser build backend: Firebase for accounts, Photon for duels, no game server (yet)

**Date:** 2026-11-27. Owner choice, over Nakama (one self-hosted server) and Supabase + Colyseus.

Firebase gives guest accounts that link to Google and a cloud save; Photon (the existing vendor)
runs matches. Nothing to host, and both have free tiers. The cost is that there is **no
authoritative server**: the room's host device referees hits, so a hacked host could cheat. That's
accepted for launch and must be revisited before any real-money rewards. When no opponent is
found within a random 10–15 s the player gets a **disguised bot** (as in Unity), by owner decision. The
wait was a fixed 10 s until 2026-11-28; the owner had it randomised per search (and the search
clock removed from the screen) so a bot never arrives at a tell-tale moment; such matches
must never count toward a ranked leaderboard. Full design and edge cases:
`phaser-game/docs/ONLINE_AND_ACCOUNTS.md`.

---

## Phaser web build: a parallel from-scratch version in `phaser-game/`

**Date:** 2026-11-27. Owner request after six months of AI-assisted Unity work that still wasn't
where they wanted it.

**Decision:** build the game again in TypeScript + Phaser 3, alongside (not replacing) Unity, so the
two can be compared. Chosen over Flutter (built for app UI, weak game physics, no Photon SDK) and
Three.js (a 3D renderer, not a game engine; this game is 2D). The main reason is verification:
the whole game is plain code, runs in a browser, and has a test suite, so an AI agent can run it,
screenshot it and fast-forward full matches itself instead of driving the Unity Editor by hand.

Art is imported from `../Assets` by `phaser-game/scripts/import_art.py`, so Unity stays the art
source. Rules and constants are ported from GAMEPLAY_SYSTEMS / §5, with these deliberate changes:

- **Wind is felt and shown.** Unity applied `AddForce(wind × fixedDeltaTime)` to a 0.5 kg arrow —
  at most ±0.32 m/s², not noticeable — and had no wind HUD. Here it is ±1 m/s², shown with a value.
- **AI aims at the middle of the hitting window.** Taking the first angle that hits grazed the feet
  (15 damage): Hard hit ~15% of shots and matches ran 2–3 minutes. Mid-window shots land on the
  body and survive aim noise (Hard ~90–100%, Normal ~40–90%, Easy ~15–40%).
- **Both archers reset to full HP each round** (Unity reset only the one who died).
- **Characters are drawn 2.0 units tall** (Unity 1.8 read small on a phone); hit zones scale with it.
- **Round start is gated on the scene clock, not the "ROUND N" banner tween,** so matches can be
  stepped deterministically (tests, a future lockstep netcode).

---

## Casual-game type: Lilita One game labels alongside Inter

**Date:** 2026-11-27. Applies to Settings and Daily Rewards; other screens still Inter.

The design system specified **Inter only** (weights 500–900). Next to the painted chests, enamel
buttons and gold frames, Inter read as an app font, not a game font — the owner's reference
(Cricket League shop) uses a rounded display face, white with a thick dark outline and a hard
shadow. **Decision:** add **Lilita One** (SIL OFL 1.1, licence at
`Assets/Art/UI/Fonts/LilitaOne-OFL.txt`) as the display face for titles, CTAs, pills and reward
amounts; keep Inter for body copy, subtitles and timers. The outline + shadow is one shared
material preset, so labels batch and the `UNDERLAY_ON` variant ships in builds.

**Kit button labels are replaced, not restyled.** `CLChromePolish` gives every button label an
outline, which makes TMP create a per-label Inter material instance. After swapping that label to
Lilita, the CanvasRenderer kept drawing with "Inter ExtraBold SDF Atlas Material (Instance)"
(confirmed by logging it) while `fontSharedMaterial` already read Game Label — Lilita glyph UVs on
the Inter atlas, i.e. scrambled CLAIM text. Re-assigning the material, guarding the deferred
outline calls and re-instancing the material all failed in Play mode. A fresh TMP object
(`UIFontProvider.FreshButtonLabel`, old label kept inactive as `Label_Kit`) has none of that
history and rendered correctly first time. Don't "simplify" this back into an in-place restyle.

**Why not swap the whole app to Lilita now?** Rolled out per screen so it can be judged before it
touches the HUD and in-match text, where Inter's density matters.

---

## AI falls back to weaker charges when full power can't land the shot

**Date:** 2026-11-27. Fixes the "match stall" (`designs/UI_AUDIT.md` §1.5).

`AIController` had been simplified to **fixed full power** (only the angle was searched). That left
some rounds with no solution: `WindSystem` rolls gravity 0.5–1.5× per round, and in a low-gravity
round with the target below the muzzle and the centre pillar blocking flat shots, every arc that
clears cover overshoots at 18 m/s. The AI then fired the same flat shot into the pillar every ~3 s
for as long as the player stood still, so rounds — and with them every economy reward — never
ended. A second mode accepted a full-power arc with error ~1 (threshold 1.6) that never actually hit.

**Decision:** keep full power as the default (it is what the difficulty tuning was done at), but if
the best full-power error is above 0.6, also search charges 0.9 → 0.1 and take the lowest-error shot.
Weak shots get the difficulty's charge noise; full-power shots still have none.

**Why not just lower the acceptance threshold or widen the angle range?** The 5° floor matches the
bow's real range, and a tighter threshold alone only relabels failures — in the unsolvable geometry
there is *no* full-power arc to choose. Power is the missing degree of freedom (the same one the human
has), and the pre-simplification solver used it.

**How to apply:** don't reinstate "AI always full power". If AI accuracy feels off, tune
`GoodError` / `AcceptError` in `AIController`, not the power range. Verified with gravity forced to
its minimum; if `WindSystem` gravity limits change, re-check low-gravity rounds.

---

## HUD thumb layout: charge meter bottom-right, fire button bottom-left

**Date:** 2026-08-05. Owner direction ("place the charge meter on bottom right and also add a round
button on bottom left"). Board: [`designs/05_game_hud.svg`](../designs/05_game_hud.svg),
spec [`designs/specs/05_game_hud.md`](../designs/specs/05_game_hud.md).

**The button routes through `TouchControls`, not the archer.** `HudFireButton` calls
`TouchControls.SetHoldFromButton`, which is a real dependency and not indirection for its own sake:

- `TouchControls.HandleTouches` drops any touch whose `Began` phase is over a UI graphic
  (`IsPointerOverUI`). A button that spoke to `Archer`/`ArcherLocal` directly would work, but the
  same press would also be invisible to the component that owns `isHolding`, so the two paths could
  disagree about whether the bow is drawn.
- `GameManager` and `PracticeGameManager` both do `touch.enabled = false` at match end. Routing
  through `TouchControls` means that one switch silences the button too. A *release* is still
  honoured while disabled, otherwise disabling mid-hold would leave the bow permanently drawn.

The button is a second entry point to the existing gesture, not a new input scheme — holding
anywhere on the arena still fires, and the AI path is untouched.

**Built at runtime, not only in the kit.** `GameUISetup.EnsureFireButton()` creates `FireBtn` on
`Start`, mirroring `UIPrefabKitBuilder.BuildHUDFireButton()`. Baked `GameArena.unity` has no such
node, and the HUD there is a scene hierarchy, so a kit-only button would simply not exist in the
shipped scene until someone re-ran the builder.

**Meter geometry is scaled, not re-hardcoded.** The meter shrank 720×194 → 520×140 to leave the
corner room. `hud_shell_charge` is painted with its trough at 528×28, so every inner number is now
derived as `native × (width / 720)` in both `GameUISetup` and the kit builder; hardcoding a second
set of numbers is how the fill drifts off the painted trough. Point sizes are the exception — they
are floored at 13, because a straight 0.72× put `MAX!` and `RELEASE TO FIRE` at 10pt.

**Placement moved to the outer slot.** `EnsureChargeMeter` nests the kit meter inside the scene's
`ChargeMeter` slot, and that slot was an 800×80 bottom-centre rect left over from the pre-kit HUD.
Corner-anchoring only the nested meter put it in *that slot's* bottom-right — still centre screen.
`PolishChargeMeter` now moves the slot and stretches the meter to fill it.

---

## Design boards: vector plates, painted button shells

**Date:** 2026-08-05 (amended same day). Spec:
[`docs/superpowers/specs/2026-08-05-ui-chrome-consistency-design.md`](../docs/superpowers/specs/2026-08-05-ui-chrome-consistency-design.md).

**Reverses** the 2026-08-03 exception that left `17_chests.svg` on painted
`panel_shell_modal.png`. All screen boards use the vector plate recipe from
[`designs/DESIGN_CONSISTENCY.md` §2.0](../designs/DESIGN_CONSISTENCY.md) for cards and modals.

**Buttons:** boards use the existing enamel assets
`assets/chrome/btn_shell_{primary,success,danger,gold,warning}.png` with
`preserveAspectRatio="none"` — those pills are authored to stretch. An earlier draft of
this pass drew CTAs as pure vector gradients; the owner asked to keep the painted button
assets as the board source of truth (they already match Unity). Secondary/ghost stays a
hollow white stroke; disabled = shell at group opacity 0.4.

Dim overlays on boards are locked to `#000000` @ `0.65`.

---

## One plate recipe for every modal and every card

**Date:** 2026-08-03. Requested by the project owner ("all the modals should be consistent, all
the cards should be consistent"). Recipe + tokens:
[`designs/DESIGN_CONSISTENCY.md` §2.0](../designs/DESIGN_CONSISTENCY.md).
**Superseded in part on 2026-08-05** — see "Design boards: vector chrome only" above
(the `17_chests` painted-shell exception is gone).

An audit across the 19 screen boards found the same component drawn a different way almost
every time:

- **Painted shells stretched to whatever the slot was.** `panel_shell_card.png` and
  `panel_shell_modal.png` are both 360x512 (aspect 0.70). They were drawn at 0.81, 0.89, 0.94,
  1.11, 1.18, 1.25, 1.37, 1.40, 2.83, 4.00 and **7.43** — the results score strip was a 10.6x
  warp. Only `17_chests.svg` (400x560 = 0.71) was near native.
- **Seven corner radii** for one component class: rx 22, 24, 26, 28, 30, 32, 34.
- **Three dim opacities** on modals: 0.65, 0.70, 0.72 — while §4 of the guide says 65%.
- **Orphan plate fills** `#1B2038`, `#12172A`, `#161B30`, `#171C30` plus a private
  `cardBg` gradient in `13_roster.svg` that was a near-duplicate of `gPanel` — all against
  rule 1, palette lock.

**Decision:** one vector recipe for both — `gPanel` fill + `cardSheen` + a 3px white @ 30%
hairline. A modal is that plus a 65% dim, a 6px gold top accent and `shadowDeep`. No painted
shell on a plate whose aspect is not the art's own.

**Radius keys off the SHORT side** (<= 320 -> `rx 24`, above -> `rx 32`), not the long side or
the area. A long-side rule splits cards that sit in a row: the 268x400 gem pack and the 268x428
"most popular" next to it would have taken different radii and stopped reading as a set.
Stadium shapes are explicitly exempt — the HUD player capsule (540x120 `rx 60`) and ghost pill
buttons are `rx = height/2` by design.

**`gPanelDeep` is new** (`#1A1F33 -> #0E1220`) as the locked / empty / recessed counterpart to
`gPanel`, so "this card is not yours yet" is one token instead of four hand-picked hexes. It is
now in the standard defs block.

**Historical note:** this entry originally left `17_chests.svg` on painted
`panel_shell_modal` because 400×560 was near-native. That exception was removed on
2026-08-05 — every board uses the vector plate recipe.

---

## 05_game_hud.svg was rebuilt from the builder — and moves the pause button off P2's medal

**Date:** 2026-08-03. Spec: [`designs/specs/05_game_hud.md`](../designs/specs/05_game_hud.md).

The previous `05_game_hud.svg` was **lost** — destroyed by a `git checkout` of unstaged work
during the button-label pass earlier the same day. It is not recoverable: nothing in the object
DB, no stash, no snapshots. The current file is a **reconstruction**, not the original art.

What makes the reconstruction trustworthy is that every HUD position was re-derived from
`UIPrefabKitBuilder.BuildScreenGameHUD()` / `BuildHUDPlayerPanel()` / `BuildHUDChargeMeter()`
rather than eyeballed, and two independent records agreed with it: the surviving hotspot
coordinates in `designs/index.html` (`RoundBadge` 168x52 at 876,16 and pause 88x88 at x 1812)
match the builder exactly.

**The one deliberate divergence — the pause button.** The builder anchors `P2Hud` (540x120) and
`PauseBtn` (88x88) to the *same* top-right corner at `(-20,-20)`. P2's mirrored score medal
lands at x 1796-1884 and the button at x 1812-1900, so the button covers the opponent's score
for the whole match. `specs/05_game_hud.md` repeated the same anchor for both and hid it. The
board now draws pause at `(1812,152)`, below the panel; the spec and the prototype hotspot were
moved to match, and the builder change is tracked separately. Board and build disagree here on
purpose until that lands.

**Why most wide HUD plates are vector — but charge uses the painted shell.**
`hud_shell_player/_round/_wind` are 512x288 (1.78). SVG has no 9-slice, so stretching those
to HUD sizes warps them — they stay vector on the board. `hud_shell_charge` is 512x138
(aspect 3.71); drawing it at **720×194** (never 720×72) keeps that ratio, so the painted
shell is used in Unity and on the board. At 720×72 the gold rim, recessed well and tick
marks crushed into a flat grey pill (Play-mode bug, 2026-08-05). Fill uses white
`pill_bar` tinted green→gold→red — never `hp_full` (sprite×tint turned max charge olive).
`hud_shell_score.png` is also painted: 512x512 on an 88x88 medal is an exact match.

**The gameplay layer is the real arena, not a mock** (second pass, same day, at the owner's
request). It draws `ArenaGenerator.BuildRandomized()` + `SpawnProps()` through the actual game
camera — `GameArenaBootstrap` sets `orthographicSize` 5.5 at the origin, giving 11 world units
of height and `1080 / 11 = 98.18` px per unit:

    screenX = 960 + worldX * 98.18        screenY = 540 - worldY * 98.18

So the board carries the ground strip hung from `groundY = -4.5`, both `platform_top` spawn
platforms at world -/+5.5 (3.5 x 0.6 units, heights rolled per round from -2.8..1.4), the
`platform_pillar` blocker capped at 1.8 wide, and the two 0.6 crates at -/+3.0 — all from
`Assets/Art/Platforms/`, mirrored into `designs/assets/platforms/`. The archers are the real
sheet sprites (`designs/assets/sprites/`, 1080x1440 @ 512 PPU = 2.11 x 2.81 units), feet planted
on their platform surfaces. The first pass had stood two copies of the *menu* `hero_cutout.png`
on a painted ring with no platforms, no pillar and no props; using the real sprites also fixed
P2's arena figure disagreeing with the Soldier avatar in its own HUD panel.

**One randomised element is frozen for the board:** platform heights differ every match, so the
board draws one representative roll (p1Y -1.2, p2Y +0.4) and says so in the file.

---

## Screen boards render only player-facing text — annotation lives in XML comments

**Date:** 2026-08-03. Requested by the project owner. Inventory of what came off:
[`designs/DESIGN_CONSISTENCY.md` §2.2](../designs/DESIGN_CONSISTENCY.md).

Every board carried a caption strip (`01 — MAIN MENU · 1920x1080 · design source of truth ...`),
and several also carried spec notes drawn as UI: dashed "hidden at runtime" ghost slots, a
round-colour swatch legend, an audit exhibit comparing two disabled-button treatments, raw
formulas (`ceil(64 min / 10) = 7 gems`), and designer rationale set as body copy.

**Why that was wrong:** a board's job is to be a picture of the game. Text a player will never
see makes the board unusable as a visual reference, hides real layout problems behind
decoration, and risks a note being built as if it were copy. The information itself is worth
keeping — it just doesn't belong on the canvas.

**Decision:** rendered `<text>` on a screen board is text a player sees. Everything else moves
into XML comments, which document the same fact and never render. The caption survives as
`<!-- BOARD: ... -->` at the top of each file; the prototype shell already prints each board's
title and status in its own header, so nothing is lost in navigation.

**The line, since it is a judgement call:** onboarding and status copy a real game would print
stays ("Win a match to earn a chest", "Cards drop from reward chests", "Daily deals refresh in
6h 12m"). Anything addressed to the team rather than the player goes.

**`00_design_system.svg` is exempt** — it is a reference sheet, not a screen. Its labels *are*
its content; stripping them would empty the file.

**What this exposed, and why the hole was left alone:** with the dashed RESUME / SETTINGS
ghosts gone, the pause card has a visibly empty band under QUIT TO MENU. That is accurate —
`PauseMenuUI.ApplyQuitOnlyLayout()` hides both buttons and moves quit into the middle slot but
never resizes the card, so the shipped card really is that tall for one button. The board was
left honest rather than tightened; fixing it is a code change, not a board change.

---

## Never stretch a painted shell with `preserveAspectRatio="none"` — draw the plate in vector

**Date:** 2026-08-02. Requested by the project owner ("the rail cards don't look good").
Recipe: [`designs/DESIGN_CONSISTENCY.md` §3 "Entry card"](../designs/DESIGN_CONSISTENCY.md).

The four main-menu rail tiles painted their plate with `panel_shell_card.png` at
`320x164, preserveAspectRatio="none"`. That PNG is close to square, so the non-uniform scale
fattened its painted gold top band and squashed the corner arcs — the tiles read as warped,
and no amount of adjusting the contents fixed it, because the frame itself was the problem.

**Decision:** a painted shell may only be drawn at (or near) its native aspect. Anything that
has to flex to an arbitrary box gets built from vector primitives instead — here the card
recipe already in this guide: `gPanel` fill + sheen + hairline stroke + a clipped accent bar.

**Update 2026-08-05:** boards keep `btn_shell_*.png` for CTAs (owner direction); only card
/ modal plates stay vector.

**Update 2026-08-05 (results):** Victory/Defeat score + rewards cards must use the same vector
plate recipe at runtime. `UIManager.PolishResultChrome` previously 9-sliced `panel_shell_modal`
onto 960×240 / 1040×140 slots — that warped the painted frame and read unprofessional next to
enamel CTAs. Runtime now applies `Rounded32` + `BgPanel` + white@30% hairline (see
`docs/superpowers/specs/2026-08-05-results-chrome-parity-design.md`).

**Two other things the same pass fixed, worth not undoing:**

- **Painted art in every medallion.** `bow.png` and `globe.png` are 1.7k and 4.4k flat white
  glyphs; they sat beside the painted `chest_mega.png` and `gem.png` and made the left rail
  read cheaper than the right. ARCHERS now wears `avatar_p1.png` — the player's own archer,
  which is also better information — and TOURS wears `trophy.png`. When a tile needs an icon,
  reach for painted art that already exists before adding a line glyph.
- **The accent colour rides the top bar, medallion ring and meter, never the frame.** The old
  tiles were all gold-framed and competed with the 104pt gold title directly above them.

**Footprint is deliberately unchanged** (320x164 at x=40/1560, y=300/496) so the prototype
hotspots in `designs/index.html` keep lining up. Keep it that way, or update `FLOW` there too.

---

## Button labels centre on the whole plate, even when an icon sits on the left rail

**Date:** 2026-08-02. Requested by the project owner. Rule + exceptions:
[`designs/DESIGN_CONSISTENCY.md` §2.1](../designs/DESIGN_CONSISTENCY.md).

The boards used to nudge a button's label right whenever the button carried an icon — REMATCH
sat at x=248 on a 460-wide plate, MAIN MENU at 252, RETRY at 164 on a 280-wide plate. The
intent was to optically centre the label within the space *left over* beside the icon.

**Why that was wrong:** it makes every button's label land somewhere slightly different, so a
row of buttons has no shared centreline — and the offset has to be re-derived by hand from the
icon's width every time a label or an icon changes. The reference the owner supplied (a casual
mobile CTA) centres the label on the plate and lets the icon float on the left rail.

**Decision:** label `x = W/2`, `text-anchor="middle"`, always. Baseline is
`H/2 + 0.36 × font-size` (optical centre for all-caps Inter, not the box centre). Icon goes on
the left rail at `round(0.06 × W)`. Labels wear a `btnLabelShadow` drop shadow — the light
variant (`btnLabelShadowLight`, white) on gold plates, because a black shadow on gold reads as
dirt rather than depth.

**Two exceptions, and only two**, both where centring would collide with the icon: currency
medallion pills ≤120 wide (`13_roster.svg` dual-price), and the compound rewarded-ad offer
strips on `08`/`09`/`12`, which are banners with a divider and their own value chip rather than
single icon+label buttons.

**How to apply:** when a plate needs both a cost cluster and a verb, compress the cost onto the
left rail rather than sliding the verb off centre — that is what `14_archer_detail.svg`'s
UPGRADE does. The Unity recipe mirrors this: the label stretches to the full button rect with
Center alignment, and is never laid out after the icon in a HorizontalLayoutGroup
([`specs/00_foundations.md` §4A](../designs/specs/00_foundations.md)).

---

## Design boards are the plan, not a snapshot — no parallel "target" variants

**Date:** 2026-08-02. Requested by the project owner. **Reverses the split introduced earlier the same day.**

`designs/` briefly carried two boards for two screens: `01_main_menu.svg` /
`01_main_menu-target.svg`, and the same pair for character select. One documented what ships,
the other what we intend to build.

**Why that was wrong:** it is the same failure mode as duplicated status tables. Two artefacts
describing one screen means every future change has to be made twice, and the moment one is
updated alone they disagree — with no way to tell which is current. It also asks the reader to
know which file to trust before they can read either.

**Decision:** one board per screen. Every SVG in `designs/` is the **design we are building**.
What is actually implemented lives in `PROJECT_DOCUMENTATION.md` §3 and nowhere else — which
is already the repo's rule for status. Each merged board's header comment separates
**SHIPPED TODAY** from **PLANNED** so the reconciliation detail isn't lost.

**How to apply:** don't create a `*-target.svg`, `*-v2.svg` or `*-new.svg` alongside an existing
board — edit the board. If you need the old look for comparison, that is what git history is
for. The prototype gallery marks partly-built screens in purple; the dot is a reading aid, not
a status source.

---

## Archer cards drive upgrades — full Cricket League parity, reversing the coins-only decision

**Date:** 2026-08-02. **Approved design, not yet implemented.** Requested by the project owner.
**Reverses an earlier decision recorded the same day.** Design: [`FEATURES_COINS_GEMS_LEVEL.md` §3](FEATURES_COINS_GEMS_LEVEL.md).

An earlier entry (now replaced by this one) chose **coins-only** upgrades and explicitly
rejected Cricket League's duplicate-card system on build-cost grounds. The project owner's call
is to match Cricket League on the economy, so cards are in.

**What changed:** upgrading an archer now costs **cards + coins**, and cards **also unlock**
archers — collect `unlockCards(rarity)` of an archer and it opens without paying coins. Cards
accumulate for archers you don't own yet; that is the point.

**The cost this re-accepts, stated plainly** — these were the reasons to say no, and they are
now scope:
- Chests must roll a specific archer per card, not just a count (§6.2 rarity splits).
- `PlayerProfile` needs a per-archer card array **sized for the whole catalogue**, not the
  owned list — locked archers need somewhere to hold progress.
- Every roster card grows a second progress bar (`17 / 50`).
- Upgrades become partly luck-gated. Mitigated by the shallow +2% stat step (§3.5) and the
  targeted card bundles in the daily deal, so a player can always aim at a specific archer.

**Two rules that keep it fair:** surplus cards on a maxed archer auto-convert to coins, so no
drop is dead; and **money never buys cards directly** — IAP sells gems, gems buy card bundles.

**How to apply:** don't reintroduce a single pooled "shards" balance — cards are per-archer or
the unlock route doesn't work. If someone proposes selling cards for cash to simplify the shop,
that breaks the §8.1 indirection deliberately.

---

## Real money buys gems and nothing else

**Date:** 2026-08-02. **Approved design, not yet implemented.** Spec: [`FEATURES_COINS_GEMS_LEVEL.md` §8.1](FEATURES_COINS_GEMS_LEVEL.md).

The IAP catalogue sells **gems only**, plus a one-time starter bundle and a daily rotating
offer. It never sells coins, archer cards, or archers directly. Gems then buy card bundles, coin
bundles, chest skips and daily deals.

**Why the indirection is worth keeping:** it is Cricket League's structure, and it does real
work. It keeps one currency between the wallet and the roster, so every paid shortcut has a
free equivalent priced in the same gems a player earns from chests and challenges. It also
keeps the store simple — one ladder to price and localise instead of a matrix of item SKUs.

**How to apply:** "just sell the Epic archer for $4.99" is the obvious shortcut and it collapses
this. If a direct-purchase offer is ever wanted, price it in gems and sell the gems.

---

## No "remove ads" SKU — ads are either wanted or fenced

**Date:** 2026-08-02. **Approved design, not yet implemented.** Spec: [`FEATURES_COINS_GEMS_LEVEL.md` §8.2](FEATURES_COINS_GEMS_LEVEL.md).

A $4.99 remove-ads purchase is the reflex SKU for a game with ads. Cricket League doesn't sell
one, and neither do we.

**The reasoning:** our two ad types are built so that neither is worth paying to escape.
Rewarded ads are **opt-in rewards** — the player taps them because they want the coins, so
removing them would be removing a feature. Interstitials are fenced to every 3rd match, never
after an early-session defeat, never in FTUE or the first 24 h (§8.4) — deliberately mild
enough that the annoyance never reaches $4.99 of value.

**The commercial argument, which is the stronger one:** the players most likely to buy
remove-ads are the same players most likely to buy gems. Selling it converts a recurring
interstitial stream *and* a probable gem customer into a single $4.99 transaction, and then
permanently reduces that player's ad revenue to zero.

**How to apply:** if interstitials ever get frequent enough that players ask for a way out,
the fix is fewer interstitials — not an escape hatch sold for cash. Revisit only with real
retention data showing the fences are too loose.

---

## Tours gate content by level; coins gate archers. The Soldier level gate goes away

**Date:** 2026-08-02. **Approved design, not yet implemented.** Reverses the current shipped behaviour.

`RuntimeCharacterSelect` currently requires **both** `level >= 5` **and** 500 coins to unlock
the Soldier. That is double-gating a single unlock: a level-5 player who has saved 500 coins
was blocked, and a coin-rich player was blocked too.

**Decision:** one gate per axis. **Account level** gates tours (the bracket, multiplier and
theme); **coins** gate archers. When the roster lands, `SoldierUnlockLevel` is deleted and the
Soldier costs 500 coins at any level.

**How to apply:** the constant is `RuntimeCharacterSelect.SoldierUnlockLevel = 5` — remove it
rather than setting it to 1, so the pattern isn't copied onto archers 2–5. The unlock-cost
constant stays (moving to RemoteConfig).

---

## Tour entry fees are specified but ship disabled

**Date:** 2026-08-02. **Approved design, not yet implemented.**

Cricket League charges a coin entry fee in some modes. It is the strongest coin sink available
and it is genuinely tempting given the economy runs a ~4:1 surplus.

**Decision:** build it, ship it **off** (`tour_entry_fee_enabled = false`). An entry fee
punishes losing streaks hardest — exactly the players most likely to churn — and we have no
retention data yet to say whether the sink is worth that. It is a RemoteConfig flip once real
DAU exists.

**How to apply:** don't quietly enable it to "fix" coin inflation. Fix inflation with sinks
players choose to spend into (roster, deals) before ones they're charged.

---

## Economy balances are client-trusted plaintext JSON — accepted, but only until IAP

**Date:** 2026-08-02. Documents a shipped state that was never written down.

`LocalProfileStore` writes `profile.json` to `Application.persistentDataPath` as plain
`JsonUtility` output. Coins, gems and level are trivially editable on a rooted device or via a
file manager, and nothing validates them. `ProfileManager`'s header comment anticipates
"later server validation"; none exists.

**Decision:** accept it for now. The economy currently buys one cosmetic character, there is no
revenue to protect, and the competitive layer is bot-heavy — a cheater mostly cheats themselves.
Adding obfuscation now would be security theatre.

**The line that must not be crossed:** this stops being acceptable the moment **real money** or
**competitive ranking** touches the balance. `CloudProfileStore` (behind `CLOUD_SAVE_ENABLED`)
is the seam where server authority lands, and it must land **before** IAP ships, not alongside it.

**How to apply:** if you're implementing IAP or ranked leagues and this record still reads
"accepted", that's the signal to stop and close it first.

---

## Login chests use wall-clock cooldowns, not calendar-day resets

**Date:** 2026-08-02. Documents shipped behaviour that reads as a bug if you assume otherwise.

`ClaimHourly` / `Claim12h` store `DateTime.UtcNow.Ticks` at claim time and compare elapsed time
against a fixed `TimeSpan`. A never-claimed reward (`lastClaimTicks == 0`) is available
immediately.

**The consequence people trip on:** there is **no midnight reset and no login streak**. A player
who claims at 23:55 waits until 00:55, not until the new day. The doc set calls these "daily"
rewards in places, which invites the wrong mental model — they are *timed* rewards, matching
Cricket League's hourly/12-hour chests rather than a daily-login calendar.

**How to apply:** a streak feature needs a *different* field (a UTC day number plus a counter),
not a reinterpretation of these timestamps. Don't change the tick comparison to a date
comparison — that would silently grant an extra claim to every player mid-cooldown.

---

## ProfileBadge hides its XP track at runtime

**Date:** 2026-08-02. Documents a deliberate runtime override of a prefab.

The badge prefab still contains `XpBarBG` / `XpFill`, and `ProfileBadge` still computes the
fill width — but `ApplyLayout` calls `SetActive(false)` on the track. Against the painted
capsule shell the thin bar read as a stray yellow dash under the level number rather than as
progress, and `designs/specs/11_progression_economy.md` independently specifies **no XP bar** on
the badge.

**Decision:** keep the wiring, hide the visual. The single row is `[★ LV] … [gems] [coins]`.

**How to apply:** don't "fix" the missing XP bar by deleting the hide call — if XP progress is
wanted on the menu, design it (a ring around the level medallion, say) rather than re-enabling a
bar the design already rejected. Several older docs described the badge as showing an XP bar;
they have been corrected.

---

## Arena pause menu is quit-only; the dim carries the resume tap

**Date:** 2026-07-31. Requested by the project owner. Spec: `designs/specs/06_pause_menu.md`.

The pause card shows **QUIT TO MENU** only — RESUME and SETTINGS are hidden at runtime by
`PauseMenuUI.ApplyQuitOnlyLayout()` (the prefab still builds them) and QUIT takes the middle slot.

**The non-obvious part:** removing RESUME does not leave the HUD pause button as a fallback. The
overlay's full-screen `Dim` is a raycast target sitting above the HUD, so the pause button
underneath can no longer be tapped to toggle back out — verified in Play mode, the player was
stuck with quit as the only exit. `WireDimToResume()` therefore adds a `Button` to the dim that
calls `OnResume`, i.e. **tap anywhere outside the card to resume**, the usual mobile modal gesture.
ESC / Android back still resume.

**How to apply:** if you re-enable RESUME, keep the dim tap anyway (it's standard). If you touch
the overlay's raycast setup, re-test that pause is escapable *without* quitting.

---

## Death shows the painted ragdoll pose, not the articulated `Ragdoll2D` skeleton

**Date:** 2026-07-31. **Reversal of a prior approach.**

`TriggerRagdoll` used to hide the painted archer (`SetBodyVisible(false)`) and spawn a
`Ragdoll2D` skeleton — a jointed rig of flat coloured `BoxCollider2D`/`CircleCollider2D`
primitives — for a "signature floppy death". Those primitives are pre-cutover placeholder
graphics (see *Old graphics cutover* below), so every kill visibly swapped the painted
character for coloured blobs. `archer_ragdoll.png` exists for both characters and
`ArcherSpriteController` already swaps to it when `isDead` flips; it was simply never seen.

**Decision:** keep the body visible on death and tumble the **root rigidbody** instead —
unfreeze rotation, apply the killing blow's impulse plus a torque. `SetRagdollMode(true)`
drops the foot shadow while airborne. `Respawn` restores `FreezeRotation`, zeroes the
rotation and re-enables the collider (both `Archer` and `ArcherLocal`).

**Trade-off:** the death is a rigid tumbling sprite rather than a flailing jointed body. That
is the cost of matching the painted art style; re-introducing articulation needs painted limb
pieces, not primitives. `Ragdoll2D` is left in the repo but is no longer called by either archer.

---

## Archer sprites are sized and footed by explicit tuning, not by frame bounds

**Date:** 2026-07-31.

`ArcherSpriteController.ComputeUniformScale` scales each sprite so the **whole 1080×1440 frame**
equals `targetWorldHeight`. The painted character only fills ~86% of that frame (and the frames
carry ~6% empty space below the boots), so the archer rendered smaller than the number suggests
and hovered above the platform surface that `SpawnAlignment` had aligned the collider to.

Cropping the frames — the fix used for the platform art — is **wrong here**: the four poses
(idle / charge / fire / ragdoll) have different content bounds, so per-sprite cropping would
make the character grow and shrink as it animated. The uniform frame is what keeps the poses
consistently scaled, and it must stay.

**Decision:** keep the uncropped frames, and expose two tuned values on `ArcherSpriteController`:
`targetWorldHeight` (2.1) and `feetOffsetFraction` (−0.42, a fraction of `targetWorldHeight`
applied to the sprite child so the painted boots meet the root origin). Both were measured in
Play mode against a known platform surface.

**How to apply:** these are **serialized on `Assets/Resources/ArcherLocal.prefab`** — changing the
C# defaults alone does nothing to the shipped prefab. Update both. If the character art's framing
changes, re-measure `feetOffsetFraction` in Play mode rather than deriving it from the PNG.

---

## TMP material properties are set through `TMPSafe`, never assigned directly

**Date:** 2026-07-31.

`outlineWidth`, `outlineColor` and the `fontMaterial` **getter** all allocate a per-object
material on access. TMP only assigns `m_sharedMaterial` / `m_canvasRenderer` in `Awake`, so
on a label whose GameObject has never been active the assignment throws — `ArgumentNullException`
("Parameter name: source") out of `CreateMaterialInstance` when the shared material is null,
or `NullReferenceException` at `TMPro_UGUI_Private.cs:907` when it isn't.

This is easy to hit because the polish passes walk **inactive** trees on purpose
(`GetComponentsInChildren<T>(true)`), and presenters instantiate their overlay prefabs hidden.
It produced three separate runtime exceptions: `ErrorModalUI` bootstrap (fired on every launch),
`CLChromePolish.EnsureReadableButtonLabel`, and `PauseMenuUI.FixOnePauseBtn`.

**Decision:** route every outline / font-material write through `Assets/Scripts/UI/TMPSafe.cs`.
It applies immediately when the label is live and otherwise defers the work to the label's first
`OnEnable` (+1 frame) via `TMPDeferredApply`. Also read `fontSharedMaterial`, **never**
`fontMaterial`, when you only want to inspect the material.

**How to apply:** `TMPSafe.SetOutline(label, w, c)` / `SetOutlineAtLeast` / `WhenReady(label, t => …)`.
Where activation order is under your control, activate first and polish second — `PauseMenuUI.Show`
now does `SetActive(true)` before `FixPauseButtonContrast`. `TMPSafe` is the safety net, not a
licence to polish hidden trees.

---

## Arena art is fitted to its colliders by aspect, and the centre pillar sizes itself from the art

**Date:** 2026-07-31.

`ArenaGenerator.TryAttachPlatformSprite` scaled each sprite's **full texture bounds** onto the
collider box on both axes. Two things went wrong:

- Every platform PNG shipped with large transparent padding (`ground_strip` content was only
  38–75% of its height), so the visible art was inset and offset from the collider.
- The ground collider is a 40×1 strip but the art is a chunky ledge — an ~8× vertical squash that
  smeared the ledge into the full-width "yellow streaks" across the arena. The centre pillar was
  squashed ~3× horizontally, which is why it read as a black pole.

**Decision:**
1. The four `Assets/Art/Platforms/*.png` were **cropped to their opaque content** (mirrored to
   `Assets/Resources/Platforms/`). `platform_top` and `crate` now match their collider aspect to
   within 2%, so the default `SpriteFit.Stretch` is effectively undistorted.
2. The ground uses `SpriteFit.CoverWidth` — uniform scale to the 40-unit width, hung from the
   collider's top edge so the painted surface *is* the surface players stand on; the surplus
   height falls off-camera. **Superseded 2026-08-05** — the ground now has no art at all; see
   the next entry.
3. The centre pillar derives its **collider width from the art's own aspect**
   (`width = height * spriteAspect`), instead of stretching a squat painted column onto an
   arbitrary 0.7–1.1 width. This is a deliberate **gameplay** change: a tall pillar is now a
   correspondingly wide centre tower (~2.9 units at max height) rather than a thin pole.

**How to apply:** when adding platform art, author it cropped to content at the collider's aspect
and it needs no special handling. Reach for `SpriteFit.CoverWidth` only when a thin collider is
deliberately backed by a much chunkier painting.

---

## The ground is collider-only, and the HUD has no wind badge

**Date:** 2026-08-05. Owner direction, from a screenshot of the shipped HUD.

Two things were cut, both because they fought the painted arena rather than because they were
technically broken:

- **Ground art.** `ground_strip` is a 4.82-aspect ledge hung from `groundY` by
  `SpriteFit.CoverWidth`, so it painted a flat brown band across the bottom ~100px of a 1080p
  screen. `arena_bg_fortress/duel/forest/canyon` each already paint their own floor — a lake, a
  canyon rim — and the generic brown ledge matched none of them, so it read as a foreign strip
  laid over the background. `ArenaGenerator.MakeGround()` now creates the 40×1 collider and
  attaches no sprite. Gameplay is unchanged: arrows and crates still rest on the collider.
- **Wind badge.** Removed from the HUD, leaving the round badge alone top-center.
  `UIPrefabKitBuilder.BuildScreenGameHUD()` no longer places it, and the baked
  `GameArena.unity` / `Screen_GameHUD.prefab` nodes are deactivated.
  `GameUISetup.NormalizeHudChrome()` also force-hides any `WindBadge` it finds, so a stale
  scene or un-rebuilt prefab can't bring it back.

**Consequence to be aware of:** `WindSystem` still randomizes wind each round and still applies
it to arrows, so wind remains a live gameplay variable with **no on-screen indicator**. The
plumbing is intact — `UIManager.windText` and `UpdateWind()` stay, and `HUD_WindBadge.prefab`
stays in the kit — so re-adding a readout is a placement change, not a rewrite.

---

## The arena background is one fixed plate — the main menu's — not a random roll

**Date:** 2026-08-05.

`ArenaBackground.TryBuildPaintedPlate()` used to `Random.Range` across all four
`arena_bg_fortress/duel/forest/canyon` plates on `Start()`. Two problems:

- **It rolled per client.** Nothing synced the choice — not the master client, not the arena seed
  (which only covers `ArenaGenerator` layout). In an online match the two players could sit in
  visibly different arenas for the same round. This was never a gameplay bug, which is why it
  survived, but it is wrong.
- **`arena_bg_duel` fought the foreground.** Its painted floor is a lake ringed by a bright gold
  ellipse, and that ellipse lands exactly where the spawn platforms, the archers and the centre
  pillar are. It reads as a stray ring floating behind the action instead of as ground.

**Decision:** `ArenaBackground.plate` is a serialized **full Resources path**, fixed to
`UI/Backgrounds/menu_bg` — the same plate the main menu sits on, so the menu and the arena share
one backdrop instead of the game cutting to an unrelated scene on match start. It suits the job:
1920x1080, same import settings as the arena plates (`textureType: 8`, `spritePixelsToUnits: 100`),
and its quiet cracked-stone floor and low centre contrast leave the platforms, archers and HUD
readable. `arena_bg_forest` was pinned briefly before this and is now first in the fallback list.

The four `arena_bg_*` plates stay in `Resources/Backgrounds/` because they are the Tour 1–4 arenas
in `FEATURES_COINS_GEMS_LEVEL.md`; `FallbackPlates` is consulted only when the named plate fails
to load.

**How to apply:** `plate` takes a path relative to a `Resources` root, so any plate anywhere under
`Resources/` works — don't assume a `Backgrounds/` prefix. When tour selection is built, have it
set `plate` (and sync it through the master client for online matches) rather than restoring a
local random roll.

---

## Capsule shells are applied via `UIArtProvider.ApplyCapsuleShell`, not a hardcoded multiplier

**Date:** 2026-07-31. Supersedes the `hud_shell_pill` note in *Multi-screen UI polish* below.

`hud_shell_pill` is a stadium capsule whose rounded caps are half its source height. 9-slicing it
with a fixed `pixelsPerUnitMultiplier` cannot work: the borders are drawn at source pixel scale, so
on a pill much shorter than the source the caps dominate and the middle collapses. With the old
border `{100, 40, 100, 40}` the slice also cut *through* the cap curve, and the profile badge
rendered as a gold spear with tapering tips instead of a capsule.

**Decision:** the sprite border is the true cap radius (`{246, 0, 246, 0}` — no vertical slicing,
the caps take the full height), and the multiplier is computed per use as
`sprite.rect.height / targetHeight`. That keeps the caps exactly circular at any pill size and is
resolution-independent — it self-corrects for the importer's 1024 max texture size.

**How to apply:** `UIArtProvider.ApplyCapsuleShell(img, shell[, height])`. Pass the height
explicitly when the rect hasn't been sized yet; otherwise size the RectTransform *before* applying
the chrome (see `ProfileBadge.Start`). Note that editing only a `.meta` may not trigger a reimport —
re-save the PNG or run Assets ▸ Refresh.

---

## Unified Play — single CTA + disguised bot fallback

**Date:** 2026-07-30. Spec: `docs/superpowers/specs/2026-07-30-unified-play-matchmaking-design.md`.

- Main Menu exposes one **PLAY** button (VS Computer / difficulty removed from the funnel).
- Play opens word-guess-style matchmaking; if no human joins within **10s**, fall back to local Practice AI at **Normal**, presented as a roster bot (name + avatar) via `MatchSession`.
- Under the hood bot matches still use `GameMode.Practice` / `ArcherLocal` — do not invent a fake Photon peer.
- Character pick lives in **Settings** (`CharacterSelectUI.SelectedCharacter` PlayerPrefs); Play no longer opens character select.
- Analytics `opponent_type` is `human` | `bot_fallback` | `practice` — UI must not say Practice/Computer/AI for bot-fallback matches.

---

## Multi-screen UI polish — mirrored P2 HUD, scaled painted props

**Date:** 2026-07-30.

Screenshot audit fixes across Main Menu → Daily Rewards → Settings → Difficulty → Character Select → Arena:

- **ProfileBadge** uses `hud_shell_pill` (never the 1920 `hud_shell_profile` plate — that left LV/coins outside the visible navy). XP track hidden; LV clears the star; gem/coin blocks use fixed gaps. *Superseded 2026-07-31:* the pill is now 600×88 and the shell goes on via `UIArtProvider.ApplyCapsuleShell` — see the capsule-shell entry above; the old hardcoded 660×88 + `pixelsPerUnitMultiplier = 1.15f` rendered as a spear.
- **Main Menu PLAY** is text-only (no break-the-frame play glyph). FREE COINS keeps chest + label inside the chip.
- **Pause CTAs** force primary/gold/danger shells + readable ink.
- **Pause → Settings** opens `RuntimeSettings` (kit).
- **P2 HUD** mirrored; health bar scale-flipped so fill depletes toward the outer medal.
- Prefab kit auto-rebuild key: `AutoRebuildUIKit_MainMenuTextLayout_20260730e`.

**How to apply:** After kit layout changes, bump `AutoRebuildUIPrefabKit.DoneKey` or run **Stick Archer → UI → Build Cricket League Style Prefab Kit**. Do not reintroduce left-aligned difficulty labels or unscaled painted props.

---

## Old graphics cutover — new assets only; missing slots stay empty

**Date:** 2026-07-28. Spec: `docs/superpowers/specs/2026-07-28-old-graphics-cutover-design.md`.

Only Pack C / Wave generated art is loaded at runtime and in UI builders. Missing slots stay empty (`null` sprite / no art `SpriteRenderer`). Deleted: Kenney platform tiles, Kenney layered BGs (`bg_hills`, mountains, sky, castle, clouds, trees), `_WhiteSquare` assets, and superseded UI Gradients (`btn_*`, `charge_meter`, `panel_*`, `bg_sky_menu`, `title_gold`). Kept: `arena_bg_*`, Chrome shells, shapes/icons/menu BGs, `hp_full` / `hp_low`.

**Arena:** `ArenaBackground` uses painted `arena_bg_*` plates only. `ArenaGenerator` builds platforms/pillars/crates as colliders; optional sprites only if `Resources/Platforms/{platform_top,platform_pillar,crate}` appear later.

**UI:** `UIArtProvider` / prefab kit / VisualOverhaul use Chrome shells only — no `Gradients/btn_*` fallbacks.

**Why:** Dual pipelines (Kenney + Wave chrome) made the game look half-migrated and caused endless “fixed but still looks wrong” thrash. Empty slots are preferable to shipping superseded art; new platform/UI pieces can be dropped in gradually.

**How to apply:** Do not re-add Kenney tiles or gradient button strips as fallbacks. Aim-line / trail helpers use a runtime-built white pixel (`WhiteSquareSpriteCache`), not an art asset. Rebuild the prefab kit after Chrome changes.

---

## World-space health bars are disabled by default

`FloatingHealthBar.Enabled` (`Assets/Scripts/FloatingHealthBar.cs:15`) is `public static bool Enabled = false`.
The component still exists, is still attached to both `Archer` and `ArcherLocal` (`Assets/Scripts/Archer.cs:100`,
`Assets/Scripts/ArcherLocal.cs:113`), and still tracks head position every `LateUpdate` — it's just hidden.

**Why:** the GameArena HUD (`HUD_PlayerPanel`, see `Documentation/ARCHITECTURE.md`) already shows both players'
health. Floating world-space bars above each archer's head duplicated that information and cluttered the arena.
Rather than rip the component out, it was kept and switched off — flip `Enabled = true` for debugging or if a
future mode wants both (e.g. a spectator/replay view where the HUD isn't visible).

**How to apply:** don't re-enable this to "fix" a missing health indicator — check the HUD first. Don't delete
`FloatingHealthBar` as dead code — it's intentionally dormant, not abandoned.

---

## Editor tooling is versioned as new files (`VisualOverhaul_v12`, etc.), not iterated in place

`Assets/Editor/VisualOverhaul_v12.cs` is the 12th pass at the Main Menu visual polish tool. Earlier versions
(`v1`–`v11`) are not in the working tree — see `git log` for the commit history if you need the diffs.

**Why:** these are one-shot Editor menu commands that bake a specific visual design into the scene
(`Tools/Design Sync/4 – Polish MainMenu (v12)`). Each pass corresponded to a design iteration; keeping the old
version around momentarily during a rework made it easy to A/B the old vs. new bake without losing either, then
delete the old one once the new one was confirmed correct.

**How to apply:** if you're doing another visual pass on a screen already covered by a `VisualOverhaul_vN` tool,
either bump to `vN+1` (new file) if the change is a distinct design iteration worth being able to re-run
independently, or edit the existing `vN` file in place if it's a small fix to the same pass. Don't assume `v12`
is the only historical polish tool — check `docs/SCRIPTS_REFERENCE.md` §11 (Editor Tools) and `git log --oneline
-- Assets/Editor` before assuming a fresh rewrite is needed.

---

## Dual online/local class pairs instead of one networked-or-not class

`Archer`/`ArcherLocal`, `Arrow`/`ArrowLocal`, `GameManager`/`PracticeGameManager` are separate classes rather than
one class with an `if (isOnline)` branch.

**Why:** already documented in `Documentation/ARCHITECTURE.md` §1 — "Photon networking adds RPC/ownership
constraints that would complicate a single class." Recorded here too since it's the single most common source of
half-finished changes (see `docs/CONTRIBUTING.md` "Common Pitfalls" — modifying only one side of a pair).

**How to apply:** any gameplay change to one member of a pair must be evaluated for the other. This is now also a
checklist item in `AGENTS.md` §2 (Definition of done).

---

## `Documentation/README.md`'s dated status snapshot went stale — status now lives only in `PROJECT_DOCUMENTATION.md`

`Documentation/README.md` used to carry its own "Current visual polish status (2026-06-08)" table (Fixes 01–10)
alongside `PROJECT_DOCUMENTATION.md` §3. By 2026-07-19 the two had diverged: README.md still showed HUD/pause/
lobby as "⬜ Pending" while the actual code (see `designs/CLAUDE_HANDOFF_2026-07-19.md`) had them mostly done and
in Play-mode QA.

**Why kept as a record:** this is the concrete example of the failure mode the docs-update contract in `AGENTS.md`
§3 exists to prevent — two docs claiming to track the same status will drift. `PROJECT_DOCUMENTATION.md` is now
the sole status source of truth; other docs link to it instead of keeping their own copy.

**How to apply:** if you're tempted to add a status table anywhere other than `PROJECT_DOCUMENTATION.md` §3,
don't — link to that section instead.

---

## Settings modal keeps Music / Mute All / Aim Assist / Reset rows despite spec 03's "omit"

`designs/specs/03_settings_modal.md` says the comp shows only SFX + Vibration and to omit the rest. The shipped
`Screen_Settings` prefab (and `RuntimeSettings`) deliberately keeps Music, Mute All, Aim Assist, and Reset
Progress: they were already built, wired, and persist real user preferences — removing working controls to match
a comp would be a functional regression. The 2026-07-25 placement pass *added* the spec's missing Vibration row
(`GameSettings.Vibration` + `Vibrate()` haptics hook) and the sound/globe section glyphs instead.

**How to apply:** if a later design pass wants the minimal comp, hide rows — don't delete the bindings.

---

## ErrorModalUI self-bootstraps (like LevelUpModal) so connection errors surface outside GameArena

`ErrorModalUI` only existed as a scene object in `GameArena.unity`, but `NetworkManager.OnDisconnected` mostly
fires in MainMenu/lobby where `Instance` was null — the modal could never appear exactly where it was needed.
Now `[RuntimeInitializeOnLoadMethod]` creates a persistent fallback instance (`EnsureInstance()`), and a
scene-authored modal still takes precedence while its scene is loaded (2026-07-25).

---

## Disabled painted-shell buttons dim via CanvasGroup instead of colour tinting

`DailyRewardsScreen.SetClaimState` used to express the locked state by setting the CLAIM button's
`Image.color` (green when claimable, near-transparent white when not). That works for a flat pill,
but once CLAIM moved onto the painted `btn_shell_success` plate the tint multiplied against the
artwork — a green shell tinted green went muddy, and the label (a sibling, not a child) stayed at
full opacity so the button never read as disabled. Painted shells now keep `Color.white` and the
whole button root is dimmed with a `CanvasGroup` (2026-07-25). The flat-pill tint path is still
there for prefab builds that predate the shell swap.

**How to apply:** any time a `btn_shell_*` plate needs a disabled/ghost state, dim the root, don't
tint the image.

---

## Runtime EventSystem bootstrap — MainMenu ships without one

`MainMenu.unity` has no `EventSystem` / `StandaloneInputModule` (the v12 bake's
`EnsureEventSystem` either never stuck in the saved scene, or was lost in a later
edit). Overlay canvases like Daily Rewards still appear via
`ShowOnLaunchIfAvailable`, but pointer clicks never reach any `Button` — Claim,
Close, and the main-menu CTAs all look live and do nothing.

`UIEventSystem.Ensure()` (Also `[RuntimeInitializeOnLoadMethod]`) creates a single
EventSystem if the scene has none. Call sites that spawn their own canvas
(`DailyRewardsScreen.Show`, `MainMenuController.Start`) also call it defensively.

**How to apply:** never assume a scene has an EventSystem; call `UIEventSystem.Ensure()`
before relying on UI clicks. Prefer baking one into MainMenu when next rebaking v12.

---

## MainMenu moved from editor-baked (v12) to prefab-driven (single UI source of truth)

**Reversal of a prior approach.** MainMenu was historically built by
`VisualOverhaul_v12.cs`, an editor tool that bakes the whole menu hierarchy into
`MainMenu.unity`. Every other screen, meanwhile, is built by `UIPrefabKitBuilder`
into `Screen_*` prefabs and instantiated by thin presenters. Maintaining both meant
each visual change to the menu had to be made twice (prefab builder *and* v12), and a
large share of the UI back-and-forth came from fixes landing in the wrong pipeline —
plus runtime `CLChromePolish` special-casing to reconcile the two shapes.

**Decision:** the prefab kit is the single source of truth for MainMenu.
`MainMenuController` is now a pipeline-agnostic presenter — it binds the menu by node
name (`PlayOnlineButton`, `VsComputerButton`, `GearButton`, `LogoEmblem`,
`ProfileBadgeSlot`, `StatusText`) and, when the scene has no baked UI, self-instantiates
`Screen_MainMenu` from `UIPrefabCatalog` under its own canvas (same pattern as
`LevelUpModal` / `DailyRewardsScreen`). Because names match between the baked scene and
the prefab, the controller works in **both** states, so nothing breaks before the scene
is converted.

`Tools/Design Sync/5 – Migrate MainMenu to Prefab` (`MainMenuPrefabMigrator.cs`) is the
deliberate, one-time switch: it strips the baked canvas and leaves a bootstrap scene
(camera, light, NetworkManager, AudioManager, EventSystem, `MainMenuBootstrap` →
`MainMenuController`). It is **not** auto-run — it rewrites the scene, so the developer
triggers it when ready.

**Why not delete `VisualOverhaul_v12` outright:** kept for git/reference history and
because it still documents the intended baked layout; it is deprecated for MainMenu and
should not be re-run once the scene is migrated.

**How to apply:** edit menu visuals only in `UIPrefabKitBuilder.BuildScreenMainMenu`.
Keep the node names above stable — the presenter binds by name. Never assume MainMenu
has an EventSystem; `UIEventSystem.Ensure()` covers legacy scenes.

---

## Canvas scaler matches **height**, not a 0.5 width/height blend

**Reversal of a prior approach.** `designs/specs/00_foundations.md` §2 specified
Canvas Scaler **Match = 0.5**, and most canvases followed it. But three did not:
`RuntimeSettings`, `RuntimeCharacterSelect` and `DifficultySelect` shipped with
**1.0**. The result was a visible re-scale of the entire UI when opening Settings
from the Main Menu — nine canvases at one value, three at another.

**Decision:** every canvas uses **Match = 1.0 (height)**, applied from one place:
`UIOverlay.CreateCanvas` / `UIOverlay.Configure`
(`Assets/Scripts/UI/UIOverlay.cs`).

**Why height and not the 0.5 the spec asked for.** The game is landscape-locked
(`ProjectSettings.asset` → `defaultScreenOrientation: 3`, portrait autorotate off) and
every screen is authored 1080 tall. Target phones are *wider* than 16:9 — 18:9 through
21:9. With Match = 0.5 on a 2400×1080 device the scale factor is
`(2400/1920)^0.5 × (1080/1080)^0.5 = 1.118`, so the canvas is only **966
reference-pixels tall**: the top and bottom 57px of every layout fall off screen, and
centre-anchored content beyond ±483 is clipped. Matching height keeps the full 1080
design visible on any phone and spends the surplus device width as side margin.

The trade-off is narrower-than-16:9 landscape (4:3 tablets), where a 1920-wide layout
is cropped horizontally instead. That is the correct trade for a phone-first title, but
it means **screen content should stay within a ~1440-wide safe band** — don't anchor
anything essential past ±720 from centre.

**Why runtime normalisation.** `MainMenu.unity` and `GameArena.unity` still carry
`m_MatchWidthOrHeight: 0.5` in their YAML. `UIOverlay.NormalizeSceneCanvases()` is
called from `MainMenuController.Awake` and `GameUISetup.Start` so there is exactly one
*effective* value regardless of what the scene assets say. Re-baking the scenes would
also work; normalising costs one pass and survives a scene being re-authored.

**How to apply:** never build a `Canvas`/`CanvasScaler` inline. Call
`UIOverlay.CreateCanvas(name, UIOverlay.Layer.X)` and add a named constant to
`UIOverlay.Layer` rather than passing a raw sorting order — the ad-hoc numbers had
already collided (Lobby and PauseMenu were both 500).

## Archer feet offset is tied to the sprite framing; bird art faces right
**Date:** 2026-11-27. Found in Play mode on the regenerated character and bird art.

**Archers sank into the wood.** `ArcherSpriteController.feetOffsetFraction` lifts/lowers the sprite
child so the painted boots sit on the platform. It was `-0.42`, tuned for the earlier art, but the
current 1080×1440 frames have a bottom pivot and only ~6% empty space under the boots (measured
from the PNG alpha), so the archers hung ~0.7 world units below the platform top. It is now `-0.06`.
**The non-obvious part:** the value is *also serialized* in `Resources/ArcherLocal.prefab`, which
overrides the code default — changing only the C# field does nothing for Practice mode. The online
`Archer.prefab` doesn't serialize it, so it takes the code default. **How to apply:** if the
character art is re-exported with different framing, re-measure the bottom padding and update both.

**Birds flew tail-first.** The bird art faces right. `BirdController` flipped in `Awake`, but
`BirdSpawner` assigns `direction` after `AddComponent` (so `Awake` always saw the default), and the
wing-flap rewrote `localScale.x` every frame, erasing any flip. Facing is now applied in `Start`
(`direction == -1` mirrors) and carried through the flap. Verified: Direction -1 → scale.x −0.0625,
Direction 1 → +0.0625.

## Modal scrim raised from 65% to 92%; Reset Progress demoted to a text link
**Date:** 2026-11-27. Owner-approved defaults during the Settings / Daily Rewards polish pass.

**Scrim.** `00_foundations` and `DESIGN_CONSISTENCY` specified a 65% dim on every modal, but
Settings shipped 92% and Daily Rewards 65% — two depths in one app. At 65% (and at 80% / 88%,
tried in Play mode) the gold STICK ARCHER title read through beside the card, worst on 4:3 iPad.
`UIDesignSystem.ModalScrimAlpha = 0.92`, applied by `ModalChrome.ApplyScrim`. `ConfirmDialog`
still hard-codes 0.65 and stacks on top of Settings, so it is not changed here.

**Reset Progress.** Was the largest, brightest control on Settings (red enamel CTA where users
expect a confirm button). Now an underlined red text link; the `ConfirmDialog` step is unchanged.
**How to apply:** don't promote it back to a filled button without a separate "danger zone".

## Wide phones: EXPAND scale mode around a fixed 1920×1080 safe area
**Date:** 2026-11-28. Found on a real phone (Xiaomi, 2712×1220 ≈ 20:9): with `Scale.FIT` the game
was a 16:9 box with black bars on both sides.

The game now uses `Scale.EXPAND`: the canvas fills the screen and each camera is scrolled so the
1920×1080 layout sits in the middle (`src/ui/view.ts`, applied before every render). Backgrounds
cover the visible area, full-width bars and dims draw into a bleed (`BLEED_X`/`BLEED_Y`), and the
header, currency, bottom tabs and match HUD read `screenEdges()` to sit at the real screen edges.
On a 16:9 screen nothing moves.

**Why not just make the game wider:** the arena and the online referee use 1920×1080 world
coordinates, so both phones in a duel must see the same arena; a per-device width would change
it. **Why not ENVELOP (crop):** on 20:9 it cuts ~150 px off the top and bottom, which is where the
header and tab bar live. **How to apply:** new screens lay out in the 1920×1080 safe area as
before; anything that should reach the screen edge uses `coverBackground` / `screenEdges` /
the bleed constants, and pointer code uses `worldX`/`worldY`, not `x`/`y` (the camera is scrolled).
Edge-hugging UI registers with `pinToEdge` / `onEdgesChange`, so it follows a resize mid-scene
(browser window, phone URL bar) — a plain `screenEdges()` read without one stays where it was.

**Update 2026-11-28 — limits and rotation.** `index.html` caps the game box between 4:3 and 2.6:1
(`BLEED_X` 460 / `BLEED_Y` 200 cover exactly that); past it the body colour shows as thin bars
rather than an unpainted gap. The "turn sideways" message now shows on *any* upright screen — it
was limited to ≤900 px wide, so an upright iPad Pro got a tiny game with empty bands. **Phaser
bug worked around:** its orientation-change handler refits using the parent size from before the
rotation and then stores the new size, so its own resize check never fires again and the canvas
keeps the old shape (reproduced: upright → landscape stayed 1920×1440). `installViewFit` adds a
`ResizeObserver` on the game box that refits whenever its size really changes — don't remove it
because Phaser "already handles resize".

**Top and bottom edges too.** On screens narrower than 16:9 (tablets, most desktop windows) the
extra room is above and below, and only left/right were tracked, so the tab bar floated above a
thick empty strip and the header sat below the real top (owner screenshot, 1.56:1 window).
`screenEdges()` now has `top`/`bottom`; the tab bar is laid out from `bottom`, and the header row
(buttons, wallet, screen titles) and the match HUD are pinned with `pinToEdge(…, 'top'|'bottom')`.
Content between them stays in the 1920×1080 safe area, so the gaps around it grow instead.

## Settings is a full-screen page; the account controls moved into it
**Date:** 2026-11-28. Owner request, after Cricket League's Options / Profile / Free Rewards screens.

`designs/specs/03_settings_modal.md` (one-column modal) and `12_login_rewards.md` (two chest cards)
are superseded. Settings is now a full-screen page (`makeSheet` + `listRow` in `ui/widgets.ts`): a
row per item with its control on the right, in **two columns** because the game is landscape (a
single phone-style column would need scrolling). Google sign-in / sign-out and Delete account moved
from the old Account popup into Settings → Account; tapping the header tile opens a **Profile**
popup instead (photo, level, top archers, stats). Free coins is a "Collect now" button plus one row
per timed reward. **Left out on purpose:** rows for things the game doesn't have (Facebook, clubs,
country, ads, help/privacy/terms links). Add the policy rows once real URLs exist — Google Play will
want a privacy policy link. Stats show only what the save records; streaks and coins-earned would
need new tracking in the economy (and the server) first.

## Player country is in the cloud save; the rules went live first
**Date:** 2026-11-28. Owner request ("Playing for" + Change on the Profile popup, then cloud sync).

`profile.country` (ISO code, `src/state/country.ts`) syncs with the other preferences in
`profiles/{uid}` (`CloudProfile.country`, newer change wins). The live rules reject any profile
write with an unknown key, so `validPrefs` in `firestore.rules` was widened (country optional,
`''` or `^[A-Z]{2}$`) and **deployed to `stick-archer-ea654` before any client sent the field**.
The field stays optional so saves from older builds keep working; `merge3` always writes a string
because Firestore refuses `undefined`, and an account that never chose a country keeps the
device's. The first value is a guess from the browser's languages (`en-BD` → BD); flags are
emoji, so a system without flag glyphs (Windows) shows the two letters instead. **How to apply:**
any new cloud-save field needs the same order — rules first, deployed, then the client.

## Archers 20% bigger (2.4 units); protocol sa-2
**Date:** 2026-11-28. Owner request ("increase the characters size").

`FIGURE_UNITS` in `src/game/geometry.ts` went 2.0 → 2.4. Sprite scale, hit zones and the bow point
all derive from it, in the local referee and the online one, so hits still land where the art is;
the trade-off is slightly bigger targets (easier hits). 2.4 keeps a head on the highest platform
(surface 1.4) below the score box. Because hit zones changed, `PROTOCOL_VERSION` went `sa-1` →
`sa-2`, so an older build (e.g. an installed debug APK) is never matched with a new one.
**How to apply:** any future change to `FIGURE_UNITS` or the zones needs the same version bump.

## No wind or gravity readout in a match
**Date:** 2026-11-28. Owner request after playing.

The HUD used to show a wind arrow and "WIND 6.8 · HIGH GRAVITY" under the score. Both are gone
(the `wind_arrow` icon is no longer loaded). Wind and gravity still roll every round and still
act on every arrow, in both referees — only the readout was removed, so players learn the round's
conditions from the first shots. **How to apply:** don't re-add a wind indicator as a "missing
feature"; if one comes back, it's an owner decision (a difficulty option is a natural place). See "Wind tells" below (2026-12-16).

## Sway aim arrow removed; platform art lifted so boots land on the wood
**Date:** 2026-11-28. Owner request after playing on a phone.

**Aim arrow.** A semi-transparent arrow at each archer's bow swung with the sway angle (and was
hidden for an online opponent). The owner found it distracting ("an arrow moving near the
character's hand"), so it is gone. While drawing, the dotted arc still shows the aim when
Settings → Aim Assist is on; with Aim Assist off there is now no angle cue before release — that is
deliberate, it makes timing the skill. **How to apply:** don't bring back an always-on aim
indicator without the owner; tune the dotted arc instead.

**Feet.** `platform_top.png` paints a top face (rows 2–41 of 110) above the front edge, but the
art was centred on the logical platform rect, so the archers' boots sat on the back rim and looked
like they floated. The art (and its shadow) is now drawn ~0.1 world units higher so the middle of
the face is on the platform's top line (`GameScene.buildArena`). Only the art moved: collisions,
feet and hit zones still use the logical rect, so aiming and online play are unchanged.
**How to apply:** if the platform art is redrawn, re-measure its top face and update `21.5 / 110`.

## Fredoka and drawn buttons (Cricket League-style), replacing Lilita One and PNG button shells
**Date:** 2026-11-28. Owner request after a side-by-side of our buttons and Cricket League's.

**Font.** The display face (`gameLabel`, `plainLabel` in `src/ui/theme.ts`) is **Fredoka** (SIL
Open Font License, variable weight, `public/assets/fonts/Fredoka-Variable.ttf` + `Fredoka-OFL.txt`,
from github.com/google/fonts), at weight 700 / 600 with a thinner outline than before. Lilita One
stays in the repo as a fallback only. Inter (`bodyText`) is unchanged. We use a free rounded font,
not Cricket League's own.

**Buttons.** `makeButton` no longer stretches the `btn_*.png` enamel shells (they are no longer
loaded). It draws a plate in code (`paint.buttonTexture`): a rounded rectangle with small corners,
flat colour with a lighter top half, a darker bottom lip, a thin dark outline. Labels are put into
sentence case by `buttonCase` (`src/ui/textCase.ts`: "PLAY ONLINE" → "Play online"; numbers and
words like Google/XP stay), run ~20 % larger than the old CAPS, and shrink to fit the plate. A
disabled button turns **grey** instead of fading. `price: { text, icon }` gives a two-line button
(label above, icon + amount below), used for Upgrade and Unlock on archer detail.

**How to apply:** keep passing labels in CAPS — the widget handles case; add proper nouns to
`KEEP_WORD`. Titles and other labels stay in CAPS (only buttons are sentence case). If a label is
too long it shrinks rather than wraps — shorten the text instead of relying on that.

## Icons are sized with `fitSize`, not `setDisplaySize(n, n)`
**Date:** 2026-11-28. Owner noticed the gem looked squashed.

Most icon PNGs are not square (gem 110×128, back 70×128, heart 82×69), and the UI forced them
into square boxes, so the gem was ~14% too short and back/pause/lock/heart were visibly distorted.
`src/ui/fit.ts` adds `image.fitSize(n)` (longer side = `n`, shape kept), imported once from
`main.ts`; every square icon call now uses it. **How to apply:** use `.fitSize(n)` for any icon;
keep `setDisplaySize(w, h)` only where the box is deliberately non-square (chests, arena sprites).

## App icon shows a match in the arena
**Date:** 2026-11-28. Owner request, pointing at Cricket League / Smash Karts store icons.

The launcher icon was the archer portrait in a ring. It is now a gameplay moment in the Duel arena
(`designs/app_icon_v2/make_icon.py`). That script writes `phaser-game/assets/icon-{only,foreground,
background}.png` and the web favicon; `scripts/make-native-assets.mjs` no longer writes
`assets/icon.png` (it would have regenerated the old portrait icon over the new one). **How to
apply:** change the icon in the Python script, run it with `--install`, then `npm run android:assets`.

## Server bot accounts stand in for real players
**Date:** 2026-11-28. Owner decision: "we don't have enough players yet" — bots should be served
from the server and behave exactly like real accounts, including being on (and at the top of) the
weekly leaderboard.

60 bot accounts live in `bots/{id}` (`economy/bots.ts`); matchmaking hands one out when no human is
found, its record takes every real result, an hourly `botsTick` gives it background matches, and
it has weekly board rows. A player's wins against server bots now count on the board too (capped
at 10 a day, since bot results are the device's word); before, only verified online wins counted,
which left new players at 0 after winning "online" matches that were all bots. Bot matches also
react to a lost connection exactly like a duel (before, the bot played on offline and gave itself
away). **Open, owner to decide later:** leaderboard prizes. While bots are on the board, prizes
must not go by overall rank (a bot taking 1st would cost a real player their prize): either
targets ("win 25 this week") or rank among real players only. **How to apply:** keep bots
indistinguishable in data shape (uid-like ids, real name styles); retire or thin them out as real
players grow.

## App icon is the owner's glowing-bow archer picture (v5)
**Date:** 2026-11-28. Owner supplied their own image (the adventurer drawing a glowing golden bow in
the arena at night) and asked for the dotted circle around his feet to be removed.

The image is kept as given in `designs/app_icon_v5/source.webp`; `make_icon.py` there only removes
the circle — inpaints the bright dots, then replaces the ring band (its gold glow) with stone floor
copied from just outside it, protecting his boots — and installs it as one flat picture (adaptive
background = the picture, empty foreground). Inpainting or recolouring the glow alone left a
visible ring. The v4 match-scene icon below (and its variants sheet) are kept for reference.
**How to apply:** to change the icon, replace `source.webp` (re-measure `RING_C`/`RING_R`/`BOOTS`
if the circle moves, or drop the removal if the new image has none), run the script with
`--install`, then `npm run android:assets`.

## App icon is the 2D archer in the arena (v4)
**Date:** 2026-11-28. Owner didn't like the v2 arena action shot (illustrated hero + opponent), tried
a v3 shield-and-bow emblem the same day, then asked for "a 2D player archering, placed in our arena"
— and, after a first try on the plain Duel background, for the *game* arena (what a match looks like).

`designs/app_icon_v4/make_icon.py` builds a match moment from the in-match art only: the forest
arena (`bg/arena_forest.jpg`), the adventurer sprite big on a floating `platform_top`, the
`platform_pillar` small and far back near the horizon (owner asked for a wider view, the pillar
farther than the character), the game's arrow in flight toward it. **One character only**
(owner request: an opponent on a second platform was tried and dropped). White sticker outline on
the sprites (an outline-free version, as they look in a match, was tried and the owner preferred
the outline); no text. The outline skips thin lines (the bowstring): outlining it boxed
the bright sky inside the bow into a white patch at icon size. Everything stays inside the central
circle for Android's round mask. v2 and v3 scripts are kept for reference. **How to apply:** the
same as before, with the v4 script; the home-screen title text is unchanged (owner chose "app icon
only").

## Monetization follows halal guardrails
**Date:** 2026-11-28. Owner request ("I want to be Islamic — how can I earn from this game?").

Income must avoid gambling, selling the unknown, and promoting haram goods. ECONOMY.md §11.6 lists
the rules: known contents for every paid item, no money or gems for random rewards (chests stay
play-only), no entry fees or stakes, honest prices, and filtered ads. **How to apply:** check any
new monetization idea (loot boxes, paid tournaments, gacha, unfiltered ad networks) against §11.6
before building it; the open items there (paid chest skips, a remove-ads purchase, music) are the
owner's call.

---

## Weekly leaderboard built ahead of leagues, ranked by verified online wins

**Date:** 2026-11-28. Owner decision; partly reverses "leagues and season pass later" above.

The GOALS tab now shows a weekly world leaderboard and Challenges moved to a HOME button under
Practice. It ranks **verified online wins only** — the server counts a win when both players'
reports agree (or the loser never reports), so it never trusts one device's word. Disguised-bot,
practice and friend-duel wins never count, as the backend record above requires. It pays **no
rewards**: the host-referee and two-accounts-colluding holes (ONLINE_AND_ACCOUNTS.md §3) still
exist, so the "competitive ranking" line in the save-tamper record is not crossed yet. Adding
prizes to this board is the point where that has to be closed first.

## Leaderboard shows Google profile photos to everyone

**Date:** 2026-11-28. Owner decision, made after the trade-offs were raised: a Google-linked
player's Google photo is shown on their weekly board row to every player; guests and bots show
their archer. Known costs, accepted: server bots have no photo, so archer-only rows read as
"guest or bot" once real players show faces (against the bots-indistinguishable rule above);
players' Google photos (often real faces) become visible to strangers without a separate opt-in;
the images can't be moderated. Mitigation: the function stores only https `googleusercontent.com`
URLs (`league.ts boardPhoto`), so a row can't point devices at an arbitrary host. **How to apply:**
if this needs walking back (Play Families review, complaints), add a "show my photo" setting that
defaults to off rather than removing the field.


## A disguised bot match can't be paused either

**Date:** 2026-11-28. Found in a QA run.

The pause button used to freeze a bot match and show PAUSED / RESUME / QUIT, while a real online
duel shows "LEAVE MATCH?" and keeps running. That told the player the opponent was a bot, and
QUIT recorded nothing, so a losing bot match could be dropped without a loss. Bot matches now go
through the online path (`GameScene.liveOpponent`): the bot keeps playing behind the dialog,
leaving is an `abandon` loss with no rewards. Only practice (`cpu`) still pauses for real.

## A leaver's report concedes the match without matching scores

**Date:** 2026-11-28. Approved by the owner ("Yes, fix it") after a QA run found abandoned
matches never reached the server.

Online results normally pay a win only when both reports agree on mirrored scores. A player who
dropped or left saw a stale score (the forfeit was decided while they were gone), so requiring the
scores to match would have paid the real winner as a loss. An `abandon` report is therefore stored
as **conceded**: it agrees with any winning report from the opponent. It can't be used to farm —
it only ever gives the *other* player a win, which two colluding accounts could already arrange
with matching scores inside the daily caps — and the leaver's own loss pays nothing. `abandon`
with `won: true` is refused.

## One device per account, newest wins

**Date:** 2026-11-28. Owner decision ("let's don't allow the same account on multiple device";
chose *newest device wins* and *the old device's match ends as a loss*).

Opening the game (or signing in) on a device takes the account over; the previous device shows
"Playing on another device" with PLAY HERE to take it back. Newest-wins rather than first-wins so
a forgotten or lost phone can never lock the owner out. A match running on the replaced device
counts as left (loss, no rewards) — the simplest rule that can't be gamed, and it reuses the
abandon report. The server enforces it (`economy/{uid}.device`; every call carries `deviceId`),
the `devices/{uid}` listener only makes the switch instant. Only an explicit claim (launch /
sign-in / PLAY HERE) moves the account; a background reconnect never does, or two open devices
would keep stealing it from each other. Side effect: matches a replaced device had queued
offline are recorded as losses when they finally arrive.

## Live ads are switched on by the server, never by the build

**Date:** 2026-11-28. Owner requirement: in the previous game, real ads reached the 12 devices
in a 14-day Play closed test, and the ad account was suspended for 30 days. Testing accounts
must never get live ads.

A build flag can't do this, because Play's closed testing track ships the same release build
that is later promoted to production. So the client always defaults to Google's test ad units.
Live ads need the server-owned `ads_live` switch (off until the production rollout), and tester
uids get test mode regardless of it. AdMob test-device registration is a second net. Full rules
are in ECONOMY.md §11.7. Ads aren't built yet; this is the contract the build must follow.

## No music in the game

**Date:** 2026-11-28. Owner decision ("remove the music from the game and its options"). This
settles the music question that was left open under the halal guardrails (ECONOMY.md §11.6).

The synthesized chord loop (`startMusic` in `audio/sfx.ts`), the Music volume slider in Settings
and the `music` setting are gone. Sound effects, Vibration and Mute all stay. Old saves still
have a `music` key in localStorage, which nothing reads now. Don't add music back, and that
includes nasheed-style tracks, without asking the owner.

## Chest tiers are shown one step up from their keys

**Date:** 2026-11-28. Owner request: "change the name of basic to silver, silver to gold and gold to
platinum".

Only the shown names changed (`CHESTS[tier].label` in `economy/data.ts`): `basic` → SILVER,
`silver` → GOLD, `gold` → PLATINUM, `epic` stays EPIC. The keys stay, because saved profiles, the
`eco` Cloud Function and the odds tables all use them; renaming them would need a data migration
for no visible gain. **How to apply:** in code and server data, keep using the keys; anywhere a
player reads a tier name, use `.label`. ECONOMY.md §8 lists both.

## The bow-draw sound is a one-shot, not a loop

**Date:** 2026-11-28. The draw sound used to be a sawtooth drone that ran until something called
`Sfx.cancelDraw()`. Several paths never did (shot while dying, round reset, a rejected online shot,
leaving the screen mid-draw), so it kept droning after the match. `Sfx.startDraw()` is now a
synthesized wood creak (`audio/creak.ts`: stick-slip clicks through wood resonances) as long as
the archer's draw time, and it ends by itself; `GameScene` also cuts it whenever the player isn't
charging and on SHUTDOWN. Don't bring back a sustained draw sound unless its lifetime is tied to
the charge state in one place.

## Analytics and crash reports from the Android app only; deleted accounts keep match records

**Date:** 2026-11-28 (production setup).

- **Telemetry is native-only.** Crashlytics and Analytics run through `@capacitor-firebase/*` in the
  Android app; the web build sends nothing. The web version is a test and share-link surface,
  and leaving it out avoids a cookie-consent banner and a second Analytics setup. Crash reports
  carry the player ID so a support email can be matched to crashes; analytics events use only
  Firebase's app-instance ID (no `setUserId`). Firebase Analytics also collects the Android advertising ID (its library adds the `AD_ID` permission); the owner chose on 2026-11-29 to keep that and declare it (Play Console Advertising ID: yes, analytics; privacy policy and Data safety updated) rather than strip the permission.
- **Version comes from `package.json`.** Gradle computes `versionCode` from it
  (MAJOR×10000 + MINOR×100 + PATCH), so one bump changes the app, the Play bundle and the Settings
  row together. This replaces the hand-set `versionCode 1`; minor and patch must stay ≤ 99.
- **Account deletion cleans up on the server, from an Auth trigger.** The work isn't done in the
  client, because a client can't write other players' social docs, and it isn't done as an `eco`
  action, because a deletion from the Firebase console (web deletion requests) must clean up too.
  Finished-match records (`matches/`: two uids and a score, no names) are kept, because the
  opponent's pending win may still need them and they hold nothing that identifies the player.

## Navigating to a screen always starts it fresh

**Date:** 2026-11-28 (QA fix).

Phaser keeps a scene's previous start data when `scene.start(key)` is called without any, so
after a friend duel PLAY → tour reopened Matchmaking with the old `{ privateRoom }` ("FRIENDLY
DUEL · Waiting for your friend…", then back to FRIENDS). `goTo` and the `go()` helpers in
Matchmaking and Result now pass `{}` when no data is given. One side effect: FRIENDS, GOALS and
SHOP opened from the bottom bar start on their first tab instead of the last one used. In-scene
`scene.restart()` calls still keep their data on purpose (Matchmaking's "opponent left — search
again" must stay in the same private room). Don't call `scene.start` without data for a scene whose
`create` reads it.

Related: the FRIENDS screen redraws itself on every friends-data change, which used to destroy the
CHALLENGE "Waiting for…" popup about a second after it opened (the invite's own write is such a
change). The redraw now waits while any popup is open (`hasOpenModal`).

## Practice pays nothing

**Date:** 2026-11-29 (owner decision; reverses the earlier "practice pays 50%, 10 a day").

Practice vs the computer is training only: no coins, XP or chest, no challenge or achievement
progress, and it doesn't touch the win/loss record. Online duels and bot matches are where
rewards come from. Practice paying anything made it the easiest place to farm (the result is the
phone's word), so its daily cap and `practice_reward_mult` are gone. Don't add practice rewards
back without a cap and a reason.

## Whole-number stats, arrow speed instead of draw time

**Date:** 2026-12-06 (owner decision; reverses "arrow speed is not an archer stat" from ECONOMY.md §4.2).

The Archers screen is modelled on Cricket League's player popup, whose stats are whole numbers on
one scale with a shown maximum. Ours were multipliers and seconds (`×1.04`, `1.50s`) with a
1,000-point Power, which players couldn't read. Now: Health in HP, Damage = HP per body hit, Arrow
speed on an index (100 = Common level 1), and **Skill** (the old Power) = the cube root of their
product × 100, shown as `100 +3 (out of 127)`.

- **Draw time is no longer an archer stat** — 1.5 s for everyone, only bows change it. It was hard
  to feel (1.50 s vs 1.46 s). Arrow speed is easy to feel (flatter, farther, less wind).
- **Why a cube root:** it keeps the old Power's ordering, so matchmaking order and bot picking are
  unchanged, but it shrinks percentages: the matchmaking band went ±15% → ±5% and the bot band ±5%
  → ±2% to mean the same thing. If queues look wrong, tune those, not the formula.
- **Referees untouched:** both already compute `round(30 × stats.dmg)`; the multiplier is now
  `damage stat / 30`, so the rounded number is exactly the one shown.
- The per-level steps (+1 damage, +1 arrow speed; Health +5 to +7) are first guesses; tune after play.

## Bows give extra health; wind shown as wind resistance

**Date:** 2026-12-06 (owner decision, follows "Whole-number stats, arrow speed instead of draw time").

With draw time gone from archers, a bow's draw-time cut had nothing to line up with and was hard to
feel. A bow now gives **extra health** (+3 to +12 HP) and **arrow speed** (+2 to +8); an arrow gives
**damage** (+1 to +5 HP) and **wind resistance** (+10 to +40). Wind resistance replaces "wind drift
−10%": a rising number, with "wind pushes this arrow 10% less" under it. Stored multipliers for
speed, damage and wind are unchanged; the bow's `draw` field became `hp`. Every draw is 1.5 s now.
The Skill gear value dropped `1 / bow draw` for the bow's HP, so a Legendary pair on a level-1
Common is 115, not 116. If 1.1.0 had already shipped, the stats change would need a new protocol
tag so old and new builds aren't matched; it hasn't (not uploaded to Play).

## Weekly leaderboard ranks by coins, not wins

**Date:** 2026-12-06 (owner request; reverses the 2026-11-28 "rank by verified online wins").

Rows now carry `coins` (what the counted wins paid that week) next to `wins`, and the board orders
and ranks by `coins`. A counted win that pays XP only (per-opponent limit, cheat flag, integrity
check) or lands past the daily rewarded-match cap adds a win but **no coins**, so those can't climb
the board. Server bots earn `botWinCoins(level)` per win, so they stay comparable. `wins` is still
stored; the UI shows coins only. Old-week rows without `coins` are ignored by the new query.

## Target Smash: birds with a cross, not four "?" cards

**Date:** 2026-12-07 (owner request; replaces the 2026-11-30 four-card version).

Smash now shoots birds, as the duels do. Each bird hit is a prize or a cross; a cross loses
everything held and ends the day, and the player can cash out after any prize. The cross chance
was first built to rise with prizes held (10% → 50%) and shown on a ladder; **changed the same day**, first to a flat hidden 25%, then to **one cross hidden among the first 6 hits** (position drawn at the start, held on the server; ECONOMY.md §9.7), with no ladder or odds in the UI, like Fortune Shot's one unlucky card. The server
rolls each bird when it is hit (new action `smashHit`) rather than all at the start, so the client
never knows the next outcome and can't quit just before a cross. The risk is only of free winnings:
nothing is staked or bought (halal rule 2 still holds). A gem-paid "Play on" after a cross (as in Cricket League's Fortune Shot) was built and removed the same day: gems can be bought with money, so paying them for another try at a random reward breaks halal rule 2. A rewarded-ad revive would be the allowed alternative if wanted. **Deploy note (`eco` redeployed to prod 2026-12-07, again after the flat 25% change and a third time for the hidden-cross design; not yet checked live with a signed-in account):** `smashHit` and the new
`claimSmash` (no args) are server actions, and the cross position is drawn by `startSmash`, so `eco` must be redeployed together with the app; an old
function answers `smashHit` with an error and the scene shows "No connection".


## No gem chest skip, and no random packs in the shop

**Date:** 2026-12-07 (owner decision, option "free skips only"). Spec: `docs/superpowers/specs/2026-12-07-shop-storefront-design.md`.

The gem "Open now" on a chest (price `ceil(minutes left / 10)`) is removed from the engine, the
server action list and the UI. A chest now opens when its timer ends, or sooner by a rewarded ad
(not built yet; the chest popup shows a disabled "Watch ad" button). The shop also does not sell
Cricket League's League / Champion / Superstar card packs, and has no piggy bank, because its
rewards were hidden ("x2 ? Cards").

**Why:** gems can be bought with money, so spending them to open a chest whose contents are unknown,
or to buy a random pack, is money for chance (halal rule 2, ECONOMY.md §11.6). This closes the
"paid chest skips" question that §11.6 had left open. The alternatives that would also have been
acceptable were showing the chest's exact contents before a paid skip (rolling the chest when it
drops), or skips with gems earned in play only; the owner chose the simpler removal.

**What it costs:** gems lost their largest sink and payers lost a convenience. The shop gives gems
known-contents uses instead: wild cards, card bundles, coin packs, deal refreshes (ECONOMY.md §9.8).

**How to apply:** if a gem skip, a card pack or a loot box is proposed again, price the exact
contents and show them first, or keep it free. **Deploy note:** the new shop actions (`buyWildCard`,
`buyCoinPack`, `buyGearPack`) exist only once `eco` is redeployed; until then a signed-in player's
purchase is refused by the old function and rolled back, and an old client calling `skipChest`
gets an error from the new one.


## Play Billing: direct plugin, server credit, refund clawback

**Date:** 2026-12-07 (owner chose the recommended options). Spec: `docs/superpowers/specs/2026-12-07-play-billing-design.md`. **Code built; no real purchase made yet.**

- **Direct integration, not RevenueCat.** `capacitor-plugin-cdv-purchase` (the Capacitor build of
  cordova-plugin-purchase; Billing 8.3, Capacitor 6–8) starts purchases; our own `eco` function
  verifies them. RevenueCat would be a new data processor (Data safety and privacy changes), take a
  cut past its free tier, and sit between you and your income. Server authority was already a stated
  precondition for IAP (DECISIONS "client-trusted balances").
- **Credit first, consume after.** The ledger write and the credit are one transaction; the consume
  follows. Word Detective found the opposite order strands purchases (EC-03). Because our server owns
  the balance there is no device-delivery step.
- **Refunds are clawed back and the gem balance may go negative.** That blocks gem spending with no
  new code (every spend checks `gems < price`) and stops refund-then-spend. Coins and cards of a
  bundle are taken back only to zero. This replaces ECONOMY.md §13.3's earlier "floor at 0 and flag".
- **Archer's Cache / the rotating Limited offer is deferred** (extra products and a computed
  "Save n%" valuation). Remove-ads stays unsold.
- **Obfuscator.** The plugin hashes the account id by default; it is set to `'disabled'` so Google
  holds our own `accountHash`, which is what the server checks.

**Deploy note:** `eco` declares the secret `GOOGLE_PLAY_SERVICE_ACCOUNT`; create it before deploying
`eco`, or the deploy fails.


## Duel view is zoomed and cropped at the bottom

**Date:** 2026-12-07 (owner asked: zoom a little, hide the pillar's foot). The arena is drawn on its own camera at 1.15–1.25× (`WORLD_ZOOM_*` in `GameScene.ts`), anchored so the screen ends at world y 990.

- **Why 990, not higher.** The pillar's foot is at y≈982, level with the two crates (y≈923–982). Cutting higher hides the foot but halves the crates, which are solid cover players must see. So the crates stay whole, and the pillar's art is extended 0.4 units below the ground line (`PILLAR_SINK`, art only) so its foot is past the crop and it rises out of the frame.
- **Top is kept.** Arrows arc upward; only a little sky is lost.
- **Two cameras.** HUD and modals stay on the unzoomed main camera (drawn on top, centred by `ui/view.ts`); the world camera is drawn first. New objects are sorted onto one or the other just before render by depth (`UI_DEPTH` 50; set `data('world', true)` for a world object at a HUD depth, like the timing pop). Purely visual: the 1920×1080 layout, physics and the online referee are unchanged.
- **Zoom is capped by width** (`ARENA_SPAN`) so the platforms never reach the screen edge on 4:3.

## Rewarded ads: server-side verification with one-time tickets

**Date:** 2026-12-07. Spec: `docs/superpowers/specs/2026-12-07-rewarded-ads-design.md`.

- **A reward is paid only after AdMob's server-side callback.** The app cannot be trusted to say an ad
  was watched: a modified client could claim every reward up to the cap without one. The server gives out
  a one-time ticket, AdMob's signed callback (`adReward`) records it, and `grantAdReward` pays against it.
  The callback function never changes a balance.
- **The open ticket lives in the economy snapshot, not in a Firestore doc.** The callback only needs
  somewhere to record "this ticket was watched" (`adEarned/{id}`), so there is no per-request write and a
  flood of requests costs nothing; a new request for the same thing returns the open ticket, so a slow
  callback never loses a watched ad.
- **Ads need an account**, like purchases: the server pays them, and a guest on the device save would
  have to be trusted. The web build says ads are in the Android app.
- **The shop's disabled Watch-ad button was removed.** ECONOMY.md §11.3 has no shop placement; a fifth
  placement can be added later with its own cap.
- **"Double your coins" is a fixed 35 × tour.** ECONOMY.md defines the reward that way, so the button
  shows its exact amount instead of promising a doubling.
- **`@capacitor-community/admob` is pinned to 8.5.1.** 9.x needs Capacitor 9; this project is on 8.
- **Test ads by default.** The client uses Google's test unit unless the server answer says `live`, which
  needs `config/ads.live`, a non-tester uid and a configured live unit id (ECONOMY.md §11.7).

## Challenge swaps cost an ad, not gems; the points bar pays a free pack

**Date:** 2026-12-07 (owner). Spec: `docs/superpowers/specs/2026-12-07-challenges-redesign-design.md`.

Cricket League charges gems for extra challenge swaps; we use a rewarded ad (placement `swap`, 2 a day, inside the shared 6) so no gems are ever paid for a re-roll. The persistent points bar (300 points; daily 15, weekly 40) gives an instant pack from the published Gold odds table — earned by play only, never bought.

**Why:** halal rule 2 and the "No gem chest skip" decision. **Ad cap:** the 6 a day is our own guess (account safety, economy, fatigue), not copied from Cricket League — a search found no published limit for it; it lives in `ADS` (`src/economy/ads.ts`) and can be raised.

## Free Rewards: the 12-hour chest became an ad ladder, outside the 6-ad total

**Date:** 2026-12-07 (owner). Spec: `docs/superpowers/specs/2026-12-07-free-rewards-design.md`.

The Free Coins popup now copies Cricket League's Free Rewards: an hourly timer button and a four-row rewarded-ad ladder (150 coins, 250 coins, a Silver pack, 5 gems; rows in order; it starts again 12 hours after its first claim). The free 12-hour chest (600 coins + 5 gems) and the `claim2x` / `bonusgems` ad bonuses were removed.

**Why the ladder is outside the 6-ad daily total:** inside it, a player who also watched match-result ads would be cut off at row 3 or 4 and the ladder would look broken. It has its own cap (4 per window, 8 a day), so the 6 still limits every other placement. Revisit if ad fatigue or account-safety data says up to 14 ads a day is too many; the numbers live in `ADS` (`src/economy/ads.ts`).

**Why the free 12-hour chest was dropped:** the owner chose the ladder to replace it. Rewards stay opt-in and fixed (halal rule 2: the only random part is the Silver pack's contents, which are free and use the published odds).

## Cricket League's tour prizes without its entry fees: rescale the coins, stake nothing

**Date:** 2026-12-07 (owner). Supersedes "Tour entry fees are specified but ship disabled" (2026-08-02), which left the fee as a possible later flip.

Cricket League's tours charge a coin entry fee and pay a prize of about double it. We copy the size of its numbers, never the fee: paying coins (which gems, bought with money, can fill) for a chance at more coins is a stake (halal rule 2, same as "No gem chest skip"). A loss costs nothing; the game pays the win.

**What changed:** every flat coin number ×10 (upgrade and unlock prices, chests, hourly, Free Rewards ladder, deals, challenges, Spin & Win, Smash, gifts, Starter Bundle, starting coins), and a new per-tour `matchMult` (1 / 2.5 / 10 / 30, then 100 / 300 / 950 / 2,400 planned) that scales only a rewarded match's coins: a win pays 50 × it (their net per win, halved, because our losers don't pay). Chests, ads and wheel prizes keep the gentle `mult` (1.0–1.75). Gem numbers did not move.

**Why chests stayed gentle:** Cricket League's real coin income is chests, ads and fees recycling; a match ×30 on top of ×30 chests would flood the sink side (upgrades ×10, doubling per level).

**How to apply:** don't add `tour_entry_fee_enabled` back. If coins inflate, raise the upgrade/gear prices or lower `matchMult`, not add a fee.

## Game feel is visual only

**Date:** 2026-12-16. Hook plan 1 of 3 (juice).

Hit-stop and the kill cam slow tweens, the corpse and the camera — never `simulate()`. Online the round clock is server time and the draw window (1.5 s) must close at the same moment on both phones; slowing the simulation on one phone would split the match. Arrows still fly in real time during slow motion, which reads fine because the round is already decided. **How to apply:** new effects go through `fxTimeScale` (`src/game/killcam.ts`), not `this.time.timeScale` or a slower `dt`.

## Wind tells (pennant, leaves) and ghost trails

> **2026-12-21:** the leaves were removed (owner); the pennant and the ghost trails stay. See "Wind bars and a swinging bow".

**Date:** 2026-12-16. Hook plan 2 of 3. Owner decision: Wind cues default **on** (answered in chat, 2026-12-16).

The 2026-11-28 decision removed the wind *readout* so players learn the wind from their arrows. Play-testing thought: with only the arrows to go on, every round's first shot is a guess, which feels unfair rather than skilful. The tells keep the spirit — no number, no arrow icon, only approximate cues a player learns to read — and a setting turns them off. Birds do not drift with the wind on purpose: `birdPos` is shared with hit detection and Target Smash. **How to apply:** never add a wind value or icon to the HUD; new tells go through `windTell()` (`src/game/windTells.ts`).

## Archer abilities (one per rarity, meter charged by damage)

**Date:** 2026-12-16. Hook plan 3 of 3. Protocol `sa-4`.

Common Steady Aim, Rare Hawk Eye, Epic Heavy Arrow, Legendary Split Shot; the ability comes from the archer's rarity, so no data change and no `eco` function redeploy. A 0–100 meter fills with damage dealt (+25 when you die, so the loser catches up), carries across rounds and starts empty each match. The counterweight is the existing rule that **a headshot always kills**, with or without an ability. The computer arms Heavy Arrow and Split Shot only: Steady Aim would break the human-style shot planner (`playStyle.ts` predicts the normal sway) and Hawk Eye is useless to it, so a disguised bot with a Common archer never uses its ability — a known tell. The bot calibration in `duelSim.ts` does not model abilities. The protocol bump means phones on the `sa-3` build are never matched with `sa-4` builds (M4) until the owner ships the new Android build. **How to apply:** every number is a constant in `src/game/abilities.ts`; tune after play-testing and change both referees through those shared functions, never one side.

## Duck prototype → Sit (game-wide switch, every match type)

**Date:** 2026-12-19. Owner idea: let players duck to dodge arrows. Built as a **prototype** to find out whether it makes duels better before paying for the online version.

The risk is a standoff: arrows take time to fly, so if ducking were free the best play would be to stay down until the opponent's arrow passes, then stand and shoot, and both players would do it. So ducking costs tempo: no drawing while down or standing up (and ducking cancels a draw), at most 1.5 s down, 0.3 s to stand up unprotected, and 1.5 s before the next duck. It protects the head, not the body: the figure is 67% as tall (the height of the crouch art; 62% while the prototype squashed the standing art) and a head hit counts as a body hit. It lives only in the local referee (`GameScene.ts`), only in practice (`mode === 'cpu'`), and the setting is off by default; `net/match.ts` and the protocol do not know it, so it must not reach online or bot matches. Bot matches are excluded on purpose: a disguised bot that ducks when real online players cannot would give the bot away. **Two-thumb controls, and the name "Sit"** (2026-12-19, owner): with the setting on, the left half of the screen is the sit button and the right half draws, so the left thumb sits and the right thumb shoots without looking for a button; the charge meter moved from the bottom left to the bottom middle so no thumb covers it (that applies with the setting off too). Players see "Sit", not "Duck": "duck" is also the bird and is an idiom many players don't know, and "Down" reads as "aim down". The code keeps the name `duck`. **A game-wide switch, not a setting** (2026-12-19, owner): whether Sit exists is the owner's call for the whole game, so it moved from a per-player Settings toggle to `config/features` in the admin panel; every player gets the same game and testers can't switch it off on their own. **Online, bot and friend matches** (2026-12-19, owner, after playing it): Sit now runs in every match type when the switch is on. Online the host referees it like everything else (protocol `sa-5`); the host's switch decides for both phones. Bots sit too now that real players can, so sitting no longer gives a bot away. **How to apply:** if play-testing says keep it, build it for both referees with a protocol bump (the host needs each archer's duck state to judge hits), tune the numbers in `src/game/duck.ts`. If it causes standoffs even with these costs, remove it and the `sit` switch in `config/features`.

## Bots get friend codes

**Date:** 2026-12-20. Owner: the admin panel showed no friend code for bots.
- Bots had none: `social/{bot}` was created with an empty code and no `codes/` entry, so there was nothing to show.
- Now `ensureBotCodes` (hourly `botsTick`) gives each of the 60 bots a random code once, with its `codes/` entry; the admin bot card shows it. Not in `ensureBots`, which runs on every bot match and would add 60 reads each time.
- **Side effect, accepted:** a player who has a bot's code can type it in Friends and the bot answers like after a match. Codes are only visible in the admin, so this is the owner's testing path, not something players can find.

## Bot realism release (schedules, form, presence, requests, growth)

**Date:** 2026-12-20. Owner: "complete the whole plan and apply to prod". Plan: `docs/superpowers/plans/2026-12-20-bot-realism-plan.md`.

- **Switches, not flags in code.** `config/bots` (admin → Config → Server bots) holds eight booleans. Six invisible fixes are **on** unless the doc says exactly `false`; `friendRequests` and `rosterGrowth`, which reach players in a way they have not seen, are **off** unless exactly `true`. A deploy never writes the doc (CLAUDE.md §5); the owner flips them with a reason. `paused` in the same doc belongs to the re-key; the panel saves with `merge` so it is never erased.
- **Matches are planned an hour ahead and recorded an hour later.** `bots/_plan` holds the hour's slots (`botLife.planHour`, a pure function of the hour and the roster). A profile reads it to say `match`; the next hourly run records exactly those matches on both bots (`resolved` stops a re-run recording twice). Cost: a bot's record lags its history by up to an hour, which a player cannot tell from a match that just ended. The alternative (random matches applied at once, as before) stays behind `presenceMatch: false`.
- **Schedules are derived, not stored.** A window is a hash of (bot, local day): the bot's country evening, ±2 h start, ±1 h length, skipped days at 35 / 20 / 8 % (halved at the weekend), the habit moving an hour every three weeks. The stored `activeFrom` / `activeHours` stay as the legacy base and as the length. Fixed UTC offsets, no daylight saving: an hour of error twice a year is invisible.
- **Skill moves ±0.04 a week (plus +0.02 after a level-up, −0.015 / −0.03 after 3 / 5 lost matches in a row)** and is clamped to 0.3–0.8. Calibration (`npm run calibrate:ai` run on skills 0.35–0.69) is in the QA run log; the base range stays 0.42–0.62.
- **Score shapes and abandon rate are modelled, not measured (plan T0.3).** The production project has 118 economy docs and **0** online or friend matches (33 match records, all bot tickets), so there is no human data to sample. `LOSER_POINTS_WEIGHTS` (8 / 17 / 25 / 28 / 22 % for 0–4 points) and `ABANDON_SHARE` (4 %) are an estimate from first-to-5 duels; replace them from `matches/` once real players have played. Abandons only shorten a slot: a match record has no reason field, so a forfeit looks like a normal win.
- **Photos stay skipped (T1.1)**, as decided: a bot looks like a guest, and `boardPhoto` allows only Google's host.
- **New accounts start at level 1–3, not 1–6.** An account created minutes ago at level 6 is a tell; they level by playing like the others.
- **Friend requests (T3.1):** one `botRequests/{bot}__{uid}` doc per pair, ever (created with `create`, so a decline is remembered); 5 minutes to about a day later, inside the bot's window; at most one a day per player across all bots, at most five waiting. Not covered by the re-key tooling: a later re-key would refuse to run until `botRequests` is handled.
- **Skill on the wire (T4.2) is blurred, not renamed.** `play.s` is now the week's form ± 0.015, rounded; installed app builds read `play.s`, so the field name cannot change without breaking them. This only hides the roster value from a casual look at the packets; anyone who reads the app can still learn a bot's strength.
- **Friend-duel handshake (T4.3, needs the next Android build):** the bot friend path said "Opponent found!" at once; a human friend takes a connect and a join first. The screen now says "Waiting for your friend…" for 1.8–5.2 s and starts 1.2–2.1 s after "found". Old builds keep the instant start.
- **Monitoring (T5.1) is a panel card, not an email.** There is no alert email in the project; the Dashboard shows the board share (a banner above 60 % of the top 20) and a 24-hour playing strip. The hourly job also logs a structured `bot_board_share` warning when the share is over the limit, for a log-based alert if the owner wants one. The "median wait before a bot takes the seat" is not recorded anywhere, so it is not shown.

## Bots span the whole skill range (beginners to very hard)

**Date:** 2026-12-20. Owner: bots should be easy and hard at every level, like people ("stronger players are tough to beat, easy players are easy").

- **Before:** every bot had a win chance of 0.42-0.62, and the style table flattened outside that range, so the strongest bot beat the Normal AI about 62 % of the time and the weakest about 43 %. A strong human could beat all 60 more often than not.
- **Now:** `playStyleFor` has four knots (skill 0.10 / 0.42 / 0.62 / 0.92). The middle two are the 2026-12-13 calibration, untouched (a test pins them), so a live bot in that range plays exactly as before. The outer two are measured (400 duels each against the Normal AI): skill 0.10 wins 12.8 %, 0.25 wins 26.5 %, 0.77 wins 77.0 %, 0.92 wins 88.8 %.
- **Roster:** `spreadSkill` gives each bot a skill from 0.10 to 0.90 from its fixed life seed and its level (65 % luck, 35 % level: stronger accounts tend to be higher level, but a level-6 account can be very good and a veteran poor). On the 60 production bots: 2 below 0.2, 8 in 0.2-0.35, 21 in 0.35-0.5, 13 in 0.5-0.65, 11 in 0.65-0.8, 5 above 0.8; mean 0.52, so the average win rate against bots stays about what it was.
- **The record follows the skill** (`rebalanceSkill`, once per bot, marked `skillV: 2`, done by the next hourly `botsTick`): matches played stay, wins become `skill x matches`, headshots and flawless scale with them, and the last ten results are redrawn from the new skill with the same opponents and times. A very strong bot with a 45 % record, or a beginner at 60 %, would have been a tell. Levels, styles, archers, friends and everything else are untouched. Not switchable and not undoable from the panel: it rewrites history on the bots (the app is not launched, so no player has seen the old numbers).
- **Drift and form** now clamp to 0.06-0.95. New accounts from roster growth are rebalanced too.
- **Matchmaking is unchanged:** it still picks by archer Power, not skill, so a player can meet a bot much stronger or weaker than themselves at the same level, as with people. A brand-new player can therefore meet a 0.9 bot; if first matches feel too harsh, add a skill ceiling for low-level players in `pickBot`.
- **Economy:** win coins go to the player who wins, so harder bots pay out less and easier bots more; the average is unchanged (mean skill 0.52) but the spread is wider.

## The top of the bot skill scale is set by hand-play, and bots aim for the head

**Date:** 2026-12-21. Owner played the hardest bots in the dev build and won every match against the first version of skill 0.92.

- **Why the simulator was wrong for strong bots:** `game/duelSim.ts` gives a round to whoever lands the first hit on any zone. In the game a head hit kills (`DAMAGE.head` 100; body 30, legs 15), and the bot used to aim at the middle of whatever it could hit, so it mostly hit bodies. Tightening aim, mistimes and reaction alone (owner's runs: 9-0, then 5-0 with extreme values) barely changed the round share (about 26-29% for the bot).
- **Head aim:** `PlayStyle.headAim` (0 / 0.05 / 0.2 / 0.9 at skill 0.10 / 0.42 / 0.62 / 0.92) makes a bot solve for the head only, falling back to the old body shot when the sway cannot reach it. Mid bots get a little harder as a result; the `headAim` knots for 0.42 and 0.62 are an estimate, not a measurement.
- **Top knot by hand-play:** with head aim on, tolerance 1.5, mistime 0.01, reaction 0.8, the owner won 6 of 10 matches and 56% of rounds against skill 0.92, and 3 of 3 against the earlier default (tolerance 5, mistime 0.055, reaction 1.26, head 0.85). The final knots are the tested set (head 0.9). A strong player should expect roughly an even fight; most players will lose most matches.
- **Not re-measured:** skills between 0.10 and 0.92 are interpolated, and the simulator calibration of the 2026-12-13 middle (43 / 52 / 62 %) still stands only as "against the Normal AI, first hit wins". A damage-aware simulator would be needed to calibrate the whole scale; until then the dev switches `?botSkill=` plus `?botTol`, `?botMis`, `?botReact`, `?botHead` are the way to rate a bot by playing it.

## Wind bars and a swinging bow; new players meet beginner bots; a bot that keeps missing the head settles for the body

**Date:** 2026-12-21. Owner: a beginner (their wife) lost three matches in a row to the hardest bot, could not hit in the middle of a match while the bot did not hit either, and could not see or feel the wind and the aim. The owner built the game from Crazy Games' "Stick Archers Battle", where the bow visibly rises and falls with the aim and a white bar over each head tilts with the wind.

- **Wind bars over the archers: removed the same day (owner).** The white bar over each head is gone, and so are the drifting leaves from DECISIONS "Wind tells" (2026-12-16). The pennant on the pillar is now the only wind tell; Settings → Wind cues switches it. No wind number or icon was ever added to the HUD.
- **The bow follows the aim:** the drawn bow turns with the sway through `AIM_SWING` (0.6) of the aim angle (`Archer.layoutBow`), so a player can see the aim rise and fall as in the reference. The opponent's bow swings too; for a human opponent online their true aim is not known, so that swing is only a local animation. **2026-12-21, later the same day:** the whole figure and its platform now also tip with the aim (see "The archer and platform tip with the aim" below).
- **An earlier try, removed:** archers leaning into the wind (a misreading of the request). Spec `docs/superpowers/specs/2026-12-21-wind-lean-design.md` describes it and is superseded.
- **Skill cap for new players:** `skillCapFor(wins, losses)` limits the bot matchmaking hands out: below 6 matches 0.40, below 15 0.55, below 30 0.70, none after that; none for a player with 12+ matches and a 70 % win rate. The cap beats the play-window preference (a beginner is not shown a strong bot just because it is online); if fewer than 6 bots are weak enough, the 6 weakest serve. Server code: **it needs a `functions` deploy to take effect.** Friend duels and rematches are not capped (the player picked that bot).
- **Head aim gives way to the body:** after two arrows in a row that did not hit, a bot's chance to aim at the head drops to a quarter until one lands (`ShotPlanner.noteShot`, fed by `GameScene`). Checked first: in 400 arenas (800 positions) a hitting shot, and a head-only shot, exists for every bot position, so a long miss streak is the bot's accuracy, not an impossible layout.

## The archer and platform tip with the aim; the body-parts rig is shelved (2026-12-21)

**Owner:** the bow turning in a fixed hand did not look like one character aiming; they wanted the body to move with the sway.

- **Chosen:** the premium still sprites stay. The whole figure (sprite, bow, string, stuck arrows) and the platform under it tip about the feet by `AIM_LEAN` (0.07 degrees per degree of aim: back when aiming up, forward when aiming down, about 3 degrees at the ends of the sway). `Archer.setLean`, `Archer.leanDeg`; `GameScene.platformTilt` tips one container per platform about the archer's feet. Not while sitting; frozen with the hit-stop and kill cam through `fxScale`. Visual only: hit zones, arrows and platform collision keep the unrotated rectangles, so at 3 degrees the head is up to about 0.17 world units from where it is drawn (half a head radius); do not raise `AIM_LEAN` past about 5 degrees without moving the hit zones too. Both referees are untouched.
- **Tried and shelved: a body-parts rig** (`rig.ts`, `rigData.ts`, `archerRig.ts`; on with `?rig=1`, Adventurer only). Head, torso, two-piece arms and legs moved by two-bone IK, so the whole body aimed. Two art routes failed the owner's bar: (1) parts cut out of the flat sprite left holes and mismatched edges; (2) a Flow-drawn "puppet parts sheet" worked structurally but looked flatter, smaller-headed and less painterly than the stills, because Flow was given the 360x480 game sprites as references (the 896x1200 originals are in `designs/generated_bowless/`). A v2 handoff (`docs/superpowers/plans/2026-12-21-archer-body-rig-parts-flow-handoff-v2.md`) regenerates the sheet from the high-resolution originals; not run. The rig code is kept because the maths is tested and independent of the art. Also tried and removed: four painted aim frames cross-faded (it read as pictures changing, not one body moving).
- **Bow and string:** standing, the bow image is drawn in front of the body (depth 20.4) like its string; while aiming or sitting it stays behind the sprite so the fist wraps the grip. The string is a fine cream line (1.5 px) over a dark under-line (3.2 px) with knots at the tips; the bows have no painted string of their own, so this is the only one.
