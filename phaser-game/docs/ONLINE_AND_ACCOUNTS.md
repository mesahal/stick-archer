# Accounts, cloud save and online duels — design

Status: **built 2026-11-27; Photon adapter + Photon login check built 2026-11-28** (status of the
live Photon run: `Documentation/PROJECT_DOCUMENTATION.md` §3). Live Firebase project
**`stick-archer-ea654`** (asia-south1) deployed 2026-11-28. Owner choices:
Firebase (accounts + cloud save) + Photon (matches); guest + Google sign-in; disguised bot after
a random 8–28 s (usually 10–14 s) with no opponent.

| Part | Code | Tests |
|---|---|---|
| Room server stand-in (Photon semantics) | `src/net/hub.ts`, `hubClient.ts`, `hubWorker.ts` | `net.test.ts` (9) |
| Photon Realtime client (region `in`, Chennai) | `src/net/photonClient.ts`, `photonSdk.ts`, `factory.ts` | `photonClient.test.ts` (16, fake SDK); live runs (§4) |
| Photon login check (Custom Authentication) | `functions/src/photonAuth.ts` (`photonAuth` HTTPS function) | `functions/test/photonAuth.test.ts` (4) |
| Match referee + edge cases | `src/net/match.ts`, `protocol.ts` | `match.test.ts` (22) |
| Online game screen, matchmaking, result/rematch | `src/scenes/GameScene.ts`, `MatchmakingScene.ts`, `ResultScene.ts` | two-tab runs (below) |
| Cloud save merge | `src/account/merge.ts` | `merge.test.ts` (8) |
| Account flow (guest, Google link, conflict, sign out, delete, retry) | `src/account/account.ts`, `firebaseBackend.ts`, `nativeGoogle.ts` (Android picker) | `account.test.ts` (8, fake backend) |
| Firestore rules | `firestore.rules` | emulator tests; deployed to `stick-archer-ea654` and spot-checked live 2026-11-28 |

---

## 1. Accounts and cloud save (Firebase)

**Sign-in flow**
1. First launch → Firebase **anonymous** sign-in. The player gets a permanent ID immediately and
   never sees a login wall.
2. Settings → **"Sign in with Google"** *links* Google to that same account, so guest progress
   carries over. On Android this uses the native Google sheet (Capacitor Firebase plugin); on web a
   popup.
3. Same Google account on a second device → signs straight into the existing account, and that
   device **takes the account over: one device per account, newest wins** (2026-11-28, owner
   decision). Each install has a device id (`localUid`); signing in / launching sends
   `claimDevice`, the `eco` function stores it in `economy/{uid}.device` and mirrors it to
   `devices/{uid}`. The old device listens to that doc and switches to the **Kicked** screen
   ("Playing on another device" + PLAY HERE, which claims it back). A match running there ends
   as left: a loss with no rewards. The server refuses every other call from a replaced device
   (`otherDevice: true`) and counts its match reports as abandons; a plain reconnect only
   reloads, so two devices never steal it back and forth. Accounts no device has claimed yet
   (older builds) play anywhere. At launch other calls race the claim, so only an answer to a call
   sent after this device's latest claim finished can mark it replaced (`remote.ts`, QA B12) —
   before 2026-11-29 the newest device could itself land on "Playing on another device".
4. Signed in with Google, the header's square profile tile shows the Google account photo
   (`AccountState.photoURL`, read from the Google provider entry when a linked guest has none at
   the top level). It is display-only: never saved to our database, and guests or a photo that
   fails to load (no CORS) show the archer's portrait instead.

**Save data** (built 2026-11-28, verified on the Firebase emulator):

- **Cloud save** — `profiles/{uid}` holds **preferences only**: `difficulty, displayName, country
  (optional, '' or an ISO code), prefsAt, updatedAt`. Synced after a preference changes; the newer change wins (`src/account/merge.ts`).
- **Economy** — `economy/{uid}` holds every balance and all progress (coins, gems, XP, archers,
  chests, deals, challenges, achievements). Only the `eco` Cloud Function writes it
  (`functions/src/index.ts`, rules in `firestore.rules`); clients can read and delete their own.
  Details: [ECONOMY.md](ECONOMY.md) §13.2.
- On the device, `src/economy/remote.ts` keeps the same synchronous API for the screens:
  deterministic actions (upgrade, unlock, claim…) apply at once and the server confirms — a
  refusal rolls back and shows a toast; a call that never reaches the server (the connection
  had just dropped) rolls back every prediction still waiting and shows "No connection" once
  (QA B15, 2026-11-29); rolls (match rewards, chest opens, challenge swaps) wait
  for the server. localStorage is only a cache of the server's state.
- **Offline while signed in:** only practice is possible; its result queues (max 20) and counts
  only in the win/loss record on reconnect — offline matches pay nothing (anti-cheat). Spending
  shows "No connection". Reconnect happens on the browser's `online` event, or on the next action
  (at most every 5 s) — including starting a match: after a failed call `startMatch` /
  `startBotMatch` try the server again first instead of playing unticketed (before 2026-11-28 one
  timeout made every later match pay nothing). The first call that succeeds after a failure also
  sends the queued matches (a timeout fires no `online` event).
- **Anti-cheat:** every match needs a server ticket and a realistic length (20 s); online results
  pay only when both players' reports agree; archer levels **and the equipped bow and arrow**
  (ECONOMY.md §4.6, since 2026-11-30) in a duel come from server-signed loadouts; a missing or
  forged token means level 1 and Starter gear. The host's speed check allows each seat its bow's
  top speed (`18.05 × speed ×`). A public online duel uses up 1 of each equipped item when it
  registers (`startMatch`); a friendly one doesn't. Details: [ECONOMY.md](ECONOMY.md) §7, §13.2, §13.4.
- **Anti-cheat v2 (2026-11-29):** `config/anticheat` (owner-edited in the Firebase console:
  `integrity` off / log / enforce, `detect` log / enforce, `pairLimit`), `flags/{uid}` (cheat flags;
  delete one to clear it) and `integrity/{uid}` (ok / fail / missing counts and the last reason) —
  all eco-function only. The Android app gets a Standard Play Integrity token per match start
  (`IntegrityPlugin.java`, `src/native/integrity.ts`); web and non-Play builds send none.
- Timers and rolls use the server's clock and randomness, so changing the phone's date or the
  local save does nothing.
- Signing in starts from the server's state: progress made locally before accounts existed is
  not uploaded (owner decision).
- **Keep this device's progress** (A1 conflict): the guest asks the server for a one-time 5-minute
  ticket (`transferOut`), signs in to the Google account, which redeems it (`transferIn`) — the
  guest's economy replaces the account's.
- Without a Firebase config the economy runs on the local save, as before.

