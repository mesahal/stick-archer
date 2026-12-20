# Bot realism: plan to close every known gap

**Date:** 2026-12-20. **Owner's goal:** server bots should feel exactly like real players, to players and in the admin panel (only the admin may say "bot"). Builds on `specs/2026-12-13-bot-players-design.md` and the bot entries in `Documentation/DECISIONS.md`.

**Status (2026-12-20, end of day):** all of Phases 0 to 5 are built, tested and merged; what each task became, and what deviated, is in `Documentation/DECISIONS.md` "Bot realism release" and `Documentation/PROJECT_DOCUMENTATION.md` §3. Deviations: T0.3 could not sample real matches (production has none), so the score shapes are modelled; T1.1 stays skipped; T3.2 starts new accounts at level 1-3; T4.2 blurs `play.s` instead of renaming it (old builds read it); T4.3 and the friend-duel wait need an Android build; T5.1 is a panel card plus a log warning, not an email.

**How this was made:** from reading `phaser-game/src/economy/bots.ts`, `botFriends.ts`, `profileBuild.ts`, `functions/src/botRoster.ts`, `botFriends.ts` and `index.ts`. Nothing was tested live. Items marked **Verify first** rest on an inference that task 0 must confirm before any code is written.

## Gap list (G1–G17)

| # | Gap | Evidence |
|---|---|---|
| G1 | Bots have no profile photo (minor: guests also show the archer portrait; see T1.1) | `profileBuild.ts` sets `photo: null` for every bot |
| G2 | Presence is only online/offline, never `match` | `botPresence` in `bots.ts` |
| G3 | Matchmaking ignores a bot's play window: a bot you just played can show "offline" on its profile | `pickBot` filters on `!lapsed` only, not `botActive` |
| G4 | Bots show no coins or gems in the admin (a dash) | no wallet by design |
| G5 | Bots never send friend requests; no variety beyond answers, gifts, challenges | `botFriends.ts` |
| G6 | Fixed daily schedule, random UTC hour regardless of country (a Bangladesh bot plays at 3 a.m. local) | `activeFrom`/`activeHours` fixed, drawn uniformly |
| G7 | Skill is fixed for life and ignores form, level-ups and who they play | `skill` field |
| G8 | Background scores always 5–0..4; no abandons, forfeits or long games; history uses made-up opponent names | `tickRoster`, `synthRecent` |
| G9 | Roster is exactly 60, forever; no joins, leaves, renames or country moves | `BOT_COUNT` |
| G10 | No weekly rhythm: every week looks like the last | `tickRoster` |
| G11 | Main archer changes only at level 4/10/20 | `maybeSwitchMain` |
| G12 | Skill is readable in traffic (`play: { s }`) | DECISIONS.md, accepted |
| G13 | Bot friend duels skip the room handshake humans use | `friendly` bot ticket. **Verify first** |
| G14 | The 60 ids and names are derived from `ROSTER_SEED`, which may ship in the app bundle | `botId()`, `HANDLES`. **Verify first** (task 0) |
| G15 | A bot's coin/gem standing and week-by-week earnings are not recorded, so admin can't judge "looks real" over time | follows G4 |
| G16 | No monitoring that bots stay indistinguishable | none exists |
| G17 | Kill switches: none of the bot behaviour can be turned off without a deploy | no `config/bots` |

## Principles

1. **Derived, not stored, where possible.** Stored bots never change today (DECISIONS: "Stored bots never change"). Keep behaviour pure functions of (bot id, date) so there is no migration and results are reproducible in tests. Store only what a player could later check (record, recent matches, joinedAt).
2. **Same shape as players.** A bot profile must pass the existing contract test; extend it, do not special-case.
3. **Config switches, default off for anything that reaches players in a new way** (G5 friend requests, G9 roster growth). Defaults for invisible fixes are on. A deploy never flips a `config/*` value (CLAUDE.md §5).
4. **Calibrate, don't guess.** Anything touching win rates re-runs `npm run calibrate:ai`; anything about score shape or abandon rates is sampled from real recorded duels (`matches/`), not invented.

## Phase 0: facts and guard rails (do first, small)

