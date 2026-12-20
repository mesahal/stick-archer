# Archer Body Rig Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Adventurer is drawn as cut-out body parts moved by a small rig, so head, torso, both arms and the bow swing together with the aim; other archers keep the single sprite until they get parts.

**Architecture:** A pure module `rig.ts` turns `{aimDeg, pose, charge01}` plus a per-archer joint definition into joint positions and bone angles (two-bone IK for the arms). A thin Phaser renderer `archerRig.ts` owns one image per part, each with its origin on its joint, and applies the solved angles. `Archer` uses the rig for `idle`, `charge` and `fire` when the archer has a rig definition, and keeps the old sprite path otherwise. Parts are cut from the existing sprite by a script from marked joints; hidden areas are painted in Google Flow. Spec: `docs/superpowers/specs/2026-12-21-archer-body-rig-design.md`.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest, Python (Pillow, numpy, scipy), ImageMagick, Google Flow.

## Global Constraints

- Sprite canvas 360x480 px, feet at x=187, y=450 (`archer.ts` `ORIGIN_X = 0.52`, `ORIGIN_Y = 450/480`); the sprite faces right and mirrors for the right-hand archer through `screenFacing`.
- Visual only: no change to `ballistics.ts`, `GameScene.ts` rules, `net/match.ts`, protocol or economy (CLAUDE.md §2 referee rule does not apply). Arrows still leave from `bowPointFor` in `geometry.ts`.
- Sway runs from `SWAY.minDeg = -30` to `SWAY.maxDeg = 58`; its middle is `AIM_MID = 14` (`src/game/aimPose.ts`, to be moved to `rig.ts` in Task 5).
- `duck`, `ragdoll` and the dying/corpse path keep their single images; an archer without a rig keeps today's sprite and pivoting bow (`AIM_SWING` in `archer.ts`).
- Part images are full-canvas 360x480 RGBA PNGs (transparent outside the part) so each pivot is simply the joint's canvas position and no per-part crop bookkeeping exists. Stored at `phaser-game/public/assets/rig/<art>/<part>.png`.
- Pilot only the Adventurer; rolling out to the other 19 archers needs the owner's go after Task 6.
- Art account: Flow, mdsahal.info@gmail.com, project "Stick Archer", 3:4, x1, no paid credits (memory `flow_chrome_workflow`); workflow in `2026-12-21-aim-body-swing-flow-handoff.md`.
- Shipping follows CLAUDE.md §5 (client-only, no Firebase deploy). Docs updated in the same change: `PROJECT_DOCUMENTATION.md` §3, `QA_TEST_PLAN.md` (AD48), `DECISIONS.md`, `ART_ASSET_PROMPTS.md`, `phaser-game/README.md`.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/game/rig.ts` (new) | Pure: types, two-bone IK, `solveRig` |
| `phaser-game/src/game/rig.test.ts` (new) | Tests for the above |
| `phaser-game/src/game/rigData.ts` (new) | `RIGS`: per-archer joint definitions and part list; `rigFor(art)` |
| `phaser-game/src/game/archerRig.ts` (new) | Phaser renderer: one image per part, `update(pose, ...)` |
| `phaser-game/src/game/archer.ts` | Use the rig when `rigFor(art)` exists; drop the frame cross-fade |
| `phaser-game/src/scenes/BootScene.ts` | Load part images for archers in `RIGS` |
| `phaser-game/scripts/joint-grid.py` (new) | Draw a labelled grid over a sprite to read joint positions |
| `phaser-game/scripts/cut-parts.py` (new) | Cut a sprite into part PNGs from `rigData` joints |
| `phaser-game/public/assets/rig/adventurer/*.png` (new) | The parts |

---

### Task 1: Pure rig maths

**Files:**
- Create: `phaser-game/src/game/rig.ts`
- Test: `phaser-game/src/game/rig.test.ts`

**Interfaces:**
- Produces: `interface Pt { x: number; y: number }`; `interface RigDef { waist: Pt; neck: Pt; frontShoulder: Pt; backShoulder: Pt; cheek: Pt; frontUpperLen: number; frontForeLen: number; backUpperLen: number; backForeLen: number }` (all canvas px, rest pose = the charge sprite); `type RigPoseName = 'idle' | 'charge' | 'fire'`; `interface RigInput { aimDeg: number; pose: RigPoseName; charge01: number }`; `interface RigPose { torsoDeg: number; headDeg: number; frontShoulder: Pt; frontElbow: Pt; grip: Pt; backShoulder: Pt; backElbow: Pt; draw: Pt; neck: Pt; bowTiltDeg: number }`; `solveRig(def: RigDef, input: RigInput): RigPose`; `boneDeg(a: Pt, b: Pt): number`; constants `AIM_MID`, `TORSO_GAIN`, `HEAD_GAIN`, `ARM_GAIN`. Angles are degrees, clockwise on screen (canvas y points down), facing right; positive `aimDeg` aims up.

- [ ] **Step 1: Write the failing test**

```ts
// src/game/rig.test.ts
import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIM_MID, RigDef, solveRig } from './rig';

const def: RigDef = {
  waist: { x: 190, y: 290 },
  neck: { x: 200, y: 140 },
  frontShoulder: { x: 215, y: 160 },
  backShoulder: { x: 185, y: 165 },
  cheek: { x: 8, y: -4 },
  frontUpperLen: 55,
  frontForeLen: 60,
  backUpperLen: 55,
  backForeLen: 55,
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('solveRig', () => {
  it('keeps the front arm two bones long at every aim', () => {
    for (const aimDeg of [SWAY.minDeg, AIM_MID, SWAY.maxDeg]) {
      const p = solveRig(def, { aimDeg, pose: 'charge', charge01: 1 });
      expect(dist(p.frontShoulder, p.frontElbow)).toBeCloseTo(def.frontUpperLen, 3);
      expect(dist(p.frontElbow, p.grip)).toBeCloseTo(def.frontForeLen, 3);
    }
  });
  it('leans the torso back and tilts the bow back when aiming up, forward and forward when aiming down', () => {
    const up = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    const down = solveRig(def, { aimDeg: SWAY.minDeg, pose: 'charge', charge01: 1 });
    expect(up.torsoDeg).toBeLessThan(0);
    expect(down.torsoDeg).toBeGreaterThan(0);
    expect(up.bowTiltDeg).toBeLessThan(down.bowTiltDeg);
  });
  it('raises the fist when aiming up', () => {
    const up = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    const down = solveRig(def, { aimDeg: SWAY.minDeg, pose: 'charge', charge01: 1 });
    expect(up.grip.y).toBeLessThan(down.grip.y);
  });
  it('pulls the string hand from the bow to the cheek as the draw grows', () => {
    const none = solveRig(def, { aimDeg: AIM_MID, pose: 'charge', charge01: 0 });
    const full = solveRig(def, { aimDeg: AIM_MID, pose: 'charge', charge01: 1 });
    expect(dist(none.draw, none.grip)).toBeLessThan(dist(full.draw, full.grip));
    expect(dist(full.draw, { x: full.neck.x + def.cheek.x, y: full.neck.y + def.cheek.y })).toBeLessThan(40);
  });
  it('keeps the back arm two bones long even when the hand is out of reach', () => {
    const p = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    expect(dist(p.backShoulder, p.backElbow)).toBeCloseTo(def.backUpperLen, 3);
    expect(dist(p.backElbow, p.draw)).toBeCloseTo(def.backForeLen, 3);
  });
  it('idle: the arm hangs below the shoulder at the lowest aim and rises with it', () => {
    const low = solveRig(def, { aimDeg: SWAY.minDeg, pose: 'idle', charge01: 0 });
    const high = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'idle', charge01: 0 });
    expect(low.grip.y).toBeGreaterThan(low.frontShoulder.y);
    expect(high.grip.y).toBeLessThan(low.grip.y);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd phaser-game && npx vitest run src/game/rig.test.ts`
Expected: FAIL, cannot resolve `./rig`.

- [ ] **Step 3: Implement**

```ts
// src/game/rig.ts
import { SWAY } from '../config';
import { clamp, lerp } from '../util/math';

/**
 * The archer's body as a small rig, in sprite canvas px (360x480, y down), facing right. Angles are degrees, clockwise on
 * screen; a positive aimDeg aims up. Pure: Phaser never enters here. Visual only.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface RigDef {
  /** Pivot of the torso lean (hips). */
  waist: Pt;
  /** Pivot of the head turn, rest pose. */
  neck: Pt;
  frontShoulder: Pt;
  backShoulder: Pt;
  /** Where the string hand rests at full draw, relative to the neck. */
  cheek: Pt;
  frontUpperLen: number;
  frontForeLen: number;
  backUpperLen: number;
  backForeLen: number;
}
export type RigPoseName = 'idle' | 'charge' | 'fire';
export interface RigInput {
  aimDeg: number;
  pose: RigPoseName;
  /** 0 = string at the bow, 1 = full draw. */
  charge01: number;
}
export interface RigPose {
  torsoDeg: number;
  headDeg: number;
  neck: Pt;
  frontShoulder: Pt;
  frontElbow: Pt;
  grip: Pt;
  backShoulder: Pt;
  backElbow: Pt;
  draw: Pt;
  bowTiltDeg: number;
}

