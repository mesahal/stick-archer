import Phaser from 'phaser';
import { shineBandTexture } from './paint';

export interface Shine {
  /** Pause the sweep (a greyed-out button) or resume it. */
  setActive(on: boolean): void;
}

/**
 * Periodic "glint": a slanted band of light sweeps across `target` every few seconds, clipped to
 * a rounded rect of `w`×`h` centred on the target's origin. Inserted at child `index` so labels
 * stay on top. Works in Canvas and WebGL.
 *
 * Geometry masks live in world space, not in their container's, so the mask shape is moved to the
 * target's world transform every frame the band is visible (scale tweens, popups opening).
 */
export function addShine(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  w: number,
  h: number,
  opts: { radius?: number; index?: number; every?: number; sweep?: number; alpha?: number } = {},
): Shine {
  const radius = opts.radius ?? Math.min(h * 0.22, 22);
  const every = opts.every ?? 3200;
  const sweep = opts.sweep ?? 520;
  const bandW = Math.max(36, Math.min(w * 0.22, 110));
  const slant = 0.42; // radians off vertical
  const band = scene.add
    .image(0, 0, shineBandTexture(scene))
    .setDisplaySize(bandW, h * 2.2)
    .setRotation(slant)
    .setAlpha(opts.alpha ?? 0.85)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setVisible(false);
  target.addAt(band, opts.index ?? 1);

  const shape = scene.make.graphics({}, false);
  shape.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, radius);
  band.setMask(shape.createGeometryMask());

  const sync = () => {
    if (!band.visible) return;
    const m = target.getWorldTransformMatrix();
    shape.setPosition(m.tx, m.ty).setRotation(m.rotation).setScale(m.scaleX, m.scaleY);
  };
  scene.events.on(Phaser.Scenes.Events.PRE_RENDER, sync);

  // The band starts fully left of the plate and ends fully right of it.
  const reach = w / 2 + bandW + h * Math.tan(slant);
  let active = true;
  const tween = scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: sweep,
    ease: 'Sine.InOut',
    delay: 600 + Math.random() * every,
    repeat: -1,
    repeatDelay: every,
    onUpdate: (tw) => {
      const v = tw.getValue() ?? 0;
      band.setX(-reach + v * 2 * reach).setVisible(active && v > 0 && v < 1);
    },
  });

  target.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.PRE_RENDER, sync);
    tween.remove();
    shape.destroy();
  });

  return {
    setActive(on: boolean) {
      active = on;
      if (!on) band.setVisible(false);
    },
  };
}
