import Phaser from 'phaser';
import { ARROW, GAME_H, GAME_W, PPU } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { DAY_MS } from '../economy/economy';
import { DailyPrize, SMASH, TOURS } from '../economy/data';
import { Archer } from '../game/archer';
import { ArenaLayout, generateArena } from '../game/arena';
import { Env, envFor, envForArrow, firstSolid, step, tracePath, velocityFor, speedForCharge } from '../game/ballistics';
import { SMASH_CARD_RADIUS, SmashCardSpec, smashCardPos, smashCards } from '../game/smashCards';
import { TIMING_COLOR, timingLabel } from '../game/timing';
import { profile, settings } from '../state/save';
import { arrowSprite } from '../ui/gear';
import { goTo } from '../ui/shell';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { makeButton, makeIconButton, makeModal, toast } from '../ui/widgets';
import { prizeIcon, prizeLabel, prizePopup } from '../ui/prizes';
import { segmentCircle, sx, sy, Vec, view } from '../util/math';

interface Shot {
  pos: Vec;
  vel: Vec;
  age: number;
  done: boolean;
  sprite: Phaser.GameObjects.Image;
}

const CARD_W = 0.95 * PPU;
const CARD_H = 1.3 * PPU;

/**
 * DAILY TARGET SMASH (from HOME, ECONOMY.md §9.7): once a day, 10 arrows at 4 drifting "?" cards.
 * The server fixes the 4 prizes when the run starts and pays only the cards reported hit. The
 * player's equipped bow and arrow apply; nothing is used up.
 */
export class SmashScene extends Phaser.Scene {
  private archer!: Archer;
  private layout!: ArenaLayout;
  private env!: Env;
  private cards: SmashCardSpec[] = [];
  private cardObjs: Phaser.GameObjects.Container[] = [];
  private hit = new Set<number>();
  private prizes: DailyPrize[] = [];
  private shots: Shot[] = [];
  private arrowsLeft: number = SMASH.arrows;
  private t = 0;
  private startedAt = 0;
  private live = false;
  private ending = false;
  private hud!: Phaser.GameObjects.Text;
  private preview!: Phaser.GameObjects.Graphics;

  constructor() {
    super('Smash');
  }

