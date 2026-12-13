# Bots that play like people — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a server-played account shoot like a person (its bow rides the sway, power and timing vary, hot and cold stretches) with accuracy that follows its stored skill.

**Architecture:** A pure `ShotPlanner` state machine (new `game/playStyle.ts`) decides when to start a draw and when to release, from the bot's `PlayStyle` (derived from its skill and uid) and the live sway angle; `AIController` uses it when a style exists and keeps the old steering path otherwise. A pure duel simulator (`game/duelSim.ts`) calibrates the skill→style table so a bot of skill *s* wins about *s* of the time against the current Normal AI. The server adds one field (`play: { s }`) to the bot it hands out.

**Tech Stack:** TypeScript, Phaser 3 (only in `GameScene`/`archer.ts`), Vitest, the shared ballistics (`game/ballistics.ts`), the `eco` function (`functions/`, via `economy/protocol.ts`).

Spec: `docs/superpowers/specs/2026-12-13-bot-play-style-design.md`.

## Global Constraints

- No Phaser imports in `game/playStyle.ts` or `game/duelSim.ts` (they must run in plain Vitest, like `solveShot`).
- Made-up local opponents (no account), Practice and the `?autoplay=1` test mode keep the existing `AI_TUNING` tiers unchanged.
- The online referee (`net/match.ts`) is not touched: bot matches run locally; friend duels against a bot use the same path.
- Accuracy is fixed per bot: nothing reads the score. The hidden "form" drifts only by a bounded random walk.
- Per-bot habits (power, reaction) derive from the bot's uid, so the same bot always plays the same way.
- `npm run typecheck` and `npm test` in `phaser-game/` pass; `functions` typechecks and its emulator tests pass (CLAUDE.md §2).
- Docs in the same change: `PROJECT_DOCUMENTATION.md` §5 (AI) and §3 row, `ONLINE_AND_ACCOUNTS.md` §2.1, `QA_TEST_PLAN.md`, `DECISIONS.md`.
- Nothing is deployed. Work on a branch (`bot-play-style`), not on `main`.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Paths are relative to the repo root; the app lives in `phaser-game/`.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/game/ai.ts` (modify) | Expose `solveAt` (one charge) and an angle `range`; `AIController` gets an optional `PlayStyle` and a sway-riding path |
| `phaser-game/src/game/playStyle.ts` (new) | `PlayStyle`, `playStyleFor`, `CALIBRATION`, `nextForm`, `ShotPlanner` |
| `phaser-game/src/game/duelSim.ts` (new) | Headless duel simulation: style bot vs the Normal AI, win rates |
| `phaser-game/scripts/calibrate-ai.ts` (new) | Prints win rate per skill for tuning `CALIBRATION` |
| `phaser-game/src/economy/protocol.ts`, `bots.ts` types (modify) | The handed-out bot carries `play: { s }` |
| `phaser-game/src/economy/remote.ts`, `scenes/GameScene.ts`, `scenes/MatchmakingScene.ts` (modify) | Carry `play` through; build the style |

---

### Task 1: Solver can aim at one charge and within the sway range

**Files:**
- Modify: `phaser-game/src/game/ai.ts` (`solveShot`)
- Test: `phaser-game/src/game/game.test.ts`

**Interfaces:**
- Produces:
  - `solveAt(origin: Vec, facing: 1 | -1, target: Vec, zones: HitZones, env: Env, solids: Rect[], charge: number, speedMul = 1, range: [number, number] = [-20, 80]): { angle: number; err: number }`
  - `solveShot(..., speedMul = 1, range: [number, number] = [-20, 80])` — same behaviour as before when `range` is omitted; with `range` it sweeps only that interval.

- [ ] **Step 1: Write the failing tests** (append to the `AI solver` describe in `game.test.ts`, importing `solveAt` and `SWAY`)

```ts
  it('solveAt finds an angle for a chosen charge, and the range limits the sweep', () => {
    const L = generateArena(42);
    const env = envFor(L);
    const origin = bowPointFor(feetOf(L, 0), 1);
    const zones = zonesFor(feetOf(L, 1), -1);
    const target = centerFor(feetOf(L, 1));
    const at = solveAt(origin, 1, target, zones, env, L.solids, 1);
    const full = solveShot(origin, 1, target, zones, env, L.solids);
    expect(at.angle).toBe(full.angle); // solveShot starts from the full-power search
    const narrow = solveAt(origin, 1, target, zones, env, L.solids, 1, 1, [SWAY.minDeg, SWAY.maxDeg]);
    expect(narrow.angle).toBeGreaterThanOrEqual(SWAY.minDeg);
    expect(narrow.angle).toBeLessThanOrEqual(SWAY.maxDeg);
    const none = solveAt(origin, 1, target, zones, env, L.solids, 1, 1, [70, 80]);
    expect(none.angle).toBeGreaterThanOrEqual(70);
    expect(none.err).toBeGreaterThan(0); // nothing in a range that cannot reach
  });

  it('solveShot with the sway range never returns an angle a human cannot reach', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const L = generateArena(seed);
      const env = envFor(L);
      const best = solveShot(bowPointFor(feetOf(L, 0), 1), 1, centerFor(feetOf(L, 1)), zonesFor(feetOf(L, 1), -1), env, L.solids, 1, [SWAY.minDeg, SWAY.maxDeg]);
      expect(best.angle).toBeGreaterThanOrEqual(SWAY.minDeg);
      expect(best.angle).toBeLessThanOrEqual(SWAY.maxDeg);
    }
  });
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/game/game.test.ts`
Expected: FAIL (`solveAt` is not exported).

- [ ] **Step 3: Implement** — in `ai.ts` replace the body of `solveShot` with a shared `solveAt` and a `range` parameter:

```ts
/** Best angle (deg) for one charge, sweeping `range` in 0.5° steps; err 0 = lands on a hit zone. */
export function solveAt(
  origin: Vec,
  facing: 1 | -1,
  target: Vec,
  zones: HitZones,
  env: Env,
  solids: Rect[],
  charge: number,
  speedMul = 1,
  range: [number, number] = [-20, 80],
): { angle: number; err: number } {
  // Where a run of angles all land on the opponent, aim at the middle of the longest run: the first
  // hitting angle only grazes the feet (15 dmg), and the middle keeps hitting under noise.
  let best = { angle: Math.max(range[0], Math.min(range[1], 30)), err: Infinity };
  let run: number[] = [];
  let bestRun: number[] = [];
  for (let a = range[0]; a <= range[1]; a += 0.5) {
    const v = velocityFor(a, facing, speedForCharge(charge, speedMul));
    const err = shotError(origin, v, env, solids, target, zones);
    if (err < best.err) best = { angle: a, err };
    if (err === 0) {
      run.push(a);
      if (run.length > bestRun.length) bestRun = run;
    } else {
      run = [];
    }
  }
  if (bestRun.length) best = { angle: bestRun[Math.floor(bestRun.length / 2)]!, err: 0 };
  return best;
}

