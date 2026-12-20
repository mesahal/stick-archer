import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { TourDef } from '../economy/data';
import { liveMatchCoins, liveTours } from '../economy/tunables';
import { profile } from '../state/save';
import { goTo } from '../ui/shell';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { addPanel, tourArtTexture } from '../ui/paint';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { backButton, currencyBar, makeButton, toast } from '../ui/widgets';

/** Card colours per tour (panel top / bottom / dark inset). */
const TOUR_COLORS: Record<TourDef['bg'], { top: string; bottom: string; inset: number }> = {
  arena_forest: { top: '#3fae5a', bottom: '#1f7a3c', inset: 0x0f4a22 },
  arena_canyon: { top: '#f0913a', bottom: '#c25a1c', inset: 0x7a3110 },
  arena_fortress: { top: '#5b7fc4', bottom: '#33508f', inset: 0x1c2f5c },
  arena_duel: { top: '#a05ad6', bottom: '#6a2f9e', inset: 0x3c1660 },
  arena_frozen: { top: '#6ec6e8', bottom: '#2f7fa8', inset: 0x143f5c },
  arena_ruins: { top: '#e3b95c', bottom: '#a8782a', inset: 0x5c3d10 },
  arena_volcano: { top: '#e5533a', bottom: '#9c2a1c', inset: 0x4f130c },
  arena_sky: { top: '#7f9bff', bottom: '#4a5fc4', inset: 0x1f2a6b },
};

const CARD_W = 560;
const CARD_H = 800;
const CARD_Y = 560;
/** Distance between card centres; side cards peek in from the edges. */
const SPACING = 620;
const SIDE_SCALE = 0.85;
/** Pointer travel (world px) before a press counts as a swipe rather than a tap. */
const DRAG_SLOP = 12;

/**
 * Tour picker, opened from HOME's PLAY: one card per tour (arena, coin reward, level lock).
 * Swipe, tap a side card or use the arrows; PLAY on the centred card starts matchmaking there.
 */
export class ToursScene extends Phaser.Scene {
  private cards: Phaser.GameObjects.Container[] = [];
  /** Carousel position in cards (0 = first card centred); fractional while dragging. */
  private pos = 0;
  private dragging = false;
  private dragged = false;
  private dragStartX = 0;
  private dragStartPos = 0;
  private snapTween: Phaser.Tweens.Tween | null = null;

  constructor() {
    super('Tours');
  }