- **T0.1 Bundle audit (G14).** Build the web and Android bundles and grep for `ROSTER_SEED`, a handle from `HANDLES`, and `botId`. Result decides T4.1.
- **T0.2 Handshake audit (G13).** Time a human friend duel and a bot friend duel from challenge to first shot; list every difference visible to the player (screens, delays, toasts, who the "host" is).
- **T0.3 Sample real data.** Using the admin matches list: histogram of final scores, share of abandon/forfeit, match length, and wins per player per day for real players. Save as `functions/test/fixtures/human-stats.json` (numbers only, no uids).
- **T0.4 Indistinguishability test.** Extend `profileBuild.test.ts` to compare `profileOfPlayer` and `profileOfBot` field by field (keys, types, null-ness, id shape). Add a "tells" list that later tasks must shrink.
- **T0.5 `config/bots` doc and reader.** Keys: `photos`, `presenceMatch`, `schedule`, `drift`, `friendRequests`, `rosterGrowth`, `scores`. Defaults in code; absent doc = defaults. Add to the admin Settings card with a reason, like `config/features`. Covers G17.

## Phase 1: cheap and most visible (no protocol change)

- **T1.1 Profile photos (G1): downgraded, probably skip.** Checked in code: a player without Google sign-in shows their **archer's portrait** in the game (header tile, leaderboard rows), and an initial tile only in the admin panel. A bot (`photo: null`) already looks exactly like that guest. Other players' photos appear in the game only on the weekly leaderboard rows, and `boardPhoto` (`economy/league.ts`) accepts only `googleusercontent.com` URLs on purpose, so our own hosted avatars would be rejected. Giving bots photos would mean loosening that allowlist for little gain. Decision: leave bots photo-less (they read as guests); revisit only if the board shows many Google users with photos next to bots with none.
- **T1.2 Matchmaking respects the play window (G3).** `pickBot` prefers bots where `botActive` and `!lapsed`; falls back to any non-lapsed bot only if none is in its window (rare hours). Test: a seeded search never hands out an out-of-window bot while one in-window exists. Also keeps `lastSeen` honest.
- **T1.3 Admin shows what a bot earned (G4, G15).** Add `coinsEarned` (lifetime, from `botWinCoins` per win) to `BotDoc`, filled once by `upgradeBotDoc` from `wins` and level history, then incremented in `recordBotMatch`. The Players list shows it in the Coins column with a muted "earned" label and a tooltip; gems stay a dash. No fake wallet. **Reason:** a made-up balance would have to be kept consistent forever; earned winnings already exist implicitly.
- **T1.4 Score shape and abandons (G8).** Replace `Math.floor(rng()*5)` with a draw from the T0.3 histogram (including long games and the share of abandon/forfeit). Record `reason` for background matches like human records. Change `synthRecent` opponent names to other roster bots plus handles, so a bot's history names accounts that exist. Existing recent history is left alone.

## Phase 2: behaviour over time (derived, no stored state)

- **T2.1 Presence `match` (G2).** Pure `plannedMatches(botId, hourStart)` returns the match slots (start, length, opponent bot) for an hour from a hash. The hourly tick resolves the previous hour using the same function (so the record matches what players saw), and `botPresence` reports `match` while now is inside a slot. Opponent bot shows `match` in the same slot. Slot lengths come from T0.3. Test: tick and presence agree; a bot is never in two slots.
- **T2.2 Local-time schedules (G6).** `scheduleOf(doc, utcDay)`: window set in the bot's country local evening (table of country → UTC offset, no DST needed beyond a fixed offset), style sets length; per-day variation: skip days (casual 35%, regular 20%, grinder 8%), start ±2 h, length ±1 h, a weekend bump; the base hour drifts by an hour every few weeks. Replaces `activeFrom`/`activeHours` reads in `botActive`, `playsNow`, `tickRoster`, friend answer timing and `botFriendsPing`; the stored fields stay as the legacy base. Test over 8 weeks: windows differ day to day, stay in local evening, skip rate matches the table.
- **T2.3 Skill drift and form (G7).** `effectiveSkill(doc, weekKey) = skill + drift`, drift a bounded deterministic walk per (id, week), ±0.04, plus a small bump for a few days after a level-up and a dip after a long loss streak read from `recent`. Used by `tickRoster` (win odds) and by the `play: { s }` sent for a live bot match. **Must re-run `calibrate:ai`**; widen the drift only if win rate against players stays in the 42/52/62 targets.
- **T2.4 Weekly rhythm (G10).** A per-(id, week) volume multiplier (0.3–1.7, some weeks near zero) applied to `matchesThisHour`, so the weekly board changes hands and not every week is the same bots on top. Board prizes are unaffected (bots are never paid).
- **T2.5 Archer changes (G11).** Weekly, 4% chance per bot to switch main among archers it owns within one rarity step (either direction), then maybe back. Uses `botCollection` so what it switches to is always owned.

