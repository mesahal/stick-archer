# Archer Body Swings With The Aim Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The archer's whole upper body, not just the bow, rises and falls with the aim sway, using extra painted poses so it looks hand-animated.

**Architecture:** Today each pose is one image (`<art>_idle`, `<art>_charge`, …) and the code-drawn bow pivots in a fixed hand (`AIM_SWING` in `archer.ts`). We add two extra painted frames per pose, aiming down and aiming up (`<art>_idle_down`, `_idle_up`, `_charge_down`, `_charge_up`); the existing image is the level frame. A pure function maps the sway angle to two neighbouring frames and a blend `t`; `Archer` cross-fades them and moves the bow grip, tilt and string hand with them. Art is rolled out one archer at a time: an archer with no aim frames keeps today's behaviour. **Visual only**: no physics, referee, protocol or economy change.

**Tech Stack:** TypeScript, Phaser 3.90, Vitest; Google Flow (Nano Banana 2.1) for art; `scripts/key-magenta.py` and `scripts/fit-sprite.sh` to key and fit sprites.

## Global Constraints

- Sway runs from `SWAY.minDeg = -30` to `SWAY.maxDeg = 58` (`src/config.ts`); the level frame stands for the middle, 14°.
- Sprite canvas is 360×480 px, feet at x≈187, y=450 (`geometry.ts`); every new image must be fitted to that canvas the same way as the existing poses.
- Gameplay is untouched: arrows still leave from `bowPointFor` (`geometry.ts`), so `GameScene.ts` and `net/match.ts` need no change (CLAUDE.md §2 referee rule does not apply). For a human opponent online the swing is a local animation only (DECISIONS "Wind bars and a swinging bow").
- Sitting (`duck` pose) and `fire`/`ragdoll` keep their single image; the swing applies to `idle` and `charge` only.
- Art account: Flow, mdsahal.info@gmail.com, project "Stick Archer", 3:4, x1, 0 credits (memory `flow_chrome_workflow`). Nothing edited with Flow's edit tool.
- Shipping follows CLAUDE.md §5; this is client-only, so no Firebase deploy. Android needs the owner's build.
- Docs touched in the same change: `Documentation/PROJECT_DOCUMENTATION.md` §3, `Documentation/QA_TEST_PLAN.md` (AD48), `Documentation/DECISIONS.md`, `Documentation/ART_ASSET_PROMPTS.md`.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/game/aimPose.ts` (new) | Pure: sway angle → `{ a, b, t }` frame blend, texture names, cross-fade alpha |
| `phaser-game/src/game/aimPose.test.ts` (new) | Tests for the above |
| `phaser-game/src/game/geometry.ts` | `AIM_ART` (archers that have the frames), `AIM_ANCHORS` (grip and string hand per frame), `aimAnchor()` |
| `phaser-game/src/scenes/BootScene.ts` | Load the extra images for `AIM_ART` only |
| `phaser-game/src/game/archer.ts` | Second sprite for the cross-fade, frame choice each tick, bow follows the blended anchors |
| `phaser-game/scripts/measure-aim-grip.py` (new) | Print grip candidates for the new frames |
| `phaser-game/public/assets/chars/<art>_{idle,charge}_{up,down}.png` (new) | The art, 4 per archer |

---

### Task 1: Pure aim-to-frame mapping

**Files:**
- Create: `phaser-game/src/game/aimPose.ts`
- Test: `phaser-game/src/game/aimPose.test.ts`

**Interfaces:**
- Produces: `type AimBand = 'down' | 'level' | 'up'`; `type AimPose = 'idle' | 'charge'`; `interface AimBlend { a: AimBand; b: AimBand; t: number }`; `aimBlend(aimDeg: number): AimBlend`; `aimTexture(art: string, pose: AimPose, band: AimBand): string`; `fadeAlpha(t: number): number`; `AIM_MID: number`.

- [ ] **Step 1: Write the failing test**

```ts
// src/game/aimPose.test.ts
import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIM_MID, aimBlend, aimTexture, fadeAlpha } from './aimPose';

