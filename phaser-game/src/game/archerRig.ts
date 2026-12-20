import Phaser from 'phaser';
import { boneDeg, Pt, RigPose } from './rig';
import { PartName, rigFor } from './rigData';

/**
 * The archer drawn from separate body parts (public/assets/rig/<art>/<part>.png, cropped pieces of a Flow parts sheet), each
 * turned about its own joint. `update` turns a solved RigPose into positions and rotations. Visual only. All the arm
 * pieces are drawn pointing right (rest angle 0), so a bone's world angle is its rotation.
 */
export class ArcherRig {
  private readonly images = new Map<PartName, Phaser.GameObjects.Image>();

  constructor(scene: Phaser.Scene, private readonly art: string, depth: number) {
    for (const p of rigFor(art)!.parts) {
      const img = scene.add.image(0, 0, `rig_${art}_${p.name}`).setDepth(depth + p.z * 0.01);
      img.setOrigin(p.pivot.x / img.width, p.pivot.y / img.height);
      this.images.set(p.name, img);
    }
  }

  /** `place` maps a canvas point to screen px, `sf` is the screen facing, `scale` the sprite scale (screen px per canvas px). */
  update(a: { pose: RigPose; place: (p: Pt) => Pt; sf: 1 | -1; scale: Pt }) {
    const { pose, place, sf, scale } = a;
    const r = rigFor(this.art)!;
    const part = (n: PartName) => r.parts.find((p) => p.name === n)!;
    const set = (name: PartName, joint: Pt, deg: number) => {
      const img = this.images.get(name)!;
      const k = part(name).scale;
      const s = place(joint);
      img.setPosition(s.x, s.y).setScale(scale.x * k * sf, scale.y * k).setRotation(Phaser.Math.DegToRad(deg) * sf);
    };
    set('legs', part('legs').joint!, 0);
    set('torso', r.def.waist, pose.torsoDeg);
    set('head', pose.neck, pose.torsoDeg + pose.headDeg);
    set('frontUpper', pose.frontShoulder, boneDeg(pose.frontShoulder, pose.frontElbow));
    set('frontFore', pose.frontElbow, boneDeg(pose.frontElbow, pose.grip));
    set('backUpper', pose.backShoulder, boneDeg(pose.backShoulder, pose.backElbow));
    set('backFore', pose.backElbow, boneDeg(pose.backElbow, pose.draw));
  }

  setVisible(v: boolean) {
    this.images.forEach((i) => i.setVisible(v));
  }
  setTint(t: number | null) {
    this.images.forEach((i) => (t === null ? i.clearTint() : i.setTint(t)));
  }
  setAlpha(a: number) {
    this.images.forEach((i) => i.setAlpha(a));
  }
  destroy() {
    this.images.forEach((i) => i.destroy());
  }
}
