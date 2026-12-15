# Hook 2 of 3 — Wind tells and ghost trails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make reading the hidden wind a skill you can learn instead of a coin flip on the first shot: a pennant on the pillar and drifting leaves show the wind's direction and rough strength (never a number), and a faint ghost of each side's last arrow stays on screen so you can adjust.

**Architecture:** Visual only, from data both phones already share. The wind is rolled from the round seed (`generateArena(seed).wind`), so the tells match online with no network traffic and no protocol change. Two new pure modules: `src/game/windTells.ts` (wind → flag angle, leaf drift and density) and `src/game/ghostTrail.ts` (keeps the last finished flight path per seat). `GameScene` draws them. A new setting **Wind cues** (on by default) sits next to Aim assist, because the owner decided on 2026-11-28 that there is no wind readout (DECISIONS "No wind or gravity readout in a match") — this plan keeps that spirit (no numbers, no arrow) and lets players turn the cues off.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest.

## Global Constraints

- **Owner sign-off needed before shipping.** DECISIONS says: "don't re-add a wind indicator … if one comes back, it's an owner decision". The tells are environmental, not a readout, but the owner must approve the default (on or off) before merge. Record the answer in the DECISIONS entry (Task 5).
- Never show a wind number, arrow icon or text. Tells are approximate on purpose.
- Gravity gets no tell (out of scope).
- Birds are **not** changed: `birdPos` is shared with hit detection and Target Smash; making birds drift with wind would change both.
- No protocol change: `PROTOCOL_VERSION` stays `sa-3`.
- Run all commands from `phaser-game/`. Branch: `hook-wind-tells`.

## File map

| File | Change |
|---|---|
| `src/game/windTells.ts` | **Create.** Pure: round wind → tell parameters. |
| `src/game/windTells.test.ts` | **Create.** |
| `src/game/ghostTrail.ts` | **Create.** Pure: record arrow paths, keep each seat's last finished one. |
| `src/game/ghostTrail.test.ts` | **Create.** |
| `src/state/save.ts` | `Settings.windCues` (default `true`). |
| `src/ui/modals.ts` | "Wind cues (flag and leaves)" toggle under Controls. |
| `src/scenes/GameScene.ts` | Draw the pennant, leaves and ghost trails. |
| Docs | `PROJECT_DOCUMENTATION.md` §3 and §4 (Controls), `QA_TEST_PLAN.md` §5/§14/§18, `DECISIONS.md`. |

---

### Task 1: Wind → tell parameters (pure)

**Files:**
- Create: `src/game/windTells.ts`
- Test: `src/game/windTells.test.ts`

**Interfaces:**
- Consumes: `ENV.maxWind` (8) from `src/config.ts`. Input is `ArenaLayout.wind` (−8…+8, world +x = toward seat 1).
- Produces:
  - `WindTell { dir: -1 | 0 | 1; strength: number; flagLiftDeg: number; flutterHz: number; leafDrift: number; leavesPerSec: number }`
  - `windTell(wind: number): WindTell`
  - `CALM = 0.08` (strength below this reads as calm)

- [ ] **Step 1: Write the failing tests**