export const AIM_MID = (SWAY.minDeg + SWAY.maxDeg) / 2;
/** Degrees the torso leans back per degree of aim above the middle (forward when below). */
export const TORSO_GAIN = 0.12;
export const HEAD_GAIN = 0.2;
/** The painted arm covers less angle than the shot (the sway is wide); 0.6 keeps it believable. */
export const ARM_GAIN = 0.6;
/** Fraction of full arm length the front fist is held at when aiming. */
export const REACH = 0.97;

const rad = (d: number) => (d * Math.PI) / 180;

export const boneDeg = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

export function rotateAbout(p: Pt, c: Pt, deg: number): Pt {
  const r = rad(deg);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(r) - dy * Math.sin(r), y: c.y + dx * Math.sin(r) + dy * Math.cos(r) };
}

/** Two-bone IK: the elbow for a shoulder and a target; the target is pulled in to the arm's reach. `bend` +1 puts the elbow below the line. */
export function twoBone(shoulder: Pt, target: Pt, l1: number, l2: number, bend: 1 | -1): { elbow: Pt; hand: Pt } {
  const dx = target.x - shoulder.x;
  const dy = target.y - shoulder.y;
  const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.001, l1 + l2 - 0.001);
  const base = Math.atan2(dy, dx);
  // Law of cosines: the angle at the shoulder between the upper arm and the shoulder-target line.
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const up = base + bend * a;
  const elbow = { x: shoulder.x + Math.cos(up) * l1, y: shoulder.y + Math.sin(up) * l1 };
  const hand = { x: shoulder.x + Math.cos(base) * d, y: shoulder.y + Math.sin(base) * d };
  return { elbow, hand };
}

