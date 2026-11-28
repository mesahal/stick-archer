# Stick Archer — Project Documentation

> Single source of truth for **what the game is, what's implemented and what isn't.** The
> [Implementation Status](#3-implementation-status-matrix) matrix is the one status table —
> other docs link here instead of keeping their own.

**Related docs:** [`phaser-game/README.md`](../phaser-game/README.md) (run, layout) ·
[Economy design](../phaser-game/docs/ECONOMY.md) ·
[Online duels and accounts](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) ·
[Decisions](DECISIONS.md) · [Cricket League study](CRICKET_LEAGUE_REFERENCE.md) ·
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
which change every round. First to **5 kills** wins.

Modes:
- **Online duel** — matchmaking by tour; if no human is found in **10 s**, a computer opponent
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
5. **Capacitor packaging** + testing on real phones.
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
| Economy ([ECONOMY.md](../phaser-game/docs/ECONOMY.md)): 7 archers with card unlock/upgrade and per-archer power, 4 tours, 4-slot timed chests with gem skip + published odds, Shop daily deals, daily/weekly challenges, 17 achievements, bottom-nav shell | 🟡 | Built 2026-11-27 and played through in the browser: a bot win paid coins/XP and a chest, chest start → gem skip → reveal, Goals claim + swap, Shop deal purchase, archer upgrade and card unlock all worked. Signed in, it is **server-authoritative** through the `eco` Cloud Function (all balances, archers, chests, deals, goals in `economy/{uid}`), verified on the Firebase emulator: 7 emulator tests plus a browser run on 2026-11-28 (server balances, a tampered local save restored from the server, offline match queued and paid on reconnect); **deployed 2026-11-28** to the live project `stick-archer-ea654` (asia-south1) and spot-checked there from the browser: guest sign-in, server-confirmed timed chest, match ticket, a loadout signed with the production key, and the rules refusing direct writes to economy/social/matches and a faked presence level. A full match on the live project wasn't played yet. **Anti-cheat** (2026-11-28): every match needs a server ticket and 20 s, online duels pay only when both players' reports agree, offline matches pay nothing (record only); verified with 12 emulator tests and a two-tab duel on the emulator (winner and loser each paid once, a 2 s practice match recorded but unpaid, an offline match recorded but unpaid). Bot/practice wins are still the device's word within the daily caps. Without a Firebase config it runs on the device save. 5 of 7 archers are tinted placeholders of the 2 painted ones **in the duel** (their cards have their own portraits). Not built: tours 5–8, gem purchases (shown as "Google Play version"), ads |
| Friends, private (friendly) duels, gifts ([ECONOMY.md](../phaser-game/docs/ECONOMY.md) §10) — FRIENDS tab | 🟡 | Built 2026-11-28, signed in only. Verified on the Firebase emulator: 2 emulator tests (request → accept, gift → collect, invite → accept, rules for invites and presence) and a two-tab browser run (add by code, accept, gift + COLLECT ALL +20 coins, challenge popup → accept → private duel played to 5–3: winner +100 XP / 0 match coins, loser +25 XP; badge updates live; without Firebase the tab explains accounts are needed). Deployed 2026-11-28; on the live project two browser profiles did add-by-code → accept (live badge) → gift → collect +20 coins. A live challenge/private duel wasn't run (same code path as the emulator run). "Play a friend" challenge progress covered by unit tests only (it wasn't rolled in the browser run) |
| Royal-blue meta restyle (Cricket League-style cards, shop tiles, currency pills, tabs) — [spec](../docs/superpowers/specs/2026-11-28-royal-blue-restyle-design.md) | ✅ | Done 2026-11-28 for Home, Archers + detail, Shop, Goals, popups, Matchmaking, Result; checked in the browser (upgrade, deal purchase/SOLD, tabs, a practice match to Result). All 7 archer cards use owner-approved bust portraits (generated in Google Flow, `designs/generated_portraits/`). Archer cards revised the same day after a side-by-side with Cricket League screenshots (rarity-colour frame and tab, locked cards keep their rarity colour, bigger level badge, "LV n" + rarity-coloured progress); checked in the browser with common/rare/epic/legendary cards owned and locked. Not checked on a phone |
| Procedural SFX + music | 🟡 | Synthesized; not listened to on a device |
| Online duel: matchmaking, host-refereed match, rematch, reconnect/forfeit edge cases | 🟡 | Built and tested (24 automated tests + two-tab runs) on a local room server; archer levels come from server-signed loadouts when signed in (a missing/forged one plays at level 1 — checked in a two-tab duel on the emulator); a hacked host can still cheat inside its match. **Photon adapter built 2026-11-28** (region `in`, private rooms for friend challenges, rejoin within 15 s; 16 tests against a fake SDK) with a Firebase-verified Photon login (`photonAuth`, deployed; 4 tests). **Played live over Photon** (~55 ms to Chennai): two browser players, public queue, 5–4 to the end with the server paying each side once; a private (friend) room match with a mid-match drop that rejoined in 0.3 s and finished identically on both sides; the **Android app (emulator) vs a browser tab**, 0–5, paid on both. Three bugs found live and fixed (early "connected", our own drop read as a forfeit, local user id). Not yet tried: two real phones, mobile data, the full invite → challenge flow over Photon (the invite part ran on the live server separately) — [ONLINE_AND_ACCOUNTS.md](../phaser-game/docs/ONLINE_AND_ACCOUNTS.md) |
| Bot fallback after 10 s, shown as a player | ✅ | Owner decision (DECISIONS) |
| Accounts + cloud save (guest, Google link, conflict choice, sign out, delete account, offline retry) | 🟡 | Built; 12 tests with a fake backend. Cloud save now holds preferences only (the economy is server-owned); "keep this device's progress" moves the guest economy with a one-time ticket. Guest sign-in verified on the emulator and on the live project (2026-11-28). Google link in the **Android app** (native picker, `@capacitor-firebase/authentication`) verified live on the Pixel 9 emulator: guest → picker → linked, panel shows the Google email at once (fixed: linking never refreshed the "guest" state, web too). Web popup link not yet tried live |
| Analytics, crash reporting, Remote Config | ⬜ | Event list designed in ECONOMY.md §15 |
| Monetization (gem IAP, rewarded ads) | ⬜ | Designed in ECONOMY.md §11 |
| Android packaging (Capacitor) | 🟡 | Built 2026-11-28: `com.mdsahal.stickarcher`, debug APK (13 MB) built here and run on the Pixel 9 emulator — HOME in landscape fullscreen, a practice match, back button (closes a popup, pauses / resumes a match, goes HOME, leaves the app from HOME), FRIENDS explains accounts are needed. Icon/splash generated from game art (placeholder until final art). Installed on a real phone 2026-11-28 (Xiaomi 24129RT7CC, 2712×1220): HOME and a practice match fill the whole screen (see the wide-screen row in DECISIONS). **Not** release-signed (needs the owner's upload key), Google sign-in works in the app (emulator, 2026-11-28; store installs need the upload/Play SHA-1s added); online duels go through Photon (app vs browser played on the emulator, 2026-11-28). iOS not started |
| Tested on a real phone | 🟡 | 2026-11-28, Xiaomi 24129RT7CC: debug APK installs and runs; HOME and a practice match checked from device screenshots. Touch wasn't driven from the computer (Xiaomi blocks `adb` taps), so tapping, aiming and online play on the phone still need a hand check |
| Automated tests | 🟡 | `npm test` (Vitest, 146 tests): paint helpers, arena, ballistics, AI, economy engine (rewards, caps, chests, unlocks, upgrades, deals, challenges, achievements), server economy logic + device facade, anti-cheat (tickets, matched reports, signed loadouts), friends/gifts/invites, networking (local hub + Photon client), match referee, cloud-save merge, account flow. `npm --prefix functions run test:emulator`: 18 tests (the `eco` function and rules on the Firebase emulator, `photonAuth` logic; `test:unit` runs the latter alone). No UI tests, no CI |

---

## 4. Game Rules

### Match flow
1. HOME → **PLAY ONLINE** (matchmaking in the selected tour) or a **Practice** difficulty.
2. The arena is generated from a seed (online: the host's seed, so both sides match).
3. Each kill scores a point for the shooter; after **2 s** both archers respawn and a new round
   rolls fresh wind and gravity.
4. First to **5** wins → Results (rewards, chest, rematch).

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
