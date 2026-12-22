# Stick Archer — Phaser web build

Stick Archer in TypeScript + [Phaser 3](https://phaser.io). It runs in any browser and can later
is wrapped for Android with Capacitor (see "Android app" below). Rules and status: `Documentation/PROJECT_DOCUMENTATION.md` (status
matrix in §3).

## Run it

Needs Node 18+.

```bash
cd phaser-game
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run dev:emulator` | Dev server against the local Firebase emulators (`.env.emulator`; start them first, below) |
| `npm test` | Vitest (228 tests): paint helpers, arena, ballistics, AI, economy engine, server economy logic + device facade, anti-cheat (tickets, matched reports, signed loadouts), friends/gifts/invites (rules, server, device client), networking (local hub + Photon client), match referee, cloud-save merge, accounts |
| `npm run e2e` | Playwright (browser): the Smoke set, game flows, a two-tab online duel, and the admin page with Firebase stubbed. First time: `npm run e2e:install` (downloads Chromium); on a machine with Chrome, `PW_CHANNEL=chrome npm run e2e` uses it instead. It starts its own dev server on :5199 and a static server for `site/` on :5198, with Firebase blanked, so nothing touches a live project. The suite takes about 3 minutes (a full practice match and a full online match are played). Specs and helpers are in `e2e/`; the canvas is driven through `window.__game` (`e2e/helpers.ts`) |
| `npm run e2e:emulator` | Playwright against the local Firebase emulators (Java 21+ and the Firebase CLI): several browser contexts are several signed-in players, and the real admin page calls the real `admin` function. Starts the emulators itself unless they are already running; `E2E_GAME_PORT` picks the dev-server port. Helpers: `e2e-emulator/harness.ts` |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build` | Type-check + production bundle in `dist/` (static files, host anywhere) |

## Economy

Design: [`docs/ECONOMY.md`](docs/ECONOMY.md). HOME (tour, play, chest slots) · ARCHERS
(unlock/upgrade) · SHOP (daily deals) · RANK (leaderboard, achievements). Screens call
`economy` (`src/economy/remote.ts`): without Firebase it's the local engine on the device save;
signed in, the server owns the balance through the `eco` Cloud Function in `../functions/`, which
runs the same engine (`src/economy/protocol.ts`). The 5 new archers are tinted placeholders until
their art exists.

### Server economy on the Firebase emulators

Needs the Firebase CLI and **Java 21+** on `PATH` (`export PATH="$(/usr/libexec/java_home -v 21)/bin:$PATH"` on macOS; `JAVA_HOME` alone isn't enough).

```bash
npm --prefix functions install                 # once, from the repo root
npm --prefix functions run test:emulator       # 18 tests: eco + rules on the emulators (one waits 21 s), photonAuth logic
npm --prefix functions run build && firebase emulators:start --only auth,firestore,functions --project demo-stick-archer
npm --prefix phaser-game run dev:emulator      # second terminal; the game signs in as a guest on the emulator
```

The `demo-` project id can never reach a real Firebase project. Emulator data is wiped on
restart. Two tabs `?profile=a&autoplay=1` and `?profile=b&autoplay=1` are two signed-in players
(each `?profile=` slot has its own Firebase sign-in), for online duels against the server economy.
`?botSkill=0.92` (dev server only) makes any bot or VS COMPUTER opponent shoot like a bot of that skill: 0.10 is a beginner, 0.5 about the Normal AI, 0.92 the hardest (wins about 89% of duels against the Normal AI). Add `&botTol=2&botMis=0.02&botReact=1` to override the aim spread (degrees), the mistimed-release chance and the reaction time (seconds) and make it harder still.
Loadouts are signed with a committed dev key there; `npm --prefix functions run gen-loadout-key`
makes the production pair.

## Online duels and accounts

Design and edge cases: [`docs/ONLINE_AND_ACCOUNTS.md`](docs/ONLINE_AND_ACCOUNTS.md).

- **Canvas renderer:** `?canvas` forces Phaser's Canvas renderer instead of WebGL (the fallback
  some phones get), for checking screens in that mode.
- **Local room server** (no Photon App ID, or `?net=local`): online duels run on a server shared
  by browser tabs on this machine. Open `http://localhost:5173/?profile=a&net=local` and
  `?profile=b&net=local` in two tabs and pick **ONLINE DUEL** in both (`&autoplay=1` lets the
  computer play a side). Without Firebase, accounts show "Cloud save is not set up".
- **Firebase** (accounts, cloud save, server economy): the live project is `stick-archer-ea654`
  (asia-south1; `.firebaserc` alias `prod`). `.env.local` holds its web config and loadout public
  key (`firebase apps:sdkconfig WEB --project prod` prints the config again). Redeploy from the
  repo root with `firebase deploy --only functions,firestore:rules --project prod`.
- **Photon** (real internet play): `VITE_PHOTON_APP_ID` in `.env.local` switches online duels to
  Photon (`src/net/photonClient.ts`, region Chennai). Photon admits only signed-in players: it
  checks their Firebase token through the `photonAuth` function (dashboard setup in
  `docs/ONLINE_AND_ACCOUNTS.md` §6).

## Controls

- **Hold** anywhere below the top bar (or the FIRE button, or Space) to draw; **release** to fire.
- The bow sways on its own — timing the release is the skill. The dotted arc (Settings → Aim
  Assist) previews the first part of the flight.
- Esc or the pause button pauses.

## Layout

```
src/
  config.ts            all tunables (ported from Unity; deviations commented)
  util/math.ts         seeded RNG, world↔screen mapping, segment tests
  game/
    arena.ts           seeded arena + per-round wind/gravity
    ballistics.ts      one arrow integrator for real arrows, the preview and the AI
    geometry.ts        character hit zones / bow point (pure — testable without Phaser)
    archer.ts          sprite, sway, charge, poses, damage, death; tips the figure with the aim (AIM_LEAN)
    rig.ts, rigData.ts, archerRig.ts   shelved body-parts rig (pure maths + data + renderer), on with ?rig=1, Adventurer only
    ai.ts              computer opponent + solveShot()
    timing.ts          EARLY / GOOD / PERFECT / LATE release label (feedback only)
  scenes/              Boot · Menu (HOME) · Tours (tour picker) · Challenges · Spin (Spin & Win) · Smash (Daily Target Smash) · Archers (+ Bows / Arrows tabs) · Shop · Goals = RANK tab (leaderboard, achievements) · Friends · Matchmaking · Game · Result · Profile (another player's card) · Kicked (account opened on another device)
  economy/             tables (data.ts), archer stats/power, Economy engine, protocol.ts (the server's pure entry point), snapshot.ts, remote.ts (facade: local or server-backed), anticheat.ts (tickets, matched reports), loadout.ts (signed loadouts), social.ts + socialServer.ts (friends, gifts, invites), bots.ts (the server bot accounts: history, collection, friend answers, the hourly tick; never imported by the app, a test enforces it), botIds.ts (the original 60 ids from a seed: server and migration only), hash.ts (seeded randomness the app may use), botLife.ts + botConfig.ts + botGrowth.ts (how a bot lives over time: schedules, form, match slots, `config/bots` switches, roster growth; pure), profile.ts + profileBuild.ts (the shared player-profile type and its two builders)
  social/              device friends client: eco calls, presence heartbeat, live social doc + invites
  net/                 online duel: protocol, match referee, local room server (hub), client
  account/             accounts + cloud save: merge rules, Firebase backend, account flow
  ui/                  theme tokens (royal blue), paint.ts (baked gradient panels/cards), widgets (archer card, shop tile, tabs, currency bar), modals, a clipped drag/wheel scroll list (scrollList.ts — Settings, achievements, leaderboard), bottom-nav shell, chest slots/odds (chests.ts), the full-screen chest reveal (chestReveal.ts), the periodic button glint (shine.ts — `makeButton(..., { shine: true })`), a text-entry popup (askText.ts — ADD BY CODE; no `window.prompt`), bow/arrow cards (gear.ts), daily prize icons and the "You won" popup (prizes.ts)
  state/save.ts        profile/settings in localStorage (a cache when signed in), chest countdowns, XP curve; a loaded save is fitted to the defaults' shape by state/conform.ts
  audio/sfx.ts         Web Audio synth SFX (no audio files, no music)
public/assets/         game art (the source of truth; add new art here)
  portraits/           archer card portraits (512 px JPEG), one per archer (src/ui/portraits.ts derives the list from ARCHERS; art.test.ts checks the files); full-size originals in designs/generated_portraits/
```

`../functions/` is the `eco` Cloud Function (bundled with esbuild from the shared economy code),
`photonAuth`, `botsTick` + `botAnswerInvite` (a Cloud Task; `src/botRoster.ts`, `src/botInvite.ts`; which accounts are bots is data in `bots/_roster`, read by `src/roster.ts`), `onAccountDeleted` (account-deletion cleanup), `admin` (the admin panel's
callable, `src/admin.ts`) and their emulator tests. Give yourself the admin role with
`node scripts/grant-admin.mjs <email>` in `functions/`, then open `/admin` (try it locally with
`firebase emulators:start --only auth,firestore,functions,hosting --project demo-stick-archer`, JDK 21+,
and `http://127.0.0.1:5002/admin`);
`../firebase.json` configures deploy and the emulators. `../site/` is the public website on Firebase
Hosting (support, privacy policy, terms, web account deletion): `firebase deploy --only hosting`,
preview with the `site` entry in `.claude/launch.json` (hosting emulator, port 5002). Settings links
to it through `src/native/links.ts`.

World units are metres, y up, with the camera 11 units tall (kept from the Unity version).

## Android app (Capacitor)

App ID `com.mdsahal.stickarcher`. The Android project lives in `android/` (committed). Needs the
Android SDK (`ANDROID_HOME`) and **JDK 21** (`JAVA_HOME`).

| Command | What it does |
|---|---|
| `npm run android:apk` | Web build + `cap sync` + debug APK → `android/app/build/outputs/apk/debug/app-debug.apk` |
| `npm run android:aab` | Release bundle for Google Play (signed only when `android/keystore.properties` exists) |
| `npm run release:check` | Production preflight (`scripts/release-check.mjs`): version, upload key, live Firebase/Photon config in `.env.local`, `google-services.json`, no live AdMob IDs in code (ECONOMY.md §11.7), typecheck + tests |
| `npm run android:release` | `release:check`, then `android:aab` → `android/app/build/outputs/bundle/release/app-release.aab` |
| `npm run android:assets` | Regenerates the launcher icon from `assets/icon-{only,foreground,background}.png` (made by `python3 designs/app_icon_v5/make_icon.py --install`, which also writes the web favicon) and the splash from `assets/splash.png` (made by `scripts/make-native-assets.mjs`) |
| `npm run android:open` | Opens the project in Android Studio |

- Fills any landscape screen from 4:3 to 2.6:1 (past that, thin bars; `index.html` caps the game
  box): the 1920×1080 layout stays centred, backgrounds and the tab bar run to the real edges, and
  the header, tab bar and match HUD hug all four edges and follow a resize (`pinToEdge` / `onEdgesChange` in
  `src/ui/view.ts`). Upright screens of any size get a "turn sideways" message.
- Landscape only, immersive fullscreen; the Android back button closes a popup → pauses a match →
  goes HOME → leaves the app (`src/native/`).
- Firebase comes from `.env.local` at build time (none → local mode). Google sign-in uses the
  native account picker (`@capacitor-firebase/authentication`, `android/app/google-services.json`);
  a Play release also needs the upload and Play App Signing SHA-1s registered (see
  `docs/ONLINE_AND_ACCOUNTS.md` §6).
- Online and friendly duels go through Photon when `VITE_PHOTON_APP_ID` is set at build time
  (without it they play the bot / are disabled: the WebView has no SharedWorker for the local hub).
- **Version:** `package.json` `version` is the only source. Gradle derives `versionName` from it and
  `versionCode` = MAJOR×10000 + MINOR×100 + PATCH (1.0.0 → 10000); Settings shows it too. Bump it
  before every Play upload.
- **Crash reporting + analytics:** Firebase Crashlytics and Analytics (`@capacitor-firebase/*`,
  `src/native/telemetry.ts`, events mapped in `src/native/events.ts`), Android app only; the web
  build sends nothing.
- **Release checklist, store listing and Data safety answers:** `Documentation/PLAY_STORE_RELEASE.md`.
- **Release signing:** create your upload key once (keep it out of the repo):
  `keytool -genkeypair -v -keystore ~/upload-keystores/stick-archer-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`,
  then write `android/keystore.properties` (git-ignored, blocked by the pre-commit hook):
  `storeFile=/Users/you/upload-keystores/stick-archer-upload.jks`, `storePassword=…`,
  `keyAlias=upload`, `keyPassword=…`.

## Not built yet

iOS, gem purchases/ads, tours 5–8, and art for 5 archers. Online duels over Photon are checked
between browsers and the Android emulator, not yet on two real phones. Not yet tested on a real phone (the Android
build is checked on the Pixel 9 emulator).
