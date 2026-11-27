import Phaser from 'phaser';
import { ARROW, CHARACTERS, CharacterId, DAMAGE, Difficulty, GAME_H, GAME_W, MATCH, MAX_HP, PPU } from '../config';
import { Sfx } from '../audio/sfx';
import { AIController } from '../game/ai';
import { Archer } from '../game/archer';
import { ArenaLayout, generateArena } from '../game/arena';
import { Env, envFor, firstSolid, segmentZones, SIM_DT, speedForCharge, step, tracePath, velocityFor, ZoneName } from '../game/ballistics';
import { settings } from '../state/save';
import { bodyText, COLORS, CSS, gameLabel, hpColor, plainLabel } from '../ui/theme';
import { makeButton, makeIconButton, makeModal } from '../ui/widgets';
import { rand, segmentCircle, sx, sy, Vec } from '../util/math';

interface ArrowState {
  pos: Vec;
  vel: Vec;
  owner: 0 | 1;
  age: number;
  stuck: boolean;
  stuckAge: number;
  sprite: Phaser.GameObjects.Image;
  trail: Phaser.GameObjects.Graphics;
  history: Vec[];
}

interface Bird {
  pos: Vec;
  vx: number;
  sprite: Phaser.GameObjects.Image;
  alive: boolean;
  t: number;
}

export interface GameSceneData {
  difficulty: Difficulty;
  character: CharacterId;
}

export interface MatchResult {
  won: boolean;
  scores: [number, number];
  character: CharacterId;
  opponent: CharacterId;
  difficulty: Difficulty;
  headshots: number;
  shots: number;
  hits: number;
}

const HUD_STRIP = GAME_H * 0.13;

export class GameScene extends Phaser.Scene {
  private data0!: GameSceneData;
  private layout!: ArenaLayout;
  private env!: Env;
  private arenaLayer!: Phaser.GameObjects.Container;
  private bg!: Phaser.GameObjects.Image;
  private archers!: [Archer, Archer];
  private ai!: AIController;
  private arrows: ArrowState[] = [];
  private birds: Bird[] = [];
  private birdTimer = 4;
  private accumulator = 0;
  private round = 0;
  private roundLive = false;
  private paused = false;
  private matchOver = false;
  private stats = { headshots: 0, shots: 0, hits: 0 };

  // HUD
  private hpBars: { fill: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text; shown: number; barX: number; right: boolean }[] = [];
  private chargeAt = { x: 0, y: 0 };
  private scoreText!: Phaser.GameObjects.Text;
  private windIcon!: Phaser.GameObjects.Image;
  private windText!: Phaser.GameObjects.Text;
  private chargeFill!: Phaser.GameObjects.Graphics;
  private chargeLabel!: Phaser.GameObjects.Text;
  private preview!: Phaser.GameObjects.Graphics;
  private fireBtn!: Phaser.GameObjects.Container;

  constructor() {
    super('Game');
  }

  init(data: GameSceneData) {
    this.data0 = data;
    this.arrows = [];
    this.birds = [];
    this.round = 0;
    this.matchOver = false;
    this.paused = false;
    this.accumulator = 0;
    this.stats = { headshots: 0, shots: 0, hits: 0 };
    this.hpBars = [];
  }

  create() {
    const opp: CharacterId = this.data0.character === 'adventurer' ? 'soldier' : 'adventurer';
    this.bg = this.add.image(GAME_W / 2, GAME_H / 2, 'arena_duel').setDepth(0);
    this.arenaLayer = this.add.container(0, 0).setDepth(10);
    this.preview = this.add.graphics().setDepth(24);
    this.archers = [new Archer(this, 0, this.data0.character), new Archer(this, 1, opp)];

    this.ai = new AIController(this.archers[1], this.archers[0], this.data0.difficulty, () => this.env, () => this.layout.solids);
    this.ai.fire = () => this.fire(1);

    this.buildHud();
    this.bindInput();
    this.cameras.main.fadeIn(300, 10, 14, 28);
    this.startRound();
  }

