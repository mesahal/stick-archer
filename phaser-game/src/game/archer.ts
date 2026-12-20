import Phaser from 'phaser';
import { ARROW, CharacterId, PPU, SWAY } from '../config';
import { ARCHERS, ArrowId, Gear, STARTER_GEAR } from '../economy/data';
import { ArcherStats, statsFor } from '../economy/stats';
import { lerp, sx, sy, Vec, viewSign } from '../util/math';
import { HitZones, speedForCharge, velocityFor } from './ballistics';
import { arrowSprite } from '../ui/gear';
import { AbilityId, abilityOf, shotWindMul, STEADY } from './abilities';
import { launchRagdoll, RagdollBody, stepRagdoll } from './ragdoll';
import { DUCK, DuckState, duckedZonesFor } from './duck';
import { solveRig } from './rig';
import { rigFor, rigOn } from './rigData';
import { ArcherRig } from './archerRig';
import { anchorsFor, DUCK_ANCHORS, BOW_ANCHORS, BOW_ART, BOW_ART_H, BOWLESS_ART, bowPointFor, centerFor, FIGURE_UNITS, zonesFor } from './geometry';

/**
 * Sprite geometry, measured from the imported 360×480 canvases (public/assets/characters):
 * every standing pose puts the feet at x≈0.52, y=0.9375, and the figure from feet to head top
 * spans ~410 px. Displayed FIGURE_UNITS (2.4) world units tall (Unity's 1.8 read small on a phone).
 */
const CANVAS_H = 480;
const FIGURE_PX = 410;
const SPRITE_SCALE = (FIGURE_UNITS / FIGURE_PX) * PPU; // px per canvas px
/** How much of the aim angle the drawn bow turns through (1 = the full angle of the shot). */
export const AIM_SWING = 0.6;
/** Degrees the whole archer (and the platform under them) tips per degree of aim above the middle: back when aiming up, forward when down (about +-3 degrees at the ends of the sway). */
export const AIM_LEAN = 0.07;
const ORIGIN_X = 0.52;
const ORIGIN_Y = 450 / CANVAS_H;

/** Most arrows that stay stuck in one archer; the oldest goes first. */
const MAX_PINS = 6;
/** Half the thickness of the lying ragdoll art, world units (centre height above the floor). */
const LIE_HALF = 0.35;
/** The ragdoll art's centre sits this far above the feet when it is created (matches the old 0.6 offset). */
const CORPSE_LIFT = 0.6;

export type Pose = 'idle' | 'charge' | 'fire' | 'duck';

const BOW_TEX = 'bowlayer';
const BOW_COLOR: Record<string, number> = { training: 0x9a6a38, oak: 0xb98a4e, falcon: 0x4fa3e0, storm: 0xa65bd8, dragonbone: 0xf0a020 };

/** The relaxed bow, drawn once per bow id: grip at the texture centre, belly toward the target. */
function ensureBowTexture(scene: Phaser.Scene, id: string): string {
  const key = `${BOW_TEX}_${id}`;
  if (scene.textures.exists(key)) return key;
  const L = BOW_ANCHORS.length;
  const B = BOW_ANCHORS.bulge;
  const W = 120;
  const g = scene.add.graphics();
  const pts: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const y = (t - 0.5) * L;
    pts.push({ x: W / 2 - B * (1 - (2 * t - 1) ** 2) * -1 - B, y: L / 2 + 10 + y });
  }
  // pts: tips at x=W/2-B, belly at x=W/2 (grip), centred vertically.
  const stroke = (w: number, color: number) => {
    g.lineStyle(w, color, 1).beginPath().moveTo(pts[0].x, pts[0].y);
    for (const p of pts) g.lineTo(p.x, p.y);
    g.strokePath();
  };
  stroke(19, 0x2b1a0c);
  stroke(13, BOW_COLOR[id] ?? 0x9a6a38);
  g.fillStyle(0x2b1a0c, 1).fillRoundedRect(W / 2 - 8, L / 2 + 10 - 26, 16, 52, 6);
  g.fillStyle(0x6b4423, 1).fillRoundedRect(W / 2 - 5, L / 2 + 10 - 23, 10, 46, 4);
  g.generateTexture(key, W, L + 20);
  g.destroy();
  return key;
}