  create() {
    this.cards = [];
    this.pos = economy.tourIndex;
    this.dragging = false;
    this.dragged = false;
    this.snapTween = null;

    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
    this.cameras.main.fadeIn(220, 10, 14, 28);
    const edge = screenEdges(this);
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'CHOOSE A TOUR', gameLabel(72, CSS.goldTitle)).setOrigin(0.5).setDepth(40));
    const wallet = currencyBar(this, edge.right - 40, 66, () => goTo(this, 'Shop')).setDepth(40);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => this.toMenu()).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);

    const unlocked = economy.unlockedTours();
    liveTours().forEach((t, i) => this.cards.push(this.buildCard(t, i, i < unlocked)));

    const arrow = (dir: -1 | 1) => {
      const a = this.add
        .text(GAME_W / 2 + dir * (CARD_W / 2 + 70), CARD_Y, dir < 0 ? '◀' : '▶', gameLabel(64))
        .setOrigin(0.5)
        .setDepth(30)
        .setInteractive({ useHandCursor: true });
      a.on('pointerup', () => this.snapTo(Math.round(this.pos) + dir));
      return a;
    };
    const left = arrow(-1);
    const right = arrow(1);
    const showArrows = () => {
      left.setVisible(Math.round(this.pos) > 0);
      right.setVisible(Math.round(this.pos) < liveTours().length - 1);
    };
    this.events.on(Phaser.Scenes.Events.UPDATE, showArrows);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.dragging = true;
      this.dragged = false;
      this.dragStartX = p.worldX;
      this.dragStartPos = this.pos;
      this.snapTween?.stop();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const dx = p.worldX - this.dragStartX;
      if (Math.abs(dx) > DRAG_SLOP) this.dragged = true;
      if (this.dragged) this.setPos(Phaser.Math.Clamp(this.dragStartPos - dx / SPACING, -0.35, liveTours().length - 0.65));
    });
    this.input.on('pointerup', () => {
      if (!this.dragging) return;
      this.dragging = false;
      if (this.dragged) this.snapTo(Math.round(this.pos));
    });

    this.setPos(this.pos);
  }

  /** Android back / the back button. */
  toMenu() {
    goTo(this, 'Menu');
  }

  private buildCard(t: TourDef, i: number, open: boolean) {
    const c = this.add.container(0, CARD_Y);
    const col = TOUR_COLORS[t.bg];
    const top = -CARD_H / 2;
    c.add(addPanel(this, 0, 0, CARD_W, CARD_H, { top: col.top, bottom: col.bottom, radius: 30, border: 5, borderColor: '#ffffff', gloss: true }));

    // Arena picture with the name over its lower edge.
    const artH = 300;
    const artY = top + 20 + artH / 2;
    c.add(this.add.image(0, artY, tourArtTexture(this, t.bg, CARD_W - 40, artH, !open)));
    c.add(this.add.text(0, artY + artH / 2 - 52, t.name, gameLabel(58)).setOrigin(0.5));
    if (!open) c.add(this.add.image(0, artY - 30, 'lock').fitSize(96));

    // "TOUR n" band
    const bandY = artY + artH / 2 + 40;
    c.add(this.add.rectangle(0, bandY, 260, 56, col.inset, 1).setStrokeStyle(3, 0xffffff, 0.5));
    c.add(this.add.text(0, bandY, `TOUR ${i + 1}`, gameLabel(32)).setOrigin(0.5));

    // Win reward (what a won online / bot match pays here, ECONOMY.md §6)
    const boxY = bandY + 130;
    c.add(this.add.rectangle(0, boxY, CARD_W - 60, 170, col.inset, 0.55));
    c.add(this.add.text(0, boxY - 48, 'WIN REWARD', bodyText(26, CSS.white, 800)).setOrigin(0.5));
    const amount = this.add.text(0, boxY + 22, liveMatchCoins(t.matchMult, true).toLocaleString('en-US'), gameLabel(72)).setOrigin(0.5);
    const coin = this.add.image(0, boxY + 22, 'coin').fitSize(64);
    const total = amount.width + 16 + 64;
    amount.setX(-total / 2 + amount.width / 2);
    coin.setX(total / 2 - 32);
    c.add([amount, coin]);

    // Multiplier row
    const rowY = boxY + 140;
    c.add(this.add.rectangle(0, rowY, CARD_W - 60, 70, col.inset, 0.55));
    c.add(this.add.text(-(CARD_W - 60) / 2 + 24, rowY, 'Coins', bodyText(26, CSS.white, 800)).setOrigin(0, 0.5));
    c.add(this.add.text((CARD_W - 60) / 2 - 24, rowY, `×${t.mult.toFixed(2)}`, gameLabel(32)).setOrigin(1, 0.5));

    // PLAY (open) or the level it opens at.
    const btnY = CARD_H / 2 - 70;
    const btn = makeButton(this, 0, btnY, CARD_W - 120, 100, open ? 'PLAY' : `LEVEL ${t.level}`, () => this.pressPlay(i, open, t), {
      skin: 'lime',
      size: 44,
      icon: open ? 'play' : 'lock',
    });
    if (!open) {
      // Greyed, and its taps fall through to the card, which says when the tour opens.
      btn.setEnabled(false);
      (btn.list[0] as Phaser.GameObjects.Image).disableInteractive();
    }
    c.add(btn);

    // Tapping a side card brings it to the middle; tapping a locked centred card explains the lock.
    const hit = this.add.rectangle(0, 0, CARD_W, CARD_H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (this.dragged) return;
      if (Math.round(this.pos) !== i) this.snapTo(i);
      else if (!open) this.pressPlay(i, open, t);
    });
    // Behind the button, so the button keeps its own taps.
    c.addAt(hit, 1);
    return c;
  }

  private pressPlay(i: number, open: boolean, t: TourDef) {
    if (this.dragged) return;
    if (Math.round(this.pos) !== i) {
      this.snapTo(i);
      return;
    }
    if (!open) {
      toast(this, `${t.name} opens at level ${t.level} — you're level ${profile.level}`);
      return;
    }
    economy.selectTour(i);
    goTo(this, 'Matchmaking');
  }

  private snapTo(i: number) {
    const to = Phaser.Math.Clamp(i, 0, liveTours().length - 1);
    if (to !== Math.round(this.pos)) Sfx.click();
    this.snapTween?.stop();
    const proxy = { p: this.pos };
    this.snapTween = this.tweens.add({ targets: proxy, p: to, duration: 220, ease: 'Cubic.Out', onUpdate: () => this.setPos(proxy.p) });
  }

  /** Lays the cards out for a carousel position: the centred one full size, the others smaller. */
  private setPos(p: number) {
    this.pos = p;
    this.cards.forEach((c, i) => {
      const d = i - p;
      const k = Math.min(1, Math.abs(d));
      c.setX(GAME_W / 2 + d * SPACING).setScale(1 - (1 - SIDE_SCALE) * k).setAlpha(1 - 0.25 * k);
      c.setDepth(10 - Math.abs(d));
    });
  }
}