  // ── Round flow ────────────────────────────────────────────────────────────
  private startRound() {
    this.round++;
    this.layout = generateArena((Math.random() * 2 ** 31) | 0);
    this.env = envFor(this.layout);
    this.bg.setTexture(this.layout.background);
    this.bg.setDisplaySize(GAME_W * 1.02, GAME_H * 1.02);
    this.buildArena();
    this.arrows.forEach((a) => this.destroyArrow(a));
    this.arrows = [];
    this.archers.forEach((a, i) => {
      a.respawn({ x: this.layout.platforms[i].x, y: this.layout.surfaces[i] });
      this.updateHp(i as 0 | 1, true);
    });
    this.ai.reset();
    this.updateWind();
    this.roundLive = false;
    // Gate on the scene clock, not the banner tween: tweens run on the real frame clock, so
    // game state tied to them can't be stepped deterministically (tests, future netcode).
    this.banner(`ROUND ${this.round}`, CSS.white);
    this.time.delayedCall(1150, () => {
      if (!this.matchOver) this.roundLive = true;
    });
  }

  private buildArena() {
    this.arenaLayer.removeAll(true);
    const L = this.layout;
    const rectImage = (key: string, r: { x: number; y: number; w: number; h: number }) =>
      this.add.image(sx(r.x), sy(r.y), key).setDisplaySize(r.w * PPU, r.h * PPU);
    // pillar first so the platforms draw over its top
    this.arenaLayer.add(rectImage('platform_pillar', L.pillar));
    L.platforms.forEach((p) => {
      // drop shadow under the plank
      this.arenaLayer.add(this.add.ellipse(sx(p.x), sy(p.y - p.h / 2) + 6, p.w * PPU * 0.85, 18, 0x000000, 0.25));
      this.arenaLayer.add(rectImage('platform_top', { ...p, h: p.h * 1.08 }));
    });
    L.crates.forEach((cr) => this.arenaLayer.add(rectImage('crate', cr)));
  }

