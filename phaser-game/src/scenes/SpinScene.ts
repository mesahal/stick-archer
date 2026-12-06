import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { SPIN_PRIZES } from '../economy/data';
import { goTo, untilUtcMidnight } from '../ui/shell';
import { bodyText, CSS, gameLabel, plainLabel } from '../ui/theme';
import { pinToEdge, screenEdges } from '../ui/view';
import { backButton, currencyBar, makeModal, toast } from '../ui/widgets';
import { prizeIcon, prizeLabel, prizePopup } from '../ui/prizes';

const R = 500;
const CX = GAME_W / 2;
const CY = 790;
const SLICE = 360 / SPIN_PRIZES.length;
const BULBS = 30;

/** The centre button as the scene sees it. */
interface SpinButton {
  setReady(ready: boolean, sub: string): void;
}

/**
 * SPIN & WIN (from HOME): one free spin per UTC day (docs/ECONOMY.md §9.6). Nothing buys a spin —
 * the centre button only ever says SPIN / FREE or the time until the next free spin, never a price.
 * The server rolls the prize; the wheel only turns to the slice it sent.
 *
 * Look: a sunburst backdrop, a marquee title, the top half of a lit gold wheel (the lower half
 * hides behind a ribbed base) and a round glowing button. Everything is painted with Graphics.
 */
export class SpinScene extends Phaser.Scene {
  private wheel!: Phaser.GameObjects.Container;
  private spinning = false;
  private bulbs: Phaser.GameObjects.Arc[] = [];
  private chase = 0;

  constructor() {
    super('Spin');
  }

