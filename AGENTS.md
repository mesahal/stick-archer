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
