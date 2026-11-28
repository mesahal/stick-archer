# Stick Archer — Project Documentation

> Single source of truth for **what the game is, what's implemented and what isn't.** The
> [Implementation Status](#3-implementation-status-matrix) matrix is the one status table —
> other docs link here instead of keeping their own.

**Related docs:** [`phaser-game/README.md`](../phaser-game/README.md) (run, layout) ·
[Economy design](../phaser-game/docs/ECONOMY.md) ·
[Online duels and accounts](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) ·
[Decisions](DECISIONS.md) · [Play release checklist](PLAY_STORE_RELEASE.md) · [Cricket League study](CRICKET_LEAGUE_REFERENCE.md) ·
[Art prompts](ART_ASSET_PROMPTS.md) · UI mockups and specs in [`designs/`](../designs/)

- **Stack:** TypeScript · Phaser 3.90 · Vite · Vitest · Firebase (accounts, cloud save)
- **Targets:** web now; Android/iOS later via Capacitor
- **Genre:** 1v1 physics archery duel with a Cricket League-style collection economy
- **Last updated:** 2026-11-27 — the Unity project was removed; the Phaser build is the game
  (DECISIONS "Unity project removed").

---

## 1. Game Overview

Two archers face off on a generated arena. The bow **sways on its own**; the player **holds to
draw** and **releases to fire** at the current angle and power. Arrows feel **wind and gravity**,
which change every round and are **not shown** on screen — players read them from the arrows'
flight. First to **5 kills** wins.

Modes:
- **Online duel** — matchmaking by tour; if no human is found in a random **10–15 s**, a computer opponent
  shown as a player (owner decision, DECISIONS).
- **Practice** — vs the computer at Easy / Normal / Hard; half coins, no chests.

Between matches: collect and upgrade **archers** with cards and coins, climb **tours**, open
**chests**, buy **daily deals**, finish **challenges** and **achievements**
([ECONOMY.md](../phaser-game/docs/ECONOMY.md)).

---

## 2. Road to production

What stands between today and a store release, roughly in order. Status per item is in §3.

1. **Photon adapter** — ✅ built and played live 2026-11-28 (region Chennai, Firebase-verified players); still to try on real phones and mobile data.
2. **Firebase project** — ✅ live: `stick-archer-ea654` (asia-south1), deployed 2026-11-28.
3. **Server-authoritative economy** — Cloud Functions behind the existing `Economy` methods
   (ECONOMY.md §13), then Remote Config for the tables.
4. **Art** for the 5 placeholder archers, tour 5–8 backgrounds, chest tiers.
5. **Capacitor packaging** + testing on real phones — then the Play release steps in
   [PLAY_STORE_RELEASE.md](PLAY_STORE_RELEASE.md) (upload key, legal pages deployed, Play Console forms, 14-day closed test).
6. **Monetization** — Google Play Billing for gems, rewarded ads (ECONOMY.md §11).
7. **Friends and private duels** (ECONOMY.md §10).

---

## 3. Implementation Status Matrix

✅ implemented & verified · 🟡 partial · ⬜ not started

| Feature | Status | Notes |
|---|---|---|
| Core duel vs computer (sway, charge, arrows, wind/gravity, head/body/leg damage, rounds, first to 5) | ✅ | Full CPU-vs-CPU matches run to the Result screen with no errors (browser harness, 2026-11-27) |
| AI opponent, 3 difficulties | ✅ | Vitest: a hitting shot exists in ≥97% of 300 arenas from both sides; Hard ~90–100% / Normal ~40–90% / Easy ~15–40% accuracy |
| Arena generation (seeded), birds, trajectory preview, HUD, pause | ✅ | |
| Home, Settings, Daily Rewards, Results, local save (coins/gems/XP/levels) | ✅ | Daily Rewards claim + claimed state verified in browser |
| Economy ([ECONOMY.md](../phaser-game/docs/ECONOMY.md)): 7 archers with card unlock/upgrade and per-archer power, 4 tours, 4-slot timed chests with gem skip + published odds (tap a chest → info popup with Unlock / Open now, 2026-11-28: all three states and `?` → odds seen in the browser; Unlock not run end-to-end there because the signed-in cloud save replaced the test chests; 2026-11-28 later: slots redrawn as a 2×2 grid of portrait cards — timer band on top, chest in focus, "Open N 💎" / Unlock / Open! bar at the bottom, "Speed up!" ad bubble on the unlocking chest that only toasts "coming soon" until rewarded ads exist — seen in the browser at 20:9 and 4:3 with waiting, unlocking, ready and empty slots, Unlock → countdown + bubble checked on a local engine; not checked on a phone), Shop daily deals, daily/weekly challenges, 17 achievements, bottom-nav shell | 🟡 | Built 2026-11-27 and played through in the browser: a bot win paid coins/XP and a chest, chest start → gem skip → reveal, Goals claim + swap, Shop deal purchase, archer upgrade and card unlock all worked. Signed in, it is **server-authoritative** through the `eco` Cloud Function (all balances, archers, chests, deals, goals in `economy/{uid}`), verified on the Firebase emulator: 7 emulator tests plus a browser run on 2026-11-28 (server balances, a tampered local save restored from the server, offline match queued and paid on reconnect); **deployed 2026-11-28** to the live project `stick-archer-ea654` (asia-south1) and spot-checked there from the browser: guest sign-in, server-confirmed timed chest, match ticket, a loadout signed with the production key, and the rules refusing direct writes to economy/social/matches and a faked presence level. A full match on the live project wasn't played yet. **Anti-cheat** (2026-11-28): every match needs a server ticket and 20 s, online duels pay only when both players' reports agree, offline matches pay nothing (record only); verified with 12 emulator tests and a two-tab duel on the emulator (winner and loser each paid once, a 2 s practice match recorded but unpaid, an offline match recorded but unpaid). Bot/practice wins are still the device's word within the daily caps. Without a Firebase config it runs on the device save. 5 of 7 archers are tinted placeholders of the 2 painted ones **in the duel** (their cards have their own portraits). Not built: tours 5–8, gem purchases (shown as "Google Play version"), ads |
| Friends, private (friendly) duels, gifts ([ECONOMY.md](../phaser-game/docs/ECONOMY.md) §10) — FRIENDS tab | 🟡 | Built 2026-11-28, signed in only. Verified on the Firebase emulator: 2 emulator tests (request → accept, gift → collect, invite → accept, rules for invites and presence) and a two-tab browser run (add by code, accept, gift + COLLECT ALL +20 coins, challenge popup → accept → private duel played to 5–3: winner +100 XP / 0 match coins, loser +25 XP; badge updates live; without Firebase the tab explains accounts are needed). Deployed 2026-11-28; on the live project two browser profiles did add-by-code → accept (live badge) → gift → collect +20 coins. A live challenge/private duel wasn't run (same code path as the emulator run). "Play a friend" challenge progress covered by unit tests only (it wasn't rolled in the browser run) |
| Weekly world leaderboard (GOALS tab) + Challenges moved to a HOME button under Practice — [ONLINE_AND_ACCOUNTS.md](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) §3.1 | 🟡 | Built 2026-11-28: ranks verified public online wins plus up to 10 server-bot wins a day; the server bots have rows of their own; practice, client-side bot and friend-duel wins never count. Written by the `eco` function; no rewards. Rows show the player's Google photo when they're Google-linked (stored on the row by the function, Google's photo host only), else their archer; my row uses my live photo / current archer. Verified on the Firebase emulator: 2 emulator tests (an agreed duel gives the winner `wins: 1` and the loser no row; clients can't write rows) and in the browser at 4:3 against seeded rows — top 20 in two columns, tied wins share a rank, my row pinned with "(you)", Challenges screen opens from HOME and back. **Deployed 2026-11-28** (function + rules) to `stick-archer-ea654`; from the browser the live board loaded (empty: "No ranked wins yet this week"). No live online win has been played onto it yet; not checked on a phone or at 20:9. **Photos + layout fix (2026-11-28, later):** ≤10 rows now sit in one centred column, my pinned row only shows when I'm outside the top 20 and no longer runs under the nav bar — checked in the browser at 4:3 and 16:9 with stubbed rows (data-URL photos). Emulator test checks a guest's row has `photo: null`. `eco` with photos **deployed 2026-11-28** to `stick-archer-ea654`. **Not yet:** a real Google photo on a live board row hasn't been seen (no Google sign-in in the test browser; rows only gain a photo at the player's next counted win) |
| Royal-blue meta restyle (Cricket League-style cards, shop tiles, currency pills, tabs) — [spec](../docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md) | ✅ | Done 2026-11-28 for Home, Archers + detail, Shop, Goals, popups, Matchmaking, Result; checked in the browser (upgrade, deal purchase/SOLD, tabs, a practice match to Result). All 7 archer cards use owner-approved bust portraits (generated in Google Flow, `designs/generated_portraits/`). Archer cards revised the same day after a side-by-side with Cricket League screenshots (rarity-colour frame and tab, locked cards keep their rarity colour, bigger level badge, "LV n" + rarity-coloured progress); checked in the browser with common/rare/epic/legendary cards owned and locked. **Matchmaking restyled 2026-11-28** (tour arena behind, tour medallion + name ribbon, two big round portraits with level stars and name pills, big VS; while searching a reel of random archer portraits scrolls through the opponent's ring and stops on whoever is found; no clock; status banner, blue back button; no entry fee or pot, per ECONOMY.md §1); searching, bot-found (at the drawn 14.8 s, all 7 archers seen on the reel) and offline states checked in the browser, a live human pairing not yet seen in the new look. No flags yet (the opponent's country isn't sent). Not checked on a phone |
| Chest reveal (full screen, one reward per tap, summary) + button shine sweep on PLAY, FREE COINS, every filled chest slot and Continue; chest tiers shown as Silver / Gold / Platinum / Epic with their own colours; Cricket League-style match result (face-off, staged rewards) — [ECONOMY.md](../phaser-game/docs/ECONOMY.md) §8 | 🟡 | Built 2026-11-28 with our own art. Checked in the browser (WebGL) with sample data passed straight in: the reveal (open burst, totals counting up, common and epic cards, summary, Continue closes it); the PLAY glint clipped to the button; all four tier colours on the HOME slots; the result screen for a win with a chest and a loss without one (WINNER on the right side, coins to the wallet, chest line, Continue and Rematch). Not yet run from a real match or a real chest, not seen on a phone, not checked in Canvas mode, sounds not listened to; the opponent has no flag (matches don't carry a country) |
| Procedural SFX (no music, owner decision 2026-11-28) | 🟡 | Synthesized; not listened to on a device. Matchmaking reel plays a ratchet tick per face that rolls past (~5/s) while searching (added 2026-11-28; tick count checked in the browser, not listened to). Arrow release is now a cartoon "twoing" (pitch drop + fading wobble, higher with power), picked by the owner from samples 2026-11-28; replaced the twang + whoosh. Music and its Settings slider removed 2026-11-28 (Settings showed only Sound effects / Vibration / Mute all in the browser) |
| Vibration (shot 15 ms, hit 30 ms, headshot 80 ms, modal/chest 40 ms; Settings toggle, off while muted) | ✅ | `navigator.vibrate`. Android lacked `VIBRATE` permission until 2026-11-28 (WebView ignored every call); permission added and owner confirmed vibration on an Android phone 2026-11-28. No iOS support (Safari has no Vibration API) |
| Online duel: matchmaking, host-refereed match, rematch, reconnect/forfeit edge cases | 🟡 | Built and tested (24 automated tests + two-tab runs) on a local room server; archer levels come from server-signed loadouts when signed in (a missing/forged one plays at level 1 — checked in a two-tab duel on the emulator); a hacked host can still cheat inside its match. **Photon adapter built 2026-11-28** (region `in`, private rooms for friend challenges, rejoin within 15 s; 16 tests against a fake SDK) with a Firebase-verified Photon login (`photonAuth`, deployed; 4 tests). **Played live over Photon** (~55 ms to Chennai): two browser players, public queue, 5–4 to the end with the server paying each side once; a private (friend) room match with a mid-match drop that rejoined in 0.3 s and finished identically on both sides; the **Android app (emulator) vs a browser tab**, 0–5, paid on both. Three bugs found live and fixed (early "connected", our own drop read as a forfeit, local user id). Not yet tried: two real phones, mobile data, the full invite → challenge flow over Photon (the invite part ran on the live server separately). **QA run 2026-11-28** (two tabs, local hub + Firebase emulator): pairing, a 5–1 match paid once each side, guest and host drops with host handover, 400 ms lag, rematch, 20 s drop → forfeit, Leave, offline screen, bot fallback all behaved as designed; fixed there: back after "Opponent found" started the match on top of the menu, a bot match could be paused/quit (gave the bot away, dodged the loss), pause after the winning point; and, signed in, an abandoned match's loss was never sent to the server (lost on the next sync) — now an `abandon` report that also pays the opponent's win at once, checked on the emulator (drop past 15 s: the leaver's loss survives a resync with no rewards, the winner paid within seconds; app closed mid-match: the loss reaches the server after relaunch). The `eco` function with this fix was **deployed 2026-11-28** to `stick-archer-ea654` and spot-checked live (a bot abandon came back as a stats-only loss that survived a resync; an abandon claiming a win was refused); a live online drop between two players wasn't replayed. **Open:** the "weak connection" icon (C9) isn't built; after a deliberate Leave the opponent still waits out the 15 s reconnect countdown — [ONLINE_AND_ACCOUNTS.md](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) **QA run 2 (2026-11-28, two tabs, local hub + Firebase emulator):** public pairing, friend challenge → private duel (XP only on both sides), guest and host 5 s drops (host handover, score kept), 20 s drop → forfeit, one device per account (both directions), offline match queued then recorded unpaid, server-unreachable PLAY HERE refused — all as designed. Four bugs found and fixed: (1) after a friend duel PLAY reopened the old private room ("FRIENDLY DUEL · Waiting for your friend…", then back to FRIENDS; Phaser reuses start data — see DECISIONS); (2) the CHALLENGE "Waiting for…" popup vanished ~1 s after opening (FRIENDS redrew under it); (3) after one failed server call every later match was unticketed and paid nothing until an `online` event — `startMatch` now reconnects first and a recovered call flushes the queue; (4) REMATCH vs a server bot was credited to a different bot — now `rematch: true` reuses the same one. All four checked in the browser on the emulator after the fix (5 new unit tests). The bot-rematch change is in the `eco` function and is **not deployed** yet (the live server ignores the flag and still picks a new bot). Not run: a live Photon friend challenge, real phones. |
| Bot fallback after a random 10–15 s, shown as a player | ✅ | Owner decision (DECISIONS) |
| Server bot accounts: 60 bots on the server that play like real accounts (records, levels, weekly board rows, hourly activity), handed out by matchmaking; bot matches react to a lost connection like a duel — [ONLINE_AND_ACCOUNTS.md](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) §2.1 | 🟡 | Built 2026-11-28 and **deployed** to `stick-archer-ea654` the same day (`eco` updated, `botsTick` created; Cloud Scheduler enabled): live, a search fell back to server bot "Bullseye_7" (Lv 5) with a ticket, so the roster was created on first use. The first live `botsTick` run hadn't fired yet when checked. 13 unit tests (roster, pick, record, hourly tick, the board cap) + an emulator test (a bot handed out; leaving gives the bot a win and a board row; clients can't read `bots/`). Checked in the browser on the emulator: a search fell back after its 12.4 s draw to server bot "SwiftArrow750" (Lv 4); in the match, a dropped connection showed the duel's reconnect banner, cleared on reconnect, and a 15 s drop ended as a lost-by-leaving defeat; GOALS then showed SwiftArrow750 at 1 win, now Lv 5. The hourly `botsTick` only ran in tests (the emulator doesn't fire schedules). Not built: profiles/friend requests for bots |
| Accounts + cloud save (guest, Google link, conflict choice, sign out, delete account, offline retry) | 🟡 | Built; 12 tests with a fake backend. Cloud save now holds preferences only (the economy is server-owned); "keep this device's progress" moves the guest economy with a one-time ticket. Guest sign-in verified on the emulator and on the live project (2026-11-28). Google link in the **Android app** (native picker, `@capacitor-firebase/authentication`) verified live on the Pixel 9 emulator: guest → picker → linked, panel shows the Google email at once (fixed: linking never refreshed the "guest" state, web too). Web popup link not yet tried live. **One device per account, newest wins** (2026-11-28): the older device gets a "Playing on another device" screen with PLAY HERE; its running match ends as a loss with no rewards. Verified on the Firebase emulator with two tabs on one account: kicked mid bot match within ~3 s (loss recorded on the server), PLAY HERE took it back and kicked the other tab, whose next call the server refused; 6 new tests. **Deployed 2026-11-28** (`eco` + Firestore rules for `devices/{uid}`) to `stick-archer-ea654` and checked live with two tabs on one guest account: the older tab was kicked ~1 s after the other claimed, and the server refused its next call. Not tried with two real phones or a Google account. **Deletion cleanup** (2026-11-28): the `onAccountDeleted` auth trigger also removes the player from friends' lists and gift inboxes, their presence, friend code, invites and every weekly board row (match records — two uids and a score — stay for fair play); 1 emulator test; **deployed 2026-11-28** and checked live: a throwaway guest's presence doc was gone 5 s after the account was deleted (function log `status: 'ok'`) |
| Analytics, crash reporting, Remote Config | 🟡 | 2026-11-28: Firebase Crashlytics + Analytics in the Android app (`src/native/telemetry.ts`; web sends nothing). Crashes, uncaught script errors as non-fatals (with the player ID), and events for matches, currency from matches, chests, level-up, tours, archers, deals, challenges, achievements, timed rewards (`src/native/events.ts`, 3 unit tests). Seen starting on the Xiaomi (logcat: Crashlytics initialised, "App measurement initialized"); no event or crash has been checked arriving in the Firebase console yet, and Google Analytics may still need enabling on the project (PLAY_STORE_RELEASE.md step 3). Not wired yet: friend/gift events, `power_delta`, currency spent. Remote Config not started |
| Monetization (gem IAP, rewarded ads) | ⬜ | Designed in ECONOMY.md §11 |
| Android packaging (Capacitor) | 🟡 | Built 2026-11-28: `com.mdsahal.stickarcher`, debug APK (13 MB) built here and run on the Pixel 9 emulator — HOME in landscape fullscreen, a practice match, back button (closes a popup, pauses / resumes a match, goes HOME, leaves the app from HOME), FRIENDS explains accounts are needed. App icon (v5, 2026-11-28): the owner's own picture — the adventurer drawing a glowing golden bow in the arena at night — with its dotted gold circle removed by `designs/app_icon_v5/make_icon.py` (source in `designs/app_icon_v5/source.webp`) and installed via `npm run android:assets`; checked as round and square launcher shapes and inside the APK, installed on the Xiaomi. Splash is still the portrait badge. Installed on a real phone 2026-11-28 (Xiaomi 24129RT7CC, 2712×1220): HOME and a practice match fill the whole screen (see the wide-screen row in DECISIONS). **Not** release-signed (needs the owner's upload key; `npm run android:release` runs the preflight `scripts/release-check.mjs` then builds the signed AAB — on 2026-11-28 the preflight passed everything except the missing key). Version 1.0.0 / versionCode 10000 from `package.json` (debug APK checked with `aapt`, installed on the Xiaomi). Checklist, store listing and Data safety answers: [PLAY_STORE_RELEASE.md](PLAY_STORE_RELEASE.md). Google sign-in works in the app (emulator, 2026-11-28; store installs need the upload/Play SHA-1s added); online duels go through Photon (app vs browser played on the emulator, 2026-11-28). iOS not started |
| HOME + tour picker, Cricket League-style (square profile tile then settings; archer large on the arena floor behind PLAY, Practice under the profile tile, no captions; chest slots in a column under FREE COINS; PLAY → swipeable tour cards; blue square back button; ARCHERS tab and the in-match FIRE button (no caption) use a painted bow-with-nocked-arrow image (`bowArrowTexture`, drawn in code around the arena's arrow art); no wind or gravity readout in the match HUD) | 🟡 | Built 2026-11-28 and checked in the browser at 20:9: header tile with portrait + level star, PLAY → tour cards (swipe and tap-to-centre snap, locked card says the level it opens at), Forest PLAY → Matchmaking, Practice → Normal started a cpu match; the photo swap was checked with a stand-in image. Not yet seen: a real Google photo (needs a Google sign-in), and the cards on a phone |
| Settings page, Profile popup, Free coins popup (Cricket League-style) | 🟡 | Built 2026-11-28, checked in the browser at 20:9: Settings is a full-screen page of rows (Account: Google sign-in / sign-out, cloud-save status; Controls; Sound with Mute all greying the volume rows; Info: tap-to-copy player ID, version, name; Reset progress; Delete account) closed by the back button; Profile (tap the photo tile) shows photo, name, level + XP, "Playing for" country with Change (A–Z + paged picker of all 249 countries; first guess from the browser language; picking Bangladesh saved `BD`; synced to the cloud save — rules deployed 2026-11-28, emulator test for the rule, and a live guest save came back with `country: IN`), 4 archer cards and 6 recorded stats; Free coins has "Collect now" for everything ready plus a row per timed reward with a countdown, and paid +700 coins +5 gems on a fresh save. **Help & legal** rows (2026-11-28): Privacy / Terms / Contact open the pages in `site/` (https://stick-archer-ea654.web.app); checked in the browser that the rows fit under Delete account and open the right URLs. Site **deployed 2026-11-28**; all four pages answer 200 live. Not checked on a phone |
| Screen shapes (phone / tablet / desktop browser) | 🟡 | 2026-11-28, browser only: landscape 4:3 tablet, 20:9 and 21.6:9 phone shapes fill the screen; wider than 2.6:1 gets thin side bars, near-square windows thin top/bottom bars; any upright screen shows "turn sideways". Header, wallet, tab bar and match HUD hug all four screen edges and follow a resize mid-screen (checked 20:9 → 4:3 during a practice match; at 1.56:1 the tab bar sits on the bottom edge and the header on the top, on HOME and in a match). Rotation fix (`ResizeObserver`) confirmed to refit on its own in the browser, but not yet on a real phone or tablet being turned |
| Tested on a real phone | 🟡 | 2026-11-28, Xiaomi 24129RT7CC: debug APK installs and runs; HOME and a practice match checked from device screenshots. Touch wasn't driven from the computer (Xiaomi blocks `adb` taps), so tapping, aiming and online play on the phone still need a hand check |
| Automated tests | 🟡 | `npm test` (Vitest, 196 tests): paint helpers, arena, ballistics, AI, economy engine (rewards, caps, chests, unlocks, upgrades, deals, challenges, achievements), server economy logic + device facade, anti-cheat (tickets, matched reports, signed loadouts), friends/gifts/invites, weekly leaderboard weeks and which wins rank, networking (local hub + Photon client), match referee, cloud-save merge, account flow. `npm --prefix functions run test:emulator`: 20 tests (the `eco` function and rules on the Firebase emulator, `photonAuth` logic; `test:unit` runs the latter alone). No UI tests, no CI |

---

## 4. Game Rules

### Match flow
1. HOME → **PLAY** → pick a tour → matchmaking there, or HOME → **Practice** → a difficulty.
2. The arena is generated from a seed (online: the host's seed, so both sides match).
3. Each kill scores a point for the shooter; after **2 s** both archers respawn and a new round
   rolls fresh wind and gravity.
4. First to **5** wins → Results: a Cricket League-style face-off (tour badge, both players with
   WINNER over the winner, scores), then the rewards one at a time — coins fly to the wallet, then
   the chest earned with its name and tour — then Continue, and Rematch under the opponent.

### Combat
- **Health:** 100 × the archer's health stat (rarity + level, `src/economy/stats.ts`).
- **Damage:** body **30**, legs **15**, each × the shooter's damage stat. **A headshot always
  kills**, whatever the health (DECISIONS "strong upgrade power").
- **Spawn grace:** an arrow ignores its own shooter for **0.15 s** after release.

### Controls
- **Hold** anywhere below the top bar (or the FIRE button, or Space) to draw; **release** to fire.
- The bow sways automatically — timing the release is the skill. The sway shows in the archer's
  drawing pose; no separate aim arrow is drawn (removed 2026-11-28, see DECISIONS). The dotted arc
  (Settings → Aim Assist) previews the first part of the flight while drawing.

---

## 5. Formulas & Constants

All live in [`phaser-game/src/config.ts`](../phaser-game/src/config.ts) (gameplay) and
[`phaser-game/src/economy/data.ts`](../phaser-game/src/economy/data.ts) (economy). World units
are metres, y up, 11 units visible vertically.

```
sway       angle = lerp(−30°, +58°, (sin(phase) + 1) / 2), 0.48 Hz, random start phase
charge     power = clamp01(holdTime / drawTime)          // drawTime 1.5 s base, per archer
speed      = lerp(6, 18, power) m/s
arrow      gravity × 1.2, lifetime 4 s
round env  gravity = 9.81 × random(0.5, 1.5); wind = random(−8, +8) × 0.12 m/s²
power      = round(1000 × hp/100 × damage × 1.5/drawTime)
archer     2.4 units tall (geometry.ts FIGURE_UNITS; 2.0 before 2026-11-28); hit zones and bow
           point scale with it (K = 2.4/1.8): head r 0.25K at 1.6K, body 0.5K×0.8K, legs 0.45K×0.66K
```

**AI** (`src/game/ai.ts`): simulates the real arrow for each launch angle under this round's
wind and gravity; full power first, weaker charges only if full power can't land within 0.6 of
the target. Difficulty adds reaction delay and noise:

| Difficulty | Reaction (s) | Aim noise | Charge noise |
|---|---|---|---|
| Easy | 1.9 – 3.2 | ±17° | −0.15 … +0.08 |
| Normal | 1.1 – 2.0 | ±7° | −0.05 … +0.03 |
| Hard | 0.7 – 1.3 | ±2.5° | −0.01 … +0.01 |

Economy numbers (rewards, costs, chest odds, caps): [ECONOMY.md](../phaser-game/docs/ECONOMY.md).