/** Relaxed carry: the front arm hangs and lifts with the aim (degrees above horizontal, negative = below). */
const idleArmDeg = (aimDeg: number) => lerp(-70, 35, clamp((aimDeg - SWAY.minDeg) / (SWAY.maxDeg - SWAY.minDeg), 0, 1));

export function solveRig(def: RigDef, input: RigInput): RigPose {
  const rel = input.aimDeg - AIM_MID;
  const torsoDeg = -TORSO_GAIN * rel;
  const headDeg = -HEAD_GAIN * rel;
  const rot = (p: Pt) => rotateAbout(p, def.waist, torsoDeg);
  const neck = rot(def.neck);
  const frontShoulder = rot(def.frontShoulder);
  const backShoulder = rot(def.backShoulder);

  const armDeg = input.pose === 'idle' ? idleArmDeg(input.aimDeg) : ARM_GAIN * input.aimDeg;
  const reach = (def.frontUpperLen + def.frontForeLen) * REACH;
  const dir = { x: Math.cos(rad(armDeg)), y: -Math.sin(rad(armDeg)) };
  const gripTarget = { x: frontShoulder.x + dir.x * reach, y: frontShoulder.y + dir.y * reach };
  const front = twoBone(frontShoulder, gripTarget, def.frontUpperLen, def.frontForeLen, 1);

  let drawTarget: Pt;
  if (input.pose === 'idle') {
    const hang = (def.backUpperLen + def.backForeLen) * 0.92;
    drawTarget = { x: backShoulder.x + hang * 0.12, y: backShoulder.y + hang };
  } else {
    const cheek = rotateAbout({ x: neck.x + def.cheek.x, y: neck.y + def.cheek.y }, neck, headDeg);
    const t = clamp(input.charge01, 0, 1);
    drawTarget = { x: lerp(front.hand.x, cheek.x, t), y: lerp(front.hand.y, cheek.y, t) };
  }
  const back = twoBone(backShoulder, drawTarget, def.backUpperLen, def.backForeLen, 1);

  // The bow stands perpendicular to the arm's line, so a higher aim tilts it back (counter-clockwise).
  const bowTiltDeg = -armDeg;
  return { torsoDeg, headDeg, neck, frontShoulder, frontElbow: front.elbow, grip: front.hand, backShoulder, backElbow: back.elbow, draw: back.hand, bowTiltDeg };
}
```

Check `clamp` and `lerp` are exported by `src/util/math.ts` (they are, lines 15-16).

- [ ] **Step 4: Run and see it pass**

Run: `cd phaser-game && npx vitest run src/game/rig.test.ts && npm run typecheck`
Expected: PASS. If the "bow tilt" test fails, the sign convention is the bug: aim up must give a more negative `bowTiltDeg` than aim down.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game/rig.ts phaser-game/src/game/rig.test.ts
git commit -m "Rig maths: torso/head lean, two-bone arms, string hand to cheek (pure, tested)"
```

---

### Task 2: Mark the Adventurer's joints

**Files:**
- Create: `phaser-game/scripts/joint-grid.py`
- Create: `phaser-game/src/game/rigData.ts`
- Test: `phaser-game/src/game/rig.test.ts` (append)

**Interfaces:**
- Consumes: `RigDef`, `Pt` (Task 1).
- Produces: `interface PartDef { name: PartName; joint: Pt; z: number }`; `type PartName = 'legs' | 'torso' | 'head' | 'backUpper' | 'backFore' | 'frontUpper' | 'frontFore'`; `interface RigData { def: RigDef; joints: { frontElbow: Pt; frontWrist: Pt; backElbow: Pt; backWrist: Pt; hip: Pt }; parts: PartDef[] }`; `RIGS: Record<string, RigData>`; `rigFor(art: string): RigData | undefined`. `joints` are the rest-pose points on the charge sprite, from which Task 3 cuts the parts and Task 5 computes each part's rest angle.

