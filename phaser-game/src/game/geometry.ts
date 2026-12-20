import type { Vec } from '../util/math';
import type { HitZones } from './ballistics';
import type { AimBand, AimPose } from './aimPose';

/**
 * Character geometry in world units, relative to the feet (facing right). Pure data so the
 * physics/AI tests can use it without Phaser.
 *
 * The figure is drawn 2.4 units tall (2.0 until 2026-11-28 — owner asked for bigger archers; the
 * hit zones and bow point grow with it, so hits stay where the art is). Unity's hit zones (head
 * r=0.25, body 0.4×0.6) were authored for ~1.8, so they scale by K. Changing this changes the
 * online referee too: bump PROTOCOL_VERSION (src/net/protocol.ts) with it.
 */
export const FIGURE_UNITS = 2.4;
export const K = FIGURE_UNITS / 1.8;

/** Bow grip in the charge pose. */
export const BOW_OFFSET = { x: 0.5 * K, y: 1.36 * K };

export function bowPointFor(feet: Vec, facing: 1 | -1): Vec {
  return { x: feet.x + BOW_OFFSET.x * facing, y: feet.y + BOW_OFFSET.y };
}

export function zonesFor(feet: Vec, facing: 1 | -1): HitZones {
  return {
    head: { c: { x: feet.x + 0.02 * K * facing, y: feet.y + 1.6 * K }, r: 0.25 * K },
    body: { x: feet.x, y: feet.y + 1.05 * K, w: 0.5 * K, h: 0.8 * K },
    legs: { x: feet.x, y: feet.y + 0.33 * K, w: 0.45 * K, h: 0.66 * K },
  };
}

export function centerFor(feet: Vec): Vec {
  return { x: feet.x, y: feet.y + 1.0 * K };
}

/**
 * Archers whose sprites are drawn WITHOUT a bow: the bow is a separate layer (see Archer), so the
 * equipped bow is visible. Others still have the bow painted in and get no bow layer.
 */
export const BOWLESS_ART: readonly string[] = [
  'adventurer', 'soldier', 'ranger', 'hunter', 'knight', 'shadow', 'phoenix',
  // Phase A (2026-12-15)
  'scout', 'woodsman', 'trapper', 'sailor', 'nomad', 'militia', 'falconer', 'duelist', 'mercenary', 'samurai', 'warlock', 'assassin', 'dragoon',
];

/**
 * Bow-layer anchors in sprite canvas px (360×480, feet at x≈187, y=450), measured from the
 * bow-less Adventurer poses. `grip` is the front fist; `draw` is where the string hand is at full
 * draw. Idle: the bow hangs from the fist; tilt is in degrees (clockwise, facing right).
 */
export const BOW_ANCHORS = {
  idle: { grip: { x: 202, y: 274 }, tilt: 28, scale: 0.8 },
  charge: { grip: { x: 313, y: 152 }, tilt: 0, scale: 1 },
  fire: { grip: { x: 316, y: 152 }, tilt: 0, scale: 1 },
  draw: { x: 160, y: 134 },
  /** Bow limb length in canvas px (tip to tip). */
  length: 290,
  /** How far the tips sit behind the grip (toward the archer), canvas px. */
  bulge: 40,
} as const;

/**
 * Painted relaxed bows (public/assets/gear/bow_<id>.png, all 538 px tall, belly to the right, flipped
 * as needed): `grip` is the grip's x as a fraction of the width, `tip` how far the string nocks sit
 * behind the grip in sprite-canvas px at game scale.
 */
export const BOW_ART: Record<string, { key: string; grip: number; tip: number }> = {
  training: { key: 'bowart_training', grip: 0.6654, tip: 35.5 },
  oak: { key: 'bowart_oak', grip: 0.7155, tip: 17.5 },
  falcon: { key: 'bowart_falcon', grip: 0.6389, tip: 32.3 },
  storm: { key: 'bowart_storm', grip: 0.7743, tip: 50.6 },
  dragonbone: { key: 'bowart_dragonbone', grip: 0.6077, tip: 26.7 },
  // Measured from the final art (grip wrap centre + 0.008, nock distance at game scale).
  ashwood: { key: 'bowart_ashwood', grip: 0.659, tip: 17 },
  gale: { key: 'bowart_gale', grip: 0.604, tip: 26 },
};
/** Image px height shared by all bow art. */
export const BOW_ART_H = 538;

