import Phaser from 'phaser';
import { boneDeg, Pt, RigPose } from './rig';
import { PartName, rigFor } from './rigData';

/**
 * The archer drawn from cut-out body parts (public/assets/rig/<art>/<part>.png, each a full 360x480 canvas so the joint is the
 * image origin). `update` turns a solved RigPose into positions and rotations. Visual only.
 */
export class ArcherRig {
  private readonly images = new Map<PartName, Phaser.GameObjects.Image>();
  private readonly rest: { frontUpper: number; frontFore: number; backUpper: number; backFore: number };

  constructor(scene: Phaser.Scene, private readonly art: string, depth: number) {
    const r = rigFor(art)!;
    const j = r.joints;
    this.rest = {
      frontUpper: boneDeg(r.def.frontShoulder, j.frontElbow),
      frontFore: boneDeg(j.frontElbow, j.frontWrist),
      backUpper: boneDeg(r.def.backShoulder, j.backElbow),
      backFore: boneDeg(j.backElbow, j.backWrist),
    };
    for (const p of r.parts) {
      const img = scene.add.image(0, 0, `rig_${art}_${p.name}`).setOrigin(p.joint.x / 360, p.joint.y / 480).setDepth(depth + p.z * 0.01);
      this.images.set(p.name, img);
    }
  }

  /** `place` maps a canvas point to screen px, `sf` is the screen facing, `scale` the sprite scale. */
  update(a: { pose: RigPose; place: (p: Pt) => Pt; sf: 1 | -1; scale: Pt }) {
    const { pose, place, sf, scale } = a;
    const r = rigFor(this.art)!;
    const set = (name: PartName, joint: Pt, deg: number) => {
      const img = this.images.get(name)!;
      const s = place(joint);
      img.setPosition(s.x, s.y).setScale(scale.x * sf, scale.y).setRotation(Phaser.Math.DegToRad(deg) * sf);
    };
    set('legs', r.joints.hip, 0);
    set('torso', r.def.waist, pose.torsoDeg);
    set('head', pose.neck, pose.torsoDeg + pose.headDeg);
    set('frontUpper', pose.frontShoulder, boneDeg(pose.frontShoulder, pose.frontElbow) - this.rest.frontUpper);
    set('frontFore', pose.frontElbow, boneDeg(pose.frontElbow, pose.grip) - this.rest.frontFore);
    set('backUpper', pose.backShoulder, boneDeg(pose.backShoulder, pose.backElbow) - this.rest.backUpper);
    set('backFore', pose.backElbow, boneDeg(pose.backElbow, pose.draw) - this.rest.backFore);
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
