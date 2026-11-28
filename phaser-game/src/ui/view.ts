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

/**
 * Extra drawing room around the safe area. index.html caps the game box at 2.6:1 wide and 4:3 tall,
 * so the visible area never exceeds 1920+2×444 by 1080+2×180; keep these above that.
 */
export const BLEED_X = 460;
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
 * The real screen edges in world coordinates, for UI that should hug them (header buttons,
 * currency, bottom tabs, match HUD). On a 16:9 screen these are 0/GAME_W and 0/GAME_H, so the
 * layout is unchanged there. `top`/`bottom` move on screens narrower than 16:9. These are the edges *now*: UI placed from them should be kept in
 * place with `pinToEdge` / `onEdgesChange`, so it follows a resize (browser window, phone URL bar).
 * `left`/`right` include a small margin; `fullLeft`/`fullRight` are the bare edges (for bars).
 */
export function screenEdges(scene: Phaser.Scene) {
  const v = viewRect(scene);
  const extra = Math.min(BLEED_X, Math.max(0, -v.x));
  const inset = extra > 0 ? Math.min(EDGE_MARGIN, extra) : 0;
  // Screens narrower than 16:9 (tablets, desktop windows) add room above and below instead.
  const extraY = Math.min(BLEED_Y, Math.max(0, -v.y));
  return { left: -extra + inset, right: GAME_W + extra - inset, fullLeft: -extra, fullRight: GAME_W + extra, top: -extraY, bottom: GAME_H + extraY };
}

export type Edges = ReturnType<typeof screenEdges>;
export type EdgeSide = keyof Edges;
type EdgeListener = (delta: Edges, now: Edges) => void;

/** Per scene: the edges its edge-hugging UI was last laid out for, and who to tell when they move. */
const watchers = new Map<Phaser.Scene, { edges: Edges; fns: EdgeListener[] }>();

/**
 * Calls `fn` whenever the screen edges move after the scene was built (window resize, phone URL
 * bar showing/hiding). `delta` is how far each edge moved. Cleared when the scene shuts down.
 */
export function onEdgesChange(scene: Phaser.Scene, fn: EdgeListener) {
  let w = watchers.get(scene);
  if (!w) {
    w = { edges: screenEdges(scene), fns: [] };
    watchers.set(scene, w);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => watchers.delete(scene));
  }
  w.fns.push(fn);
}

/**
 * Keeps objects at their distance from a screen edge: placed now (by how far the edge sits from
 * its 16:9 spot) and again after every resize. Lay them out in the 1920×1080 safe area as usual.
 * Left/right: place from `screenEdges()` (already at the edge); only later moves are applied.
 */
export function pinToEdge(scene: Phaser.Scene, side: EdgeSide, ...objs: (Phaser.GameObjects.GameObject & { x: number; y: number })[]) {
  const vertical = side === 'top' || side === 'bottom';
  const move = (by: number) => {
    // A destroyed object has no scene; skip it rather than touch it.
    for (const o of objs) {
      if (!(o as { scene?: unknown }).scene) continue;
      if (vertical) o.y += by;
      else o.x += by;
    }
  };
  if (vertical) move(side === 'top' ? screenEdges(scene).top : screenEdges(scene).bottom - GAME_H);
  onEdgesChange(scene, (d) => move(d[side]));
}

/** Re-reads every watched scene's edges and tells its listeners how far they moved. */
function notifyEdges() {
  watchers.forEach((w, scene) => {
    const now = screenEdges(scene);
    const delta = Object.fromEntries(Object.keys(now).map((k) => [k, now[k as EdgeSide] - w.edges[k as EdgeSide]])) as Edges;
    if (Object.values(delta).every((v) => v === 0)) return;
    w.edges = now;
    w.fns.forEach((fn) => fn(delta, now));
  });
}

/**
 * Keeps every running scene's camera centred on the safe area. Done before each render rather
 * than on scene start, so it also holds after a resize and needs no per-scene wiring. Edge-hugging
 * UI is moved on resize through `onEdgesChange`.
 */
export function installViewFit(game: Phaser.Game) {
  game.events.on(Phaser.Core.Events.PRE_RENDER, () => game.scene.getScenes(true).forEach(centerCamera));
  game.scale.on(Phaser.Scale.Events.RESIZE, notifyEdges);
  // Phaser's orientation-change handler refits with the parent size from *before* the rotation and
  // then stores the new size, so its own resize check never fires and the canvas keeps the old
  // shape (seen going portrait → landscape). Refit whenever the game box really changes size.
  game.events.once(Phaser.Core.Events.READY, () => {
    const parent = game.scale.parent as HTMLElement | null;
    if (!parent || typeof ResizeObserver === 'undefined') return;
    new ResizeObserver(() => {
      game.scale.getParentBounds();
      game.scale.refresh();
    }).observe(parent);
  });
}