/**
 * Noise-free best shot: angle (deg) and charge (0..1) with its miss distance (0 = lands on a
 * hit zone). Full power first; weaker charges only when full power misses by more than 0.6.
 * `range` limits the angles considered (a human's bow only sways through SWAY.minDeg…maxDeg).
 */
export function solveShot(
  origin: Vec,
  facing: 1 | -1,
  target: Vec,
  zones: HitZones,
  /** Already scaled by the shooter's arrow wind factor (envForArrow). */
  env: Env,
  solids: Rect[],
  /** The shooter's bow speed factor (ECONOMY.md §4.6). */
  speedMul = 1,
  range: [number, number] = [-20, 80],
): { angle: number; charge: number; err: number } {
  let best = { ...solveAt(origin, facing, target, zones, env, solids, 1, speedMul, range), charge: 1 };
  if (best.err > 0.6) {
    for (let c = 0.9; c >= 0.1 - 1e-9; c -= 0.1) {
      const s = solveAt(origin, facing, target, zones, env, solids, c, speedMul, range);
      if (s.err < best.err) best = { ...s, charge: c };
      if (best.err === 0) break;
    }
  }
  return best;
}
```

- [ ] **Step 4: Run to verify it passes (and nothing else moved)**

Run: `cd phaser-game && npx vitest run src/game && npm run typecheck`
Expected: PASS (the existing 97% solver test is unchanged).

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game/ai.ts phaser-game/src/game/game.test.ts
git commit -m "AI solver: aim at one charge, and within a given angle range

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Play style and the shot planner (pure)

**Files:**
- Create: `phaser-game/src/game/playStyle.ts`
- Test: `phaser-game/src/game/playStyle.test.ts`

**Interfaces:**
- Consumes: `hashStr` from `../economy/bots`, `makeRng`, `lerp`, `clamp` from `../util/math`, `SWAY` from `../config`.
- Produces:
  - `interface PlayStyle { tolerance: number; mistime: number; mistimeDeg: number; reactionCentre: number; reactionSpread: number; habitShort: number; habitMin: number }`
  - `const SKILL_MIN = 0.42`, `const SKILL_MAX = 0.62`
  - `const CALIBRATION: { tolerance: [number, number]; mistime: [number, number]; reaction: [number, number] }` — `[value at SKILL_MIN, value at SKILL_MAX]`
  - `playStyleFor(skill: number, uid: string): PlayStyle`
  - `nextForm(form: number, rng: () => number): number` (in −1…1)
  - `interface ShotCtx { aimDeg: number; charging: boolean; chargeTime: number; drawTime: number; solve: (charge?: number) => { angle: number; charge: number; err: number } }`
  - `type PlannerAction = 'wait' | 'begin' | 'release'`
  - `class ShotPlanner { constructor(style: PlayStyle, rng: () => number); form: number; step(dt: number, ctx: ShotCtx): PlannerAction; reset(): void }`
  - `const MAX_HOLD_S = 2.5`

- [ ] **Step 1: Write the failing tests**

```ts
// phaser-game/src/game/playStyle.test.ts
import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { makeRng } from '../util/math';
import { MAX_HOLD_S, nextForm, playStyleFor, ShotPlanner, SKILL_MAX, SKILL_MIN, type ShotCtx } from './playStyle';

describe('playStyleFor', () => {
  it('is the same for the same bot and different for different bots', () => {
    expect(playStyleFor(0.5, 'abc')).toEqual(playStyleFor(0.5, 'abc'));
    expect(playStyleFor(0.5, 'abc')).not.toEqual(playStyleFor(0.5, 'abd'));
  });

  it('a more skilful bot is tighter, steadier and quicker (on average over many bots)', () => {
    const avg = (skill: number, k: 'tolerance' | 'mistime' | 'reactionCentre') => {
      let s = 0;
      for (let i = 0; i < 200; i++) s += playStyleFor(skill, `bot${i}`)[k];
      return s / 200;
    };
    for (const k of ['tolerance', 'mistime', 'reactionCentre'] as const) {
      expect(avg(SKILL_MAX, k)).toBeLessThan(avg((SKILL_MIN + SKILL_MAX) / 2, k));
      expect(avg((SKILL_MIN + SKILL_MAX) / 2, k)).toBeLessThan(avg(SKILL_MIN, k));
    }
  });

  it('stays inside sane ranges for any skill, even out of range', () => {
    for (const skill of [0, 0.3, 0.42, 0.52, 0.62, 0.9, 1]) {
      const s = playStyleFor(skill, 'x');
      expect(s.tolerance).toBeGreaterThan(1);
      expect(s.tolerance).toBeLessThan(15);
      expect(s.mistime).toBeGreaterThanOrEqual(0);
      expect(s.mistime).toBeLessThan(0.5);
      expect(s.reactionCentre).toBeGreaterThan(0.5);
      expect(s.habitMin).toBeGreaterThan(0.4);
      expect(s.habitMin).toBeLessThanOrEqual(0.95);
    }
  });
});

