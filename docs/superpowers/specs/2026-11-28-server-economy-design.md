# Server-authoritative economy — design

**Date:** 2026-11-28 · **Status:** approved in chat, awaiting spec review
**Builds on:** `phaser-game/docs/ECONOMY.md` §13–14 (server authority, Firestore layout).

## 1. Goal

Move every balance and economy rule of the Phaser build from the browser save to Firebase
(Cloud Functions + Firestore), so a modified client can't give itself coins, gems, cards or
archers. The whole thing must be buildable and testable locally on the Firebase emulator;
deploying to a real project waits for the owner's Firebase config.

### Decisions already made

| Question | Decision |
|---|---|
| Scope | Existing features only: match rewards, hourly / 12 h timed chests, chest slots, archer unlock / upgrade / select, tour select, daily deals, challenges, achievements. **Not now:** friends, gifts, ad rewards, purchase verification, signed loadouts |
| Offline (signed in, no connection) | Matches still play; their reports queue on the device and are granted on reconnect within the daily caps. Spending, claims and chest actions show "No connection" |
| Existing browser progress | **Start fresh on the server.** Local economy progress is not uploaded. No real players exist yet |
| Approach | One shared rules engine on both sides; the device predicts deterministic actions and the server confirms; random actions wait for the server |

### Out of scope

Remote Config (tables stay constants in `src/economy/data.ts`, shared by both sides), refunds,
analytics, Photon, deploying to a real project, any new screens.

## 2. Architecture

```
 phaser-game (browser)                         functions/ (Cloud Functions, Node 20)
 ┌──────────────────────────────┐   callable   ┌───────────────────────────────────┐
 │ scenes ──► economy (facade)  │ ───────────► │ eco({action, args})               │
 │            │                 │  {action,    │  └─ Firestore transaction:        │
 │            ├─ LocalEconomy   │   args}      │      read economy/{uid}           │
 │            │  (no Firebase)  │ ◄─────────── │      new Economy(state, serverNow,│
 │            └─ ServerEconomy  │ {result,     │                  crypto rng)      │
 │               (signed in)    │  state}      │      run action, write state      │
 │   shared: src/economy/*.ts   │              │   shared: ../phaser-game/src/     │
 └──────────────────────────────┘              │           economy/*.ts (bundled)  │
                                               └───────────────────────────────────┘
```

- **One rules engine.** `phaser-game/src/economy/economy.ts`, `data.ts`, `stats.ts` and
  `src/util/math.ts` are imported by the functions and bundled with esbuild. The rules exist once.
- **One callable function, `eco`.** The request is `{ action, args }`; the response is
  `{ result, state }`. One function instead of one per action keeps cold starts, deploys and
  permissions simple. The action list mirrors the `Economy` methods.
- **Server authority.** The server clock (`Date.now()` on the function) and a server random
  source (`crypto.randomInt`-backed) decide timers and rolls. The client's values are never
  trusted.

### 2.1 Actions

| Action | `Economy` method | Deterministic? |
|---|---|---|
| `load` | — returns state, creating a fresh one if missing | yes |
| `selectArcher` | `selectArcher(id)` | yes |
| `selectTour` | `selectTour(i)` | yes |
| `unlock` | `unlock(id, route)` | yes |
| `upgrade` | `upgrade(id)` | yes |
| `claimTimedChest` | **new** `claimTimedChest(kind)` (moved from `state/save.ts` `claimChest`) | yes |
| `startChest` | `startChest(i)` | yes |
| `buyCoinBundle` / `buyPickCards` / `buyGemCards` / `refreshDeals` | same names | yes (daily rotation is seeded by uid + day) |
| `claimChallenge` / `claimAchievement` | same names | yes |
| `reportMatch` | `reportMatch(ev)` | **no**: chest drop roll |
| `openChest` / `skipChest` | same names | **no**: chest contents roll |
| `rerollChallenge` | `rerollChallenge(id)` | **no**: new challenge roll |
| `reportMatches` | `reportMatch` for each queued event, in order | **no** |

Anything not in this table is refused with `unknown action`.

## 3. Data

### 3.1 `economy/{uid}` (new, server-write-only)

