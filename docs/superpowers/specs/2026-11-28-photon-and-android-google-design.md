# Photon online duels, Firebase-verified Photon auth, Android Google sign-in — design

**Date:** 2026-11-28 · **Status:** approved by the owner

## Goal

Real internet play between any two devices (browser ↔ browser ↔ Android app) through Photon
Realtime, with Photon only admitting signed-in players whose identity Firebase vouches for; and
"Link Google account" working inside the Android app.

## Decisions

| Topic | Decision |
|---|---|
| Photon SDK | `photon-realtime` 4.4.0 (Exit Games' npm package, CommonJS, no types). Its `require("ws")` is aliased to an empty module in Vite; browsers use the global `WebSocket` |
| Region | Fixed **`in` (Chennai)** for every player, so a small player base isn't split |
| App version | Photon `appVersion` = `PROTOCOL_VERSION` (`sa-1`): incompatible builds never meet |
| Adapter | New `src/net/photonClient.ts` implements the existing `NetClient` (`src/net/types.ts`). Game code, match referee and scenes don't change their use of `NetClient` |
| Backend choice | `createNetClient()`: Photon when `VITE_PHOTON_APP_ID` is set, unless the URL has `?net=local` (the SharedWorker/in-page hub, for offline dev). Unit tests keep using the hub |
| Public queue | `joinRandomOrCreateRoom` filtered on room property `v` = the queue string (`sa-1:t<tour>`); created rooms: 2 players, `suspendedPlayerLiveTime` = `ttlMs` (15 s), `emptyRoomLiveTime` 0, `v` listed in the lobby, visible |
| Private room (friend challenge) | Queue strings containing `:p:` → `joinRoom(name = queue string, { createIfNotExists: true })`, **not visible** (strangers can't random-join it) |
| Messages | One Photon event code (1) carrying the `NetMsg`, reliable, to the other player |
| Room props / actor props | Photon room custom properties / actor custom properties (the profile passed to `joinRandomOrCreate` becomes the actor's properties) |
| Drop and rejoin | Unexpected disconnect while in a room → state `reconnecting`, `reconnectAndRejoin()` retried until 15 s → `lost` (same window as the hub client) |
| Clock | `serverTime()` = `getServerTimeMs()`, `rtt()` = `getRtt()` |
| Photon refuses (player limit, auth) | Public duel → the disguised bot match (same as nobody found). No internet → the existing offline screen. Friendly duel → the existing "Friendly duels need internet play" path |
| Photon auth | **Custom Authentication** against a new HTTPS function **`photonAuth`** (asia-south1, `maxInstances: 10`). The client sends `token=<Firebase ID token>`; Photon adds `secret=<PHOTON_AUTH_SECRET>` from its dashboard. The function checks the secret, verifies the token with Firebase Admin and answers `{ResultCode: 1, UserId: <uid>}`; anything else `{ResultCode: 2, Message}`. Anonymous Photon clients are disabled in the dashboard (owner) |
| Token on the client | `AccountBackend.idToken()` → `auth.currentUser.getIdToken()`; no Firebase (local mode) → no token → Photon refuses → bot, as above |
| Android Google sign-in | `@capacitor-firebase/authentication` 8.6.0 with `skipNativeAuth: true`, providers `['google.com']`, `rgcfaIncludeGoogle = true` in `android/variables.gradle`. Requires `firebase` ^12.6 → the game's `firebase` dependency moves from 11 to 12 |
| Native link flow | `isNative()`: `FirebaseAuthentication.signInWithGoogle()` → `GoogleAuthProvider.credential(idToken)` → `linkWithCredential(guest, cred)`. Already-used Google account → `{kind:'conflict', pending: cred}` (same as web). Cancelled picker → `cancelled`. Delete account re-authenticates with a fresh native credential. Sign out also signs out of the plugin. Web keeps the popup |
| Config file | `android/app/google-services.json` (project `stick-archer-ea654`, debug SHA-1/256 registered) is committed: it holds public identifiers only |

## Owner steps (documented in ONLINE_AND_ACCOUNTS.md §6)

1. Photon dashboard → Stick Archer Web → Custom Authentication: URL
   `https://asia-south1-stick-archer-ea654.cloudfunctions.net/photonAuth`, key/value
   `secret` = the value set as the `PHOTON_AUTH_SECRET` Functions secret, **untick "Allow
   anonymous clients"**.
2. Before Play Store release: add the upload key's and Play App Signing's SHA-1 to the Firebase
   Android app (Google sign-in fails for store installs otherwise).

## Testing

- Unit: `photonClient.test.ts` against a fake LoadBalancingClient — public vs private join
  options, event/props mapping, actor join/suspend/leave/rejoin, master change, drop → rejoin →
  lost, refusal codes. `photonAuth` handler logic (pure): wrong/missing secret, bad token, good
  token.
- Live: two browser profiles play a public duel on Photon; a friend challenge into a private
  room; a drop and rejoin mid-match; the Android emulator plays a browser tab.
- Android Google: account picker opens and the link completes on the emulator (needs a Google
  account signed in on the emulator by the owner).