  create() {
    view.mirror = false;
    this.hit = new Set();
    this.shots = [];
    this.cardObjs = [];
    this.arrowsLeft = SMASH.arrows;
    this.t = 0;
    this.live = false;
    this.ending = false;

    const day = Math.floor(Date.now() / DAY_MS);
    const seed = (day * 2654435761) >>> 0;
    this.layout = generateArena(seed, TOURS[Math.min(economy.tourIndex, TOURS.length - 1)].bg);
    this.env = envFor(this.layout);
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, this.layout.background), 1.02);
    this.buildArena();
    this.cards = smashCards(seed, this.layout.solids);

    this.archer = new Archer(this, 0, profile.character, economy.archer(profile.character)?.level ?? 1, economy.gear);
    this.archer.placeAt({ x: this.layout.platforms[0].x, y: this.layout.surfaces[0] });
    this.preview = this.add.graphics().setDepth(24);

    const edge = screenEdges(this);
    const title = this.add.text(GAME_W / 2, 70, 'TARGET SMASH', gameLabel(64, CSS.goldTitle)).setOrigin(0.5).setDepth(50);
    this.hud = this.add.text(GAME_W / 2, 132, '', gameLabel(32)).setOrigin(0.5).setDepth(50);
    const wind = this.layout.wind;
    const windTxt = this.add
      .text(edge.right - 60, 70, wind === 0 ? 'NO WIND' : `WIND ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(1)}`, gameLabel(30))
      .setOrigin(1, 0.5)
      .setDepth(50);
    const exit = makeIconButton(this, edge.left + 70, 70, 'close', 84, () => this.leave()).setDepth(50);
    pinToEdge(this, 'top', title, this.hud, windTxt, exit);
    pinToEdge(this, 'right', windTxt);
    pinToEdge(this, 'left', exit);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || p.worldY < 170) return;
      this.press();
    });
    this.input.on('pointerup', () => this.releaseShot());
    this.input.keyboard?.on('keydown-SPACE', () => this.press());
    this.input.keyboard?.on('keyup-SPACE', () => this.releaseShot());
    this.input.keyboard?.on('keydown-ESC', () => this.leave());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => Sfx.cancelDraw());

    void this.begin();
  }

  /** Ask the server for today's run (fixes the 4 prizes), then go live. */
  private async begin() {
    const state = economy.smashState;
    if (state === 'done') return this.closed('You played today’s Target Smash. Come back tomorrow!');
    if (state === 'started') {
      // A run that was left (app closed, crash) counts as played: close it so it can't be retried.
      await economy.claimSmash([]);
      return this.closed('Today’s run ended early. Come back tomorrow!');
    }
    const r = await economy.startSmash();
    if (!this.sys.isActive()) return;
    if (!r.ok) return this.closed(r.reason);
    this.prizes = r.prizes;
    this.startedAt = Date.now();
    this.drawCards();
    this.live = true;
    this.updateHud();
    const t = this.add.text(GAME_W / 2, GAME_H * 0.42, 'HIT THE CARDS!', gameLabel(90)).setOrigin(0.5).setDepth(60);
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

  private drawCards() {
    this.cards.forEach((c, i) => {
      const p = smashCardPos(c, 0);
      const o = this.add.container(sx(p.x), sy(p.y)).setDepth(22);
      const g = this.add.graphics();
      g.fillStyle(0x6a2fc4, 1).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
      g.fillStyle(0xb878ff, 1).fillRoundedRect(-CARD_W / 2 + 6, -CARD_H / 2 + 6, CARD_W - 12, CARD_H / 2, 10);
      g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
      o.add([g, this.add.text(0, 0, '?', gameLabel(64)).setOrigin(0.5)]);
      this.tweens.add({ targets: o, angle: { from: -4, to: 4 }, duration: 1400 + i * 200, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      this.cardObjs.push(o);
    });
  }

  private updateHud() {
    this.hud.setText(`ARROWS ${this.arrowsLeft}   ·   CARDS ${this.hit.size}/${SMASH.cards}`);
  }

  private press() {
    if (!this.live || this.ending || this.arrowsLeft <= 0) return;
    if (this.archer.beginCharge()) Sfx.startDraw(this.archer.drawTime);
  }

  private releaseShot() {
    if (!this.archer.charging) return;
    if (!this.live || this.ending || this.arrowsLeft <= 0) {
      this.archer.cancelCharge();
      Sfx.cancelDraw();
      return;
    }
    const shot = this.archer.release();
    if (!shot) return;
    this.arrowsLeft--;
    this.updateHud();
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
    this.cards.forEach((c, i) => {
      if (this.hit.has(i)) return;
      const p = smashCardPos(c, this.t);
      this.cardObjs[i]?.setPosition(sx(p.x), sy(p.y));
    });
    for (const s of this.shots) {
      if (s.done) continue;
      s.age += dt;
      const prev = { ...s.pos };
      step(s.pos, s.vel, env, dt);
      let best = Infinity;
      let card = -1;
      this.cards.forEach((c, i) => {
        if (this.hit.has(i)) return;
        const t = segmentCircle(prev, s.pos, smashCardPos(c, this.t), SMASH_CARD_RADIUS);
        if (t >= 0 && t < best) {
          best = t;
          card = i;
        }
      });
      const ts = firstSolid(prev, s.pos, this.layout.solids);
      if (card >= 0 && (ts < 0 || best <= ts)) {
        s.done = true;
        s.sprite.destroy();
        this.flip(card);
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
    const flying = this.shots.some((s) => !s.done);
    if (!this.ending && (this.hit.size === SMASH.cards || (this.arrowsLeft === 0 && !flying && !this.archer.charging))) void this.finish();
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

  /** A card is hit: it flips to show its prize. */
  private flip(i: number) {
    this.hit.add(i);
    this.updateHud();
    Sfx.point();
    const o = this.cardObjs[i];
    this.tweens.killTweensOf(o);
    this.tweens.add({
      targets: o,
      scaleX: 0,
      angle: 0,
      duration: 140,
      onComplete: () => {
        o.removeAll(true);
        const g = this.add.graphics();
        g.fillStyle(0xffd75e, 1).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
        g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
        const p = this.prizes[i];
        o.add([g, prizeIcon(this, p, 0, -12, CARD_W * 0.6), this.add.text(0, CARD_H / 2 - 22, prizeLabel(p), gameLabel(16, '#7a3b0a')).setOrigin(0.5)]);
        this.tweens.add({ targets: o, scaleX: 1.15, scaleY: 1.15, duration: 180, ease: 'Back.Out' });
      },
    });
  }

  /** Report the hits once at least SMASH.minMs has passed since the start (the server's floor). */
  private async finish() {
    this.ending = true;
    const wait = Math.max(0, SMASH.minMs + 800 - (Date.now() - this.startedAt));
    if (wait > 0) {
      const note = this.add.text(GAME_W / 2, GAME_H * 0.86, 'Counting your cards…', gameLabel(34)).setOrigin(0.5).setDepth(60);
      await new Promise((res) => setTimeout(res, wait));
      note.destroy();
    }
    if (!this.sys.isActive()) return;
    const hits = [...this.hit].sort();
    const r = await economy.claimSmash(hits);
    if (!this.sys.isActive()) return;
    // Show every card face up; missed ones greyed.
    this.cards.forEach((_, i) => {
      if (this.hit.has(i)) return;
      const o = this.cardObjs[i];
      if (!o) return;
      o.removeAll(true);
      const g = this.add.graphics();
      g.fillStyle(0x555b6e, 1).fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
      o.add([g, prizeIcon(this, this.prizes[i], 0, -12, CARD_W * 0.6).setAlpha(0.5), this.add.text(0, CARD_H / 2 - 22, prizeLabel(this.prizes[i]), gameLabel(16, CSS.tertiary)).setOrigin(0.5)]);
    });
    if (!r.ok) {
      toast(this, r.reason, CSS.danger);
      this.time.delayedCall(1500, () => goTo(this, 'Menu'));
      return;
    }
    Sfx.victory();
    this.time.delayedCall(900, () =>
      prizePopup(this, hits.length ? `${hits.length} OF ${SMASH.cards} CARDS!` : 'NO CARDS HIT', r.contents.map((contents) => ({ contents })), () => goTo(this, 'Menu')),
    );
  }

  private leave() {
    if (this.ending) return;
    if (!this.live) return goTo(this, 'Menu');
    const m = makeModal(this, 900, 420, 'LEAVE?');
    m.content.add(this.add.text(0, -40, 'Leaving ends today’s run. Cards hit so far are still paid.', { ...bodyText(26, CSS.white, 800), align: 'center', wordWrap: { width: 760 } }).setOrigin(0.5));
    m.content.add(makeButton(this, -170, 110, 300, 84, 'STAY', () => m.close(), { skin: 'primary', size: 30 }));
    m.content.add(makeButton(this, 170, 110, 300, 84, 'LEAVE', () => {
      m.close();
      this.arrowsLeft = 0;
      this.shots.forEach((s) => (s.done = true));
      void this.finish();
    }, { skin: 'danger', size: 30 }));
  }
}