One document per player:

```ts
interface ServerEconomyDoc {
  coins: number; gems: number; totalXp: number; level: number; xp: number;
  wins: number; losses: number;
  rewardedMatchIds: string[];        // last 30, as today
  lastHourlyClaim: number; last12hClaim: number;   // ms, server clock
  eco: EcoState;                     // roster, chests, deals, challenges, achievements, totals
  character: ArcherId;               // selected archer (validated: must be owned)
  version: number;                   // +1 on every write
  updatedAt: Timestamp;
}
```

`firestore.rules`: `economy/{uid}` is **read-only** for its owner and not writable by any client.
Only the Admin SDK in the function writes it.

### 3.2 `profiles/{uid}` (existing cloud save, trimmed)

Keeps only preferences: `difficulty`, `displayName`, `prefsAt`, `updatedAt`. The economy
counters (`coins`, `gems`, `totalXp`, `wins`, `losses`, `lastHourlyClaim`, `last12hClaim`,
`rewardedMatchIds`, `character`) leave `profiles` and its rules. `src/account/merge.ts` merges
preferences only.

### 3.3 Device

- `profile` in `state/save.ts` keeps its shape, so screens don't change. When signed in, the
  economy fields are a **cache of the last server state**, overwritten by every server answer.
- `profile.pendingMatches: MatchEvent[]` (new, max 20): the offline queue. Every queued event
  carries a `matchId`.

## 4. Device side

### 4.1 Facade (`src/economy/index.ts`)

`economy` keeps today's synchronous API for reads and deterministic actions, so call sites
don't change. Its backend is picked at start:

