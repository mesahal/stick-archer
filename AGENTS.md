# Stick Archer — Agent Entrypoint

> Vendor-neutral entrypoint for any AI coding agent (Claude, Cursor, etc.).
> `CLAUDE.md` is a symlink to this file — edit here, not there.

**Stack:** TypeScript · Phaser 3.90 · Vite · Vitest · Firebase (accounts, cloud save). The game
lives in `phaser-game/`; run `npm install` and `npm run dev` there. There is no CI yet.

## 1. New session? Read in this order

1. **This file** — process, definition of done, docs-update contract.
2. [`Documentation/PROJECT_DOCUMENTATION.md`](Documentation/PROJECT_DOCUMENTATION.md) §3 (Implementation Status Matrix) — what's actually built vs planned. This is the single status source of truth.
3. [`phaser-game/README.md`](phaser-game/README.md) — commands and code layout.
4. Task-dependent deep dive: [`phaser-game/docs/ECONOMY.md`](phaser-game/docs/ECONOMY.md) for coins/cards/chests/shop/goals, [`phaser-game/docs/ONLINE_AND_ACCOUNTS.md`](phaser-game/docs/ONLINE_AND_ACCOUNTS.md) for online duels and cloud save, `designs/specs/*.md` + `designs/*.svg` for screen layouts.

For **non-obvious "why"** behind a piece of code (reverted approaches, deliberate trade-offs), check [`Documentation/DECISIONS.md`](Documentation/DECISIONS.md) before re-litigating it.

## 2. Definition of done

Before reporting any change as complete:

- [ ] `npm run typecheck` and `npm test` pass in `phaser-game/`.
- [ ] Gameplay rules that apply in both local and online play were changed in both places: the local referee in `src/scenes/GameScene.ts` and the online referee in `src/net/match.ts`.
- [ ] Behavior checked in the browser (`npm run dev`; `?profile=<name>` gives a throwaway save slot) — describe what you observed, or say plainly that you couldn't verify and why.
- [ ] The **Smoke** set and the touched area's P0/P1 cases in [`Documentation/QA_TEST_PLAN.md`](Documentation/QA_TEST_PLAN.md) pass; log the run there (§18) and any bug found (§17).
- [ ] Relevant docs updated in the *same* change — see the contract below.
- [ ] **Shipped** (§5): merged to `main`, pushed, and deployed to production — or the report says plainly what blocked it.
- [ ] Status reporting is honest: use 🟡 partial when only part of a feature works. Don't round a partial result up to ✅.

## 3. Docs-update contract

If you change… | …update
---|---
Gameplay rules/formulas (damage, charge, wind, scoring) | `Documentation/PROJECT_DOCUMENTATION.md` §4–5
Economy numbers or rules | `phaser-game/docs/ECONOMY.md`
Online protocol, match referee, accounts or cloud save | `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`
Code layout, commands or setup | `phaser-game/README.md`
A feature's expected behaviour, or a new feature | Its cases in `Documentation/QA_TEST_PLAN.md`
Feature completion status | `Documentation/PROJECT_DOCUMENTATION.md` §3 only — other docs link to it, not restate it
A deliberate reversal of a prior approach, or an on/off default that isn't self-explanatory from the code | `Documentation/DECISIONS.md`

## 4. Secrets and git hooks

`phaser-game/.env.local` (Firebase config) and keystores must never be committed. A pre-commit
hook in `.githooks/pre-commit` blocks them; enable it once with
`git config core.hooksPath .githooks`.

## 5. Shipping: every task is merged to `main` and deployed to production

A task is not finished until it is merged to `main`, pushed to `origin`, and deployed to the live project
`stick-archer-ea654` (the `prod` alias; never plain `default`, which is the emulator). The owner has given this as a standing
instruction: do it without asking each time. Work on a branch while building, never directly on `main`.

1. **Gate.** The Definition of done above passes, then re-run `npm run typecheck` and `npm test` in `phaser-game/` (and
   `npx tsc --noEmit` plus the emulator tests in `functions/` if you touched `functions/` or shared code) **on the merged result**.
2. **Merge and push.** Merge the branch into `main`, delete the branch (and its worktree), scan the diff for secrets
   (`.env*`, keystores, service-account files; §4), then `git push origin main`.
3. **Deploy only what changed**, with `firebase deploy --project prod --only …`:
   - `functions` — anything in `functions/`, or in `phaser-game/src/economy/`, `src/game/` or other code the function bundles;
   - `firestore` — `phaser-game/firestore.rules`, `firestore.indexes.json`;
   - `hosting` — anything in `site/`.
   A documentation-only task has nothing to deploy. JDK 21 is needed for the emulator tests.
4. **Check it.** `firebase functions:list --project prod` shows what you expect, and `firebase functions:log --project prod`
   has no new errors. Record the deploy (date, what, and what has *not* been exercised live) in
   `Documentation/PROJECT_DOCUMENTATION.md` §3, then push that docs commit too.
5. **Report.** Say what was merged, pushed and deployed, and what was not. Never claim "live" for something only the
   emulator has seen.

What an agent cannot ship, and says so instead: Android builds and Play Console releases (the app reaches players only after the
owner builds and uploads it), secrets, and Cloud console or `gcloud` steps (the `gcloud` CLI is usually not signed in).

Guardrails that this rule does not override:
- A deploy never flips data switches: do not turn on live ads (`config/ads.live`), change `config/anticheat` modes, or touch
  other `config/*` documents unless the task is exactly that.
- Do not create accounts, make purchases or play matches on the live project to "test" a deploy unless the owner asks; read-only
  checks (function list, logs) are enough.
- If tests fail, the deploy errors, or the logs show new errors: stop, do not force or retry blindly, do not leave a half-deployed
  state unreported. Fix it or say what is broken. If it is a risky or hard-to-undo change (a data migration, a rules change that
  could lock players out), say so in the report before deploying.
- One task, one deploy: do not batch unrelated finished work into someone else's deploy without saying so.
