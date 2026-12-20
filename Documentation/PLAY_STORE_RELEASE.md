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
| 8 | Play Console → App integrity: copy the **app signing** and **upload** SHA-1s into Firebase → Android app → SHA fingerprints, download `google-services.json` again into `phaser-game/android/app/`, rebuild. Without this, Google sign-in fails in store installs Also: App integrity → **Play Integrity API** → link the Google Cloud project `stick-archer-ea654` and enable the Play Integrity API there, so `integrity/{uid}` starts logging `ok`; switch `config/anticheat.integrity` to `enforce` only after closed-test installs show `ok` | Owner | 🟡 2026-11-30: app signing SHA-1 `72:33:83:…:70:C0` and upload SHA-1 `2C:B8:CA:…:C4:C0` added to Firebase, `google-services.json` refreshed; Google sign-in checked on an Android emulator 2026-11-30. 1.0.3 built (adds the B20 forfeit fix) — upload 1.0.3, skip 1.0.2. Play Integrity API link still to do |
| 9 | Fill in App content (§3–§6 below) and the store listing (§2) | Owner, text drafted here | 🟡 2026-11-29: saved in Play Console — privacy policy, sign-in details (no restriction), **ads (yes)**, target audience 13+, government/financial/health (none), advertising ID (yes: analytics, advertising, fraud prevention), app-level trader status (yes) + Terms URL, Data safety (covers AdMob + Play purchases, §3), content rating (resubmitted with in-game purchases, §4), category Action, contact email + website, listing text (draft). `site/` privacy policy + terms cover AdMob and purchases, deployed 2026-11-29. Store listing saved 2026-11-30 with graphics from `store-graphics/` (icon, feature graphic, 4 screenshots; all labelled AI-generated in the AI asset declaration). Changes wait in Publishing overview to be sent for review. |
| 10 | **Closed testing** (🟡 1.0.1 live on Alpha 2026-11-30, list "Family & Friends" 15 people, 0 opted in yet): new personal developer accounts must run a closed test with at least 12 testers opted in for 14 days in a row before applying for production. The current build has no ad code yet. When AdMob ships, ECONOMY.md §11.7 is mandatory (server `ads_live` off, tester allow-list, test devices) — testers must never see live ads | Owner | ⬜ |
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
> 🏆 RANK — a weekly world leaderboard and achievements.
> 👥 FRIENDS — add friends by code, send gifts and challenge them to private duels.
> ☁ CLOUD SAVE — link Google to keep your progress on a new phone.
>
> Chests come only from playing and are never sold. Play as a guest straight away.

**Category:** Game → Action (or Casual). **Tags:** Archery, Duel, PvP, Multiplayer.
**Contact:** mdsahalofficial@gmail.com, website https://stick-archer-ea654.web.app.
**Privacy policy URL:** https://stick-archer-ea654.web.app/privacy

**Graphics (done 2026-11-30, in `store-graphics/`, labelled AI-generated):** 512×512 icon (`phaser-game/public/assets/icons/app_icon.png` scaled),
1024×500 feature graphic, 2–8 phone screenshots in landscape (HOME, a duel mid-shot, Archers,
Result, Rank leaderboard). Use real game screens; don't add claims the game doesn't have.

---

## 3. Data safety form

Matches the privacy policy and the code as of 2026-11-28 (`src/native/telemetry.ts`,
`src/account/`, `functions/src/index.ts`). Update all three together.

- **Does your app collect or share user data?** Yes.
- **Is all user data encrypted in transit?** Yes (Firebase and Photon use TLS).
- **Do you provide a way for users to request deletion?** Yes — in the app (Settings → Delete
  account) and https://stick-archer-ea654.web.app/delete-account.
