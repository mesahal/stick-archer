# Google Play release — checklist, listing and forms

> What it takes to ship Stick Archer on Google Play, in order, plus text to paste into the Play
> Console. Feature status lives in [PROJECT_DOCUMENTATION.md §3](PROJECT_DOCUMENTATION.md#3-implementation-status-matrix);
> commands in [`phaser-game/README.md`](../phaser-game/README.md#android-app-capacitor).
> Drafted 2026-11-28. Re-check every answer against the build you actually upload.

Public pages (repo `site/`, Firebase Hosting, `firebase deploy --only hosting`):

| Page | URL |
|---|---|
| Home / support | https://stick-archer-ea654.web.app |
| Privacy policy | https://stick-archer-ea654.web.app/privacy |
| Terms of service | https://stick-archer-ea654.web.app/terms |
| Delete account (web) | https://stick-archer-ea654.web.app/delete-account |

Contact email everywhere: **mdsahalofficial@gmail.com**.

---

## 1. Checklist

**Owner** = needs your accounts, passwords or money. **Repo** = already done in code.

| # | Step | Who | State |
|---|---|---|---|
| 1 | Commit the current work on `main` | Owner (ask Claude) | ⬜ |
| 2 | Deploy: `firebase deploy --only hosting,functions` (legal pages + `onAccountDeleted` cleanup). Check the four URLs above open | Claude | ✅ 2026-11-28: deployed (hosting + `onAccountDeleted` only); pages answer 200, a throwaway guest's presence was cleaned up 5 s after deletion |
| 3 | Firebase console → Project settings → Integrations: make sure **Google Analytics** is enabled for `stick-archer-ea654`, otherwise Analytics events go nowhere. Then Crashlytics → open the dashboard once | Owner | ⬜ |
| 4 | Create the upload key and `phaser-game/android/keystore.properties` (README → Android app). Back the `.jks` file and its passwords up somewhere safe; losing them means asking Google for a key reset | Owner | ⬜ |
| 5 | Play Console: pay the one-time $25, verify identity, create the app "Stick Archer" (game, free) | Owner | ✅ 2026-11-29: created (`com.mdsahal.stickarcher`) |
| 6 | Bump `phaser-game/package.json` `version` (1.0.0 for the first upload; higher every upload), then `npm run android:release` → `android/app/build/outputs/bundle/release/app-release.aab` | Owner (key needed) | ⬜ — preflight script built |
| 7 | Upload the AAB to **Internal testing**; accept Play App Signing | Owner | ⬜ |
| 8 | Play Console → App integrity: copy the **app signing** and **upload** SHA-1s into Firebase → Android app → SHA fingerprints, download `google-services.json` again into `phaser-game/android/app/`, rebuild. Without this, Google sign-in fails in store installs Also: App integrity → **Play Integrity API** → link the Google Cloud project `stick-archer-ea654` and enable the Play Integrity API there, so `integrity/{uid}` starts logging `ok`; switch `config/anticheat.integrity` to `enforce` only after closed-test installs show `ok` | Owner | ⬜ |
| 9 | Fill in App content (§3–§6 below) and the store listing (§2) | Owner, text drafted here | 🟡 2026-11-29: saved in Play Console — privacy policy, sign-in details (no restriction), ads (no), target audience 13+, government/financial/health (none), advertising ID (yes, analytics), app-level trader status (yes) + Terms URL, Data safety, category Action, contact email + website, listing text (draft). **Still to do:** content rating (owner must accept IARC terms), listing graphics (icon, feature graphic, screenshots), redeploy `site/` for the advertising-ID line in the privacy policy |
| 10 | **Closed testing**: new personal developer accounts must run a closed test with at least 12 testers opted in for 14 days in a row before applying for production. The game has no ads, so the ad-ban risk from last time can't happen; keep ECONOMY.md §11.7 in mind when ads are added | Owner | ⬜ |
| 11 | Hand-test on two real phones over mobile data: tapping, aiming, an online duel, Google sign-in, Delete account | Owner | ⬜ |
| 12 | Apply for production; roll out to a few countries first, watch Crashlytics | Owner | ⬜ |

Before step 12 it's also worth setting a **Firebase budget alert** (Google Cloud → Billing →
Budgets) and checking the **Photon plan**: the free plan allows 20 players online at once; when
it's full, players get a bot match (ONLINE_AND_ACCOUNTS.md M5).

Search Play for other apps called "Stick Archer" before you publish. If the name is already
well known, pick a subtitle or a different name so the listing isn't refused as confusing.

---

## 2. Store listing (draft)

**App name** (30 max): `Stick Archer`

**Short description** (80 max, 71 used):
> Hold, draw, release! 1v1 archery duels: read the wind from your arrows.

**Full description:**

> Draw your bow and outshoot your rival in fast 1v1 archery duels.
>
> The bow sways on its own. Hold to draw, release to fire, and time your shot. Wind and gravity
> change every round and are never shown: read them from your arrows' flight and adjust. A
> headshot always kills, whatever your opponent's power. First to 5 kills wins the match.
>
> ⚔ ONLINE DUELS — find an opponent in seconds and climb through the tours.
> 🎯 PRACTICE — train against the computer on Easy, Normal or Hard.
> 🏹 7 ARCHERS — collect cards, unlock archers and upgrade their power.
> 🎁 CHESTS — win chests in matches and open them for coins, gems and cards. Chest odds are shown in the game.
> 🏆 GOALS — daily and weekly challenges, achievements and a weekly world leaderboard.
> 👥 FRIENDS — add friends by code, send gifts and challenge them to private duels.
> ☁ CLOUD SAVE — link Google to keep your progress on a new phone.
>
> Chests come only from playing, and there are no ads. Play as a guest straight away.

Change the last line's "no ads" when ads ship.

**Category:** Game → Action (or Casual). **Tags:** Archery, Duel, PvP, Multiplayer.
**Contact:** mdsahalofficial@gmail.com, website https://stick-archer-ea654.web.app.
**Privacy policy URL:** https://stick-archer-ea654.web.app/privacy

**Graphics still needed:** 512×512 icon (`phaser-game/public/assets/icons/app_icon.png` scaled),
1024×500 feature graphic, 2–8 phone screenshots in landscape (HOME, a duel mid-shot, Archers,
Result, Goals leaderboard). Use real game screens; don't add claims the game doesn't have.

---

## 3. Data safety form

Matches the privacy policy and the code as of 2026-11-28 (`src/native/telemetry.ts`,
`src/account/`, `functions/src/index.ts`). Update all three together.

- **Does your app collect or share user data?** Yes.
- **Is all user data encrypted in transit?** Yes (Firebase and Photon use TLS).
- **Do you provide a way for users to request deletion?** Yes — in the app (Settings → Delete
  account) and https://stick-archer-ea654.web.app/delete-account.
- **Shared with third parties?** No. Firebase (Google) and Photon process data for us as service
  providers, which Play doesn't count as sharing.

| Data type (Play's names) | Collected | Required? | Purposes |
|---|---|---|---|
| Personal info → **Name** (player name; Google name if linked) | Yes | Optional | App functionality, Account management |
| Personal info → **Email address** (only when Google is linked) | Yes | Optional | Account management |
| Personal info → **User IDs** (player ID) | Yes | Required | App functionality, Account management, Fraud prevention, Analytics |
| Personal info → **Other info** (Google profile photo, chosen country) | Yes | Optional | App functionality |
| App activity → **App interactions** (analytics events) | Yes | Required | Analytics |
| App activity → **Other actions** (game progress, matches, friends, gifts) | Yes | Required | App functionality, Fraud prevention |
| App info and performance → **Crash logs** | Yes | Required | Analytics (stability) |
| App info and performance → **Diagnostics** (non-fatal script errors) | Yes | Required | Analytics (stability) |
| Device or other IDs (game device ID, Firebase app-instance ID, Android advertising ID — collected by Firebase Analytics, which adds the `AD_ID` permission) | Yes | Required | App functionality, Fraud prevention, Analytics |

Not collected: location, contacts, photos/files, messages, audio, health, financial info, web
history. The country is picked by the player, not read from the device's location.

When ads are added: AdMob collects device IDs and app interactions and **shares** them for
advertising — the form, the privacy policy and the content rating's "contains ads" all change.

---

## 4. Content rating (IARC questionnaire)

Category: **Game**. Suggested answers (the questionnaire wording changes; answer what's true):

- **Violence:** yes — human-looking archers shoot each other with arrows; a killed archer falls over (ragdoll).
  Stylised, no blood or gore, no dismemberment.
- Fear, sexuality, language, controlled substances, crude humour: no.
- **Gambling:** no real-money gambling, no simulated gambling. Chests are earned by playing and
  can't be bought (ECONOMY.md §11.6).
- **Users can interact:** yes — online duels, friends by code and gifts. No chat, no
  user-written text other than the player name.
- **Shares the user's location:** no.
- **Digital purchases:** no (yet).

Expect roughly 12+ / PEGI 12 / Teen. Answer again when purchases or ads are added.

---

## 5. Target audience and content

- **Target age:** 13–15, 16–17, 18+. Not 12 and under, so the app stays out of the Families
  program (ECONOMY.md §17).
- **Could the app unintentionally appeal to children?** No: no child-targeted characters or
  themes. If Play asks, the store graphics shouldn't show cartoonish child-like art.
- **Ads:** No, the app doesn't contain ads (change this when AdMob ships).
- **App access:** all features work without login (guest); Google sign-in is optional. No
  test credentials needed.
- **Government app, financial features, health:** No.

---

## 6. After launch

- Watch Crashlytics (crash-free users) and Analytics retention (targets: ECONOMY.md §15).
- Every update: bump `version` in `phaser-game/package.json`, `npm run android:release`, upload.
- If you change what data the game collects, update `site/privacy.html` **and** §3 above before
  uploading the build.