```ts
// src/game/windTells.test.ts
import { describe, expect, it } from 'vitest';
import { ENV } from '../config';
import { CALM, windTell } from './windTells';

describe('wind tells', () => {
  it('calm air: no direction, flag hangs, leaves barely move', () => {
    const t = windTell(0.2);
    expect(t.dir).toBe(0);
    expect(t.strength).toBeLessThan(CALM);
    expect(t.flagLiftDeg).toBeLessThan(15);
    expect(Math.abs(t.leafDrift)).toBeLessThan(0.5);
  });

  it('direction follows the sign of the wind', () => {
    expect(windTell(5).dir).toBe(1);
    expect(windTell(-5).dir).toBe(-1);
    expect(windTell(5).leafDrift).toBeGreaterThan(0);
    expect(windTell(-5).leafDrift).toBeLessThan(0);
  });

  it('everything grows with strength', () => {
    const weak = windTell(2);
    const strong = windTell(7);
    expect(strong.strength).toBeGreaterThan(weak.strength);
    expect(strong.flagLiftDeg).toBeGreaterThan(weak.flagLiftDeg);
    expect(strong.flutterHz).toBeGreaterThan(weak.flutterHz);
    expect(Math.abs(strong.leafDrift)).toBeGreaterThan(Math.abs(weak.leafDrift));
    expect(strong.leavesPerSec).toBeGreaterThan(weak.leavesPerSec);
  });

  it('full wind: flag nearly straight out, strength 1', () => {
    const t = windTell(ENV.maxWind);
    expect(t.strength).toBe(1);
    expect(t.flagLiftDeg).toBeGreaterThanOrEqual(80);
  });

  it('is symmetric', () => {
    const a = windTell(4.2);
    const b = windTell(-4.2);
    expect(b.strength).toBe(a.strength);
    expect(b.flagLiftDeg).toBe(a.flagLiftDeg);
    expect(b.leafDrift).toBe(-a.leafDrift);
  });

  it('clamps beyond the max', () => expect(windTell(99).strength).toBe(1));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/game/windTells.test.ts`
Expected: FAIL — cannot resolve `./windTells`.

- [ ] **Step 3: Implement**

```ts
// src/game/windTells.ts
import { ENV } from '../config';
import { clamp, lerp } from '../util/math';

/**
 * How the round's wind shows in the arena (a pennant on the pillar, drifting leaves). Direction
 * and rough strength only — never a number (DECISIONS "No wind or gravity readout", "Wind tells").
 * Pure function of the round's wind, which both phones roll from the same seed.
 */
export interface WindTell {
  /** World direction the wind blows: +1 toward +x (seat 1), −1 toward −x, 0 calm. */
  dir: -1 | 0 | 1;
  /** 0…1. */
  strength: number;
  /** How far the pennant lifts from hanging straight down: 0° hanging, 90° straight out. */
  flagLiftDeg: number;
  flutterHz: number;
  /** Leaf horizontal speed, world units/s, signed. */
  leafDrift: number;
  leavesPerSec: number;
}

export const CALM = 0.08;

export function windTell(wind: number): WindTell {
  const strength = clamp(Math.abs(wind) / ENV.maxWind, 0, 1);
  const calm = strength < CALM;
  const sign = Math.sign(wind) as -1 | 0 | 1;
  return {
    dir: calm ? 0 : sign,
    strength,
    flagLiftDeg: lerp(8, 85, strength),
    flutterHz: lerp(0.6, 4, strength),
    leafDrift: calm ? sign * 0.2 : sign * lerp(0.6, 4.5, strength),
    leavesPerSec: lerp(1, 9, strength),
  };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/game/windTells.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/game/windTells.ts src/game/windTells.test.ts
git commit -m "Wind tells: round wind to flag and leaf parameters (pure, tested)"
```

---

### Task 2: Ghost trails (pure)

**Files:**
- Create: `src/game/ghostTrail.ts`
- Test: `src/game/ghostTrail.test.ts`

**Interfaces:**
- Consumes: `Vec` from `src/util/math.ts`; `Seat` from `src/net/protocol.ts`.
- Produces: `class GhostTrails` with
  - `begin(shotId: string, seat: Seat, at: Vec): void`
  - `add(shotId: string, at: Vec): void` — keeps every `GHOST.every`-th point, at most `GHOST.maxPoints`
  - `end(shotId: string, at?: Vec): void` — the path becomes that seat's last ghost
  - `last(seat: Seat): readonly Vec[]` — `[]` when none
  - `clear(): void`
  - `GHOST = { every: 3, maxPoints: 160 }`

- [ ] **Step 1: Write the failing tests**

