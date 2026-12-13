# Admin panel design (2026-12-13)

**Status:** phases 0 to 4 built (not deployed): match records, daily stats, grant cap, device reset, write alerts, roles. Editable economy numbers are designed but not built (`2026-12-13-economy-overrides-design.md`).
Behaviour and API: `phaser-game/docs/ONLINE_AND_ACCOUNTS.md` §1.z. Reasons for the choices: `Documentation/DECISIONS.md`.

## Goal
A small, secure admin page for the owner: look up a player, fix balances, flag and ban, flip the live switches
(ads, anti-cheat), and read an audit trail. Before this, all of it was done by hand in the Firebase console, and
there was no ban at all.

## Shape
- `site/admin.html` + `site/admin.js`: static page, Firebase JS SDK from gstatic, config from
  `/__/firebase/init.json` (emulators when served from localhost). No authority of its own.
- `functions/src/admin.ts`, exported as the `admin` callable in `functions/src/index.ts`: one entry point,
  dispatching by `action`, like `eco`.
- Gate: custom claim `admin === true`, Google provider, and `auth_time` under an hour for writes.
- Audit: `adminLog/{id}` written in the same transaction or batch as the change.
- Ban: `bans/{uid}`, read by `eco` and `photonAuth`; refresh tokens revoked.
- Firestore rules: `bans`, `adminLog`, `stats` are server only.

## Built later the same day (see ONLINE_AND_ACCOUNTS.md §1.z)
Items 1 to 3 below, the alert log line and the `support` role. The list is kept for the reasoning.

## Was not built (at the time)
1. **Match records:** `matches/{id}` has only registration and reports. Add `mode`, `createdAt`, `endedAt`, `winner`,
   `reason`, per-player payout and an `expireAt` TTL, written where `reportMatch` resolves
   (`economy/anticheat.ts`, `economy/protocol.ts`), plus a composite index (`players` array-contains, `createdAt`).
   Logging only: no rule or payout changes. Decide what happens to a deleted player's uid in old records.
2. **Daily stats:** a nightly scheduled function writing `stats/{date}` with `count()` aggregation queries, shown in
   a Dashboard tab. Link to the Firebase Analytics and Crashlytics consoles for the rest.
3. A daily cap on admin grants, `resetDevice`, and economy tunables as an editable `config/economy` document
   (needs care: the same pure engine runs in the browser build and `economy.test.ts` pins the numbers). The first two
   are built; the third is a design only, see `2026-12-13-economy-overrides-design.md`.

## Deploy order
Functions, then rules and indexes, then hosting (`firebase deploy --only functions,firestore:rules,firestore:indexes,hosting --project prod`). The indexes build in the background; the player view needs the `players`+`createdAt` one, the stats job the `mode`+`createdAt` one, and the TTL policy on `matches.expireAt` shows "Serving" in the console when ready. Then check the alert steps in ONLINE_AND_ACCOUNTS.md §1.z.
Then `node scripts/grant-admin.mjs <owner email>` and add the hosting domain to Firebase Auth's authorized domains
if Google sign-in is refused. Check on production that `config/ads` exists before relying on the Config tab.