- [ ] **Step 1: Joint-grid helper**

```python
#!/usr/bin/env python3
"""Draw a labelled 20 px grid over a sprite so joint positions can be read by eye.

  scripts/joint-grid.py <sprite.png> <out.png> [x0 y0 x1 y1]     (crop in canvas px; default the whole 360x480 frame)

The output is scaled 3x with grid lines every 20 canvas px and labels in canvas coordinates.
"""
import sys
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = (int(v) for v in sys.argv[3:7]) if len(sys.argv) >= 7 else (0, 0, 360, 480)
S = 3
im = Image.open(src).convert('RGBA')
bg = Image.new('RGBA', im.size, (122, 138, 154, 255))
bg.alpha_composite(im)
bg = bg.crop((x0, y0, x1, y1)).resize(((x1 - x0) * S, (y1 - y0) * S), Image.NEAREST).convert('RGB')
d = ImageDraw.Draw(bg)
for x in range((x0 // 20) * 20, x1 + 1, 20):
    if x >= x0:
        d.line([((x - x0) * S, 0), ((x - x0) * S, bg.height)], fill=(255, 255, 0), width=1)
        d.text(((x - x0) * S + 2, 2), str(x), fill=(255, 255, 255))
for y in range((y0 // 20) * 20, y1 + 1, 20):
    if y >= y0:
        d.line([(0, (y - y0) * S), (bg.width, (y - y0) * S)], fill=(255, 255, 0), width=1)
        d.text((2, (y - y0) * S + 2), str(y), fill=(255, 255, 255))
bg.save(out)
```

- [ ] **Step 2: Read the joints.** Run `python3 scripts/joint-grid.py public/assets/chars/adventurer_charge.png /tmp/adv_charge_grid.png` and open the image. Read, in canvas px: waist (the belt centre), neck (where the head meets the scarf), front shoulder, front elbow, front wrist (where the fist starts), back shoulder, back elbow, back wrist, the cheek point (where the back hand sits at full draw, minus the neck), and the hip line (top of the trousers) for the legs. Zoom into crops (`x0 y0 x1 y1` arguments) for accuracy, about ±2 px. Starting estimates from the level charge sprite (verify each one): neck (200,138), front shoulder (212,158), front elbow (262,152), front wrist (305,152), back shoulder (190,160), back elbow (150,150), back wrist (172,135), waist (190,285), hip (190,300).

- [ ] **Step 3: Write `rigData.ts` with what you read (the numbers below are placeholders to replace with your readings; lengths are the distances between the joints you read)**

```ts
// src/game/rigData.ts
import type { Pt, RigDef } from './rig';

export type PartName = 'legs' | 'torso' | 'head' | 'backUpper' | 'backFore' | 'frontUpper' | 'frontFore';
export interface PartDef {
  name: PartName;
  /** Pivot in canvas px: the joint this part turns about (rest pose). */
  joint: Pt;
  /** Draw order, low first. */
  z: number;
}
export interface RigData {
  def: RigDef;
  joints: { frontElbow: Pt; frontWrist: Pt; backElbow: Pt; backWrist: Pt; hip: Pt };
  parts: PartDef[];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function build(j: { waist: Pt; neck: Pt; frontShoulder: Pt; frontElbow: Pt; frontWrist: Pt; backShoulder: Pt; backElbow: Pt; backWrist: Pt; hip: Pt; cheekRel: Pt }): RigData {
  return {
    def: {
      waist: j.waist,
      neck: j.neck,
      frontShoulder: j.frontShoulder,
      backShoulder: j.backShoulder,
      cheek: j.cheekRel,
      frontUpperLen: dist(j.frontShoulder, j.frontElbow),
      frontForeLen: dist(j.frontElbow, j.frontWrist),
      backUpperLen: dist(j.backShoulder, j.backElbow),
      backForeLen: dist(j.backElbow, j.backWrist),
    },
    joints: { frontElbow: j.frontElbow, frontWrist: j.frontWrist, backElbow: j.backElbow, backWrist: j.backWrist, hip: j.hip },
    parts: [
      { name: 'legs', joint: j.hip, z: 0 },
      { name: 'backUpper', joint: j.backShoulder, z: 1 },
      { name: 'backFore', joint: j.backElbow, z: 2 },
      { name: 'torso', joint: j.waist, z: 3 },
      { name: 'head', joint: j.neck, z: 4 },
      { name: 'frontUpper', joint: j.frontShoulder, z: 5 },
      { name: 'frontFore', joint: j.frontElbow, z: 6 },
    ],
  };
}

/** Archers that have body parts (public/assets/rig/<art>/<part>.png); others keep the single sprite. */
export const RIGS: Record<string, RigData> = {
  adventurer: build({
    waist: { x: 190, y: 285 },
    neck: { x: 200, y: 138 },
    frontShoulder: { x: 212, y: 158 },
    frontElbow: { x: 262, y: 152 },
    frontWrist: { x: 305, y: 152 },
    backShoulder: { x: 190, y: 160 },
    backElbow: { x: 150, y: 150 },
    backWrist: { x: 172, y: 135 },
    hip: { x: 190, y: 300 },
    cheekRel: { x: -28, y: -3 },
  }),
};

export const rigFor = (art: string): RigData | undefined => RIGS[art];
```