**Required by Google Play:** in-app **Delete account** (Settings) that removes the cloud save and
the login, plus a web page with the same option — `site/delete-account.html`
(https://stick-archer-ea654.web.app/delete-account): delete in the app, or email
mdsahalofficial@gmail.com and the owner deletes the user in the Firebase console (Authentication →
user → Delete), which runs the same cleanup.

**Cleanup on deletion** (`onAccountDeleted` in `functions/src/index.ts`, a v1 Auth `onDelete`
trigger in asia-south1, 2026-11-28): whenever a Firebase Auth user is deleted, from anywhere, the
server removes `profiles`, `economy`, `devices`, `presence` and `social` for that uid, takes the uid
out of every friend's `friends` / `requestsIn` / `requestsOut` and gift `inbox`, deletes their
friend `codes/` entry, their `invites` (sent or received) and their row in every weekly
leaderboard. `matches/` records (two uids, scores, winner and payouts) are kept for fair-play checks and left as they are: with the account gone the random uid names no one, and rewriting the uid would break the per-opponent pair counts. They expire on their own after 90 days (§1.z). Emulator
test: "deleting an account removes its friend links, presence, invites and board rows". Deployed
2026-11-28 (`firebase deploy --project prod --only functions:onAccountDeleted`); live check: a
throwaway guest's presence doc was gone 5 s after deleting the account.

**Friends and friendly duels** (built 2026-11-28, signed in only — [ECONOMY.md](ECONOMY.md) §10):
the FRIENDS tab, live through Firestore listeners on `social/{uid}` (requests, gifts) and
`invites` (challenges). A challenge accepted within 60 s opens `Matchmaking` in private mode:
both players join the room `${PROTOCOL_VERSION}:p:<inviteId>` with `joinRandomOrCreate`, so no
stranger can match into it and no bot steps in; after that it is an ordinary online duel
(rematch, reconnect) whose result is reported as mode `friend`. Each `?profile=` slot has its
own Firebase sign-in, so two tabs can befriend and challenge each other on the emulator.

---

### 1.x Purchases (Google Play Billing, built 2026-12-07)

- **Ledger:** `purchases/{sha256(purchaseToken)}` (server-only; the rules deny clients). Fields:
  `uid`, `productId`, `token`, `grant {gems, coins, cards}`, `archerId`, `createdAt`, `voidedAt`,
  `taken`. One token, one credit; a token already used by another uid is refused. Deleting an
  account sets `uid: 'deleted'` on its rows but keeps them, so a token can never be redeemed again.
- **`redeemPurchase`** (inside `eco`): the function asks the Play Developer API
  (`purchases.products.get`) for the purchase, requires `purchaseState` 0 and an
  `obfuscatedExternalAccountId` equal to `accountHash(uid)` (a SHA-256 of the uid, 32 hex chars; the
  app sets it as the account id and tells the plugin not to hash it again,
  `store.obfuscator = 'disabled'`). Then one Firestore transaction writes the ledger doc and the
  economy snapshot; afterwards the server consumes a consumable (best-effort; the Starter Bundle is
  acknowledged by the app). A replay returns `alreadyProcessed`.
- **Secret:** `GOOGLE_PLAY_SERVICE_ACCOUNT` (service-account JSON). **It must exist before `eco` is
  deployed**, because `eco` declares it. In the emulator (`FUNCTIONS_EMULATOR`), tokens
  `test-<accountHash>-<n>` pass a built-in fake, so the path is testable without Google.
- **`voidedPurchasesSweep`** (every 6 h, `asia-south1`): reads `purchases.voidedpurchases` since
  `config/billing.lastSweepAt` minus a 2-day overlap (Google keeps ~30 days), and for each matched,
  not-yet-voided ledger row subtracts its gems (balance may go negative), coins and cards (floor 0),
  raises `eco.refunds.gems` for the player's one-time notice, and sets `voidedAt`.
- **Client:** `src/native/billing.ts` is the only file that imports `capacitor-plugin-cdv-purchase`
  (Google Play Billing 8.3); it is loaded lazily after sign-in, only on Android.

### 1.y Rewarded ads (AdMob server-side verification, built 2026-12-07)

- **Flow:** `requestAdTicket {placement, ref}` (inside `eco`) checks the daily caps and what the
  placement needs, opens one ticket per placement in `eco.ads.open`, and answers with the ticket id and
  `live` / `testDevices` from `config/ads`. The app shows the ad with the ticket id as AdMob's custom
  data and `accountHash(uid)` as the user id. When the ad finishes, AdMob calls the HTTPS function
  `adReward`; `grantAdReward {placement, ticketId}` then pays once and counts it.
- **`adReward`** (GET, `asia-south1`): checks Google's ECDSA signature over the query (keys from
  `gstatic.com/admob/reward/verifier-keys.json`, cached a day, refetched once for an unknown key id),
  refuses a callback older than 15 minutes, and creates `adEarned/{ticketId}` (`accountHash`,
  `earnedAt`, `expireAt`) once. It never touches a balance.
- **`grantAdReward`:** pays only if `adEarned/{ticketId}` exists, belongs to the caller's
  `accountHash` and is unexpired; otherwise it answers `pending` and changes nothing, and the app polls
  for about 10 s. The same transaction deletes the `adEarned` doc, so a replay pays nothing.
- **`swap` placement (2026-12-07):** `ref` is the daily challenge's id. The offer needs the free swap
  used first and a swappable challenge; `grantAdReward` then replaces that challenge on the server
  (the client never picks the new one). Pays no coins or gems. Related actions: `rerollChallenge`
  (the free swap) and `openChallengePack` (a random, server-run action) — ECONOMY.md §9.3.
- **`ladder` placement (2026-12-07):** the Free Rewards popup. `ref` is the row number `"1"` to `"4"`;
  the offer allows only the next row of the current 12-hour window (`eco.ads.ladder`: `windowStart`,
  `step`), and the window is not reset by a new UTC day. Rows 1 and 2 pay coins (× tour), row 4 pays
  gems, and row 3 makes the server roll and pay one Silver chest and return it as `contents` in the
  `grantAdReward` reply (the app shows it in the chest reveal). Ladder ads are outside the 6-ad daily
  total (own cap 8). `claim2x` and `bonusgems` no longer exist, and `claimTimedChest` accepts only
  `hourly` (the 12-hour chest was removed).
- **Retry:** asking again for the same thing returns the open ticket (`reused`), so an ad whose callback
  was slow is paid instead of lost. Tickets expire after 10 minutes.
- **Collections:** `adEarned/*` and `config/ads` are server-only (the rules deny clients). Optional: a
  Firestore TTL policy on `adEarned.expireAt` clears tickets that were never collected.
- **Client:** `src/native/ads.ts` is the only file that imports `@capacitor-community/admob` (pinned
  to 8.5.1: 9.x needs Capacitor 9); it is loaded lazily and only runs on Android. In dev,
  `?fakeads=1` lets the local engine stand in for the server and the ad network, for trying the buttons
  in a browser.

### 1.z Admin panel (built 2026-12-13; status in PROJECT_DOCUMENTATION.md §3)

A private web page, `site/admin.html` (served at `/admin`, `noindex`, no caching), for the owner. The page
is only a UI: every action goes through the `admin` callable (`functions/src/admin.ts`), which does the
checking, so a public page is safe. Spec: `docs/superpowers/specs/2026-12-13-admin-panel-design.md`.