- **`LocalEconomy`**: no Firebase config (today's dev setup and the local two-tab online test).
  The current behaviour, unchanged.
- **`ServerEconomy`**: Firebase configured and signed in. Wraps the same `Economy` class on the
  cached profile.

### 4.2 `ServerEconomy` behaviour

- **Start / sign-in:** `eco({action:'load'})` → replace the cached economy fields → profile-changed
  event (screens re-render as they do today). Until the first load answers, the cached state is
  shown.
- **Deterministic actions:** run `Economy` locally (instant UI and the same refusal reasons), then
  call `eco`. When the answer arrives, apply `state`. If the server refused while the device
  accepted, apply the server state and show a toast with the server's reason. That only happens
  with a stale cache or a tampered save.
- **Random actions** (`reportMatch`, `openChest`, `skipChest`, `rerollChallenge`): not predicted.
  They return a `Promise<Result>`. The four call sites (`ResultScene` reward strip, `ui/chests.ts`
  open and skip, `GoalsScene` swap) show a busy state ("…" on the button or strip) and render
  the server's result.
- **Offline:**
  - `reportMatch` with no connection appends to `pendingMatches`, and the result screen shows
    "Rewards when you're back online".
  - On reconnect (and on every successful `load`), `reportMatches` sends the queue. Entries are
    removed once the server answers.
  - Every other action fails fast with "No connection" and changes nothing.
- **Errors:** a timeout (8 s) or a function error counts as "no connection" for that action;
  nothing is applied locally for random actions; deterministic predictions roll back to the
  cached server state.

`LocalEconomy` gains async wrappers with the same signatures for the four random actions
(resolving immediately), so the call sites have one code path.

### 4.3 Google-link conflict

*Added while planning.* Today the conflict dialog can keep this device's progress over the
Google account's. With the economy on the server, the guest's economy lives under the guest uid.
"Keep this device" therefore asks the server for a one-time ticket (`transferOut`, 5-minute
expiry, stored in `transfers/{id}`, which clients can't access) before switching accounts. It then
redeems it as the Google uid (`transferIn`), which moves `economy/{guestUid}` to
`economy/{googleUid}`. Both actions live in `functions/src/index.ts`, not in the pure engine.

### 4.4 Emulator mode

`npm run dev:emulator` (Vite mode `emulator`, `.env.emulator` with a `demo-stick-archer` config
and `VITE_FIREBASE_EMULATOR=1`) connects Auth, Firestore and Functions to the local emulators.
This replaces the `?emulator=1` URL flag in §6.

### 4.5 Match IDs

`GameScene` already gives online matches a `matchId`. Practice and bot matches get one too
(`crypto.randomUUID()`), so a report sent twice (offline queue plus retry) is paid once.

## 5. Server side (`functions/`)

- **Layout:** `functions/src/index.ts` (callable `eco`), `functions/src/actions.ts` (action table:
  name → argument validation → `Economy` call), `functions/src/state.ts` (doc ↔ `EcoProfile`,
  fresh state for new players), `functions/test/*.test.ts`.
- **Runtime:** Firebase Functions v2 `onCall`, Node 20, region `us-central1` (change later if the
  owner prefers). Auth is required; the uid comes from the auth context, never from args.
- **Argument validation:** archer ids in `ARCHER_IDS`, slot indexes 0–3, tour indexes in range,
  route in `coins|gems|cards`, `MatchEvent` fields typed and bounded: scores 0–`score_to_win`,
  headshots and birds 0–50, mode in `online|bot|cpu`, matchId ≤ 64 chars. A bad argument →
  `invalid-argument`.
- **Transaction:** read `economy/{uid}` (create from `defaultEco()` plus starting balances if
  missing) → build the `Economy` with the doc as profile, server clock, server rng → run →
  `version++` → write → return `{result, state}`.
- **Match trust:** caps, one payment per `matchId` and the per-mode daily counters all run inside
  `reportMatch` on the server (they already exist in the engine). Online matches accept the
  reporting player's result within those caps (ECONOMY.md §13.2's two-report check comes with
  Photon).
- **Engine changes needed:** `claimTimedChest(kind)` moves into `Economy` from `state/save.ts`
  (same rules); `Economy` takes the rng in its constructor (already does); nothing else in the
  rules changes.

## 6. Testing

- Existing Vitest suites keep passing, plus new unit tests for `claimTimedChest` and the facade
  (with a fake `eco` transport covering prediction, rollback on refusal, the offline queue and
  the async random actions).
- **Emulator tests** (`functions/test`, Vitest + `firebase emulators:exec`, Auth and Firestore and
  Functions emulators):
  - `load` creates a fresh doc
  - an upgrade spends coins and cards
  - a refused upgrade leaves the doc unchanged
  - a reported match pays once per `matchId`
  - daily caps hold across calls
  - chest timers use the server clock
  - a client write to `economy/{uid}` is denied by the rules
  - a bad argument is rejected
  - an unknown action is rejected
- **Browser check:** run the game against the emulators (a `.env.emulator` config with a demo
  project id, `?emulator=1` to connect). Play a practice match and see the reward come from the
  server. Upgrade an archer, open a chest, then edit `localStorage` coins and confirm the next
  server answer overwrites them. Go offline in DevTools, play a match, come back online and see
  the queued reward granted.

## 7. Docs

- `phaser-game/docs/ECONOMY.md` §13.2: note the single `eco` callable and the action table; §14.1:
  `economy/{uid}` replaces the economy fields of `profiles/{uid}`.
- `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`: cloud save now holds preferences only; the economy
  lives in `economy/{uid}`.
- `Documentation/DECISIONS.md`: server-authoritative economy is built; progress starts fresh;
  one callable function.
- `phaser-game/README.md`: `functions/` layout and the emulator commands.
- `Documentation/PROJECT_DOCUMENTATION.md` §3: economy row → server-authoritative on the emulator,
  🟡 until deployed to a real project.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Bundling `phaser-game/src/economy` into functions pulls in browser-only code | The economy files import only `data.ts`, `stats.ts`, `util/math.ts` (pure). The esbuild bundle fails the build if a DOM or Phaser import sneaks in (`platform: node`, no externals for `src`) |
| Prediction and server disagree | Same code and the same seeded daily rotations; random actions aren't predicted. On disagreement the server wins and the device shows its reason |
| Cold starts make taps feel slow | Deterministic actions are instant on the device; only the four random actions wait |
| Blaze plan needed to deploy functions | The emulator needs no plan; deploying is a later step for the owner |
| Existing testers lose local progress | Accepted (owner decision); local mode without Firebase is unchanged |