(Which parts sit above the torso and which below depends on the art: the back arm in the charge sprite lies in front of the chest, so if the cut shows the back arm hidden behind the torso, raise `backUpper`/`backFore` `z` above 3.)

- [ ] **Step 4: Test the data (append to `rig.test.ts`)**

```ts
import { rigFor, RIGS } from './rigData';

describe('rig data', () => {
  it('every rigged archer has all seven parts with unique draw orders and sane bone lengths', () => {
    for (const [art, r] of Object.entries(RIGS)) {
      expect(r.parts.map((p) => p.name).sort(), art).toEqual(['backFore', 'backUpper', 'frontFore', 'frontUpper', 'head', 'legs', 'torso']);
      expect(new Set(r.parts.map((p) => p.z)).size, art).toBe(7);
      for (const len of [r.def.frontUpperLen, r.def.frontForeLen, r.def.backUpperLen, r.def.backForeLen]) {
        expect(len, art).toBeGreaterThan(20);
        expect(len, art).toBeLessThan(120);
      }
    }
  });
  it('rigFor finds the Adventurer and nobody else yet', () => {
    expect(rigFor('adventurer')).toBeDefined();
    expect(rigFor('nobody')).toBeUndefined();
  });
});
```

- [ ] **Step 5: Run**

Run: `cd phaser-game && npx vitest run src/game/rig.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add phaser-game/scripts/joint-grid.py phaser-game/src/game/rigData.ts phaser-game/src/game/rig.test.ts
git commit -m "Adventurer rig joints and the joint-grid helper"
```

---

### Task 3: Cut the sprite into parts

**Files:**
- Create: `phaser-game/scripts/cut-parts.py`
- Create: `phaser-game/public/assets/rig/adventurer/{legs,torso,head,backUpper,backFore,frontUpper,frontFore}.png`
- Create: `phaser-game/scripts/rig-joints.json` (exported from `rigData.ts` numbers; one source for the script)

**Interfaces:**
- Consumes: the joint numbers of Task 2.
- Produces: seven full-canvas (360x480) RGBA PNGs per archer. Each is the source sprite's pixels inside that part's mask (arms: a capsule slightly wider than the limb, dilated 2 px so neighbours overlap and seams hide). The torso is what remains after the arms, head and legs are removed, so it has holes where the arms covered it (filled in Task 4).

- [ ] **Step 1: Export the joints.** Write `scripts/rig-joints.json` with the same numbers as `rigData.ts` (`neck`, shoulders, elbows, wrists, `hip`, `waist`) plus capsule radii in px: `{"adventurer": {"neck": [200,138], ..., "radii": {"upper": 15, "fore": 14, "fist": 18}}}`. Keep the two in sync; a comment in both files says so.

- [ ] **Step 2: Write the cut script**

```python
#!/usr/bin/env python3
"""Cut a bow-less archer sprite into rig parts.

  scripts/cut-parts.py <art>      reads public/assets/chars/<art>_charge.png and scripts/rig-joints.json,
                                  writes public/assets/rig/<art>/<part>.png (360x480 each)

Masks (priority order): frontFore, backFore, frontUpper, backUpper (capsules around the bones, radius from the JSON, grown 2 px),
head (above the neck line), legs (below the hip line), torso (everything left). The arm and head masks are grown by 2 px
without being removed again from the neighbour, so parts overlap by a couple of pixels and joints show no gap.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

art = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), '..')
src = np.asarray(Image.open(os.path.join(root, 'public/assets/chars', f'{art}_charge.png')).convert('RGBA'))
J = json.load(open(os.path.join(os.path.dirname(__file__), 'rig-joints.json')))[art]
H, W = src.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
alpha = src[:, :, 3] > 8


def capsule(p, q, r):
    p, q = np.array(p, float), np.array(q, float)
    d = q - p
    L2 = float(d @ d) or 1.0
    t = np.clip(((xx - p[0]) * d[0] + (yy - p[1]) * d[1]) / L2, 0, 1)
    cx, cy = p[0] + t * d[0], p[1] + t * d[1]
    return (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r


def grow(m, px=2):
    return ndimage.binary_dilation(m, iterations=px)


R = J['radii']
front_fore = capsule(J['frontElbow'], J['frontWrist'], R['fore']) | capsule(J['frontWrist'], [J['frontWrist'][0] + 14, J['frontWrist'][1]], R['fist'])
back_fore = capsule(J['backElbow'], J['backWrist'], R['fore']) | capsule(J['backWrist'], [J['backWrist'][0] + 8, J['backWrist'][1] - 6], R['fist'])
front_upper = capsule(J['frontShoulder'], J['frontElbow'], R['upper'])
back_upper = capsule(J['backShoulder'], J['backElbow'], R['upper'])
head = yy < J['neck'][1] + 2  # the head sits above the neck line
legs = yy >= J['hip'][1]

taken = np.zeros_like(alpha)
parts = {}
for name, m in [('frontFore', front_fore), ('backFore', back_fore), ('frontUpper', front_upper), ('backUpper', back_upper)]:
    own = m & alpha & ~taken
    parts[name] = grow(own) & alpha
    taken |= own
for name, m in [('head', head), ('legs', legs)]:
    own = m & alpha & ~taken
    parts[name] = grow(own) & alpha
    taken |= own
parts['torso'] = alpha & ~taken

out = os.path.join(root, 'public/assets/rig', art)
os.makedirs(out, exist_ok=True)
for name, m in parts.items():
    img = src.copy()
    img[~m] = 0
    Image.fromarray(img).save(os.path.join(out, f'{name}.png'))
    print(f'{name}: {int(m.sum())} px')
```