  create() {
    this.spinning = false;
    this.bulbs = [];
    economy.ensureDaily();
    const edge = screenEdges(this);
    this.drawBackdrop();
    this.cameras.main.fadeIn(220, 10, 14, 28);
    this.drawTitle();
    const wallet = currencyBar(this, edge.right - 40, 66, () => goTo(this, 'Shop')).setDepth(40);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => !this.spinning && goTo(this, 'Menu')).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);
    this.input.keyboard?.on('keydown-ESC', () => !this.spinning && goTo(this, 'Menu'));

    // The wheel and its rim show only above the base, so one mask covers both.
    const maskG = this.make.graphics({}, false);
    maskG.fillStyle(0xffffff, 1).fillRect(CX - 1500, CY - 1200, 3000, 1200 + 8);
    const mask = maskG.createGeometryMask();
    this.drawWheel();
    this.wheel.setMask(mask);
    const rim = this.drawRim();
    rim.setMask(mask);
    this.drawBase();
    this.drawPointer();

    const btn = this.drawCentreButton();
    const refresh = () => btn.setReady(economy.spinReady, economy.spinReady ? 'FREE' : untilUtcMidnight());
    refresh();
    this.time.addEvent({ delay: 30_000, loop: true, callback: refresh });
    this.drawPrizeBar();
    // Rim lights: alternate on/off, faster while the wheel turns.
    const blink = () => {
      this.chase++;
      this.bulbs.forEach((b, i) => b.setFillStyle((i + this.chase) % 2 === 0 ? 0xffffff : 0xffc23a, (i + this.chase) % 2 === 0 ? 1 : 0.55));
      this.time.delayedCall(this.spinning ? 90 : 420, blink);
    };
    blink();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => mask.destroy());
    this.btn = btn;
  }

  private btn!: SpinButton;

  /** Red/orange sunburst, turning very slowly, with a warm glow behind the wheel. */
  private drawBackdrop() {
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * 460, GAME_H + 2 * 200, 0x8a1d12).setDepth(-10);
    const rays = this.add.graphics({ x: CX, y: CY }).setDepth(-9);
    const N = 28;
    const L = 2800;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      rays.fillStyle(i % 2 === 0 ? 0xb3281a : 0xd9611f, 1).fillTriangle(0, 0, Math.cos(a0) * L, Math.sin(a0) * L, Math.cos(a1) * L, Math.sin(a1) * L);
    }
    this.tweens.add({ targets: rays, angle: 360, duration: 240_000, repeat: -1 });
    const glow = this.add.graphics().setDepth(-8);
    for (let k = 0; k < 8; k++) glow.fillStyle(0xffb347, 0.05).fillCircle(CX, CY - 80, 900 - k * 85);
    // A darker band at the bottom, like the reference's vignette.
    const v = this.add.graphics().setDepth(-7);
    for (let k = 0; k < 6; k++) v.fillStyle(0x3a0a06, 0.08).fillRect(CX - 1500, GAME_H - 220 + k * 40, 3000, 400);
  }

  /** "SPIN & WIN" in a frame of blinking marquee dots. */
  private drawTitle() {
    const y = 120;
    const w = 760;
    const h = 150;
    this.add.text(CX, y + 4, 'SPIN & WIN', gameLabel(104, CSS.goldTitle)).setOrigin(0.5).setStroke('#7a2a05', 12).setShadow(0, 6, '#3a0a06', 0, true, true).setDepth(3);
    const dots: Phaser.GameObjects.Arc[] = [];
    const step = 38;
    const pts: [number, number][] = [];
    for (let x = -w / 2; x <= w / 2 + 1; x += step) pts.push([x, -h / 2], [x, h / 2]);
    for (let yy = -h / 2 + step; yy < h / 2 - 1; yy += step) pts.push([-w / 2, yy], [w / 2, yy]);
    pts.forEach(([px, py]) => dots.push(this.add.circle(CX + px, y + py, 7, 0xfff3b0).setDepth(3)));
    let t = 0;
    this.time.addEvent({ delay: 380, loop: true, callback: () => {
      t++;
      dots.forEach((d, i) => d.setAlpha((i + t) % 2 === 0 ? 1 : 0.35));
    } });
  }

  /** Static gold rim with its bulbs. */
  private drawRim() {
    const c = this.add.container(CX, CY).setDepth(3);
    const g = this.add.graphics();
    // Rings, not discs: the wedges show through the middle.
    const ring = (inner: number, outer: number, color: number) => g.lineStyle(outer - inner, color, 1).strokeCircle(0, 0, (inner + outer) / 2);
    ring(R - 2, R + 46, 0x6a3208);
    ring(R, R + 40, 0xf2b83a);
    ring(R + 12, R + 36, 0xffe27a);
    ring(R, R + 8, 0xe0a02a);
    g.lineStyle(3, 0xfff3c4, 0.8).strokeCircle(0, 0, R + 38);
    c.add(g);
    for (let k = 0; k < BULBS; k++) {
      const a = (k / BULBS) * Math.PI * 2;
      const x = Math.cos(a) * (R + 18);
      const y = Math.sin(a) * (R + 18);
      c.add(this.add.circle(x, y, 15, 0xffe08a, 0.28));
      const b = this.add.circle(x, y, 9, 0xffffff);
      this.bulbs.push(b);
      c.add(b);
    }
    return c;
  }

  private drawWheel() {
    this.wheel = this.add.container(CX, CY).setDepth(2);
    const g = this.add.graphics();
    SPIN_PRIZES.forEach((_, i) => {
      const a0 = Phaser.Math.DegToRad(-90 + i * SLICE);
      const a1 = Phaser.Math.DegToRad(-90 + (i + 1) * SLICE);
      g.fillStyle(i % 2 === 0 ? 0xe9801a : 0xf8b836, 1).slice(0, 0, R, a0, a1, false).fillPath();
      // A lighter inner half-moon makes each wedge look lit from the centre.
      g.fillStyle(i % 2 === 0 ? 0xf59a2e : 0xffcf62, 0.55).slice(0, 0, R * 0.62, a0, a1, false).fillPath();
      g.lineStyle(5, 0xfff3c4, 1).beginPath().moveTo(0, 0).lineTo(Math.cos(a0) * R, Math.sin(a0) * R).strokePath();
    });
    this.wheel.add(g);
    SPIN_PRIZES.forEach((s, i) => {
      const mid = -90 + (i + 0.5) * SLICE;
      const rad = Phaser.Math.DegToRad(mid);
      // Content sits in a local frame whose -y points out along the wedge.
      const slot = this.add.container(Math.cos(rad) * R * 0.6, Math.sin(rad) * R * 0.6).setAngle(mid + 90);
      slot.add(this.add.circle(0, 8, 78, 0x6a2a05, 0.38));
      slot.add(prizeIcon(this, s.prize, 0, 8, 128));
      const long = s.prize.kind === 'gear' || s.prize.kind === 'chest';
      slot.add(this.add.text(0, -R * 0.27, prizeLabel(s.prize), gameLabel(long ? 30 : 42, '#ffffff')).setOrigin(0.5).setStroke('#8a3a06', 8));
      this.wheel.add(slot);
    });
  }

  /** Ribbed gold base the wheel rises out of, with a centre hub. */
  private drawBase() {
    const g = this.add.graphics().setDepth(4);
    const x0 = CX - R - 70;
    const w = 2 * (R + 70);
    const top = CY - 6;
    g.fillStyle(0x6a3208, 1).fillRoundedRect(x0 - 6, top - 6, w + 12, 156, 30);
    g.fillStyle(0xf2b83a, 1).fillRoundedRect(x0, top, w, 144, 26);
    for (let k = 0; k < 9; k++) {
      g.fillStyle(k % 2 === 0 ? 0xffc94d : 0xeea62a, 1).fillRect(x0 + 14, top + 22 + k * 13, w - 28, 13);
    }
    g.fillStyle(0xfff0b0, 0.7).fillRoundedRect(x0 + 10, top + 4, w - 20, 10, 5);
  }

  private drawPointer() {
    const g = this.add.graphics().setDepth(6);
    const tipY = CY - R + 46;
    const topY = CY - R - 62;
    g.fillStyle(0x3a0a06, 0.35).fillTriangle(CX - 42, topY + 8, CX + 42, topY + 8, CX, tipY + 8);
    g.fillStyle(0x7a3b0a, 1).fillTriangle(CX - 46, topY - 2, CX + 46, topY - 2, CX, tipY + 6);
    g.fillStyle(0xffe27a, 1).fillTriangle(CX - 38, topY + 2, CX + 38, topY + 2, CX, tipY - 4);
    g.fillStyle(0xffffff, 1).fillCircle(CX, topY + 28, 11);
    this.tweens.add({ targets: g, y: 5, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  /** Big round glowing button. Says SPIN with FREE under it, or the countdown when spent. */
  private drawCentreButton(): SpinButton {
    const c = this.add.container(CX, CY + 20).setDepth(8);
    const halo = this.add.graphics();
    for (let k = 0; k < 6; k++) halo.fillStyle(0xfff3a0, 0.09).fillCircle(0, 0, 150 + k * 16);
    const ring = this.add.graphics();
    ring.fillStyle(0x6a3208, 1).fillCircle(0, 0, 124);
    ring.fillStyle(0xffe27a, 1).fillCircle(0, 0, 118);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      ring.fillStyle(0xffffff, 1).fillCircle(Math.cos(a) * 106, Math.sin(a) * 106, 6);
    }
    const face = this.add.graphics();
    face.fillStyle(0xd98a1c, 1).fillCircle(0, 0, 88);
    face.fillStyle(0xffc23a, 1).fillCircle(0, -3, 84);
    face.fillStyle(0xffe58a, 0.7).fillEllipse(0, -34, 120, 46);
    const label = this.add.text(0, -14, 'SPIN', gameLabel(60, '#8a1f0c')).setOrigin(0.5).setStroke('#fff3c4', 6);
    const sub = this.add.text(0, 38, 'FREE', gameLabel(32, '#8a1f0c')).setOrigin(0.5).setStroke('#fff3c4', 5);
    c.add([halo, ring, face, label, sub]);
    const pulse = this.tweens.add({ targets: halo, alpha: { from: 1, to: 0.35 }, scale: { from: 1, to: 1.1 }, duration: 800, yoyo: true, repeat: -1 });
    let enabled = false;
    c.setSize(250, 250).setInteractive(new Phaser.Geom.Circle(125, 125, 120), Phaser.Geom.Circle.Contains);
    c.on('pointerdown', () => enabled && c.setScale(0.94));
    c.on('pointerout', () => c.setScale(1));
    c.on('pointerup', () => {
      c.setScale(1);
      if (enabled) void this.spin();
    });
    return {
      setReady: (ready, text) => {
        enabled = ready;
        sub.setText(text);
        label.setText(ready ? 'SPIN' : 'DONE');
        sub.setFontSize(ready ? 32 : 28);
        face.setAlpha(ready ? 1 : 0.55);
        ring.setAlpha(ready ? 1 : 0.7);
        if (ready) pulse.resume();
        else {
          pulse.pause();
          halo.setAlpha(0.2).setScale(1);
        }
      },
    };
  }

  /** "Win Better Prizes!" bar under the wheel; tap it for the odds. */
  private drawPrizeBar() {
    const y = CY + 215;
    const w = 1040;
    const h = 96;
    const c = this.add.container(CX, y).setDepth(8);
    const g = this.add.graphics();
    g.fillStyle(0x7a2a05, 1).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, 18);
    g.fillStyle(0xf0902a, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    g.fillStyle(0xffb04a, 1).fillRoundedRect(-w / 2 + 6, -h / 2 + 6, w - 12, h / 2 - 6, 12);
    const t = this.add.text(-24, 0, 'Win Better Prizes!', gameLabel(54, '#ffffff')).setOrigin(0.5).setStroke('#8a3a06', 8);
    const qx = t.x + t.width / 2 + 44;
    const q = this.add.graphics();
    q.lineStyle(5, 0xffffff, 1).strokeCircle(qx, 0, 24);
    const qm = this.add.text(qx, 1, '?', gameLabel(34, '#ffffff')).setOrigin(0.5);
    c.add([g, t, q, qm]);
    c.setSize(w, h).setInteractive({ useHandCursor: true }).on('pointerup', () => this.showOdds());
  }

  private async spin() {
    if (this.spinning) return;
    this.spinning = true;
    this.btn.setReady(false, '...');
    Sfx.click();
    const r = await economy.spin();
    if (!this.sys.isActive()) return;
    if (!r.ok) {
      this.spinning = false;
      this.btn.setReady(economy.spinReady, economy.spinReady ? 'FREE' : untilUtcMidnight());
      toast(this, r.reason, CSS.danger);
      return;
    }
    // Land the chosen slice's centre under the pointer, a little off-centre so it looks natural.
    const jitter = (Math.random() - 0.5) * SLICE * 0.6;
    const target = 360 * 5 - (r.slice + 0.5) * SLICE + jitter;
    // A tick each time a slice boundary passes the pointer; the pitch rises as the wheel slows.
    let lastSlice = 0;
    let lastTick = 0;
    this.tweens.add({
      targets: this.wheel,
      angle: { from: 0, to: target },
      duration: 5600,
      // Friction-like: fast at the start, then a long, even slow-down into the final slice (Cubic.Out dropped off a cliff).
      ease: (t: number) => 1 - Math.pow(1 - t, 2.6),
      onUpdate: (tw) => {
        const n = Math.floor(Phaser.Math.RadToDeg(this.wheel.rotation) / SLICE);
        if (n > lastSlice && this.time.now - lastTick > 45) {
          Sfx.tick(tw.progress);
          lastTick = this.time.now;
        }
        lastSlice = n;
      },
      onComplete: () => {
        Sfx.victory();
        prizePopup(this, 'YOU WON!', [{ contents: r.contents, chest: r.chest !== null }], () => this.scene.restart());
        this.spinning = false;
      },
    });
  }

  private showOdds() {
    const m = makeModal(this, 900, 760, 'SPIN ODDS');
    const c = m.content;
    SPIN_PRIZES.forEach((s, i) => {
      const y = -260 + i * 58;
      c.add(prizeIcon(this, s.prize, -320, y, 46));
      c.add(this.add.text(-270, y, prizeLabel(s.prize), plainLabel(26)).setOrigin(0, 0.5));
      c.add(this.add.text(320, y, `${s.weight}%`, gameLabel(28, CSS.gold)).setOrigin(1, 0.5));
    });
    c.add(this.add.text(0, 300, 'Free once a day. Spins are never sold.', bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
  }
}
