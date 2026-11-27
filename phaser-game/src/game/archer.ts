import Phaser from 'phaser';
import { CharacterId, PPU, SWAY } from '../config';
import { ARCHERS } from '../economy/data';
import { ArcherStats, statsFor } from '../economy/stats';
import { DEG, lerp, sx, sy, Vec, viewSign } from '../util/math';
import { HitZones, speedForCharge, velocityFor } from './ballistics';
import { bowPointFor, centerFor, FIGURE_UNITS, zonesFor } from './geometry';

/**
 * Sprite geometry, measured from the imported 360×480 canvases (public/assets/characters):
 * every standing pose puts the feet at x≈0.52, y=0.9375, and the figure from feet to head top
 * spans ~410 px. Displayed 2.0 world units tall (Unity's 1.8 read small on a phone).
 */
const CANVAS_H = 480;
const FIGURE_PX = 410;
const SPRITE_SCALE = (FIGURE_UNITS / FIGURE_PX) * PPU; // px per canvas px
const ORIGIN_X = 0.52;
const ORIGIN_Y = 450 / CANVAS_H;

export type Pose = 'idle' | 'charge' | 'fire';

export class Archer {
  /** World-space facing: seat 0 (left) faces +x. */
  readonly facing: 1 | -1;
  /** Hide the sway arrow (an online opponent's aim isn't synced, so it would lie). */
  showAim = true;
  feet: Vec = { x: 0, y: 0 };
  /** Health, damage multiplier and draw time for this archer's level (docs/ECONOMY.md §4.2). */
  readonly stats: ArcherStats;
  hp: number;
  dead = false;
  score = 0;

  /** Sway phase (radians); each archer starts at a random phase so they don't sway in sync. */
  private phase = Math.random() * Math.PI * 2;
  aimDeg = 0;
  /** Set by the AI; null = follow the sway like a human player. */
  aimOverride: number | null = null;
  charging = false;
  chargeTime = 0;
  private fireTimer = 0;
  private bobT = Math.random() * 10;
  private hitFlashT = 0;