- [ ] **Step 3: Run it and look.** `cd phaser-game && python3 scripts/cut-parts.py adventurer`, then put all seven parts on a grey contact sheet (`montage` or a small Python script) and also re-composite them in `z` order to confirm they reassemble into the original sprite with no gaps. Fix joint numbers or radii and re-run until the arms are whole and the head is cut at the neck, not through the face or scarf.

- [ ] **Step 4: Commit the script and the parts**

```bash
git add phaser-game/scripts/cut-parts.py phaser-game/scripts/rig-joints.json phaser-game/public/assets/rig/adventurer
git commit -m "Adventurer body parts cut from the charge sprite"
```

---

### Task 4: Fill the hidden areas in Flow

**Files:**
- Modify: `phaser-game/public/assets/rig/adventurer/torso.png` (and `head.png` only if the cut shows a hole)
- Create: `docs/superpowers/plans/2026-12-21-archer-body-rig-flow-handoff.md` (for another agent, same format as `2026-12-21-aim-body-swing-flow-handoff.md`)

Where an arm covered the torso (chest behind the back arm, the shoulder joints and the front shoulder), the cut torso has holes. When the arms rotate away, those holes show. Flow paints them.

- [ ] **Step 1: Prepare the reference.** Composite `rig/adventurer/torso.png` plus `legs.png` on flat magenta as `/tmp/rigrefs/adventurer_torso_ref.jpg` (same `magick` pattern as the aim-pose handoff). Also prepare a mask preview showing where the holes are.

- [ ] **Step 2: Write the handoff** with the same account, mode, upload and download rules as `2026-12-21-aim-body-swing-flow-handoff.md`, and this prompt (attach the torso reference): "Same character as the attached image (same costume, colours, line weight and cel-shaded art style), same pose, size and framing, 3/4 side view facing right. The torso currently has missing patches where the arms were removed (the chest and both shoulders). Complete the torso so it is whole: a green tunic with the gold-trimmed scarf, belt and quiver strap, and rounded shoulder caps where the arms would attach. Do NOT add arms, hands, a bow or anything else; keep the head and legs exactly as they are. Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with dark outline, fantasy archer game." Acceptance: whole torso, no arms, nothing added, same size; up to 3 tries.

- [ ] **Step 3: Install.** After the agent returns the image, key and fit it with `scripts/fit-sprite.sh <in> <out> 416`, then use it only to fill the holes: composite the Flow torso under the cut torso (`magick cut_torso.png \( flow_torso.png \) -compose DstOver -composite`), so the original pixels stay and only the holes gain paint. Replace `torso.png`.

- [ ] **Step 4: Check.** Re-composite all seven parts: the figure must still match the original sprite, and with the arms removed from the picture the chest and shoulders must look whole.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/public/assets/rig/adventurer/torso.png docs/superpowers/plans/2026-12-21-archer-body-rig-flow-handoff.md
git commit -m "Adventurer torso with the hidden chest and shoulders painted in"
```

---

### Task 5: Renderer and Archer integration

**Files:**
- Create: `phaser-game/src/game/archerRig.ts`
- Modify: `phaser-game/src/game/archer.ts`, `phaser-game/src/scenes/BootScene.ts`
- Modify: `phaser-game/src/game/aimPose.ts` (remove) and its test, `phaser-game/src/game/geometry.ts` (remove `AIM_ART`, `AIM_ANCHORS`, `aimAnchor`, `AimFrameAnchor`), delete `phaser-game/public/assets/chars/adventurer_{idle,charge}_{up,down}.png` and `phaser-game/scripts/measure-aim-grip.py`

**Interfaces:**
- Consumes: `solveRig`, `RigPose`, `boneDeg`, `AIM_MID` (Task 1); `rigFor`, `PartName` (Task 2).
- Produces: `class ArcherRig { constructor(scene: Phaser.Scene, art: string, depth: number); update(args: { pose: RigPose; place: (p: Pt) => Pt; sf: 1 | -1; origin: Pt; scale: Pt }): void; setVisible(v: boolean): void; setTint(t: number | null): void; setAlpha(a: number): void; destroy(): void }`. `place` converts a canvas point to screen px (`Archer.canvasToScreen`), `sf` is `screenFacing`.

- [ ] **Step 1: Boot loading** (`BootScene.ts`, next to the character loop):

```ts
    for (const [art, r] of Object.entries(RIGS))
      for (const p of r.parts) this.load.image(`rig_${art}_${p.name}`, `rig/${art}/${p.name}.png`);
