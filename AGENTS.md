# Stick Archer — Agent Entrypoint

> Vendor-neutral entrypoint for any AI coding agent (Claude, Cursor, etc.).
> `CLAUDE.md` is a symlink to this file — edit here, not there.

**Engine:** Unity 2022.3.55f1 LTS · C# · Photon PUN2 (online) + fully local Practice mode.
No test framework and no CI are wired up yet (see `Documentation/ARCHITECTURE.md` §Testing strategy) —
don't claim test coverage that doesn't exist.

## 1. New session? Read in this order

1. **This file** — process, definition of done, docs-update contract.
2. [`Documentation/PROJECT_DOCUMENTATION.md`](Documentation/PROJECT_DOCUMENTATION.md) §3 (Implementation Status Matrix) — what's actually built vs planned. This is the single status source of truth; don't trust dates in other docs over this one.
3. [`Documentation/ARCHITECTURE.md`](Documentation/ARCHITECTURE.md) — code structure, dual online/local pattern, RPC surface.
4. Task-dependent deep dive: [`Documentation/GAMEPLAY_SYSTEMS.md`](Documentation/GAMEPLAY_SYSTEMS.md) for combat/physics/rounds, `designs/specs/*.md` + [`designs/DESIGN_CONSISTENCY.md`](designs/DESIGN_CONSISTENCY.md) for UI/screens, [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) for conventions and pitfalls.

Full doc index and audience map: [`Documentation/README.md`](Documentation/README.md).

For **non-obvious "why"** behind a piece of code (reverted approaches, deliberate trade-offs), check [`Documentation/DECISIONS.md`](Documentation/DECISIONS.md) before re-litigating it.

## 2. Definition of done

Before reporting any change as complete:

- [ ] Project compiles with no new Console errors/warnings in the Unity Editor.
- [ ] If you touched a gameplay class that has an online/local pair (`Archer`↔`ArcherLocal`, `Arrow`↔`ArrowLocal`, `GameManager`↔`PracticeGameManager` — see `docs/CONTRIBUTING.md` "Dual Mode Pattern"), **both variants were updated**, not just one.
- [ ] Relevant docs updated in the *same* change — see the docs-update contract below. Don't leave `Documentation/PROJECT_DOCUMENTATION.md` §3 or `Documentation/README.md`'s status sections describing a state the code has moved past.
- [ ] Behavior manually verified in Play mode (Practice/VS Computer requires no Photon setup) — describe what you observed, or say plainly that you couldn't verify and why.
- [ ] Status reporting is honest: use 🟡 partial when only part of a feature works. Don't round a partial result up to ✅.

There is no automated test suite or CI to lean on (tracked as roadmap Phase P5 in `PROJECT_DOCUMENTATION.md`) — manual Play-mode verification is currently the only correctness signal, so don't skip it.

## 3. Docs-update contract

If you change… | …update
---|---
Gameplay rules/formulas (damage, charge, wind, scoring) | `Documentation/GAMEPLAY_SYSTEMS.md`, and `PROJECT_DOCUMENTATION.md` §3 if it changes feature status
A manager/class relationship, scene bootstrap flow, or adds a new `[PunRPC]` | `Documentation/ARCHITECTURE.md` (including its RPC surface table)
A screen's UI (HUD, menus, modals) | The matching `designs/specs/NN_*.md`, plus `designs/DESIGN_CONSISTENCY.md` if you introduce a new shared token/component
Naming/architecture conventions, new arena/VFX/SFX pattern | `docs/CONTRIBUTING.md`
Feature completion status (any phase in the roadmap) | `Documentation/PROJECT_DOCUMENTATION.md` §3 only — it's the single source of truth; other docs should link to it, not restate status
A deliberate reversal of a prior approach, or an on/off default that isn't self-explanatory from the code | `Documentation/DECISIONS.md`

`Documentation/PROJECT_DOCUMENTATION.md` is the **one** status doc. Every other doc should link to its status matrix rather than keep its own copy — duplicated status tables are how docs drift (see `Documentation/DECISIONS.md` for a real example that was found and fixed).

## 4. Git hooks

A local pre-commit hook lives in `.githooks/pre-commit` and is wired via `git config core.hooksPath .githooks`. It blocks committing the Photon secret asset and warns when only one side of a dual-mode pair changed. If hooks aren't firing, run that `git config` command once.