- **Who:** a Google sign-in whose token has the custom claim `admin: true`. Give or remove it with
  `node scripts/grant-admin.mjs <email> [--revoke] [--project <id>]` in `functions/` (Application Default
  Credentials; `FIREBASE_AUTH_EMULATOR_HOST` for the emulator). The person signs in again to get the claim.
  Anything else (anonymous, no claim, claim not exactly `true`) is `permission-denied`.
  **Roles (2026-12-13):** `admin: true` is the **owner** and can do everything. The optional claim
  `adminRole: 'support'` is a limited role (it wins over `admin: true`, so a downgrade is never ignored): it can
  read (`whoami`, `players.find`, `matches.*`, `config.get`, `stats.range`, `audit.list`), `players.grant`
  (same per-action and daily caps) and `players.setFlag` / `clearFlag`; the server refuses it `players.ban`,
  `unban`, `config.set`, `players.resetDevice` and `stats.rollup` with `permission-denied` "This action needs
  the owner role". `whoami` returns the role; the page hides Config, Ban/Unban, Reset device and Fill in a day
  for support (hiding is a courtesy, the server is the check). Audit rows and the write log line carry `role`.
  `node scripts/grant-admin.mjs <email> --role support` sets `adminRole` and clears `admin`; `--role owner`
  (default) does the reverse; `--revoke` removes both. One role per person. Writes also need a
  sign-in under an hour old (`failed-precondition`; the page then asks Google to sign in again).
- **Actions:** `whoami`, `players.find` (email, uid or exact display name; returns the Auth record, profile,
  economy summary, flag, integrity log, ban, device, purchases with tokens cut to 8 characters, and the
  online matches that name the player), `matches.get`, `players.grant` (coins ±100,000, gems ±500 per
  action; never takes a balance below zero), `players.setFlag` / `clearFlag`, `players.ban` / `unban`,
  `config.get` / `config.set` (only `config/ads` and `config/anticheat`, strictly validated; `billing` is
  read only), `audit.list`.
- **Audit:** every write needs a reason of 3 to 200 characters and adds `adminLog/{id}` (time, admin uid and
  email, action, target, reason, before, after) in the same commit as the change.
- **Ban:** writes `bans/{uid}` and revokes the player's refresh tokens. `eco` checks `bans/{uid}` first
  and answers `permission-denied` ("This account is suspended"); `photonAuth` refuses the uid, and also
  refuses if the lookup fails. An ID token already issued keeps working for `photonAuth`'s signature check
  for up to an hour, but the ban doc is read on every call, so the ban takes effect at once. You cannot ban
  yourself. This costs one extra Firestore read per `eco` call.
- **Grants and flags** change `economy/{uid}` in a transaction and move `version` by one, like any `eco`
  write, so the player's app applies them on its next call (not pushed live).
