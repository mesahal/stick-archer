# Re-keying the 60 server bots (new ids, roster as data)

**Date:** 2026-12-20. **Decision (owner):** "do migration". Closes gap G14 of `plans/2026-12-20-bot-realism-plan.md` and is the prerequisite for roster growth (T3.2).

## 1. The leak (checked 2026-12-20)

Built the web bundle (`vite build`, the same bundle Capacitor packs into the Android app) and searched it. **Found:** `ROSTER_SEED` (5904300), the multiplier 7919 and the 62-character alphabet, i.e. the whole of `botId(n)`, plus `Array.from({length: 60}, botId)`. Anyone who unpacks the app can list all 60 bot uids. **Not found:** the handle list and `makeBot`, so names and stats are not leaked, only the ids.
Cause: `src/game/playStyle.ts` imports `hashStr` from `economy/bots.ts`, which drags the module (and its top-level `BOT_IDS`) into the client.

Why ids matter: the id is a bot's identity everywhere. With the list, a script can tell which opponent, friend or leaderboard row is a bot.

## 2. Goal and non-goals

- After the migration no document in Firestore contains an old (computable) bot id, and no code in a shipped bundle can produce a live bot id. Old app builds still contain the formula, but it then yields ids that exist nowhere.
- Each bot keeps its name, record, level, archer, friends, code, matches and behaviour. A player who is friends with a bot is still friends with it; their friend code still works.
- **Non-goals:** hiding bot skill in traffic (T4.2); changing any bot's behaviour; touching `adminLog` (admin-only history; see §7).

## 3. Design

### 3.1 Roster becomes data
New doc `bots/_roster` (server-only, rules deny clients): `{ v: 1, ids: string[], migratedAt?: number }`. All server code asks for the roster through `loadRoster(db)` (module cache, 60 s TTL) which returns a `Set<string>`; `BOT_IDS`, `isBotId` and `botId(n)` leave `economy/bots.ts` and the client bundle (move to `functions/src/botIds.ts`). `playStyle.ts` imports `hashStr` from a new `economy/hash.ts` so `bots.ts` never reaches the client again. A bundle test fails the build if the client bundle contains `ROSTER_SEED` or `botId`.
Call sites to convert (found by grep): `botRoster.ts`, `admin.ts` (2), `adminViews.ts` (5), `botFriends.ts` (2), `index.ts` (6), and `protocol.ts`'s `ctx.bots` (already a passed-in list).

### 3.2 Behaviour pinned to a stored seed
Several behaviours are derived from `hashStr(id)`: friend friendliness, friend answers, gift rolls, `lapsed`, synthetic history. A new id would change every one of them. So `BotDoc` gets `traitSeed: string` = the **old** id, set once by the migration (and, for new bots, equal to their own id). Those derivations switch to `hashStr(doc.traitSeed ?? id)`. A unit test pins outputs for all 60 old ids before and after.

### 3.3 New ids
28 characters from `crypto.randomBytes`, same alphabet and shape as a Firebase uid, generated once and stored in a map `{ oldId: newId }` inside the migration's own state doc (`bots/_migration`), so a rerun reuses the same ids.

### 3.4 What references a bot id (to rewrite)

