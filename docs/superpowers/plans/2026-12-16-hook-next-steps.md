# Hook Features — Next Steps Plan

> **For agentic workers:** follow `AGENTS.md` / `CLAUDE.md` first (definition of done, docs contract, shipping rules).
> Work on a branch, never on `main`. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Finish checking the three hook features (juice, wind tells, abilities) merged on 2026-12-16, fix what the
checks turn up, re-tune the computer opponent for abilities, and get the build ready for the owner to upload.

**Where things stand (2026-12-16, `main` at `8588123`):**
- Merged and pushed: `hook-juice` (`ce1555b`), `hook-wind-tells` (`6147c9d`), `hook-abilities` (`8588123`).
- Typecheck and 607 tests pass. No Firebase deploy was needed: functions bundle only `src/economy/*`.
- Wind cues default **on** (owner decision, `Documentation/DECISIONS.md` ~line 1995).
- Online protocol is `sa-4`. `PROTOCOL_VERSION` is part of the Photon app version (`src/net/factory.ts:24`) and the
  lobby key (`src/scenes/MatchmakingScene.ts:210`), so `sa-3` and `sa-4` players never meet.
- Browser checks so far: one tab against the computer only (QA run log rows of 2026-12-16 in
  `Documentation/QA_TEST_PLAN.md` §18).