- **Match records (built 2026-12-13, logging only):** `matches/{id}` (`MatchDoc`, `economy/anticheat.ts`)
  now also holds `mode` (`online`/`friend`), `createdAt`, `endedAt`, `winner` (uid; `null` = disputed or
  unverified; absent = not decided), `reason`, `payouts[uid] = {verdict, coins, xp, at}` and `expireAt`.
  `reason`: `score` (normal), `abandon` (the loser's own report was a leave/drop) or `forfeit` (the held win
  paid on the 5-minute timeout because the opponent never reported). `payouts.verdict` is `judgeOnline`'s
  `stats`/`payLoss`/`payWin`/`pending`; a held win is updated when it settles. Nothing reads these fields
  back, so payouts, rules and the pinned numbers are untouched; older docs without them keep working and show
  "open / unrecorded" in the page. **Bot matches (2026-12-19):** when a ticketed match against a server bot settles (`reportMatch`, `mode: 'bot'`, any result including a leave), the same transaction also writes `matches/b-<ticket id>` (`mode: 'bot'`, or `'friend'` for a friend the server plays; `players` [player, bot id]; `winner`, `reason`, `payouts` with the player's coins/xp, `expireAt` 90 days). The admin Games tab lists them like any duel, naming the bot from `bots/{id}` and tagging it BOT. They are logging only and the referee never reads them: ids starting `b-` are the server's own, so `runAction` neither loads nor writes them for a client-supplied `matchId`, which stops a settled bot match being replayed as an online duel. A report with no live ticket (a replay) writes nothing. Practice (cpu) matches still have no `matches/` doc. The daily `stats` `matches.total` now counts these too; `online` and `friend` (friend now includes friend duels against a server friend) are what the Dashboard shows.
  - **Expiry:** `expireAt` is stored as a Firestore Timestamp 90 days after `createdAt`
    (`functions/src/matchStore.ts` converts at the boundary). `firestore.indexes.json` declares the TTL on
    `matches.expireAt` and the composite index `players` (array-contains) + `createdAt` (descending);
    `firebase deploy --only firestore:indexes` creates both. Old docs have no `expireAt` and stay until deleted by hand.
  - **Deleted accounts:** their uid stays in old match docs (see §1 Account deletion): the uid is random, the
    account and profile are gone, and the privacy text already says "two player IDs, no names". The text now
    also lists winner and payouts and the 90-day expiry.
  - **Admin:** `matches.listByPlayer` `{uid, limit?, before?}` (newest first by `createdAt`; records that predate
    `createdAt` are merged in from a plain query and sorted by when the last player joined, so they only appear
    on the first page); the player view uses it, and the match table shows mode, winner and reason, and payout.
- **Daily stats (built 2026-12-13):** `statsRollup` (scheduled `20 0 * * *` UTC, asia-south1, `maxInstances: 1`,
  `functions/src/stats.ts`) writes `stats/{yyyy-mm-dd}` for the last complete UTC day: `matches` {total, online,
  friend} (by `createdAt`/`mode`, so only online and friend duels, which are the ones with a `matches/` doc),
  `newAccounts` (a scan of Auth users, capped at 50,000, then `newAccountsTruncated`), `activePlayers`
  (economy saves written that day), `flagsNew`, `flagsActive` (as of the run), `bansNew`, `bansTotal`,
  `purchases`, `purchasesVoided` and `onlineCoinsPaid` (sum of `matches.payouts` for online duels created that
  day; read, since a per-player map cannot be summed by `count()`/`sum()`). Everything else is a
  `count()` aggregation query. There is no coin outflow figure: online duels have no entry fee, and spending
  is not logged per account. Admin actions: `stats.range {days ≤ 90}` (oldest first; ordered by the `day`
  field because the emulator rejects descending document-id scans) and `stats.rollup {day, reason}` (fills a
  past day by hand, audited). The Dashboard tab shows sparklines (inline SVG) and a table. Needs the
  `mode`+`createdAt` composite index in `firestore.indexes.json`.
- **Daily grant cap (built 2026-12-13):** on top of the per-action limit, one admin can move at most 500,000
  coins and 2,000 gems per UTC day, counting gives and takes alike (`DAILY_GRANT_CAP`). The running total is
  `adminQuota/{adminUid}_{yyyy-mm-dd}`, read and written inside the grant transaction together with the
  economy save, so two grants at once cannot both pass; a refused grant changes nothing and writes no audit
  row. The refusal says how much is left. Editing the cap needs a deploy.
- **Reset device (`players.resetDevice {uid, reason}`, built 2026-12-13):** deletes `economy.device` (moving
  `version` by one) and `devices/{uid}` in one transaction, with an audit row. What that does, from
  `isStaleDevice` and `claimDevice`: a request is "replaced" only when `economy.device` is set and differs
  from its `deviceId`, so after a reset **no device is replaced**; the holder is not signed out and keeps
  playing, and the first device to call `claimDevice` (every launch and sign-in, or PLAY HERE) becomes the
  holder again and replaces the others as before. The old holder's `devices/{uid}` listener sees the doc
  vanish and ignores it. So it is a release of the lock, for a player who cannot reach the PLAY HERE button
  or whose holder id is stale; it is not a remote sign-out (use a ban for that). Refused when no device is registered.
- **Alerts (built 2026-12-13; the alert itself is the owner's to create, nothing creates it from code):** every
  applied admin write also writes one `console.warn` line of JSON to Cloud Logging, which becomes
  `jsonPayload`: `{severity:"WARNING", event:"admin_write", action, adminUid, adminEmail, target, at}` (no reason
  or values: those stay in `adminLog`). Reads and refused writes log nothing. To get an email on each one
  (after deploying the `admin` function), in the Google Cloud console for the prod project:
  1. **Logging → Logs Explorer**, paste `resource.type="cloud_run_revision" AND resource.labels.service_name="admin" AND jsonPayload.event="admin_write"`, Run query, and check that a line appears after one test write.
  2. **Actions → Create metric**: type *Counter*, name `admin_writes`, same filter → Create.
     (CLI equivalent: `gcloud logging metrics create admin_writes --project <prod> --log-filter='<the filter>'`.)
  3. **Monitoring → Alerting → Edit notification channels → Email → Add new**, the owner's address (support
     contact in `Documentation/PROJECT_DOCUMENTATION.md`).
  4. **Alerting → Create policy**: metric *Log-based metric → admin_writes*, rolling window 1 min, condition
     *Any time series violates*, *Above threshold 0*; notification channel from step 3; name it "Admin write".
  5. Make one harmless write in the panel (a flag set and cleared on a test account) and confirm the email arrives.
  An email per write is by design, since the owner is the only admin; add `jsonPayload.adminEmail!="<owner>"` to
  the filter to alert only on someone else. Also alert on `jsonPayload.event="admin_write" AND jsonPayload.action="config.set"` if that is all you want.
- **Lists and views (built 2026-12-13, read-only; owner and support):** tabs Players, Games, Shop, Catalog,
  Leaderboard beside Dashboard, Config and Audit. `functions/src/adminViews.ts`:
  - `players.list {sort, limit ≤ 50, after}`: every save, sorted by `recent` (economy `updatedAt`), `coins`,
    `gems`, `level`, `wins` or `flagged` (active cheat flags); an unknown sort falls back to `recent`; the
    cursor is the last uid (the doc is re-read to continue, no repeats or gaps); returns name, level, coins,
    gems, wins/losses, archer, archers owned, last active, flagged/banned tags and the total (`count()`).
    `bans.list` shows banned players with reasons. A name click opens the player card, which now also shows
    every archer (owned, level, cards), bows and arrows with uses left, equipped gear, tour, chest slots,
    lifetime and weekly totals and ads used today.
  - `matches.list {mode?, reason?, before?, limit ≤ 100}`: all online and friend duels, newest first by
    `createdAt` (so records from before that field are only in a player's own list); `reason` is filtered
    after the read, over at most four pages. Bot and practice matches have no `matches/` doc and cannot be listed.
  - `purchases.list {before?}`: the purchase ledger newest first (the token is not sent), with voids.
  - `leaderboard.get {week?}`: any weekly board (`w####`, top 100 by coins, bots tagged); a malformed week means this week.
  - `catalog.get`: the archers, bows, arrows, chests, tours, deals, gem packs and ad ladder as the deployed
    code defines them (so they are always what the server uses), plus ownership counts from `stats/catalog`
    (who owns, selected, maxed each archer; owns, equipped each bow and arrow). `catalog.rescan {reason}`
    (owner, audited) refreshes the counts with a capped scan (20,000 saves, then `truncated`); the nightly
    `statsRollup` does it too.
  - Needs the `mode`+`createdAt` (descending) index in `firestore.indexes.json`. Shop and
    catalog numbers are edited from the Shop and Catalog tabs (2026-12-21, see the economy-overrides design and ECONOMY.md §14.1c).
- **Economy numbers (built 2026-12-13, first slice):** `config/economy` holds owner-set match payouts and chest
  contents (ECONOMY.md §14.1b); `config.get` returns `raw`, `effective`, `defaults` and `economyBounds`, `config.set`
  accepts `doc: 'economy'` (owner only, strict, audited), and the Config tab has a form with each number's default
  and allowed range, plus a reset. **2026-12-21:** `config/economy` also takes `n` (shop prices, tour numbers, unlock costs, chest timers, duel stats, by dotted path; ECONOMY.md §14.1c), `catalog.get` returns `economy: { effective, defaults, fields, raw }` for the Shop and Catalog forms, and `config.set` merges them like the rest. Upgrade costs are still not editable.
- **Game features (built 2026-12-19, split into eight switches 2026-12-19):** `config/features` holds the owner's
  game-wide on/off switches. Sit has one per match type, `sitPractice`, `sitBot`, `sitOnline`, `sitFriend`
  (off unless exactly `true`); four game parts, `spinWin`, `targetSmash`, `challenges`, `online` (on unless
  exactly `false`: they exist today, so a missing doc or key never switches one off). `online` off makes PLAY
  search as usual and end with the server's bot, as when Photon is full, and refuses friend duels (back to
  FRIENDS). The first doc had one `sit`; where a per-match key is missing, that legacy `sit` decides it. The
  keys, defaults and parser live in one file, `phaser-game/src/economy/featureFlags.ts`, used by both the app and
  the admin function. `config.set` accepts `doc: 'features'` (owner only, strict: all eight keys, each a
  boolean, nothing else; audited); `config.get` returns it under `effective.features`. It is the **one**
  `config/*` doc a client may read: the rules allow `get` of `config/features` to anyone, no listing and no
  writes. The app watches it live (`AccountBackend.watchFeatures`, `src/state/features.ts`), keeps the last value
  in localStorage for offline launches, and reads it when a match starts or HOME is drawn. These are **app
  switches, not server blocks**: an old build ignores the new keys, and `eco` does not check them (Spin, Smash
  and challenge rewards are still granted server-side if a client calls them). A dev build also takes
  `?sit=1` / `?sit=0` (all four Sit keys) or any key by name (`?sitBot=1`, `?online=0`) in the URL; a release
  build ignores the URL.
- **Sit (`sa-5`, 2026-12-19):** the host puts its copy of the game-wide switch (`config/features.sitOnline`, or `sitFriend` in a friend duel, read
  when the match is made) in every `ROUND_START` and in `RoomMatchState.sit`; the guest follows the host,
  so both phones always agree even if their own copies differ. Each player sends `SIT` when they sit down or
  stand up. The host keeps a referee copy of each seat's Sit state (`game/duck.ts` rules, stepped on the
  server clock) and: shows a sit only if the rules allow it (a press inside the cooldown is ignored, with
  0.25 s grace for jitter; a press while dead is ignored); stands a seat up after 1.5 s even if no stand
  message comes; refuses a `FIRE` from a seat that is down (standing up is allowed, since the stand message
  arrives first); and turns a head hit on a seated archer into a body hit in `reportHit`. The lower hit
  zones come from the host's scene, whose copy of the remote archer sits on the same messages. Known limit:
  the host sees a remote sit one network delay late, so an arrow landing in that gap still counts as standing.