describe('nextForm', () => {
  it('is a bounded random walk that is not constant', () => {
    const r = makeRng(1);
    let f = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      f = nextForm(f, r);
      expect(f).toBeGreaterThanOrEqual(-1);
      expect(f).toBeLessThanOrEqual(1);
      seen.add(Math.round(f * 20));
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});

/** A fake bow: the sway runs on its own clock; the planner decides when to draw and release. */
function playOne(planner: ShotPlanner, solve: ShotCtx['solve'], seed: number, dt = 1 / 60) {
  const r = makeRng(seed);
  let phase = r() * Math.PI * 2;
  let charging = false;
  let chargeTime = 0;
  const drawTime = 1.5;
  for (let t = 0; t < 30; t += dt) {
    phase += dt * SWAY.hz * Math.PI * 2;
    const aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
    const act = planner.step(dt, { aimDeg, charging, chargeTime, drawTime, solve });
    if (charging) chargeTime = Math.min(drawTime, chargeTime + dt);
    if (act === 'begin') {
      charging = true;
      chargeTime = 0;
    }
    if (act === 'release') return { t, aimDeg, charge: chargeTime / drawTime };
  }
  throw new Error('never released');
}

describe('ShotPlanner', () => {
  const full = { angle: 30, charge: 1, err: 0 };

  it('releases when the sway is within tolerance of the solved angle, never far from it', () => {
    const style = { ...playStyleFor(0.52, 'x'), mistime: 0, habitShort: 0 };
    for (let seed = 1; seed <= 40; seed++) {
      const planner = new ShotPlanner(style, makeRng(seed));
      const shot = playOne(planner, () => full, seed);
      expect(Math.abs(shot.aimDeg - 30)).toBeLessThanOrEqual(style.tolerance * 1.25 + 1e-6);
      expect(shot.charge).toBeCloseTo(1, 1);
    }
  });

  it('waits for its reaction time before drawing', () => {
    const style = { ...playStyleFor(0.62, 'y'), mistime: 0, habitShort: 0 };
    const shot = playOne(new ShotPlanner(style, makeRng(3)), () => full, 3);
    expect(shot.t).toBeGreaterThan(0.8 + 1.5 - 0.05); // first-shot wait plus the full draw
  });

  it('a habit of short draws gives varied charges and re-solves for them', () => {
    const style = { ...playStyleFor(0.5, 'z'), mistime: 0, habitShort: 1, habitMin: 0.6 };
    const charges = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const solve: ShotCtx['solve'] = (c) => (c === undefined ? full : { angle: 25 + c * 5, charge: c, err: 0 });
      const shot = playOne(new ShotPlanner(style, makeRng(seed)), solve, seed);
      expect(shot.charge).toBeGreaterThanOrEqual(0.6 - 0.05);
      expect(shot.charge).toBeLessThan(0.99);
      charges.add(Math.round(shot.charge * 20));
    }
    expect(charges.size).toBeGreaterThan(3);
  });

  it('a shot the bow can never aim (out of the sway range) still gets fired, late', () => {
    const style = { ...playStyleFor(0.5, 'w'), mistime: 0, habitShort: 0 };
    const shot = playOne(new ShotPlanner(style, makeRng(2)), () => ({ angle: 75, charge: 1, err: 0 }), 2);
    expect(shot.t).toBeLessThan(0.8 + 2 + 1.5 + MAX_HOLD_S + 1);
  });

  it('forgets its plan when the draw is cancelled and thinks again', () => {
    const style = { ...playStyleFor(0.5, 'v'), mistime: 0, habitShort: 0 };
    const p = new ShotPlanner(style, makeRng(4));
    let acts = 0;
    for (let i = 0; i < 600 && acts === 0; i++) if (p.step(1 / 60, { aimDeg: 0, charging: false, chargeTime: 0, drawTime: 1.5, solve: () => full }) === 'begin') acts++;
    expect(acts).toBe(1);
    // The scene cancelled the draw: charging is false again, so no release; it re-plans.
    expect(p.step(1 / 60, { aimDeg: 0, charging: false, chargeTime: 0, drawTime: 1.5, solve: () => full })).toBe('wait');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/game/playStyle.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

```ts
// phaser-game/src/game/playStyle.ts
import { SWAY } from '../config';
import { hashStr } from '../economy/bots';
import { clamp, lerp, makeRng } from '../util/math';

/**
 * How a server-played account shoots (docs/superpowers/specs/2026-12-13-bot-play-style-design.md): it rides the
 * same sway as a human's bow and releases when the angle is close enough, so accuracy comes from timing, not from
 * perfect steering. Pure (no Phaser), so the duel simulator and the tests can run it.
 */
export interface PlayStyle {
  /** Degrees either side of the solved angle within which it releases. */
  tolerance: number;
  /** Chance a release is deliberately off-target (a mistimed release). */
  mistime: number;
  /** Largest extra miss, degrees, on a mistimed release. */
  mistimeDeg: number;
  /** Seconds it takes to start a draw after the last shot: centre and spread. */
  reactionCentre: number;
  reactionSpread: number;
  /** Chance it draws less than full when full power would do, and the shortest such draw (0..1). */
  habitShort: number;
  habitMin: number;
}

export const SKILL_MIN = 0.42;
export const SKILL_MAX = 0.62;
/** Longest it holds a full draw waiting for the sway to line up before it lets go anyway. */
export const MAX_HOLD_S = 2.5;

/**
 * The skill → style table: `[value at SKILL_MIN, value at SKILL_MAX]`, linear between. Calibrated by
 * `scripts/calibrate-ai.ts` so a bot of skill s wins about s of simulated duels against the Normal AI.
 */
export const CALIBRATION = {
  tolerance: [9, 2.5] as [number, number],
  mistime: [0.18, 0.05] as [number, number],
  reaction: [2.0, 1.1] as [number, number],
};

/** The bot's style from its skill (0..1; the profile's record) and its uid (fixes its habits for good). */
export function playStyleFor(skill: number, uid: string): PlayStyle {
  const t = clamp((skill - SKILL_MIN) / (SKILL_MAX - SKILL_MIN), 0, 1);
  const r = makeRng(hashStr(`play|${uid}`));
  const at = ([lo, hi]: [number, number]) => lerp(lo, hi, t);
  return {
    tolerance: at(CALIBRATION.tolerance),
    mistime: at(CALIBRATION.mistime),
    mistimeDeg: 4 + r() * 4,
    reactionCentre: at(CALIBRATION.reaction) * (0.92 + r() * 0.16),
    reactionSpread: 0.25 + r() * 0.3,
    habitShort: r() < 0.45 ? 0 : 0.15 + r() * 0.45,
    habitMin: 0.55 + r() * 0.3,
  };
}

/** A bounded random walk: a bot has hot (>0) and cold (<0) stretches that drift, never jump. */
export function nextForm(form: number, rng: () => number): number {
  return clamp(form * 0.8 + (rng() - 0.5) * 0.9, -1, 1);
}

export interface ShotCtx {
  /** The bow's current angle (the sway). */
  aimDeg: number;
  charging: boolean;
  chargeTime: number;
  drawTime: number;
  /** The noise-free solution: with no argument the best shot; with a charge, the best angle for that charge. */
  solve: (charge?: number) => { angle: number; charge: number; err: number };
}
export type PlannerAction = 'wait' | 'begin' | 'release';

/** Decides each frame whether to wait, begin a draw, or let go. The scene performs the action. */
export class ShotPlanner {
  form = 0;
  private wait: number;
  private plan: { target: number; charge: number } | null = null;
  private holding = 0;
  private first = true;

  constructor(
    private readonly style: PlayStyle,
    private readonly rng: () => number,
  ) {
    this.wait = this.reaction() + 0.8;
  }

  private reaction() {
    const s = this.style;
    return Math.max(0.35, s.reactionCentre + (this.rng() - 0.5) * 2 * s.reactionSpread);
  }

  reset() {
    this.plan = null;
    this.holding = 0;
    this.wait = this.reaction() + 0.6;
  }

  step(dt: number, ctx: ShotCtx): PlannerAction {
    if (!this.plan) {
      this.wait -= dt;
      if (this.wait > 0) return 'wait';
      this.plan = this.decide(ctx);
      this.holding = 0;
      return 'begin';
    }
    // The draw was cancelled (round reset, pause): drop the plan and think again.
    if (!ctx.charging) {
      this.plan = null;
      this.wait = this.reaction();
      return 'wait';
    }
    if (ctx.chargeTime < this.plan.charge * ctx.drawTime - 1e-3) return 'wait';
    this.holding += dt;
    const tolerance = this.style.tolerance * (1 - 0.25 * this.form);
    if (Math.abs(ctx.aimDeg - this.plan.target) <= tolerance || this.holding > MAX_HOLD_S) {
      this.form = nextForm(this.form, this.rng);
      this.plan = null;
      this.wait = this.reaction();
      this.first = false;
      return 'release';
    }
    return 'wait';
  }

  private decide(ctx: ShotCtx): { target: number; charge: number } {
    const s = this.style;
    let { angle, charge } = ctx.solve();
    // A habit of not always drawing all the way: re-solve for that draw, keep it only if it still lands.
    if (charge >= 1 && this.rng() < s.habitShort) {
      const c = lerp(s.habitMin, 0.95, this.rng());
      const alt = ctx.solve(c);
      if (alt.err <= 0.6) {
        charge = c;
        angle = alt.angle;
      }
    }
    // A mistimed release: it lets go a few degrees early or late.
    const mistime = clamp(s.mistime * (1 - 0.5 * this.form), 0, 1);
    let off = 0;
    if (this.rng() < mistime) off = (this.rng() < 0.5 ? -1 : 1) * (s.tolerance * 1.2 + this.rng() * s.mistimeDeg);
    return { target: clamp(angle + off, SWAY.minDeg, SWAY.maxDeg), charge };
  }
}
```

Note: remove the unused `first` field if the linter flags it (TypeScript `noUnusedLocals` does not flag a written private property, but delete it if it does).

- [ ] **Step 4: Run to verify it passes**

Run: `cd phaser-game && npx vitest run src/game/playStyle.test.ts && npm run typecheck`
Expected: PASS. If the "first-shot wait" test fails by a frame, loosen its bound by 0.05 s only.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game/playStyle.ts phaser-game/src/game/playStyle.test.ts
git commit -m "Play style and shot planner: sway-riding release, power habits, reaction, form

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Duel simulator and calibration

**Files:**
- Create: `phaser-game/src/game/duelSim.ts`
- Create: `phaser-game/scripts/calibrate-ai.ts`
- Test: `phaser-game/src/game/duelSim.test.ts`
- Modify: `phaser-game/src/game/playStyle.ts` (`CALIBRATION` values only)
- Modify: `phaser-game/package.json` (a `calibrate:ai` script)

**Interfaces:**
- Consumes: `ShotPlanner`, `playStyleFor`, `SKILL_MIN`, `SKILL_MAX` (Task 2), `solveShot`, `solveAt` (Task 1), `generateArena`, `envFor`, `shotError`, `speedForCharge`, `velocityFor`, `bowPointFor`, `zonesFor`, `centerFor`.
- Produces:
  - `interface SimShooter { kind: 'normal' } | { kind: 'style'; style: PlayStyle }`
  - `simulateDuel(a: SimShooter, b: SimShooter, seed: number): 0 | 1` — first to 5 rounds; a round goes to whoever lands a hit first; a miss means that shooter reacts and shoots again (up to 6 shots)
  - `winRateVsNormal(skill: number, uids: string[], matchesPerUid: number, seed: number): number` (the style bot is seat 0 half the time, seat 1 the other half)

- [ ] **Step 1: Write the failing test** (`duelSim.test.ts`)

```ts
import { describe, expect, it } from 'vitest';
import { playStyleFor } from './playStyle';
import { simulateDuel, winRateVsNormal } from './duelSim';

describe('duel simulation', () => {
  it('is deterministic for a seed and always names one winner', () => {
    const a = { kind: 'style' as const, style: playStyleFor(0.52, 'a') };
    const b = { kind: 'normal' as const };
    expect(simulateDuel(a, b, 7)).toBe(simulateDuel(a, b, 7));
    expect([0, 1]).toContain(simulateDuel(a, b, 8));
  });

  it('a more skilful bot wins more often than a weaker one against the Normal AI', () => {
    const uids = Array.from({ length: 12 }, (_, i) => `u${i}`);
    const weak = winRateVsNormal(0.42, uids, 8, 11);
    const strong = winRateVsNormal(0.62, uids, 8, 11);
    expect(strong).toBeGreaterThan(weak + 0.1);
  }, 60_000);

  it('the calibrated table keeps each skill within 8 points of its win rate (coarse; scripts/calibrate-ai.ts is the fine check)', () => {
    const uids = Array.from({ length: 20 }, (_, i) => `cal${i}`);
    for (const skill of [0.42, 0.52, 0.62]) {
      const rate = winRateVsNormal(skill, uids, 10, 21);
      expect(Math.abs(rate - skill), `skill ${skill} won ${rate}`).toBeLessThanOrEqual(0.08);
    }
  }, 120_000);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/game/duelSim.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `duelSim.ts`**

```ts
// phaser-game/src/game/duelSim.ts
import { SWAY } from '../config';
import { makeRng, lerp } from '../util/math';
import { solveAt, solveShot } from './ai';
import { generateArena } from './arena';
import { envFor, shotError, speedForCharge, velocityFor } from './ballistics';
import { bowPointFor, centerFor, zonesFor } from './geometry';
import { PlayStyle, playStyleFor, ShotPlanner, type ShotCtx } from './playStyle';

/**
 * A headless duel for calibration (not the game): arenas come from the real generator, hits from the real
 * integrator; a round goes to whoever lands a hit first, a miss means that shooter reacts and shoots again.
 * Both shooters have the same Power, so only the shooting differs. First to 5 rounds wins.
 */
export type SimShooter = { kind: 'normal' } | { kind: 'style'; style: PlayStyle };

const DRAW_S = 1.5;
const feet = (L: ReturnType<typeof generateArena>, i: 0 | 1) => ({ x: L.platforms[i].x, y: L.surfaces[i] });

interface Shot {
  /** Seconds from this shot's start to its release. */
  dt: number;
  angle: number;
  charge: number;
}

/** What the old Normal AI does: reaction, a full draw, the solved angle plus uniform noise (config AI_TUNING.normal). */
function normalShot(solved: { angle: number; charge: number }, first: boolean, rng: () => number): Shot {
  const reaction = lerp(1.1, 2.0, rng()) + (first ? 0.8 : 0);
  const angle = Math.max(-25, Math.min(85, solved.angle + lerp(-7, 7, rng())));
  let charge = solved.charge;
  if (charge < 1) charge = Math.min(1, Math.max(0.05, charge + lerp(-0.05, 0.03, rng())));
  return { dt: reaction + 0.3 + charge * DRAW_S, angle, charge };
}

/** One shot of a style bot, played through the planner against a virtual sway. */
function styleShot(planner: ShotPlanner, solve: ShotCtx['solve'], rng: () => number): Shot {
  const dt = 1 / 60;
  let phase = rng() * Math.PI * 2;
  let charging = false;
  let chargeTime = 0;
  for (let t = 0; t < 40; t += dt) {
    phase += dt * SWAY.hz * Math.PI * 2;
    const aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
    const act = planner.step(dt, { aimDeg, charging, chargeTime, drawTime: DRAW_S, solve });
    if (charging) chargeTime = Math.min(DRAW_S, chargeTime + dt);
    if (act === 'begin') {
      charging = true;
      chargeTime = 0;
    }
    if (act === 'release') return { dt: t, angle: aimDeg, charge: chargeTime / DRAW_S };
  }
  return { dt: 40, angle: 0, charge: 1 };
}

/** Who lands the first hit in one round, 0 or 1 (or null if both miss six times). */
function round(seed: number, shooters: [SimShooter, SimShooter], planners: [ShotPlanner | null, ShotPlanner | null], rng: () => number): 0 | 1 | null {
  const L = generateArena(seed);
  const env = envFor(L);
  const hitTime: (number | null)[] = [null, null];
  for (const me of [0, 1] as const) {
    const foe = me === 0 ? 1 : 0;
    const facing = me === 0 ? 1 : -1;
    const origin = bowPointFor(feet(L, me), facing);
    const target = centerFor(feet(L, foe));
    const zones = zonesFor(feet(L, foe), foe === 0 ? 1 : -1);
    const cache = new Map<string, { angle: number; charge: number; err: number }>();
    const solveFree = () => solveShot(origin, facing, target, zones, env, L.solids);
    const solveSway = (charge?: number) => {
      const key = String(charge ?? 'best');
      let r = cache.get(key);
      if (!r) {
        r = charge === undefined
          ? solveShot(origin, facing, target, zones, env, L.solids, 1, [SWAY.minDeg, SWAY.maxDeg])
          : { ...solveAt(origin, facing, target, zones, env, L.solids, charge, 1, [SWAY.minDeg, SWAY.maxDeg]), charge };
        cache.set(key, r);
      }
      return r;
    };
    let t = 0;
    const planner = planners[me];
    if (planner) planner.reset();
    for (let n = 0; n < 6 && hitTime[me] === null; n++) {
      const shooter = shooters[me];
      const shot = shooter.kind === 'normal' ? normalShot(solveFree(), n === 0, rng) : styleShot(planner!, solveSway, rng);
      t += shot.dt;
      const err = shotError(origin, velocityFor(shot.angle, facing, speedForCharge(shot.charge)), env, L.solids, target, zones);
      if (err === 0) hitTime[me] = t;
    }
  }
  const [a, b] = hitTime;
  if (a === null && b === null) return null;
  if (a === null) return 1;
  if (b === null) return 0;
  return a <= b ? 0 : 1;
}

/** First to 5 rounds. Deterministic for a seed. */
export function simulateDuel(a: SimShooter, b: SimShooter, seed: number): 0 | 1 {
  const rng = makeRng(seed * 7919 + 13);
  const shooters: [SimShooter, SimShooter] = [a, b];
  const planners: [ShotPlanner | null, ShotPlanner | null] = [
    a.kind === 'style' ? new ShotPlanner(a.style, makeRng(seed + 101)) : null,
    b.kind === 'style' ? new ShotPlanner(b.style, makeRng(seed + 202)) : null,
  ];
  const score = [0, 0];
  for (let r = 0; score[0] < 5 && score[1] < 5 && r < 60; r++) {
    const w = round(seed * 1000 + r + 1, shooters, planners, rng);
    if (w !== null) score[w]++;
  }
  return score[0] === score[1] ? (rng() < 0.5 ? 0 : 1) : score[0] > score[1] ? 0 : 1;
}

/** Share of duels a style bot of this skill wins against the Normal AI (half from each seat). */
export function winRateVsNormal(skill: number, uids: string[], matchesPerUid: number, seed: number): number {
  let wins = 0;
  let total = 0;
  for (const uid of uids) {
    const style = playStyleFor(skill, uid);
    for (let m = 0; m < matchesPerUid; m++) {
      const s = seed * 100_003 + total;
      const bot = { kind: 'style' as const, style };
      const ref = { kind: 'normal' as const };
      const botFirst = m % 2 === 0;
      const winner = botFirst ? simulateDuel(bot, ref, s) : simulateDuel(ref, bot, s);
      if ((winner === 0) === botFirst) wins++;
      total++;
    }
  }
  return wins / total;
}
```

- [ ] **Step 4: Run to see where the calibration stands**

Run: `cd phaser-game && npx vitest run src/game/duelSim.test.ts`
Expected: the first two tests PASS; the third (calibration) may FAIL with the measured rates in its message. That is expected before tuning.

- [ ] **Step 5: Tune `CALIBRATION`** (this is the work of the task)

Create `scripts/calibrate-ai.ts`:

```ts
// Prints the simulated win rate of a style bot against the Normal AI for several skills.
// Run: npm run calibrate:ai   (about a minute). Adjust CALIBRATION in src/game/playStyle.ts until each is within ±3 points.
import { winRateVsNormal } from '../src/game/duelSim';

const uids = Array.from({ length: 40 }, (_, i) => `cal${i}`);
for (const skill of [0.42, 0.47, 0.52, 0.57, 0.62]) {
  const rate = winRateVsNormal(skill, uids, 20, 5);
  console.log(`skill ${skill.toFixed(2)} -> wins ${(rate * 100).toFixed(1)}%  (target ${(skill * 100).toFixed(0)}%, off by ${((rate - skill) * 100).toFixed(1)})`);
}
```

Add to `package.json` scripts: `"calibrate:ai": "npx tsx scripts/calibrate-ai.ts"` (if `tsx` is not a dev dependency, use `npx vite-node scripts/calibrate-ai.ts`; Vitest ships `vite-node`). Run it. Then adjust `CALIBRATION` and re-run until all five are within ±3 points:
- every skill wins too often → raise `tolerance` and `reaction` at both ends together, or raise `mistime`;
- the high skills win too often but the low ones are right → widen the gap between the two ends of the `tolerance` and `mistime` pairs;
- the rates are flat across skills → widen the gap between the two ends of all three pairs.
Move one pair at a time and re-run. Keep `tolerance` between 1.5 and 14 and the `reaction` pair between 0.8 and 3 (the Task 2 range test enforces the sanity range).

- [ ] **Step 6: Run the whole game suite and commit**

Run: `cd phaser-game && npx vitest run src/game && npm run typecheck`
Expected: PASS, including the calibration test within 8 points.

```bash
git add phaser-game/src/game phaser-game/scripts phaser-game/package.json
git commit -m "Duel simulator and the calibrated skill-to-style table

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The AI controller rides the sway

**Files:**
- Modify: `phaser-game/src/game/ai.ts` (`AIController`)
- Test: `phaser-game/src/game/aiController.test.ts` (new; uses a fake archer, no Phaser)

**Interfaces:**
- Consumes: `ShotPlanner`, `PlayStyle`, `ShotCtx` (Task 2), `solveShot` with `range` (Task 1), `SWAY`.
- Produces: `new AIController(me, foe, difficulty, getEnv, getSolids, style?: PlayStyle)`. With a `style`: `me.aimOverride` stays `null` (the bow follows the sway), `fire()` is called by the planner, and `solve` is limited to `[SWAY.minDeg, SWAY.maxDeg]`. Without a `style`: exactly the old behaviour.

- [ ] **Step 1: Write the failing test**

`AIController` takes `Archer` objects, which need Phaser. Test it with a structural fake (cast to `Archer`) providing only what the controller reads: `dead`, `charging`, `chargeTime`, `drawTime`, `aimDeg`, `aimOverride`, `facing`, `stats`, `bowPoint()`, `center()`, `zones()`, `beginCharge()`, `cancelCharge()`.

```ts
// phaser-game/src/game/aiController.test.ts
import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIController } from './ai';
import { generateArena } from './arena';
import { envFor } from './ballistics';
import { bowPointFor, centerFor, zonesFor } from './geometry';
import { playStyleFor } from './playStyle';
import type { Archer } from './archer';

function fakeArcher(feet: { x: number; y: number }, facing: 1 | -1) {
  let phase = Math.random() * 6;
  const a = {
    dead: false, charging: false, chargeTime: 0, drawTime: 1.5, aimDeg: 0, aimOverride: null as number | null, facing,
    stats: { windMul: 1, speedMul: 1 },
    bowPoint: () => bowPointFor(feet, facing),
    center: () => centerFor(feet),
    zones: () => zonesFor(feet, facing === 1 ? -1 : 1),
    beginCharge() { a.charging = true; a.chargeTime = 0; return true; },
    cancelCharge() { a.charging = false; },
    tick(dt: number) {
      phase += dt * SWAY.hz * Math.PI * 2;
      a.aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
      if (a.charging) a.chargeTime = Math.min(a.drawTime, a.chargeTime + dt);
    },
  };
  return a;
}

describe('AIController with a play style', () => {
  it('never takes the bow off the sway, and fires within the angle range a human can reach', () => {
    const L = generateArena(5);
    const env = envFor(L);
    const me = fakeArcher({ x: L.platforms[1].x, y: L.surfaces[1] }, -1);
    const foe = fakeArcher({ x: L.platforms[0].x, y: L.surfaces[0] }, 1);
    const ai = new AIController(me as unknown as Archer, foe as unknown as Archer, 'normal', () => env, () => L.solids, playStyleFor(0.55, 'bot'));
    const angles: number[] = [];
    ai.fire = () => {
      angles.push(me.aimDeg);
      me.charging = false;
    };
    for (let i = 0; i < 60 * 40; i++) {
      me.tick(1 / 60);
      ai.update(1 / 60);
      expect(me.aimOverride).toBeNull();
    }
    expect(angles.length).toBeGreaterThan(3);
    for (const a of angles) {
      expect(a).toBeGreaterThanOrEqual(SWAY.minDeg - 1e-6);
      expect(a).toBeLessThanOrEqual(SWAY.maxDeg + 1e-6);
    }
  });

  it('without a style it steers to the solved angle exactly as before', () => {
    const L = generateArena(5);
    const env = envFor(L);
    const me = fakeArcher({ x: L.platforms[1].x, y: L.surfaces[1] }, -1);
    const foe = fakeArcher({ x: L.platforms[0].x, y: L.surfaces[0] }, 1);
    const ai = new AIController(me as unknown as Archer, foe as unknown as Archer, 'hard', () => env, () => L.solids);
    let sawOverride = false;
    ai.fire = () => { me.charging = false; };
    for (let i = 0; i < 60 * 10; i++) {
      me.tick(1 / 60);
      ai.update(1 / 60);
      if (me.aimOverride !== null) sawOverride = true;
    }
    expect(sawOverride).toBe(true);
  });

  it('stops and lets go of a draw when the round ends (a dead foe)', () => {
    const L = generateArena(5);
    const env = envFor(L);
    const me = fakeArcher({ x: L.platforms[1].x, y: L.surfaces[1] }, -1);
    const foe = fakeArcher({ x: L.platforms[0].x, y: L.surfaces[0] }, 1);
    const ai = new AIController(me as unknown as Archer, foe as unknown as Archer, 'normal', () => env, () => L.solids, playStyleFor(0.55, 'bot'));
    ai.fire = () => { me.charging = false; };
    for (let i = 0; i < 60 * 3; i++) { me.tick(1 / 60); ai.update(1 / 60); }
    foe.dead = true;
    ai.update(1 / 60);
    expect(me.charging).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/game/aiController.test.ts`
Expected: FAIL (the controller does not accept a style; `ai.ts` may also need its `Archer` import to stay type-only — it is).

- [ ] **Step 3: Implement** — in `ai.ts`:

```ts
import { SWAY } from '../config';
import { PlayStyle, ShotPlanner, type ShotCtx } from './playStyle';
```
Change the constructor and add the sway-riding path:

```ts
  private readonly planner: ShotPlanner | null;

  constructor(
    private readonly me: Archer,
    private readonly foe: Archer,
    private readonly difficulty: Difficulty,
    private readonly getEnv: () => Env,
    private readonly getSolids: () => Rect[],
    /** A server-played account's style: its bow rides the sway like a human's. Absent = the old steering AI. */
    style?: PlayStyle,
  ) {
    this.wait = this.reaction() + 0.8;
    this.planner = style ? new ShotPlanner(style, Math.random) : null;
  }
```
`reset()`: add `this.planner?.reset();` after `this.plan = null;`.
At the top of `update(dt)` after the dead/disabled guard block, add:

```ts
    if (this.planner) return this.updateHuman(dt);
```
and the method:

```ts
  /** A person's way: the bow keeps swaying; start a draw, then let go when the angle is close enough. */
  private updateHuman(dt: number) {
    this.me.aimOverride = null;
    const range: [number, number] = [SWAY.minDeg, SWAY.maxDeg];
    const origin = this.me.bowPoint();
    const target = this.foe.center();
    const zones = this.foe.zones();
    const env = envForArrow(this.getEnv(), this.me.stats.windMul);
    const solids = this.getSolids();
    const speed = this.me.stats.speedMul;
    const solve: ShotCtx['solve'] = (charge) =>
      charge === undefined
        ? solveShot(origin, this.me.facing, target, zones, env, solids, speed, range)
        : { ...solveAt(origin, this.me.facing, target, zones, env, solids, charge, speed, range), charge };
    const act = this.planner!.step(dt, { aimDeg: this.me.aimDeg, charging: this.me.charging, chargeTime: this.me.chargeTime, drawTime: this.me.drawTime, solve });
    if (act === 'begin') this.me.beginCharge();
    else if (act === 'release') this.fire?.();
  }
```
(`solveAt` and `solveShot` are already in this file.) The existing guard at the top of `update` already cancels a draw and clears `aimOverride`/plan when the round is over; also call `this.planner?.reset()` in that branch.

- [ ] **Step 4: Run to verify it passes**

Run: `cd phaser-game && npx vitest run src/game && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game
git commit -m "AIController: a play style makes the bow ride the sway and release like a person

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Hand the bot's skill to the game and build its style

**Files:**
- Modify: `phaser-game/src/economy/protocol.ts` (the `bot` object in the `startMatch` result)
- Modify: `phaser-game/src/economy/remote.ts` (`startBotMatch` return type)
- Modify: `phaser-game/src/scenes/GameScene.ts` (`OpponentInfo.play`, AI construction)
- Modify: `phaser-game/src/scenes/MatchmakingScene.ts` (`startBot`, `startFriendBot`)
- Test: `phaser-game/src/economy/protocol.test.ts`

**Interfaces:**
- Produces: the handed-out bot carries `play: { s: number }` (its stored skill); `OpponentInfo.play?: { s: number }`; `GameScene` builds `playStyleFor(opponent.play.s, opponent.uid)` when both exist.

- [ ] **Step 1: Write the failing test** (append to `protocol.test.ts`, next to the test `'a bot handed out by matchmaking carries its id…'`)

```ts
  it('a bot handed out by matchmaking carries its skill for the game to play it by', () => {
    const bots: Bot[] = [makeBot(0, T), makeBot(1, T)];
    const out = runAction(run(null, 'load').state, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, rng(), false, { bots });
    const bot = (out.result as { bot: { uid: string; play: { s: number } } }).bot;
    expect(bot.play.s).toBe(bots.find((b) => b.id === bot.uid)!.doc.skill);
  });
```
Run: `cd phaser-game && npx vitest run src/economy/protocol.test.ts` → FAIL.

- [ ] **Step 2: Implement**

`protocol.ts`: in the startMatch result, change `bot: { ...botOpponent(bot.doc), uid: bot.id }` to `bot: { ...botOpponent(bot.doc), uid: bot.id, play: { s: bot.doc.skill } }`.

`remote.ts`: change the `startBotMatch` return type and the cast to `BotOpponent & { uid: string; play: { s: number } }`.

`GameScene.ts`: in `OpponentInfo` add `/** A server-played account's skill: its play style comes from this and its uid (game/playStyle.ts). */ play?: { s: number };`. Import `playStyleFor`. Where the non-online AI is built (the `else` branch creating `new AIController(this.archers[1], this.archers[0], this.d.difficulty, ...)`):

```ts
      const o = this.d.opponent;
      const style = this.d.mode === 'bot' && o?.play && o.uid ? playStyleFor(o.play.s, o.uid) : undefined;
      this.ai = new AIController(this.archers[1], this.archers[0], this.d.difficulty, () => this.env, () => this.layout.solids, style);
```

`MatchmakingScene.ts`: in `startBot` where the server bot is turned into `opponent`, add `play: b.play`; in `startFriendBot` the same. (`rematch` and the Result screen already copy the opponent object, so `play` and `uid` survive a rematch.)

- [ ] **Step 3: Run**

Run: `cd phaser-game && npm run typecheck && npm test` and `cd ../functions && npx tsc --noEmit && npx vitest run test/bots.emulator.test.ts` (against a running emulator; see the earlier note about the emulator and Java 21).
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add phaser-game/src functions
git commit -m "Hand the bot's skill to the game and play it by its style

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Watch it in the browser, then docs and verification

**Files:**
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` (§5 AI paragraph, §3 bot row), `phaser-game/docs/ONLINE_AND_ACCOUNTS.md` (§2.1), `Documentation/QA_TEST_PLAN.md`, `Documentation/DECISIONS.md`

- [ ] **Step 1: Browser check (project rule)**

Use the `phaser-game-emulator` preview and fresh emulators (see `.claude/launch.json`; Java 21). Hidden pane: pump the loop as in `phaser_browser_testing.md`. Start a bot match with `economy.startBotMatch()`, open `Game` with that opponent (copy the object from the result, including `uid` and `play`), and watch it for a full round: take screenshots every ~0.5 s while its bow is drawn. Expected: the bot's bow angle moves with the sway (not straight to one angle), it draws, waits for the angle, and releases; across several shots the power and timing differ. Compare with a Practice (CPU) match, which still steers. Record what you saw and what you could not check (a phone, feel on real devices).

- [ ] **Step 2: Docs** — `PROJECT_DOCUMENTATION.md` §5: replace the AI paragraph's "brute-force the angle" description with the two paths (tiers for Practice and made-up opponents; sway-riding play style for server-played accounts) and the calibration (skill *s* wins about *s* against Normal in the simulator; not a promise against humans). Status row: 🟡, what was built and observed, not on a phone, not deployed. `ONLINE_AND_ACCOUNTS.md` §2.1: the `play: { s }` field and that the style derives from skill + uid. `QA_TEST_PLAN.md`: a case (bot bow sways and releases; two bots of different skill differ; Practice unchanged) and a run-log row. `DECISIONS.md`: "Bots ride the sway", the reference (Normal AI), the simplified duel model, the known limit.

- [ ] **Step 3: Full verification**

```bash
cd phaser-game && npm run typecheck && npm test
cd ../functions && npx tsc --noEmit && npx vitest run
```
Expected: all pass. State plainly in the final report what was and was not verified.

- [ ] **Step 4: Commit**

```bash
git add -A Documentation phaser-game/docs
git commit -m "Docs and QA log for bot play style

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-review against the spec

- Sway riding, power habit, reaction, form, mistimed releases → Tasks 2 and 4.
- Skill → parameters calibrated by simulated duels, pinned by a test, tuned by a script → Task 3.
- Per-bot seed from the uid → `playStyleFor` (Task 2); the `play: { s }` field and wiring → Task 5.
- Practice, made-up opponents and `?autoplay=1` keep the tiers → the controller takes an optional style (Task 4); only `mode === 'bot'` with `play` builds one (Task 5).
- Online referee untouched → no task edits `net/match.ts`.
- Docs, QA, decisions → Task 6. Known limits are in the spec and repeated in the docs.
- Risk to watch: the calibration is against a simplified duel model (a hit wins the round); Task 3 Step 5 is where a mismatch would show, and the docs say so.