```ts
// src/game/ghostTrail.test.ts
import { describe, expect, it } from 'vitest';
import { GHOST, GhostTrails } from './ghostTrail';

const p = (x: number) => ({ x, y: 0 });

describe('ghost trails', () => {
  it('nothing before a shot finishes', () => {
    const g = new GhostTrails();
    g.begin('0-1-1', 0, p(0));
    g.add('0-1-1', p(1));
    expect(g.last(0)).toEqual([]);
  });

  it('a finished shot becomes its seat’s ghost, start and end included', () => {
    const g = new GhostTrails();
    g.begin('0-1-1', 0, p(0));
    for (let i = 1; i <= 9; i++) g.add('0-1-1', p(i));
    g.end('0-1-1', p(10));
    const path = g.last(0);
    expect(path[0]).toEqual(p(0));
    expect(path[path.length - 1]).toEqual(p(10));
    expect(path.length).toBe(1 + Math.floor(9 / GHOST.every) + 1);
    expect(g.last(1)).toEqual([]);
  });

  it('the newest finished shot replaces the old ghost; seats are separate', () => {
    const g = new GhostTrails();
    g.begin('a', 0, p(0));
    g.end('a', p(1));
    g.begin('b', 1, p(5));
    g.end('b', p(6));
    g.begin('c', 0, p(2));
    g.end('c', p(3));
    expect(g.last(0)).toEqual([p(2), p(3)]);
    expect(g.last(1)).toEqual([p(5), p(6)]);
  });

  it('caps the stored points', () => {
    const g = new GhostTrails();
    g.begin('a', 0, p(0));
    for (let i = 1; i < 5000; i++) g.add('a', p(i));
    g.end('a');
    expect(g.last(0).length).toBeLessThanOrEqual(GHOST.maxPoints);
  });

  it('unknown ids are ignored and clear() forgets everything', () => {
    const g = new GhostTrails();
    g.add('nope', p(1));
    g.end('nope');
    g.begin('a', 0, p(0));
    g.end('a', p(1));
    g.clear();
    expect(g.last(0)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/game/ghostTrail.test.ts`
Expected: FAIL — cannot resolve `./ghostTrail`.

- [ ] **Step 3: Implement**

```ts
// src/game/ghostTrail.ts
import type { Seat } from '../net/protocol';
import type { Vec } from '../util/math';

/** The faint path of each side's last arrow, so a player can see how the wind bent it. */
export const GHOST = { every: 3, maxPoints: 160 } as const;

interface Live {
  seat: Seat;
  pts: Vec[];
  n: number;
}

export class GhostTrails {
  private live = new Map<string, Live>();
  private done: [Vec[], Vec[]] = [[], []];

  begin(shotId: string, seat: Seat, at: Vec) {
    this.live.set(shotId, { seat, pts: [{ ...at }], n: 0 });
  }

  add(shotId: string, at: Vec) {
    const l = this.live.get(shotId);
    if (!l) return;
    if (++l.n % GHOST.every !== 0) return;
    if (l.pts.length >= GHOST.maxPoints - 1) return; // keep room for the end point
    l.pts.push({ ...at });
  }

  end(shotId: string, at?: Vec) {
    const l = this.live.get(shotId);
    if (!l) return;
    this.live.delete(shotId);
    if (at) l.pts.push({ ...at });
    this.done[l.seat] = l.pts;
  }

  last(seat: Seat): readonly Vec[] {
    return this.done[seat];
  }

  clear() {
    this.live.clear();
    this.done = [[], []];
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/game/ghostTrail.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/game/ghostTrail.ts src/game/ghostTrail.test.ts
git commit -m "Ghost trails: keep each side's last arrow path (pure, tested)"
```

---

### Task 3: The Wind cues setting

**Files:**
- Modify: `src/state/save.ts:45-50` (the `Settings` interface) and `:89` (`DEFAULT_SETTINGS`)
- Modify: `src/ui/modals.ts:76` (Controls section)
- Test: `src/state/save.test.ts`

