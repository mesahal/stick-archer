# Stick Archer — QA Test Plan

> The manual + automated test cases for every feature, and the log of each run. Expected
> behaviour comes from [PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md) §4–5,
> [ECONOMY.md](../phaser-game/docs/ECONOMY.md) and
> [ONLINE_AND_ACCOUNTS.md](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md); if a case and those docs
> disagree, the docs win and this file is fixed. Feature status lives only in
> PROJECT_DOCUMENTATION.md §3 — this file records **test results**, not status.

**Created:** 2026-11-29

> Real-phone checklist for the bot players work (profiles, friend requests, challenges, how bots play): [QA_BOT_PLAYERS_PHONE.md](QA_BOT_PLAYERS_PHONE.md).

## 1. How to use this plan

**What "passing QA" means here.** No test plan proves a game has no bugs. A release passes QA
when every **P0** and **P1** case below has passed on the build being released, on the devices
in §2, and every open bug is either fixed or written down in §17 as accepted.

**Priorities**
- **P0** — blocks release: crash, stuck screen, lost or duplicated currency, wrong match winner,
  data loss, a cheat that pays.
- **P1** — must pass before release: a main flow works but something visible is wrong.
- **P2** — polish: layout, wording, sound, animation.

**Where a case runs** (`Run` column)
- **B** — browser (`npm run dev`, a fresh `?profile=<name>` slot per run). An agent can run these.
- **E** — browser against the Firebase emulator (`npm run dev:emulator`, see README), needed for
  anything server-authoritative: signed-in economy, anti-cheat, friends, leaderboard.
- **P** — a real phone, by hand. Touch, feel, sound, vibration, rotation, mobile data.
- **2** — needs two players (two tabs with different `?profile=`, or two devices).
- **U** — already covered by an automated test (`npm test` / `test:emulator`); rerun by hand only
  if that test changed or the area was touched.

**Each run:** note the build (git commit), device, and pass / fail per case ID in §18. A failure
gets a bug entry in §17 with steps to reproduce; once fixed, add a unit test that would have
caught it where possible, and re-run the case.

**When to run what**
| When | Run |
|---|---|
| Every change | `npm run typecheck`, `npm test`, plus the **Smoke** set (§3) in the browser |
| Change touching an area | All P0/P1 cases of that area |
| Before a closed-test or store release | Every case, on every device in §2 |
| Change to `functions/` or `firestore.rules` | `npm --prefix functions run test:emulator` + all **E** cases of the area |

## 2. Device matrix

| Device | Shape | Why | Mode |
|---|---|---|---|
| Desktop Chrome | 16:9, 4:3 resized | dev, quick runs | WebGL and `?canvas` |
| Chrome device mode | 20:9, 21.6:9, 4:3 tablet, upright | screen shapes | WebGL |
| Pixel emulator (Android Studio) | 20:9 | Android back button, native Google sign-in | debug APK |
| Xiaomi 24129RT7CC (owner) | 2712×1220 | real touch, Wi-Fi + mobile data | debug APK |
| A low-end Android (2–3 GB RAM) | any | frame rate, load time, memory | debug / release APK |
| A tablet (if available) | 4:3 / 16:10 | big-screen layout | APK |

## 3. Smoke set (every change, ~10 min)

S1 Launch → HOME draws with no console errors · S2 Practice → Normal → play one match to the
result → Continue back to HOME · S3 PLAY → Forest → matchmaking → bot match starts · S4 Open each
bottom tab (HOME, ARCHERS, SHOP, RANK, FRIENDS) and come back · S5 Settings opens and closes ·
S6 Pause in a match → Resume → Quit · S7 Reload the page → coins, gems, XP and chests unchanged.

---

## 4. Launch, boot and save

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| L1 | P0 | B P | Fresh install / new `?profile=` | Boots to HOME, no login wall, no errors in console / logcat |
| L2 | P0 | B | Play a match, reload | Coins, gems, XP, level, archers, chests unchanged |
| L3 | P0 | E | Signed in: edit localStorage economy (more coins), reload | Server state restored; tampered coins gone |
| L4 | P1 | B | Corrupt the local save JSON, reload | Game still boots (fresh or recovered), no blank screen |
| L5 | P1 | P | Kill the app from recents mid-HOME, reopen | Opens to HOME with the same progress |
| L6 | P1 | P | Cold start on the low-end phone | HOME within ~5 s; note the time |
| L7 | P2 | P | Splash and launcher icon | Icon round and square shapes correct; splash shows |
| L8 | P1 | B | `?canvas` | Every screen draws in Canvas mode with no errors |

## 5. Core duel (local referee — `GameScene.ts`)

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| D1 | P0 | B P | Hold below the top bar, release | Bow draws while held; arrow fires at the current sway angle on release |
| D2 | P0 | B P | Hold the FIRE button / Space | Same as D1 |
| D3 | P1 | B | Tap very briefly | Weak arrow, no crash; power never above 1 or below 0 |
| D4 | P1 | B | Hold for 5 s | Power caps at full; release still fires |
| D5 | P0 | B | Hit the opponent's head | Instant kill whatever their health; "HEADSHOT!"; point to shooter |
| D6 | P0 | B | Hit body / legs | 30 / 15 × damage stat off; health bar drops by that much |
| D7 | P0 | B | Get a kill | Point scored; both respawn after ~2 s; new wind and gravity |
| D8 | P0 | B | Reach 5 kills | Match ends at exactly 5, Result screen shows the right winner and score |
| D9 | P1 | B | Arrows from both sides kill both archers at once | Draw round: no point, round replays (G1) |
| D10 | P1 | B | Arrow still flying when a round ends | Ignored in the next round (G2) |
| D11 | P1 | B | Shoot straight up / at your own feet | Spawn grace 0.15 s; after that, can you hit yourself? Record the actual behaviour |
| D12 | P1 | B | Arrow leaves the screen / hits terrain | Removed; no stuck arrow, no endless round |
| D13 | P2 | B | Hit a bird | Bird reacts; counts for "Hit a bird" challenge in a counted mode |
| D14 | P1 | B | Aim Assist on / off in Settings | Dotted arc only while drawing when on; never when off |
| D15 | P1 | B | Practice Easy / Normal / Hard, 2 matches each | Difficulty clearly differs (Hard rarely misses) |
| D16 | P0 | B | Pause → Resume | Game freezes and resumes exactly; no input leaks while paused |
| D17 | P0 | B | Pause → Quit in practice | Back to HOME; nothing paid |
| D18 | P1 | B | Pause after the winning point | Can't pause / no double result |
| D19 | P1 | B | Resize the window mid-match (20:9 ↔ 4:3) | HUD and arena refit, match continues |
| D20 | P1 | P | Switch app / lock phone mid-practice, come back | Paused, resumes cleanly |
| D21 | P2 | P | Vibration: shot, hit, headshot | Short / medium / long buzz; none when Vibration off or Mute all |
| D22 | P2 | P | Sounds: draw creak, release "twoing", hits | Audible, not clipped, follow the Sound effects setting |
| D24 | P1 | B | Bot duel (server-played account, signed in on the emulator): watch its bow for ~30 s | The bow keeps swaying through its full range like a player's and lets go at varying angles (both sides of the ideal); no straight steering to one angle; some shots hit, some miss. Practice (CPU) still steers |
| D25 | P1 | B | Hit an archer (body or legs) several times | Each arrow stays in the body and moves with its idle bob until the next round; at most 6 stay (oldest goes first); the picture freezes for a moment on a hit |
| D26 | P1 | B | Get a kill | The body is thrown along the arrow's path, bounces on its platform (or falls to the ground past the edge) and lies still; the stuck arrows go with it |
| D27 | P1 | B | Headshot kill, and the match-winning kill | Short slow motion + zoom on the victim ("FINAL BLOW" on the winning kill), normal speed again before the next round's banner; the result screen still opens; Pause during it, then Resume: nothing stays slow |
| D29 | P1 | B | Strong-wind round, then a calm one | Pennant streams out toward the wind and flutters and arrows bend the same way; in calm air the pennant hangs. No number or arrow icon anywhere |
| D30 | P1 | B | Fire a shot, then another | A faint dotted ghost of each side's last arrow stays (gold mine, blue theirs) until that side shoots again; all cleared at the next round |
| D31 | P1 | B | Settings → Wind cues off, start a match | No pennant; ghosts still show |
| D32 | P1 | B | Online (two tabs): the guest's mirrored view | Pennant blows the same way relative to the arrows on both |
| D33 | P1 | B | Practice, Common archer: body hits until the ring is full, tap the ability button (or E), then shoot | The ring fills with damage dealt and pulses at full; armed, the bow sways almost not at all; the shot fires normally and the ring empties |
| D34 | P1 | B | Rare archer, armed draw with Aim assist off | The long dotted path (3 s, wind included) shows while drawing |
| D35 | P1 | B | Epic archer, armed shot at the opponent's body, then at the head | The arrow flies straight through wind; the body hit takes ~30% more HP than unarmed; a headshot still just kills |
| D36 | P1 | B | Legendary archer, armed shot | Three arrows fan out; each can hit; one release spends one meter |
| D37 | P1 | B | Computer with an Epic or Legendary archer | It arms and uses its ability once its meter is full; a Common or Rare computer never does |
| D38 | P1 | B | Die, then play the next round; start a new match | Dying gives a quarter ring; the meter carries into the next round; a new match starts empty; arming resets at each round |
| D39 | P2 | B | Admin → Config → Game features → Sit on (or `?sit=1` on a dev server), Practice: hold the left half of the screen (or S / ↓), then let go | The archer drops low at once and stands back up over a moment; no draw starts while down or standing up; holding a draw and ducking cancels the draw; after standing it cannot duck again for 1.5 s; held longer than 1.5 s it stands up by itself |
| D40 | P2 | B | Duck prototype: shoot at the ducked computer's head | An arrow at standing head height flies over; one that reaches the head does body damage, not a kill |
| D42 | P2 | B | Duck prototype on: duck with several archers, on both sides | Each archer kneels in its own crouch art (no squashed standing art), the bow stands upright in the front fist, and the pose flips correctly on the right-hand side |
| D41 | P2 | B | Sit switch off (default, or never saved), in practice, bot and online matches, also for a player whose old save had the removed "Duck/Sit (test)" setting on | No SIT marker, the left half of the screen draws like the right, S / ↓ do nothing, the computer never sits |
| D44 | P1 | B | Admin panel as owner: Settings → Game features, turn the Sit switch for Practice on with a reason and save; then off | Saved; an audit row `config.set` on `config/features`; an open app shows or drops the SIT marker from its next practice match without a restart; a support admin cannot save; Settings has no Sit row |
| D43 | P2 | B | Sit on, Practice, two thumbs: hold the right half to draw, tap the left half during the sit cooldown, then let go of the right | The left tap does nothing and the draw stays held; the arrow leaves only when the right thumb lifts. The SIT marker shows the player's own kneeling archer, the tip fades after 5 s, and the charge meter at the bottom middle overlaps neither thumb's button at 4:3 and 20:9 |
| D28 | P1 | B | Online (two tabs): get a kill | Ragdoll and kill cam show on both; the kill cam on one never delays the next round on the other |
| D23 | P1 | B | Duel at 20:9, 16:9 and 4:3: arena is zoomed ~1.15–1.25× and cropped at the bottom | Pillar runs off the bottom edge; both crates fully visible; platforms and archers inside the frame; HUD, modals and the pause dim stay unzoomed and full-screen; a high lob stays visible; camera shake moves the arena only |

## 6. Matchmaking and bot fallback

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| M-1 | P0 | B | PLAY → Forest, nobody else online | After a random 8–28 s (usually 10–14 s) a "player" (bot) is found; match starts (M1) |
| M-2 | P0 | B | Cancel while searching | Back to menu; no penalty, nothing recorded (M3) |
| M-3 | P0 | B | Back right after "Opponent found" | Back to menu; the match does **not** start on top of it (M8) |
| M-4 | P1 | B | Offline (DevTools offline) → PLAY; also go offline during the search | "You're offline" + Play vs Computer (M6); never a bot match that starts on "reconnecting" |
| M-5 | P0 | B | Bot match: pause | "LEAVE MATCH?"; bot keeps playing; leaving = loss, no rewards, FIND MATCH not REMATCH (M9) |
| M-6 | P1 | E | Signed in, bot fallback | A server bot account (name + level near your Power) with a ticket |
| M-7 | P1 | E | Bot match: drop network 5 s / 20 s | Reconnect banner, resumes / lost by leaving (M10) |
| M-8 | P1 | E | Rematch a server bot | Same bot again (deployed live 2026-11-29; checked on the emulator, not yet on the live server) |
| M-9 | P2 | B | Reel tick sound while searching | ~5 ticks/s, stops on found / cancel |
| M-10 | P1 | E | Signed in, finish a bot match; then FRIENDS → RECENT OPPONENTS | The bot is listed with ADD, like a human opponent; tapping the name opens its profile |

## 7. Online duel (online referee — `src/net/match.ts`)

Run on the local hub (`?net=local`) for speed, then over Photon before release.

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| O32 | P1 | B2 | Sit switch on, two tabs on the local hub (`?net=local&autoplay=1&sit=1`), or two phones: both players sit during a match | Each phone sees the other kneel and stand; a head hit on a seated archer does body damage on both screens; no shot leaves a seated archer; HP and score match on both; with the host's switch off the guest has no SIT even if its own copy is on |
| O33 | P1 | B | Sit switch on, PLAY until the bot fallback | The SIT marker shows; the bot sometimes sits for an arrow that would hit it (more often at higher levels) |
| O31 | P1 | B2 | Two tabs on the local hub: the guest with an Epic/Legendary fills the ring and spends Heavy Arrow / Split Shot | Arrows land the same on both screens; HP and rings match on both; a Common archer's armed ability is spent too; a tab on an `sa-3` build is never matched with an `sa-4` one |
| O1 | P0 | B2 | Two tabs, same tour, PLAY | Paired; same arena seed on both; both see the same score throughout |
| O2 | P0 | B2 | Play to 5 | Same winner on both; each paid once (E: server balances) |
| O3 | P0 | B2 | Compare rules with D5–D10 | Damage, headshot, respawn, draw round identical to local play |
| O4 | P0 | B2 | Guest drops 5 s | Host shows "Opponent reconnecting… 15"; guest rejoins; score kept (C1, C3) |
| O5 | P0 | B2 | Host drops 5 s | Other side becomes host and continues (C7) |
| O6 | P0 | B2 | One side gone 20 s | Remaining player wins by forfeit, full rewards; leaver gets a loss (C2, C4) |
| O7 | P0 | E2 | Close the tab mid-match, reopen later | Leaver's loss reaches the server; opponent paid at once (C6) |
| O8 | P1 | B2 | Both drop at once | Each side gets a loss (C8) |
| O9 | P1 | B2 | Deliberate Leave from pause | Leaver: loss. Opponent: forfeit win within ~1 s, no "reconnecting" countdown |
| O10 | P1 | B2 | 400 ms lag (DevTools throttling) | Play continues; host's hits win (G4); "⚠ Weak connection" shows under FIRST TO 5 and hides when the lag goes (C9) |
| O11 | P0 | B2 | Rematch, both accept | New match, same opponent |
| O12 | P1 | B2 | Rematch, one leaves | "Opponent left" within 15 s (P3) |
| O13 | P0 | B2 | Charging when opponent drops | Charge cancelled; resumes after rejoin (G6) |
| O14 | P0 | E2 | Signed in, levels | Archer levels come from signed loadouts; a forged one plays at level 1 |
| O15 | P0 | P2 | Two real phones over mobile data (Photon) | Pair, play to 5, both paid. Run 5 (2026-11-30): Android emulator vs browser over live Photon passed; **two real phones over mobile data still not run** |
| O16 | P0 | P2 | Phone: Wi-Fi + data off 5 s mid-duel | "Connection lost — reconnecting…", rejoins, match finishes |
| O17 | P1 | P2 | Phone: incoming call / app switch 10 s | Treated as a drop: back within 15 s continues (C5) |
| O18 | P0 | E2 | Win by forfeit (opponent leaves early or closes the app), then reload / restart within 5 min | The win stays a win and pays once; no "left unfinished" loss on launch |
| O19 | P0 | U | Guest app backgrounded 5 s (timers frozen), then back | Host shows "reconnecting" then "here"; round replays at the same score; no result (`chaos.test.ts`). **Real phone: not run** — see the checklist in Run 13 |
| O20 | P0 | U | Guest backgrounded past 15 s, then back | Host wins by forfeit; guest ends with one "abandon" loss, never a second result (`chaos.test.ts`) |
| O21 | P0 | U | Host backgrounded 5 s / past 15 s | Guest referees meanwhile and keeps the match (5 s) or wins by forfeit (past 15 s); the old host never declares itself the winner (`chaos.test.ts`) |
| O22 | P1 | U | Both phones backgrounded 5 s; backgrounded across the final kill | Match carries on; or both show the same result once (`chaos.test.ts`) |
| O23 | P1 | U | Network stalls (traffic held, delivered in a burst): 2 s, 10 s | 2 s invisible; 10 s behaves as a drop and recovers (`chaos.test.ts`) |
| O24 | P1 | U | Events delivered twice; 1.2 s ± 0.6 s latency | Match ends with the right score, result shown once per side (`chaos.test.ts`) |
| O25 | P0 | U | 100 seeded random sequences of drops, stalls, freezes, latency, duplicates and kills, then healing | No conflicting results, none shown twice, nobody stuck "reconnecting", the match can always be finished (`chaos.test.ts`; raise `SEEDS` to hunt) |
| O26 | P0 | P2 | Phone: Wi-Fi → mobile data switch mid-duel | Rejoins on the new network, no ghost seat |
| O27 | P0 | P2 | Phone: Home button for 5 s and for 30 s, screen lock, then reopen | 5 s: continues. 30 s: loss for the leaver, win for the opponent, clear "match ended" screen on return |
| O28 | P1 | P2 | Phone: Doze (`adb shell dumpsys deviceidle force-idle`) mid-duel, then wake | Same outcome as O27 for the time spent asleep |
| O29 | P1 | P2 | Phone: airplane mode 5 s, 30 s, then off | 5 s rejoins; 30 s ends as a loss with a clear screen |
| O30 | P1 | P2 | Kill the app mid-duel (swipe away), reopen | Loss reaches the server (O7); opponent paid at once |

## 8. Result screen and match rewards

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| R1 | P0 | B | Win a bot match (tour 1) | +50 coins (owner ladder), +100 XP, chest if a slot is free; WINNER over the right player |
| R2 | P0 | B | Lose a bot match | 0 coins, +50 XP, no chest |
| R3 | P0 | B | Win in tours 2 to 8 (Canyon, Fortress, Duel Grounds, Frozen Pass, Desert Ruins, Volcano Rim, Sky Citadel; dev: raise the level) | Coins 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 (the tour card shows the same number; tour 1 pays 50) |
| R4 | P0 | B | Practice win | 0 coins, 0 XP, no chest, not in the win/loss record |
| R5 | P0 | B | Win with all 4 chest slots full | No chest; result says so; no crash |
| R6 | P0 | E | Reload the result screen / go back and forth | Rewards paid **once** (P1) |
| R7 | P0 | E | Finish a match in under 20 s (dev) | Recorded, not paid |
| R8 | P1 | E | Play 41 rewarded matches in a day (script / dev) | Match 41 pays XP only |
| R9 | P1 | B | Level up from a match | Level-up shown; +500 × new level coins; every 5th level +10 gems; the bar needs 136 XP at level 1, 240 at level 2, 344 at level 3; reaching level 2 pays 20 gems and no coins; a loss pays 50 XP and a win 100 |
| R10 | P1 | B | Reach level 3 / 5 / 8 | Tour unlock celebration naming the new tour |
| R12 | P1 | U | XP curve and cap | `economy.test.ts` "account XP curve and level cap" and "numbers seen in a live Cricket League first session": 136 / 240 / 344, about 10,000 at level 85, no level cheaper than the old curve, level 100 is the cap and XP past it pays 10 coins each, a level-50 player keeps climbing |
| T-1 | P0 | B | HOME → PLAY (tour picker) at level 16 (dev) | Eight cards; swipe, tap a side card and the arrows reach tour 8; each shows its arena picture, WIN REWARD 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 and its level lock (1 / 3 / 5 / 8 / 10 / 12 / 14 / 16); locked cards say when they open |
| T-2 | P0 | B | Play one local match in each of tours 5 to 8 | The arena background is that tour's (frozen pass, desert ruins, volcano rim, sky citadel), matchmaking shows it, and the duel is playable on it |
| T-3 | P1 | U | Tour data | `economy.test.ts` "tour prize ladder": eight tours, win prizes 50 to 10,000, each step at most 2.5x, tour 8 = 20 x tour 4, unique arena keys |
| R11 | P2 | B | Coins fly to the wallet; Continue / Rematch | Animations play, buttons work, no double tap issues |

