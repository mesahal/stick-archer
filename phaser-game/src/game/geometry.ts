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