```
with `import { RIGS } from '../game/rigData';`.

- [ ] **Step 2: Renderer**

```ts
// src/game/archerRig.ts
import Phaser from 'phaser';
import { boneDeg, Pt, RigPose } from './rig';
import { PartName, rigFor } from './rigData';

/** Rest angle of each bone in the cut sprite (the charge pose), degrees. */
function restAngles(art: string): Record<'frontUpper' | 'frontFore' | 'backUpper' | 'backFore', number> {
  const r = rigFor(art)!;
  const j = r.joints;
  return {
    frontUpper: boneDeg(r.def.frontShoulder, j.frontElbow),
    frontFore: boneDeg(j.frontElbow, j.frontWrist),
    backUpper: boneDeg(r.def.backShoulder, j.backElbow),
    backFore: boneDeg(j.backElbow, j.backWrist),
  };
}

export class ArcherRig {
  private readonly images = new Map<PartName, Phaser.GameObjects.Image>();
  private readonly rest: ReturnType<typeof restAngles>;

  constructor(scene: Phaser.Scene, private readonly art: string, depth: number) {
    const r = rigFor(art)!;
    this.rest = restAngles(art);
    for (const p of r.parts) {
      // Each part image is the full 360x480 canvas, so its origin is the joint as a fraction of the canvas.
      const img = scene.add.image(0, 0, `rig_${art}_${p.name}`).setOrigin(p.joint.x / 360, p.joint.y / 480).setDepth(depth + p.z * 0.01);
      this.images.set(p.name, img);
    }
  }

  /** `place` maps a canvas point to screen px; `sf` is the screen facing; `scale` the sprite scale. */
  update(a: { pose: RigPose; place: (p: Pt) => Pt; sf: 1 | -1; scale: Pt }) {
    const { pose, place, sf, scale } = a;
    const r = rigFor(this.art)!;
    const set = (name: PartName, joint: Pt, deg: number) => {
      const img = this.images.get(name)!;
      const s = place(joint);
      img.setPosition(s.x, s.y).setScale(scale.x * sf, scale.y).setRotation(Phaser.Math.DegToRad(deg) * sf);
    };
    const absUpper = (from: Pt, to: Pt, rest: number) => boneDeg(from, to) - rest;
    set('legs', r.joints.hip, 0);
    set('torso', r.def.waist, pose.torsoDeg);
    set('head', r.def.neck, pose.torsoDeg + pose.headDeg);
    set('frontUpper', pose.frontShoulder, absUpper(pose.frontShoulder, pose.frontElbow, this.rest.frontUpper));
    set('frontFore', pose.frontElbow, absUpper(pose.frontElbow, pose.grip, this.rest.frontFore));
    set('backUpper', pose.backShoulder, absUpper(pose.backShoulder, pose.backElbow, this.rest.backUpper));
    set('backFore', pose.backElbow, absUpper(pose.backElbow, pose.draw, this.rest.backFore));
  }

