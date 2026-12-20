# Archer body rig: the whole body swings with the aim

**Date:** 2026-12-21. **Status:** approved by the owner in chat ("proceed"). Supersedes the aim-frame cross-fade (plan `docs/superpowers/plans/2026-12-21-aim-body-swing.md`, Tasks 1-4), which the owner judged "not like one character moving".

## Why
The bow swing turned the bow in a fixed hand. Swapping four painted frames (aim up/down) fixed the arm but read as pictures changing, not one body moving. The owner asked for the character cut into body parts so the animation can be built in code.

## What the player sees
Standing or drawing, the archer's head, torso, both arms and the bow move together as the aim sways: the torso leans back a little when aiming high and forward when aiming low, the head follows, the front arm points along the aim, the back hand rides to the cheek and pulls the string. The feet stay planted. Visual only: no change to physics, the referees, the protocol or the economy. For a human opponent online the aim shown is still only a local animation (DECISIONS "Wind bars and a swinging bow").

## Parts (Adventurer first)
Cut from the existing bow-less sprites (`<art>_charge.png`, `<art>_idle.png`, 360x480, feet at x=187, y=450):
`legs` (fixed), `torso` (torso, quiver, shoulders), `head`, `frontUpper`, `frontFore` (forearm and fist), `backUpper`, `backFore`. Draw order and joint positions live in one data file per archer. The bow stays the code-drawn layer on the front fist (`Archer.layoutBow`).

## Motion (pure maths, no Phaser)
`solveRig(def, { aimDeg, pose, charge01 })` returns the rotation of every part and the grip and string-hand points:
- torso leans about the waist by `TORSO_GAIN` of the aim away from the middle (14 deg), head about the neck by `HEAD_GAIN`;
- front arm: shoulder to a grip point on the aim line (arm angle = `ARM_GAIN` x aim for charge and fire; a relaxed lift from hanging for idle), solved with two-bone IK (law of cosines) so upper arm and forearm stay connected;
- back arm: shoulder to the string hand, which slides from the bow to the cheek as `charge01` goes 0 to 1, and follows the head;
- bow tilt = perpendicular to the front arm's line, so bow, arm and string agree.
All gains are named constants in `rig.ts`.

## Fallback and rollout
An archer without a rig definition keeps today's single sprite and pivoting bow, so archers move to the rig one at a time. `duck`, `ragdoll` and `fire` recoil keep their single images (the rig is used for `idle`, `charge` and `fire`). The pilot is the Adventurer alone; the other 19 follow only after a go.

## Making the parts
1. Joint positions are marked on the Adventurer's charge and idle sprites (`rigs/adventurer.json`).
2. `scripts/cut-parts.py` cuts the sprite into the parts with capsule and polygon masks that overlap their neighbours by a few pixels to hide seams.
3. Areas hidden in the source (chest behind the back arm, the shoulders) are painted by Google Flow from the cut torso, as with the earlier art waves, and checked by eye.
4. For the other 19 archers, which share one pose template, the Adventurer's joint layout is reused and adjusted per archer by eye.

## Risks
Hidden-area fills may need retries; dark outlines can leave seams at the joints (overlap hides most); about 7 images per archer instead of 1 (two archers on screen, fine); two-bone IK can pop if a target is out of reach (the solver clamps to the arm's reach).

## Success
Practice match: the Adventurer swings as one body through a full sway while standing and while drawing, mirrored correctly for the right-hand archer, no visible gaps at joints, feet planted. Typecheck and tests pass. Then the owner decides on the other 19.

## Out of scope
New aim effects, changes to arrows or hit zones, the duck pose, the ragdoll, other archers before the gate.