**Interfaces:**
- Produces: `settings.windCues: boolean` (default `true`).

- [ ] **Step 1: Write the failing test**

`settings` is loaded once at import (`src/state/save.ts:119`, key `stickarcher.settings.v1`) through `conform(saved, DEFAULT_SETTINGS)`, so test the merge directly. In `src/state/save.ts:89` change `const DEFAULT_SETTINGS` to `export const DEFAULT_SETTINGS` (needed by the test). Then append to `src/state/save.test.ts`, and add `DEFAULT_SETTINGS` to its `./save` import plus `import { conform } from './conform';`:

```ts
describe('wind cues setting', () => {
  it('defaults to on, also for a save written before the setting existed', () => {
    expect(DEFAULT_SETTINGS.windCues).toBe(true);
    const old = { sfx: 0.5, vibration: false, muted: false, aimAssist: false };
    expect(conform(old, DEFAULT_SETTINGS)).toEqual({ ...old, windCues: true });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/state/save.test.ts`
Expected: FAIL — `windCues` is `undefined`.

- [ ] **Step 3: Implement**

In `Settings` add:

```ts
  /** Pennant and leaves that show the wind's direction and rough strength (DECISIONS "Wind tells"). */
  windCues: boolean;
```

Change `DEFAULT_SETTINGS` to:

```ts
const DEFAULT_SETTINGS: Settings = { sfx: 1, vibration: true, muted: false, aimAssist: true, windCues: true };
```

(`conform` fills the missing field from the defaults for older saves — that is what the test checks.)

In `src/ui/modals.ts`, under the Aim assist line:

```ts
  toggle(L.row('Wind cues (flag and leaves)'), () => settings.windCues, (v) => (settings.windCues = v));
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/state/save.test.ts && npm run typecheck`
Expected: PASS, no type errors (fix any other `Settings` literal the typecheck reports — e.g. a cloud-save test fixture — by adding `windCues: true`).

- [ ] **Step 5: Commit**

```bash
git add src/state/save.ts src/state/save.test.ts src/ui/modals.ts
git commit -m "Settings: Wind cues toggle (default on)"
```

---

### Task 4: Draw the pennant, leaves and ghosts in the duel

**Files:**
- Modify: `src/scenes/GameScene.ts` — imports, fields, `init()`, `setupRound()` (359–384), `update()` (569–587), `spawnArrow()` (482–492), `stepArrows()` (612–652), `stick()` (680–687), `onArcherHit()` (689), `onBirdHit()` (765)

**Interfaces:**
- Consumes: `windTell`, `WindTell` (Task 1); `GhostTrails` (Task 2); `settings.windCues` (Task 3).

- [ ] **Step 1: Imports, fields, init**

```ts
import { windTell, WindTell } from '../game/windTells';
import { GhostTrails } from '../game/ghostTrail';
```

Fields:

```ts
  private tell!: WindTell;
  private flagG!: Phaser.GameObjects.Graphics;
  private leafG!: Phaser.GameObjects.Graphics;
  private ghostG!: Phaser.GameObjects.Graphics;
  private ghosts = new GhostTrails();
  private leaves: { x: number; y: number; phase: number; size: number }[] = [];
  private leafDebt = 0;
  private flagT = 0;
```

In `init()`: `this.ghosts = new GhostTrails(); this.leaves = []; this.leafDebt = 0;`.

In `create()`, after `this.preview = …`:

```ts
    this.ghostG = this.add.graphics().setDepth(23);
    this.flagG = this.add.graphics().setDepth(12);
    this.leafG = this.add.graphics().setDepth(17);
```

- [ ] **Step 2: New round: read the tell, clear ghosts and leaves**

In `setupRound()` after `this.env = envFor(this.layout);`:

```ts
    this.tell = windTell(this.layout.wind);
    this.ghosts.clear();
    this.leaves = [];
```

- [ ] **Step 3: Record ghost paths**

