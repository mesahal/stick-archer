> **Superseded 2026-12-21:** the owner meant the Crazy Games look (a swinging bow and a tilting wind bar over the head), not a lean. The lean was built, shown to be the wrong thing, and removed. See DECISIONS "Wind bars and a swinging bow".

# Archers lean into the wind

**Date:** 2026-12-21. **Owner request:** a beginner (the owner's wife) found shooting hard because the wind is not felt; in Crazy Games' Stick Archer the archers and bow visibly move with the wind. The owner chose "the archer and bow lean and shake with the wind", leaning **into** the wind, up to about 6 degrees.

## Goal and non-goals

- **Goal:** the round's wind is readable on the archers themselves, by direction and rough strength, without a number or icon.
- **Non-goals:** no change to the physics, the sway, the aim, the protocol or the server; no per-part cloth, hair or string animation (that needs layered art); no new wind HUD (DECISIONS "Wind tells": never add a wind value or icon).

## What the player sees

- Each archer leans from its feet toward the direction the wind blows **from** (bracing into it), by `lerp(1°, 6°, strength)` where `strength = |wind| / ENV.maxWind`. Calm air (`strength < CALM`) leans 0°.
- A flutter of about ±1° rides on the lean, at a rate that grows with strength (the pennant's `flutterHz`). Each archer has its own phase so the two do not shake in step.
- The bow tilts with the body: it stays in the hand.
- Both archers lean the same way (one wind per round, shared by both phones).
- Settings → Wind cues (`settings.windCues`) switches the lean off with the pennant and the leaves.

## Design

1. **`windLean(wind, t, phase)` in `src/game/windTells.ts`**, pure, returns degrees in the world frame (positive = toward +x, the direction a seat-1 archer faces away from). `lean = -sign(wind) * lerp(1, 6, strength) + sin(2π * flutterHz * t + phase) * 1 * (0.3 + strength)`. Zero in calm air. Tested: zero when calm, magnitude grows with the wind, bounded by 7°, sign flips with the wind, flutter is bounded and has no net drift.
2. **`Archer.setLean(deg)`** in `src/game/archer.ts`: rotates the sprite about its feet (`sprite.setRotation`, origin already at the feet). `canvasToScreen` rotates the canvas point about the feet by the same angle, so the bow image, its string and the stuck arrows (`pins`) follow; the bow's own tilt gets the lean added. A dead archer gets 0 (the ragdoll takes over). Mirror-aware: the lean is converted with `viewSign()` and the archer's `screenFacing`.
3. **`GameScene`** computes the lean each frame from `this.layout.wind` and the scene clock and calls `setLean` on both archers when `settings.windCues` is on, else 0. Scaled by `fxScale` so it stops with hit-stop and the kill cam, like the other effects.
4. **No new assets, no protocol change, no server deploy.** Ships with the next Android build.

## Risks

- **The bow detaching from the hand** if any layout path ignores the rotation: covered by routing every canvas-to-screen conversion through `canvasToScreen` and checking each pose (idle, charge, fire, duck) in the browser.
- **Looking unnatural at the extreme:** 6° plus flutter is small on a 360-px-wide sprite; the owner can ask for stronger (up to about 10°) after seeing it.
- **Motion that distracts from aiming:** the lean is small and slow, and Settings → Wind cues turns it off.

## Testing

Unit tests for `windLean` (above). In the browser on the dev server: force a strong wind with `__game` and the pause loop, screenshot idle, charging, firing and ducking archers for both seats, wind toward +x and -x, with and without `windCues`. QA plan: a new case for the lean.
