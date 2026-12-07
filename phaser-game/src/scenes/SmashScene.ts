import Phaser from 'phaser';
import { ARROW, GAME_H, GAME_W, PPU } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { DAY_MS } from '../economy/economy';
import { TOURS } from '../economy/data';
import type { ChestContents } from '../economy';
import { Archer } from '../game/archer';
import { ArenaLayout, generateArena } from '../game/arena';
import { Env, envFor, envForArrow, firstSolid, step, tracePath, velocityFor, speedForCharge } from '../game/ballistics';
import { BIRD_RADIUS, BirdSpec, birdPos, smashBirds } from '../game/birds';
import { TIMING_COLOR, timingLabel } from '../game/timing';
import { profile, settings } from '../state/save';
import { arrowSprite } from '../ui/gear';
import { goTo } from '../ui/shell';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { addPanel } from '../ui/paint';
import { makeButton, makeModal, toast } from '../ui/widgets';
import { contentsLines, prizePopup } from '../ui/prizes';
import { segmentCircle, sx, sy, Vec, view } from '../util/math';

interface Shot {
  pos: Vec;
  vel: Vec;
  age: number;
  done: boolean;
  sprite: Phaser.GameObjects.Image;
}


/**
 * DAILY TARGET SMASH (from HOME, ECONOMY.md §9.7): once a day, shoot the birds. Each bird hit is
 * decided by the server — a prize (kept, but at risk) or a cross (lose everything, run over). After a
 * prize the player keeps shooting or cashes out. Equipped bow and arrow apply; nothing is used up.
 */
export class SmashScene extends Phaser.Scene {
  private archer!: Archer;
  private layout!: ArenaLayout;
  private env!: Env;
  private birds: BirdSpec[] = [];
  private birdSprites = new Map<number, Phaser.GameObjects.Image>();
  private down = new Set<number>();
  private won: ChestContents[] = [];
  private shots: Shot[] = [];
  private t = 0;
  private live = false;
  private busy = false;
  private ending = false;
  private prompting = false;
  private hud!: Phaser.GameObjects.Text;
  private tray!: Phaser.GameObjects.Container;
  private preview!: Phaser.GameObjects.Graphics;

  constructor() {
    super('Smash');
  }