- `FIRE` sends the **velocity vector**, not an angle: the flight then uses only `+ − ×`, which give
  identical results on every device. (`Math.sin/cos` can differ slightly between browsers.)
- The remote arrow is **fast-forwarded by the measured latency**, so it lands at the same moment
  on both screens.
- The host **validates** each `FIRE`: speed ≤ 18 m/s, origin at the shooter's bow, at most one
  shot per minimum draw time, right round. Impossible shots are dropped.

**Matchmaking**
- Join a random open room with the same protocol version, or create one (2 players).
- One fixed Photon region at launch, so a small player base isn't split across regions.
- After a **random 8–28 s (usually 10–14 s)** with no opponent (`botFallbackMs`, drawn fresh per search so the wait
  never gives the bot away) → the room is **closed first**, then a disguised bot match starts,
  played by the existing AI. Signed in, the opponent is one of the **server bot accounts**
  (§2.1); without accounts the device makes up a plausible name, level and character. If Photon
  refuses the connection (full or login rejected), a public search still looks like a search for
  that same random wait before the bot appears.
- **A bot match reacts to losing the connection like a duel does:** the same "Connection lost —
  reconnecting…" banner, nobody shoots (the bot waits), and after the same 15 s the match is lost
  by leaving (`GameScene.watchBotConnection`). Starting one needs the server, so offline there is
  only practice.
- **Matchmaking screen:** your portrait vs a reel of random archer portraits scrolling through
  the opponent's ring, no clock; the reel stops on the opponent's archer, human or bot alike.

### 2.1 Server bot accounts

Built 2026-11-28 (owner decision, DECISIONS.md) while there are too few real players: **60 bot
players live on the server** and behave like real accounts (`economy/bots.ts`, pure; stored in
`bots/{id}`, which only the `eco` function reads or writes).

- **Identity:** fixed ids shaped like Firebase uids, names in the same styles real players use
  (generated "SwiftHawk42" or self-picked handles), a country, a level with XP, a main archer and
  its level, a win/loss record, a play style (casual / regular / grinder), a skill (win chance
  0.42–0.62) and a daily play window (UTC hours).
- **Handed out by matchmaking:** `startMatch` `{mode:'bot'}` picks at random among the 6 bots
  nearest the player's Power, skipping the last 5 the player met (`recentBots`), and returns it
  with the match ticket, which remembers the bot (`Ticket.botId`). REMATCH sends `rematch: true`:
  the server reuses the bot it handed out last (`recentBots`' newest — only that one, so it can't
  be used to pick a weak bot), or issues a ticket with no bot if that one is gone; before
  2026-11-28 a rematch picked a different bot behind the same name. The AI plays at the bot's level
  (easy < 3, normal < 10, hard). The roster is created on first use (`ensureBots`, idempotent).
