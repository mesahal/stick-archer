# Anti-cheat: match tickets, matched online reports, signed loadouts — design

**Date:** 2026-11-28 · **Status:** approved by the owner · **Builds on:** `2026-11-28-server-economy-design.md`

## 1. Goal and honest limits

Bot and practice matches are simulated on the phone, so the server can never know who really
won them. The goal is **bounded farming**: a modified client can earn at most what a dedicated
honest player earns (the daily caps in ECONOMY.md §7), never unlimited coins.

What this design does **not** stop:
- A hacked **host** in an online duel can still cheat inside that match (the host is the
  referee). Fixing that needs a server-run match; out of scope.
- Two accounts owned by the same cheater can agree on fake online results. They stay inside the
  daily caps.

Applies only when signed in (server economy). Without a Firebase config nothing changes.

## 2. Match tickets

A new `eco` action **`startMatch`** is called when a match starts:

| Mode | Args | Server does |
|---|---|---|
| `cpu` (practice), `bot` | `{ mode }` | creates a ticket `{ id, mode, issuedAt }` in the player's `economy` doc and returns `{ ok, matchId }` |
| `online` | `{ mode, matchId, opponentUid }` | registers the player in `matches/{matchId}` (see §3) |

Rules (`MIN_MATCH_MS = 20_000`, `TICKET_TTL_MS = 30 min`, `MAX_OPEN_TICKETS = 3`):

- `reportMatch` pays only with an **open ticket** for that `matchId`, reported **at least 20 s**
  after it was issued (5 rounds × the 1.6 s round lead + arrow flight) and **within 30 min**.
  The ticket closes on report. Existing daily caps and the paid-once-per-id rule still apply.
- At most 3 open tickets; a 4th evicts the oldest.
- A report **without a valid ticket** is **stats only**: wins/losses go up, nothing else — no
  coins, XP, chest, challenge or achievement progress (those pay out).
- **Offline matches pay nothing** (owner decision): offline play is practice only; it can't get a
  ticket, so its queued report is stats only when it reaches the server. The result strip says
  "Offline — no rewards, result recorded".

Device side: `GameScene` calls `economy.startMatch` when a practice or bot match begins and uses
the returned `matchId`; if it hasn't arrived by the end (offline / slow), the match reports with
a local id and is stats only. Not signed in: no tickets, the local engine as today.

## 3. Online duels: both reports must agree

Server-only Firestore doc `matches/{matchId}`:

```
{ players: [uidA, uidB], joined: { uidA: issuedAt, uidB: issuedAt }, reports: { [uid]: { won, scores, headshots, birds, at } } }
```

- **Register** (`startMatch` online): creates the doc with `players = [me, opponentUid]`, or adds
  `me` to `joined` if `me` is one of its players. A doc whose players don't include `me` →
  refused. Both players call it for the first match and for every rematch (new `matchId`).
- **Report** (`reportMatch` online):
  - Stats only unless **both** players joined and 20 s passed since the later join.
  - A **loss or draw** (`won: false`) pays at once (participation reward).
  - A **win** pays at once if the opponent already reported and the reports **agree** (opponent
    `won: false`, scores mirrored). If they **disagree** (both claim the win), the win is paid
    as a loss. If the opponent hasn't reported, the win goes to `pendingWins` in my `economy`
    doc and the result is `{ pending: true }`.
- **Settling pending wins** happens at the start of every `eco` call of that player: opponent
  reported → agree pays the win, disagree pays a loss; opponent silent for **5 min** → the win
  pays (they quit or forfeited — a forfeit leaver never reports).
- Device: on `{ pending: true }` the result strip shows "Confirming result…" and the facade
  re-sends the same report every 3 s for up to 15 s (idempotent); still pending → "Win reward
  arrives when confirmed". It arrives on the next server call.

## 4. Signed loadouts

- New `eco` action **`issueLoadout`** → `{ token }`: the server reads the player's selected
  archer and its level from their own `economy` doc and signs
  `{ uid, archer, level, exp: now + 10 min }` with **ECDSA P-256 / SHA-256** (Web Crypto, same
  code in Node and the browser). Token = `base64url(json) + '.' + base64url(signature)`.
- `MatchmakingScene` fetches a token before joining a room and puts it in `PeerProfile.loadout`.
- When paired, each client verifies the **opponent's** token (signature with the public key,
  `uid` matches the opponent's uid, archer matches, not expired). Valid → the token's level is
  used; missing or invalid → **level 1**. The verified profile is what `OnlineMatch` and
  `GameScene` use, so both sides compute the same stats.
- Keys: the private key is a Functions secret `LOADOUT_PRIVATE_JWK`; the public key is the client
  env `VITE_LOADOUT_PUBLIC_JWK`. The emulator uses a committed **dev key pair** (functions reads
  it when `FUNCTIONS_EMULATOR=true`; `.env.emulator` carries its public key) — never used in
  production. `npm --prefix functions run gen-loadout-key` prints a new pair for the owner.
- No public key configured (local mode) → loadouts aren't checked, as today.

## 5. Code layout

| File | Change |
|---|---|
| `phaser-game/src/economy/anticheat.ts` (new) | pure rules: ticket checks, match-doc registration, report agreement, pending-win settlement; constants |
| `phaser-game/src/economy/loadout.ts` (new) | `signLoadout`, `verifyLoadout`, token encoding (Web Crypto only) |
| `phaser-game/src/economy/protocol.ts` | `startMatch`, `issueLoadout` actions; `reportMatch(es)` go through `anticheat.ts`; `runAction` gets a context `{ matches }` and returns `matchWrites` |
| `phaser-game/src/economy/snapshot.ts` | `tickets`, `pendingWins` in the snapshot |
| `phaser-game/src/economy/economy.ts` | `recordResult(won)` (stats-only path) |
| `phaser-game/src/economy/remote.ts` | `startMatch`, `issueLoadout`, pending retry in `reportMatch` |
| `functions/src/index.ts` | reads the needed `matches/*` docs in the transaction, writes `matchWrites`; signs with the key |
| `phaser-game/firestore.rules` | `matches/{id}`: no client access |
| `phaser-game/src/scenes/GameScene.ts`, `MatchmakingScene.ts`, `ResultScene.ts` | ticket at start, loadout fetch/verify, strip texts |
| `phaser-game/src/net/protocol.ts` | `PeerProfile.loadout?: string` (no protocol version bump: optional field) |
| `phaser-game/src/account/firebaseBackend.ts` | Firebase app named per `?profile=` slot, so two test tabs are two players |

`src/net/match.ts` gameplay is unchanged; `OnlineMatch` takes the verified opponent profile as
an optional constructor argument instead of reading it from room props.

## 6. Testing

- Unit (`anticheat.test.ts`, `loadout.test.ts`, `protocol.test.ts`): ticket required, 20 s
  minimum, TTL, reuse refused, eviction; registration by both, outsider refused; agree, double
  win, loss pays at once, pending → settled by opponent report or 5-min timeout; stats-only
  path changes only wins/losses; sign → verify, tampered payload, wrong uid, expired.
- Emulator (`functions/test`): two users play an online duel (register, both report, winner
  paid once, loser paid a loss); a forged double win pays neither win; a ticket can't be reused;
  a report 1 s after `startMatch` is stats only; a loadout token verifies with the dev public key.
- Browser on the emulator: two tabs (`?profile=a`, `?profile=b`) play an online duel with
  `&autoplay=1`; each side paid once, the loser a participation reward; a practice match paid
  through a ticket; offline practice shows "Offline — no rewards, result recorded".