export class Archer {
  /** World-space facing: seat 0 (left) faces +x. */
  readonly facing: 1 | -1;
  feet: Vec = { x: 0, y: 0 };
  /** Health, damage multiplier and draw time for this archer's level (docs/ECONOMY.md §4.2). */
  readonly stats: ArcherStats;
  hp: number;
  dead = false;
  score = 0;
  /** Signature ability (by rarity, src/game/abilities.ts). */
  readonly ability: AbilityId;
  /** Armed: the next release uses the ability (Steady Aim also slows the sway while armed). */
  armed = false;
  /** Duck (prototype, practice only — src/game/duck.ts). */
  readonly duck = new DuckState();

  /** Sway phase (radians); each archer starts at a random phase so they don't sway in sync. */
  private phase = Math.random() * Math.PI * 2;
  aimDeg = 0;
  /** Set by the AI; null = follow the sway like a human player. */
  aimOverride: number | null = null;
  charging = false;
  chargeTime = 0;
  /** Seconds held at full power in the current draw (timing feedback: LATE). */
  heldAtFull = 0;
  private fireTimer = 0;
  private bobT = Math.random() * 10;
  private hitFlashT = 0;

  readonly sprite: Phaser.GameObjects.Image;
  /** The corpse: ragdoll image + the arrows that were stuck in it, moved as one. */
  private corpse?: Phaser.GameObjects.Container;
  private ragdoll?: RagdollBody;
  private floorAt: (x: number) => number = () => -Infinity;
  /** Arrows stuck in the living archer: offset from the feet (world units) and the image. */
  private pins: { off: Vec; img: Phaser.GameObjects.Image; rot: number }[] = [];
  /** Set by the scene every frame: 0 during hit-stop, <1 in the kill cam. Visual only. */
  fxScale = 1;
  /** Bow layer (only for bow-less art): the bow image behind the hand, the string above. */
  private bowImg?: Phaser.GameObjects.Image;
  /** Canvas px per bow-image px. */
  private bowUnit = 1;
  /** String nock distance behind the grip, canvas px. */
  private nock: number = BOW_ANCHORS.bulge;
  private stringG?: Phaser.GameObjects.Graphics;
  private pose: Pose = 'idle';
  /** Lean about the feet, radians on screen, and in the world frame (degrees, positive = head toward +x). Visual only. */
  private leanRad = 0;
  leanDeg = 0;
  /** Cut-out body parts moved by the rig (archers that have them); the single sprite shows otherwise. */
  private rig?: ArcherRig;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly index: 0 | 1,
    readonly character: CharacterId,
    readonly level = 1,
    /** Bow and arrow (ECONOMY.md §4.6). */
    readonly gear: Gear = STARTER_GEAR,
  ) {
    this.facing = index === 0 ? 1 : -1;
    this.stats = statsFor(character, level, gear);
    this.ability = abilityOf(character);
    this.hp = this.stats.maxHp;
    this.sprite = scene.add
      .image(0, 0, `${ARCHERS[character].art}_idle`)
      .setScale(SPRITE_SCALE)
      .setOrigin(this.screenFacing === 1 ? ORIGIN_X : 1 - ORIGIN_X, ORIGIN_Y)
      .setFlipX(this.screenFacing === -1)
      .setDepth(20);
    this.applyBaseTint(this.sprite);
    if (rigOn() && rigFor(ARCHERS[character].art)) this.rig = new ArcherRig(scene, ARCHERS[character].art, 20);
    if (BOWLESS_ART.includes(ARCHERS[character].art)) {
      const art = BOW_ART[gear.bow] ?? BOW_ART.training;
      if (scene.textures.exists(art.key)) {
        this.bowImg = scene.add.image(0, 0, art.key).setDepth(19.5).setOrigin(art.grip, 0.5);
        this.bowUnit = BOW_ANCHORS.length / BOW_ART_H;
        this.nock = art.tip;
      } else {
        this.bowImg = scene.add.image(0, 0, ensureBowTexture(scene, gear.bow)).setDepth(19.5);
        this.bowImg.setOrigin(0.5, (BOW_ANCHORS.length / 2 + 10) / (BOW_ANCHORS.length + 20));
      }
      this.stringG = scene.add.graphics().setDepth(20.5);
      this.layoutBow();
    }
  }

  /** Canvas px (relative to the sprite's frame) → screen px. */
  private canvasToScreen(cx: number, cy: number): Vec {
    const sf = this.screenFacing;
    const dx = (cx - ORIGIN_X * 360) * SPRITE_SCALE * sf;
    const dy = (cy - 450) * this.sprite.scaleY;
    // The figure leans about its feet (the sprite's position), so every point on it turns with it.
    const c = Math.cos(this.leanRad);
    const s = Math.sin(this.leanRad);
    return { x: this.sprite.x + dx * c - dy * s, y: this.sprite.y + dx * s + dy * c };
  }

  /** Place the bow at this pose's grip and redraw the string (bent toward the draw hand while charging). */
  private layoutBow() {
    if (!this.bowImg || !this.stringG) return;
    const sf = this.screenFacing;
    const pose = this.pose;
    const art = ARCHERS[this.character].art;
    const A = pose === 'duck' ? (DUCK_ANCHORS[art] ?? anchorsFor(art).idle) : anchorsFor(art)[pose];
    let gripPx = A.grip;
    let tiltDeg = A.tilt;
    let bowA = A;
    let rigHand: Vec | null = null;
    const rd = rigFor(art);
    if (this.rig && rd && !this.dead && (pose === 'idle' || pose === 'charge' || pose === 'fire')) {
      const rp = solveRig(rd.def, { aimDeg: this.aimDeg, pose, charge01: pose === 'charge' ? this.charge01 : 0 });
      this.sprite.setVisible(false);
      this.rig.setVisible(true);
      this.rig.update({ pose: rp, place: (p) => this.canvasToScreen(p.x, p.y), sf, scale: { x: SPRITE_SCALE, y: this.sprite.scaleY } });
      gripPx = rp.fist;
      // The rig holds the bow as in the drawn pose in every pose, so it uses the drawn pose's bow size and tilt.
      bowA = anchorsFor(art).charge;
      tiltDeg = bowA.tilt + rp.bowTiltDeg;
      if (pose === 'charge') rigHand = this.canvasToScreen(rp.hand.x, rp.hand.y);
    } else {
      this.rig?.setVisible(false);
      if (this.rig && !this.dead) this.sprite.setVisible(true);
      if (pose !== 'duck') {
        // The bow follows the aim: it rises and falls with the sway like a real bow in the hand (not while ducked).
        tiltDeg = A.tilt - AIM_SWING * (this.aimDeg - (SWAY.minDeg + SWAY.maxDeg) / 2);
      }
    }
    const grip = this.canvasToScreen(gripPx.x, gripPx.y);
    const k = bowA.scale * SPRITE_SCALE;
    const ki = k * this.bowUnit;
    const tilt = Phaser.Math.DegToRad(tiltDeg) * sf + this.leanRad;
    // Standing, the bow hangs across the body: draw it in front of the figure like its string, so the two match. While aiming or
    // sitting the front fist wraps the grip, so the bow stays behind the sprite.
    this.bowImg.setDepth(pose === 'idle' ? 20.4 : 19.5);
    this.bowImg.setPosition(grip.x, grip.y).setScale(ki * sf, ki).setRotation(tilt);
    this.bowImg.setVisible(!this.dead);
    this.stringG.clear();
    if (this.dead) return;
    // Tips in screen space: along the bow's long axis, bulge behind the grip.
    const L = BOW_ANCHORS.length / 2;
    const B = this.nock;
    const top = this.tipPoint(grip, -L, -B, k, tilt, sf);
    const bot = this.tipPoint(grip, L, -B, k, tilt, sf);
    let hand: Vec | null = null;
    if (pose === 'charge') {
      const rest = this.tipPoint(grip, 0, -B, k, tilt, sf);
      if (rigHand) hand = rigHand;
      else {
        const d = anchorsFor(art).draw;
        const full = this.canvasToScreen(d.x, d.y);
        const t = this.charge01;
        hand = { x: rest.x + (full.x - rest.x) * t, y: rest.y + (full.y - rest.y) * t };
      }
    }
    // A fine waxed string: a thin warm line over a darker under-line (so it reads on light and dark backgrounds, like the bow art's
    // outline), with small knots where it is tied to the limb tips.
    const pts = hand ? [top, hand, bot] : [top, bot];
    const path = () => {
      this.stringG!.beginPath().moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) this.stringG!.lineTo(pts[i].x, pts[i].y);
    };
    this.stringG.lineStyle(3.2, 0x2a1a0e, 0.55);
    path();
    this.stringG.strokePath();
    this.stringG.lineStyle(1.5, 0xe9dcb2, 1);
    path();
    this.stringG.strokePath();
    this.stringG.fillStyle(0x2a1a0e, 0.9);
    this.stringG.fillCircle(top.x, top.y, 2.2).fillCircle(bot.x, bot.y, 2.2);
  }

  /** A point at bow-local (along, behind) → screen, honouring tilt and mirroring. */
  private tipPoint(grip: Vec, along: number, behind: number, k: number, tilt: number, sf: 1 | -1): Vec {
    const lx = behind * sf; // toward the archer = away from facing
    const ly = along;
    return {
      x: grip.x + (lx * Math.cos(tilt) - ly * Math.sin(tilt)) * k,
      y: grip.y + (lx * Math.sin(tilt) + ly * Math.cos(tilt)) * k,
    };
  }

  /** Facing on screen (flips when the view is mirrored). */
  get screenFacing(): 1 | -1 {
    return (this.facing * viewSign()) as 1 | -1;
  }

  /** Tip the whole figure about its feet, degrees in the world frame (positive = head toward +x); 0 for a dead archer. */
  setLean(worldDeg: number) {
    this.leanDeg = this.dead ? 0 : worldDeg;
    this.leanRad = Phaser.Math.DegToRad(this.leanDeg * viewSign());
    this.sprite.setRotation(this.leanRad);
  }

  placeAt(feet: Vec) {
    this.feet = { ...feet };
    this.sprite.setPosition(sx(feet.x), sy(feet.y));
    this.layoutBow();
    this.layoutPins();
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
      this.stepCorpse(dt);
      return;
    }
    const steady = this.armed && this.ability === 'steady' ? STEADY.swayMul : 1;
    this.phase += dt * SWAY.hz * Math.PI * 2 * steady;
    if (this.aimOverride !== null) {
      // AI steers its bow toward the solved angle instead of riding the sway.
      this.aimDeg += (this.aimOverride - this.aimDeg) * Math.min(1, dt * 6);
    } else {
      const t = (Math.sin(this.phase) + 1) / 2;
      this.aimDeg = lerp(SWAY.minDeg, SWAY.maxDeg, t);
    }
    if (this.charging) {
      if (this.chargeTime >= this.stats.drawTime) this.heldAtFull += dt;
      this.chargeTime = Math.min(this.stats.drawTime, this.chargeTime + dt);
    }

    this.duck.step(dt);

    if (this.fireTimer > 0) {
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) this.setPose('idle');
    }

    // idle breathing bob
    this.bobT += dt;
    const bob = this.charging ? 0 : Math.sin(this.bobT * 2.4) * 0.012;
    // Duck: the crouch art when this archer has it (swap at half way), else the standing art squashed.
    if (this.hasDuckArt) {
      const low = this.duck.lowered01 > 0.5;
      if (low && this.pose !== 'duck') this.setPose('duck');
      else if (!low && this.pose === 'duck') this.setPose('idle');
    }
    this.sprite.setScale(SPRITE_SCALE, SPRITE_SCALE * (1 + bob) * (this.hasDuckArt ? 1 : this.crouchScale));

    if (this.hitFlashT > 0) {
      this.hitFlashT -= dt;
      this.sprite.setTint(0xff7070);
      if (this.hitFlashT <= 0) this.applyBaseTint(this.sprite);
    }
    this.rig?.setTint(this.sprite.isTinted ? this.sprite.tintTopLeft : null);
    // The whole figure tips with the aim (back when aiming up, forward when down), and the scene tips the platform with it.
    // Not while sitting; the parts rig does its own body motion.
    const lean = this.rig || this.pose === 'duck' ? 0 : -this.facing * AIM_LEAN * (this.aimDeg - (SWAY.minDeg + SWAY.maxDeg) / 2);
    this.setLean(lean * this.fxScale);
    this.layoutBow();
    this.layoutPins();
  }

  private get hasDuckArt() {
    return this.scene.textures.exists(`${ARCHERS[this.character].art}_duck`);
  }

  /** Vertical scale of the figure: 1 standing, DUCK.crouch fully ducked. */
  private get crouchScale() {
    return 1 - (1 - DUCK.crouch) * this.duck.lowered01;
  }

  /** Duck now (cancels a draw in progress). False if not allowed. */
  pressDuck(graceSec = 0): boolean {
    if (this.dead || !this.duck.press(graceSec)) return false;
    if (this.charging) this.cancelCharge();
    return true;
  }

  releaseDuck() {
    this.duck.release();
  }

  setPose(pose: Pose) {
    this.pose = pose;
    this.sprite.setTexture(`${ARCHERS[this.character].art}_${pose}`);
    this.layoutBow();
  }

  beginCharge() {
    if (this.dead || this.charging || !this.duck.canDraw) return false;
    this.charging = true;
    this.chargeTime = 0;
    this.heldAtFull = 0;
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
  release(): { origin: Vec; vel: Vec; power: number; heldAtFull: number } | null {
    if (!this.charging || this.dead) return null;
    const power = this.charge01;
    const heldAtFull = this.heldAtFull;
    this.charging = false;
    this.chargeTime = 0;
    this.setPose('fire');
    this.fireTimer = 0.35;
    const dirDeg = this.aimDeg;
    const vel = velocityFor(dirDeg, this.facing, speedForCharge(power, this.stats.speedMul));
    const bow = this.bowPoint();
    const d = Math.hypot(vel.x, vel.y);
    const origin = { x: bow.x + (vel.x / d) * 0.25, y: bow.y + (vel.y / d) * 0.25 };
    return { origin, vel, power, heldAtFull };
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
    return this.duck.down ? duckedZonesFor(this.feet, this.facing) : zonesFor(this.feet, this.facing);
  }

  /** Wind factor of the next arrow (Heavy Arrow ignores wind). */
  get shotWindMul() {
    return this.armed ? shotWindMul(this.stats.windMul, this.ability) : this.stats.windMul;
  }

  center(): Vec {
    return centerFor(this.feet);
  }

  /** An arrow that hit this archer stays in it until the next round. */
  pinArrow(at: Vec, vel: Vec, arrow: ArrowId) {
    if (this.dead) return;
    const len = ARROW.length * PPU * 0.7; // part of it is "inside"
    const img = arrowSprite(this.scene, 0, 0, arrow, len).setDepth(20.6);
    // The art points along +x (tip right): put the origin near the tip so the shaft sticks out behind.
    img.setOrigin(0.82, 0.5).setRotation(Math.atan2(-vel.y, vel.x * viewSign()));
    // Stored as the standing offset, so the arrow sinks and rises with a duck.
    this.pins.push({ off: { x: at.x - this.feet.x, y: (at.y - this.feet.y) / this.crouchScale }, img, rot: img.rotation - this.leanRad });
    if (this.pins.length > MAX_PINS) this.pins.shift()!.img.destroy();
    this.layoutPins();
  }

  private layoutPins() {
    const k = this.crouchScale;
    const c = Math.cos(this.leanRad);
    const sn = Math.sin(this.leanRad);
    const bx = sx(this.feet.x);
    const by = sy(this.feet.y);
    for (const p of this.pins) {
      // Where it sits on the standing figure, turned about the feet with the lean.
      const dx = sx(this.feet.x + p.off.x) - bx;
      const dy = sy(this.feet.y + p.off.y * k) - by;
      p.img.setPosition(bx + dx * c - dy * sn, by + dx * sn + dy * c).setRotation(p.rot + this.leanRad);
    }
  }

  private clearPins() {
    this.pins.forEach((p) => p.img.destroy());
    this.pins = [];
  }

  takeDamage(amount: number): boolean {
    if (this.dead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashT = 0.15;
    return this.hp <= 0;
  }

  /** Death: the painted ragdoll pose is thrown by the arrow and bounces to rest, arrows and all. */
  die(push: Vec, opts: { head?: boolean; floorAt?: (x: number) => number } = {}) {
    this.dead = true;
    this.duck.reset();
    this.charging = false;
    this.sprite.setVisible(false);
    this.rig?.setVisible(false);
    this.layoutBow();
    this.dropBow(push);
    const center = { x: this.feet.x, y: this.feet.y + CORPSE_LIFT };
    const cx = sx(center.x);
    const cy = sy(center.y);
    const img = this.scene.add.image(0, 0, `${ARCHERS[this.character].art}_ragdoll`).setScale(SPRITE_SCALE).setFlipX(this.screenFacing === -1);
    this.applyBaseTint(img);
    const c = this.scene.add.container(cx, cy, [img]).setDepth(19);
    // The stuck arrows move into the corpse, keeping where they were on screen.
    for (const p of this.pins) {
      p.img.setPosition(p.img.x - cx, p.img.y - cy);
      c.add(p.img);
    }
    this.pins = [];
    this.corpse = c;
    this.floorAt = opts.floorAt ?? (() => -Infinity);
    this.ragdoll = launchRagdoll(center, push, !!opts.head, this.facing);
    this.scene.tweens.add({ targets: c, alpha: 0, delay: 1400, duration: 500 });
  }

  /** Advance the corpse (called from update while dead). */
  private stepCorpse(dt: number) {
    const b = this.ragdoll;
    const c = this.corpse;
    if (!b || !c) return;
    stepRagdoll(b, dt * this.fxScale, (x) => this.floorAt(x) + LIE_HALF);
    c.setPosition(sx(b.pos.x), sy(b.pos.y)).setAngle(b.angle * viewSign());
  }

  /** The bow leaves the hand and tumbles on its own. */
  private dropBow(push: Vec) {
    if (!this.bowImg) return;
    const b = this.scene.add.image(this.bowImg.x, this.bowImg.y, this.bowImg.texture.key).setScale(this.bowImg.scaleX, this.bowImg.scaleY).setRotation(this.bowImg.rotation).setOrigin(this.bowImg.originX, this.bowImg.originY).setDepth(18);
    const dir = (Math.sign(push.x) || -this.facing) * viewSign();
    this.scene.tweens.add({ targets: b, x: b.x + dir * 1.9 * PPU, angle: b.angle + dir * 200, duration: 800, ease: 'Quad.Out' });
    this.scene.tweens.add({ targets: b, y: sy(-5.2), delay: 150, duration: 800, ease: 'Quad.In' });
    this.scene.tweens.add({ targets: b, alpha: 0, delay: 1400, duration: 500, onComplete: () => b.destroy() });
  }

  respawn(feet: Vec) {
    this.corpse?.destroy(); // also destroys the arrows that moved into it
    this.corpse = undefined;
    this.ragdoll = undefined;
    this.clearPins();
    this.armed = false;
    this.duck.reset();
    this.hp = this.stats.maxHp;
    this.dead = false;
    this.charging = false;
    this.chargeTime = 0;
    this.placeAt(feet);
    this.setPose('idle');
    this.sprite.setVisible(true).setAlpha(0);
    this.applyBaseTint(this.sprite);
    this.layoutBow();
    this.rig?.setAlpha(0);
    this.scene.tweens.add({ targets: this.sprite, alpha: 1, duration: 250, onUpdate: () => this.rig?.setAlpha(this.sprite.alpha) });
  }

  destroy() {
    this.sprite.destroy();
    this.rig?.destroy();
    this.bowImg?.destroy();
    this.stringG?.destroy();
    this.corpse?.destroy();
    this.clearPins();
  }
}
