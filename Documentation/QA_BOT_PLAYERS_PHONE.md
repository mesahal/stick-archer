# QA checklist — bot players on a real phone (live project)

> What the browser and emulator runs could not show: how the new profile screen, friend requests, challenges and bot play
> feel on a real phone against the live `stick-archer-ea654` project. Cases are written so a tester can follow them without
> reading code. Log the run in [QA_TEST_PLAN.md](QA_TEST_PLAN.md) §18 and any bug in §17.
> Design: `docs/superpowers/specs/2026-12-13-bot-players-design.md` and `…-bot-play-style-design.md`.

## 0. Before you start

| # | Check | How |
|---|---|---|
| 0.1 | The deploy is live (done 2026-12-13: functions, indexes, hosting) | `firebase functions:list --project prod` shows `eco`, `botsTick`, `admin` **and `botAnswerInvite`** (a task-queue function), all `asia-south1` |
| 0.2 | The Cloud Tasks queue exists | Google Cloud console → Cloud Tasks (project `stick-archer-ea654`, region asia-south1): a queue named `botAnswerInvite`. If it is missing, the challenge cases (BP9–BP11) cannot pass |
| 0.3 | The roster was upgraded | Admin → Players → **Bots**: 60 rows with a BOT badge; open one: it has a join date, recent matches, settings. No two bots share a name |
| 0.4 | A new app build is on the phone | The profile screen and play style are client changes. An older build still plays (bots look as before) but has no profile screen. Note the version code |
| 0.5 | Test accounts | Two real phones or one phone + the browser (second account), both **signed in**. Use throwaway guests, never an account with purchases. Test ads only (see memory: never live ads on testers) |
| 0.6 | Write down | Phone model, Android version, network (Wi-Fi / mobile data), app version |

Admin lookups below use `/admin` on the live site, signed in as the owner.

## 1. Profiles look the same for everyone

| ID | Steps | Expected |
|---|---|---|
| BP1 | Play PLAY → Forest until the opponent is found (8–28 s, usually 10–14 s). Finish or leave the match. On the Result screen tap the opponent's portrait | A profile opens: name, country, level, Power, wins/losses, win rate, member since, 10 recent matches, collection. Back returns to the Result screen |
| BP2 | Play a real match against the second account (humans). Open that opponent's profile the same way | Same screen, same layout and wording as BP1. **Nothing** anywhere says or hints at "bot" |
| BP3 | RANK tab → LEADERBOARD: tap a row that is not yours | That player's profile opens; back returns to RANK |
| BP4 | FRIENDS → RECENT OPPONENTS | Both the bot and the human you played appear, each with ADD. Tapping the name opens the profile |
| BP5 | Compare a bot's profile with a human's: level vs Power vs record, collection size, "member since", recent matches (opponent names, scores, times) | The bot looks like a believable player of that level: not 100% wins, history newest-first, times spread over days, never an empty profile. Note anything that looks off (round numbers, identical names, impossible dates) |
| BP6 | Open the same bot's profile twice, an hour apart | Same name, level never goes down, record only grows, "last seen"/online changes plausibly |

## 2. Friend requests to a bot

| ID | Steps | Expected |
|---|---|---|
| BP7 | On a bot's profile tap ADD FRIEND. Then open FRIENDS → REQUESTS / the friends list over the next hours | Button changes to REQUEST SENT. About 7 in 10 requests are accepted after minutes to hours (the bot appears in FRIENDS, online or "last seen"), some are declined (the request disappears), some are never answered (stays pending). Send to 5–6 different bots and record the mix |
| BP8 | With an accepted bot friend, open FRIENDS and leave the screen open for 4 minutes | The bot stays online while it is in its play hours (the screen refreshes itself every minute) and shows last seen when it is not |

## 3. Challenging a bot friend