## Phase 3: new behaviour players can see (switch default OFF)

- **T3.1 Bots send friend requests (G5).** After a bot plays a human, with probability from `friendliness`, the bot requests friendship within 5 minutes to a day, inside its play window, at most one request per human per bot ever, at most 1 per human per day across all bots, and never to someone with a full friend list or a pending inbox over its cap. Reuses the friend-after-match flow in reverse. A decline from the human is remembered and never repeated. Needs `config/bots.friendRequests = true`.
- **T3.2 Roster growth and churn (G9, G14).** New bots join at roughly one every 3–5 days (level 1–6, `joinedAt` = creation), a few lapse permanently over weeks, and a very small share rename once (a player sees the name change like a human's). IDs for new bots are random 28-char strings stored in a `bots/_roster` doc, so membership is data, not a seed. Cap at 150. `isBotId` becomes a server-side lookup against the roster doc; any caller in shared code (see T0.1) moves server-side. Needs `config/bots.rosterGrowth = true`. Existing 60 keep their ids (renaming them would break friends and history).

## Phase 4: hard parts (only if the audits show a tell)

- **T4.1 Re-key the 60 bots (G14): decided, migrate.** The bundle audit (2026-12-20) found the id formula and seed in the shipped web bundle, so the ids are computable. Owner said do the migration. Full design: `specs/2026-12-20-bot-rekey-design.md`. It moves from Phase 4 to the front of the queue (it is the roster-as-data work T3.2 needs): Release A (roster doc, `traitSeed`, seed out of the bundle, no behaviour change), then the rewrite script (dry run, emulator test, owner-approved live apply).
- **T4.2 Skill in traffic (G12).** The phone simulates the bot, so the parameters must reach it. Rename and quantise (`play.s` becomes an opaque trait bundle, skill folded with others), and add small noise so it does not equal the roster value. This hides it from casual packet reading only; say so in DECISIONS.md.
- **T4.3 Bot friend duel handshake (G13).** From T0.2: add the missing waits and screens (same delay distribution as a human acceptance, the "opponent is getting ready" step) so the two paths are indistinguishable by timing.

## Phase 5: monitoring and rollout

- **T5.1 Tells dashboard (G16).** Admin Dashboard adds: share of bot vs human wins, median wait before a bot takes the seat, online-bot count by hour (should follow country evenings), friend request and gift counts by bots, weekly bot board share. Alert (existing alert email path) if bots hold more than 60% of the weekly board top 20.
- **Order and releases.** Release 1 (functions + hosting): T0.x, T1.1, T1.2, T1.3, T1.4. Release 2: T2.x (calibrate first). Release 3: T3.x, switches off, owner flips one at a time with a reason. Release 4: Phase 4, includes an Android build for T4.1/T4.2/T4.3 and is shipped before the functions deploy that depends on it (DECISIONS: old builds and new ids).
- **Per release:** typecheck and tests in `phaser-game/`, `functions` emulator tests (JDK 21), browser check, update `QA_TEST_PLAN.md` (new AD cases), `PROJECT_DOCUMENTATION.md` §3, `DECISIONS.md` for each deliberate trade-off (esp. T1.1 photos, T2.3 skill, T4.1/T4.2), then merge, push and deploy only the parts that changed.

## Risks and costs

- **Writes:** presence slots (T2.1) are computed, not stored; T1.3 adds one number per bot. Roster growth adds a doc per new bot. No new scheduled job.
- **Win rate:** T2.3 is the only change that can shift how hard bots are. Gate on calibration.
- **Trust and policy:** T3.1 makes the game contact a human on a bot's behalf. Keep the cap low, never message, and give the owner the switch. T1.1 must not use real people's photos.
- **Detectability is not zero.** A reverse engineer with the app can still recognise bot traffic (T4.2 says why). The target is: indistinguishable to players, the admin, and a casual look at the data.

## Owner decisions needed

1. ~~Photo source~~ Answered: a guest shows the archer portrait, so T1.1 is skipped.
2. Roster size cap and growth pace for T3.2 (150, one per 3–5 days proposed).
3. Whether bots may send friend requests (T3.1) at all.
4. ~~Re-key~~ Answered: yes, migrate (audit found the seed in the bundle). Still needed: the owner's go on the live apply, at a quiet hour.