  setVisible(v: boolean) {
    this.images.forEach((i) => i.setVisible(v));
  }
  setTint(t: number | null) {
    this.images.forEach((i) => (t === null ? i.clearTint() : i.setTint(t)));
  }
  setAlpha(a: number) {
    this.images.forEach((i) => i.setAlpha(a));
  }
  destroy() {
    this.images.forEach((i) => i.destroy());
  }
}
```

(Part joints move with the torso lean: the rig supplies `pose.frontShoulder`, `pose.backShoulder` after the lean; `legs` pivot at the fixed hip; `torso` pivots at the waist; `head` pivots at the leaned neck, so pass `pose.neck` rather than `r.def.neck` and `pose.torsoDeg + pose.headDeg`. Make that change when you see the head detach from the torso in Step 6.)

- [ ] **Step 3: Use it in `Archer`.** In the constructor, after `applyBaseTint(this.sprite)`: `const rd = rigFor(ARCHERS[character].art); if (rd) this.rig = new ArcherRig(scene, ARCHERS[character].art, 20);` with `private rig?: ArcherRig;`. In `layoutBow`, when `this.rig` exists and `pose` is `idle`, `charge` or `fire`: `const rp = solveRig(rigFor(art)!.def, { aimDeg: this.aimDeg, pose, charge01: this.charge01 })`; hide `this.sprite`; `this.rig.setVisible(true)`; `this.rig.update({ pose: rp, place: (p) => this.canvasToScreen(p.x, p.y), sf, scale: { x: SPRITE_SCALE, y: this.sprite.scaleY } })`; then take `gripPx = rp.grip`, `drawPx = rp.draw`, `tiltDeg = rp.bowTiltDeg + A.tilt` (A.tilt is the bow image's own rest tilt for that pose; start with `rp.bowTiltDeg` alone for `charge`/`fire` and tune in Step 6) in place of the anchor lookups. For other poses (`duck`) show `this.sprite` and hide the rig. Mirror `applyBaseTint`/hit flash (`this.rig.setTint(...)`), `revive` alpha (`this.rig.setAlpha`), `die` (hide the rig, the sprite path shows the corpse as today) and `destroy`. Delete `aimOverlay`, `applyAimFrames` and the `AIM_ART`/`aimAnchor` imports.

- [ ] **Step 4: Remove the frame cross-fade.** Delete `aimPose.ts` and its test (move `AIM_MID` into `rig.ts`, already there), delete `AIM_ART`, `AIM_ANCHORS`, `aimAnchor` and `AimFrameAnchor` from `geometry.ts`, delete the four `adventurer_*_up|down.png`, `scripts/measure-aim-grip.py` and the `AIM_ART` loading block in `BootScene.ts`.

- [ ] **Step 5: Run**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 6: Look at it.** `npm run dev`, `?profile=aim`, Practice → Normal; drive the archer with `__a.aimOverride` as in the pilot (the page only repaints when `__game.loop.step` is pumped, see memory `phaser_browser_testing`; take two screenshots in a row because the capture lags a step). Check, at lowest, middle and highest aim, standing and drawing, left archer and the mirrored right archer: no gaps at shoulders, elbows, neck or waist; feet planted; bow in the fist, perpendicular to the arm; string reaches the back hand; hit flash tints every part. Tune `TORSO_GAIN`, `HEAD_GAIN`, `ARM_GAIN`, the idle arm angles and the bow tilt by eye.

- [ ] **Step 7: Commit**

```bash
git add -A phaser-game/src phaser-game/public phaser-game/scripts
git commit -m "Archer renders from body parts through the rig; frame cross-fade removed"
```

---

### Task 6: Gate, docs, shipping

**Files:** `Documentation/PROJECT_DOCUMENTATION.md` §3, `Documentation/QA_TEST_PLAN.md` (AD48 and §18), `Documentation/DECISIONS.md`, `Documentation/ART_ASSET_PROMPTS.md`, `phaser-game/README.md`.

- [ ] **Step 1: Owner gate.** Send the owner a short clip or a set of screenshots (lowest, middle, highest aim, idle and drawing) and ask: go (rig the other 19), tweak, or stop (keep the bow swing only). Do nothing below before an answer.
- [ ] **Step 2: Docs.** DECISIONS: why parts, not frames (the frame swap read as pictures changing); the gains; the fallback. Status row 🟡 until seen on a phone. QA AD48: the new expected result. README: the new files and scripts. ART_ASSET_PROMPTS: the torso fill.
- [ ] **Step 3: Definition of done** (CLAUDE.md §2): typecheck, tests, Smoke set and AD48 in the browser including the mirrored view (`?net=local`, two tabs), sitting (no rig while down), death and rematch (parts hidden, then back), hit flash; then ship per §5: merge `wind-lean` after the owner approves its earlier commits (it also carries the bot skill cap, which needs a `functions` deploy), push; the owner builds the Android release.
- [ ] **Step 4: Plan the other 19** as a separate plan: copy the Adventurer joints, adjust per archer by eye, run `cut-parts.py`, one Flow torso fill per archer.

---

## Self-Review

- **Spec coverage:** rig maths (Task 1), joints and data (Task 2), part cutting (Task 3), hidden-area painting (Task 4), renderer and fallback (Task 5: archers without `rigFor` keep the sprite), removal of the superseded frame approach (Task 5 Step 4), gate and docs (Task 6). Out of scope (duck, ragdoll, other archers) is stated.
- **Placeholders:** the joint numbers in Task 2 and the radii in Task 3 are starting estimates that Steps 2/3 explicitly replace with readings from the sprite; the tuning of gains in Task 5 Step 6 is by eye by nature.
- **Types:** `RigDef`, `RigInput`, `RigPose`, `solveRig`, `boneDeg`, `twoBone`, `AIM_MID` (Task 1), `PartName`, `PartDef`, `RigData`, `RIGS`, `rigFor` (Task 2), `ArcherRig.update` (Task 5) use the same names across tasks. `charge01` already exists on `Archer`.
- **Risks:** hidden-area fills may need retries; seams at joints (parts overlap by 2 px); the bow's own rest tilt versus the rig's `bowTiltDeg` needs tuning on screen; the two-bone IK clamps to reach, which is tested.