## 9. Chests

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| C-1 | P0 | B | Win → chest in a slot | Tier colour + name (Silver/Gold/Platinum/Epic), full timer on its band |
| C-2 | P0 | B | Tap waiting chest → Unlock | Countdown starts; only one unlocks at a time |
| C-3 | P0 | B | Tap a second chest while one unlocks | Popup shows a disabled Watch ad button and the countdown; no Unlock, no gem button |
| C-4 | P0 | B | Look at every chest card and popup with plenty of gems | No chest action shows or takes gems (card bars read Unlock / Unlocking… / Waiting… / Open!) |
| C-5 | P0 | U | `skipChest` is refused by the server | `protocol.test.ts` "a gem chest skip no longer exists"; an old client's call is refused |
| C-6 | P0 | B | Countdown reaches 0 | "Ready!" + green Open!; tap opens the reveal |
| C-7 | P0 | B | Reveal: tap through all rewards | One reward per tap; summary matches what was added to the wallet / cards |
| C-8 | P0 | B P | Close the reveal early (Android back) | Nothing lost — everything already paid |
| C-9 | P0 | E | Change the device clock forward a day | Timers don't jump (server time) |
| C-10 | P1 | B | `?` on a chest | Odds tables (tier odds, sure cards + chance per pack) match ECONOMY.md §8 |
| C-11 | P1 | B | Speed up! bubble | Toast "Video ads are coming soon"; nothing else |
| C-12 | P1 | B | Reload during an unlock | Countdown continues from the right time |
| C-13 | P1 | B | Cards for a maxed archer | Converted to bonus coins in the reveal |
| C-14 | P2 | B | Chest glint and reveal at 20:9 and 4:3, WebGL and `?canvas` | Draw correctly |
| C-15 | P1 | B | Tap to open in the reveal, for a Silver/Gold chest and for an Epic chest | Chest swaps to the lid-open art (tier-coloured, light pouring out) under the flash; no squash or stretch; rewards rise out of it |
| C-16 | P0 | U | A chest started before the CL resize, and one started after | `economy.test.ts` "a chest keeps the unlock time it started with": an old save's unlocking chest keeps its 15 min / 1 h / 3 h / 8 h; a new one stores its 3 h / 8 h / 12 h / 12 h (Gold and Platinum were 4 h 4 m / 8 h 12 m before 2026-12-26; a chest started then keeps that time); waiting chests show the new time |
| C-17 | P0 | U | Open each tier many times | `economy.test.ts` chest cases: the card total always equals `cards`; Silver Rare rate near 17%; Gold Rare near 70%; Platinum always has a Rare; gems inside the range |
| C-18 | P1 | B | Open a Gold and a Platinum chest (a seeded `?profile=`) | The reveal shows 2 to 3 / 3 to 4 gems, and one tap each for the bow and arrow grants; Silver shows no gear; the wallet and Gear tabs gain exactly what the summary says |

## 10. Free Rewards (hourly timer + ad ladder)

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| F1 | P0 | B | Fresh save → FREE COINS → FREE REWARDS → COLLECT NOW | +100 coins once; the button turns into a grey COLLECT IN countdown |
| F2 | P0 | B | Collect again right away | Nothing paid; countdowns shown |
| F3 | P0 | E | Hourly after 60 min | +100 coins |
| F4 | P0 | E | Move the clock forward | No early refill |
| F5 | P1 | B | Double-tap Collect fast | Paid once |
| F6 | P0 | B | Open FREE REWARDS on a fresh save (`?fakeads=1`) | Row 1 (150 coins) green, rows 2–4 grey, footer "Watch an ad to start" |
| F7 | P0 | B | Collect rows 1 to 4 in turn | +150 coins, +250 coins, Silver pack plays the chest reveal and pays its contents, +5 gems; each claimed row reads "Collected", the next turns green; footer "Resets in 11h 59m" |
| F8 | P1 | B | Tap a grey row | Nothing happens, nothing paid |
| F9 | P0 | E | 12 hours after the first ladder claim | The ladder starts at row 1 again; a new UTC day in between does not reset it |
| F10 | P1 | B | Home badge on FREE COINS | Counts hourly ready + next ladder row (max 2); only the hourly part on the web build; gone when nothing can be collected |
| F11 | P1 | E | Watch ladder ads and match/skip ads until the total binds | Ladder rows stay offered after 6 other ads; the ladder itself stops at 8 a day |
| F12 | P1 | B | Load a save that still has a 12-hour claim time | Loads; the popup shows no 12-hour reward |

## 11. Archers

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| A-19 | P1 | B | Open an archer's detail | The ability name and one line of text show beside the Skill number, clear of the stats panel |
| A-1 | P0 | B | Upgrade with enough coins + cards | Level +1; coins and cards taken per ECONOMY.md §4.4; power rises |
| A-2 | P0 | B | Upgrade without enough | Button disabled or refused; nothing taken |
| A-3 | P0 | B | Locked archer's popup | Only coin (and gem, where priced) unlock buttons; no cards button; no "UNLOCK!" badge from cards alone |
| A-4 | P0 | B | Select another archer, play | That archer is used in the match with its stats |
| A-5 | P1 | B | Max an archer to level 10 | No further upgrade; achievement paid |
| A-14 | P0 | B | Archers tab: the UPGRADE POINTS bar at the top right; upgrade a Common archer once | Bar reads `0/30 · 5 gems`, then `10/30`; the detail shows "+10 upgrade points" under Upgrade; Rare shows +50, Epic +100, Legendary +200 |
| A-15 | P0 | U | Three Common upgrades fill the 30-point bar | `economy.test.ts` "upgrade points bar": 5 gems paid once, the bar becomes `0/150 · 2,500 coins`, carry-over kept; an old save loads with an empty bar |
| A-16 | P1 | B | Open an archer's detail | `SKILL: n +gain (out of max)` reads Common 1 → 45, Rare 10 → 68, Epic 20 → 99, Legendary 30 → 120; Friends and Profile still say POWER (the strength index) |
| A-17 | P1 | B | Locked archers' unlock prices | Common 5,000 · every Rare 50,000 · Epic 150,000 (or 1,000 gems) · Legendary 400,000 (or 2,500 gems) |
| A-18 | P1 | B | Archers tab with a fresh profile (roster phase A) | 20 cards in four columns, the grid scrolls (drag and wheel) to the last row; a locked card's footer reads "Find it in Tour N" (N 1 to 8); owned cards show LV and card progress; closing a popup keeps the scroll place |
| A-19 | P1 | U | Roster data | `roster.test.ts`: 20 archers (Common 8 / Rare 6 / Epic 4 / Legendary 2), unique ids and names, `unlockTour` 1 to 8, prices per rarity, stats depend on rarity only |
| A-20 | P0 | B | Open chests and the daily deals over a session | Any archer of the rarity can appear at any tour (no tour filter); wild card for Rare lists all 6 Rare archers in two rows, Epic 4, Common 8; the Starter Bundle picker lists 6 Rare archers; the coin "CHOOSE AN ARCHER" modal scrolls through 20 |
| A-21 | P1 | B | A big chest (Epic / Platinum) with many different cards | Summary grid ("You got:") fits the screen with every reward visible and Continue reachable |
| A-22 | P0 | U | An old save and an unknown archer id | `migrateEco` adds the 13 new archers locked and keeps the old ones; `archerOrUnknown` turns an unknown id from a peer, a server bot or a profile into the Soldier; a signed loadout with a new archer and new gear verifies |
| A-12 | P0 | B | Signed in, go offline (airplane mode), open an owned archer, tap USE THIS ARCHER | Red "No connection" strip along the top; a "No connection" toast; popup stays open; archer unchanged. Back online → strip disappears, button works |
| A-13 | P1 | B | Online duel ends (also via rematch); watch the loser's screen | Both phones reach the result screen within ~2 s of the last kill; a stalled fade never leaves the game frozen (console shows `[match] over`) |
| A-6 | P1 | E | Upgrade while offline (signed in) | "No connection", rolled back, nothing lost |
| A-7 | P0 | B | Rapid double tap on Upgrade | Upgrades once per tap with exact cost; never goes negative |
| A-23 | P0 | U B | Upgrade tables are CL's shipped steps (2026-12-26) | `economy.test.ts` "the upgrade tables carry the steps seen in Cricket League": cards Common 4·6·10·20·50·100·150·200·250, Rare 4·6·10·15·25·40·60·80·100, Epic 3·4·6·10·14·20·25·30·50; Common coins 500·1,000·3,000·8,000·20,000·40,000·80,000·150,000·220,000. In the browser a level-1 Common archer's Upgrade asks 4 cards / 500 coins |
| A-8 | P2 | B | All 20 cards, locked and owned (the roster scrolls) | Portraits, rarity frames, card bars draw correctly |
| A-9 | P2 | B | Open an owned archer's and a locked archer's detail | Photo card left with only the card count under the photo; Upgrade / Use (or Unlock routes) under the card; right side: name, kind, `SKILL: n +gain (out of max)`, `Level n`, "Upgrade available" (or the cards + coins still needed), STATS panel beside the card with icon, name, green next-level gain, value and bar; no green gain at Lv 10 |
| A-11 | P2 | B | Equip a non-Starter bow and arrow, open an archer's detail; open Bows and Arrows tabs | Detail tags `+n arrow` on Damage and `+n bow` on Arrow speed; bow popup shows EXTRA HEALTH `+n HP` and ARROW SPEED `+n`; arrow popup shows DAMAGE `+n HP` and WIND RESISTANCE `+n` with "wind pushes this arrow n% less"; the arrow art sits inside its frame; an equipped bow adds its HP to the match start HP |
| A-10 | P0 | B | Play a bot duel (any archer; dev: a higher level) | HP starts at the Health shown; a body hit takes exactly the Damage shown (30 at Common L1, 39 at L10) and a leg hit half; a full-power arrow leaves at 18 × Arrow speed/100 m/s; both local and online referees agree |
| E-1 | P0 | B | Archers → Bows / Arrows tab, equip a non-Starter item with count ≥ 1 | Check moves to it; detail shows its stats per ECONOMY.md §4.6 |
| E-2 | P0 | B | Play a bot match with an equipped item | Count drops by exactly 1 at match start; draw/speed/damage/wind change in the duel |
| E-3 | P0 | B | Practice and friendly duels with an equipped item | Gear applies; count unchanged |
| E-4 | P0 | B | Use an item down to 0 | Slot falls back to the Starter item; card shows x0 |
| E-5 | P0 | E | Online duel, players with different gear (two tabs, emulator) | Both screens show the same HP after every hit; fast bow's shots never refused |
| E-6 | P1 | B | Open chests of each tier | Gear uses per ECONOMY.md §8 appear in the reveal and in the counts |
| E-8 | P1 | B | Archers → Bows (7 items) and Arrows (8) tabs; equip ASHWOOD / GALE and FLINT / BRONZE / THUNDER | Both tabs show every item (second row scrolls); detail numbers per ECONOMY.md §4.6; the item shows in a duel (bow layer position is provisional until the art is measured) and in the shop Gear section; a chest or the spin can drop the second Common or Epic bow and arrow, not only the first |
| E-9 | P0 | E | Online duel where one player carries a new bow / arrow | Both screens show the same HP after every hit (both referees read gear by id) |
| E-7 | P1 | B | Bow layer: each of the 20 archers (all have bow-less art), all 4 poses, both sides | Bow sits in the hand; string draws back while charging; bow tumbles on death; arrows still hit the painted body |
| SP-1 | P0 | B | HOME → Spin & Win, spin | Wheel stops on the prize the server sent; it is paid once |
| SP-2 | P0 | B | Spin again the same UTC day / double tap | Refused; countdown to 00:00 UTC |
| SP-3 | P1 | B | Tap the "Win Better Prizes! ?" bar under the wheel | Shows the §9.6 table |
| SP-4 | P1 | B | Look at Spin & Win at 4:3 and ~2.6:1 | Sunburst backdrop fills the screen, marquee title, top half of the lit wheel above the ribbed base, prize art + amount on each wedge; centre button reads SPIN / FREE when ready and DONE + countdown when spent — **never a price** (free-only rule) |
| TS-1 | P0 | B | HOME → Target Smash, read the welcome card, tap PLAY, hit 2 birds that pay prizes, then EXIT (top-left) and CONTINUE once, then EXIT again | Run starts only on PLAY (closing the card goes HOME, nothing used); EXIT first shows an EXIT? popup listing the rewards held (CONTINUE returns to the run, EXIT collects); the REWARDS tray shows 2 cards (no ladder, no odds anywhere); exactly those 2 prizes paid; the day is over |
| TS-2 | P0 | B | Start Smash, quit, start again the same day | Refused (once a day); a restart can't re-roll prizes; what was held is paid on leaving |
| TS-4 | P0 | B | Keep hitting birds until a cross appears | ✕ shown, a YOU LOST! card, everything held is lost, nothing paid, Smash refused for the rest of the day |
| TS-5 | P1 | B | Survive 5 birds in a row (about 1 run in 6) | Run cashes out by itself with all 5; the 6th bird is never needed |
| TS-6 | P1 | B | Keep shooting well past 20 arrows, missing often | No arrow counter, never runs out; the run ends only on EXIT, a cross or the automatic cash-out after 5 prizes |
| TS-3 | P1 | B | Release at different charges in Smash and a duel | EARLY / GOOD / PERFECT / LATE label matches the charge |

## 12. Shop, challenges, achievements, leaderboard

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| G-0 | P1 | B | RANK → ACHIEVEMENTS and LEADERBOARD: wheel / drag | One wide column; all rows reachable above the nav bar; CLAIM still works after a scroll; my pinned row stays put |
| S-1 | P0 | B | Buy each daily deal with enough currency | Item granted, price taken, slot shows "Sold" |
| S-2 | P0 | B | Buy without enough | Refused; nothing taken |
| S-3 | P0 | B | Buy the same slot twice / double tap | Bought once |
| S-4 | P1 | E | Deals at 00:00 UTC | New deals; Sold resets |
| S-5 | P1 | B | Refresh for 20 gems, twice in a day | Works once, then refused |
| S-6 | P1 | B | Gem purchase tiles and the Featured tiles | Say "Google Play version" / toast; nothing is bought |
| S-7 | P0 | B | Scroll the whole Shop (wheel / drag), top to the Coins section | Featured → Daily deals → Wild cards → Gear → Gems → Coins; first column not clipped; nav bar stays visible; a drag never presses a button |
| S-8 | P0 | B | Buy a Rare wild card for Ranger with ≥ 600 gems | −600 gems, +4 Ranger cards, tile shows SOLD, scroll position unchanged |
| S-9 | P0 | B | Try a second Rare wild card the same day; and one of another rarity | Rare refused (SOLD); Epic still buyable; next UTC day Rare is available again |
| S-10 | P0 | B | Buy the 5,000-coin pack twice | −100 gems each time, +5,000 coins each time, no SOLD mark |
| S-11 | P0 | B | Buy an Oak Longbow pack with ≥ 600 coins | −600 coins, Oak ×5 in Archers → Bows, no SOLD mark; Starter gear is not in the list |
| S-12 | P1 | B | Refresh after buying a wild card | Daily deals change; wild-card SOLD marks stay |
| S-13 | P1 | U | No tile can sell unknown contents | `storeRules.test.ts` (empty, "?", "random", "mystery" refused) |
| S-14 | P1 | E | Signed in: buy a wild card, coin pack, gear pack | Server confirms and balances match; **needs `eco` redeployed first** (old function refuses the new actions and the app rolls back) |
| S-15 | P0 | E | Android build from a Play testing track, license tester: buy `gems_1400` | Play sheet shows the store price (BDT); gems +1,400 once; relaunch and Restore deliver nothing more |
| S-16 | P0 | E | After the 3rd match, buy `starter_bundle` for a chosen Rare archer | +720 gems, +50,000 coins, +50 cards to that archer; tile disappears; a second purchase is impossible; the tile is gone 72 h after the 3rd match |
| S-17 | P0 | E | Pay, then kill the app before delivery; reopen | The purchase is re-sent and delivered once (no double credit, no lost purchase) |
| S-18 | P0 | E | Refund a test purchase in Play Console | Within 6 hours the gems drop (the balance may go negative, shown red), gem spending is refused, a one-time notice shows; coins and cards stop at 0 |
| S-19 | P1 | B | Web build, Gems and Starter Bundle tiles | Price shows "—"; tapping says "Purchases are available in the Android app" |
| S-20 | P0 | E | Signed in, after a match that paid coins: "Watch ad +N" on the result screen | A Test Ad plays; +100 × tour coins once; the button disappears; not offered after a practice match or for the same match again |
| S-21 | P0 | E | Unlock a chest, tap "Speed up!" (or Watch ad in its popup) | A Test Ad plays; the chest becomes Ready; the bubble is gone and the popup reads "No ads left" for the rest of the day |
| S-24 | P1 | E | Watch ads until the caps bind | 6 ads a day in total (double 5, skip 1, swap 2), the Free Rewards ladder separate (8); nothing offered afterwards; back after UTC midnight |
| S-25 | P1 | E | Close an ad early / lose the connection mid-ad | No reward; "Watch the whole ad…" or "Couldn't confirm the ad"; trying again within 10 minutes reuses the ticket and pays if the callback arrived |
| S-26 | P1 | B | Signed out, offline, and the web build: tap any ad button | "Ads need an account", "No connection", or "Rewarded ads are in the Android app"; nothing paid |
| S-27 | P0 | E | Tester phone with `config/ads.live` off, then on with the uid in `testUids` | Every ad shows the "Test Ad" label; the AdMob dashboard shows no live impressions from the tester |
| G-1 | P0 | B | Complete a daily challenge (e.g. Play 5 duels) | Progress counts only online/bot; Claim pays once; badge on HOME |
| G-2 | P0 | B | Practice matches | Never advance a challenge |
| G-3 | P1 | B | Swap with ↻ on an unfinished daily card | Popup "Are you sure… 1 challenge per day for free": Maybe Later closes, Yes swaps (new challenge, progress 0) |
| G-3a | P1 | B | After the free swap, ↻ again | Popup "Watch an ad to replace this challenge (2 swaps left today)"; after 3 swaps in a day ↻ is gone; no gems are ever charged |
| G-3b | P1 | E | Ad swap on a signed-in Android build | Challenge replaced only after the ad is confirmed; closing the ad early swaps nothing |
| G-3c | P1 | B | Finished challenge, claimed challenge, the weekly | No ↻ on them; the weekly is never swappable |
| G-3d | P0 | B | Claim a challenge | Toast "+15 points" (weekly +40); bar advances; at 500 it shows OPEN and keeps the overflow |
| G-3e | P1 | B | OPEN on the bar; `?` | Epic-chest reveal with a pack, paid once, OPEN disappears; `?` shows the chest odds |
| G-3f | P1 | B | Old save with the once-a-day re-roll already used | Loads as 1 swap used; points and packs start at 0 |
| G-4 | P1 | E | Weekly challenge on Monday | New weekly; old one gone |
| G-5 | P0 | B | First win / first headshot / flawless 5–0 | Each achievement pays once |
| G-9 | P0 | E | Signed in, last week's board has my row in the top 20 with 3 or more wins; open RANK → LEADERBOARD | A green `LAST WEEK #n 🪙 prize` button sits between the tabs and "Resets in"; COLLECT pays the prize once (coins +prize, toast), the button disappears and does not return after a reload |
| G-10 | P0 | E | Same account, tap collect again (second device, or the call repeated); a place of 21 or worse; a row with 2 wins; a week older than last week | "Already collected" / no button / "Win 3 ranked matches in a week to be paid" / "That week is closed"; coins never change |
| G-11 | P0 | U | `protocol.test.ts` and `economy.test.ts` league cases; the emulator test "the league prize" | Rank 1 = 5,000, 2 = 2,500, 3–6 = 1,000, 7–20 = 250, 21+ = 0; the function reads the rank (a client-sent rank is never used); a flagged account is paid nothing |
| G-6 | P1 | E | Weekly board: win public online / server-bot matches | Row appears with the coins the win paid; ranking is by coins, not wins (a lower-tour win with more total coins outranks more wins); practice, client bot and friend wins never count |
| G-7 | P2 | B | Board with 0, 5, 25 rows at 4:3 and 20:9 | Layout as specified; my row pinned only outside the top 20 |