In `spawnArrow()`, before `this.arrows.push(a);`: `this.ghosts.begin(shotId, seat, origin);`
(For a fast-forwarded remote arrow the start is the real origin; the skipped part is a straight-ish segment and reads fine.)

In `stepArrows()`, right after `step(a.pos, a.vel, this.arrowEnv(a), dt);`: `this.ghosts.add(a.shotId, a.pos);`

Where an arrow ends:
- `stick()`: first line `this.ghosts.end(a.shotId, at);`
- `onArcherHit()`: after `const at = …`: `this.ghosts.end(a.shotId, at);`
- `onBirdHit()`: first line `this.ghosts.end(a.shotId, p);`
- the out-of-bounds/lifetime branch in `stepArrows()`: change `a.age = Infinity;` there to `{ this.ghosts.end(a.shotId); a.age = Infinity; }`

- [ ] **Step 4: Drawing**

Add to the FX section:

```ts
  /** Last arrow of each side as a faint dotted line (mine gold, theirs blue). */
  private drawGhosts() {
    this.ghostG.clear();
    ([0, 1] as Seat[]).forEach((seat) => {
      const pts = this.ghosts.last(seat);
      const color = seat === this.mySeat ? COLORS.gold : COLORS.gem;
      for (let i = 0; i < pts.length; i += 2) {
        this.ghostG.fillStyle(color, 0.28).fillCircle(sx(pts[i].x), sy(pts[i].y), 3);
      }
    });
  }

  /** A pennant on top of the pillar: hangs in calm air, streams out and flutters in strong wind. */
  private drawFlag(dt: number) {
    const g = this.flagG;
    g.clear();
    if (!settings.windCues) return;
    const t = this.tell;
    this.flagT += dt * t.flutterHz * Math.PI * 2;
    const P = this.layout.pillar;
    const baseX = sx(P.x);
    const topY = sy(P.y + P.h / 2 + 1.3);
    const footY = sy(P.y + P.h / 2);
    g.lineStyle(5, 0x3b2a1a, 1).lineBetween(baseX, footY, baseX, topY);
    // Cloth: from straight down (lift 0) toward the wind (lift 90°), drawn on screen (mirror-aware).
    const screenDir = (t.dir === 0 ? 1 : t.dir) * viewSign();
    const lift = Phaser.Math.DegToRad(t.flagLiftDeg + Math.sin(this.flagT) * 6 * (0.3 + t.strength));
    const len = 0.9 * PPU;
    const tipX = baseX + Math.sin(lift) * len * screenDir;
    const tipY = topY + Math.cos(lift) * len;
    const wave = Math.sin(this.flagT * 1.7) * 8 * t.strength;
    g.fillStyle(0xd23b2b, 1).fillTriangle(baseX, topY, baseX, topY + 0.36 * PPU, tipX, tipY + wave);
  }

  /** Leaves drifting with the wind; in calm air a few float about slowly. */
  private updateLeaves(dt: number) {
    const g = this.leafG;
    g.clear();
    if (!settings.windCues) return;
    const t = this.tell;
    const EDGE = 11.5;
    this.leafDebt += t.leavesPerSec * dt;
    while (this.leafDebt >= 1) {
      this.leafDebt -= 1;
      const from = t.dir === 0 ? rand(-EDGE, EDGE) : -t.dir * EDGE;
      this.leaves.push({ x: from, y: rand(-3.5, 5), phase: rand(0, 6.28), size: rand(4, 8) });
    }
    for (const l of this.leaves) {
      l.phase += dt * 3;
      l.x += (t.leafDrift + Math.sin(l.phase) * 0.25) * dt;
      l.y += (Math.cos(l.phase * 0.7) * 0.3 - 0.15) * dt;
      g.fillStyle(0x7a9a3a, 0.85).fillEllipse(sx(l.x), sy(l.y), l.size * 1.6, l.size);
    }
    this.leaves = this.leaves.filter((l) => Math.abs(l.x) <= EDGE + 0.5 && l.y > -5);
    if (this.leaves.length > 40) this.leaves.splice(0, this.leaves.length - 40);
  }
```

