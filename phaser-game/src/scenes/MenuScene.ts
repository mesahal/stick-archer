import Phaser from 'phaser';
import { Difficulty, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ARCHERS, CHEST_SLOTS, RARITY_STYLE, TOURS } from '../economy/data';
import { formatPower, powerOf } from '../economy/stats';
import { commitProfile, hasClaimableChest, profile } from '../state/save';
import { drawChestSlot, showOdds } from '../ui/chests';
import { openDailyRewards } from '../ui/modals';
import { buildShell, goTo } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, PANEL, plainLabel } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { screenEdges } from '../ui/view';
import { makeButton, toast } from '../ui/widgets';
import type { GameSceneData } from './GameScene';

let dailyShownThisSession = false;

/** HOME: your archer, the tour, play buttons and the chest bar (docs/ECONOMY.md). */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    economy.ensureDaily();
    buildShell(this, 'Menu');

    const edge = screenEdges(this);
    const daily = makeButton(this, edge.right - 200, 156, 300, 72, 'FREE COINS', () => openDailyRewards(this), { skin: 'gold', size: 28, icon: 'chest_hourly' });
    if (hasClaimableChest()) {
      const dot = this.add.circle(daily.x + 136, daily.y - 30, 14, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 500, yoyo: true, repeat: -1 });
    }
    this.add.text(GAME_W / 2, 92, 'STICK ARCHER', gameLabel(92, CSS.goldTitle)).setOrigin(0.5);

    this.drawHero();
    this.drawPlayCard();
    this.drawChests();

    this.input.keyboard?.on('keydown-ENTER', () => this.playOnline());

    if (this.registry.get('abandonedLoss')) {
      this.registry.set('abandonedLoss', false);
      this.time.delayedCall(600, () => toast(this, 'Your last online match was left unfinished — counted as a loss'));
    }
    if (!dailyShownThisSession && hasClaimableChest()) {
      dailyShownThisSession = true;
      this.time.delayedCall(450, () => openDailyRewards(this));
    }
  }

  // ── your archer ─────────────────────────────────────────────────────────
  private drawHero() {
    const id = profile.character;
    const def = ARCHERS[id];
    const a = economy.archer(id);
    const x = 470;
    const glow = this.add.image(x, 520, 'glow').setDisplaySize(520, 520).setAlpha(0.35).setTint(0x9fd0ff);
    this.tweens.add({ targets: glow, alpha: 0.5, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add.ellipse(x, 712, 280, 36, 0x000000, 0.35);
    const hero = this.add.image(x, 716, `${def.art}_idle`).setOrigin(0.52, 0.9375).setScale(1.12);
    if (def.tint !== null) hero.setTint(def.tint);
    this.tweens.add({ targets: hero, scaleY: 1.135, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const rs = RARITY_STYLE[def.rarity];
    this.add.text(x, 750, def.name, gameLabel(40)).setOrigin(0.5);
    this.add.text(x, 792, `${rs.label}  ·  LV ${a.level}  ·  POWER ${formatPower(powerOf(id, a.level))}`, bodyText(22, rs.css, 800)).setOrigin(0.5);
    const hit = this.add.rectangle(x, 520, 300, 420, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => goTo(this, 'Archers'));
  }

  // ── tour + play ─────────────────────────────────────────────────────────
  private drawPlayCard() {
    const cx = 1330;
    addPanel(this, cx, 470, 820, 560, PANEL);
    addPanel(this, cx, 262, 520, 76, { top: '#ffd24a', bottom: '#e0951a', radius: 20, border: 3, borderColor: '#ffffff', shadow: false });

    // Tour picker
    const unlocked = economy.unlockedTours();
    const t = economy.tour;
    const idx = economy.tourIndex;
    this.add.text(cx, 260, t.name.toUpperCase(), gameLabel(44)).setOrigin(0.5);
    this.add.text(cx, 330, `TOUR ${idx + 1} OF ${TOURS.length}  ·  ×${t.mult.toFixed(2)} COINS`, gameLabel(24, CSS.white)).setOrigin(0.5);
    const arrow = (dx: number, to: number) => {
      const on = to >= 0 && to < unlocked;
      const btn = this.add.text(cx + dx, 262, dx < 0 ? '◀' : '▶', gameLabel(56, on ? CSS.white : 'rgba(255,255,255,0.25)')).setOrigin(0.5);
      if (on)
        btn.setInteractive({ useHandCursor: true }).on('pointerup', () => {
          Sfx.click();
          economy.selectTour(to);
          this.scene.restart();
        });
      else if (to >= unlocked && to < TOURS.length) {
        btn.setInteractive({ useHandCursor: true }).on('pointerup', () => toast(this, `${TOURS[to].name} unlocks at level ${TOURS[to].level}`));
      }
    };
    arrow(-300, idx - 1);
    arrow(300, idx + 1);

    makeButton(this, cx, 460, 640, 124, 'PLAY ONLINE', () => this.playOnline(), { skin: 'lime', size: 56, icon: 'play' });

    // Practice (half coins, no chests — ECONOMY.md §7)
    this.add.text(cx - 320, 572, 'PRACTICE', gameLabel(26, CSS.gold)).setOrigin(0, 0.5);
    this.add.text(cx + 320, 572, 'half coins · no chests', bodyText(18, CSS.tertiary, 800)).setOrigin(1, 0.5);
    const ids: Difficulty[] = ['easy', 'normal', 'hard'];
    ids.forEach((d, i) => {
      const x = cx - 213 + i * 213;
      makeButton(this, x, 636, 200, 76, d.toUpperCase(), () => this.practice(d), { skin: d === profile.difficulty ? 'gold' : 'primary', size: 28 });
    });
  }

  // ── chests ──────────────────────────────────────────────────────────────
  private drawChests() {
    const y = 880;
    const gap = 330;
    const x0 = GAME_W / 2 - ((CHEST_SLOTS - 1) * gap) / 2;
    for (let i = 0; i < CHEST_SLOTS; i++) drawChestSlot(this, x0 + i * gap, y, i, () => this.scene.restart());
    const odds = this.add.text(screenEdges(this).right - 70, y + 52, 'odds', plainLabel(22, CSS.tertiary)).setOrigin(0.5);
    odds.setInteractive({ useHandCursor: true }).on('pointerup', () => showOdds(this));
  }

  private playOnline() {
    goTo(this, 'Matchmaking');
  }

  private practice(d: Difficulty) {
    profile.difficulty = d;
    commitProfile();
    const data: GameSceneData = { mode: 'cpu', difficulty: d, character: profile.character, tour: economy.tourIndex };
    goTo(this, 'Game', data);
  }
}