## 13. Friends, gifts, private duels (signed in)

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| FR1 | P0 | E2 | A adds B by code; B accepts | Both lists show each other; live badge |
| FR2 | P1 | E | Add by a wrong / own code | Clear error; nothing sent |
| FR3 | P0 | E2 | Gift → COLLECT ALL | +100 coins once; can't gift the same friend twice a day |
| FR4 | P1 | E2 | Receive 11 gifts in a day | Only 10 collectable |
| FR5 | P0 | E2 | Challenge → accept within 60 s | Private duel; XP only; winner +100, loser +50 XP |
| FR6 | P1 | E2 | Challenge not answered for 60 s | Invite expires on both sides |
| FR7 | P1 | E2 | Challenge arrives while the friend is in a match | Declined automatically |
| FR8 | P0 | E2 | After a friend duel, press PLAY | Normal matchmaking, **not** the old private room |
| FR9 | P1 | B | FRIENDS without an account / Firebase | Explains accounts are needed; no errors |
| FR10 | P1 | E2 | Presence | Online / in a match / offline within ~150 s |
| FR11 | P0 | E | Result screen → tap the opponent (bot and human); weekly-board row; RECENT OPPONENTS name | Profile opens with the same layout and fields for both (name, country, level, Power, record, member since, 10 recent matches, collection); back returns to the screen you came from |
| FR12 | P0 | E | ADD FRIEND on a bot's profile; then (emulator) set `bots/{id}.pending.<uid>.at` to the past and open FRIENDS | Button shows REQUEST SENT; after the answer is due the bot is a friend (online/last seen), or the request disappears (declined), or stays pending (ignored). About 55-60% accept; of the rest 40% decline and 60% stay pending (`botAnswer`, see FR19) |
| FR13 | P1 | E | Bot friend inside its play window → CHALLENGE | Waiting popup; accepted after ~3–12 s (needs the task queue: a fresh emulator start); a friendly match starts; the result pays XP only, no coins, no board row |
| FR14 | P1 | E | Bot friend outside its play window → CHALLENGE | Waiting popup, no answer; "didn't answer" after 60 s, exactly like an offline human friend |
| FR15 | P1 | E | Compare a bot's profile with a human's profile side by side | No field, label or layout difference; no mention of "bot" anywhere in the game |
| FR16 | P1 | E | Open FRIENDS and leave it open > 3 min with a bot friend | The bot stays online (the screen refreshes every 60 s) |
| FR17 | P0 | E | Finish an online or bot-fallback match (signed in); press ADD FRIEND on the Result screen | Button shows REQUEST SENT; same for a human and a bot; hidden after Practice, Smash and friendly duels; an existing friend shows FRIENDS, an opponent who already asked shows ACCEPT FRIEND. Does not overlap REMATCH or CONTINUE |
| FR18 | P1 | E | Bot request answered (emulator: set `bots/{id}.pending.<uid>.at` to now), Result screen open | Within ~60 s the button becomes FRIENDS and the toast "NAME accepted your request" shows; on menu screens the same toast shows; none on Result/Game/Matchmaking mid-match |
| FR19 | P1 | E | Bot answer model (unit): accept ~55-60%; nudges move the odds; same (bot, requester, week) gives the same answer; every answer time falls inside the bot's play hours | Unit tests pass; a lapsed bot never answers |
| FR20 | P1 | E | Bot gifts (emulator): social call with bot friends | At most 2 bot gifts per UTC day, none the day of befriending, none from a lapsed bot; a collected gift does not return; inbox/claim caps hold |
| FR21 | P1 | E | `botFriendsPing` (emulator): player online with a bot friend in its window | One invite from the bot with room `l:<id>`, at most one a UTC day, none during a match or with an open invite; re-run adds nothing; ACCEPT starts a local friendly duel (XP only) |

## 14. Accounts, settings, profile, devices

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| AC0 | P1 | B | Settings: wheel / drag the list | One wide column; every row (Account … Support) reachable; a scroll never toggles or presses a row; the Sound slider still drags |
| AC0b | P1 | B | Profile (header tile): stat tiles, then tick CURRENT WEEK | Eight tiles two across: matches, headshots, wins, flawless, win rate, world rank (this week; Unranked without a row; — offline), current / best win streak (win +1; loss → current 0, best stays; practice ignored). Ticking CURRENT WEEK shows this week's counts (reset Monday 00:00 UTC); unticking shows all time. Country rank not built |
| AC0c | P2 | B | Settings → Wind cues off, quit and reopen; and restore from the cloud save | The toggle keeps its value; a save from before the setting existed loads with it on |
| AC1 | P0 | E | First launch | Guest account; Settings shows guest status |
| AC2 | P0 | P | Android: Sign in with Google | Native picker; linked; email shown; +100 gems once |
| AC3 | P0 | E | Google account that already has progress | Choice: keep account (default) / keep this device; both paths end with the right economy (A1) |
| AC4 | P0 | E | Sign out | Fresh guest; local cache cleared (A2) |
| AC5 | P0 | E | Delete account → confirm | Server economy, profile, friends links, board rows gone; fresh guest (A5) |
| AC6 | P0 | E2 | Same account on two tabs / devices | Older one shows "Playing on another device"; PLAY HERE takes it back; a match there ends as a loss |
| AC7 | P0 | E | Firebase unreachable | Practice works; spending refused with "No connection"; queued matches record unpaid on reconnect (A4) |
| AC8 | P1 | B | Reset progress → confirm | Without an account: progress reset; cancel does nothing. Signed in: no Reset button, the row says "Use Delete account" |
| AC9 | P1 | B | Mute all | Greys the volume rows; no sound or vibration |
| AC10 | P1 | B | Player ID tap | "Player ID copied"; clipboard has the ID |
| AC11 | P1 | B | Privacy / Terms / Contact rows | Open the right live pages |
| AC12 | P1 | B | Profile: change country (A–Z, paging), name | Saved; survives reload; synced when signed in |
| AC13 | P1 | P | Web popup Google link | **Never run live yet** |

## 15. Android, screens and resilience

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| N1 | P0 | P | Back button on every screen and popup | Closes popup → pauses match → goes HOME → leaves app from HOME; never a blank screen |
| N2 | P0 | P | Rotate to portrait and back | "Turn sideways" in portrait; refits in landscape, mid-match too |
| N3 | P1 | B | 20:9, 21.6:9, 4:3, 2.8:1, near-square | Header, wallet, tabs, HUD hug the edges; bars only beyond 2.6:1 / near-square |
| N4 | P1 | P | Notch / cutout and gesture bar | No button under the notch or gesture bar |
| N5 | P0 | P | 30 min of play on the low-end phone | No crash, no growing lag (memory leak); note frame rate |
| N6 | P1 | P | Background the app 10 min, return | Resumes to the same screen; timers correct |
| N7 | P1 | P | Mobile data only, then airplane mode | Online works on data; airplane → offline screen, practice works |
| N8 | P0 | P | Crash reporting | Force a test crash → it appears in the Firebase Crashlytics console |
| N9 | P1 | P | Analytics | A match event appears in Firebase Analytics DebugView |
| N10 | P1 | B | Spam-tap every button for 10 s on each screen | No duplicated screens, popups or payments |

## 15b. Admin panel (`/admin`)

Run: `firebase emulators:start --only auth,firestore,functions,hosting --project demo-stick-archer` (JDK 21+),
give an emulator Google account the claim with `node scripts/grant-admin.mjs <email> --project demo-stick-archer`
(`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`), open `http://127.0.0.1:5002/admin`.