| Where | What is rewritten |
|---|---|
| `bots/{id}` | copy to the new id (+ `traitSeed`), delete the old |
| `social/{botId}` | copy to the new id (it holds the bot's `code` and its friends) |
| `codes/{code}` | `{ uid }` points at the new id; the code string does not change |
| `social/{human}` | keys in `friends`, `requestsOut`, requests in, gift inbox entries and `pending` that name a bot |
| `economy/{human}` | `recentBots[]`, `tickets[].botId`, `boardBot`, `botLog` keys |
| `matches/*` | `players[]`, `winner`, keys of `payouts` and `reports` (90-day TTL, small); ids that start `b-` are ticket ids, not bot ids, and stay |
| `leaderboards/{week}/players/{botId}` | copy to the new id and delete the old, for every retained week |
| `invites/*` | `from` / `to` |
| Cloud Tasks | pending delayed answers carry the old id: drain before the run (wait out the 60 s window; the run refuses if tasks are queued) |

The list is built from a **scan**, not from memory: the dry run greps every collection's documents for any of the 60 old ids (as a key or a value) and fails the run if it finds one in a place not in this table.

### 3.5 Order of work
1. **Release A (functions + hosting + web build): roster as data with the identity roster** (ids = the old ids), `traitSeed` support, bundle test. Behaviour does not change. Ship the app build that no longer contains the seed.
2. **Script** `functions/scripts/rekey-bots.mjs`: `--dry-run` (default) prints the full change set and writes every document it would change to a local backup JSON; `--apply` needs `--project prod` and a typed confirmation; resumable, idempotent (every step checks "already new"), batched (400 writes).
3. **Emulator test**: seed 60 old bots, human friends, requests, gifts, matches, board rows, codes; run the script; assert (a) no old id anywhere (a recursive scan of every document), (b) each human's friend count and each friend code are unchanged, (c) bot docs equal the originals except id and `traitSeed`, (d) friendliness/answers equal before and after, (e) a second run writes nothing.
4. **Production dry run** (read-only) and review of the counts.
5. **Production apply**, with the owner's go-ahead at a quiet hour: pause `botsTick`/`botFriendsPing` (set a `config/bots.paused` flag the jobs honour; the run sets it and clears it), wait for Cloud Tasks to drain, rewrite, flip `bots/_roster.ids` to the new ids in one write, run the verification scan, resume.
6. Delete the old docs after one verified day (the script leaves them as `deleted:true` stubs until then; they hold no data a client can read).

## 4. Risks and how each is handled
- **Data loss / half-run:** local backup of every changed doc before writing; idempotent steps; the old docs stay until verified. Not undone by Firestore itself (no point-in-time recovery enabled that I know of; **Verify:** enable PITR or a scheduled export before the apply).
- **A request in flight during the flip:** a client sends an old id and gets "unknown player" (a toast). Rare and harmless; humans' friend lists are rewritten before the flip so the next load shows new ids.
- **App caches:** if the app caches a friend list with bot ids, that list refreshes on next load. **Verify first:** whether `social` state is cached across launches.
- **Behaviour drift:** guarded by `traitSeed` and the equality test.
- **Someone already harvested the old ids:** they become dead ids. They cannot learn the new ones from the app.
- **The leak returns:** the bundle test.

## 5. Production safeguards (CLAUDE.md §5)
This is a data migration, so it is called out before deploying: it rewrites live player documents. It runs only after the owner says go, never as part of an ordinary deploy, and the report says what it touched and what was not exercised live. No `config/ads` or `config/anticheat` is touched; the only `config/bots.paused` flag is set and cleared by the run.

## 6. Tests
`bots.test.ts` (traitSeed pins), a roster loader test, the bundle test, `functions/test/rekey.emulator.test.ts` (§3.5 step 3), existing bot, social and admin emulator suites, `phaser-game` typecheck and tests, QA plan cases (AD38 roster, AD39 migration walk-through).

## 7. Left as is, on purpose
`adminLog` rows keep old ids as `target` (admin-only history, not readable by clients); the admin panel resolves a bot by name or new id. Old `matches` outside the 90-day window are already deleted by TTL.

## 8. Runbook (built 2026-12-20; the live apply has NOT been run)

Code: `functions/src/rekey.ts` (logic), `functions/scripts/rekey-bots.ts` (CLI), `functions/test/rekey.emulator.test.ts` (8 cases), pause flag `config/bots.paused` honoured by `botsTick`, `botFriendsPing`, `botAnswerInvite`. Run from `functions/`:

1. **Before anything:** enable point-in-time recovery for the Firestore database (or take an export; this needs `gcloud`, which is usually not signed in here), and make sure the deployed functions include the release with `bots/_roster` and the pause flag. Pick a quiet hour (check the Dashboard's active players by hour).
2. **Dry run on live** (read-only, writes a local backup file of what would change; needs `gcloud auth application-default login`):
   `npx vite-node scripts/rekey-bots.ts -- --project stick-archer-ea654`
   Read the counts. `unexpected` must be empty; if a collection other than bots, social, economy, matches, invites, codes, leaderboards holds an old id, the apply refuses to run until it is understood.
3. **Apply** (asks you to type the project id): `... --apply`. It pauses the bot jobs, rewrites, flips the roster, waits 75 s for function instances to drop the old roster, runs a second pass, verifies, and resumes the jobs. It takes a minute or two. A crash is finished by running it again (the old-to-new map is saved in `bots/_rekey` first).
4. **Check:** Admin -> Players (bots listed, names intact), a human's Friends card (the bot friend is still there), Games, Leaderboard; `firebase functions:log --project prod` has no new errors; next hourly `botsTick` plays bots again.
5. **Finalize** after a day: `... --finalize` deletes the old `bots/{old}` and `social/{old}` documents. The backup file from step 3 keeps their content; **keep it outside the repo** (`rekey-backup/` is git-ignored; it holds player data).
6. **Rollback before finalize:** put the old ids back in `bots/_roster.ids` (the old docs still exist) and restore the changed documents from the backup file. After finalize, restore from PITR or the export.

What the emulator test proves: a dry run changes nothing; after the apply no document anywhere mentions an old id (the new bot docs keep it only in `traitSeed`); friend lists, codes, gifts, recent bots, tickets, match records, invites and board rows follow the bots; a bot's record and derived behaviour are identical; a second apply writes nothing; an old id in an unexpected collection stops the run; finalize removes the rest. What it does not prove: behaviour under real traffic during the minute of the run, and the production data shape (the dry run is how that is checked).