| ID | Steps | Expected |
|---|---|---|
| BP9 | Challenge a bot friend that shows **online** | "Waiting for …" popup; within about 3–12 s it is accepted (about 85% of the time; otherwise "can't play right now"); a friendly match starts against it |
| BP10 | Finish that match (win once, lose once) | XP only: **no coins**, no chest, nothing on the weekly board. Level-up rewards still come as usual |
| BP11 | Challenge a bot friend that is **offline / last seen hours ago** | Popup counts down 60 s, then "didn't answer", exactly as for an offline human friend. No error, no instant refusal |
| BP12 | Challenge the human friend on the other phone for comparison | The usual private duel (Photon room), XP only. Notice any difference in the waiting screen compared with BP9 (there should be none you can see) |

## 4. How bots play

| ID | Steps | Expected |
|---|---|---|
| BP13 | Watch a bot's bow for a few shots (a normal bot match from PLAY) | The bow keeps swaying up and down like yours and lets go at slightly different angles each time; it does not glide straight to one angle and fire. Some draws are shorter than full |
| BP14 | Play 10 bot matches in a row (vary the bots) | Wins and losses mix; you are not winning or losing every one. Write down your record. Compare a bot's stated record (profile) with how it plays: a bot with a ~55% record should be roughly even for you at equal Power |
| BP15 | Play one Practice (CPU) match | Practice still plays as before (the bow glides to the angle). This is on purpose |
| BP16 | Two different bots, one high-record and one low-record | The higher one should feel a little quicker and more accurate. No bot should feel scripted (identical timing every shot) or hopeless |
| BP17 | Play on mobile data, and once drop the connection for 5 s mid-match | The bot waits (no free shots) and the usual "Connection lost — reconnecting…" banner shows, as before |

## 5. Admin (owner, `/admin`)

| ID | Steps | Expected |
|---|---|---|
| BP18 | Players → Bots; open the bot you played | BOT badge; settings (play style, win chance, play hours UTC, lapsed, pending requests); recent matches including the one you just played (same score, opponent = your display name) |
| BP19 | Open your own player card | Friends list marks the bot friends with a BOT badge; none of this is visible in the game |
| BP20 | Leaderboard tab | Bots are marked BOT; humans are not |
| BP21 | Try Grant coins on a bot uid | Refused ("Bots have no account to change") |

## 6. Regression smoke (the Smoke set in QA_TEST_PLAN.md §3)

Run the whole Smoke set once on the phone. The bot work touched matchmaking, the Result screen, FRIENDS, RANK and the
duel's AI path, so confirm: a Practice match, a bot match to the Result screen with rewards, Rematch, FRIENDS add-by-code,
Result → Continue, and the RANK board.

## 7. Human-likeness (bot play style)

| ID | Steps | Expected |
|---|---|---|
| BP22 | Play 5 bot matches; each time note how long the bot takes to start drawing after a point | Mostly about the same, but now and then clearly slower; never a metronome |
| BP23 | Watch 10 bot shots in strong wind and 10 in calm air | In strong wind its misses lean with the wind (the same way for the same bot); in calm air it is accurate. Two different bots lean differently |
| BP24 | Win the first three rounds against a bot, then watch its next shots | It looks rattled (more misses) for a few shots, not for the whole match; its first shots of a match are a little loose |
| BP25 | With Sit on, shoot 15 arrows at a bot that would hit it | It sits for some, not all and not none; two different bots sit at different rates; it never sits twice for one arrow |
| BP26 | Watch it over several matches | Now and then it sits for an arrow that was going to miss anyway |
| BP27 | Practice vs computer with Sit on | The computer's Sit is as before (tier by Easy/Normal/Hard) |
| BP30 | Press PLAY 6 times when no human is searching, timing each wait | Waits differ (roughly 8–28 s, mostly 10–14 s); no two in a row identical |

## What to record

- Pass / fail per case, with the phone and build.
- For BP7: how many of N requests were accepted, declined, ignored, and the delays.
- For BP14: your win count out of 10, plus the bot levels.
- Screenshots of anything that looks different between a bot and a human (BP2/BP5) — that is the bug.
- Anything that made you think "that is a bot", and why. That is the most valuable finding of this run.
