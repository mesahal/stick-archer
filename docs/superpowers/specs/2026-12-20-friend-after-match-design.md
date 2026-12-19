# Add friend after an online match, with human-like bot friends — design

**Date:** 2026-12-20 · **Status:** approved by the owner in chat; corrected after reading the code (see §11)
**Builds on:** `2026-11-28-friends-design.md` (friends, gifts, private duels), the bot roster (`src/economy/bots.ts`,
`functions/src/botRoster.ts`, `functions/src/botInvite.ts`) and the human-like bots plan (`2026-12-19-human-like-bots.md`).

## 1. Goal

After an online match, the player can send the opponent a friend request from the result screen. A human
opponent answers as today. A bot opponent must answer, and behave as a friend afterwards, the way a person would:
it can decline or stay silent, it answers at human times and only in its own play hours, it is online only
in its window, and it sometimes sends gifts and friendly-duel invites. Nothing on screen may tell a bot from a human.

## 2. Scope

In: the result-screen button; match-aware bot answers with mixed timing; bot gifts; bot-sent challenges and the
invitee side of a bot match; a badge/refresh so quick answers show; docs, QA rows and tests.
Out: bots removing friends, bot messages, anything for Practice, Smash or friendly duels, new `config/*` switches.

## 3. Result screen

- Shown when the match was online (including a bot fallback; `r.mode === 'online'`), the player is signed in and
  `r.opponent.uid` is set. Hidden for Practice, Smash and friendly duels.
- Sits beside REMATCH / FIND MATCH (`ResultScene.ts`, `REMATCH_Y`). One component, same for human and bot.
- States: **ADD FRIEND**, **Request sent**, **Request pending** (already in `requestsOut`), **Friends** (already friends).
  Hidden when the opponent already sent me a request (`requestsIn`): the existing rule makes that an instant friendship,
  offered as **ACCEPT** instead.
- Calls the existing `friendRequest { uid }`. The existing caps (20 requests a UTC day, 100 friends) apply.
  Failure text from the server is shown under the button.
- The result carries match context for bots: `after: { won: boolean, margin: number, rounds: number }`
  (my result, my winning margin in points, match length). The server validates and clamps it.

## 4. How a bot answers (replaces the flat 70/15/15 in `botAnswer`)

Nothing new is stored on the 60 bots; every value below is derived from the bot id, so stored fields never change.

- **Friendliness** `f = 0.2 + 0.7 * hash(botId)` in [0.2, 0.9], the base accept chance.
- **Match nudge** (from `after`): bot lost to the player +0.12; close game (|margin| ≤ 1) +0.06; player won by 3 or more points −0.12 (corrected in §11). Final chance clamped to [0.05, 0.95]. About 55–60% accept across bots.
- Of the rest: 40% decline, 60% silence (`ignore`: the request just sits). A lapsed bot always ignores.
- **Seeded** per (bot, requester, epoch week; see §11), so asking again the next day cannot re-roll, and repeat calls agree.
- **Timing**, always inside the bot's own play hours:
  - ~12%: 20 s – 2.5 min, only if the bot is active now;
  - ~68%: 3 min – 3 h from now, or from the next window start;
  - ~20%: 20 – 30 h later, snapped into a window.
- The answer is applied lazily, as today, on the player's next social call after its time (`socialCall` in `functions/src/index.ts`).
- `after` is client-supplied; faking it only improves the odds with one bot. Accepted.

## 5. Quick answers show up

The nav badge and FRIENDS tab refresh on the existing 60 s presence tick, so a quick answer appears without
opening Friends. **First plan step:** confirm what that tick calls today; if it does not read `social`, add one
cheap read at most once per minute while the app is on a menu screen.

## 6. Bot friends over time

- **Presence:** unchanged (online only in the window; real last-seen otherwise).
- **Gifts, lazy, no job.** On a social call, each bot friend that is in or past its window today may have sent the
  daily 20 coins: chance `0.2 + 0.6 * f`, seeded per (bot, player, UTC day); +0.2 if the player gifted that bot
  yesterday. Added to the inbox with a deterministic id `${botId}-${day}` (no duplicates), 7 day expiry. Existing
  inbox cap (50) and collect cap (10 a day) apply. Never before the bot's window starts that day.