/** Per-art overrides of the bow anchors above (sprite canvas px). Art not listed uses BOW_ANCHORS. */
export const BOW_ANCHORS_BY_ART: Record<string, { idle: PoseAnchor; charge: PoseAnchor; fire: PoseAnchor; draw: { x: number; y: number } }> = {
  soldier: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  ranger: {
    idle: { grip: { x: 240, y: 272 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 315, y: 135 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 315, y: 135 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 115 },
  },
  hunter: {
    idle: { grip: { x: 245, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 329, y: 135 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 329, y: 135 }, tilt: 0, scale: 1 },
    draw: { x: 172, y: 118 },
  },
  knight: {
    idle: { grip: { x: 245, y: 270 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 334, y: 132 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 330, y: 132 }, tilt: 0, scale: 1 },
    draw: { x: 148, y: 108 },
  },
  shadow: {
    idle: { grip: { x: 245, y: 272 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 334, y: 132 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 335, y: 135 }, tilt: 0, scale: 1 },
    draw: { x: 145, y: 105 },
  },
  phoenix: {
    idle: { grip: { x: 245, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 326, y: 148 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 328, y: 148 }, tilt: 0, scale: 1 },
    draw: { x: 170, y: 128 },
  },
  // Roster phase A archers: measured from the final sprites (front fist = grip, back hand near the cheek = draw).
  scout: {
    idle: { grip: { x: 242, y: 275 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 323, y: 144 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 144 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 124 },
  },
  woodsman: {
    idle: { grip: { x: 244, y: 275 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 326, y: 139 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 328, y: 139 }, tilt: 0, scale: 1 },
    draw: { x: 162, y: 119 },
  },
  trapper: {
    idle: { grip: { x: 248, y: 280 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 155 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 321, y: 157 }, tilt: 0, scale: 1 },
    draw: { x: 164, y: 135 },
  },
  sailor: {
    idle: { grip: { x: 241, y: 279 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 321, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 333, y: 142 }, tilt: 0, scale: 1 },
    draw: { x: 158, y: 125 },
  },
  nomad: {
    idle: { grip: { x: 243, y: 275 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 323, y: 143 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 323, y: 143 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 123 },
  },
  militia: {
    idle: { grip: { x: 243, y: 272 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 324, y: 141 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 324, y: 141 }, tilt: 0, scale: 1 },
    draw: { x: 165, y: 121 },
  },
  falconer: {
    idle: { grip: { x: 248, y: 268 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 334, y: 126 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 335, y: 132 }, tilt: 0, scale: 1 },
    draw: { x: 161, y: 106 },
  },
  duelist: {
    idle: { grip: { x: 245, y: 270 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 328, y: 133 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 333, y: 133 }, tilt: 0, scale: 1 },
    draw: { x: 155, y: 113 },
  },
  mercenary: {
    idle: { grip: { x: 244, y: 268 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 327, y: 138 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 336, y: 144 }, tilt: 0, scale: 1 },
    draw: { x: 166, y: 118 },
  },
  samurai: {
    idle: { grip: { x: 246, y: 267 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 328, y: 134 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 333, y: 134 }, tilt: 0, scale: 1 },
    draw: { x: 162, y: 114 },
  },
  warlock: {
    idle: { grip: { x: 245, y: 268 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 339, y: 142 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 340, y: 142 }, tilt: 0, scale: 1 },
    draw: { x: 172, y: 122 },
  },
  assassin: {
    idle: { grip: { x: 246, y: 272 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 326, y: 141 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 326, y: 141 }, tilt: 0, scale: 1 },
    draw: { x: 164, y: 121 },
  },
  dragoon: {
    idle: { grip: { x: 246, y: 274 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 327, y: 138 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 328, y: 138 }, tilt: 0, scale: 1 },
    draw: { x: 165, y: 118 },
  },
};
export interface PoseAnchor {
  grip: { x: number; y: number };
  tilt: number;
  scale: number;
}
/**
 * Bow anchors of the crouch pose (`<art>_duck.png`, the duck prototype): the bow stands upright in the
 * front fist. Measured from the fitted sprites by scripts/measure-duck-grip.py; art not listed holds
 * the bow at its idle anchor.
 */
export const DUCK_ANCHORS: Record<string, PoseAnchor> = {
  adventurer: { grip: { x: 293, y: 314 }, tilt: 0, scale: 0.8 },
  assassin: { grip: { x: 300, y: 306 }, tilt: 0, scale: 0.8 },
  dragoon: { grip: { x: 296, y: 311 }, tilt: 0, scale: 0.8 },
  duelist: { grip: { x: 294, y: 298 }, tilt: 0, scale: 0.8 },
  falconer: { grip: { x: 302, y: 299 }, tilt: 0, scale: 0.8 },
  hunter: { grip: { x: 291, y: 315 }, tilt: 0, scale: 0.8 },
  knight: { grip: { x: 293, y: 314 }, tilt: 0, scale: 0.8 },
  mercenary: { grip: { x: 302, y: 303 }, tilt: 0, scale: 0.8 },
  militia: { grip: { x: 300, y: 305 }, tilt: 0, scale: 0.8 },
  nomad: { grip: { x: 300, y: 306 }, tilt: 0, scale: 0.8 },
  phoenix: { grip: { x: 293, y: 314 }, tilt: 0, scale: 0.8 },
  ranger: { grip: { x: 293, y: 314 }, tilt: 0, scale: 0.8 },
  sailor: { grip: { x: 290, y: 279 }, tilt: 0, scale: 0.8 },
  samurai: { grip: { x: 298, y: 308 }, tilt: 0, scale: 0.8 },
  scout: { grip: { x: 298, y: 306 }, tilt: 0, scale: 0.8 },
  shadow: { grip: { x: 300, y: 306 }, tilt: 0, scale: 0.8 },
  soldier: { grip: { x: 299, y: 307 }, tilt: 0, scale: 0.8 },
  trapper: { grip: { x: 295, y: 311 }, tilt: 0, scale: 0.8 },
  warlock: { grip: { x: 298, y: 307 }, tilt: 0, scale: 0.8 },
  woodsman: { grip: { x: 302, y: 303 }, tilt: 0, scale: 0.8 },
};

/**
 * Archers that have the four extra aim frames (`<art>_idle_up`, `_idle_down`, `_charge_up`, `_charge_down`).
 * Others keep the single image with the bow pivoting in the hand. Grows as the art is installed
 * (docs/superpowers/plans/2026-12-21-aim-body-swing.md).
 */
export const AIM_ART: string[] = ['adventurer'];

export interface AimFrameAnchor {
  /** Front fist, sprite canvas px. */
  grip: { x: number; y: number };
  /** String hand at full draw (charge frames; the idle frames repeat the grip). */
  draw: { x: number; y: number };
  /** Bow tilt in degrees (clockwise, facing right) with the painted arm in this frame; the level frame uses its own anchor's tilt. */
  tilt: number;
}

/** Measured per frame (scripts/measure-aim-grip.py, then checked by eye). */
export const AIM_ANCHORS: Record<string, Partial<Record<'idle_up' | 'idle_down' | 'charge_up' | 'charge_down', AimFrameAnchor>>> = {
  adventurer: {
    idle_up: { grip: { x: 278, y: 117 }, draw: { x: 278, y: 117 }, tilt: -8 },
    idle_down: { grip: { x: 262, y: 247 }, draw: { x: 262, y: 247 }, tilt: 20 },
    charge_up: { grip: { x: 298, y: 79 }, draw: { x: 163, y: 138 }, tilt: -24 },
    charge_down: { grip: { x: 312, y: 195 }, draw: { x: 162, y: 132 }, tilt: 22 },
  },
};

export function aimAnchor(art: string, pose: AimPose, band: AimBand): AimFrameAnchor | undefined {
  if (band === 'level') return undefined;
  return AIM_ANCHORS[art]?.[`${pose}_${band}`];
}

export function anchorsFor(art: string) {
  return BOW_ANCHORS_BY_ART[art] ?? BOW_ANCHORS;
}
