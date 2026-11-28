# Photon online duels + Android Google sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Internet duels between any two devices through Photon Realtime (players verified by
Firebase), and "Link Google account" inside the Android app.

**Architecture:** `PhotonClient` implements the existing `NetClient` interface over Photon's
`LoadBalancingClient`, so scenes and the match referee are untouched. A new `photonAuth` HTTPS
function answers Photon's Custom Authentication by verifying the Firebase ID token. On Android,
`@capacitor-firebase/authentication` produces a Google ID token that the existing JS Firebase
auth links to the guest.

**Tech Stack:** TypeScript, Phaser 3.90, Vite, Vitest, `photon-realtime` 4.4.0, Firebase JS 12,
Firebase Functions v2 + Admin, Capacitor 8, `@capacitor-firebase/authentication` 8.6.0.

Spec: `docs/superpowers/specs/2026-11-28-photon-and-android-google-design.md`.

## Global Constraints

- Photon region `in`; `appVersion` = `PROTOCOL_VERSION`; event code 1; 2 players; player TTL = `PLAYER_TTL_MS` (15 s).
- `?net=local` forces the local hub; unit tests never touch Photon.
- `photonAuth` in `asia-south1`, `maxInstances: 10`, secret `PHOTON_AUTH_SECRET`, reply `{ResultCode:1, UserId}` / `{ResultCode:2, Message}`.
- `firebase` ^12.6 in `phaser-game` (plugin peer dependency).
- Secrets never committed (`.env.local`, keystores); `google-services.json` is committed.
- Definition of done (AGENTS.md §2): typecheck + tests pass, browser-verified, docs updated in the same change.

## File map

| File | Responsibility |
|---|---|
| `phaser-game/src/net/photonSdk.ts` (new) | The slice of the untyped Photon SDK we use, typed; loads `photon-realtime` |
| `phaser-game/src/net/photonClient.ts` (new) | `NetClient` over a `LoadBalancingClient`-shaped object (injectable for tests) |
| `phaser-game/src/net/photonClient.test.ts` (new) | Fake LBC driving the adapter |
| `phaser-game/src/shims/empty.ts` (new) + `vite.config.ts` | `ws` → empty module |
| `phaser-game/src/net/factory.ts` | Choose Photon / hub; `NetRefused` error |
| `phaser-game/src/scenes/MatchmakingScene.ts` | Refused public duel → bot |
| `phaser-game/src/account/{backend,firebaseBackend,account}.ts` | `idToken()`; native Google link |
| `functions/src/photonAuth.ts` (new) + `functions/src/index.ts` | Pure handler + `onRequest` export |
| `functions/test/photonAuth.test.ts` (new) | Handler logic tests |
| `phaser-game/capacitor.config.ts`, `android/variables.gradle`, `android/app/google-services.json` | Native Google sign-in |
| `phaser-game/src/ui/modals.ts` | Remove "Coming soon on Android" |

---

### Task 1: Photon SDK loading and typed facade

**Files:** Create `src/net/photonSdk.ts`, `src/shims/empty.ts`; modify `vite.config.ts`, `package.json`.

**Produces:** `export interface Lbc` (the methods/callbacks listed below), `export function createLbc(appId: string, appVersion: string): Lbc`, `export const PHOTON` = `{ Wss, ReceiverOthers: 0, CustomAuth: 0 (Custom), State: {JoinedLobby, Joined, Disconnected, Error, ConnectedToMaster?}, Err: {MaxCcuReached, CustomAuthFailed, GameDoesNotExist, GameFull, GameClosed, JoinFailedFoundActiveJoiner, …} }` read from the SDK's own enums at runtime (not hard-coded).

`Lbc` methods used: `connectToRegionMaster(region)`, `setUserId(id)`, `setCustomAuthentication(params, type)`, `joinRandomOrCreateRoom(joinOpts, name?, createOpts)`, `joinRoom(name, {createIfNotExists, rejoin?}, createOpts)`, `reconnectAndRejoin()`, `leaveRoom()`, `disconnect()`, `raiseEvent(code, data, {receivers})`, `myRoom()` (`name`, `getCustomProperties()`, `setCustomProperties(p)`, `setIsOpen(b)`, `masterClientId`), `myActor()` (`actorNr`), `myRoomActorsArray()`, `myRoomMasterActorNr()`, `getServerTimeMs()`, `getRtt()`, `isJoinedToRoom()`, `state`; callbacks `onStateChange`, `onError`, `onOperationResponse`, `onJoinRoom(createdByMe)`, `onActorJoin(actor)`, `onActorLeave(actor, cleanup)`, `onActorSuspend(actor)`, `onMyRoomPropertiesChange()`, `onEvent(code, content, actorNr)`. Actor: `actorNr`, `userId` (`getUserId()`), `getCustomProperties()`, `isSuspended()`.