- **Bot challenges, scheduled.** New function `botFriendsPing`, every 10 minutes: reads `presence` where
  `state == 'online'` and `at` is within 150 s (limit 100). For each such player with a bot friend that is online in its
  window and a small chance, it creates one `invites` doc from the bot (room `l:<id>`, 60 s). At most one bot challenge
  per player per UTC day, never while the player is in a match. Idempotent: re-running adds nothing for a player who
  already has an open invite or a bot challenge today. Needs a composite index on `presence (state, at)`.
- **Invitee side of a bot match (client).** Accepting an invite whose room starts with `l:` and whose sender is a bot
  starts a local match against that bot's style (as the challenger side does today). Rules and rewards unchanged:
  XP only, no coins, counts toward the 40/day cap. During a match or matchmaking the invite is declined automatically, as now.

## 7. Files expected to change

`src/scenes/ResultScene.ts` (button), `src/economy/bots.ts` (`botAnswer`, friendliness, gift roll),
`src/economy/social.ts` (request carries `after`), `functions/src/index.ts` (`socialCall`, `botFriendsPing`),
`functions/src/botInvite.ts` (invite from a bot), `firestore.indexes.json`, `src/scenes/GameScene.ts` / invite UI
(invitee of a bot challenge), `src/ui/invite.ts`; docs per the CLAUDE.md contract:
`phaser-game/docs/ECONOMY.md` §10, `ONLINE_AND_ACCOUNTS.md`, `QA_TEST_PLAN.md`, `QA_BOT_PLAYERS_PHONE.md`, `DECISIONS.md`.
`src/net/match.ts` is not touched: bot friendly duels run in the local referee.

## 8. Testing

- Unit: `botAnswer` accept rate within 50–65% over many (bot, uid) pairs; the nudges move it in the right direction;
  same inputs give the same answer; weekly seed; all answer times fall inside the bot's window; the three timing shares.
- Unit: gift roll deterministic, never before the window, never duplicated, respects caps.
- Emulator (`functions/`): request → pending → answer applied on next call; `botFriendsPing` creates at most one invite per
  player per day and never during a match; re-run is a no-op.
- Browser (`?profile=<name>`, emulators): result button states for a human-like and a bot opponent; accept and decline
  paths; invite from a bot starts a local match.

## 9. Deploy and risk

Needs `functions` and `firestore` (index) deploys with `--project prod`. No `config/*` changes and no data written to the
live project until real players use it. Riskiest part: `botFriendsPing`; capped at 100 players a run and safe to re-run.
Players get the client part only with the next Android build, which the owner builds and uploads.

## 10. Open items for the plan

1. What the 60 s presence tick calls today (§5).
2. Exact result-screen position of the button (art check on a phone-sized viewport).
3. Whether the human-side invite popup already shows a bot as sender without special cases.

## 11. Corrections found while writing the plan (2026-12-20)

These override the text above; the plan (`docs/superpowers/plans/2026-12-20-friend-after-match.md`) uses them.

1. Gift amount is `SOCIAL.giftCoins` (100), not 20. Gift chance is `0.2 + (f - 0.2) * (0.6 / 0.7)`, i.e. 20%–80%.
2. The result button shows for `r.mode` `'online'` **and** `'bot'` (a bot-fallback match is `'bot'`).
3. The invitee side of a bot challenge needs no new client work: `MatchmakingScene` already runs a local bot match for any private room starting with `l:`.
4. The 60 s heartbeat only writes presence. While a request is waiting it now also refreshes `social`, so quick answers appear (§5 is no longer an open item).
5. `after` is `{ won: boolean, margin: number }` with `margin` = my score minus theirs, clamped to ±5; `rounds` is dropped (the match length is `MATCH.scoreToWin`).
6. Bot answers move out of `bots.ts` into a new `economy/botFriends.ts`; `social/{uid}` gains optional `botGifts` and `botChallengeDay`.
7. Final behaviour after review: bot gifts are capped at 2 per player per UTC day and never come on the day the bot became a friend (uncapped, about 20 bot friends would fill the 10-a-day claim cap, about 1,000 coins a day against about 500 a day of tour-1 income). The quick-answer heartbeat calls `social` only for requests younger than 10 minutes (`ANSWER_WATCH_MS`) and not during a match. The week in the answer seed is an epoch week (weeks start Thursday), not an ISO week.