  readonly sprite: Phaser.GameObjects.Image;
  private readonly ghost: Phaser.GameObjects.Image;
  private corpse?: Phaser.GameObjects.Image;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly index: 0 | 1,
    readonly character: CharacterId,
    readonly level = 1,
  ) {
    this.facing = index === 0 ? 1 : -1;
    this.stats = statsFor(character, level);
    this.hp = this.stats.maxHp;
    this.sprite = scene.add
      .image(0, 0, `${ARCHERS[character].art}_idle`)
      .setScale(SPRITE_SCALE)
      .setOrigin(this.screenFacing === 1 ? ORIGIN_X : 1 - ORIGIN_X, ORIGIN_Y)
      .setFlipX(this.screenFacing === -1)
      .setDepth(20);
    this.applyBaseTint(this.sprite);
    // Ghost arrow showing the current sway angle — the timing read the whole game is about.
    this.ghost = scene.add.image(0, 0, 'arrow').setOrigin(0.15, 0.5).setAlpha(0.55).setDepth(21);
    this.ghost.setDisplaySize(0.95 * PPU * 0.9, (0.95 * PPU * 0.9 * 224) / 1530);
  }

  /** Facing on screen (flips when the view is mirrored). */
  get screenFacing(): 1 | -1 {
    return (this.facing * viewSign()) as 1 | -1;
  }

  placeAt(feet: Vec) {
    this.feet = { ...feet };
    this.sprite.setPosition(sx(feet.x), sy(feet.y));
  }

  bowPoint(): Vec {
    return bowPointFor(this.feet, this.facing);
  }

  get maxHp() {
    return this.stats.maxHp;
  }

  get drawTime() {
    return this.stats.drawTime;
  }

  get charge01() {
    return Math.min(1, this.chargeTime / this.stats.drawTime);
  }

  /** Placeholder archers are tinted versions of the two painted sets until their own art exists. */
  private applyBaseTint(img: Phaser.GameObjects.Image) {
    const t = ARCHERS[this.character].tint;
    if (t !== null) img.setTint(t);
    else img.clearTint();
  }

  update(dt: number) {
    if (this.dead) {
      this.ghost.setVisible(false);
      return;
    }
    this.phase += dt * SWAY.hz * Math.PI * 2;
    if (this.aimOverride !== null) {
      // AI steers its bow toward the solved angle instead of riding the sway.
      this.aimDeg += (this.aimOverride - this.aimDeg) * Math.min(1, dt * 6);
    } else {
      const t = (Math.sin(this.phase) + 1) / 2;
      this.aimDeg = lerp(SWAY.minDeg, SWAY.maxDeg, t);
    }
    if (this.charging) this.chargeTime = Math.min(this.stats.drawTime, this.chargeTime + dt);

    if (this.fireTimer > 0) {
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) this.setPose('idle');
    }

    // idle breathing bob
    this.bobT += dt;
    const bob = this.charging ? 0 : Math.sin(this.bobT * 2.4) * 0.012;
    this.sprite.setScale(SPRITE_SCALE, SPRITE_SCALE * (1 + bob));

    if (this.hitFlashT > 0) {
      this.hitFlashT -= dt;
      this.sprite.setTint(0xff7070);
      if (this.hitFlashT <= 0) this.applyBaseTint(this.sprite);
    }

    const bow = this.bowPoint();
    const ang = this.screenFacing === 1 ? -this.aimDeg * DEG : Math.PI + this.aimDeg * DEG;
    this.ghost
      .setVisible(this.showAim)
      .setPosition(sx(bow.x), sy(bow.y))
      .setRotation(ang)
      .setAlpha(this.charging ? 0.9 : 0.5);
  }

  setPose(pose: Pose) {
    this.sprite.setTexture(`${ARCHERS[this.character].art}_${pose}`);
  }

  beginCharge() {
    if (this.dead || this.charging) return false;
    this.charging = true;
    this.chargeTime = 0;
    this.fireTimer = 0;
    this.setPose('charge');
    return true;
  }

  cancelCharge() {
    this.charging = false;
    this.chargeTime = 0;
    if (!this.dead) this.setPose('idle');
  }

  /** Release: returns the launch, or null if not charging. */
  release(): { origin: Vec; vel: Vec; power: number } | null {
    if (!this.charging || this.dead) return null;
    const power = this.charge01;
    this.charging = false;
    this.chargeTime = 0;
    this.setPose('fire');
    this.fireTimer = 0.35;
    const dirDeg = this.aimDeg;
    const vel = velocityFor(dirDeg, this.facing, speedForCharge(power));
    const bow = this.bowPoint();
    const d = Math.hypot(vel.x, vel.y);
    const origin = { x: bow.x + (vel.x / d) * 0.25, y: bow.y + (vel.y / d) * 0.25 };
    return { origin, vel, power };
  }

  /** Show a release without simulating one (an online opponent's shot arrived over the network). */
  playRelease() {
    if (this.dead) return;
    this.charging = false;
    this.chargeTime = 0;
    this.setPose('fire');
    this.fireTimer = 0.35;
  }

  zones(): HitZones {
    return zonesFor(this.feet, this.facing);
  }

  center(): Vec {
    return centerFor(this.feet);
  }

  takeDamage(amount: number): boolean {
    if (this.dead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashT = 0.15;
    return this.hp <= 0;
  }

  /** Death: the painted ragdoll pose tumbles off along the arrow's push (Unity DECISIONS). */
  die(push: Vec) {
    this.dead = true;
    this.charging = false;
    this.sprite.setVisible(false);
    this.ghost.setVisible(false);
    const c = this.scene.add
      .image(this.sprite.x, this.sprite.y - 0.6 * PPU, `${ARCHERS[this.character].art}_ragdoll`)
      .setScale(SPRITE_SCALE)
      .setFlipX(this.screenFacing === -1)
      .setDepth(19);
    this.applyBaseTint(c);
    this.corpse = c;
    const dir = (Math.sign(push.x) || -this.facing) * viewSign();
    this.scene.tweens.add({
      targets: c,
      x: c.x + dir * 1.4 * PPU,
      angle: dir * 70,
      duration: 650,
      ease: 'Quad.Out',
    });
    this.scene.tweens.add({ targets: c, y: c.y - 0.5 * PPU, duration: 220, ease: 'Quad.Out', yoyo: false });
    this.scene.tweens.add({ targets: c, y: sy(-5.2), delay: 220, duration: 700, ease: 'Quad.In' });
    this.scene.tweens.add({ targets: c, alpha: 0, delay: 1400, duration: 500 });
  }

  respawn(feet: Vec) {
    this.corpse?.destroy();
    this.corpse = undefined;
    this.hp = this.stats.maxHp;
    this.dead = false;
    this.charging = false;
    this.chargeTime = 0;
    this.placeAt(feet);
    this.setPose('idle');
    this.sprite.setVisible(true).setAlpha(0);
    this.applyBaseTint(this.sprite);
    this.scene.tweens.add({ targets: this.sprite, alpha: 1, duration: 250 });
  }

  destroy() {
    this.sprite.destroy();
    this.ghost.destroy();
    this.corpse?.destroy();
  }
}