- **Records move with every real match:** the player's report closes the ticket and the bot's
  record takes the opposite result (a player leaving is the bot's win) — wins, losses, XP and
  level on the real curve, its archer upgrading every 20 wins, `lastSeen`, and its weekly board
  row — in the same transaction as the player's economy.
- **They also live without players:** the scheduled `botsTick` function (every 60 min) gives each
  bot in its play window a few matches at its skill (grinder 1–2 an hour, regular ~0.75, casual
  ~0.3), so a busy grinder reaches roughly 20–45 wins a week: near the top, but beatable.
- **Profiles, friends and challenges (2026-12-13, design: `docs/superpowers/specs/2026-12-13-bot-players-design.md`):**
  - **One `profile {uid}` action** returns the same `PlayerProfile` (`economy/profile.ts`) for a player or a
    bot: name, photo, country, member since, level, Power, archer, record, week rank, collection (archers, bows,
    arrows, achievements), last 10 matches, presence. Two builders (`economy/profileBuild.ts`), pinned by a
    contract test that fails if a bot's profile differs from a player's in fields or types. Nothing private
    (balances, email) is on it. Opened from the Result screen (tap the opponent), a weekly-board row, or FRIENDS →
    RECENT OPPONENTS; bots are remembered there like human opponents.
  - **A bot has a past** (`bots/{id}` v2): `joinedAt`, `recent` (last 10), `headshots`, `flawless`, `lapsed`
    (~10% stop playing and show "last seen days ago"; never matched), `pending` friend answers. Collection and
    achievements are derived from level plus a per-bot seed with the real unlock rules (`botCollection`). Existing
    docs are backfilled once by `ensureBots` (`upgradeBotDoc`); level, record and archer never move. A bot match
    and the player's `economy/{uid}.recent` ring get the same entry. `botsTick` is now `tickRoster`: bots in
    their play window play **each other**, both records and both rings update. The main archer upgrades by the
    real card costs (`archerLevelFor`) and may switch to a rarer owned archer at levels 4/10/20.
  - **Names are unique** (`fixDuplicateNames`): the first roster had two "NightShot"; `ensureBots` renames the later one.
  - **Friend request to a bot:** `friendRequest { uid, after?: { won, margin } }`; `after` is the match just played
    (`margin` = my score minus theirs, clamped to ±5 by `parseAfter`; client-supplied, so faking it only moves the
    odds with one bot). Decided on arrival by `botAnswer` (`functions/src/botFriends.ts`, mirrored in
    `src/economy/botFriends.ts`): friendliness 0.2–0.9 from the bot id plus a match nudge, about 55–60% accept, the
    rest 40% decline / 60% never, seeded per (bot, requester, epoch week) so it cannot be re-rolled; the answer
    time always falls in the bot's play hours (see ECONOMY.md §10). Stored on the bot (`pending`) with a due time
    and applied lazily on the player's next `social` call with the same `respond` transform a human's answer uses.
    That call also tops up the presence of the player's bot friends (`presence/{botId}`: online in the play window,
    otherwise stamped with the real last-seen time). FRIENDS refreshes every 60 s so presence never goes stale.
    **Quick answers (client):** while a request younger than 10 minutes (`ANSWER_WATCH_MS`) is waiting and the
    player is not in a match, the 60 s heartbeat also calls `social`; the Result screen updates its button and
    shows a toast "NAME accepted your request", and menu screens show the same global toast (silent on
    Result/Game/Matchmaking).
  - **Bot gifts** (`applyBotGifts`, on any `social` call, no job): at most 2 per player per UTC day, deterministic
    inbox id `${botId}-${day}`; `social/{uid}.botGifts` (bot id -> day of the last gift) stops a collected gift
    coming back. Existing caps (10 claims a day, inbox 50) still apply.
  - **Bot challenges** (`botFriendsPing`, scheduled every 10 min, asia-south1, maxInstances 1): reads `presence`
    where `state == 'online'` and `at` within 150 s (limit 100; needs the composite index `presence (state, at)`
    in the repo-root `firestore.indexes.json`). For a player with a bot friend online in its window it creates, at
    2%–6% per run by friendliness, an `invites/{id}` from the bot with room `l:<id>` and 60 s expiry. At most one a
    UTC day (`social/{uid}.botChallengeDay`), never while the player has an open invite or an open own challenge,
    never in a match. The invitee accepts through the existing `l:` handling in `MatchmakingScene` (local friendly
    duel, XP only). **Known limitation:** a challenge that arrives while the player is on Result, Matchmaking or
    Game is auto-declined by the client and still uses up that day's challenge (presence stays online there).
    Deploy order: `firestore:indexes` first (wait until READY), then `functions`.
  - **Challenge to a bot friend:** only inside its play window the invite gets room `l:<id>` and a Cloud Task
    (`botAnswerInvite`, 3–12 s, 85% accept) flips it to accepted; the match is local against the AI with a
    `friendly` bot ticket (`startMatch {mode:'bot', friendBot}`, only for a bot on my friend list): XP only,
    no board row, no pair count. Outside the window the invite just expires after 60 s like an offline friend's.
    **Deploy note:** Cloud Tasks must be enabled (`gcloud services enable cloudtasks.googleapis.com --project
    stick-archer-ea654`) and the function's runtime service account needs `roles/cloudtasks.enqueuer`; the queue
    is addressed as `locations/asia-south1/functions/botAnswerInvite` (the default location would be us-central1).
    If enqueueing fails the invite simply expires.
  - **Admin:** the only place a bot is marked. `players.list {kind: 'bots'}` (or `'all'`, bots merged into the player pages; rows carry `art` and the Google `photo` when there is one) and `players.find` of a bot return
    `bot: true` plus the hidden settings (skill, style, play window, lapsed, pending answers), read-only; every
    admin write whose `uid` is a bot is refused; friend lists in a player's card mark bot friends.
    **Bot friend codes (2026-12-20):** every bot has a code like a player's (`social/{bot}.code`, `codes/{code}` -> `{uid}`), given once by `ensureBotCodes` in the hourly `botsTick` and never changed; the bot card in the admin shows it as XXXX-XXXX. Typing it in Friends sends a normal friend request to that bot (same `botAnswer`).
  - **Realism release (2026-12-20, plan `docs/superpowers/plans/2026-12-20-bot-realism-plan.md`):** all of it is derived from fields that never change (`lifeSeed`) and the clock, in `src/economy/botLife.ts`; the switches are `config/bots` (`src/economy/botConfig.ts`; admin Config → Server bots; read by `loadBotConfig` at most every minute, handed to the pure code with `setBotConfig`).
    - **Schedules (`schedule`):** each bot plays in the evening of its country (fixed UTC offset table), start ±2 h, length ±1 h, days skipped at 35 / 20 / 8 % by style (halved at the weekend, Fri/Sat or Sat/Sun by country), the habit moving an hour every three weeks. Off: the one fixed UTC window of before (`activeFrom` / `activeHours`).
    - **Match slots and presence (`presenceMatch`):** `bots/_plan` = `{ hour, slots: [{a, b, start, end, sa, sb}], resolved }`, written by the hourly `botsTick` for the hour that is starting; the next run records exactly those matches on both bots at the slot end (`resolved` stops a repeat) and plans the next hour. `botPresence` says `match` for both bots inside a slot; `profile`, the friend presence docs (`presence/{bot}.state`) and `botFriendsPing` (no challenge while in a match) read it. Off: matches are played and recorded at once and nothing is planned.
    - **Form (`drift`):** `effectiveSkill` = stored skill ± a bounded weekly walk (±0.04), +0.02 for three days after a level-up, −0.015 / −0.03 after 3 / 5 lost matches in a row, clamped 0.3–0.8; used for background win odds and for `play.s`, which is blurred by ±0.015. **`scores`:** the loser's points (0–4) and match minutes follow modelled shapes (`LOSER_POINTS_WEIGHTS`, `ABANDON_SHARE`); not measured, see DECISIONS. **`rhythm`:** a weekly volume factor 0.3–1.7 (about one week in twelve nearly empty). **`archers`:** once a week a bot may switch its main to an owned archer within one rarity step, or go back; the one it leaves stays owned (`alsoOwns`).
    - **Friend requests (`friendRequests`, off by default):** after a player's match against a bot, `queueBotRequests` (eco, best-effort, after the commit) may create `botRequests/{bot}__{uid}` (`create`, so one per pair ever, and a declined request is not repeated); `deliverBotRequests` (every 10 minutes, in `botFriendsPing`) sends the due ones as a normal friend request inside the bot's window: at most one a day per player (`social.botRequestDay`) and at most five waiting. Server-only collection (no client rules).
    - **Roster growth (`rosterGrowth`, off by default):** `maybeJoin` in the hourly job adds a level 1–3 account on about one day in four, at that day's join hour, up to 150 (`bots/_roster.lastJoinDay` stops a second one); a few bots lapse for good and a few rename once (`seedKey` keeps their collection unchanged). New ids are random 28-character strings. The re-key tooling does not yet cover `botRequests`.
    - **Admin:** the bot card shows win chance now, coins earned and the next windows; the Players list shows a bot's Coins as lifetime coins earned (gems a dash); the Dashboard's Server bots card (`bots.tells`) shows counts only. The hourly job logs a `bot_board_share` warning when bots hold more than 60 % of the weekly top 20.
    - **Skill range (2026-12-20):** a bot's skill is spread over 0.10-0.90 (`bots.ts` `spreadSkill`; `rebalanceSkill` runs once per bot in `botsTick` and marks `skillV: 2`), and `game/playStyle.ts` maps skill 0.10 / 0.42 / 0.62 / 0.92 to play that wins about 13 / 43 / 62 / 89 % of duels against the Normal AI. Matchmaking still picks by Power. See DECISIONS.
    - **Friend duel against a bot:** the Matchmaking screen waits 1.8–5.2 s on "Waiting for your friend…" before "Opponent found!" and starts 1.2–2.1 s later (app build needed).
  - **Known limit:** the app's code and network traffic still show `mode: 'bot'` for matchmaking and the `l:` room
    prefix to anyone who reads them. The aim is players who cannot tell.
  - **Play style (2026-12-13, design `docs/superpowers/specs/2026-12-13-bot-play-style-design.md`):** the bot handed out by
    `startMatch` also carries `play: { s }` (its form this week, blurred; see the realism release below); the game derives its habits from `s` and its uid
    (`game/playStyle.ts`), so the same bot always shoots the same way. See PROJECT_DOCUMENTATION.md §5.
  - **Not built:** score-based adaptation of a bot (deliberately none); the queue wait is unchanged; before play style, how a bot *plays* (aim, timing, mistakes) and the queue wait are unchanged; bots do not send
    requests unless `friendRequests` is switched on; gifts sent to a bot are accepted silently; dashboard split of bot vs human matches.
  - **Tests:** 40+ unit (bots, profile contract, protocol) and 6 emulator tests (`functions/test/bots.emulator.test.ts`).

---

## 3. Edge cases

### Matchmaking
| # | Situation | Behaviour |
|---|---|---|
| M1 | No opponent in 8–28 s (random per search, skewed short) | Close the room, then start the disguised bot match (a server bot account when signed in, §2.1) |
| M10 | Connection lost during a bot match | Same as a duel: reconnect banner, the bot waits, back within 15 s continues, otherwise lost by leaving |
| M2 | A human joins at the same instant the bot timer fires | Room closing decides: if the human got in first, cancel the bot and play the human |
| M3 | Player taps Cancel while searching | Leave the room; back to menu; no penalty |
| M4 | Different game versions | Never matched (protocol version in Photon app version + room filter) |
| M5 | Photon free plan full (20 players online) | Treat as "no opponent": bot match |
| M6 | No internet | "You're offline" + **Play vs Computer** button. Also when the device goes offline *during* the search: the bot fallback checks `navigator.onLine` first and shows this screen instead of starting a bot match that could only end as a loss by leaving (QA B6, 2026-11-29) |
| M7 | Same account in two tabs/devices | Can't happen any more: one device per account (§1, step 3) — the older device is sent to the Kicked screen before it can search. Photon itself does *not* reject a duplicate user (never configured) |
| M8 | Player taps back in the moment after "Opponent found" | Back to menu; the pending match start is dropped (it used to start anyway, leaving the menu and the match running together) |
| M9 | Pause button in a disguised bot match | Same "LEAVE MATCH?" as online: the bot keeps playing, leaving is a loss with no rewards and offers FIND MATCH, not REMATCH |