| ID | Pri | Run | Steps | Expected |
|---|---|---|---|---|
| AD1 | P0 | E | Sign in with a Google account that has no `admin` claim; then as an anonymous player call `admin` | "is not an admin" message and signed out; the callable answers `permission-denied` (emulator test) |
| AD2 | P0 | E | Sign in with the admin account | Tabs Players / Config / Audit log; the signed-in email shown |
| AD3 | P0 | E | Players: find by uid, by email, by exact name | The player card shows account (including the friend code, as XXXX-XXXX), economy, ban/flag state, purchases, online matches. Several players with one name: a list to pick from. Unknown: "No player found". A bot's card also shows a friend code (given by the hourly bots tick, so a brand-new bot shows a dash until then); typing that code in Friends sends the bot a request like any player's |
| AD4 | P0 | E | Grant 100 coins with no reason, then with a reason | Refused with the reason message; then the balance moves by 100 and an Audit row shows before and after. The player's next `eco` call returns the new balance |
| AD5 | P0 | E | Grant more than the cap, or take more than the player has | Refused; nothing changes |
| AD15 | P0 | E | Grant 500 gems four times, then once more (same admin, same UTC day) | The fifth is refused with "Daily limit: 2000 gems per admin per day (… left)"; a take counts too; nothing changes and no Audit row is added for the refusal (emulator test incl. two at once) |
| AD6 | P0 | E | Ban a player (a second account in the app) | Every `eco` call fails with "suspended" and a Photon sign-in is refused; Unban restores both. Banning yourself is refused |
| AD7 | P1 | E | Set a cheat flag for 3 days, then clear it | Flag shown on the card and in `flags/{uid}`; cleared in both |
| AD8 | P0 | E | Config: save ads with live on and nothing typed; then type GO LIVE | Without it: refused, `config/ads.live` unchanged. **Never do the second step on production while any closed-test device is in use** |
| AD9 | P1 | E | Config: save invalid values (integrity "on", pair limit 0) | Refused with the field named; doc unchanged |
| AD10 | P1 | E | A write with a sign-in older than an hour | `failed-precondition`; the page asks Google to sign in again, then retries |
| AD11 | P1 | B | 375 px wide window | No horizontal page scroll; forms usable |
| AD12 | P1 | E | Two players finish an online duel (loser reports first, then the winner); look the winner up | Match table row: mode, "<winner> won (score)", payouts `payLoss`/`payWin` with the coins and XP each was paid, newest match first. A leaver shows `(abandon)`; a held win that timed out shows `(forfeit)`; a record from before logging shows "open / unrecorded" (unit + emulator tests) |
| AD14 | P1 | E | Dashboard tab after filling in a day with data (`Compute` with a reason), or after the nightly job | One row per UTC day with online/friend matches, new accounts, active players, flags, bans, purchases, coins paid; sparklines drawn; a past day with no data shows zeros. A future date or `2020-13-45` is refused (emulator test seeds a day and checks the counts) |
| AD16 | P1 | E | Player claims the account on device A; device B calls `eco` (answers "another device"); Reset device lock with a reason | Card shows no device; B and A both work until one claims again; the next claim replaces the other; Audit row has before `{device}`. Reset with nothing registered is refused (emulator test) |
| AD17 | P1 | E | Make one applied admin write, then read the functions emulator log | One JSON line with `"event":"admin_write"`, the action, admin email and target; none for a read or a refused write (unit test spies `console.warn`). **After the deploy:** follow ONLINE_AND_ACCOUNTS.md §1.z "Alerts" and confirm the email arrives |
| AD18 | P0 | E | Give a second Google account `--role support`; sign in to `/admin` with it | Tabs Players / Dashboard / Audit log only (no Config), "(support)" in the header; the card has Grant and Flag but no Ban, Reset device or Fill-in box. Calling `players.ban`, `config.set`, `players.resetDevice` or `stats.rollup` directly is `permission-denied` (emulator test) |
| AD19 | P1 | E | Players tab: list under the search box; change sort; Load more; click a name; Show banned players | 25 rows per page, no repeats, sorted as chosen, the card opens with archers, gear and totals; banned players tagged. Support sees the same (emulator test pages with limit 2) |
| AD20 | P1 | E | Games tab: filter All / Online / Friend and each ending; Load more | Newest first with names, winner, reason and payouts; filters narrow the rows (emulator test) |
| AD21 | P1 | E | Shop, Catalog, Leaderboard tabs; owner presses Recount ownership with a reason | Shop shows deals, chests, products and purchases without tokens; Catalog lists every archer, bow and arrow with owned/selected counts after a recount (support has no Recount button and is refused by the server); Leaderboard shows this week and past weeks, bots tagged |
| AD22 | P0 | E | Config → Economy numbers: change a match coin number and a chest number with a reason, save; open the game signed in on the emulator; reset all to defaults and reload | Without a reason: refused. Saved: the 16 inputs show their defaults and "changed" tags; the game's Forest card shows the new win reward (100 instead of 50 with 40 + 60), and a played match pays it (unit test). After the reset and a reload the card is back to 50. Out-of-range or unknown fields are refused with the field named (emulator test) |
| AD23 | P1 | E | Players tab → select Bots; open one | 60 server-played accounts with a BOT badge; the card shows level/record, hidden settings (play style, win chance, play hours, lapsed, pending requests) and recent matches, read-only; grant/ban on a bot uid are refused |
| AD24 | P1 | E | A player who befriended a bot: open their card | Friends card lists the bot with a BOT badge; Leaderboard shows the badge on bot rows |
| AD13 | P1 | E | Firestore data: `matches/{id}.expireAt` is a Timestamp 90 days after `createdAt`; `firestore.indexes.json` lists the TTL and the composite index | Present in the emulator; **after the deploy, confirm in the console that the TTL policy shows "Serving"** |
| AD25 | P1 | E | Open `/admin` signed out, then sign in | Royal-blue sign-in panel with gold title; after sign-in navy shell, gold active-nav bar, gold page title |
| AD26 | P1 | E | Trigger a refused action, then a successful grant | Red toast stays until ×; green toast disappears after ~5 s; no inline message bar |
| AD27 | P0 | E | Ban a player; cancel via Cancel, Esc, click outside; then confirm | Cancel paths send no request; confirm bans and toasts "Banned"; same for Reset device lock and Reset all economy numbers (focus returns to the button only when the card is not re-rendered, e.g. after Cancel) |
| AD28 | P2 | E | Players list and Leaderboard | Coin/gem chips right-aligned; top three ranks as gold/silver/bronze discs, later ranks in the same column |
| AD29 | P2 | E | 375 px phone width, every tab | Drawer works, no horizontal page scroll, toasts bottom, dialog fits |
| AD30 | P2 | E | Players list, a player card, a dialog, sign-in at 1280 and 375 px | Coins and gems show in the game's dark currency pill with its coin and gem icons; buttons are flat blue/green/red plates with a lip and an outlined white Fredoka label; dialog and sign-in use the royal panel (white edge, gold title in a darker band); `/img/coin.png`, `/img/gem.png` and the Fredoka font load with no 404 |
| AD31 | P2 | E | Sidebar toggle at 1280 px, then 375 px | Toggle sits after "Stick Archer" in the sidebar; collapsed to the icon rail, hovering the logo swaps it for the toggle and clicking expands; no toggle in the top bar on desktop; on a phone (or a touch screen) the top-bar toggle opens the drawer |
| AD32 | P1 | E | Sidebar bottom, owner then support | Owner: no separate Settings row; the avatar shows a gear instead of the letter and the account block opens Settings (gold bar while on it; Enter/Space work). Support: the letter stays, not clickable, no Settings anywhere |
| AD33 | P0 | E | Settings → Game features as owner: flip one Sit switch and "Online and friend duels", add a reason, save, reload | Eight switches (four Sit per match type, Spin & Win, Target Smash, Challenges, Online and friend duels); defaults Sit off, game parts on; saved with a toast; reload shows the saved values; an audit row; support cannot see Settings; an admin function from before the split hides the card |
| AD34 | P1 | B | Dev server with `?spinWin=0&targetSmash=0&challenges=0`, then `?online=0`, then `?sitPractice=1&sitBot=0` | HOME loses the Challenges banner, the wheel and the diamond (Practice stays); with `online=0` PLAY shows a normal search and ends with a bot, with no network room; Sit appears in practice but not in a bot match |
| AD35 | P1 | E | Play a match against a server bot (search alone, or `?net=local`), win it, then leave a second one; open Admin → Games | One row per bot match, mode `bot`, the bot named like a player with a BOT tag, "won (score)" with the coins paid, the leave as "won (abandon)" with 0c; the Mode filter has "Bot matches"; a practice match leaves no row; reporting the same match again adds no row |
| AD36 | P1 | E | Admin → Players, filter "Players and bots" (the default); sort by level, coins and recent; open page 2 and 3 | Bots and players share one list, each row has a round profile tile (their Google photo, else a tile with their initial; never the archer) and an archer icon with its name; bots carry the BOT tag; coins and gems are left-aligned under their headers (a bot shows a dash in both, since it has no wallet; the coins and gems sorts put bots last); no account repeats or goes missing across pages; "Players only" and "Bots only" still work |
| AD38 | P1 | E | Fresh emulator database: call `eco` `profile` for a bot id, or run the hourly tick; read `bots/_roster`. Then overwrite `bots/_roster.ids` with other ids and wait a minute | The roster doc exists with the original 60 ids and nothing else about bots changed (lists, friends, matches, board identical to before); after the cache expires the new ids are the bots. Build the app (`vite build`) and search `dist` for `5904300`: no hit; `bundleLeak.test.ts` passes (and fails if `playStyle.ts` imports `economy/bots`) |
| AD39 | P0 | E | Run `functions/test/rekey.emulator.test.ts` (seeds 60 bots, codes, friend lists with gifts, economy tickets, matches, an invite and board rows); also `npx vite-node scripts/rekey-bots.ts -- --project demo-stick-archer` (dry run, `--apply`, `--finalize`) against a seeded emulator | Dry run writes nothing; after apply no document mentions an old bot id except the old bot/social docs and the new bots' `traitSeed`; bot friends, codes, gifts, recent bots, tickets, match records, invites and board rows follow to the new ids; a bot's record and `friendliness` are unchanged; a second apply writes nothing; an old id in a collection like `stray/` stops the run; finalize removes the old docs. **Live:** dry run first, read the counts, then apply at a quiet hour (spec §8) |
| AD40 | P1 | E | Config -> Server bots: leave every switch at its default; open Dashboard; open a bot's card in Players; run `botRealism.emulator.test.ts` | The card lists six switches on and `Bots send friend requests` / `Roster growth` off; saving needs a reason, keeps `config/bots.paused` untouched, and shows in the audit log; the Dashboard's Server bots card shows accounts, playing now / in a match, the board share, requests and a 24-hour strip that is not flat; the bot card shows win chance now, coins earned and the next windows; the Players list shows a bot's Coins as "N earned" (gems a dash) |
| AD41 | P1 | E | Hourly tick on the emulator with all switches on, then at the next hour; read `bots/_plan` and the bots' `recent` | `bots/_plan` holds this hour's slots (no bot in two at once, every bot inside its play window, scores 5–0..4); nothing is recorded in the same hour; the next hour records exactly those matches on both bots at the slot end, once (a re-run does not repeat); with `presenceMatch` off there is no plan and matches are played at once |
| AD42 | P1 | E | Open the profile of a bot during a slot (and its opponent) and just outside it | `presence.state` is `match` for both inside the slot and online / offline outside; a friend's list shows the same; a lapsed bot never shows `match` |
| AD43 | P1 | E | Many days of one bot's schedule (unit test `botLife.test.ts`); in the app, meet bots at different UTC hours | Windows sit in the evening of the bot's country, differ day to day, some days are skipped (casual about a third), a quiet week plays far less than a busy one; matchmaking hands out a bot that is inside its window while one exists and its profile then says online |
| AD44 | P1 | E | Switch `friendRequests` on; finish a match against a bot (winning, close) until it asks; decline it; play it again | A request appears in the player's Friends inbox 5 minutes to about a day later, only while the bot is in its window; at most one a day per player and a few waiting; accepting makes a normal friendship; a declined or answered bot never asks the same player again; with the switch off nothing is queued or sent |
| AD45 | P2 | E | Switch `rosterGrowth` on and run the tick across a join day (`botRealism.emulator.test.ts`); look at the new bot in the admin and in a profile | One new account on about one day in four: level 1-3, joined now, a unique name, a friend code from the next hour, never two in a day, never above 150; old accounts occasionally stop playing or rename once (profile history keeps the old name) |
| AD46 | P2 | D | Challenge a bot friend to a duel (device) | The screen says "Waiting for your friend..." for about 2-5 s, then "Opponent found!", then the match starts 1.2-2.1 s later, like a human friend (needs the new app build; an old build starts at once) |
| AD47 | P1 | E | After the next `botsTick`, open Players -> bots in the admin and a few bot cards; play 6 bot matches against a beginner-ish and a very strong bot | Win chance now runs from about 10 % to 90 % across the roster (most in the middle, a few at each end), each bot's wins / losses and recent results agree with it, levels and archers are unchanged; a bot at 0.10-0.25 is clearly beatable and one at 0.8+ is hard to beat; the order of rows by level is unchanged |
| AD48 | P1 | E | Sign in to `/admin` as owner and as support | Sidebar order is Dashboard, Players, Games, Leaderboard, Shop, Catalog, Audit log; the panel opens on Dashboard; Settings opens from the account block (owner only) |
| AD49 | P1 | E | Admin → Catalog | Archers, Bows, Arrows, Chests and Tours are card grids: an archer card shows its portrait, a rarity tag (coloured per rarity), HP / Body / Speed chips, coin and gem unlock pills, and own / selected / max counts; Recount still works; no sideways page scroll at 390 px |
| AD50 | P1 | E | Admin → Shop | Coin packs, wild cards, card deals (coins and gems), gear deal and real-money products show as tiles with coin or gem price pills (values equal `data.ts`); chests are no longer here; Purchases lists the buyer with an avatar tile |
| AD51 | P1 | E | Admin → Games with a bot match, a forfeit and an open record | Each player shows an avatar tile and name link, the bot has a BOT tag; the result is a coloured ending tag (score green, forfeit/abandon red) and who won; payouts show coin pills and an XP chip |
| AD52 | P0 | E | Admin → Shop as owner: change `Refresh the deals` gems and one coin-pack price; press Save changes without a reason, then with one | A save bar appears with the change count; without a reason it is refused; with one it saves, the boxes show `was <default>`, an Audit row shows before/after; support sees no boxes and no bar |
| AD53 | P0 | E | After AD52, as a signed-in player buy that coin pack (and refresh the deals) | The server charges the new gems; the Shop screen shows the new refresh price after the app's next load; deleting `config/economy` (or typing the shipped numbers back) restores the shipped prices |
| AD54 | P1 | E | Admin → Catalog: type an out-of-range number (e.g. an arrow damage of 2), then a valid one; edit an archer unlock cost, a tour level (try one that breaks the order), a chest's minutes | Out-of-range boxes turn red and the save is refused naming `n.<path>`; tour levels that do not rise are refused (`tours`); valid ones save; the Archers screen shows the new unlock cost, Tours the new level, a new chest shows the new unlock time |
| AD55 | P1 | E | Change a rarity's base HP and a bow's extra HP in Catalog, then start a bot duel with that archer and bow (after the app reloads its numbers) | The archer's max HP in the duel and on the Archers screen match the edited numbers; a guest/offline profile still uses the shipped ones; online with two devices on different copies can differ for a moment (DECISIONS.md) |
| AD56 | P1 | E | `functions` emulator suite and `phaser-game` unit tests | `tunables.test.ts` (defaults equal `data.ts`, ranges contain defaults, strict parser, device check, engine charges overrides, `statsFor` reads live numbers) and the admin emulator test for path numbers pass |
| AD57 | P2 | E | Admin → Catalog (Bows, Arrows, Chests) and Shop (Gear deal, Gear packs) | Each bow and arrow card shows its painted sprite on its rarity plate (starter grey, common, rare blue, epic purple, legendary orange); chests show the silver painting and the gold / platinum / epic recolours as in the game; Shop gear tiles show a bow or arrow of that rarity; no broken images, no console errors |
| AD58 | P2 | E | Admin → Catalog → Tours | Each tour is drawn like the game's Tours card: a panel in the tour's colour, its arena painting with the name over it, a TOUR n band, the win reward (coins per win at the current match numbers) and the Coins × / Match coins × / Opens at level boxes; tour 1's level is fixed text; no broken images |
| AD59 | P1 | D | Practice, any archer: watch both archers through a full sway while standing, then drawing; then turn Wind cues off | No bar over the heads and no leaves. The bow turns up and down with the aim (not while sitting) and its string follows; the whole figure and its platform tip about the feet, back when aiming high and forward when aiming low (about 3 degrees), mirrored correctly for the right-hand archer; standing, the bow and string are drawn in front of the body and meet at the limb tips; the string is thin, cream with a dark edge. Sitting: no tilt. Wind cues off hides only the pennant. `?rig=1` shows the shelved Adventurer parts rig instead (not a release feature) |
| AD60 | P1 | E | Unit tests `skillCapFor` and `pickBot`; with a seeded account of 0-5 matches request bot matches repeatedly | Every bot handed out has win chance 0.40 or less (and the cap lifts at 6 / 15 / 30 matches); a player with 12+ matches at 70 % is not capped; with too few weak bots the weakest serve; needs the `functions` deploy to be live |
| AD61 | P2 | D | Play the hardest bot (`?botSkill=0.92`) in a round where you and it keep missing | After two bot misses in a row it aims at the body (arrows land on you more often) and goes back to the head after a hit |
| AD62 | P1 | E | Admin → Catalog → an archer → Levels, stats and rewards: change Lv 1 → 2 cards and coins, HP per level, points per upgrade; save | Only that archer changes (another archer of the same rarity keeps the shipped table); the Archers screen shows the new card goal and coin cost, the stats at level 3 move by the new step; `Copy to other <rarity> archers` fills the other archers' boxes (highlighted) and Save writes them; cards below 1 or a tenth step are refused |
| AD37 | P2 | E | Open `/admin` at 390 px wide (phone), then 820 px and 1440 px; visit every tab and Settings | No page-level sideways scroll; switches in Settings keep their round shape beside wrapped text; wide tables (Games, Audit, Shop) scroll sideways inside their card with rows a normal height (a match's payouts one line per player, player names on one line) |
| AD37 | P1 | E | Players list with more than 20 rows: step Next / page numbers / Prev and change "rows per page" | The pager counts every page from the first load ("1–20 of 66"), each page has exactly the chosen number of rows (the last the remainder), going to a later page loads what it needs, no row repeats or is skipped |

## 16. Automated coverage map

Already covered by `npm test` (198) and `test:emulator` (20) — rerun by hand only if touched:
AI accuracy (D15), ballistics/arena, economy rewards/caps/chests/unlocks/upgrades/deals/challenges/
achievements (R1–R9, C-*, A-*, S-*, G-*), anti-cheat tickets and agreed reports (R6–R8, O14),
friends/gifts/invites rules (FR1–FR6), admin gate, roles, input checks, bans, grants and their daily cap, flags, device reset, match records, stats rollup, write log line and config editor (AD1–AD10, AD12–AD18; `functions/test/admin*.test.ts`, `anticheat.test.ts`, `protocol.test.ts`), leaderboard ranking (G-6), local hub + Photon client
reconnect (O4–O8, O16), chaos/lifecycle scenarios and random sequences (O19–O25, `src/net/chaos.test.ts`), match referee, cloud-save merge and account flow (AC3–AC5).

**Browser E2E (Playwright)**, added 2026-12-22, drives the real game and the real `site/admin.js`:
- **No emulators** (`npm run e2e`, `phaser-game/e2e/`, about 116 tests): Smoke S1-S7; game flows (L4, L8, F5, N10); a two-tab online duel on the local hub (O1-O3); the admin page with Firebase stubbed; and breadth specs by area (`archers`, `shop`, `goals`, `daily`, `settings`, `match`, `referee`, `tours`, `layout`: archers and unlocks, shop buys and SOLD marks, challenges and achievements, spin and Smash, settings persistence, Sit and abilities, the local referee's damage and scoring rules, tours and screen shapes).
- **Against the Firebase emulators, several browser contexts as several players** (`npm run e2e:emulator`, `phaser-game/e2e-emulator/`, needs Java 21): `economy*.spec.ts` (server-authoritative wallet, tamper-then-reload L3, hourly claim, archer unlock and upgrade, shop, bot-match rewards, chests, spin, achievements, leaderboard entry); `social.spec.ts`, `duels.spec.ts`, `accounts.spec.ts`, `onlineMatch.spec.ts` (friend codes, requests, gifts, private duels, Google link/sign-out/delete account, one device per account, a matchmade online duel with one payout each); `admin.spec.ts` (the real admin page against the real `admin` function: gate, roles, grants with audit and daily cap, ban with the effect on the player, config edit and restore, Games tab, feature switch, live-ads guard, HTML names).
- **Server and load** (`functions/test/`): `rules.emulator.test.ts` (Firestore rules by collection and by who is asking), `abuse.emulator.test.ts` (about 70 malformed payloads, banned users, replays, one-device rule, parallel claims pay once), `load.emulator.test.ts` (100 concurrent `eco` calls); `src/net/load.test.ts` (50 simultaneous matches with random drops).
- **Unit**: `refereeParity.test.ts` (both referees use `hitDamage`), `economy/spam.test.ts`. **Coverage** (`npm run coverage`, uploaded by CI): economy 96%, net 90%, game 67%, overall 43%; scenes and `ui` read 0% because only Playwright runs them and the tool does not count that.
- **CI**: `.github/workflows/ci.yml` runs typecheck and unit, the functions emulator tests, the E2E and the emulator E2E on every push and pull request.

**Still not automated:**
1. Anything on a real phone: touch and drag feel, sound, vibration, rotation, the Android back button, mobile data, performance on a low-end device. (The Android emulator shows the rooted-device wall.)
2. Ads (no ads on the web build), Google Play purchases, real Photon online play, the AdMob callback signature.
3. Clock-dependent flows (device clock change C-9, F3/F4/F9 timers, daily rollover S-4, the 60 s friend-duel timeout is covered), the daily cap R8, all-slots-full R5, league prize G-9/G-10, challenges on the server, offline paths A-6/A-12.
4. A real-input full match decided by physics (matches are finished through the scene for speed; physics and damage are covered by unit tests and the referee spec), chest reveal animation steps, Target Smash prizes.
5. Fun, balance and bot feel (real players), crash alerts and monitoring in the Firebase console.

## 17. Bugs found

| # | Case | Found | Description | Status |
|---|---|---|---|---|
| B1 | O9 | before 2026-11-29 | After a deliberate Leave the opponent still waits the 15 s countdown | Fixed 2026-11-29 — `bye` message; checked on the local hub (result in 0.5 s, paid at once) + 2 referee tests |
| B2 | O10 | before 2026-11-29 | Weak-connection icon (C9) not built | Fixed 2026-11-29 — built; checked at ~940 ms RTT (shown) and ~90 ms (hidden) |
| B3 | M-8 | 2026-11-28 | Bot-rematch fix not deployed to the live `eco` function | Fixed — deployed to `stick-archer-ea654` 2026-11-29 (`eco`); live rematch not yet played |
| B4 | L4 | 2026-11-29 | **P1.** A save that is valid JSON but has wrong types (e.g. `eco.chests: "oops"`, `pendingMatches: null`) breaks HOME: `drawChestSlot` throws (`ui/chests.ts`), HOME stays half-drawn, and `flushQueueRaw` throws (`economy/remote.ts:98`). Only clearing site data recovers. `load()` in `state/save.ts` merges whatever it parses without checking types. Unparseable JSON is fine (falls back to defaults) | Fixed 2026-11-29 — `state/conform.ts`; the same save now opens HOME with no errors + 4 unit tests |
| B5 | G-3 | 2026-11-29 | **P2.** A player with 0 friends can be rolled "Send 3 gifts" / "Play a friend" (the free re-roll gave it here), which can't be completed that day once the re-roll is spent | Fixed 2026-11-29 — needs ≥1 friend (also for the swap); 2 unit tests. Server side deployed 2026-11-29 |
| B6 | M-4 | 2026-11-29 | **P1.** If the device goes offline during the search while the match socket is still open, the bot fallback starts a match anyway; it opens on "Connection lost — reconnecting…" and 15 s later is a loss by leaving ("No rewards") without the player ever being able to play. Matchmaking should show the offline screen instead of starting a bot match while `navigator.onLine` is false | Fixed 2026-11-29 — offline screen instead of the bot; checked in the browser (offline mid-search → "You're offline", no loss) |
| B7 | AC9 | 2026-11-29 | **P2.** With Mute all on, the Vibration toggle still shows on (not greyed like Sound effects), though vibration is correctly silenced (`Sfx.vibrate` checks `muted`) | Fixed 2026-11-29 — the row greys out and its switch is locked while muted; checked in the browser |
| B8 | O18 | 2026-11-29 | **P1.** Signed in, an online win that the server is still **holding** (opponent's report missing — e.g. a forfeit, see B9) becomes a **permanent loss** if the winner reloads / restarts the app before it settles. Cause: `profile.activeMatchId` is set by `markActiveMatch` but only the local engine clears it (`economy.ts` `reportMatch`); signed in, reports go to the server, so the marker is never cleared after an online match. On launch `settleAbandonedMatch` (`BootScene`) sees it, and because a held win isn't in `rewardedMatchIds`, records a loss and sends an abandon; when the held win comes due 5 min later the server's paid-once check drops it. Seen: match `996c7wlr`, tab a won by forfeit, ended at server `wins 2 / losses 1`, `pendingWins []`. A normally finished, paid win is safe (the id is already in `rewardedMatchIds`), but the stale marker stays | Fixed 2026-11-29 — marker cleared on report (a win at once); checked: held forfeit win, reload → no loss, paid after the 5 min timeout |
| B9 | O6 | 2026-11-29 | **P2.** A player who leaves an online duel in its first 20 s (`MIN_MATCH_MS`) sends an abandon report that `judgeOnline` treats as stats-only and **doesn't store** on the match, so it can't concede: the opponent's forfeit win shows no rewards and is held for 5 min (and is lost entirely if B8 hits) | Fixed 2026-11-29 in `anticheat.ts` — 1 unit test, 22 emulator tests pass. Deployed to the live `eco` function 2026-11-29 |
| B10 | AC8 | 2026-11-29 | **P2.** Signed in, Settings → "Reset progress on this device" wipes only the local cache: HOME shows a fresh account (250 coins, 0 losses) until the next reload, then everything returns from the server — while the dialog says "This cannot be undone". Until then the device's predictions disagree with the server. Should be hidden, or reset the server economy, when signed in | Fixed 2026-11-29 — signed in, the row says "Use Delete account"; checked in the browser |
| B11 | AC5 | 2026-11-29 | **P2.** After Delete account, the Settings page still shows the old name (StormFalcon62) though the player is now a fresh guest (SwiftRanger99, new Player ID) — the Name row isn't refreshed | Fixed 2026-11-29 — Name row follows the account; checked (BraveBolt82 → GoldenFox57 after delete) |
| B12 | AC6 | 2026-11-29 | **P2.** A launch can land on "Playing on another device" even though that launch just took the account. `account.ts` sends `claimDevice` at sign-in, but other calls go out at the same time; one whose answer still names the old device marks this one replaced (`remote.ts:310`) before the claim lands. Seen once (server `devices/{uid}` showed this device, screen showed Kicked); PLAY HERE recovers | Fixed 2026-11-29 — request sequence vs. the latest claim; 1 unit test (fails without the fix). Not reproduced in the browser |
| B13 | R5 | 2026-11-29 | **P2.** Result screen at 4:3: "Chest slots full — open one to make room" overlaps the top edge of the Continue button, and crowds "+100 XP" | Fixed 2026-11-29 — moved just above Continue, smaller; checked at 4:3 (clear of the button and "+XP"). Not checked at 20:9 |
| B14 | S-5 | 2026-11-29 | **P2.** "Refresh 20 💎" can re-roll the same gem-deal archer (`rollGemArcher` draws from all 6 non-starter archers, ~1 in 6 repeats) — seen: Knight before and after, 20 gems spent for an identical shop. Slot 1 and slot 2 never change on refresh, so it only helps when a deal was sold | Fixed 2026-11-29 — excludes the current archer; 1 unit test (200 days). Server side deployed 2026-11-29 |
| B15 | A-6 | 2026-11-29 | **P2.** The first spend after the connection drops is accepted on the device: offline, Upgrade showed "now level 2" and took the coins, and stayed that way while offline; when the connection came back it silently reverted (no "No connection" message). `detRaw` only refuses once `down` is set by an earlier failed call, and a failed confirm (`r === null`) shows nothing | Fixed 2026-11-29 — rolls back every waiting prediction, one "No connection"; 2 unit tests + checked in the browser (COLLECT NOW with the server down: +700 shown, then back to 250) |
| B16 | N10 | 2026-11-29 | **P2.** Quick repeated taps stack duplicate popups: 4 taps on Practice opened 4 Practice popups (the stacked dims turn the screen black), FREE COINS ×3, Profile ×3. Cause: every popup's dim starts at alpha 0 and fades in (`makeModal`, `widgets.ts:288`); Phaser doesn't hit-test invisible objects, so for ~150 ms taps fall through to the button underneath | Fixed 2026-11-29 — dim starts at alpha 0.01 and ignores taps for 250 ms; checked: 3–4 fast taps on Practice, FREE COINS, Profile, Settings each open one |
| B17 | FR2 | 2026-11-29 | **P2 (check on a phone).** ADD BY CODE uses `window.prompt` with no fallback (`FriendsScene.ts:140`); in this browser it throws "prompt() is not supported" and nothing happens. Whether the Android WebView supports it is unverified — if not, friends can't be added by code in the app | Fixed 2026-11-29 — in-game popup with a real text box (`ui/askText.ts`); checked in the browser. **Keyboard on a phone not checked** |
| B18 | FR2 | 2026-11-29 | **P2.** Every message on FRIENDS ("Request sent", "No player with that code", "Gift sent", "+20 coins") vanished ~0.3 s after it appeared: each friends action returns the updated friends data, which redraws the screen 300 ms later (`FriendsScene` `social.onChange`) and destroyed the toast. Found while re-checking B17 | Fixed 2026-11-29 — the last message is shown again after a redraw within 1.5 s; checked ("No player with that code" visible after 1 s) |
| B19 | FR3 | 2026-11-30 | **P2.** A quick double tap on GIFTS → COLLECT ALL credits the gift once (385 → 405) but the message reads "+0 coins": the second tap sends another claim before the redraw, and its empty answer replaces the first one's "+20" | Fixed 2026-11-30 — one claim at a time, no message for 0 coins (`FriendsScene.ts`). Not re-checked on a device |
| B20 | O6, O7 | 2026-11-30 | **P0.** Over Photon, an opponent who drops for good (signal lost > 15 s, app closed or killed) never ends the match: the remaining player sits on "Opponent reconnecting… 0" forever, and the only way out (Leave) counts as a loss. Cause: photon-realtime calls `onActorLeave(actor, false)` for a real departure (including the server dropping an inactive seat after the player TTL) and `onActorLeave(actor, true)` only for its own room cleanup when *our* socket dies; `photonClient.ts` read the flag the other way round, so the final leave was treated as "inactive" again and ignored. The local hub never showed it, and the unit test encoded the same wrong assumption. A deliberate Leave still worked through the `bye` message (B1) | Fixed 2026-11-30 — `cleanup = true` ignored, every other leave is final; unit tests corrected + 1 new. Checked on the Android emulator: browser tab closed mid friend duel → Pixel counts down, then WINNER "Your opponent left the match" |
| B21 | S1 | 2026-11-30 | **P2.** On screens taller than 16:9 (4:3 tablet), the red badge on HOME's left-column buttons (Challenges, and the new Spin & Win / Target Smash) sits ~180 px too high — on the button above. The dot was placed from the button's already top-pinned `y` and then pinned to the top edge again | Fixed 2026-11-30 — dots laid out from the 16:9 spot; checked in the browser at 4:3 (Target Smash dot on its own button) |
| B22 | O25 | 2026-12-13 | **P1.** After a side had already shown its result by *abandon* (its connection ended), a late ROUND_START held up by a stalled/backgrounded link reopened the finished match: `finished` was reset, so the same match id reported a **second, different result** (scores 1–0, then 0–0). Found by seed 21 of the random-sequence test | Fixed 2026-12-13 — `match.ts` ignores ROUND_START for a finished match unless a rematch started; seed 21 + 99 more seeds (300 checked once) pass |
| B24 | FR15 | 2026-12-13 | **P2.** Two bots in the deployed roster were both named "NightShot" (`makeBot` used `HANDLES[n % 28]`): a player who met both could tell. Found by the new history-mirror test | Fixed 2026-12-13 — new rosters use unique names, `ensureBots` renames a later duplicate (`fixDuplicateNames`); unit + emulator tests; not deployed |
| B25 | FR13 | 2026-12-13 | **P1.** The bot-challenge task was queued with `taskQueue('botAnswerInvite')`, which targets `us-central1`; the function is in `asia-south1`, so the answer would never run (found in the browser: invite stayed open) | Fixed 2026-12-13 — queue path `locations/asia-south1/functions/botAnswerInvite`; delayed accept checked on a fresh emulator |
| B23 | — | 2026-12-13 | **P2.** Five server emulator tests expect the old coin sizes: `eco.emulator.test.ts` (fresh player 250 coins, a stats-only match, a gift claim of 20) and `ads.emulator.test.ts` (ladder pays 150, 250). The economy was rescaled 10x in `4b2dbcf`, so the server now gives 2500, 1500 and 200 | Fixed 2026-12-13 — the expected values now come from the economy code (`STARTING.coins` 2500, `ADS.ladderCoins` 1500 / 2500, `SOCIAL.giftCoins` 200) instead of old literals, so the next rescale cannot leave them stale. Full emulator suite passes (36 tests incl. admin) |

**Found by the 2026-12-22 emulator and security tests (open unless noted):**
- **E1 (P2):** HOME is drawn once from the local save before the server state arrives and is not redrawn: the chest slots stay stale until the player leaves HOME and returns (wallet text does update). Shows on a new device, after clearing site data, or after a win on another device. Kept as a `test.fail` in `e2e-emulator/economyChestSpin.spec.ts`.
- **E2 (P3):** `transferIn` builds `transfers/${ticket}` from the raw string, so a ticket like `../economy/x` throws an invalid-path error: the caller gets `functions/internal` after about 6 s of retries (nothing changes). Fix: validate the ticket's shape. `it.fails` in `functions/test/abuse.emulator.test.ts`.
- **E3 (P3):** a hostile `action` object such as `{toString: 'x'}` makes `String(req.action)` throw in `runAction` (`economy/protocol.ts`): `functions/internal` instead of `invalid-argument`. Nothing changes. `it.fails` in the same file.
- **E4 (P2, robustness):** several `eco` calls at once from one account (a fast double-tap) abort Firestore transactions and surface as `functions/internal` (3-14 of 20 in the test). Nothing is paid twice. Fix: serialise `eco` calls on the client or retry on the server.
- **E5 (P3):** a practice match reported as finished within 20 s of its ticket is recorded as a win; a real match cannot end that fast.
- **E6 (note):** a banned player sees no banned screen: `eco` answers permission-denied "This account is suspended", the game treats it as offline and the red "No connection" strip shows, bot matches stop working.
- **E7 (note):** every Friends action redraws the Friends screen about 300 ms later and wipes any popup opened in that window.
- Docs that disagreed with the code (tests follow the code, now corrected here): R2 and FR5 loser XP is 50, not 25; the Rare wild card is 600 gems for 4 cards (S-8). ECONOMY.md still has a slice (b) banner saying a tour-1 win pays 100 coins (it pays 50, `matchMult` 0.5) and gifts at 100 coins in one place and 200 in another (code: 100).

**Observations (not bugs, worth a look):**
- R8: past the 40-match daily cap a win still advances daily challenges ("Win 2 duels", "Flawless"), which then pay coins on claim. ECONOMY.md §7 says "XP only" for matches but doesn't say whether challenges keep counting.
- S-6: the GEMS tab shows real prices ($0.99 … $49.99) that only toast "Gem purchases come with the Google Play release" — on the Play Store build a reviewer may treat non-working purchase buttons as misleading; consider hiding the tab until billing exists.
- FR1: after sending a request, the sender's REQUESTS tab shows nothing pending (the recent opponent just disappears).
- A-7: two quick taps on Upgrade do two upgrades (each charged correctly). Correct per tap, but an accidental double-tap spends twice.
- A-3: unlocking an archer also selects it (`ArchersScene.ts:145`), so the player silently switches from a levelled archer to a level-1 one.
- In the hidden browser pane, a click landing in the first frame after a screen change or a popup closing was sometimes ignored (Practice, ACHIEVEMENTS). Likely the hand-stepped frame loop of the test browser; recheck by hand on a phone (N10).

## 18. Run log

| Date | Build (commit) | Device | Cases run | Pass | Fail | Notes |
|---|---|---|---|---|---|---|
| 2026-12-26 | Upgrade steps and chest timers from Cricket League's shipped config (branch `cl-parity`) | Desktop browser pane, dev server with Firebase blanked, throwaway `?profile=clparity`, hidden pane with `__game.loop.step` | S1, S4 (HOME, ARCHERS), S7; C-1, C-16, A-1, A-23 | 7 | 0 | HOME chest slots read 3h / 8h / 12h / 12h; a level-1 Adventurer's Upgrade showed 4/4 cards and 500 coins and took exactly that (2,000 → 1,500, next step 0/6); reload kept coins, level and chests; no console errors. 763 unit tests pass. Not run: S2, S3, S5, S6 (match and settings flows, untouched by this change), a chest timer running to the end, a phone, the live server |
| 2026-12-22 | Emulator E2E, admin E2E, breadth, security and load (branch `e2e-emulator`, five parallel agents merged) | Desktop Chrome via Playwright; Firebase Auth/Firestore/Functions/Hosting emulators on JDK 21; each player a separate browser context | See §16; about 116 browser tests without emulators, about 55 with them, 133 emulator security/load tests, 3 load seeds | Plain E2E 116 of 116; emulator E2E 48 passed, 1 failed once in the 40-minute run (R1 bot-match win, passes alone 2 of 2: slow shared emulator), 1 known-bug `test.fail`; functions emulator 264 of 266 (the 2 admin list-paging tests assume a near-empty emulator, which the shared one no longer was) | 2 flaky/env | Real bugs found: E1-E5 above. **Not run:** a phone, real Photon, ads and purchases, clock-dependent flows |
| 2026-12-22 | Playwright E2E, CI workflow, shared `hitDamage` (branch `e2e-playwright`) | Desktop Chrome via Playwright against the dev server (Firebase blanked) and `site/` with stubbed Firebase | S1-S7, L4, L8, F5, N10, O1-O3, AD (sign-in, roles, every tab, XSS, refusal, sign-out); unit: referee parity, economy spam | 23 E2E + 759 unit | 0 | First full run was 21/22: N10 failed once under 3 parallel workers (taps landing on the popup's dim closed it), passes repeatedly alone (16 of 16); the check now asserts never two popups at once. GitHub Actions: first run failed (functions emulator race, E2E too slow on the runner); after the fixes run 51007831254 passed all three jobs. **Not run:** a phone, the emulator-backed admin |
| 2026-12-21 | archer and platform tip with the aim; bowstring restyle; leaves and wind bars removed (branch `wind-lean`) | desktop browser pane, dev server :5176, throwaway `?profile=swing`, hidden pane with `__game.loop.step`, frames saved from the renderer | AD59 (partly), D29/D31 wording | Typecheck, 736 unit tests | none found | Checked in the browser: both archers forced to the lowest / middle / highest aim, standing and drawing: lean direction right for both seats (-3.08 degrees for the left archer and +3.08 for the right at the top of the sway), platform tips with them, bow and string meet at the tips, no console errors. **Not checked:** sitting, dying and respawning, hit flash, a full sway at real speed, online (two tabs), a phone, the Smoke set. |
| 2026-12-21 | per-archer level settings (branch `admin-archer-levels`) | Browser pane against `admin.js` with a stubbed Firebase (form, copy, payload); the game tab with edited live numbers (Ranger vs Hunter upgrade cost, HP at level 3, Archers screen); JDK 21 emulators | AD62; unit tests 734, emulator tests 133 | 1 | 0 | Not exercised live, signed in or on a phone; bots keep the shipped card table |
| 2026-12-21 | admin tour cards in the game's design (branch `admin-tour-art`) | Browser pane at 1440 px against the real `admin.js` with a stubbed Firebase | AD58 | 1 | 0 | Hosting only; not seen signed in or on a phone |
| 2026-12-21 | admin real bow, arrow and chest art (branch `admin-real-art`) | Browser pane at 1440 px against the real `admin.js` with a stubbed Firebase (the page needs a Google admin sign-in) | AD57 | 1 | 0 | Hosting only; not seen signed in or on a phone; Safari without canvas filters would show the chests untinted |
| 2026-12-21 | admin shop and catalog editing (branch `admin-editing`) | Browser pane against `admin.js` with a stubbed Firebase (forms, save payload), the game in a browser tab with `?profile=` and edited live numbers (Shop, Archers, a bot duel), JDK 21 emulators for the admin file | AD52 (payload and save bar only, not the server refusal for a missing reason), AD53 (local engine and Shop screen; server charge by emulator test), AD54 (forms and bounds by unit/emulator test), AD55 (bot duel max HP 120 vs 100), AD56 | 5 | 0 | Not exercised live, signed in or on a phone; online duel with mismatched copies not run |
| 2026-12-21 | admin views stage 1 (branch `admin-views-stage1`) | Desktop browser pane at 1440 and 390 px against the real `admin.js` with a stubbed Firebase and mock data from `data.ts` (the page needs a Google admin sign-in) | AD48 (order and landing; owner only, support role not walked), AD49, AD50, AD51 | 4 | 0 | No console errors; no page-level overflow at 390 px; not run against the emulators or production, not on a phone |
| 2026-12-20 | bot skill range (branch `bot-skill-range`) | `duelSim` runs of 400 duels each vs the Normal AI; unit and JDK 21 emulator tests | AD47; skill 0.10 / 0.25 / 0.77 / 0.92 win 12.8 / 26.5 / 77.0 / 88.8 %; the 0.42-0.62 middle is pinned by `playStyle.test.ts` | 1 | 0 | Not played by hand; the production roster spread was previewed read-only (2 / 8 / 21 / 13 / 11 / 5 across the six bands) |
| 2026-12-20 | bot realism release (branch `bot-realism`) | JDK 21 auth/firestore/functions emulators (full `functions` suite on a database of its own for the new file); browser pane at 800 px and 375 px against the real `admin.js` with a stubbed Firebase and mock data; `duelSim` calibration | AD40-AD45; `functions` emulator suite 131 tests (the new `botRealism.emulator.test.ts` 11/11); `phaser-game` typecheck + 713 tests (the new `botLife.test.ts` 39); calibration of skill vs the Normal AI: 0.62 -> 62.0 %, 0.42 -> 43-47 % (n=150, noisy), 0.35 -> 43 %, 0.69 -> 62 %: below the calibrated range it floors near 43 % and above it caps near 62 %, so the ±0.07 form range stays inside the 42-62 % targets | 1 | 1 | Bug found and fixed in the run: the first full emulator run had 5 failures (3 were my new tests' own mistakes; the eco/bots/admin timeouts coincided with a second heavy process and did not recur). `admin.emulator.test.ts` > `kind "all"` failed once in the full parallel run (a human account created by another file mid-test, 11 vs 10) and passes alone 23/23: a race in that test, not in this change. **Not done:** AD46 (the friend-duel wait) needs a device with the new app build; AD44 and AD45 only on the emulator (both switches stay off on production); real human match data for the score shapes does not exist (production has 0 online or friend matches) |
| 2026-12-20 | bot re-key on production | read-only dry run, apply, read-only dry run, finalize, read-only dry run, all with `scripts/rekey-bots.ts` against `stick-archer-ea654` | AD39 live: scan 437 -> apply wrote 437 (no unexpected) -> 120 left (old bot/social) -> finalize deleted 120 -> 0 mention an old id; roster 60 new ids, none legacy; codes: 60 point at new bots, 0 at old | 1 | 0 | Not seen: a signed-in admin panel or app on the new ids, the next hourly `botsTick`. PITR was off; backup file only |
| 2026-12-20 | bot re-key tooling (branch `bot-rekey`) | JDK 21 firestore emulator (named database for the re-key test); CLI smoke run on the default emulator database | AD39: 8 emulator cases + CLI dry run / apply / finalize on 60 seeded bots; `functions` typecheck (scripts included) | 1 | 0 | **Not run on production.** The pause flag is exercised by the test (set and cleared) but the three jobs' skip is not covered by a test |
| 2026-12-20 | bot roster as data (branch `bot-roster-data`) | JDK 21 auth/firestore/functions emulators; `vite build` bundle grep; unit tests | AD38; full `functions` emulator suite 112/112 (passes; `botFriends.emulator.test.ts` > "does not challenge a player who has their own invite open" is flaky in the full suite, about 1 run in 6, **on the code before this change too** (6 baseline runs: 1 failure), 6 of 6 pass alone); `phaser-game` typecheck + 674 tests incl. the new bundle-leak and traitSeed tests; the leak test shown to fail when `playStyle.ts` imports `economy/bots` | 1 | 0 | Not viewed in the browser (no UI change; admin lists covered by the emulator suite). Not run: production. The re-key is not done |
| 2026-12-20 | admin phone polish (branch `admin-polish`) | Desktop browser pane at 390 / 820 / 1440 px against the real `admin.js` with a stubbed Firebase and mock data (the page needs a Google admin sign-in) | AD37; every tab checked for page-level overflow at 390 px; `phaser-game` typecheck + 670 tests | 1 | 0 | Real server data and a real phone not seen; mock rows only |
| 2026-12-20 | admin Players: bot coins/gems (branch `admin-bot-wallet`) | `functions` emulator suite, `admin` tests only | `functions` `tsc --noEmit`; `site/admin.js` syntax check; admin emulator tests 49/49 incl. the new assertion that a bot row has `coins === null && gems === null` (AD36, AD23) | - | - | Not viewed in the browser (the admin page needs a Google admin sign-in); the dash rendering in `site/admin.js` is unchecked by eye |
| 2026-12-20 | friend after a match (branch `friend-after-match`) | Local emulators (auth/firestore/functions, JDK 21), desktop browser pane 800x600, profile `fr1`, SharedWorker removed, loop pumped by hand | Unit 670 passed; `npm run typecheck`; `functions` `tsc --noEmit`; `functions` emulator suite 107/107. Browser (FR17, FR18, FR21): bot-fallback match to Result (forced 5-4) shows Add friend under Rematch with no overlap with Continue; pressing it shows Request sent and the bot doc holds pending = accept due next day (the bot was asleep); with pending.at set to now the Result label became Friends and the toast "StormHawk64 accepted your request" showed within ~50 s; `botFriendsPing` run once (throwaway test, bot made active) sent 1 invite, auto-declined while on Result (BUSY), the CHALLENGE! popup showed after going to Menu and ACCEPT started a bot Game | - | - | Not observed: a bot gift in the GIFTS tab (unit + emulator tests only), the DECLINE path of the popup, the toast outside the Result screen, a human opponent (two real players), the composite index on real Firestore, a phone. Finding: a challenge arriving on Result/Matchmaking/Game is auto-declined and burns that day's challenge. **Nothing exercised on the live project; the button needs the next Android build** |
| 2026-12-19 | bot match records (branch `bot-match-records`) | JDK 21 auth/firestore/functions/hosting emulators; desktop browser pane for the admin; unit + emulator suites | AD35 in the emulators (records written by `eco`, listed with the bot named and tagged, Bot filter); protocol unit tests (record, abandon, replay, cpu, friend bot, client-named `b-` ids); `functions` emulator suite 101 pass | 3 | 0 | Not run: a bot match played in the game UI through to the admin (the emulator tests drive `eco` directly), a phone, production |
| 2026-12-19 | players and bots in one list (branch `admin-players-all`) | JDK 21 emulators; desktop browser pane as owner; `functions` emulator suite | AD36: 6 players + 60 bots, tiles, archer icons, left-aligned coins/gems, All/Players/Bots filter; paging test (no repeats/gaps, 4 sorts) | 1 | 0 | Not run: a real Google profile photo (the emulator user had an unreachable URL, so the archer fallback was what showed), 375 px, production |
| 2026-12-19 | Bots: skewed search wait (branch `bots-search-wait`, on `cc3e20d`) | Desktop browser pane, `dev:emulator` :5174 with auth/firestore/functions emulators on JDK 21, profile `bot2`, hidden pane with the loop stepped by hand, `SharedWorker` removed so the in-page hub fell back to the bot | BP30 (partly), M-1 | 1 | 0 | Typecheck and tests pass. `botFallbackMs()` sampled 6000×: min 8000, median 11623, mean 13676, max 27997 ms, 23.5% over 18 s. One live search drew 16.4 s and the bot match started about 18 s after pressing Play (the extra is connect and the bot request). **Not done:** timing 3 to 6 searches (only one was timed live); the other draws are from the function, not from real searches. |
| 2026-12-19 | Bots: Sit from the bot's own style (branch `bots-sit-style`, on `a2ab09e`) | Desktop browser pane, `dev:emulator` :5174 with auth/firestore/functions emulators on JDK 21, profile `bot2`, `?sit=1`, hidden pane with the loop stepped by hand, `SharedWorker` removed so the in-page hub fell back to the bot; a normal `AIController` shot at the bot from my seat | BP25, BP26 (partly) | 2 | 0 | Typecheck and 638 tests pass. Live server bot with `duckChance` 0.32, `duckReact` 0.427 s, `falseDuck` 0.034: 20 arrows, 17 predicted to hit (my own `predictHit` at first sight), bot sat for 4 of them (24%); 3 predicted misses, it sat for 1; the bot was standing again afterwards (not stuck down). **Not observed:** BP27 (a Practice match; confirmed only by reading the code: `style` is undefined unless `mode === 'bot'`, and `aiStyle` is reset per match), two different bots side by side, and that it never sits twice for one arrow (guaranteed by the per-arrow sets, not counted). Counts are small (one bot, 20 arrows). |
| 2026-12-19 | feature switches split (branch `feature-switches`) | Desktop browser pane; hosting emulator :5002 with the running auth/firestore/functions emulators (functions rebuilt, JDK 21); `phaser-game-local` :5176 | AD33 (card, save, reload, restore), AD34 (all three URL checks), `functions/test/admin.emulator.test.ts` (21 pass) | 3 | 0 | Not run: support role on the new card, an old admin function hiding the card, a real friend duel with `online=0`, a phone, anything on production until deployed |
| 2026-12-19 | admin gear replaces the avatar letter (branch `admin-avatar-gear`) | Desktop browser pane, hosting emulator :5002 with another session's auth/functions emulators, owner, 1280 px | AD32 (gear shown, click opens Settings, active bar, rail collapses) | 1 | 0 | Not re-run: support role after this change (code keeps the letter), 375 px drawer, a real phone |
| 2026-12-19 | admin Settings on the avatar (branch `admin-avatar-settings`) | Desktop browser pane, hosting emulator :5002 with another session's auth/functions emulators, 1280 px | AD32 (owner opens Settings from the avatar; support has no gear) | 1 | 0 | Not run: 375 px drawer and the collapsed icon rail with the badge, keyboard Enter/Space, a real phone |
| 2026-12-19 | admin sidebar toggle (branch `admin-sidebar-toggle`) | Desktop browser pane, hosting emulator :5002 with another session's auth/functions emulators, owner, 1280 px and 375 px | AD31 | 1 | 0 | Not run: a real touch tablet (the `hover:none` top-bar toggle rule), keyboard focus on the hidden rail toggle, support role |
| 2026-12-19 | Bots: warm-up and tilt from the score (branch `bots-warmup-tilt`, on `f6800aa`) | `npm run calibrate:ai` (default and 4× sample); desktop browser pane, `dev:emulator` :5174 with auth/firestore/functions emulators on JDK 21, profile `bot2`, hidden pane with the loop stepped by hand, `SharedWorker` removed so the in-page hub fell back to the bot | BP24 (partly) | 0 | 0 | Typecheck and 636 tests pass (on the merged result). Calibration before (default / 4×): 45.8 / 56.8 / 65.1 and 44.7 / 53.2 / 62.7. First sizes (+30%, −0.25): 4× 39.0 / 47.7 / 56.8, too low; +20% only: 40.3 / 48.6 / 57.9, too low; kept +20% and −0.15: 4× 42.8 / 50.5 / 60.2, default 45.8 / 52.6 / 62.1. Live: in a server-bot match the planner's shot counter ran 1 to 12 and, when the bot scored (0–1), `form` rose by 0.15 (0.21 to 0.36), so `noteRound` is wired through `closeLocalRound`. **Not observed:** the bot visibly rattled after conceding (not played by hand, and nine rounds are too few to see it), and a concede/tilt in the live scene. |
| 2026-12-19 | admin game recipes (branch `admin-game-recipes`) | Desktop browser pane, hosting emulator on :5002 against another session's auth/firestore/functions emulators (JDK 21), owner, 1280 px and 375 px | AD30 | 1 | 0 | Viewed: Players list, Ban dialog, error toast, sign-in. Not run: support role, other tabs with the new buttons, a real phone. Supersedes the 'admin game art' row: that pass used legacy PNG buttons the game no longer loads |
| 2026-12-19 | Bots: per-bot wind misreading (branch `bots-wind-misread`, on `1f62e60`) | `npm run calibrate:ai` (default and 4× sample); desktop browser pane, `dev:emulator` :5174 with auth/firestore/functions emulators on JDK 21, profile `bot2`, hidden pane with the loop stepped by hand, `SharedWorker` removed so the in-page hub fell back to the bot | BP23 (partly) | 0 | 0 | Typecheck and 630 tests pass. Calibration before (Task 2 state) 45.4 / 56.4 / 65.0 default, 44.6 / 53.4 / 62.6 at 4×; after 45.8 / 56.8 / 65.1 default, 44.7 / 53.2 / 62.7 at 4×. Live: server bot with `windRead` 0.892 in a match; calling the solver with the real and the believed wind gave the **same angle** (20° vs 20°, 19.5° vs 19.5°) at wind ×1, ×8, ×20, because at full draw and short range a wide window of angles hits, so the effect is invisible in that arena. BP23 (lean with the wind over 10+10 shots) **not observed**: no shots were watched. |
| 2026-12-19 | admin game art (branch `admin-game-assets`) | Desktop browser pane + auth/firestore/functions/hosting emulators on JDK 21, owner only, 1280 px and 375 px | AD30 | 1 | 0 | Not run: support role, Dashboard/Settings/Catalog with the new buttons (only Players, player card, Ban dialog, Leaderboard, sign-in were viewed), a real phone |
| 2026-12-19 | Bots: log-normal reaction times (branch `bots-reaction-lognormal`, on `7210ea1`) | `npm run calibrate:ai` (default and 4× sample); desktop browser pane, `dev:emulator` :5174 with auth/firestore/functions emulators on JDK 21, profile `bot2` signed in with a fake Google credential, hidden pane with the loop stepped by hand, `SharedWorker` removed so the in-page hub fell back to the bot | BP22 (partly) | 1 | 0 | Typecheck and 629 tests pass. Calibration before 47.4 / 54.6 / 61.6; after 45.4 / 56.4 / 65.0 on the default 800-match sample, which is sampling noise (SE about 1.7): 4× sample gives 45.4 / 53.4 / 62.1 before and 44.6 / 53.4 / 62.6 after. Live check: the search drew a 12.0 s wait and handed out server bot StormHawk64; its planner's reactions sampled 4000×: mean 1.405 s (centre 1.404), median 1.39, p95 1.75, max 2.2. **Not done:** timing real round gaps over 3 full matches (only the planner's draw was sampled). |
| 2026-12-19 | admin game theme (branch `admin-game-theme`, on `c6841b9`) | Desktop browser pane (fronted-pane screenshots, JS-driven clicks) + auth/firestore/functions/hosting emulators on JDK 21; owner and support accounts signed in via `signInWithCredential` against the Auth emulator (the emulator popup cannot finish in the pane) | AD25, AD26, AD27 (Ban and Settings → Reset all: Cancel, Esc, click-outside, confirm for Ban), AD28, AD29 | 5 | 0 | 1280 px and 375 px, owner and support. Not run: Reset device lock dialog (button disabled, no device on the seed player), 6 rapid errors → 4-toast cap (each search clears the toasts, so only the code was read), support at 1280 px, a real phone, reduced-motion toggle. Fixed in review: selects lost their chevron (shorthand reset), rank column misaligned, sign-in error contrast |
| 2026-12-19 | Sit in online, bot and friend matches, protocol sa-5 (branch `sit-online`, on `63ce9c4`) | Two desktop browser pane tabs, `phaser-game-local` :5176, `?net=local&autoplay=1&sit=1` (profiles qa-a host, qa-b guest), loops stepped by hand; then one tab `?net=local&sit=1` to the bot fallback | O32, O33, D39 | 3 | 0 | `phaser-game` typecheck + 626 tests (6 new online Sit tests in `match.test.ts`). Saw: online, both sides sat (guest 2×, host 1×) and each tab logged the other's sit and stand; 10 hits identical on both tabs (a head hit while the host saw the victim seated came through as body, 30 dmg), score 3–1 after 5 rounds on both; bot match: SIT marker, a Hard bot sat for 8 of 11 arrows headed for it (my side played by a Hard computer). **Not run:** sa-4 vs sa-5 split (covered by the version in the lobby key, as for sa-4), two real phones, real touch, a friend challenge (same match code), bot calibration with Sit (`duelSim` has no Sit), the full Smoke set |
| 2026-12-19 | Sit game-wide switch (branch `sit-global-switch`, on `73c5bbb`) | Desktop browser pane, `phaser-game-local` :5176 (no Firebase), `?profile=sit1`; emulators on JDK 21 | D41 (old stored setting on → no Sit), D39 via `?sit=1`, D44 server side | 3 | 0 | `phaser-game` typecheck + 620 tests (2 new in `features.test.ts`); `functions` tsc + 100 emulator tests (new: owner sets `config/features` with an audit row, support refused, bad value refused, `config.get` reports it). Firestore emulator REST without auth: `config/features` readable (404, not written), `config/ads` 403, listing `config` 403, writing `config/features` 403. **Not run:** the admin page in a browser, the live watch end to end (an app picking up a flip without a restart), a phone |
| 2026-12-19 | Sit two-thumb controls (branch `sit-controls`, on `4a2e8cc`) | Desktop browser pane, `phaser-game-local` :5176, throwaway `?profile=sit1`, hidden pane with the loop stepped by hand; pointers injected as `pointerdown`/`pointerup` events with ids | D39, D43, layout at 800×600 and 1000×450 | 2 | 0 | `phaser-game` typecheck + 619 tests pass. Saw: left-half press → down, lift → rising; right-half press draws; a left press during a draw cancels it (by design); during the cooldown a left tap left the right draw held and the arrow fired on the right lift (before this change any lift released the draw); SIT marker with the kneeling archer, tip, meter in the middle. **Not run:** real two-thumb touch on a phone, D41 with the setting off by eye, the full Smoke set |
| 2026-12-19 | Duck crouch art, 20 archers (branch `duck-art`, on `ccf5522`) | Desktop browser pane, `phaser-game-local` :5176, throwaway `?profile=duck2`, hidden pane with the loop stepped by hand | D39 (Soldier, Samurai), D42 | 2 | 0 | `phaser-game` typecheck + 619 tests pass (art test now needs `<art>_duck.png` 360x480 for all 20; crouch anchors test). Saw: the Soldier and the Samurai kneel in their own crouch art with the bow upright in the front fist; the Samurai on the right side is mirrored correctly; a contact sheet of all 20 fitted sprites with the grip marked shows every grip on the front fist. **Not run:** the other 18 archers in a duel by eye (contact sheet only), a phone, the full Smoke set |
| 2026-12-19 | Duck prototype (branch `duck-prototype`, on `fe50489`) | Desktop browser pane, local dev server :5176 with Firebase env blanked (`phaser-game-local`), throwaway `?profile=duck`, hidden pane with the loop stepped by hand; keys sent as `KeyboardEvent`s, hits injected through `onArcherHit` | D39, D40, D41 (practice with the setting on: button and keys; the gate is `mode === 'cpu' && settings.duckPrototype`) | 3 | 0 | `phaser-game` typecheck + 618 tests pass (10 new in `duck.test.ts`, 1 in `save.test.ts`). Saw: S held → phase down, head zone 1.70 → 0.89, sprite height ×0.62, `beginCharge` refused; up by itself after 1.5 s, cooldown then refused a second duck; a draw in progress was cancelled by a duck; a head hit on the ducked computer took 100 → 70 HP; my side played by a Hard AI for ~35 s: the Normal computer ducked 4 of 11 arrows headed for its head/body; Settings shows the row; no console errors. **Not run:** a real touch on the DUCK button, a phone, the full Smoke set, D41 in a real bot or online match (checked by code only), whether the duck makes duels more fun |
| 2026-12-16 | Bot calibration after abilities (branch `hook-next-steps`, on `8588123`) | `npm run calibrate:ai` (`vite-node`, 40 bots × 20 duels each skill), run on `8588123` and again on `e18029b` (the commit before the ability code reached the archer and AI) | Calibration script only; no browser | 3 | 0 | Both runs printed the same numbers: skill 0.42 → 47.4% wins, 0.52 → 54.6%, 0.62 → 61.6% (off by +5.4 / +2.6 / −0.4). So the ability work did not move this table. The +5.4 at 0.42 sits against the 44 / 54 / 60 in PROJECT_DOCUMENTATION §4 (400 duels each); the sample here is 800 and the pinned test allows 8 points, so I read it as sampling noise and changed **no** tuning number, and no docs for one. **Not run / not measurable here:** `duelSim` models "a hit wins the round" with no abilities, so it cannot show whether an Epic/Legendary computer with Heavy Arrow or Split Shot is too strong; the script also has no per-tour bands (it measures skill against the Normal AI). That question stays open until the simulator gets abilities or testers report it |
| 2026-12-16 | Hook features, single-tab gaps (branch `hook-next-steps`, on `8588123`) | Desktop browser pane, local dev server :5176 with Firebase env blanked (`phaser-game-local`; nothing touched the live project), throwaway `?profile=smoke-1216`, hidden pane with `__game.loop.step` pumped | D34 with Aim assist **off**, D27 Pause during a kill cam, D25 cap-and-clear, D31 toggle by click, Smoke S1–S7, 20:9 and 4:3 layout | 12 | 0 | Saw: Rare archer (Hawk Eye) with Aim assist off drew nothing unarmed and a 3 s dotted path armed; the headshot kill cam ran (time scale 0.3), Pause 1.8 s into it, the cam ended on the wall clock during the pause, Resume gave time/tween scale 1 and the next round went live 2 s later; 9 injected pins capped at 6 and 4 pins were 0 at the next round start, on 4 round changes in a row; Settings toggles saved `aimAssist`/`windCues` to `stickarcher.settings.v1`; a stored settings object without `windCues` loaded with it **on** and kept `sfx 0.5`/`vibration false`; S7 after a Free Rewards hourly claim: coins 2100, gems 20, XP 0, chests unchanged after reload; HAWK button clear of FIRE, the draw meter and Pause at 800×600 and 1000×450. **Not run:** a phone, Rank/Friends signed in, a real finger on the ability button (clicks were synthetic), the ghost-trail clear at the next round by eye (read from code: `ghosts.clear()` in `setupRound`). Once, a match-end read showed 6 pins on the winner after a round change I could not tie to the cap test; four later round changes cleared every time, so it is not reproduced |
| 2026-12-16 | Hook features, two tabs on the local hub (branch `hook-next-steps`, on `8588123`) | Two desktop browser pane tabs, local dev server :5176, `?profile=qa-a&net=local&autoplay=1` (Legendary Phoenix, Split Shot) and `?profile=qa-b&net=local&autoplay=1` (Common Adventurer, Steady Aim) | O31, D28, D32, version split | 4 | 0 | Saw: a 9-round match; HP, scores and meters identical on both tabs at every change; Split Shot emptied the ring on both tabs and a hand-armed Steady (meter 100) went to 0 on both; headshot kill: ragdoll and kill cam on both tabs, and the next ROUND_START arrived at the same offset (9.7 s tab clock difference) as every other event, so not late; wind +0.69 on both tabs, pennant toward the right on the host and toward the left on the mirrored guest, i.e. toward the same archer. Version split: an `sa-3:t0` client waiting in the lobby never paired with an `sa-4:t0` search, which fell back to the bot; two `sa-4` tabs paired. **Not run:** a real `sa-3` build (the check used the lobby key `${PROTOCOL_VERSION}:t0` from a second client, because a second dev port has its own SharedWorker hub and cannot show a split), Photon (the app version string `src/net/factory.ts:24` was not exercised), two phones |
| 2026-12-16 | Archer abilities, protocol sa-4 (branch `hook-abilities`) | Desktop browser pane, dev server :5173, throwaway `?profile=ab`, hidden pane with `__game.loop.step` pumped; hits injected through `onArcherHit`, shots through `fire` | D33 (Steady), D34 (Hawk, aim assist was on), D35, D36, D37, D38 (death bonus, carry, disarm), A-19 | 7 | 0 | `phaser-game` typecheck + 607 tests pass (incl. 7 new online-referee tests, 11 ability tests). Saw: Split fired 3 arrows at 7.8° / 12.8° / 2.8° (base ±5°) and emptied the ring; Heavy: arrow wind ×0, 46 damage vs base 35, headshot kills; Steady sway rate 0.31 vs 2.03 unarmed (0.15×); computer (forced to Split) armed and fired three arrows; death +25 and the meter carried into round 2. The archer-card first placement overlapped the stats panel and was moved. **Not run:** O31 (two tabs on the local hub), D34 with Aim assist off, a phone, the full Smoke set. Bot calibration (`duelSim`) was not re-run and predates abilities |
| 2026-12-16 | Game feel: wind tells and ghost trails (branch `hook-wind-tells`) | Desktop browser pane, dev server :5173, throwaway `?profile=wind`, hidden pane with `__game.loop.step` pumped; shots injected through `spawnArrow` | D29 (strong wind both directions), D30, D31 (via the saved setting) | 3 | 0 | `phaser-game` typecheck + 590 tests pass. Saw: wind +5.57 gave a right-pointing pennant (lift 62°) and leaves 22 on screen; wind −4.72 a left-pointing one; ghost dots of a fired arrow (61 points kept) drawn as a faint dotted arc; with `windCues:false` in the stored settings the flag and leaf layers drew nothing. A first alpha of 0.28 was too faint to see; raised to 0.5. **Not run:** D32 (two tabs), the Settings page toggle by click (D31/AC0c by storage only), a calm round by eye, a phone |
| 2026-12-16 | Game feel: juice (branch `hook-juice`) | Desktop browser pane, dev server :5173, throwaway `?profile=juice`; hits injected through `GameScene.onArcherHit` (no aimed shots) | D25, D26, D27 (headshot + final blow) | 3 | 0 | `phaser-game` typecheck + 577 tests pass. Saw: 8 hits left exactly 6 arrows in the chest, shafts pointing back toward the shooter; a limb-hit kill threw the body onto the platform edge and it lay flat; a headshot kill ran time scale 0 → 0.3 → 1 and camera zoom 1.13 → 1.35 → 1.0 within ~1.4 s; the final blow showed "FINAL BLOW", zoom 1.69, then the Result screen opened with time scale 1 and no console errors. **Not run:** D28 (online two tabs), Pause during a kill cam, the cap-and-clear at the next round by eye, a phone, the full Smoke set |
| 2026-12-15 | Chests match CL packs: per-pack rarity, gem ranges, gear list (branch `chest-cl-parity`, on `a365fd3`) | Desktop browser pane, local-only dev server on :5177 from the worktree (Firebase vars empty, no network to the live project), throwaway `?profile=chestqa` | C-7, C-10, C-17 (unit), C-18 (Platinum only) | 4 | 0 | Odds screen shows the sure + chance table; a Platinum chest opened: 1,050 coins (600 × 1.75), 3 gems, bow and arrow grants as four reveal taps, 13 cards, and the save held exactly the summary's gear (bows 6, arrows 25 uses). Popup row shows 3–4 gems and Gear. **Not run in the browser:** Silver, Gold and Epic openings (unit tests only), a phone, online or server-authoritative mode. |
| 2026-12-15 | roster phase A: 13 archers, 2 bows, 3 arrows, tours 5-8, prize ladder (branch `roster-phase-a`, on `f624284`) | Desktop browser pane, local-only dev server `phaser-game-local` on :5176 (Firebase disabled), hidden pane with the loop stepped by hand; unit tests; functions emulator suite on JDK 21 | A-18 (20-card roster, scroll to the Dragoon, locked tags), T-1 (8 tours, 5,000 / 10,000), E-7 area (7 bows, 8 arrows), D (one match on the Sky Citadel with Dragoon, Gale and Thunder: idle and charge pose, string to the cheek) | 4 | 0 | `phaser-game` typecheck + 552 tests pass; `functions` typecheck, unit and 98 emulator tests pass. **Not run:** the other archers' poses by eye, the fire and ragdoll sprites in a duel, Shop pickers, a 45-card chest summary, a loser's 0-coin match end to end, signed in, a phone, the full Smoke set |
| 2026-12-14 | CL parity slice (h): tour levels, loss XP, XP curve, level 2 reward (branch `cl-parity-h-live-numbers`, on `1b44942`) | unit tests and the Firebase emulator suite on JDK 21 (shifted ports); no browser run | R9, R10, R12 (unit) | 3 | 0 | `phaser-game` typecheck + 537 tests pass (1 skipped); the new tests replay what the live phone showed: three losses give level 2, 14 XP banked, +20 gems and no coins; a loss pays 50 XP; tours unlock at 1 / 3 / 5 / 8; the curve reads 136 / 240 / 344 and about 10,000 at level 85. `functions` typecheck, unit and the emulator tests pass. **Not run:** the app in a browser or on a phone, a tour-unlock celebration at the new levels, the Profile bar at level 2 (the screen reads the same function) |
| 2026-12-14 | CL parity slice (i): upgrade steps, Platinum chest, wheel odds, friend titles (branch `cl-slice-i`) | unit tests; no browser run | A-14, R12 (unit) | 1 | 0 | `phaser-game` typecheck + 539 tests pass; pinned wheel and step tests updated. **Not run:** the app in a browser (wheel, friends list titles), functions emulator suite |
| 2026-12-14 | CL parity slice (j): wild card prices, gear packs for gems in three stacks (branch `cl-slice-j`) | unit tests, the functions emulator suite, and the local-only dev server (no Firebase) | shop cases, R12 (unit) | 1 | 0 | `phaser-game` typecheck + tests pass. In the browser: the stack picker for the Falcon bow showed x5 / x15 / x35 at 58 / 133 / 288 gems, and buying the middle stack took gems 1,000 → 867 and gave 15 uses. **Not run:** art-loaded shop tile layout (the local run had no textures), a phone |
| 2026-12-14 | CL parity slice (g): weekly league prizes (branch `cl-parity-g-league`, on `ee6d66c`) | Desktop browser pane, local-only dev server on :5191 (Firebase disabled, no network to the live project); account and prize call **stubbed in the page** | G-9 (layout and click only) | 1 | 0 | With a faked signed-in player and a 4th-place row last week, the RANK screen shows `LAST WEEK #4 🪙 1000` between the tabs and "Resets in" with the prize line under the title; one click called the claim once, showed `+1000 coins` and removed the button. A first layout overlapped the ACHIEVEMENTS tab and was fixed. `phaser-game` typecheck + 533 tests pass (1 skipped); `functions` typecheck, unit and **56 emulator tests** (the new one seeds last week's board and checks rank 3 pays 1,000 once, a 2-win player and a closed week are refused) pass on JDK 21 (shifted ports). **Not run:** a real signed-in claim in the app, the board across a real week change, a phone |
| 2026-12-14 | CL parity slice (f): gem packs, product ids, Starter Bundle gems, gem unlock prices (branch `cl-parity-f-gems`, on `aaa0f45`) | Desktop browser pane, local-only dev server on :5191 (Firebase disabled, no network to the live project) | S-6 area (gem tiles) | 1 | 0 | The Shop's Gems section lists Handful 200 · Pouch 600 · Bag 1,400 · Chest 3,000 · Crate 8,000 · Vault 20,000 (the web build shows no store price, as before). `phaser-game` typecheck + 529 tests pass (1 skipped); `functions` typecheck, unit and the 55 emulator tests pass on JDK 21 (shifted ports). **Not run:** any purchase (S-15 … S-18 need the Play products, which the owner has not created), the Starter Bundle tile and its archer picker, an Epic or Legendary archer bought with gems, a phone |
| 2026-12-14 | CL parity slice (e): account XP curve and level cap (branch `cl-parity-e-xp`, on `bb4dd5f`) | Desktop browser pane, local-only dev server on :5191 (Firebase disabled, no network to the live project) | R9 area, Profile popup | 2 | 0 | Added 300 XP to a fresh local profile: level 2, 164 banked (300 − 136), +1,000 coins (500 × 2); the Profile popup reads `164 / 253`. `phaser-game` typecheck + 529 tests pass (1 skipped); `functions` typecheck, unit and the 55 emulator tests pass on JDK 21 (shifted ports). **Not run:** a real match's XP in the app, a tour unlock celebration under the new curve (R10), a level-up toast, signed in, a phone |
| 2026-12-14 | CL parity slice (d): upgrade steps, unlock prices, Skill scale, upgrade points (branch `cl-parity-d-archers`, on `c0b3b8e`) | Desktop browser pane, local-only dev server on :5191 (Firebase disabled, no network to the live project) | A-1, A-9 (Adventurer detail), A-14, A-16 | 4 | 0 | Archers tab shows `UPGRADE POINTS 0/30 · 5 gems`; Adventurer detail reads `SKILL: 1 +5 (out of 45)`, Upgrade 1,500 coins, cards 20/4, `+10 upgrade points`; a click on Upgrade took 100,000 → 98,500 coins and 20 → 16 cards, level 2, bar 10/30. `phaser-game` typecheck + 524 tests pass; `functions` typecheck, unit and the 55 emulator tests pass on JDK 21 (shifted ports). **Not run:** the bar filling in the browser (unit tests cover it), a locked archer's unlock click, a duel with the changed Skill number, signed in, a phone, the full Smoke set |
| 2026-12-14 | CL parity slice (c): chests, deals, wild cards, coin rate, challenges, wheel (branch `cl-parity-c-chests-deals`, on `417f492`) | Desktop browser pane, local-only dev server on :5191 (Firebase disabled with an empty API key, no network to the live project) | SP-3 (odds popup), S-7 area (daily deals, wild cards), G-3 area (challenge rewards and the 0/500 bar), spin wheel render | 4 | 0 | Spin wheel draws 10 wedges with a chest-tier label and art; its odds popup lists all 10 rows (fixed spacing so none touches the title); Shop shows coin bundle 5,000 for 100, a Legendary card for 600, wild cards 750 and 1,250; Challenges shows 700 / 500 coins and `0/500`. `phaser-game` typecheck + 514 tests pass; `functions` typecheck, unit tests and the 55 emulator tests pass on JDK 21 (shifted ports, because another session's emulators hold 9099/8080/5001). **Not run:** a chest unlocked and opened in the app (unit tests cover timers and contents), a spin actually landed on a chest wedge in the browser, signed in, a phone, the full Smoke set |
| 2026-12-14 | CL parity slice (b): tours, match pay, hourly, ladder, ad, start balance, gifts (branch `cl-parity-b-tours-pay`, on `ae9457e`) | Desktop browser pane against the auth/firestore/functions emulators (`dev:emulator` on :5190) | F1, F3 (hourly, signed-in emulator), tour cards (R3 numbers), start balance | 4 | 0 | Fresh emulator account: wallet 2,000 coins and 20 gems; Tours screen showed 100 / 250 / 1,000 / 3,000 coins per win; hourly claim +100 (2,000 -> 2,100, server-confirmed); `ladderRows()` 150 / 250 at tour 1. `phaser-game` typecheck + 512 tests pass; `functions` typecheck + emulator suite 97/97 on JDK 21. **Not run:** a played match end to end (R1/R2 loss pays 0: unit and emulator tests only), ladder rows by click, a phone, the full Smoke set. **Process slip:** the first dev-server start used `.env.local`, which is the live project, so it signed in two guest accounts on `stick-archer-ea654` before I switched to the emulator; use `npm run dev:emulator` for browser checks |
| 2026-12-13 | admin economy numbers, branch `claude/admin-panel-gaps-f70570` (on `9017a97`) | Desktop browser pane + auth/firestore/functions emulators on shifted ports, the game dev server in emulator mode (temporary port edit, reverted), admin page as a static copy | AD22 | 1 | 0 | Set coinsPerMatch 40 and coinsPerWin 60 in the form (no reason: refused; with a reason: saved, 4 "changed" tags); the game's Forest card went from 50 to 100 and Duel Grounds 1500 to 3000; reset to defaults and reload: back to 50/1500. `phaser-game` typecheck + 462 tests pass (all existing economy tests unchanged, plus tunables golden replay); emulator suite 41/41. **Not run:** a played match end to end (the 20 s minimum; the unit test covers the payout), a chest opened in the app, a device, production |
| 2026-12-13 | admin panel gaps, branch `claude/admin-panel-gaps-f70570` (on `7f7bf80`, 8 commits) | Desktop browser pane (fronted, so frames run) + auth/firestore/functions emulators on shifted ports (another session held the default ones), page served as a static copy with the emulator ports patched, 375 px and desktop; sign-in via the emulator credential (the popup widget does not return to the page in the pane) | AD2, AD3, AD4, AD11, AD12, AD14, AD15, AD16, AD17, AD18 (and AD5/AD6/AD7/AD9 in the emulator tests) | 10 | 0 | Clicked in the page: owner sees Players/Dashboard/Config/Audit; Dashboard sparklines + table from 12 seeded days; Cora's card shows the match table (new record with winner and per-player payout, an abandon, an old record as "open / unrecorded"); Reset device lock disabled with no device, refused without a reason, then released and audited; four 500-gem grants then the fifth refused with "Daily limit … 0 left"; support account shows no Config tab and no Ban/Reset device/Fill-in controls, can flag and clear, and a direct `players.ban` call gets "This action needs the owner role"; emulator log has one `admin_write` JSON line per applied write; no horizontal scroll at 375 px. `grant-admin.mjs --role support` and a bad `--role` checked. `phaser-game` typecheck + 455 tests pass; `functions` typecheck + unit tests pass; **full emulator suite 36/36 incl. the five B23 tests**. **Not run:** the Ban button's confirm dialog by click (the emulator test covers ban), the real Google popup, a deployed project, Firestore TTL and the composite indexes (the emulator does not enforce them), the Cloud Logging alert, the scheduled run of `statsRollup` (called directly), the Smoke set on a device (no gameplay rules changed; match logging is write-only) |
| 2026-12-13 | uncommitted admin panel phases 0, 2, 3 (on `4b2dbcf`) | Desktop browser pane + auth/firestore/functions/hosting emulators, 375 px and desktop | AD1, AD2, AD3 (by uid), AD4, AD11 (config tab) | 5 | 0 | Non-admin got the "not an admin" message; admin lookup showed the save; an empty reason was refused with the server message; +100 coins moved 2500 to 2600 and the Audit tab showed before/after; Config tab rendered. 10 admin unit tests and 8 admin emulator tests pass (AD6, AD7, AD8, AD9 covered there, not clicked in the page; the Ban button's confirm dialog was not clicked). `phaser-game` typecheck + 454 tests pass. **Emulator suite: 5 failures in `ads.emulator.test.ts` (2) and `eco.emulator.test.ts` (3), see B23.** **Not run:** AD10, a deployed project, the Smoke set (no game code changed) |
| 2026-12-07 | Free Rewards redesign (branch `challenges-redesign`, on `b30138f`) | Desktop browser pane, hidden, frames stepped by hand, local profile `?fakeads=1`, 4:3 and 20:9 | F1, F2 (timer after claim), F6, F7, F10 (badge gone when all claimed), F12 | 6 | 0 | Hourly +100 then a grey countdown; rows paid 150, 250, a Silver pack (reveal: 150 coins, Oak Longbow x2, Soldier x5, Adventurer x3) and 5 gems, coins 250 → 900, gems 5 → 10; footer "Resets in 11h 59m"; popup fits at 20:9. Typecheck + 344 unit tests pass; 40 emulator tests pass (Java 21). **Not run:** F8, F9 (12 h wait; covered by a unit test), F11 (unit test only), a real ad, signed in, a phone, the Smoke set |
| 2026-12-07 | challenges redesign (branch `challenges-redesign`) | Desktop browser pane, hidden, frames stepped by hand, local profile `?fakeads=1`, 4:3 and 20:9 | G-3 … G-3f except G-3b, plus the layout | 6 | 0 | Free swap and fake-ad swap changed the challenge and the counter (2 of 3); claim → +15 points and 290 → 5 with one pack; OPEN played the Gold reveal (+350 coins), pack count 0; finished card had no ↻. Typecheck + 333 unit tests pass; 40 emulator tests pass (Java 21). **Not run:** G-3b (real ad), signed-in browser run, a phone, the Smoke set |
| 2026-12-07 | uncommitted duel world zoom (on `5bc4cd0`) | Desktop browser pane, hidden, frames stepped by hand, viewport 1000×450 / 1000×562 / 800×600 | D23 (20:9, 16:9, 4:3) plus the pause modal | 4 | 0 | Typecheck + 300 unit tests pass. Shot preview, charge meter and pause modal render on the right camera. **Not run:** a real phone, a high lob into the top edge, online duel (guest mirror), a headshot/bird hit, camera shake, the rest of the Smoke set |
| 2026-12-06 | uncommitted Archer-detail redesign + whole-number stats / arrow speed / Skill (on `1038a79`) | Desktop browser pane, hidden, frames stepped by hand | A-9 (Adventurer Lv 1) | 1 | 0 | Typecheck + 256 unit tests pass (stats, Skill, bot band updated). **A-10 not run**: no duel played with the new numbers in the browser, no online duel; Smoke set NOT run; the old Power values stored in `presence/{uid}` stay stale until each player's next update |
| 2026-11-29 | `ab5fa4e` + uncommitted practice-pays-nothing change | Desktop Chrome (app browser pane, hidden, frames stepped by hand), 4:3 + 20:9 + upright; Firebase emulator (`npm run dev:emulator`) | 51 | 46 (+2 partial) | 3 | Run 1 by Claude, details below |
| 2026-11-29 | same | Same browser, two tabs on the local hub (`?net=local&autoplay=1`) + Firebase emulator | 24 | 20 (+1 partial) | 3 | Run 2 by Claude, details below |
| 2026-11-29 | same | Same browser, up to three tabs + Firebase emulator; server state edited on the emulator to reach timers, caps and full slots | 33 | 31 | 2 | Run 3 by Claude, details below |
| 2026-11-29 | uncommitted fixes for B1–B18 | Same browser + local hub + Firebase emulator (functions rebuilt) | fix checks | 16 bugs re-checked | 0 | Run 4 by Claude: fix verification, details below |
| 2026-11-30 | 1.0.2 debug APK (`e5ecc8a`), then + B19/B20 fixes | Android emulator (Pixel 9, Android 17 image) vs the web build in the app browser; **live** Firebase + **live Photon** | 17 | 15 | 2 | Run 5 by Claude, details below |
| 2026-11-30 | uncommitted bows/arrows, Spin & Win, Target Smash (on `061b5c8`) | Desktop Chrome (app browser pane, hidden, frames stepped by hand), 4:3; Firebase emulator (Auth + Functions, reusing a running Firestore emulator; functions rebuilt) | 14 | 13 | 0 | Run 6 by Claude, details below; B21 found and fixed |
| 2026-12-13 | bot play style, branch `bot-play-style` (on `ce9a59f`) | Desktop browser pane (hidden, frames stepped by hand) against the auth/firestore/functions emulators; Vitest | D24 (one bot, ~70 s of play) | 1 | 0 | Run 15 by Claude; the first version released at the edge of its tolerance band (always the same side of the target), found by instrumenting the release; fixed by a per-shot goal, recalibrated. **Not run:** a phone, a live project, human opponents' view of it. 512 unit tests pass (+1 on demand) |
| 2026-12-13 | bot players, branch `bot-players` (on `bd48920`) | Desktop browser pane (hidden, frames stepped by hand) against fresh auth/firestore/functions emulators; `/admin` on the hosting emulator | M-6 (profile of the handed-out bot), FR11, FR12, FR13, FR15 (one bot, one screen shape), AD23, AD24 (bot view; friend marking by test) | 8 | 0 | Run 14 by Claude; B24, B25 found and fixed. **Not run:** FR14 and FR16 in the browser (covered by emulator tests), a phone, a live project. 495 unit + 97 emulator tests pass |
| 2026-12-13 | uncommitted chaos tests + B22 fix (on `4b2dbcf`) | None — fake clock and fake transport only (vitest) | O19–O25 | 7 | 0 | Run 13 by Claude; B22 found and fixed. **Not run:** O15, O26–O30 on a real phone |

### Run 1 — 2026-11-29 (browser + Firebase emulator)

My side of each match was played by an `AIController` hooked into the scene, so real
hold-and-release input (D1, D2) was **not** exercised.

- **Pass (46):** S1, S2, S3, S4, S5, S7 · L1, L2, L3, L8 · D5, D6, D7, D8, D16 · M-1, M-2, M-3, M-5, M-6 · R1 (win +35 coins +100 XP, Gold chest), R4, R9 (level 2: +100 coins) · C-1, C-2, C-4 (6 gems once on a double tap), C-7, C-10, C-11 · F1, F2, F5 · A-1, A-2, A-3, A-7 · S-1, S-2, S-3 · G-1, G-2, G-3, G-5, G-6 · AC7 · N3 (20:9, upright)
- **Partial (2):** S6 (Pause → Resume checked, Quit not) · D15 (Normal only)
- **Fail (3):** L4 → B4 · M-4 → B6 · AC9 → B7. B5 is a design finding from G-3 (which itself passed).
- **Couldn't verify here:** AC10 (clipboard blocked in the test browser). Every PLAY search fell back to a bot, because Photon refuses emulator sign-ins ("3101 NameServer authentication failed"), so online duels (§7) need a two-tab run on the local hub (`?net=local`).
- **Not run yet:** D1–D4, D9–D14, D17–D22 · R2 (a played loss) · M-7–M-9 · all of §7 (online) · R3, R5–R8, R10, R11 · C-3, C-5, C-6, C-8, C-9, C-12–C-14 · F3, F4 · A-4–A-6, A-8 · S-4–S-6 · G-4, G-7 · all of §13 (friends) · AC1–AC6, AC8, AC11–AC13 · all P (phone) cases · N10

### Run 2 — 2026-11-29 (two tabs on the local hub + Firebase emulator)

Online duels: tabs `?profile=a` and `?profile=b` with `&net=local&autoplay=1` (the computer plays
each side), drops simulated with the hub client's `conditions.blackout`, lag with
`conditions.latencyMs`. Duel input cases used real `Space` key events.

- **Pass (20):** O1 (same seed and wind on both) · O2 (5–4; winner +35 coins +100 XP + chest, loser +10 coins +25 XP, each once) · O4 (guest 5 s drop: host shows "Opponent reconnecting… 15", rejoin, score kept) · O5 (host 5 s drop: guest takes over as host, play continues) · O8 (both drop 20 s: each gets a loss) · O10 (400 ms each way, RTT ~900 ms: in sync) · O11 · O12 ("Left" + "Your opponent left") · R2 · D3 (tap fires a weak arrow) · D4 (5 s hold stays capped, fires at ~18 m/s) · D12 (no arrows left behind) · D14 (arc only while drawing with Aim Assist on) · D17 (Quit: HOME, nothing paid) · S6 (now complete) · C-3 ("Another chest is unlocking — this one waits its turn") · C-5 ("Not enough gems") · C-9 (clock +2 h: server says "Not ready yet") · C-12 · F4 (clock +2 h: device predicts +100, server rolls it back; balance unchanged)
- **Partial (1):** O3 (arena and scores match; damage rules not compared shot by shot)
- **Fail (3):** O6 → B9 (forfeit win paid nothing at once; held) · O9 → B1 confirmed (16 s wait, shows "Opponent reconnecting…" after a deliberate leave) · AC8 → B10. Found while checking O6: **B8** (new case O18)
- **Not run yet:** D1, D2 (real touch), D9–D11, D13, D15 Easy/Hard, D18–D22 · M-7–M-9 · O7, O13–O18 · R3, R5–R8, R10, R11 · C-6, C-8, C-13, C-14 · F3 · A-4–A-6, A-8 · S-4–S-6 · G-4, G-7 · §13 friends · AC1–AC6, AC11–AC13 · all phone cases · N10

### Run 3 — 2026-11-29 (friends, accounts, timers; browser + Firebase emulator)

Friends ran between tabs `a` and `b`; a third tab (`profile=c`, and `profile=a` with a new device
id) stood in for a second device. Timers, day/week resets, the daily cap and full chest slots were
reached by editing `economy/{uid}` on the Firestore emulator (helper script, owner token), then
reloading. `window.prompt` was stubbed for ADD BY CODE.

- **Pass (31):** FR1 (request via recent opponent → live badge → accept → both lists) · FR2 ("No player with that code", "That's your own code", bad format rejected) · FR3 (double-tap Gift sends one; COLLECT ALL +20 once; second gift "Already sent today") · FR4 (11 waiting, 1 already taken: 9 collected to the 10 cap, 2 left) · FR5 (friendly 5–4: winner +100 XP and no chest — its +150 coins were the level-3 bonus; loser +25 XP) · FR6 (popup gone after 60 s; a new invite works) · FR7 (invite to a friend in a match cleared within 6 s) · FR8 (PLAY after a friend duel → public search) · FR10 ("Online", then "in a match" ~3 s after a match starts) · AC5 (economy, social, presence, profile docs gone; removed from the friend's list) · AC6 (older tab → "Playing on another device", its bot match a loss with no rewards; PLAY HERE takes it back and kicks the other) · AC12 (country saved, survives reload, in the cloud save) · C-6 · C-8 (chest coins already in the wallet before the reveal) · C-13 (2 maxed-archer cards → +10 coins) · F3 (+600 +5 gems, +100 hourly) · S-4 · S-5 · S-6 · G-4 · R3 (Canyon win +42) · R5 · R8 ("Daily reward limit reached — XP only today") · M-7 · M-8 (rematch → same server bot) · D19 · A-5 (L9→10 for 500 cards + 25,600 coins; MAX, no button) · D9 (rounds outnumbered points — draw rounds scored nothing) · D13 (bird hit counted for "Hit a bird") · A-4 · A-8
- **Fail (2):** A-6 → B15 · N10 → B16. Also found: B11 (AC5), B12 (AC6), B13 (R5), B14 (S-5), B17 (FR2)

### What's left after runs 1–3

**Can't be tested in this browser (need a person or a different setup):**
- Google sign-in flows AC2, AC3, AC4, AC13 — the emulator's sign-in page opened in place of the game instead of a popup, so the result never came back. Run by hand in a normal browser on `npm run dev:emulator`, and on the phone.
- FR9 (FRIENDS with no Firebase config) — needs a build without `.env.local`.
- AC10 (copy Player ID) — clipboard blocked here.
- Every **P** (phone) case: D1, D2 real touch, D20–D22 feel/vibration/sound, L5–L7, O15–O17, N1, N2, N4–N9, plus the B17 prompt check and a re-check of the "first tap after a screen change ignored" observation.

**Covered by automated tests, not repeated by hand:** D15 Easy/Hard (AI accuracy test), R6/R7/O14 (anti-cheat and signed-loadout emulator tests), O3 shot-by-shot rules (match referee tests).

**Not run yet (could be done here):** D10, D11, D18 (read in code only), O7, O13, O18 after a fix, R10 (tour-unlock toast), C-14, G-7 with many board rows.

### Run 4 — 2026-11-29 (fix verification)

All bugs except B3 were fixed in one change. `npm run typecheck`, `npm test` (211 tests, 13 new)
and `npm --prefix functions run test:emulator` (22) pass. Re-checked in the browser against the
Firebase emulator with the rebuilt functions:

- **Checked in the browser:** B1, B2, B4, B6, B7, B8 (end to end: held forfeit win → reload → no
  loss → paid after the 5 min timeout), B10, B11, B13 (4:3), B15 (server stopped mid-claim), B16
  (Practice, FREE COINS, Profile, Settings), B17, B18.
- **Unit tests only:** B5, B9, B12 (the B12 test fails with the fix switched off), B14.
- **Deployed 2026-11-29:** `firebase deploy --only functions:eco --project prod` (B3, and the server side of
  B5/B9/B14). Live spot check: an unsigned call is refused ("Sign in first"); a throwaway guest signed
  in and loaded its economy through the new function, then was deleted (the app then made one fresh,
  empty guest); the function log shows those calls with no errors.
- **Not done:** B13 at 20:9, B17's keyboard on a phone, and B1/B2/B6/B8 over
  Photon (only the local hub was used) are unchecked.
- **Smoke set:** S1, S2 (practice 5–4 to the result), S3, S5, S6 (pause → resume, pause → QUIT → HOME), S7 passed after the fixes; S4 only partly (HOME, ARCHERS, FRIENDS opened — SHOP and GOALS not re-opened).

### Run 5 — 2026-11-30 (Android emulator vs browser, live Photon + Firebase)

Player A was the debug APK on a Pixel 9 emulator (real Android WebView, input through `adb`
touch holds on the bow button); player B was the web build in the app browser (Space key). Both
were throwaway guests on the live project; network drops were `cmd connectivity airplane-mode`.
Two emulators at once ran the 16 GB Mac out of memory, hence emulator + browser.

- **Pass (15):** O1/O15-partial (A and B paired over live Photon; same arena, score in step on both
  sides throughout) · O2 (5–2: winner +35 coins +100 XP + Silver chest, loser +10 +25 XP; both
  result screens agree) · D1/D2-partial (hold-to-draw by real Android touch events) · O16 (5 s
  airplane mode mid-duel: "Connection lost — reconnecting…", rejoined, score kept, rounds still in
  step) · O17 (Home for 8 s mid-duel, back into round 5 at 3:1, in step) · M-1/M-6 (searching
  alone → server bot StormHawk64 on A, Bullseye_7 on B) · M-5 (leave a bot match: "LEAVE MATCH?",
  loss) · FR1 (request by code; live badge; accept) · FR2/B17 on Android (ADD BY CODE opens the
  Android keyboard; lower-case typing is upper-cased; Enter submits) · FR3 (double-tap Gift sends
  one; collected +20 once) · FR5 (challenge popup on A within ~3 s, accept → private duel) · O6 on
  the dropped side (A offline 22 s in a friend duel: "You left or lost connection — counts as a
  loss", no rewards) · O7 after the B20 fix (B's tab closed mid friend duel: A counts down, then
  WINNER "Your opponent left the match", "Win reward arrives when confirmed") · AC2/AC3 (Google
  sign-in on Android: account picker → "Already used — keep Account's / This device's" → Account's
  loads that account's player; Settings shows the email) · AC4 (Sign out → new guest, progress
  stays with Google) · L-reinstall (`adb install -r` keeps progress)
- **Fail (2):** O6 on the remaining side → **B20** (P0, fixed) · FR3 message → **B19** (fixed)
- **Not covered:** real phones over mobile data, low-end performance, an incoming call (emulator
  call not tried), rematch over Photon (O11), 20 s drop in a *public* duel with rewards (B8/B9
  paths over Photon), O18 over Photon.
- **Left on the live project:** the guest that A abandoned when it switched to the Google
  account's progress (SwiftArcher65) and the fresh guest after sign-out (GoldenArrow12) — no way
  to sign back into either; RedFalcon57 (B) was deleted in-app.

### Run 6 — 2026-11-30 (bows and arrows, Spin & Win, Target Smash; emulator)

- **Pass (13):** S1 (HOME, no new console errors) · S2 (practice 5–0 to Result, my side played by
  the AI, frames stepped) · S4 (every tab plus Spin and Smash opened and back) · S7 (reload: coins
  48,500 kept from the server) · E-1 (Falcon equipped from the Bows tab; server `gear.bow` =
  falcon) · E-2 (server-ticketed bot match: Falcon 3 → 2; duel draw 1.41 s, full-power arrow
  18.72 m/s) · E-3 (Target Smash used the gear, count unchanged) · S-1 for slot 4 (Falcon ×3 for
  1,500 coins, slot shows sold) · SP-1 (wheel stopped on 500, 500 paid) · SP-2 ("Done" + countdown)
  · TS-1 (2 of 4 hit → 300 coins + Steel Arrow ×2, missed cards greyed) · TS-2 (second run: "You
  played today's Target Smash") · TS-3 (EARLY / GOOD / PERFECT / LATE in a duel)
- **Partial (1):** E-4 — fallback to Starter at 0 covered by unit and server tests only, not run
  in the browser.
- **Fail:** none. **Bug:** B21 (HOME badges at 4:3), fixed.
- **Not covered:** E-5 (online duel with different gear, two tabs), E-6 (chest reveal showing
  gear — no chest opened), E-7 (bow layer — built 2026-12-01, see Run 7 note below; not run in full), SP-3 odds
  popup, S3 matchmaking UI, S5, S6, phones and touch. The first tap after a scene change was
  sometimes ignored in the hidden pane (also on existing buttons); not seen as a game bug.
- **Left on the emulator:** player `gearqa` (aJKon1B2…) with edited coins.


### Run 7 — 2026-12-01 (gear art, bow layer, online duel with different gear; emulator + local hub)

Two tabs `?profile=a` / `?profile=b` with `&net=local&autoplay=1` on the Firebase emulator (functions rebuilt first). Gear was set in the server docs (`economy/{uid}.eco.gear`): A = Dragonbone bow + Starfire arrow, B = Falcon bow + Obsidian arrow, 5 of each. Frames stepped by hand in both tabs.

- **Pass:** E-5 (online duel, different gear) — both tabs showed the same gear on both seats; the HP-change logs were identical (seat 1 −35 → 65, seat 0 −34 → 66 → 0, then the new round at 100) and the final score 3–5 was the same on both; no shot was refused (Dragonbone shoots 1.08× faster); the server used 1 bow and 1 arrow on each account (5 → 4); winner 250 → 385 coins (+135) and a chest, loser 250 → 260 (+10). · E-6 — the server paid Oak Longbow ×2 from a basic chest (count 0 → 2); the reveal screen showed "OAK LONGBOW · COMMON · Matches left: 2" with the painted bow. · Archers tab (Bows, Arrows): all painted art, counts, equipped tick.
- **Found and fixed:** the chest info popup did not list the bow/arrow uses a chest holds (now "x2 Gear" in "Contains"); the arrow cards drew the arrows too small (now larger and tilted).
- **Later the same day (all pass):** E-4 against the emulator server — Falcon/Obsidian 2 → 1 → 0, the gear then falls back to Training/Wooden and stays at 0. · SP-3 (odds popup, 9 rows, "ODDS ?" button made bigger). · Matchmaking shows "Your gear: FALCON BOW + OBSIDIAN ARROW"; the result screen shows "FALCON BOW 2 left · OBSIDIAN ARROW 2 left". · Epic chest info with 4 items ("x10 Gear") fits. · Arrow trail colour per arrow (Starfire orange). · Phone-size browser check (812×375 landscape; the game refuses portrait): Home, Spin & Win, odds, matchmaking, result, a duel with bows — layout fits, text is small but legible.
- **Not run:** E-7 for every pose of every archer (bot duels seen for each archer in the charge pose only), a real touch device (only a resized browser window), Smash at phone size.


### Run 8 — 2026-12-06 (archer unlock without cards, match-end hardening; local, unit + one browser tab)

Dev server on :5173, `?profile=qa` (local save, no account), frames stepped by hand; profile removed afterwards.

- **Pass:** A-3 (locked Ranger popup: one "Unlock 🪙 2,500" button, label and price on one line, no cards button; the card badge reads LOCKED, no "0 / N TO UNLOCK"); console clean. Unit: typecheck, 266 tests (unlock by cards now returns "Bad route"; 8 real-time edge cases and the host-cut-off case in `net/match.test.ts`; `isDown` listener test in `remote.test.ts`).
- **Not run (need two signed-in accounts / the emulator):** A-12 (offline archer switch and the red "No connection" strip), A-13 (both phones reach the result screen), O-cases with the network cut mid-match, the Friends tab-switch flicker, chest reveal for a locked archer (now shows "Unlock with coins", no bar). The Smoke set was not re-run for this change.
- **Found and fixed:** the locked card still showed a card-progress pill after the cards route was removed (it read "0 / … TO UNLOCK"); replaced by a LOCKED label.


### Run 9 — 2026-12-07 (shop storefront, chest skip removed; local browser tab + unit)

Second dev server on :5176 with the Firebase env blanked (`phaser-game-local` in `.claude/launch.json`), `?profile=shoplocal`, frames stepped by hand. A signed-in profile on :5173 was tried first: its server refused my hand-edited balances and the app rolled back — expected, and not a bug.

- **Pass:** S-7 (scrolled top to Coins at 4:3; first column not clipped after widening the window), S-8 (1,000 → 940 gems, Ranger 0 → 10 cards, Rare tile SOLD, scroll offset 700 kept), S-10 (940 → 840 gems, coins +10,000, offset kept), S-11 (49,400 coins after Oak ×5 at 600, no SOLD), C-3 and C-4 (chest popup: disabled Watch ad + countdown; cards read Unlocking… / Waiting…, no gem icon); console clean. Unit: typecheck, 282 tests (new: wild/coin/gear purchases, protocol refusal of `skipChest`, store contents rule).
- **Found and fixed:** the Starter Bundle / Archer's Cache contents line overflowed its tile (now shrinks to fit); the scroll window clipped the first tile column (window widened to x 60…1860).
- **Not run:** S-9 across a UTC day boundary (unit-tested only), S-12, S-14 and the Epic/Common wild-card pickers (need the emulator or a redeployed `eco`), a phone, 20:9 width. The Smoke set was not re-run.


### Run 10 — 2026-12-07 (Play Billing code; unit, emulator and one local browser tab)

Local-only dev server on :5176 (`phaser-game-local`, Firebase env blanked), `?profile=billing`, frames stepped by hand.

- **Pass:** S-19 (Gems tiles show "—", ribbons hidden, tapping shows "Purchases are available in the Android app"); the Starter Bundle tile shows only while its window is open (open: shown; expired, bought, and before the 3rd match: hidden); a negative gem balance shows red (−380); `refunds.gems` 80 → 0 after the notice. Unit: typecheck, 300 tests (catalogue, engine grants, clawback, protocol redeem/replay/other-account/bad args, `ackRefund`, billing pure helper); `functions`: 6 `verifyPurchase` tests and the emulator run (29 tests, including `redeemPurchase` credit once, replay no-op, another account's token refused, `purchases` unreadable by clients).
- **Not run:** **S-15…S-18 — no real purchase, no real Play Developer API call, no refund.** Needs the owner steps in PLAY_STORE_RELEASE.md §7 (service account, products, license tester, a Play-distributed build). Restore on a device, the Starter Bundle archer picker with a real store, the refund sweep against real data, signed-in play. The Smoke set was not re-run for this change.
- **Found and fixed:** the "Ends in …h" line sat behind the price button; the Restore button overlapped the last gem row; importing the store plugin from `account.ts` broke `account.test.ts` (`window` at import) — now loaded lazily.

### Run 11 — 2026-12-07 (rewarded ads code; unit, emulator and a local browser tab with fake ads)

Local-only dev server on :5176 (`phaser-game-local`), `?profile=ads&fakeads=1` (the DEV switch that lets the local engine play the server and the ad network), frames stepped by hand.

- **Pass:** S-20, S-22, S-23 (buttons and amounts, one payout each, rows return to the countdown), S-21 (bubble finishes the chest, bubble gone, popup "No ads left"; popup "Watch ad" finishes the chest and closes), S-26 for the web build without `?fakeads=1` ("Ads need an account", ads reported unavailable); the shop shows no Watch-ad button and no gap. Unit: typecheck, 322 tests (engine rules and caps, protocol, `chooseAd`, the request → show → grant flow with fakes); `functions`: 7 signature and config tests with real EC keys, and the emulator run (39 tests, including a ticket paid only after the callback doc exists, once, and not for another account).
- **Not run:** **S-20…S-25 and S-27 on a real device — no real ad was shown and no real AdMob callback was received.** Needs the owner steps in PLAY_STORE_RELEASE.md §8. Also not run: signed-in play against the emulator in the browser, 20:9 and 4:3 layouts of the new buttons, a phone, the rest of the Smoke set. Whether `showRewardVideoAd()` resolves before or after the reward event on a device is unchecked (the code does not depend on it).
- **Found and fixed:** the result-screen ad button overlapped the coin reward row; moved left and narrowed.

### Run 12 — 2026-12-07 (shop screen polish; local browser tab)

Local-only dev server on :5176, `?profile=shopqa`, frames stepped by hand, 4:3 (800×600) and 20:9 (1000×450), every section scrolled through.

- **Fixed:** Restore purchases now sits inside the GEMS band instead of wedged against the COINS band; 12–28 px gaps between bands, tiles and the Refresh button (some were 8–13 px); gear, card and Starter Bundle captions went from 18 to 22–24 px and split over two lines; wild-card text no longer touches the tile edges ("+10 cards" plus a caption); gem and coin packs show a growing pile (1–6 gems, 1/3/5 coins) so the tiers read apart; soft fades where the list scrolls under the header and above the nav bar; the list window is 14 units taller. Then the cards were made taller ("long cards": daily deals 570, gear 540, wild 440, gems and coins 410, Starter Bundle 430 units) with the art scaled up to fill them; checked in every section at 4:3 and in Daily deals at 20:9 (a whole card fits the window).
- **Not run:** a real phone, portrait, 16:9, the shop with real store prices (the Gems tiles show "—" on web) or the bonus ribbons. At 20:9 a full tile row fits in the window now, but the page is still mostly scrolling; a compact tile layout for wide phones was not attempted.

### Run 13 — 2026-12-13 (bad network and app-background scenarios; unit tests only)

New `src/net/chaos.test.ts` on the fake clock: `blackout` (dead link), `stalled` (traffic held, then delivered in a burst), `duplicateEvery`, latency/jitter, and `freeze`/`thaw` in `testkit.ts` (a backgrounded app whose timers stop while the server's clock runs, resuming with one big update like `net/factory.ts`'s pump).

- **Pass:** O19–O24 and O25 (100 seeds; 300 seeds were run once). Typecheck + 454 unit tests pass.
- **Found and fixed:** B22 (a late ROUND_START reopened a finished match and showed a second result).
- **Limits of this run:** it shows the referee logic is right under these conditions. It does **not** show how a real phone behaves: whether Android freezes or kills the WebView socket in the background, how long a phone really stays "away", carrier NAT or Wi-Fi ↔ data switches. The model buffers messages for a frozen client (like TCP); a real OS may close the socket instead, which this treats as a longer drop. Packet loss and reordering are not simulated: Photon's WebSocket transport is reliable and ordered.
- **Real-phone checklist (O15, O26–O30, N6):** two phones, one on Wi-Fi and one on mobile data, in a Forest duel. In each case note what both screens show, the time to recover, and the coins/XP afterwards. (1) Home button 5 s, then back. (2) Home button 30 s, then back. (3) Lock the screen 10 s. (4) Airplane mode 5 s, then 30 s. (5) Switch Wi-Fi off so it falls to data. (6) Swipe the app away, reopen it. (7) Take an incoming call for 10 s. (8) Walk into a lift or dead spot. Expected outcomes are in O26–O30 and O16–O17.
