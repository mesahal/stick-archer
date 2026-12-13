# Bot players that look like real players (social surface)

**Date:** 2026-12-13 · **Status:** design, not built · **Scope:** profiles, history, growth, friends, presence, challenges, admin tag. How a bot *plays* (aim, timing, mistakes) is a separate spec.

## Goal

The 60 server bots (ONLINE_AND_ACCOUNTS.md §2.1) must be indistinguishable from real players everywhere a player can look. Only the admin panel shows a BOT tag. Owner decision: bots exist while there are few real players (DECISIONS.md, 2026-11-28).

Today a player can't tell, mostly because nothing is visible: there are no profiles, and friends are added only by an 8-character code, so no one can befriend an opponent. This design adds those surfaces for everyone and gives bots a matching past.

## 1. Profile contract

- New `eco` action `profile {uid}` returns one `PlayerProfile` for any uid: name, photo or archer, country, member-since; level, Power, main archer and its level; wins, losses, win rate, weekly rank; owned archers, bows, arrows and achievements; last 10 matches (opponent name, score, result, time); presence (online, in match, last seen).
- Two builders: `profileOfPlayer` (from `economy/{uid}`) and `profileOfBot` (from `bots/{id}`). The type has no `isBot` field.
- **Contract test:** both builders run on equivalent inputs; field sets, types and formatting must match, and bot values must stay in the ranges real players produce.
- Real players get a ring buffer of their last 10 matches in `economy/{uid}` (new storage).
- A profile holds nothing private (no balances, email or uid-derived data).
- Entry points (new for everyone): tap the opponent on the Result screen, or a weekly-board row. The profile has Add friend, and Challenge once friends. The client already receives a bot's uid-shaped id with its ticket.

## 2. Bot history and growth

New fields on `bots/{id}`:
- `joinedAt`: backdated to fit level and style.
- `recent[]`: last 10 matches.
- `owned`: archers, bows, arrows, derived from level and a per-bot seed using the real unlock rules in `data.ts`; grows with level.
- Achievements are derived from record and owned items using the real definitions (not stored).

Consistency:
- Player vs bot: the player's ring and the bot's ring get the same entry (names swapped, same score and time), written in the existing transaction.
- `botsTick` pairs two bots in the same play window so both records and both rings update together. Scores follow the real rules (first to 5) and win chance follows skill.
- Level and XP use the real curve; archer upgrades follow the real cost schedule (replacing "every 20 wins"); Power uses `powerOf` so the card agrees with matchmaking.
- Irregularity: days off, occasional main-archer switch on unlocking a better one, streaks and slumps. About 10% of bots lapse (stop playing; "last seen N days ago").
- Existing 60 bots: a one-time deterministic backfill in `ensureBots` from each stored record. No progress resets.

## 3. Friends, presence, challenges

**Friend request to a bot.** The server decides on arrival from a seed of bot + requester: about 70% accept, 15% decline, 15% never answered. The answer and a due time (random delay in the bot's next play window) are stored on the bot doc and applied lazily on the player's next `social` call with the existing `respond` transform; no new scheduler. Unanswered requests behave like an inactive player's (pending until the existing expiry). Bots get `social/{botId}` docs, so lists and the 100-friend cap work unchanged. Gifts to a bot are accepted silently; bots don't send gifts.

**Presence.** Presence goes stale after 150 s without a heartbeat, so the server tops up the presence docs of the caller's bot friends on each `social` call: online or in-match in the play window, last-seen otherwise. To verify at plan time: how often FRIENDS refreshes; if it can sit longer than 150 s without a call, add a periodic refresh.

**Challenge to a bot.** In the play window, the bot accepts after a random 3–12 s. The delayed flip of the invite to "accepted" is a one-off server write via **Cloud Tasks** (adds a service to enable; a client timer was rejected because a modified app could read it, and a per-minute scheduler is too coarse for a 60 s invite). The match is played by the existing AI on the player's phone, not in a Photon room. Outside the window the invite expires after 60 s like an offline human's. Rewards equal a human friend duel (XP only); the bot's record and history update like any bot match.

## 4. Admin, leak checks, tests, rollout

**Admin.** `isBot` is computed server-side from the id and only added to admin responses: BOT badge in player lookup, leaderboard (already), friend lists, and profile view, plus a bots-only/humans-only filter. Bots become rows in lookup, built by the bot builder. The bot view is read-only and also shows skill, style, play window and pending friend answers. Not included: dashboard split of bots vs humans (stats still count bot matches; noted as a known gap) and editing bots.

**Leak checks (each a test).** Identical profile fields/types/formatting; identical error wording and states (out-of-window challenge = offline human's expiry; unanswered request = pending); identical presence doc shape; clients can't read `bots/`; guests and bots both have `photo: null`; one function and latency path for profile reads.
**Known limit:** the app's code and network traffic still reveal the existing `mode: 'bot'` matchmaking call to a reverse engineer. The aim is players who can't tell.

**Tests.** Seeded property tests across many bots and simulated days (record = wins + losses, both sides' history agree, owned items obey unlock rules, Power/level consistent). Emulator tests: request → lazy answer, presence top-up, challenge accepted in the window and expired outside it, Cloud Tasks delayed accept.

**Docs (project contract).** `ONLINE_AND_ACCOUNTS.md` §2.1, `PROJECT_DOCUMENTATION.md` §3 row, `QA_TEST_PLAN.md` cases, `DECISIONS.md` entry (why bots have their own builder; why profiles are shared). Also state that matches can include computer-controlled opponents in the store listing and privacy policy.

**Rollout.** Nothing deployed by this change. Backfill runs the first time `ensureBots` runs on the new code. Old app versions keep working (`profile` is a new action); the profile screen needs an app release.

## Out of scope

Bot play style (aim/timing/mistakes, queue wait variation), bot-sent gifts or friend requests, editing or pausing bots from admin, dashboard bot split.