describe('aimBlend', () => {
  it('lowest aim is all "down", the middle all "level", the top all "up"', () => {
    expect(aimBlend(SWAY.minDeg)).toEqual({ a: 'down', b: 'level', t: 0 });
    expect(aimBlend(AIM_MID)).toEqual({ a: 'down', b: 'level', t: 1 });
    expect(aimBlend(SWAY.maxDeg)).toEqual({ a: 'level', b: 'up', t: 1 });
  });
  it('blends the neighbouring frames in between', () => {
    const lo = aimBlend((SWAY.minDeg + AIM_MID) / 2);
    expect(lo.a).toBe('down');
    expect(lo.b).toBe('level');
    expect(lo.t).toBeCloseTo(0.5);
    const hi = aimBlend((AIM_MID + SWAY.maxDeg) / 2);
    expect(hi.a).toBe('level');
    expect(hi.b).toBe('up');
    expect(hi.t).toBeCloseTo(0.5);
  });
  it('clamps an angle outside the sway range', () => {
    expect(aimBlend(-90).t).toBe(0);
    expect(aimBlend(90)).toEqual({ a: 'level', b: 'up', t: 1 });
  });
});

describe('aimTexture', () => {
  it('level is the existing image; up and down are new ones', () => {
    expect(aimTexture('adventurer', 'idle', 'level')).toBe('adventurer_idle');
    expect(aimTexture('adventurer', 'charge', 'up')).toBe('adventurer_charge_up');
    expect(aimTexture('knight', 'idle', 'down')).toBe('knight_idle_down');
  });
});