### Connection during a match
| # | Situation | Behaviour |
|---|---|---|
| C1 | Opponent's connection drops | Game pauses with "Opponent reconnecting… 15"; they can rejoin within 15 s |
| C2 | Opponent doesn't come back in 15 s | You win by forfeit; full win rewards. A **deliberate LEAVE** sends a `bye` message first (`OnlineMatch.sayBye`, then the socket closes 400 ms later), so the one who stays wins at once instead of watching a 15 s "reconnecting" countdown (QA B1, 2026-11-29) |
| C3 | **Your** connection drops | Auto-reconnect and rejoin; state restored from room properties. Over Photon only a server refusal of the rejoin (seat expired, room gone) or a failed login ends it early; a transport error while the phone has no network keeps retrying until the 15 s window ends (before 2026-11-29 it counted as "seat gone" and a few seconds with Wi-Fi/data off lost the match at once — seen on Android) |
| C4 | You can't get back in 15 s | Counted as a loss, no rewards (recorded on your next launch if the app died). Signed in, the loss is an `abandon` report to the server, which also concedes: the opponent's win pays at once instead of after 5 min (ECONOMY.md §13.2) |
| C5 | App sent to background (call, app switch) | Same as a drop: 15 s to come back |
| C6 | Player closes the app mid-match (rage quit) | Loss for the quitter, forfeit win for the other. The "match in progress" marker (`activeMatchId`) that turns into this loss on the next launch is cleared once the result screen reports the match — for a win the moment it is reported, so a win the server is still holding can't become a loss if the app is closed (QA B8, 2026-11-29) |
| C7 | Host drops | Photon promotes the other player to host, who continues from room state |
| C8 | Both drop | Each side sees its own connection lost → each gets a loss. Without a server nobody can tell who dropped first; "void" would let anyone dodge a loss by pulling the cable |
| C9 | Very high ping (> 400 ms) | "⚠ Weak connection" under FIRST TO 5 (shown above 400 ms round trip, hidden below 300 ms); play continues. Built 2026-11-29, checked on the local hub at ~940 ms |

### Gameplay sync
| # | Situation | Behaviour |
|---|---|---|
| G1 | Both archers killed by arrows in flight at once | **Draw round:** no point, round replays |
| G2 | Arrow still flying when the round ends | Ignored (wrong round number) |
| G3 | Duplicate / late / out-of-order message | Ignored by round + sequence id |
| G4 | A phone predicted a hit but the host says miss | Host wins; HP bar corrects |
| G5 | Modified client sends an impossible shot | Host drops it (speed, origin, rate checks) |
| G6 | Player charging when the opponent disconnects | Charge cancelled; resumes after rejoin |

### After the match
| # | Situation | Behaviour |
|---|---|---|
| P1 | Rewards | Granted once per match id, even if the result screen reloads |
| P2 | Cloud write fails | Queued and retried; local cache already updated |
| P3 | Rematch | Both must accept within 15 s; if one leaves → "Opponent left" |

### Accounts
| # | Situation | Behaviour |
|---|---|---|
| A1 | Google account already has progress from another device | Ask: **keep that account's progress** (default) or **keep this device's** |
| A2 | Sign out | Back to a fresh guest; local cache cleared |
| A3 | Two devices play offline, then sync | Each device's queued matches pay on reconnect; the server owns the balance, nothing to merge |
| A4 | Firebase unreachable | Play offline; matches queue, spending is refused until reconnect |
| A5 | Delete account | Confirm dialog, then cloud save, server economy and login deleted; fresh guest |

### Known limitations (accepted for launch)
- No game server: the host's device is the referee, so a hacked **host** client could cheat inside
  that match (signed loadouts only stop a stronger archer being claimed). Fix later with Photon
  server plugins or a small authoritative server, before real-money rewards.
- Two accounts run by the same cheater can agree on fake online results; they stay within the
  daily caps (ECONOMY.md §7).
- Two accounts run by the same cheater can also climb the weekly leaderboard together (§3.1);
  the board pays small coin prizes to the top 20 (§3.1, ECONOMY.md §9.9: at most 5,000 coins a week), so the damage is a fake name on the board and those coins, bounded by the same daily and per-opponent caps as any win.

### 3.1 Weekly leaderboard (RANK tab)

Built 2026-11-28 (owner decision, DECISIONS.md). One world board per week, Monday 00:00 UTC to
the next Monday, ranked by **coins earned** this week from counted wins (2026-12-06, owner request; it was wins before). **Prizes (2026-12-14):** the top 20 are paid coins for the week once it closes (ECONOMY.md §9.9), collected from the RANK screen.

- **What counts:** a public online duel (`mode: 'online'`) the server pays as a win — both
  players' reports agree, or the opponent never reported within 5 minutes (anti-cheat
  `payWin`) — and a paid win against a **server bot** (§2.1), at most **10 a day**
  (`BOT_BOARD_DAILY_CAP`; bot results are the device's word, so they're capped). Practice
  (`cpu`), bot matches without a server bot and private friend duels (`friend`) never count;
  neither do held, forged or offline-only wins. The server bots have rows of their own, written
  when they win (§2.1). `runAction` returns `rankedWins` and `rankedCoins` — the coins
  (`MatchReward.coins`) those wins paid, so a win that pays XP only (per-opponent limit, cheat flag,
  integrity) or sits past the daily rewarded-match cap adds a win but no coins
  (`economy/protocol.ts`); the `eco` function adds both to the row in the same transaction. A
  server bot's win adds `botWinCoins(level)` (the formula of its best unlocked tour).
- **Storage:** `leaderboards/{weekKey}/players/{uid}` = `{ name, coins, wins, level, archer, at, photo }`
  (`economy/league.ts`; `weekKey` = `w` + weeks since 1970 counted from Mondays). Name is the
  player's presence name at the time of their latest win. `photo` is the Google profile photo of a
  Google-linked winner (the ID token's `picture`, else the Google provider entry via the Admin
  SDK), kept only if it is an https `googleusercontent.com` URL (`boardPhoto`); guests and bots
  get `null`. Old weeks are left in place.
- **Prize claim (2026-12-14):** the `eco` action `claimLeaguePrize {week}` is answered by the function: it reads
  `leaderboards/w{week}/players/{uid}` and counts the rows with more coins (an aggregation query, outside the
  transaction), passes `{week, rank, wins}` to `runAction`, and the engine pays `leaguePrize(rank)` (economy/league.ts) once
  per week (`eco.league.claimedWeek`), only for the week just closed, only with 3 or more ranked wins, never to a flagged
  account. A player with no row that week gets "You had no ranked wins that week". The client reads the closed week with the
  same board query (`readLeaderboard(uid, week)`) only to decide whether to show the button.
