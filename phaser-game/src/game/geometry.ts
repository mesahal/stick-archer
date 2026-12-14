import type { Vec } from '../util/math';
import type { HitZones } from './ballistics';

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
  // TODO(anchors): measure from final sprite. Provisional: copied from oak until bow_ashwood.png / bow_gale.png are final.
  ashwood: { key: 'bowart_ashwood', grip: 0.7155, tip: 17.5 },
  gale: { key: 'bowart_gale', grip: 0.7155, tip: 17.5 },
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
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  scout: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  woodsman: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  trapper: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  sailor: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  nomad: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  militia: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  falconer: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  duelist: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  mercenary: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  samurai: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  warlock: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  assassin: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
  // TODO(anchors): measure from final sprite (provisional: copied from the soldier).
  dragoon: {
    idle: { grip: { x: 242, y: 278 }, tilt: 28, scale: 0.8 },
    charge: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    fire: { grip: { x: 325, y: 145 }, tilt: 0, scale: 1 },
    draw: { x: 160, y: 128 },
  },
};
export interface PoseAnchor {
  grip: { x: number; y: number };
  tilt: number;
  scale: number;
}
export function anchorsFor(art: string) {
  return BOW_ANCHORS_BY_ART[art] ?? BOW_ANCHORS;
}