- [ ] `npm i photon-realtime@4.4.0` in `phaser-game`.
- [ ] `vite.config.ts`: `resolve.alias: { ws: '/src/shims/empty.ts' }`; `optimizeDeps.include: ['photon-realtime']` (CommonJS).
- [ ] Write `photonSdk.ts`; check the real enum names against the SDK source, then `npm run typecheck` and `npm run build` (bundle must not contain the `ws` package).
- [ ] Commit "Add the Photon Realtime SDK behind a typed facade".

### Task 2: PhotonClient (TDD)

**Files:** Create `src/net/photonClient.ts`, `src/net/photonClient.test.ts`.

**Consumes:** `Lbc`, `PHOTON` (Task 1); `NetClient`, `NetEvents`, `ActorInfo`, `ConnectionState` (`src/net/types.ts`).
**Produces:** `export class PhotonClient implements NetClient` with
`constructor(lbcFactory: () => Lbc, opts: { region: string; getToken: () => Promise<string | null>; rejoinWindowMs: number; now?: () => number })`,
and `export class NetRefused extends Error { reason: 'full' | 'auth' }`.

Behaviour (each bullet is a test against a fake `Lbc` that records calls and lets the test fire callbacks):

- [ ] `connect(uid)`: gets the token, `setCustomAuthentication('token=' + encodeURIComponent(t), Custom)`, `setUserId(uid)`, `connectToRegionMaster('in')`; resolves on JoinedLobby; state `connecting` → `online`. No token → rejects `NetRefused('auth')` without connecting. Error MaxCcuReached → `NetRefused('full')`; CustomAuthenticationFailed → `NetRefused('auth')`.
- [ ] `joinRandomOrCreate({version:'sa-1:t0'})` → `joinRandomOrCreateRoom({expectedCustomRoomProperties:{v:'sa-1:t0'}, expectedMaxPlayers:2}, undefined, {maxPlayers:2, isVisible:true, suspendedPlayerLiveTime:ttl, emptyRoomLiveTime:0, customGameProperties:{v}, propsListedInLobby:['v']})`; the profile props go to `myActor().setCustomProperties`-equivalent create/join actor props (or `setCustomProperties` right after join); resolves `{created}` from `onJoinRoom(createdByMe)`; emits `joined` with `rejoin:false`.
- [ ] `joinRandomOrCreate({version:'sa-1:p:abc'})` → `joinRoom('sa-1:p:abc', {createIfNotExists:true}, {maxPlayers:2, isVisible:false, …})`.
- [ ] Join failure (GameFull/GameClosed/…) → the promise rejects.
- [ ] `onActorJoin(other)` → `actorJoined` with `{actorId, userId, props, active:true}`; own actor ignored; an actor already known as suspended → `actorRejoined`.
- [ ] `onActorSuspend(a)` → `actorLeft(nr, true)`; `onActorLeave(a, cleanup=true)` → `actorLeft(nr, false)` and removed from `actors()`.
- [ ] `onEvent(1, msg, from)` → `message(from, msg)`; other codes ignored. `send(msg)` → `raiseEvent(1, msg, {receivers: Others})`.
- [ ] `setProps(p)` updates `roomProps()` at once and calls `myRoom().setCustomProperties(p)`; `onMyRoomPropertiesChange` → `props` event with the room's properties; master changes (compare `myRoomMasterActorNr()` after joins/leaves/props) → `masterChanged`.
- [ ] `closeRoom()` → `myRoom().setIsOpen(false)`. `leave()` → `leaveRoom()` and clears room state. `disconnect()` → `disconnect()`, state `offline`, no reconnect.
- [ ] Unexpected `Disconnected` while in a room → `reconnecting`; `update()` retries `reconnectAndRejoin()` every 2 s; rejoined (`onJoinRoom`) → `online` + `joined` with `rejoin:true`; past `rejoinWindowMs` → `lost`. Outside a room → `lost`.
- [ ] `serverTime()`/`rtt()` delegate; `update(dt)` emits `tick`.
- [ ] Run `npm test -- photonClient` (all pass), `npm run typecheck`; commit "Photon adapter for online duels".