- **Rules:** any signed-in player reads; only the function writes; the owner may delete their own
  row (account deletion removes this week's row).
- **Client:** RANK → LEADERBOARD shows the top 20 (one centred column up to 10 rows, two
  columns above that). Each row's picture is the same tile as the HOME profile tile: the row's
  Google photo, else its archer; my own rows use my live photo / current archer. My row is
  pinned under the board with my rank only when I'm outside the top 20 (rank = 1 + players with
  more coins, so ties share a rank; a Firestore count query). Rows show coins; `wins` is stored
  but not displayed or ranked. Rows written before this change have no `coins` and drop off the
  query (they were last week's anyway).
  Without accounts, or offline, it says so instead.
- Tested: unit tests (`league.test.ts`, `protocol.test.ts`: which wins rank) and 2 emulator tests
  (an agreed duel writes `wins` and `coins` for the winner only; rules).

---

## 4. Testing

**Automated** (`npm test`): the tables above, all on the in-memory hub with a fake clock.

**Photon** is used whenever `VITE_PHOTON_APP_ID` is set (`.env.local`). Every player connects to
region **`in` (Chennai)** with app version = `PROTOCOL_VERSION`; public queues are join-random
rooms filtered on the room property `v` (`sa-5:t<tour>`), a friend challenge is a hidden room
named after its queue string (`sa-5:p:<invite>`); `sa-5` since 2026-12-19 (Sit adds a message, so sa-4 builds are never matched with it); `sa-4` was 2026-12-16 (archer abilities change what a FIRE and a HIT carry, so sa-3 builds are never matched with it); `sa-3` was 2026-11-30 (bows and arrows change
damage, draw, speed and wind, so sa-2 builds are never matched with it; `sa-2` was the bigger
archers of 2026-11-28); player TTL 15 s with `reconnectAndRejoin`.
Photon admits only players with a valid Firebase ID token: the client sends `token=<ID token>`,
Photon adds the dashboard's `secret` and calls `photonAuth`, which answers with the Firebase uid
as Photon's UserId. A refusal (player limit, login) sends a public duel to the bot.

**Two tabs, no Photon** — add `net=local` and the dev server runs a shared local hub in a
SharedWorker:

```
http://localhost:5173/?profile=a&net=local  # player A (its own save)
http://localhost:5173/?profile=b&net=local  # player B
add &autoplay=1 to let the computer play that side
```

On the local hub, `__net.conditions.blackout = true` in the browser console simulates a dead connection
(`= false` to restore); `__net.conditions.latencyMs = 150` adds lag.

**Over Photon, 2026-11-28** (two `?profile=` browser tabs with `&autoplay=1`, plus the Android
emulator): public match 5–4 paid once per side by the server; a private room match with a forced
socket drop (`__net['lbc'].disconnect()`) that rejoined in 0.3 s, replayed the round and finished
the same on both sides; Android app vs browser tab 0–5. Photon facts learned: `connect` is only
ready at JoinedLobby (joins are refused at ConnectedToMaster); when our own socket dies the SDK
reports every actor as leaving *before* Disconnected (the client ignores departures unless still
in the room); the local actor's `userId` is empty (the client fills in the auth-assigned uid).

Verified on the local hub on 2026-11-27: pairing; a full match to 5–2 with identical results and match id
on both tabs; rematch (request → accept → new match at 0:0); a 7 s drop (both sides show the
reconnect banner, round replays at the same score); a drop past 15 s (forfeit win for the host,
loss for the dropped player); bot fallback after 10 s searching alone.

**Match end is repeated (2026-12-06).** After deciding a match the host re-sends `matchEnd` every 1 s
for 30 s (`endResend` in `net/match.ts`); the receiver ignores repeats by match id. A phone that
blinked out at the final kill used to miss the one message and sit in a dead game screen — a blip
shorter than the 3.5 s silence limit never triggers a rejoin/resync. Leaving the result screen also
clears any open rematch vote, so a late REMATCH can't start a match against someone who has gone.
The host also shows a decided result only after the guest confirms it (`matchEndAck`, or 5 s while the
host itself is connected). A host cut off at the final kill therefore never declares a win alone: the
guest takes over refereeing, the ex-host resyncs on rejoin, and the match carries on and ends the same
on both phones. The cost is the confirmation round trip before the host's result screen.
Tests: `net/match.test.ts` › "real-time edge cases".

### Original plan
- All networking goes through one `Transport` interface with two implementations: **Photon**, and
  a **local** one that links two browser tabs and can inject latency, packet loss and disconnects.
  Every edge case above gets reproduced on the local transport, including in automated tests,
  before trying it on real Photon.
- Then two real devices on Photon, then mobile data and background/foreground on a phone.

## 5. Build order
1. **Accounts + cloud save** (guest, Google link, sync, delete account).
2. **Online happy path** (match, play, result) on the local transport, then Photon.
3. **Edge cases** M/C/G/P/A, each with a reproduction test.

## 6. What the owner needs to set up
1. ✅ **Firebase project** — done 2026-11-28: `stick-archer-ea654` (account mdsahal.info@gmail.com)
   on **Blaze**; Anonymous + Google sign-in; Firestore (Standard, **asia-south1**); web app
   "Stick Archer Web" (config in `.env.local`); loadout key pair made, private half in the
   `LOADOUT_PRIVATE_JWK` secret; `eco` + rules deployed; image cleanup policy 1 day.
   **Redeploy** after changing `functions/` or `firestore.rules` (repo root):
   `firebase deploy --only functions,firestore:rules --project prod`. Logs:
   `firebase functions:log --only eco --project prod`. Still to do by the owner: a **budget
   alert** (Google Cloud → Billing → Budgets & alerts) and, before release, the authorised domain
   of wherever the web build is hosted (Authentication → Settings).
2. ✅ **Photon** — app "Stick Archer Web" (Realtime, separate from the Unity app), App ID in
   `.env.local` as `VITE_PHOTON_APP_ID`. **Custom Authentication** (dashboard → the app → MANAGE →
   Authentication → Custom Server): URL
   `https://asia-south1-stick-archer-ea654.cloudfunctions.net/photonAuth`, key/value `secret` =
   the `PHOTON_AUTH_SECRET` Functions secret (`firebase functions:secrets:access
   PHOTON_AUTH_SECRET --project prod` shows it), **"Allow anonymous clients" off**.
3. ✅ **Google sign-in in the Android app** — Firebase Android app `com.mdsahal.stickarcher` with
   the debug key's SHA-1/SHA-256; `phaser-game/android/app/google-services.json` committed.
   **Before a Play release:** add the upload key's SHA-1 and Play App Signing's SHA-1 (Play
   Console → App integrity) to that Firebase Android app
   (`firebase apps:android:sha:create <app id> <sha> --project prod`), or Google sign-in fails for
   store installs.

**2026-12-01:** `eco` + `botsTick` redeployed to `stick-archer-ea654` with bows/arrows, Spin & Win and Target Smash (protocol `sa-3`; 1.0.x apps can't match 1.1.0 online). Live check: guest sign-in, gear deal, bot ticket, `spin` and `startSmash` answered; no errors in the log.