- **Shared with third parties?** Yes — AdMob shares the ad data marked *shared* below with Google
  for advertising (source: AdMob's Play data disclosure page, SDK 25.5.0). Firebase and Photon
  process data for us as service providers, which Play doesn't count as sharing. Card and wallet
  details stay with Google Play and aren't declared.

| Data type (Play's names) | Collected | Required? | Purposes |
|---|---|---|---|
| Personal info → **Name** (player name; Google name if linked) | Yes | Optional | App functionality, Account management |
| Personal info → **Email address** (only when Google is linked) | Yes | Optional | Account management |
| Personal info → **User IDs** (player ID) | Yes | Required | App functionality, Account management, Fraud prevention, Analytics |
| Personal info → **Other info** (Google profile photo, chosen country) | Yes | Optional | App functionality |
| App activity → **App interactions** (analytics events; AdMob ad views and taps) | Yes, **shared** (AdMob) | Required | Analytics, Advertising, Fraud prevention |
| App activity → **Other actions** (game progress, matches, friends, gifts) | Yes | Required | App functionality, Fraud prevention |
| App info and performance → **Crash logs** | Yes, **shared** (AdMob) | Required | Analytics, Advertising, Fraud prevention |
| App info and performance → **Diagnostics** (non-fatal script errors; AdMob performance data) | Yes, **shared** (AdMob) | Required | Analytics, Advertising, Fraud prevention |
| Device or other IDs (game device ID, Firebase app-instance ID, Android advertising ID — collected by Firebase Analytics and AdMob) | Yes, **shared** (AdMob) | Required | App functionality, Analytics, Advertising, Fraud prevention |
| Location → **Approximate location** (AdMob estimates it from the IP address) | Yes, **shared** (AdMob) | Required | Analytics, Advertising, Fraud prevention |
| Financial info → **Purchase history** (Play order ID, purchase token, item) | Yes | Optional | App functionality, Analytics, Fraud prevention |

Not collected: precise location, contacts, photos/files, messages, audio, health, financial info, web
history. The country is picked by the player, not read from the device's location.

Saved in Play Console 2026-11-29 ahead of the ads and Play Billing code, so the form already
covers them. Advertising ID declaration: Analytics, Advertising, Fraud prevention.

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
- **Digital purchases:** yes — gems and fixed bundles through Google Play. Chests are never sold.

Also true: birds can be shot (violence against real-world animals, rarely, from a distance); no block,
report or chat features. Result 2026-11-29: IARC 7+, PEGI 7, ESRB E10+, ClassInd 14+. Answer again
if chat, trading or anything sold for random contents is added.

---

## 5. Target audience and content

- **Target age:** 13–15, 16–17, 18+. Not 12 and under, so the app stays out of the Families
  program (ECONOMY.md §17).
- **Could the app unintentionally appeal to children?** No: no child-targeted characters or
  themes. If Play asks, the store graphics shouldn't show cartoonish child-like art.
- **Ads:** Yes (saved 2026-11-29). Store shows "Contains ads".
- **App access:** all features work without login (guest); Google sign-in is optional. No
  test credentials needed.
- **Government app, financial features, health:** No.

---

## 5b. Computer-controlled opponents (before release)

Matches can include computer-controlled opponents (bots shown like players, owner decision 2026-11-28, profiles
added 2026-12-13). Say so in the store listing and in `site/privacy.html` / `site/terms.html` (one plain sentence),
and enable Cloud Tasks for the challenge delay (ONLINE_AND_ACCOUNTS.md §2.1). Owner step, not done.

## 5c. Release notes (what's new, per upload)

Paste into the Play Console "Release notes" box (max 500 characters per language).

**1.3.2** (versionCode 10302) — built 2026-12-21: 1.3.1 plus bots that aim for the head and a harder top of the skill scale (set by hand-play, DECISIONS). **Upload 1.3.2; skip 1.3.0 and 1.3.1.**

**1.3.1** (versionCode 10301) — built 2026-12-20 after 1.3.0 (same notes plus bots that range from beginners to very hard; the strength table is in the app, so 1.3.0 does not have it). **Upload 1.3.1, not 1.3.0.** The paragraph below was written for 1.3.0:

**1.3.0** (versionCode 10300) — built 2026-12-20, signed AAB at `phaser-game/android/app/build/outputs/bundle/release/app-release.aab` (35 MB), **not uploaded yet**. Replaces 1.2.0, which was never uploaded; upload 1.3.0 only. Adds everything on `main` since 1.2.0: Sit (duck), add friend after a match, friendlier bot friends, and a friend duel against a server bot that waits like a human friend instead of starting at once. Online protocol `sa-5`.

```text
<en-US>
New: duck under arrows with Sit (hold the left side of the screen), add a friend right after a match, and friends can now challenge you and send daily gifts.
Every archer has a signature ability, and wind shows on the pennant and drifting leaves.
Online play needs this update: older versions can no longer match with it.
</en-US>
```

**1.2.0** (versionCode 10200) — drafted 2026-12-16, not uploaded yet:

```text
<en-US>
New: every archer now has a signature ability. Deal damage to fill your ring, tap it, and your next shot is special — Steady Aim, Hawk Eye, Heavy Arrow or Split Shot, by rarity.
Look and feel: arrows stay stuck in archers, defeated archers fall, and headshots and match-winning hits get a slow-motion close-up. A pennant and drifting leaves show the wind (Settings → Wind cues).
Online play needs this update: older versions can no longer match with it.
</en-US>
```

Owner-only text (not for the store): builds before 1.2.0 speak online protocol `sa-3`; 1.2.0 as prepared on 2026-12-16 spoke `sa-4`, and `main` now speaks `sa-5` (Sit, 2026-12-19). If an `sa-4` build already reached testers, ship the next build with a new version number. Builds on different protocols never
meet in matchmaking, so a player on an old build searches until the bot fallback and sees only bots. Roll the update
out to testers first and tell them to update before playing each other.

---

## 6. After launch

- Watch Crashlytics (crash-free users) and Analytics retention (targets: ECONOMY.md §15).
- Every update: bump `version` in `phaser-game/package.json`, `npm run android:release`, upload.
- If you change what data the game collects, update `site/privacy.html` **and** §3 above before
  uploading the build.


## 7. Play Billing setup (owner steps; none done yet)

Code is built (spec: `docs/superpowers/specs/2026-12-07-play-billing-design.md`). Nothing below has
been done, and no real purchase has been made.

| # | Step | Who | Done |
|---|---|---|---|
| B1 | Google Cloud (`stick-archer-ea654`): enable the **Google Play Android Developer API** | Owner | ⬜ |
| B2 | Play Console → Setup → API access: link a service account; grant **View financial data** and **Manage orders and subscriptions** for this app. Do not reuse the Word Detective key | Owner | ⬜ |
| B3 | `firebase functions:secrets:set GOOGLE_PLAY_SERVICE_ACCOUNT` with that account's JSON key (never commit it) | Owner | ⬜ |
| B4 | Deploy `eco` and `voidedPurchasesSweep` (`firebase deploy --only functions`). The secret must exist first | Owner (Claude can run it on request) | ⬜ |
| B5 | Play Console → Monetize → In-app products: create and **activate** `gems_200` ($0.99), `gems_600` ($2.99), `gems_1400` ($5.99), `gems_3000` ($11.99), `gems_8000` ($29.99), `gems_20000` ($59.99) (consumable) and `starter_bundle` ($2.99, non-consumable: 720 gems + 50,000 coins + 50 cards for a Rare archer). The ids changed on 2026-12-14 (they were `gems_80` … `gems_6500`); the app and server only accept the new ones. Titles and descriptions list the exact contents; regional pricing covers BDT | Owner | ⬜ |
| B6 | Add yourself under Setup → License testing; upload a signed AAB to a testing track; install from the Play link | Owner | ⬜ |
| B7 | Run QA_TEST_PLAN S-15…S-18: one purchase of each kind, a restore, and one refund from Play Console | Owner | ⬜ |
| B8 | `firebase deploy --only hosting` so the privacy-policy refund line (`site/privacy.html`) goes live; the Data safety "Purchase history" answer is already saved (§3) | Owner | ⬜ |

## 8. Rewarded ads setup (owner steps; none done yet)

Code is built (spec: `docs/superpowers/specs/2026-12-07-rewarded-ads-design.md`). Nothing below has
been done, and no real ad has been shown. Ads stay on Google's **test** ads until step A7.

| # | Step | Who | Done |
|---|---|---|---|
| A1 | Create the AdMob app (Android, `com.mdsahal.stickarcher`) and one **rewarded** ad unit | Owner | ⬜ |
| A2 | Put the AdMob **app id** in `phaser-game/android/app/src/main/res/values/strings.xml` (`admob_app_id`, now Google's sample id) and the ad unit id in `phaser-game/.env.production` as `VITE_ADMOB_REWARDED_UNIT` (never commit the unit id if the repo is public) | Owner | ⬜ |
| A3 | Enable **server-side verification** on the ad unit; callback URL = the deployed `adReward` function's URL | Owner | ⬜ |
| A4 | AdMob → Blocking controls: block the sensitive categories (gambling and betting, alcohol, dating, sexual or suggestive, interest-based lending, crypto and trading), ECONOMY.md §11.6 rule 5 | Owner | ⬜ |
| A5 | Register every tester phone as an AdMob **test device**; create the Firestore doc `config/ads` = `{ live: false, testUids: [<tester uids>], testDevices: [<advertising ids>] }` | Owner | ⬜ |
| A6 | Deploy: `firebase deploy --only functions:eco,functions:adReward`. Optionally add a Firestore TTL policy on `adEarned.expireAt` | Owner (Claude can run it on request) | ⬜ |
| A7 | On a tester phone check the "Test Ad" label and that each reward arrives once (QA_TEST_PLAN S-20…S-27); check the AdMob dashboard shows no live impressions. Switch `config/ads.live` on **only at the production rollout** (ECONOMY.md §11.7) | Owner | ⬜ |
| A8 | If AdMob changes what the Data safety form must declare (advertising ID, ad interactions), update it (§3) and the privacy policy | Owner | ⬜ |