  private banner(text: string, color: string, done?: () => void) {
    const t = this.add.text(GAME_W / 2, GAME_H * 0.42, text, gameLabel(110, color)).setOrigin(0.5).setDepth(60).setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 280, ease: 'Back.Out' });
    this.tweens.add({
      targets: t,
      alpha: 0,
      scale: 1.15,
      delay: 900,
      duration: 260,
      onComplete: () => {
        t.destroy();
        done?.();
      },
    });
  }

  // ── Input ─────────────────────────────────────────────────────────────────
  private bindInput() {
    this.input.addPointer(2);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || p.y < HUD_STRIP) return;
      this.playerPress();
    });
    this.input.on('pointerup', () => this.playerRelease());
    this.input.keyboard?.on('keydown-SPACE', () => this.playerPress());
    this.input.keyboard?.on('keyup-SPACE', () => this.playerRelease());
    this.input.keyboard?.on('keydown-ESC', () => this.openPause());
  }

  private playerPress() {
    if (!this.roundLive || this.paused || this.matchOver) return;
    if (this.archers[0].beginCharge()) Sfx.startDraw();
  }

  private playerRelease() {
    if (!this.archers[0].charging) return;
    if (!this.roundLive || this.paused) {
      this.archers[0].cancelCharge();
      Sfx.cancelDraw();
      return;
    }
    this.fire(0);
  }

  private fire(i: 0 | 1) {
    const shot = this.archers[i].release();
    if (!shot) return;
    if (i === 0) {
      this.stats.shots++;
      Sfx.release(shot.power);
      Sfx.vibrate(15);
    } else {
      Sfx.release(shot.power * 0.7);
    }
    const sprite = this.add.image(sx(shot.origin.x), sy(shot.origin.y), 'arrow').setDepth(25);
    sprite.setDisplaySize(ARROW.length * PPU, (ARROW.length * PPU * 47) / 320);
    const trail = this.add.graphics().setDepth(24);
    this.arrows.push({ pos: shot.origin, vel: shot.vel, owner: i, age: 0, stuck: false, stuckAge: 0, sprite, trail, history: [] });
  }

  // ── Main loop ─────────────────────────────────────────────────────────────
  update(_time: number, deltaMs: number) {
    if (this.paused) return;
    const dt = Math.min(deltaMs / 1000, 1 / 20);
    this.archers.forEach((a) => a.update(dt));
    if (this.roundLive && !this.matchOver) this.ai.update(dt);

    this.accumulator += dt;
    while (this.accumulator >= SIM_DT) {
      this.stepArrows(SIM_DT);
      this.accumulator -= SIM_DT;
    }
    this.renderArrows(dt);
    this.updateBirds(dt);
    this.updateChargeHud();
    this.drawPreview();
    this.hpBars.forEach((_, i) => this.animateHp(i as 0 | 1, dt));
  }

  private stepArrows(dt: number) {
    for (const a of this.arrows) {
      if (a.stuck) continue;
      a.age += dt;
      const prev = { ...a.pos };
      step(a.pos, a.vel, this.env, dt);

      // candidates: archers' zones, birds, solids — earliest contact wins
      let bestT = Infinity;
      let resolve: (() => void) | null = null;

      this.archers.forEach((archer, idx) => {
        if (archer.dead) return;
        if (idx === a.owner && a.age < ARROW.grace) return;
        const hit = segmentZones(prev, a.pos, archer.zones());
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          resolve = () => this.onArcherHit(a, idx as 0 | 1, hit.zone, prev);
        }
      });
      for (const b of this.birds) {
        if (!b.alive) continue;
        const t = segmentCircle(prev, a.pos, b.pos, 0.32);
        if (t >= 0 && t < bestT) {
          bestT = t;
          resolve = () => this.onBirdHit(a, b);
        }
      }
      const ts = firstSolid(prev, a.pos, this.layout.solids);
      if (ts >= 0 && ts < bestT) {
        bestT = ts;
        resolve = () => this.stick(a, { x: prev.x + (a.pos.x - prev.x) * ts, y: prev.y + (a.pos.y - prev.y) * ts });
      }
      if (resolve) (resolve as () => void)();
      else if (a.age > ARROW.lifetime || Math.abs(a.pos.x) > 14 || a.pos.y < -9) a.age = Infinity;
    }
    const dead = this.arrows.filter((a) => a.age === Infinity || (a.stuck && a.stuckAge > ARROW.stuckFadeAfter + 0.6));
    dead.forEach((a) => this.destroyArrow(a));
    if (dead.length) this.arrows = this.arrows.filter((a) => !dead.includes(a));
  }

  private renderArrows(dt: number) {
    for (const a of this.arrows) {
      if (a.stuck) {
        a.stuckAge += dt;
        if (a.stuckAge > ARROW.stuckFadeAfter) a.sprite.setAlpha(Math.max(0, 1 - (a.stuckAge - ARROW.stuckFadeAfter) / 0.6));
        a.trail.clear();
        continue;
      }
      a.sprite.setPosition(sx(a.pos.x), sy(a.pos.y));
      a.sprite.setRotation(Math.atan2(-a.vel.y, a.vel.x));
      a.history.push({ ...a.pos });
      if (a.history.length > 10) a.history.shift();
      a.trail.clear();
      for (let i = 1; i < a.history.length; i++) {
        const k = i / a.history.length;
        a.trail.lineStyle(4 * k, 0xffffff, 0.35 * k);
        a.trail.lineBetween(sx(a.history[i - 1].x), sy(a.history[i - 1].y), sx(a.history[i].x), sy(a.history[i].y));
      }
    }
  }

  private destroyArrow(a: ArrowState) {
    a.sprite.destroy();
    a.trail.destroy();
  }

  private stick(a: ArrowState, at: Vec) {
    a.stuck = true;
    a.pos = at;
    // bury the tip a little
    const d = Math.hypot(a.vel.x, a.vel.y) || 1;
    a.sprite.setPosition(sx(at.x + (a.vel.x / d) * 0.18), sy(at.y + (a.vel.y / d) * 0.18));
    Sfx.thud();
    this.puff(at, 'dust', 0.6);
  }

  private onArcherHit(a: ArrowState, victimIdx: 0 | 1, zone: ZoneName, prev: Vec) {
    const victim = this.archers[victimIdx];
    const dmg = zone === 'head' ? DAMAGE.head : zone === 'body' ? DAMAGE.body : DAMAGE.limb;
    a.age = Infinity; // arrow is consumed
    if (a.owner === 0 && victimIdx === 1) this.stats.hits++;
    const killed = victim.takeDamage(dmg);
    this.updateHp(victimIdx);
    const at = { x: (prev.x + a.pos.x) / 2, y: (prev.y + a.pos.y) / 2 };
    this.puff(at, 'hit_burst', 0.9);
    this.damageNumber(at, dmg, zone === 'head');

    if (zone === 'head') {
      Sfx.headshot();
      Sfx.vibrate(80);
      this.cameras.main.shake(260, 0.012);
      if (a.owner === 0) this.stats.headshots++;
      const t = this.add.text(GAME_W / 2, GAME_H * 0.3, 'HEADSHOT!', gameLabel(90, CSS.gold)).setOrigin(0.5).setDepth(61).setScale(0.3);
      this.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.Out' });
      this.tweens.add({ targets: t, alpha: 0, y: t.y - 40, delay: 700, duration: 300, onComplete: () => t.destroy() });
    } else {
      Sfx.hit();
      Sfx.vibrate(30);
      this.cameras.main.shake(140, 0.005);
    }

    if (killed) {
      victim.die(a.vel);
      this.roundLive = false;
      const shooter = this.archers[a.owner === victimIdx ? 1 - victimIdx : a.owner];
      shooter.score++;
      this.scoreText.setText(`${this.archers[0].score}  :  ${this.archers[1].score}`);
      this.tweens.add({ targets: this.scoreText, scale: 1.35, duration: 120, yoyo: true });
      Sfx.point();
      this.cameras.main.shake(300, 0.01);
      if (shooter.score >= MATCH.scoreToWin) {
        this.time.delayedCall(1200, () => this.endMatch());
      } else {
        this.time.delayedCall(MATCH.respawnDelay * 1000, () => !this.matchOver && this.startRound());
      }
    }
  }

  private onBirdHit(a: ArrowState, b: Bird) {
    a.age = Infinity;
    b.alive = false;
    Sfx.bird();
    this.puff(b.pos, 'smoke', 0.5);
    this.tweens.add({ targets: b.sprite, angle: b.vx > 0 ? 160 : -160, y: sy(-6), alpha: 0.2, duration: 900, ease: 'Quad.In', onComplete: () => b.sprite.destroy() });
  }

  private updateBirds(dt: number) {
    this.birdTimer -= dt;
    if (this.birdTimer <= 0 && this.roundLive && this.birds.length < 2) {
      this.birdTimer = rand(6, 12);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const pos = { x: -dir * 11, y: rand(2.2, 4.4) };
      const sprite = this.add.image(sx(pos.x), sy(pos.y), 'bird').setDepth(18).setDisplaySize(0.8 * PPU, 0.62 * PPU);
      sprite.setFlipX(dir < 0); // art faces right
      this.birds.push({ pos, vx: dir * rand(2, 3.2), sprite, alive: true, t: Math.random() * 6 });
    }
    for (const b of this.birds) {
      if (!b.alive) continue;
      b.t += dt;
      b.pos.x += b.vx * dt;
      b.pos.y += Math.sin(b.t * 3) * 0.3 * dt;
      b.sprite.setPosition(sx(b.pos.x), sy(b.pos.y));
      b.sprite.scaleY = Math.abs(b.sprite.scaleX) * (0.62 / 0.8) * (0.85 + 0.15 * Math.sin(b.t * 14));
      if (Math.abs(b.pos.x) > 12) {
        b.alive = false;
        b.sprite.destroy();
      }
    }
    this.birds = this.birds.filter((b) => b.alive || b.sprite.active);
  }

  // ── FX ────────────────────────────────────────────────────────────────────
  private puff(at: Vec, key: string, size: number) {
    const img = this.add.image(sx(at.x), sy(at.y), key).setDepth(30).setDisplaySize(size * PPU, size * PPU).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: img, scale: img.scale * 1.8, alpha: 0, duration: 380, onComplete: () => img.destroy() });
  }

  private damageNumber(at: Vec, dmg: number, head: boolean) {
    const t = this.add
      .text(sx(at.x), sy(at.y) - 20, `-${dmg}`, gameLabel(head ? 54 : 40, head ? CSS.gold : CSS.white))
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({ targets: t, y: t.y - 70, alpha: 0, duration: 800, ease: 'Quad.Out', onComplete: () => t.destroy() });
  }

  private drawPreview() {
    this.preview.clear();
    const me = this.archers[0];
    if (!settings.aimAssist || !me.charging || me.dead) return;
    const vel = velocityFor(me.aimDeg, me.facing, speedForCharge(me.charge01));
    const bow = me.bowPoint();
    const pts = tracePath(bow, vel, this.env, this.layout.solids, 0.9, 5);
    pts.forEach((p, i) => {
      if (i === 0) return;
      const k = 1 - i / pts.length;
      this.preview.fillStyle(COLORS.gold, 0.25 + 0.6 * k);
      this.preview.fillCircle(sx(p.x), sy(p.y), 3 + 4 * k);
    });
  }

  // ── HUD ───────────────────────────────────────────────────────────────────
  private buildHud() {
    const depth = 50;
    makeIconButton(this, 70, 66, 'pause', 80, () => this.openPause()).setDepth(depth);

    const card = (i: 0 | 1) => {
      const right = i === 1;
      const x0 = right ? GAME_W - 140 - 440 : 140;
      const g = this.add.graphics().setDepth(depth);
      g.fillStyle(0x000000, 0.3).fillRoundedRect(x0, 26 + 5, 440, 84, 42);
      g.fillStyle(COLORS.ink, 0.85).fillRoundedRect(x0, 26, 440, 84, 42);
      g.lineStyle(3, i === 0 ? COLORS.gold : COLORS.gem, 0.6).strokeRoundedRect(x0, 26, 440, 84, 42);
      const archer = this.archers[i];
      const avX = right ? x0 + 440 - 46 : x0 + 46;
      this.add.circle(avX, 68, 36, i === 0 ? COLORS.gold : COLORS.gem).setDepth(depth);
      this.add.image(avX, 68, CHARACTERS[archer.character].avatar).setDisplaySize(64, 64).setDepth(depth);
      const name = i === 0 ? 'YOU' : `CPU · ${this.data0.difficulty.toUpperCase()}`;
      const nameX = right ? x0 + 440 - 96 : x0 + 96;
      this.add.text(nameX, 50, name, gameLabel(26)).setOrigin(right ? 1 : 0, 0.5).setDepth(depth);
      const barX = right ? x0 + 34 : x0 + 96;
      const barBg = this.add.graphics().setDepth(depth);
      barBg.fillStyle(0x0f1421, 1).fillRoundedRect(barX, 76, 310, 22, 11);
      const fill = this.add.graphics().setDepth(depth);
      const text = this.add.text(right ? barX + 6 : barX + 310 - 6, 87, '100', bodyText(16, CSS.white, 800)).setOrigin(right ? 0 : 1, 0.5).setDepth(depth + 1);
      this.hpBars[i] = { fill, text, shown: MAX_HP, barX, right };
    };
    card(0);
    card(1);

    // centre score pill
    const g = this.add.graphics().setDepth(depth);
    g.fillStyle(0x000000, 0.3).fillRoundedRect(GAME_W / 2 - 130, 22 + 5, 260, 92, 46);
    g.fillStyle(COLORS.ink, 0.9).fillRoundedRect(GAME_W / 2 - 130, 22, 260, 92, 46);
    g.lineStyle(3, COLORS.gold, 0.7).strokeRoundedRect(GAME_W / 2 - 130, 22, 260, 92, 46);
    this.scoreText = this.add.text(GAME_W / 2, 64, '0  :  0', gameLabel(58)).setOrigin(0.5).setDepth(depth);
    this.add.text(GAME_W / 2, 132, `FIRST TO ${MATCH.scoreToWin}`, bodyText(18, CSS.tertiary, 800)).setOrigin(0.5).setDepth(depth);

    // wind
    this.windIcon = this.add.image(GAME_W / 2 - 60, 172, 'wind_arrow').setDepth(depth).setDisplaySize(52, 36);
    this.windText = this.add.text(GAME_W / 2 - 24, 172, '', plainLabel(26)).setOrigin(0, 0.5).setDepth(depth);

    // charge meter (bottom-right)
    const mx = GAME_W - 80 - 380;
    const my = GAME_H - 86;
    const m = this.add.graphics().setDepth(depth);
    m.fillStyle(0x000000, 0.35).fillRoundedRect(mx, my - 30 + 5, 380, 60, 30);
    m.fillStyle(COLORS.ink, 0.9).fillRoundedRect(mx, my - 30, 380, 60, 30);
    m.lineStyle(3, COLORS.gold, 0.5).strokeRoundedRect(mx, my - 30, 380, 60, 30);
    this.chargeFill = this.add.graphics().setDepth(depth);
    this.chargeAt = { x: mx, y: my };
    this.chargeLabel = this.add.text(mx + 190, my - 1, 'HOLD TO DRAW', gameLabel(26)).setOrigin(0.5).setDepth(depth + 1);

    // fire button (bottom-left thumb target)
    this.fireBtn = this.add.container(150, GAME_H - 150).setDepth(depth);
    const ring = this.add.circle(0, 6, 92, 0x000000, 0.35);
    const disc = this.add.circle(0, 0, 92, COLORS.ink, 0.85).setStrokeStyle(5, COLORS.gold, 0.8);
    const icon = this.add.image(0, -10, 'bow').setDisplaySize(84, 84);
    const lbl = this.add.text(0, 50, 'FIRE', gameLabel(26)).setOrigin(0.5);
    this.fireBtn.add([ring, disc, icon, lbl]);
    disc.setInteractive();
    disc.on('pointerdown', () => {
      this.fireBtn.setScale(0.92);
      this.playerPress();
    });
    disc.on('pointerup', () => this.fireBtn.setScale(1));
    disc.on('pointerout', () => this.fireBtn.setScale(1));
  }

  private updateWind() {
    const w = this.layout.wind;
    const strength = Math.abs(w);
    this.windIcon.setFlipX(w < 0);
    this.windIcon.setAlpha(strength < 0.5 ? 0.35 : 1);
    this.windText.setText(strength < 0.5 ? 'CALM' : `WIND ${strength.toFixed(1)}`);
    const grav = this.layout.gravityMultiplier;
    if (grav < 0.75 || grav > 1.25) this.windText.setText(`${this.windText.text}  ·  ${grav < 1 ? 'LOW' : 'HIGH'} GRAVITY`);
  }

  private updateHp(i: 0 | 1, instant = false) {
    const bar = this.hpBars[i];
    if (!bar) return;
    if (instant) bar.shown = this.archers[i].hp;
    bar.text.setText(String(this.archers[i].hp));
    this.drawHp(i);
  }

  private animateHp(i: 0 | 1, dt: number) {
    const bar = this.hpBars[i];
    const target = this.archers[i].hp;
    if (Math.abs(bar.shown - target) < 0.5) return;
    bar.shown += (target - bar.shown) * Math.min(1, dt * 10);
    this.drawHp(i);
  }

  private drawHp(i: 0 | 1) {
    const bar = this.hpBars[i];
    const meta = bar;
    const pct = Math.max(0, bar.shown / MAX_HP);
    bar.fill.clear();
    if (pct <= 0) return;
    const w = Math.max(22, 310 * pct);
    bar.fill.fillStyle(hpColor(pct), 1);
    bar.fill.fillRoundedRect(meta.right ? meta.barX + 310 - w : meta.barX, 76, w, 22, 11);
    bar.fill.fillStyle(0xffffff, 0.25).fillRoundedRect(meta.right ? meta.barX + 310 - w + 4 : meta.barX + 4, 79, w - 8, 6, 3);
  }

  private updateChargeHud() {
    const me = this.archers[0];
    const meta = { mx: this.chargeAt.x, my: this.chargeAt.y };
    this.chargeFill.clear();
    if (me.charging) {
      const p = me.charge01;
      const color = p < 0.5 ? Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(51, 184, 89), new Phaser.Display.Color(255, 217, 51), 100, p * 200)
        : Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(255, 217, 51), new Phaser.Display.Color(242, 63, 63), 100, (p - 0.5) * 200);
      const c = Phaser.Display.Color.GetColor(color.r, color.g, color.b);
      const w = Math.max(40, 364 * p);
      this.chargeFill.fillStyle(c, 1).fillRoundedRect(meta.mx + 8, meta.my - 22, w, 44, 22);
      this.chargeLabel.setText(`${Math.round(p * 100)}%`);
    } else {
      this.chargeLabel.setText(this.roundLive ? 'HOLD TO DRAW' : '');
    }
  }

  // ── Pause / end ───────────────────────────────────────────────────────────
  private openPause() {
    if (this.paused || this.matchOver) return;
    this.paused = true;
    this.archers[0].cancelCharge();
    Sfx.cancelDraw();
    // Freeze in-flight effects (corpse fall, banners) but not the modal's own open animation.
    const frozen = this.tweens.getTweens();
    frozen.forEach((t) => t.pause());
    const m = makeModal(this, 640, 520, 'PAUSED', () => {
      this.paused = false;
      frozen.forEach((t) => t.isPaused() && t.resume());
    });
    m.content.add(this.add.text(0, m.headerY + 60, `Round ${this.round}  ·  ${this.archers[0].score} : ${this.archers[1].score}`, bodyText(24)).setOrigin(0.5));
    m.content.add(makeButton(this, 0, 20, 360, 96, 'RESUME', () => m.close(), { skin: 'lime', icon: 'play' }));
    m.content.add(makeButton(this, 0, 140, 360, 96, 'QUIT', () => {
      this.matchOver = true;
      this.scene.start('Menu');
    }, { skin: 'danger', icon: 'exit' }));
  }

  private endMatch() {
    if (this.matchOver) return;
    this.matchOver = true;
    const result: MatchResult = {
      won: this.archers[0].score >= MATCH.scoreToWin,
      scores: [this.archers[0].score, this.archers[1].score],
      character: this.archers[0].character,
      opponent: this.archers[1].character,
      difficulty: this.data0.difficulty,
      ...this.stats,
    };
    this.cameras.main.fadeOut(400, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Result', result));
  }
}

