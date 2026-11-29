# Anti-cheat v2 — Play Integrity, cheat detection, per-opponent limit

**Date:** 2026-11-29 · **Status:** approved by the owner · **Builds on:**
[`2026-11-28-anti-cheat-design.md`](2026-11-28-anti-cheat-design.md) (tickets, 20 s minimum,
matched online reports, 40/day cap).

## Why

Bot and practice matches run on the phone, so the server only gets the phone's word about who won.
The v1 rules bound the damage (a ticket per match, at least 20 s, 40 paid matches a day), but a
modified app can still fake a win in every bot match up to the cap, and two accounts can trade
online wins all day. Practice already pays nothing (DECISIONS "Practice pays nothing"), so this is
about **bot matches and online duels**.

Three layers, each against a different cheat:

| Layer | Stops | Starts as |
|---|---|---|
| 1. Play Integrity | modified/sideloaded APKs, emulators, tampered phones | **log only** |
| 2. Cheat detection | scripted farming that gets past layer 1 | enforced (conservative rules) |
| 4. Per-opponent limit | two accounts trading wins; farming one bot | enforced |

Layer 3 (the server replaying bot matches) is out of scope; build it only if cheating shows up
after launch.

## Shared: `config/anticheat`

A Firestore doc only the owner edits (Firebase console). Clients can't read or write it.

```
config/anticheat = {
  integrity: 'off' | 'log' | 'enforce',   // default 'log'
  detect:    'log' | 'enforce',           // default 'enforce'
  pairLimit: number                       // default 3
}
```

A missing doc or missing field means the defaults above. The `eco` function reads it once per
call (it already reads several docs per transaction).

## Layer 1 — Play Integrity (log only for now)

### App

- A small Capacitor plugin in the Android project (Kotlin, Google's **Standard** Integrity API,
  `com.google.android.play:integrity`). At launch it prepares a token provider with the Google
  Cloud project number (from the `gcm_defaultSenderId` resource). The web build has no plugin; debug builds aren't Play installs, so their token is
  absent.
- `startMatch` (bot and online/friend registration) sends `integrity: <token>` when one is
  available. The token's request hash is `sha256(uid + ':' + matchKey)`, where `matchKey` is
  the client-made online match id or, for bot matches, a random nonce the client also sends.
  One token per match keeps us inside Google's daily quota (10,000 standard requests by default;
  raise it in Cloud Console before it's needed).
- Getting a token never blocks a match: a timeout of 3 s, then the match starts without one.

### Server

- `eco` decodes the token through the Play Integrity API (`decodeIntegrityToken`, using the
  function's service account) and checks:
  1. `requestDetails.requestPackageName == 'com.mdsahal.stickarcher'`;
  2. `requestDetails.requestHash` matches `sha256(uid + ':' + matchKey)`;
  3. the token is less than 5 minutes old;
  4. `appIntegrity.appRecognitionVerdict == 'PLAY_RECOGNIZED'`;
  5. `deviceIntegrity.deviceRecognitionVerdict` contains `MEETS_DEVICE_INTEGRITY`.
- Verdict: `ok` (all pass), `fail` (decoded, a check failed; the first failed check is the
  reason), `missing` (no token, or decoding errored).
- Bot matches: the verdict is stored on the ticket (`Ticket.integrity`). Online and friend
  duels: stored on the player's snapshot as `lastIntegrity: { verdict, at }`, used for reports
  within the ticket lifetime (30 min).
- Every `fail` or `missing` adds to `integrity/{uid}`: `{ ok, fail, missing, lastReason, lastAt }`.
  `ok` counts there too, so the owner sees the ratio.
- **Modes:**
  - `off`: tokens are ignored, nothing is logged.
  - `log` (now): everyone is paid as today; verdicts are only logged.
  - `enforce` (later, the owner's switch): a bot match or online duel whose verdict is `fail`
    or `missing` pays **XP only** (no coins, no chest). The reward carries
    `limited: 'integrity'` and the result screen says "Rewards need the Google Play app".
- The Firebase emulator (project `demo-*`) skips decoding: verdict `missing`, logged.

### Owner setup (once)

Play Console → App integrity → Play Integrity API → link a Google Cloud project (the Firebase
project `stick-archer-ea654` is one). Enable the Play Integrity API in that project. No app config is
needed: the plugin reads the project number from the `gcm_defaultSenderId` string resource the
Google Services plugin generates (it is the project number).

## Layer 2 — Cheat detection (enforced)

- The snapshot keeps `botLog`: the last 31 **paid** bot matches (31 so "more than 30 in an hour" is visible) as
  `{ at, won, scores: [me, them], ms, headshots }`, where `ms` is report time minus ticket time.
- After each paid bot match the server checks two rules. No human can trigger either:
  1. **Rate:** more than 30 paid bot matches with `at` inside the last 60 minutes.
  2. **Perfect and fast:** the last 20 entries are all wins at 5–0, each with `ms < 40_000`.
- A rule firing sets `flag: { until: now + 7 days, reason }` on the snapshot and writes
  `flags/{uid}` = `{ reason, at, until }`.
- While flagged (`detect: 'enforce'`): bot matches pay **XP only** (reward `limited: 'flag'`;
  result screen "No coins from bot matches right now"). Online duels and everything else are
  untouched. With `detect: 'log'` the flag is recorded but nothing changes.
- The owner clears a flag early by deleting `flags/{uid}`. The function honours that on the
  player's next call (no `flags/{uid}` doc → flag removed from the snapshot).

## Layer 4 — Per-opponent limit (enforced)

- The snapshot keeps `pairs: { day, n: { [opponentId]: count } }`. It resets when the UTC day
  changes. `opponentId` is the other player's uid for online duels and the server bot's id
  for bot matches.
- A paid bot match or online duel increments the count. Once a count reaches `pairLimit` (3),
  further matches against that opponent that day pay **XP only** (reward `limited: 'pair'`;
  result screen "No coins vs this player again today").
- Friendly duels are already XP only and don't count. Bot matches without a server bot (no
  roster, offline) have no opponent id and don't count.
- In an online duel each side has its own count, so the winner's and loser's payouts are
  decided independently.

## Order of checks for one paid match

1. v1 rules (ticket / matched reports / 20 s / 40-a-day cap). Failing gives stats only, as today.
2. Per-opponent limit → XP only.
3. Flag (bot matches) → XP only.
4. Integrity (only when `enforce`) → XP only.

XP only means: XP and the win/loss record count, and challenges count as for a paid match
(so normal players never lose challenge progress to a limit); no coins, no chest.

## Not in scope

- Server replay of bot matches (layer 3).
- Blocking unverified devices from playing.
- Raising the 40-a-day cap.

## Tests

- **Unit (phaser-game):** verdict checking (each failed check, a stale token, a wrong hash, the
  three modes); the two flag rules, plus a strong but human history that must not flag; flag
  expiry and clearing; the pair limit (4th match XP only, resets next day, friendly duels and
  bot-less matches excluded, online sides independent).
- **Emulator:** the 4th paid bot match against the same server bot pays XP only; a flagged
  account's bot match pays XP only and `flags/{uid}` exists; integrity in `log` mode records
  `missing` and still pays.
- **Live check after the first Play upload:** a closed-test install logs `ok` in
  `integrity/{uid}`.

## Docs to update when built

ECONOMY.md §7 and §13 (anti-cheat), ONLINE_AND_ACCOUNTS.md (config doc, integrity), the status
matrix, PLAY_STORE_RELEASE.md (the Play Console link step), README (the new env var).
