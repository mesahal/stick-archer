# Bots that play like people (play style)

**Date:** 2026-12-13 · **Status:** design, not built · **Follows:** `2026-12-13-bot-players-design.md` (profiles, friends, admin tag; built). This one covers how a bot *plays*.

## Goal

A bot's play must look human on screen and agree with its profile: a bot whose record says ~54% wins should win about that often. Owner choices: look human **and** match the profile; accuracy fixed per bot (no catch-up or rubber-banding); queue wait left as it is (already a fresh random 10–15 s per search).

## What gives a bot away today (`phaser-game/src/game/ai.ts`)

1. The bow does not sway. A human's bow oscillates between its min and max angle and is released when the angle looks right; the AI steers `aimOverride` straight to the solved angle.
2. Shots are too clean: full power first, one reaction-delay range per tier, accuracy from three tiers chosen by the bot's *level* (`AI_TUNING`), not from the bot's stored `skill`.
3. No hesitation, slumps or recovery.

## Design

**A human-like player model** replaces solve-then-steer for server-played accounts. Made-up local opponents (no account) and Practice keep the existing tiers.

- **Sway riding.** The bot's bow follows the same sway as a human's (`aimOverride = null`). It starts a charge when it decides to shoot and releases when the sway angle is within a tolerance of the solved angle (`solveShot`, unchanged). Tolerance is the bot's skill parameter; a mistimed release (a few degrees off) happens with a small, skill-dependent chance.
- **Power habit.** Each bot has a habit drawn from its seed: mostly full draw, or a spread of draws. Short charges are chosen when the solver needs them (as now) and otherwise by habit, never a perfectly constant value.
- **Reaction.** Each bot has its own reaction range (centre and spread from its seed), re-drawn per shot.
- **Form.** A hidden value drifts slowly over a match (a bounded random walk) and shifts tolerance and mistiming chance a little, so a bot has hot and cold stretches. It does not read the score.
- **Skill → parameters.** One table maps the bot's stored skill (0.42–0.62) to tolerance, mistiming chance and the reaction centre. The table is **calibrated by simulated duels**: a bot of skill *s* wins about *s* of the time against the current Normal AI at equal Power (the calibration reference; it is not a promise about any human). Calibration is a script plus a test that pins the table and fails if the AI changes enough to move the rates.
- **Seed.** Everything per-bot (power habit, reaction centre and spread) is derived from the bot's id, so the same bot always plays the same way.

## Wiring

- The server (`startMatch` bot branch, `economy/protocol.ts`) adds one neutral field to the bot it hands out, `play: { s: number }` where `s` is its skill, alongside the existing `uid`. The client derives habit and reaction from the bot's `uid`.
- `GameScene` builds `AIController` with a `PlayStyle` when `opponent.play` exists; otherwise the existing `difficulty` tier. The online referee (`net/match.ts`) is not touched: bot matches run locally. Friend duels against a bot use the same path.
- New pure module `game/playStyle.ts`: `playStyleFor(skill, uid)`, `releaseTolerance`, `nextForm`, the calibrated table. `ai.ts` gains the sway-riding branch.

## Tests and checks

- Unit: the table is monotonic (higher skill, tighter tolerance, fewer mistimes); the same uid always gives the same style; release only happens when sway is within tolerance; power spread over many shots is neither constant nor uniform; form stays inside its bounds.
- Calibration test: simulated duels (many seeds, equal Power) put each skill's win rate within ±4 points of the skill.
- Browser: watch a bot's bow sway and fire in a bot duel and in a friend duel; compare against the existing tiers (Practice) on screen.
- Docs: `PROJECT_DOCUMENTATION.md` §5 (AI), `ONLINE_AND_ACCOUNTS.md` §2.1, a QA case, a `DECISIONS.md` entry.

## Known limits

- The `play.s` number and the sway-riding behaviour are visible to anyone reading the app or its network traffic; the aim is players who cannot tell.
- Calibration is against the current Normal AI, not human players; real win rates vs humans depend on the human and are only checked by watching the record on the admin panel over time.

## Out of scope

Rubber-banding or any score-based adaptation, changing Practice difficulty, changing the 10–15 s queue wait, bots reacting to chat or emotes (none exist).