**Not yet checked (this plan's work):**
- D28, D32, O31: online play in two tabs
- D34 with Aim assist **off**
- D27: Pause during a kill cam
- The full Smoke set (§3)
- Bot calibration with abilities
- Anything on a phone

**Tech:** Phaser 3.90, TypeScript, Vite, Vitest. Commands run in `phaser-game/`.

## Global constraints

- Never commit `phaser-game/.env.local` or keystores. Enable the hook once: `git config core.hooksPath .githooks`.
- Browser checks use the **local** dev server. Do not sign in, play or create accounts on the live project
  `stick-archer-ea654`. Use a throwaway `?profile=<name>`. For anything signed-in, use `npm run dev:emulator` with the
  emulators running. A plain `npm run dev` with `.env.local` talks to the live project; see QA run log 2026-12-14 (b).
- The browser pane may be hidden, and a hidden pane runs no frames. Step the game loop by hand with
  `window.__game.loop.step(t)` (see memory "Phaser Browser Testing").
- Do not add a wind number or icon to the HUD (`DECISIONS.md`, "No wind or gravity readout" and the Wind cues entry).
- Gameplay rule changes go in **both** referees: `src/scenes/GameScene.ts` (local) and `src/net/match.ts` (online).
  If a wire message changes, bump `PROTOCOL_VERSION` again.
- Do not touch `config/*` documents, live ads or anticheat modes.
- An agent cannot build or upload the Android app, or test on a real phone. Those are owner steps (Task 5).

---

### Task 1: Two-tab online checks (D28, D32, O31)

**Files:** none to change unless a bug is found. Log in `Documentation/QA_TEST_PLAN.md` §18, and bugs in §17.

**Setup:** start the dev server (`npm run dev`, or `preview_start` with the `seed` config, port 5173). Open two tabs:
- `http://localhost:5173/?profile=qa-a&net=local&autoplay=1`
- `http://localhost:5173/?profile=qa-b&net=local&autoplay=1`

These flags are the setup from QA Run 2: `net=local` uses the in-browser hub, and `autoplay=1` lets the computer play
each side. Give one profile an Epic or Legendary archer. A throwaway profile's save is in localStorage, so you can
edit it, or unlock the archer with coins in the Archers tab.

- [x] **Step 1: O31.** Play PLAY → Forest in both tabs until they match. Let the Epic/Legendary side fill its ring
  and fire Heavy Arrow or Split Shot. Expected:
  - arrows land the same on both screens;
  - HP and rings match on both screens after each hit;
  - a Common archer's armed Steady is spent too.

  Read the meters on both tabs with `javascript_tool`: get the `GameScene` from `__game.scene.getScene('Game')` and
  read its `abilityMeters` field.
- [x] **Step 2: D28.** Get a kill. Expected: ragdoll and kill cam on both tabs, and the next round's banner is not
  late on the other tab. Time `ROUND_START` on each tab and compare.
- [x] **Step 3: D32.** In a windy round, compare the guest's mirrored view with the host's. Expected: pennant and
  leaves blow the same way relative to the arrows on both.
- [x] **Step 4: version split.** Check that an `sa-3` client cannot meet an `sa-4` one. Change
  `PROTOCOL_VERSION` in one tab's build and do not commit it. A second dev server on another port with the edited
  constant is enough. Expected: the two never match, and each falls back to a bot.
- [x] **Step 5:** add a row to the §18 run log: what passed, what was seen, and what was **not** run.

### Task 2: Single-tab gaps (D34 aim assist off, D27 pause, Smoke set)

- [x] **Step 1: D34.** Use a Rare archer (Hawk Eye) with Settings → Aim assist **off**, arm the ability and draw.
  Expected: the 3-second dotted path, with wind, shows while drawing.
- [x] **Step 2: D27 pause.** Get a headshot kill, then press Pause during the slow-motion zoom, then Resume.
  Expected: normal speed after Resume (`scene.time.timeScale` and `tweens.timeScale` are both 1), and the next round
  starts on time.
- [x] **Step 3: D25 cap-and-clear by eye.** Confirm that the stuck arrows and ghost trails clear at the next round.
- [x] **Step 4: Smoke set S1–S7 (§3)** on a fresh `?profile=smoke-1216`. S7 (reload keeps coins, gems, XP and
  chests) matters most, because Settings gained `windCues`. Also load an **old** settings object without `windCues`
  in localStorage key `stickarcher.settings.v1`. Expected: it loads with Wind cues on.
- [x] **Step 5:** check at 20:9 (1000×450) and 4:3 (800×600). The ability button above FIRE must not overlap FIRE,
  the charge meter or the pause button.
- [x] **Step 6:** add a row to §18.

### Task 3: Fix what Tasks 1–2 found

For each bug:
- [ ] write a failing Vitest test where the logic is testable (`src/game/*`, `src/net/match.test.ts`);
- [ ] fix it in **both** referees if it is a rule;
- [ ] run `npm run typecheck` and `npm test`;
- [ ] re-run the failing QA case;
- [ ] mark the bug fixed in §17.

If nothing was found, skip this task.

**Result 2026-12-16:** Tasks 1–2 found no bug; nothing to fix, task skipped.

### Task 4: Re-tune the computer opponent for abilities

The bot win-rate calibration (`npm run calibrate:ai`, `scripts/calibrate-ai.ts`) was last run before abilities.
Heavy (+30% damage, no wind) and Split (3 arrows) make Epic/Legendary computers stronger.

- [x] **Step 1:** run `npm run calibrate:ai` and save the output to the scratchpad.
- [x] **Step 2:** compare each tour's win rate with the target band in the script or `src/game/ai.ts`. If abilities
  push a band out of range, tune **only** the AI side:
  - when it arms (`AI_ARMS` in `src/game/abilities.ts` and the arming logic in GameScene);
  - its accuracy or reaction values.

  Do not change the ability numbers players get.
- [x] **Step 3:** if you change any number, update `Documentation/PROJECT_DOCUMENTATION.md` §4–5, add a QA row, and
  re-run typecheck and tests.

**Result 2026-12-16:** `npm run calibrate:ai` printed 47.4 / 54.6 / 61.6% before and after the ability code; no tuning number changed. `duelSim` has no abilities and the script has no per-tour bands, so the Heavy/Split strength question is still open (QA §18).

### Task 5: Release prep (agent part, then owner part)

**Agent:**
- [x] **Step 1:** bump `phaser-game/package.json` `version` (minor, e.g. 1.1.0 → 1.2.0). The Android `versionCode`
  comes from it (`android/app/build.gradle:16`).
- [x] **Step 2:** run `npm run release:check` and fix what it reports. It must not print secrets.
- [x] **Step 3:** write the release notes:
  - player-facing ones in `Documentation/PLAY_STORE_RELEASE.md`, or wherever that file keeps notes;
  - one line warning that **online play needs the update**, because older builds are on `sa-3` and see only bots.
- [x] **Step 4:** ship per `CLAUDE.md` §5: merge to `main`, push. Firebase deploy is needed only if something
  outside `src/game`, `src/net`, `src/scenes` and `src/ui` changed. Record in `PROJECT_DOCUMENTATION.md` §3 what is
  merged and what has not been seen live.

**Owner (the agent lists these in its report; it does not do them):**
- [ ] `npm run android:release` → upload `app-release.aab` to the closed test track.
- [ ] On a real phone: D25–D38 by touch (ability button reach with the thumb, kill cam frame rate, leaves cost on a
  low-end phone), and the real-phone checklist in QA Run 13 (O26–O30).
- [ ] Two phones on the new build: one O31 match.
- [ ] Decide after a few days of testers whether the kill cam length (`KILLCAM` in `src/game/killcam.ts`) and the
  ability strengths feel right.

---

## Done means

- Tasks 1, 2 and 4 each have a run-log row in §18 that says plainly what was **not** run.
- Every bug found is either fixed with a test or listed open in §17.
- `npm run typecheck` and `npm test` pass on the merged `main`.
- The report says what was merged and pushed, and lists the owner steps from Task 5 as not done.