  create() {
    view.mirror = false;
    this.down = new Set();
    this.birdSprites = new Map();
    this.won = [];
    this.shots = [];
    this.t = 0;
    this.live = false;
    this.busy = false;
    this.ending = false;
    this.prompting = false;

    const day = Math.floor(Date.now() / DAY_MS);
    const seed = (day * 2654435761) >>> 0;
    this.layout = generateArena(seed, TOURS[Math.min(economy.tourIndex, TOURS.length - 1)].bg);
    this.env = envFor(this.layout);
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, this.layout.background), 1.02);
    this.buildArena();
    this.birds = smashBirds(seed);

    this.archer = new Archer(this, 0, profile.character, economy.archer(profile.character)?.level ?? 1, economy.gear);
    this.archer.placeAt({ x: this.layout.platforms[0].x, y: this.layout.surfaces[0] });
    this.preview = this.add.graphics().setDepth(24);

    const edge = screenEdges(this);
    this.hud = this.add.text(GAME_W / 2, 70, 'TARGET SMASH', gameLabel(52, CSS.goldTitle)).setOrigin(0.5).setDepth(50);
    const wind = this.layout.wind;
    const windTxt = this.add
      .text(edge.right - 60, 70, wind === 0 ? 'NO WIND' : `WIND ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`, gameLabel(30))
      .setOrigin(1, 0.5)
      .setDepth(50);
    // Top-left: EXIT collects what you've won (Cricket League's Fortune Shot does the same).
    const exit = makeButton(this, edge.left + 150, 80, 260, 80, 'EXIT', () => this.leave(), { skin: 'primary', size: 36, icon: 'coin' }).setDepth(50);
    const exitNote = this.add.text(edge.left + 150, 150, 'Exit Target Smash to collect your rewards!', { ...bodyText(20, CSS.white, 260), align: 'center', wordWrap: { width: 260 } }).setOrigin(0.5, 0).setDepth(50);
    this.tray = this.add.container(GAME_W / 2, GAME_H - 24).setDepth(50);
    pinToEdge(this, 'top', this.hud, windTxt, exit, exitNote);
    pinToEdge(this, 'right', windTxt);
    pinToEdge(this, 'left', exit, exitNote);
    pinToEdge(this, 'bottom', this.tray);
    this.drawTray();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || p.worldY < 170) return;
      this.press();
    });
    this.input.on('pointerup', () => this.releaseShot());
    this.input.keyboard?.on('keydown-SPACE', () => this.press());
    this.input.keyboard?.on('keyup-SPACE', () => this.releaseShot());
    this.input.keyboard?.on('keydown-ESC', () => (this.live ? this.leave() : undefined));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => Sfx.cancelDraw());

    void this.begin();
  }

  /** Today's state decides the screen: a rules card to start from, or a payout for a run that was left. */
  private async begin() {
    const state = economy.smashState;
    if (state === 'done') return this.closed('You played today’s Target Smash. Come back tomorrow!');
    if (state === 'started') {
      // A run that was left (app closed, crash): what it had won is paid out and the day is over.
      const r = await economy.claimSmash();
      if (!this.sys.isActive()) return;
      if (r.ok && r.contents.length) return void prizePopup(this, 'RUN CASHED OUT', r.contents.map((contents) => ({ contents })), () => goTo(this, 'Menu'));
      return this.closed('Today’s run ended early. Come back tomorrow!');
    }
    this.intro();
  }

  /** The welcome card (like Fortune Shot's): the rules in four lines, then PLAY starts the run. Closing it goes back HOME. */
  private intro() {
    let started = false;
    const m = makeModal(this, 1040, 800, 'TARGET SMASH', () => !started && goTo(this, 'Menu'));
    const c = m.content;
    c.add(this.add.text(0, m.headerY + 84, 'Shoot the birds to win rewards', gameLabel(32)).setOrigin(0.5));
    c.add(addPanel(this, 0, 6, 940, 450, { top: '#14297a', bottom: '#10236b', radius: 22, border: 0, borderColor: 'rgba(0,0,0,0)', shadow: false }));
    const rules = [
      'Hit a bird to win a prize. It is added to your rewards.',
      'After a prize, keep shooting for more — or EXIT any time to collect what you have.',
      'Some birds are crosses: hit one and you lose every reward, and Target Smash is over for today.',
      'You never know which bird is the cross, so every bird is a risk. Your arrows are never used up.',
    ];
    rules.forEach((t, i) => {
      const y = -150 + i * 104;
      c.add(this.add.circle(-430, y, 14, 0xe5343c).setStrokeStyle(3, 0xffffff));
      c.add(this.add.text(-396, y, t, { ...bodyText(27, CSS.white, 820), wordWrap: { width: 820 } }).setOrigin(0, 0.5));
    });
    c.add(makeButton(this, 0, 308, 380, 100, 'PLAY', () => {
      started = true;
      m.close();
      void this.startRun();
    }, { skin: 'lime', size: 48 }));
  }

  /** Ask the server to start today's run, then go live. */
  private async startRun() {
    const r = await economy.startSmash();
    if (!this.sys.isActive()) return;
    if (!r.ok) return this.closed(r.reason);
    this.live = true;
    const t = this.add.text(GAME_W / 2, GAME_H * 0.42, 'SHOOT THE BIRDS!', gameLabel(90)).setOrigin(0.5).setDepth(60);
    this.tweens.add({ targets: t, alpha: 0, delay: 900, duration: 300, onComplete: () => t.destroy() });
  }

  private closed(msg: string) {
    const m = makeModal(this, 900, 380, 'TARGET SMASH', () => goTo(this, 'Menu'));
    m.content.add(this.add.text(0, -10, msg, { ...bodyText(28, CSS.white, 800), align: 'center', wordWrap: { width: 760 } }).setOrigin(0.5));
    m.content.add(makeButton(this, 0, 110, 300, 84, 'OK', () => m.close(), { skin: 'lime', size: 32 }));
  }

  private buildArena() {
    const L = this.layout;
    const img = (key: string, r: { x: number; y: number; w: number; h: number }) => this.add.image(sx(r.x), sy(r.y), key).setDisplaySize(r.w * PPU, r.h * PPU).setDepth(10);
    img('platform_pillar', L.pillar);
    L.platforms.forEach((p) => {
      const artH = p.h * 1.08;
      const lift = p.h / 2 - (artH / 2 - artH * (21.5 / 110));
      img('platform_top', { ...p, y: p.y + lift, h: artH });
    });
    L.crates.forEach((cr) => img('crate', cr));
  }

  /** "Rewards" tray along the bottom: a small card per prize held — what a cross would take. */
  private drawTray() {
    const T = this.tray;
    T.removeAll(true);
    const w = 820;
    const h = 170;
    T.add(addPanel(this, 0, -h / 2, w, h, { top: 'rgba(25,40,100,0.62)', bottom: 'rgba(15,25,70,0.62)', radius: 22, border: 4, borderColor: '#f0b429', shadow: false }));
    const rib = addPanel(this, 0, -h + 4, 280, 56, { top: '#ffb830', bottom: '#d98a10', radius: 16, border: 3, borderColor: '#7a4a05', shadow: false });
    T.add([rib, this.add.text(0, -h + 4, 'REWARDS', gameLabel(32)).setOrigin(0.5)]);
    if (!this.won.length) {
      T.add(this.add.text(0, -h / 2 + 18, 'Hit a bird to win your first prize', gameLabel(26, CSS.secondary)).setOrigin(0.5));
      return;
    }
    const gap = 120;
    this.won.forEach((c, i) => {
      const x = (i - (this.won.length - 1) / 2) * gap;
      const line = contentsLines(c, false)[0];
      if (!line) return;
      T.add(addPanel(this, x, -h / 2 + 22, 100, 112, { top: '#9fc4e8', bottom: '#6f9ccc', radius: 10, border: 2, borderColor: '#ffffff', shadow: false }));
      const icon = line.icon(this, x, -h / 2 + 14) as Phaser.GameObjects.Image;
      icon.setScale(icon.scaleX * 0.44, icon.scaleY * 0.44);
      T.add(icon);
      const label = this.add.text(x, -h / 2 + 66, line.text, gameLabel(17)).setOrigin(0.5);
      if (label.width > 94) label.setScale(94 / label.width);
      T.add(label);
    });
  }

  private press() {
    if (!this.live || this.ending || this.busy ) return;
    if (this.archer.beginCharge()) Sfx.startDraw(this.archer.drawTime);
  }

  private releaseShot() {
    if (!this.archer.charging) return;
    if (!this.live || this.ending || this.busy ) {
      this.archer.cancelCharge();
      Sfx.cancelDraw();
      return;
    }
    const shot = this.archer.release();
    if (!shot) return;
    Sfx.release(shot.power);
    const label = timingLabel(shot.power, shot.heldAtFull);
    const pop = this.add.text(this.archer.sprite.x, this.archer.sprite.y - 3.1 * PPU, label, gameLabel(44, TIMING_COLOR[label])).setOrigin(0.5).setDepth(55);
    this.tweens.add({ targets: pop, y: pop.y - 50, alpha: 0, delay: 500, duration: 400, onComplete: () => pop.destroy() });
    const sprite = arrowSprite(this, sx(shot.origin.x), sy(shot.origin.y), this.archer.gear.arrow, ARROW.length * PPU).setDepth(25);
    this.shots.push({ pos: { ...shot.origin }, vel: { ...shot.vel }, age: 0, done: false, sprite });
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.archer.update(dt);
    if (!this.live) return;
    this.t += dt;
    const env = envForArrow(this.env, this.archer.stats.windMul);
    this.updateBirds();
    for (const s of this.shots) {
      if (s.done) continue;
      s.age += dt;
      const prev = { ...s.pos };
      step(s.pos, s.vel, env, dt);
      let best = Infinity;
      let bird: BirdSpec | null = null;
      if (!this.busy && !this.ending) {
        for (const b of this.birds) {
          if (this.down.has(b.id)) continue;
          const bp = birdPos(b, this.t);
          if (!bp) continue;
          const t = segmentCircle(prev, s.pos, bp, BIRD_RADIUS * 1.3);
          if (t >= 0 && t < best) {
            best = t;
            bird = b;
          }
        }
      }
      const ts = firstSolid(prev, s.pos, this.layout.solids);
      if (bird && (ts < 0 || best <= ts)) {
        s.done = true;
        s.sprite.destroy();
        void this.onBirdHit(bird);
      } else if (ts >= 0) {
        s.done = true;
        s.pos = { x: prev.x + (s.pos.x - prev.x) * ts, y: prev.y + (s.pos.y - prev.y) * ts };
        s.sprite.setPosition(sx(s.pos.x), sy(s.pos.y));
        this.tweens.add({ targets: s.sprite, alpha: 0, delay: 800, duration: 400, onComplete: () => s.sprite.destroy() });
        Sfx.thud();
      } else if (s.age > ARROW.lifetime || Math.abs(s.pos.x) > 14 || s.pos.y < -9) {
        s.done = true;
        s.sprite.destroy();
      } else {
        s.sprite.setPosition(sx(s.pos.x), sy(s.pos.y));
        s.sprite.setRotation(Math.atan2(-s.vel.y, s.vel.x));
      }
    }
    this.shots = this.shots.filter((s) => !s.done || s.sprite.active);
    this.drawPreview(env);
  }

  /** Birds are a pure function of the run's clock (game/birds.ts), so the day's flock is the same for everyone. */
  private updateBirds() {
    for (const b of this.birds) {
      if (this.down.has(b.id)) continue;
      const p = birdPos(b, this.t);
      let spr = this.birdSprites.get(b.id);
      if (!p) {
        if (spr) {
          spr.destroy();
          this.birdSprites.delete(b.id);
        }
        continue;
      }
      if (!spr) {
        spr = this.add.image(0, 0, 'bird').setDepth(18).setDisplaySize(0.8 * PPU, 0.62 * PPU).setFlipX(b.dir < 0);
        this.birdSprites.set(b.id, spr);
      }
      spr.setPosition(sx(p.x), sy(p.y));
      spr.scaleY = Math.abs(spr.scaleX) * (0.62 / 0.8) * (0.85 + 0.15 * Math.sin((this.t - b.spawnAt) * 14));
    }
  }

  private drawPreview(env: Env) {
    this.preview.clear();
    const me = this.archer;
    if (!settings.aimAssist || !me.charging) return;
    const vel = velocityFor(me.aimDeg, me.facing, speedForCharge(me.charge01, me.stats.speedMul));
    const pts = tracePath(me.bowPoint(), vel, env, this.layout.solids, 0.9, 5);
    pts.forEach((p, i) => {
      if (i === 0) return;
      const k = 1 - i / pts.length;
      this.preview.fillStyle(0xffffff, 0.25 + 0.6 * k).fillCircle(sx(p.x), sy(p.y), 3 + 3 * k);
    });
  }

  /** A bird is hit: it drops while the server says what it was — a prize to keep going with, or a cross. */
  private async onBirdHit(b: BirdSpec) {
    this.busy = true;
    this.down.add(b.id);
    Sfx.bird();
    const spr = this.birdSprites.get(b.id);
    this.birdSprites.delete(b.id);
    const at = spr ? { x: spr.x, y: spr.y } : { x: GAME_W / 2, y: GAME_H / 2 };
    if (spr) this.tweens.add({ targets: spr, angle: b.dir > 0 ? 160 : -160, y: spr.y + 220, alpha: 0.2, duration: 700, ease: 'Quad.In', onComplete: () => spr.destroy() });
    const r = await economy.smashHit();
    if (!this.sys.isActive()) return;
    if (!r.ok) {
      // 'Too fast' can only be a hit that raced the previous one: ignore it and carry on.
      this.busy = false;
        if (r.reason !== 'Too fast') toast(this, r.reason, CSS.danger);
      return;
    }
    if (r.outcome === 'cross') return this.busted(at, r.lost);
    this.won.push(r.contents);
    Sfx.point();
    this.showPrize(at, r.contents);
    this.drawTray();
    if (r.paid) {
      // Every allowed bird survived: the run cashes out by itself.
      this.ending = true;
      this.time.delayedCall(1100, () => this.showPaid(r.paid!, 'ALL SIX! CASHED OUT'));
      return;
    }
    this.time.delayedCall(450, () => {
      this.busy = false;
      });
  }

  /** The prize pops up where the bird fell. */
  private showPrize(at: { x: number; y: number }, c: ChestContents) {
    const line = contentsLines(c, false)[0];
    if (!line) return;
    const icon = line.icon(this, at.x, at.y) as Phaser.GameObjects.Image;
    icon.setDepth(56).setScale(icon.scaleX * 0.6, icon.scaleY * 0.6);
    const label = this.add.text(at.x, at.y + 62, line.text, gameLabel(30, CSS.goldTitle)).setOrigin(0.5).setDepth(56);
    this.tweens.add({ targets: [icon, label], y: '-=70', alpha: 0, delay: 900, duration: 500, onComplete: () => { icon.destroy(); label.destroy(); } });
  }

  /** A cross: everything won is lost and today's run is over. */
  private busted(at: { x: number; y: number }, lost: number) {
    this.ending = true;
    Sfx.hit();
    Sfx.vibrate(120);
    this.cameras.main.shake(260, 0.01);
    const x = this.add.text(at.x, at.y, '✕', gameLabel(150, '#ff4b3a')).setOrigin(0.5).setDepth(60);
    this.tweens.add({ targets: x, scale: { from: 0.4, to: 1.3 }, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: x, alpha: 0, delay: 1150, duration: 150, onComplete: () => x.destroy() });
    this.time.delayedCall(1300, () => this.crossModal(lost));
  }

  /** After a cross: everything held is lost and today's run is over. */
  private crossModal(lost: number) {
    const m = makeModal(this, 900, 420, 'YOU LOST!', () => goTo(this, 'Menu'));
    const msg = lost
      ? `That bird was a cross — your ${lost} reward${lost > 1 ? 's are' : ' is'} gone. Today’s Target Smash is over, come back tomorrow!`
      : 'That bird was a cross. Today’s Target Smash is over, come back tomorrow!';
    m.content.add(this.add.text(0, -40, msg, { ...bodyText(28, CSS.white, 760), align: 'center', wordWrap: { width: 760 } }).setOrigin(0.5));
    m.content.add(makeButton(this, 0, 120, 300, 84, 'OK', () => m.close(), { skin: 'lime', size: 32 }));
  }

  private showPaid(contents: ChestContents[], title: string) {
    Sfx.victory();
    prizePopup(this, contents.length ? title : 'NO PRIZES', contents.map((c) => ({ contents: c })), () => goTo(this, 'Menu'));
  }

  /** Cash out: keep what was won and end today's run. */
  private async cashOut() {
    if (this.ending) return;
    this.ending = true;
    this.busy = true;
    this.archer.cancelCharge();
    Sfx.cancelDraw();
    const r = await economy.claimSmash();
    if (!this.sys.isActive()) return;
    if (!r.ok) {
      toast(this, r.reason, CSS.danger);
      this.time.delayedCall(1500, () => goTo(this, 'Menu'));
      return;
    }
    this.showPaid(r.contents, 'CASHED OUT!');
  }

  /** EXIT asks first: the rewards that would be collected are shown, then CONTINUE or EXIT. Only one prompt at a time. */
  private leave() {
    if (this.ending || this.prompting) return;
    if (!this.live) return goTo(this, 'Menu');
    this.prompting = true;
    this.archer.cancelCharge();
    Sfx.cancelDraw();
    const n = this.won.length;
    const m = makeModal(this, 1000, n ? 640 : 480, 'EXIT?', () => {
      this.prompting = false;
    });
    const c = m.content;
    const top = m.headerY + 84;
    c.add(this.add.text(0, top, n ? 'Exit now and collect these rewards:' : 'You have no rewards yet. Exiting ends today’s Target Smash.', { ...bodyText(28, CSS.white, 880), align: 'center', wordWrap: { width: 880 } }).setOrigin(0.5));
    if (n) {
      const gap = Math.min(150, 860 / n);
      this.won.forEach((won, i) => {
        const x = (i - (n - 1) / 2) * gap;
        const line = contentsLines(won, false)[0];
        if (!line) return;
        c.add(addPanel(this, x, top + 150, 128, 150, { top: '#9fc4e8', bottom: '#6f9ccc', radius: 12, border: 3, borderColor: '#ffffff', shadow: false }));
        const icon = line.icon(this, x, top + 128) as Phaser.GameObjects.Image;
        icon.setScale(icon.scaleX * 0.55, icon.scaleY * 0.55);
        c.add(icon);
        const label = this.add.text(x, top + 205, line.text, gameLabel(20)).setOrigin(0.5);
        if (label.width > 120) label.setScale(120 / label.width);
        c.add(label);
      });
    }
    const by = n ? 230 : 130;
    c.add(makeButton(this, -220, by, 380, 96, 'CONTINUE', () => m.close(), { skin: 'lime', size: 34 }));
    c.add(makeButton(this, 220, by, 380, 96, 'EXIT', () => {
      m.close();
      void this.cashOut();
    }, { skin: 'danger', size: 34 }));
  }
}
