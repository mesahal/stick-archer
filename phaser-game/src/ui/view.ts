import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';

/**
 * Filling screens that aren't 16:9 (most phones are ~20:9).
 *
 * The game keeps a fixed 1920×1080 layout — the arena, the HUD and every menu are laid out in it,
 * and online duels need the same arena on both phones. The scale manager runs in EXPAND mode, so
 * the canvas grows to fill the screen and shows extra world around that 1920×1080 "safe area";
 * each camera is scrolled so the safe area sits in the middle. Backgrounds and full-width bars
 * draw into the extra space; buttons and text stay inside the safe area.
 */

/** Extra drawing room around the safe area — enough for a 21.6:9 phone or a 4:3 tablet. */
export const BLEED_X = 380;
export const BLEED_Y = 200;

/** The visible area in world coordinates (the safe area plus whatever the screen adds). */
export function viewRect(scene: Phaser.Scene) {
  const w = scene.scale.width;
  const h = scene.scale.height;
  return { x: (GAME_W - w) / 2, y: (GAME_H - h) / 2, w, h };
}

/** Scrolls the scene's main camera so the 1920×1080 safe area is centred on screen. */
export function centerCamera(scene: Phaser.Scene) {
  const v = viewRect(scene);
  scene.cameras.main.setScroll(v.x, v.y);
}

/**
 * Scales a full-screen background image to cover the visible area (cropping, never stretching),
 * and keeps it covering when the screen size changes.
 */
export function coverBackground(scene: Phaser.Scene, img: Phaser.GameObjects.Image, pad = 1) {
  const fit = () => {
    const v = viewRect(scene);
    img.setPosition(GAME_W / 2, GAME_H / 2).setScale(Math.max(v.w / img.width, v.h / img.height) * pad);
  };
  fit();
  // Re-fitting the same image (e.g. a new arena texture each round) needs no second listener.
  if (img.getData('coverFit')) return img;
  img.setData('coverFit', true);
  scene.scale.on(Phaser.Scale.Events.RESIZE, fit);
  img.once(Phaser.GameObjects.Events.DESTROY, () => scene.scale.off(Phaser.Scale.Events.RESIZE, fit));
  return img;
}

/** Keeps edge buttons clear of a phone's camera hole and rounded corners. */
const EDGE_MARGIN = 40;

/**
 * Left/right x of the real screen edges in world coordinates, for UI that should hug the edges
 * (header buttons, currency, bottom tabs, match HUD). On a 16:9 screen these are 0 and GAME_W, so
 * the layout is unchanged there. Read when a scene is built; a later resize keeps the old spots.
 * `left`/`right` include a small margin; `fullLeft`/`fullRight` are the bare edges (for bars).
 */
export function screenEdges(scene: Phaser.Scene) {
  const v = viewRect(scene);
  const extra = Math.min(BLEED_X, Math.max(0, -v.x));
  const inset = extra > 0 ? Math.min(EDGE_MARGIN, extra) : 0;
  return { left: -extra + inset, right: GAME_W + extra - inset, fullLeft: -extra, fullRight: GAME_W + extra };
}

/**
 * Keeps every running scene's camera centred on the safe area. Done before each render rather
 * than on scene start, so it also holds after a resize and needs no per-scene wiring.
 */
export function installViewFit(game: Phaser.Game) {
  game.events.on(Phaser.Core.Events.PRE_RENDER, () => game.scene.getScenes(true).forEach(centerCamera));
}
