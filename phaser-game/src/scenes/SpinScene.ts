import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { SPIN_PRIZES } from '../economy/data';
import { goTo, untilUtcMidnight } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { backButton, currencyBar, makeButton, makeModal, toast } from '../ui/widgets';
import { prizeIcon, prizeLabel, prizePopup } from '../ui/prizes';

const R = 330;
const CX = GAME_W / 2;
const CY = 560;
const SLICE = 360 / SPIN_PRIZES.length;

/**
 * SPIN & WIN (from HOME): one free spin per UTC day (docs/ECONOMY.md §9.6). Nothing buys a spin.
 * The server rolls the prize; the wheel only turns to the slice it sent.
 */
export class SpinScene extends Phaser.Scene {
  private wheel!: Phaser.GameObjects.Container;
  private spinning = false;

  constructor() {
    super('Spin');
  }

  create() {
    this.spinning = false;
    economy.ensureDaily();
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
    this.cameras.main.fadeIn(220, 10, 14, 28);
    const edge = screenEdges(this);
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'SPIN & WIN', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const wallet = currencyBar(this, edge.right - 40, 66, () => goTo(this, 'Shop')).setDepth(40);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => !this.spinning && goTo(this, 'Menu')).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);
    this.input.keyboard?.on('keydown-ESC', () => !this.spinning && goTo(this, 'Menu'));

    this.drawWheel();
    // Pointer at the top, pointing down into the wheel.
    const ptr = this.add.graphics().setDepth(5);
    ptr.fillStyle(0xffffff, 1).fillTriangle(CX - 34, CY - R - 46, CX + 34, CY - R - 46, CX, CY - R + 14);
    ptr.lineStyle(5, COLORS.ink, 1).strokeTriangle(CX - 34, CY - R - 46, CX + 34, CY - R - 46, CX, CY - R + 14);

    const ready = economy.spinReady;
    const btn = makeButton(this, CX, CY, 170, 170, ready ? 'SPIN' : 'DONE', () => this.spin(btn), { skin: 'gold', size: 44, shine: ready }).setDepth(6);
    btn.setEnabled(ready);
    const note = this.add.text(CX, CY + R + 70, '', gameLabel(30, CSS.white)).setOrigin(0.5);
    const tick = () => note.setText(economy.spinReady ? 'One free spin every day' : `Next free spin in ${untilUtcMidnight()}`);
    tick();
    this.time.addEvent({ delay: 30_000, loop: true, callback: tick });
    const odds = this.add.text(CX + R + 150, CY + R + 70, 'ODDS ?', { ...plainLabel(34, CSS.white), stroke: CSS.ink, strokeThickness: 5 }).setOrigin(0.5);
    odds.setInteractive(new Phaser.Geom.Rectangle(-30, -24, odds.width + 60, odds.height + 48), Phaser.Geom.Rectangle.Contains).on('pointerup', () => this.showOdds());
  }

  private drawWheel() {
    this.wheel = this.add.container(CX, CY).setDepth(2);
    const g = this.add.graphics();
    g.fillStyle(0x7a3b0a, 1).fillCircle(0, 0, R + 26);
    g.fillStyle(0xffd34d, 1).fillCircle(0, 0, R + 16);
    SPIN_PRIZES.forEach((_, i) => {
      const a0 = Phaser.Math.DegToRad(-90 + i * SLICE);
      const a1 = Phaser.Math.DegToRad(-90 + (i + 1) * SLICE);
      g.fillStyle(i % 2 === 0 ? 0xffb02e : 0xffd75e, 1).slice(0, 0, R, a0, a1, false).fillPath();
      g.lineStyle(4, 0xfff3c4, 1).beginPath().moveTo(0, 0).lineTo(Math.cos(a0) * R, Math.sin(a0) * R).strokePath();
    });
    this.wheel.add(g);
    // Bulbs on the rim.
    for (let k = 0; k < 27; k++) {
      const a = (k / 27) * Math.PI * 2;
      this.wheel.add(this.add.circle(Math.cos(a) * (R + 13), Math.sin(a) * (R + 13), 6, 0xffffff));
    }
    SPIN_PRIZES.forEach((s, i) => {
      const mid = -90 + (i + 0.5) * SLICE;
      const rad = Phaser.Math.DegToRad(mid);
      const slot = this.add.container(Math.cos(rad) * R * 0.7, Math.sin(rad) * R * 0.7).setAngle(mid + 90);
      slot.add(prizeIcon(this, s.prize, 0, 30, 70));
      slot.add(this.add.text(0, -34, prizeLabel(s.prize), gameLabel(s.prize.kind === 'gear' || s.prize.kind === 'chest' ? 22 : 28, '#7a3b0a')).setOrigin(0.5).setStroke('#ffffff', 4));
      this.wheel.add(slot);
    });
  }

  private async spin(btn: ReturnType<typeof makeButton>) {
    if (this.spinning) return;
    this.spinning = true;
    btn.setEnabled(false);
    Sfx.click();
    const r = await economy.spin();
    if (!this.sys.isActive()) return;
    if (!r.ok) {
      this.spinning = false;
      toast(this, r.reason, CSS.danger);
      return;
    }
    // Land the chosen slice's centre under the pointer, a little off-centre so it looks natural.
    const jitter = (Math.random() - 0.5) * SLICE * 0.6;
    const target = 360 * 6 - (r.slice + 0.5) * SLICE + jitter;
    this.tweens.add({
      targets: this.wheel,
      angle: { from: 0, to: target },
      duration: 4200,
      ease: 'Cubic.Out',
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