### Task 3: Wire Photon in (factory, token, refusal → bot)

**Files:** modify `src/net/factory.ts`, `src/account/backend.ts`, `src/account/firebaseBackend.ts`, `src/account/account.ts`, `src/scenes/MatchmakingScene.ts`, `src/account/account.test.ts` fake backend.

**Produces:** `AccountBackend.idToken(): Promise<string | null>`; `account.idToken()`; `createNetClient()` returns `PhotonClient` when `VITE_PHOTON_APP_ID` is set and the URL lacks `net=local`.

- [ ] `idToken()` in the backend (`auth.currentUser?.getIdToken() ?? null`) and fake backend; `account.idToken()` (null when accounts are disabled).
- [ ] Factory: Photon branch with `createLbc(appId, PROTOCOL_VERSION)`, region `in`, `getToken: () => account.idToken()`, `rejoinWindowMs: PLAYER_TTL_MS`, same 50 ms `update` pump and `__net` handle; remove the "not built yet" warning.
- [ ] MatchmakingScene: if `connect` rejects with `NetRefused` on a public duel → `startBot()` (disguised bot, as when nobody is found); private duel → existing offline handling. Connect timeout path unchanged.
- [ ] `npm test`, `npm run typecheck`; commit "Online duels use Photon when the App ID is set".

### Task 4: photonAuth function

**Files:** Create `functions/src/photonAuth.ts`, `functions/test/photonAuth.test.ts`; modify `functions/src/index.ts`, `functions/package.json` (test script picks up the new test without the emulator).

**Produces:** `export async function photonAuthResult(q: { token?: string; secret?: string }, expectedSecret: string, verify: (t: string) => Promise<{ uid: string }>): Promise<{ ResultCode: 1; UserId: string } | { ResultCode: 2; Message: string }>`; `export const photonAuth = onRequest({ region: 'asia-south1', maxInstances: 10, secrets: [PHOTON_AUTH_SECRET] }, …)` reading query or JSON body.

- [ ] Tests: missing/wrong secret → 2; missing token → 2; `verify` throws → 2; good → `{1, uid}`.
- [ ] Implement; `npm --prefix functions run typecheck`, tests pass.
- [ ] Generate a random secret into scratch, `firebase functions:secrets:set PHOTON_AUTH_SECRET --data-file … --project prod`; deploy `--only functions:photonAuth --project prod`; `curl` the URL with a bad token → `ResultCode 2`.
- [ ] Commit "photonAuth: Photon admits only Firebase-verified players". Give the owner the URL + secret for the Photon dashboard.

### Task 5: Android Google sign-in

**Files:** `phaser-game/package.json` (firebase ^12.6, `@capacitor-firebase/authentication` 8.6.0), `capacitor.config.ts`, `android/variables.gradle`, `android/app/google-services.json`, `src/account/firebaseBackend.ts`, `src/ui/modals.ts`; `functions/package.json` dev `firebase` → 12 for the emulator client tests.

- [ ] Upgrade firebase; `npm test`, typecheck, emulator tests still pass.
- [ ] Install the plugin; config `plugins.FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com'] }`; `rgcfaIncludeGoogle = true`.
- [ ] `firebaseBackend`: native branch for `linkGoogle` (plugin → `GoogleAuthProvider.credential(idToken)` → `linkWithCredential`; conflict → pending credential; user cancel → `cancelled`), `deleteAccount` re-auth via `reauthenticateWithCredential`, `signOut` also calls the plugin. Plugin imported lazily so the web bundle doesn't pull native code paths.
- [ ] Remove the native "Coming soon on Android" toast.
- [ ] `npm run android:apk` builds; commit "Google sign-in inside the Android app".

### Task 6: Live verification

- [ ] Owner sets Photon Custom Authentication (URL, `secret`, anonymous off).
- [ ] Two browser profiles: public duel on Photon to the end (both paid once by the server), friend challenge → private room, a drop + rejoin mid-match (`__net.disconnect`-style or offline toggle).
- [ ] Android emulator (APK) vs a browser tab: public duel.
- [ ] Android: Link Google → picker opens; with a Google account on the emulator the link completes.
- [ ] Record what was and wasn't observed.

### Task 7: Docs

- [ ] `ONLINE_AND_ACCOUNTS.md` (Photon built, auth, owner steps §6), `PROJECT_DOCUMENTATION.md` §3 rows (online duel, accounts, Android), `README.md` (`?net=local`, Photon), `DECISIONS.md` (Chennai, verified Photon IDs, native Google). Commit.