describe('fadeAlpha', () => {
  it('holds the first frame, fades over the middle, then holds the second', () => {
    expect(fadeAlpha(0)).toBe(0);
    expect(fadeAlpha(0.3)).toBe(0);
    expect(fadeAlpha(0.5)).toBeCloseTo(0.5);
    expect(fadeAlpha(0.7)).toBe(1);
    expect(fadeAlpha(1)).toBe(1);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd phaser-game && npx vitest run src/game/aimPose.test.ts`
Expected: FAIL, cannot resolve `./aimPose`.

- [ ] **Step 3: Implement**

```ts
// src/game/aimPose.ts
import { SWAY } from '../config';
import { clamp } from '../util/math';

/**
 * Which painted frames show for a sway angle. The level frame (the existing `<art>_idle` / `<art>_charge`)
 * stands for the middle of the sway; `down` and `up` are the extra frames for the two ends. Visual only.
 */
export type AimBand = 'down' | 'level' | 'up';
export type AimPose = 'idle' | 'charge';
export interface AimBlend {
  a: AimBand;
  b: AimBand;
  /** 0 = all `a`, 1 = all `b`. */
  t: number;
}

export const AIM_MID = (SWAY.minDeg + SWAY.maxDeg) / 2;

export function aimBlend(aimDeg: number): AimBlend {
  const d = clamp(aimDeg, SWAY.minDeg, SWAY.maxDeg);
  if (d <= AIM_MID) return { a: 'down', b: 'level', t: (d - SWAY.minDeg) / (AIM_MID - SWAY.minDeg) };
  return { a: 'level', b: 'up', t: (d - AIM_MID) / (SWAY.maxDeg - AIM_MID) };
}

export const aimTexture = (art: string, pose: AimPose, band: AimBand) => (band === 'level' ? `${art}_${pose}` : `${art}_${pose}_${band}`);

/** Opacity of frame `b` laid over frame `a`: hold, quick cross-fade through the middle, hold. */
export function fadeAlpha(t: number): number {
  const x = clamp((t - 0.35) / 0.3, 0, 1);
  return x * x * (3 - 2 * x);
}
```

Check `clamp` is exported from `src/util/math.ts` (`windTells.ts` imports it from there).

- [ ] **Step 4: Run and see it pass**

Run: `cd phaser-game && npx vitest run src/game/aimPose.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game/aimPose.ts phaser-game/src/game/aimPose.test.ts
git commit -m "Aim pose blend: sway angle to two painted frames (pure, tested)"
```

---

### Task 2: Frame anchors and the list of archers that have the art

**Files:**
- Modify: `phaser-game/src/game/geometry.ts` (add after `DUCK_ANCHORS`, before `anchorsFor`, around line 228)
- Test: `phaser-game/src/game/aimPose.test.ts` (append)

**Interfaces:**
- Consumes: `AimBand`, `AimPose` from Task 1.
- Produces: `AIM_ART: string[]` (starts empty); `interface AimFrameAnchor { grip: {x:number;y:number}; draw: {x:number;y:number} }`; `AIM_ANCHORS: Record<string, Partial<Record<'idle_up'|'idle_down'|'charge_up'|'charge_down', AimFrameAnchor>>>`; `aimAnchor(art: string, pose: AimPose, band: AimBand): AimFrameAnchor | undefined` (undefined for `level` or when the art has no frames).

- [ ] **Step 1: Failing test (append to `aimPose.test.ts`)**

```ts
import { AIM_ANCHORS, AIM_ART, aimAnchor } from './geometry';

describe('aimAnchor', () => {
  it('has nothing for the level frame, which uses the existing anchors', () => {
    expect(aimAnchor('adventurer', 'idle', 'level')).toBeUndefined();
  });
  it('has nothing for an archer without the extra frames', () => {
    expect(aimAnchor('nobody', 'charge', 'up')).toBeUndefined();
  });
  it('every archer listed in AIM_ART has all four frames anchored', () => {
    for (const art of AIM_ART) {
      for (const k of ['idle_up', 'idle_down', 'charge_up', 'charge_down'] as const) {
        expect(AIM_ANCHORS[art]?.[k], `${art} ${k}`).toBeDefined();
      }
    }
  });
});
```

- [ ] **Step 2: Run it**

Run: `cd phaser-game && npx vitest run src/game/aimPose.test.ts`
Expected: FAIL, `aimAnchor`/`AIM_ART` not exported.

- [ ] **Step 3: Implement (in `geometry.ts`; add `import type { AimBand, AimPose } from './aimPose';` at the top)**

```ts
/**
 * Archers that have the four extra aim frames (`<art>_idle_up`, `_idle_down`, `_charge_up`, `_charge_down`).
 * Others keep the single image with the bow pivoting in the hand. Grows as the art is installed
 * (docs/superpowers/plans/2026-12-21-aim-body-swing.md).
 */
export const AIM_ART: string[] = [];

export interface AimFrameAnchor {
  /** Front fist, sprite canvas px. */
  grip: { x: number; y: number };
  /** String hand at full draw (charge frames; the idle frames repeat the grip). */
  draw: { x: number; y: number };
}

/** Measured per frame (scripts/measure-aim-grip.py, then checked by eye). */
export const AIM_ANCHORS: Record<string, Partial<Record<'idle_up' | 'idle_down' | 'charge_up' | 'charge_down', AimFrameAnchor>>> = {};

export function aimAnchor(art: string, pose: AimPose, band: AimBand): AimFrameAnchor | undefined {
  if (band === 'level') return undefined;
  return AIM_ANCHORS[art]?.[`${pose}_${band}`];
}
```

- [ ] **Step 4: Run and see it pass**

Run: `cd phaser-game && npx vitest run src/game/aimPose.test.ts && npm run typecheck`
Expected: PASS, typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/game/geometry.ts phaser-game/src/game/aimPose.test.ts
git commit -m "Aim frame anchors and the AIM_ART list (empty until art lands)"
```

---

### Task 3: Load the frames and draw them in `Archer`

**Files:**
- Modify: `phaser-game/src/scenes/BootScene.ts:35`
- Modify: `phaser-game/src/game/archer.ts` (constructor ~line 117-146, `layoutBow` ~line 154-190, `setPose` ~line 300, `destroy` ~line 457)

**Interfaces:**
- Consumes: `aimBlend`, `aimTexture`, `fadeAlpha`, `AIM_MID` (Task 1); `AIM_ART`, `aimAnchor` (Task 2).
- Produces: an `Archer` whose `idle`/`charge` image follows `aimDeg` when `AIM_ART` has its art, otherwise exactly as today.

- [ ] **Step 1: Load the extra images (BootScene)**

After the loop on line 35 add (`AIM_ART` imported from `../game/geometry`):

```ts
      if (AIM_ART.includes(ch)) {
        for (const pose of ['idle', 'charge']) for (const band of ['up', 'down']) this.load.image(`${ch}_${pose}_${band}`, `chars/${ch}_${pose}_${band}.png`);
      }
```

- [ ] **Step 2: Add the overlay sprite and a helper in `Archer`**

Fields next to `sprite` creation: `private aimOverlay?: Phaser.GameObjects.Image;`. In the constructor, after `applyBaseTint(this.sprite)`:

```ts
    if (AIM_ART.includes(ARCHERS[character].art)) {
      this.aimOverlay = scene.add
        .image(0, 0, `${ARCHERS[character].art}_idle`)
        .setScale(SPRITE_SCALE)
        .setOrigin(this.sprite.originX, this.sprite.originY)
        .setFlipX(this.sprite.flipX)
        .setDepth(20.1)
        .setVisible(false);
      this.applyBaseTint(this.aimOverlay);
    }
```

Add a method that picks and shows the frames (called from `layoutBow`, which already runs every tick and from `setPose`):

```ts
  /** Show the two painted frames around the current aim and fade between them; null when this archer has none. */
  private applyAimFrames(): { blend: AimBlend } | null {
    if (!this.aimOverlay || (this.pose !== 'idle' && this.pose !== 'charge')) {
      this.aimOverlay?.setVisible(false);
      return null;
    }
    const art = ARCHERS[this.character].art;
    const blend = aimBlend(this.aimDeg);
    this.sprite.setTexture(aimTexture(art, this.pose, blend.a));
    const alpha = fadeAlpha(blend.t);
    this.aimOverlay.setTexture(aimTexture(art, this.pose, blend.b)).setAlpha(alpha).setVisible(alpha > 0);
    return { blend };
  }
```

Both sprites must follow the existing sprite's position, scale and bob: find where `this.sprite.setPosition`/`setScale` are applied each frame (search `this.sprite.setPosition` and `this.sprite.setScale` in `archer.ts`) and mirror each call on `this.aimOverlay` (`this.aimOverlay?.setPosition(...)`, same for scale and tint calls). Add `this.aimOverlay?.destroy();` next to the other destroys, and hide it where the corpse is created (`this.sprite.setVisible(false)` in the death path).

- [ ] **Step 3: Bow follows the blended anchors**

In `layoutBow`, replace the `swing`/`tilt` lines and the grip with:

```ts
    const frames = this.applyAimFrames();
    const level = pose === 'duck' ? A : anchorsFor(art)[pose];
    let gripPx = { x: A.grip.x, y: A.grip.y };
    let drawPx = pose === 'charge' ? anchorsFor(ARCHERS[this.character].art).draw : null;
    let tiltDeg = A.tilt;
    if (frames && (pose === 'idle' || pose === 'charge')) {
      const { a, b, t } = frames.blend;
      const pa = aimAnchor(art, pose, a) ?? { grip: level.grip, draw: anchorsFor(art).draw };
      const pb = aimAnchor(art, pose, b) ?? { grip: level.grip, draw: anchorsFor(art).draw };
      gripPx = { x: lerp(pa.grip.x, pb.grip.x, t), y: lerp(pa.grip.y, pb.grip.y, t) };
      drawPx = { x: lerp(pa.draw.x, pb.draw.x, t), y: lerp(pa.draw.y, pb.draw.y, t) };
      // The painted arm carries the aim, so the bow turns the whole angle with it.
      tiltDeg = A.tilt - (this.aimDeg - AIM_MID);
    } else if (pose !== 'duck') {
      tiltDeg = A.tilt - AIM_SWING * (this.aimDeg - (SWAY.minDeg + SWAY.maxDeg) / 2);
    }
    const grip = this.canvasToScreen(gripPx.x, gripPx.y);
    const tilt = Phaser.Math.DegToRad(tiltDeg) * sf;
```

(`art` is already defined at the top of `layoutBow`; `lerp` is already imported; keep `A` computed as today. Use `drawPx` in the charge branch where `d = anchorsFor(...).draw` is read today: `const full = this.canvasToScreen(drawPx.x, drawPx.y)`.)

- [ ] **Step 4: Run what exists**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: PASS. With `AIM_ART` empty nothing changes on screen; confirm by starting a Practice match (`npm run dev`, `?profile=aim`) and seeing the bow swing exactly as before.

- [ ] **Step 5: Commit**

```bash
git add phaser-game/src/scenes/BootScene.ts phaser-game/src/game/archer.ts
git commit -m "Archer draws aim frames and a cross-fade when an archer has them"
```

---

### Task 4: Pilot art for the Adventurer (go / no-go gate)

**Files:**
- Create: `phaser-game/public/assets/chars/adventurer_{idle,charge}_{up,down}.png`
- Create: `phaser-game/scripts/measure-aim-grip.py`
- Modify: `phaser-game/src/game/geometry.ts` (`AIM_ART`, `AIM_ANCHORS`)
- Modify: `Documentation/ART_ASSET_PROMPTS.md` (new section "Aim poses (2026-12-21)")

Why one archer first: whether Flow keeps the character, the framing and the line weight across four new poses is the real risk. Everything else is mechanical once this works.

- [ ] **Step 1: Reference images.** Upload from the repo to Flow (workflow in memory `flow_chrome_workflow`: patch `HTMLInputElement.prototype.click`, "Upload media", `file_upload`): `adventurer_idle.png` and `adventurer_charge.png` (bow-less, the fitted sprites in `public/assets/chars/`, converted to JPG on magenta if Flow rejects alpha).

- [ ] **Step 2: Generate the four poses.** Settings chip: Image, Nano Banana 2.1, 3:4, x1. Attach the matching reference (idle for the idle poses, charge for the charge poses) and use these prompts:

  - `idle_up`: "Same character as the attached image (same costume, face, hair, colours, proportions, line weight and cel-shaded art style), full-body game sprite in 3/4 side view facing right, SAME size, framing and stance as the attached image, NEW POSE: the front arm is raised so the fist is at head height, reaching up and forward as if holding a bow that is not there and aiming high at the sky; the shoulders and head tilt back a little, back arm relaxed at the side. No bow, no bowstring, nothing in the hands, exactly two arms and two legs. Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with dark outline, fantasy archer game."
  - `idle_down`: same, with "NEW POSE: the front arm points forward and down so the fist is at hip height, as if holding a bow that is not there and aiming at the ground ahead; the head tilts down a little."
  - `charge_up`: reference is the charge pose; "NEW POSE: drawing a bow that is not there, aimed steeply upward: the front arm stretched forward and raised high, the back hand pulled to the cheek, head and shoulders tilted back, same stance as the attached image."
  - `charge_down`: same with "aimed downward: front arm stretched forward and down, back hand pulled to the cheek, head tilted down."

  Download each (button `aria-label="Download"`), map files by mtime, check on a contact sheet next to `adventurer_idle.png` / `adventurer_charge.png`.

- [ ] **Step 3: Key and fit.** `cd phaser-game && python3 scripts/key-magenta.py <in> <out>` then `scripts/fit-sprite.sh` as in the 2026-12-19 duck wave (read `ART_ASSET_PROMPTS.md` "Duck crouch poses" and the two scripts' headers for the exact arguments). Save as `public/assets/chars/adventurer_idle_up.png`, `adventurer_idle_down.png`, `adventurer_charge_up.png`, `adventurer_charge_down.png`. Feet must land at y=450, x≈187 like the existing poses.

- [ ] **Step 4: Measure anchors.** Write `scripts/measure-aim-grip.py` modelled on `scripts/measure-duck-grip.py` (same loader; for each `<art>_{idle,charge}_{up,down}.png` report the front-most opaque column in the band around the raised/lowered fist, and for charge frames the rear-hand point). Run it for `adventurer`, put the numbers into `AIM_ANCHORS.adventurer` (all four keys, `draw` = `grip` for idle frames), and add `'adventurer'` to `AIM_ART`.

- [ ] **Step 5: Look at it.** `npm run dev`, `?profile=aim`, Practice → Normal. Watch the player's archer for one full sway (about 2 s), idle and then drawing. Fix by eye: grip dots on the fist (nudge `AIM_ANCHORS`), the string meeting the back hand, no pop when the cross-fade passes the middle. Take screenshots at the lowest, middle and highest aim for the record.

- [ ] **Step 6: GATE.** Decide with the owner from the screenshots: **go** (roll out to the other 19), **tweak** (change prompts: re-run Steps 2-5), or **stop** (keep only the bow swing). Do nothing in Tasks 5-6 before a go.

- [ ] **Step 7: Commit**

```bash
git add phaser-game/public/assets/chars/adventurer_*_up.png phaser-game/public/assets/chars/adventurer_*_down.png phaser-game/scripts/measure-aim-grip.py phaser-game/src/game/geometry.ts Documentation/ART_ASSET_PROMPTS.md
git commit -m "Adventurer aim poses: body swings with the aim (pilot)"
```

---

### Task 5: Roll out to the other 19 archers

**Files:**
- Create: `phaser-game/public/assets/chars/<art>_{idle,charge}_{up,down}.png` for assassin, dragoon, duelist, falconer, hunter, knight, mercenary, militia, nomad, phoenix, ranger, sailor, samurai, scout, shadow, soldier, trapper, warlock, woodsman (76 images)
- Modify: `phaser-game/src/game/geometry.ts` (`AIM_ART`, `AIM_ANCHORS`)

Do it in three batches (6 / 6 / 7 archers) so a bad batch costs little. For each batch:

- [ ] **Step 1: Generate.** Per archer, attach (a) its own bow-less `<art>_idle.png` or `<art>_charge.png` and (b) the accepted Adventurer pose for the same frame as the pose guide, and reuse the Task 4 prompt with "Same character as the FIRST image … in the EXACT same pose, size and framing as the figure in the SECOND image" (the wording of the 2026-12-19 duck wave). Four images per archer; retry a "failed to generate" once.
- [ ] **Step 2: Key, fit, install** as in Task 4 Step 3. Contact-sheet the batch against the level frames; regenerate any with a changed costume, extra limb, a bow, or the wrong size.
- [ ] **Step 3: Anchors.** `python3 scripts/measure-aim-grip.py <batch arts>`; add the lines to `AIM_ANCHORS` and the ids to `AIM_ART`.
- [ ] **Step 4: Gate.** `npm run typecheck && npm test` (the "every archer in AIM_ART has all four frames" test fails if one is missing). In the dev server pick each archer of the batch (Archers tab → in use, or `?profile=` with the character set) and watch a sway idle and drawing; fix anchors by eye.
- [ ] **Step 5: Commit** each batch: `git commit -m "Aim poses for <names>"`.

---

### Task 6: Docs, QA and shipping

**Files:**
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3 (feature row, 🟡 until seen on a phone), `Documentation/QA_TEST_PLAN.md` (AD48 expected result; log the run in §18), `Documentation/DECISIONS.md` (replace "The hand and arm in the sprite stay fixed" with the painted-frames approach and why it is cross-faded), `Documentation/ART_ASSET_PROMPTS.md` (the batches and what was rejected), `phaser-game/README.md` (new `aimPose.ts` and the script in the layout list).

- [ ] **Step 1:** Update those files in the same change.
- [ ] **Step 2: Definition of done** (CLAUDE.md §2): `npm run typecheck` and `npm test` pass; Smoke set plus AD48 in the browser, including the mirrored view (`?net=local`, two tabs: both archers swing, the guest view is mirrored correctly), sitting (no swing while down), death (corpse unaffected) and a phone-width window.
- [ ] **Step 3: Ship** (CLAUDE.md §5): merge `wind-lean` to `main` after the owner approves that branch's earlier commits (it also carries the new-player bot skill cap, which needs a `functions` deploy), push. Nothing under `functions/` or `site/` changes in this task; say so in the report. The owner builds the Android release.

---

## Self-Review

- **Spec coverage:** body swings with the aim (Tasks 1-3), more art rather than code-only (Tasks 4-5), leaves and head bars removed (already done, commit `f7f52df`), bow swing better (Task 3 turns the bow the full angle with the arm, grip and string hand moving with the frames), phased so nothing breaks while art is missing (`AIM_ART`).
- **Placeholders:** the only "by eye" steps are anchor tuning and art acceptance, which cannot be computed; each has a stated check.
- **Types:** `AimBand`, `AimPose`, `AimBlend`, `aimBlend`, `aimTexture`, `fadeAlpha`, `AIM_MID` (Task 1); `AIM_ART`, `AIM_ANCHORS`, `AimFrameAnchor`, `aimAnchor` (Task 2) are used with the same names in Tasks 3-5.
- **Risks:** Flow may not hold the character across poses (that is what the Task 4 gate is for); 80 new images add roughly 10-20 MB to the app (check the AAB size in Task 6); a cross-fade of two different arm positions can look ghosted (the 0.35-0.65 window is deliberately short; widen or hard-switch if it does).