Add `rand` to the `../util/math` import (it is exported there).

In `update()`, after `this.renderArrows(dt);`:

```ts
    this.drawFlag(dt);
    this.updateLeaves(dt);
    this.drawGhosts();
```

- [ ] **Step 5: Typecheck and test**

Run: `npm run typecheck && npm test`
Expected: clean; all tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/scenes/GameScene.ts
git commit -m "Duel: pennant and leaves show the wind; ghost of each side's last arrow"
```

---

### Task 5: Check in the browser, docs, owner decision

- [ ] **Step 1: Play it** at `http://localhost:5173/?profile=wind` (Practice, Easy). Check and note:
  1. Strong wind round: pennant streams out on the pillar, leaves cross from the upwind side; arrows bend the same way.
  2. Calm round: pennant hangs, a few leaves float.
  3. After each shot a dotted ghost of it stays (gold for me, blue for the opponent) until that side shoots again; cleared at the next round.
  4. Settings → Wind cues off: no pennant or leaves in the next match; ghosts stay (they are not a wind readout).
  5. Two tabs (local hub, `?profile=a` / `?profile=b`): the guest's mirrored view shows the pennant and leaves blowing the same way relative to the arrows.
  6. Leaves never cover the HUD (they are world objects at depth 17, under the HUD camera).

- [ ] **Step 2: Docs**

`PROJECT_DOCUMENTATION.md` §3, new row:

```md
| Wind tells (pennant on the pillar, drifting leaves) and ghost trails of each side's last arrow ([plan](../docs/superpowers/plans/2026-12-16-hook-2-wind-tells.md)); Settings → Wind cues | 🟡 | Built <date>. Visual only, from the round seed (same on both phones, no protocol change). Unit tests for the tell maths and ghost paths; browser: <what you saw>. Default <on/off per owner> |
```

`PROJECT_DOCUMENTATION.md` §4 Controls, add: "**Wind cues** (Settings, default <on/off>): a pennant on the pillar and drifting leaves show the wind's direction and rough strength — never a number. A dotted ghost shows each side's last arrow."

`QA_TEST_PLAN.md` §5 cases (P1): the five checks from Step 1. §14 (settings): "Wind cues toggle persists across restarts and cloud-save restore". Log the run in §18.

`DECISIONS.md`, new entry (and add one line at the end of "No wind or gravity readout in a match": "See 'Wind tells' below."):

```md
## Wind tells (pennant, leaves) and ghost trails
**Date:** <date>. Hook plan 2 of 3. Owner decision: default <on/off> (<how the owner said so>).

The 2026-11-28 decision removed the wind *readout* so players learn the wind from their arrows.
Play-testing thought: with only the arrows to go on, every round's first shot is a guess, which
feels unfair rather than skilful. The tells keep the spirit — no number, no arrow icon, only
approximate cues a player learns to read — and a setting turns them off. Birds do not drift with
the wind on purpose: `birdPos` is shared with hit detection and Target Smash. **How to apply:**
never add a wind value or icon to the HUD; new tells go through `windTell()`.
```

- [ ] **Step 3: Gate and commit**

Run: `npm run typecheck && npm test` — expected pass.

```bash
git add ../Documentation/PROJECT_DOCUMENTATION.md ../Documentation/QA_TEST_PLAN.md ../Documentation/DECISIONS.md
git commit -m "Wind tells: status row, rules, QA cases and run, DECISIONS entry"
```

- [ ] **Step 4: Ship (CLAUDE.md §5)** — only after the owner has decided the default. Merge `hook-wind-tells` into `main`, re-run the gate on the merged result, delete the branch, secret scan, `git push origin main`. Nothing to deploy (client-only; reaches players through the owner's Android build).
