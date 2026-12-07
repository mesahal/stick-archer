import Phaser from 'phaser';

/** Pointer travel (world px) before a press counts as a scroll rather than a tap. */
const DRAG_SLOP = 12;

export interface ScrollList {
  /** Add this to the page or scene (it holds the rows and the scroll bar). */
  root: Phaser.GameObjects.Container;
  /** Put the rows in here, laid out at their final world y (as if nothing were scrolled). */
  content: Phaser.GameObjects.Container;
  /** Total height of the rows, measured from the top of the visible area. Call once the rows are placed. */
  setContentHeight(h: number): void;
  scrollTo(offset: number): void;
  /** Current scroll offset in px, so a scene can restore it after a rebuild. */
  offset(): number;
}

/**
 * A vertically scrolling window: everything in `content` is clipped to the rectangle
 * (x, y, w, h) — world coordinates, like the rest of the 1920×1080 layout — and moves by dragging
 * or the mouse wheel. Taps on buttons inside still work; once a press has travelled past the slop
 * the rows under the finger are muted until it lifts, so a scroll never presses a button.
 * Anything that drags on its own (a slider) marks its hit area with `setData('noScroll', true)`.
 */
export function makeScrollList(scene: Phaser.Scene, x: number, y: number, w: number, h: number): ScrollList {
  const content = scene.add.container(0, 0);
  const maskG = scene.make.graphics({}, false);
  maskG.fillStyle(0xffffff, 1).fillRect(x, y, w, h);
  const mask = maskG.createGeometryMask();
  content.setMask(mask);

  // Thin scroll bar at the right edge of the window.
  const bar = scene.add.graphics();
  const root = scene.add.container(0, 0, [content, bar]);
  let contentH = h;
  let offset = 0;
  const maxOffset = () => Math.max(0, contentH - h);
  const apply = () => {
    offset = Phaser.Math.Clamp(offset, 0, maxOffset());
    content.setY(-offset);
    bar.clear();
    if (maxOffset() <= 0) return;
    const barH = Math.max(60, (h * h) / contentH);
    const barY = y + (offset / maxOffset()) * (h - barH);
    bar.fillStyle(0xffffff, 0.12).fillRoundedRect(x + w + 14, y, 8, h, 4);
    bar.fillStyle(0xffffff, 0.55).fillRoundedRect(x + w + 14, barY, 8, barH, 4);
  };

  const inside = (p: Phaser.Input.Pointer) => p.worldX >= x && p.worldX <= x + w + 40 && p.worldY >= y && p.worldY <= y + h;
  /** Interactive objects muted while a scroll is in progress. */
  let muted: Phaser.GameObjects.GameObject[] = [];
  const mute = () => {
    const walk = (o: Phaser.GameObjects.GameObject) => {
      if (o.input?.enabled) {
        o.input.enabled = false;
        muted.push(o);
      }
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach(walk);
    };
    content.list.forEach(walk);
  };
  const unmute = () => {
    const list = muted;
    muted = [];
    // After this press's own pointerup has been handled.
    scene.time.delayedCall(0, () => list.forEach((o) => o.input && (o.input.enabled = true)));
  };

  let down = false;
  let scrolling = false;
  let startY = 0;
  let startOffset = 0;
  const onDown = (p: Phaser.Input.Pointer) => {
    if (!inside(p) || maxOffset() <= 0) return;
    if (scene.input.hitTestPointer(p).some((o) => o.getData?.('noScroll'))) return;
    down = true;
    scrolling = false;
    startY = p.worldY;
    startOffset = offset;
  };
  const onMove = (p: Phaser.Input.Pointer) => {
    if (!down) return;
    const dy = p.worldY - startY;
    if (!scrolling && Math.abs(dy) > DRAG_SLOP) {
      scrolling = true;
      mute();
    }
    if (scrolling) {
      offset = startOffset - dy;
      apply();
    }
  };
  const onUp = () => {
    if (!down) return;
    down = false;
    if (scrolling) unmute();
    scrolling = false;
  };
  const onWheel = (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
    if (!inside(p)) return;
    offset += dy;
    apply();
  };
  scene.input.on('pointerdown', onDown);
  scene.input.on('pointermove', onMove);
  scene.input.on('pointerup', onUp);
  scene.input.on('pointerupoutside', onUp);
  scene.input.on('wheel', onWheel);

  content.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.input.off('pointerdown', onDown);
    scene.input.off('pointermove', onMove);
    scene.input.off('pointerup', onUp);
    scene.input.off('pointerupoutside', onUp);
    scene.input.off('wheel', onWheel);
    bar.destroy();
    maskG.destroy();
  });

  return {
    root,
    content,
    setContentHeight(total) {
      contentH = total;
      apply();
    },
    scrollTo(o) {
      offset = o;
      apply();
    },
    offset: () => offset,
  };
}
