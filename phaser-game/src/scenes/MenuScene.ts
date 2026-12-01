import Phaser from 'phaser';
import { Difficulty, GAME_W } from '../config';
import { economy } from '../economy';
import { ARCHERS, CHEST_SLOTS } from '../economy/data';
import { commitProfile, hasClaimableChest, profile } from '../state/save';
import { drawChestSlot, showOdds, SLOT_H, SLOT_W } from '../ui/chests';
import { openDailyRewards } from '../ui/modals';
import { coinStackTexture } from '../ui/paint';
import { buildShell, goTo } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { pinToEdge, screenEdges } from '../ui/view';
import { makeButton, makeModal, toast } from '../ui/widgets';
import type { GameSceneData } from './GameScene';

let dailyShownThisSession = false;

/** HOME: your archer behind PLAY (→ tour picker), Practice and Challenges under the profile tile, and the chest bar (docs/ECONOMY.md). */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    economy.ensureDaily();
    buildShell(this, 'Menu');

    const edge = screenEdges(this);
    const daily = makeButton(this, edge.right - 200, 156, 300, 72, 'FREE COINS', () => openDailyRewards(this), { skin: 'gold', size: 28, icon: coinStackTexture(this), iconScale: 1.45, shine: true });
    pinToEdge(this, 'right', daily);
    pinToEdge(this, 'top', daily);
    if (hasClaimableChest()) {
      const dot = this.add.circle(daily.x + 136, daily.y - 30, 14, COLORS.danger).setStrokeStyle(3, 0xffffff);
      this.tweens.add({ targets: dot, scale: 1.25, duration: 500, yoyo: true, repeat: -1 });
      pinToEdge(this, 'right', dot);
      pinToEdge(this, 'top', dot);
    }
    // The title sits in the header row, so it moves up with it on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'STICK ARCHER', gameLabel(92, CSS.goldTitle)).setOrigin(0.5));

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

  // ── your archer, big and standing on the arena floor, behind PLAY ─────────
  private drawHero() {
    const def = ARCHERS[profile.character];
    const x = GAME_W / 2;
    // Feet sit on the floor below the horizon; PLAY (drawn after) covers the legs.
    const feet = 860;
    const scale = 1.45;
    const glow = this.add.image(x, feet - 330, 'glow').setDisplaySize(820, 820).setAlpha(0.35).setTint(0x9fd0ff);
    this.tweens.add({ targets: glow, alpha: 0.5, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add.ellipse(x, feet - 4, 400, 50, 0x000000, 0.35);
    const hero = this.add.image(x, feet, `${def.art}_idle`).setOrigin(0.52, 0.9375).setScale(scale);
    if (def.tint !== null) hero.setTint(def.tint);
    this.tweens.add({ targets: hero, scaleY: scale * 1.015, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    // Tapping your archer (above PLAY) opens the roster.
    const hit = this.add.rectangle(x, 440, 420, 400, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => goTo(this, 'Archers'));
  }

  /** One big PLAY in front of your archer (tours are picked on the next screen); Practice
   *  sits just below the profile tile, in the left column, with Challenges under it. */
  private drawPlayCard() {
    makeButton(this, GAME_W / 2, 704, 520, 132, 'PLAY', () => this.playOnline(), { skin: 'lime', size: 64, icon: 'play', shine: true });
    const practice = makeButton(this, screenEdges(this).left + 144, 196, 260, 80, 'PRACTICE', () => this.openPractice(), { skin: 'primary', size: 30, icon: 'target' }).setDepth(40);
    // Daily/weekly challenges, right under Practice; the badge counts rewards ready to claim.
    const challenges = makeButton(this, practice.x, 290, 260, 80, 'CHALLENGES', () => goTo(this, 'Challenges'), { skin: 'gold', size: 26, icon: 'star' }).setDepth(40);
    pinToEdge(this, 'left', practice, challenges);
    pinToEdge(this, 'top', practice, challenges);
    const ready = economy.pendingCounts().challenges;
    if (ready > 0) {
      // Laid out from the 16:9 spot (290), not challenges.y: that's already pinned to the top edge.
      const dot = this.add.circle(challenges.x + 116, 290 - 32, 18, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
      const num = this.add.text(dot.x, dot.y - 1, String(ready), gameLabel(20)).setOrigin(0.5).setDepth(43);
      pinToEdge(this, 'left', dot, num);
      pinToEdge(this, 'top', dot, num);
    }
    // Free daily Spin & Win (ECONOMY.md §9.6); the dot shows while today's spin is unused.
    const spin = makeButton(this, practice.x, 384, 260, 80, 'SPIN & WIN', () => goTo(this, 'Spin'), { skin: 'gold', size: 26, icon: 'sparkle' }).setDepth(40);
    pinToEdge(this, 'left', spin);
    pinToEdge(this, 'top', spin);
    if (economy.spinReady) {
      const dot = this.add.circle(spin.x + 116, 384 - 32, 14, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
      pinToEdge(this, 'left', dot);
      pinToEdge(this, 'top', dot);
    }
    // Daily Target Smash (ECONOMY.md §9.7), once a day.
    const smash = makeButton(this, practice.x, 478, 260, 80, 'TARGET SMASH', () => goTo(this, 'Smash'), { skin: 'primary', size: 24, icon: 'target' }).setDepth(40);
    pinToEdge(this, 'left', smash);
    pinToEdge(this, 'top', smash);
    if (economy.smashState === 'ready') {
      const dot = this.add.circle(smash.x + 116, 478 - 32, 14, COLORS.danger).setStrokeStyle(3, 0xffffff).setDepth(42);
      pinToEdge(this, 'left', dot);
      pinToEdge(this, 'top', dot);
    }
  }

  /** Practice vs the computer in the current tour's arena — training only, no rewards (ECONOMY.md §7). */
  private openPractice() {
    const m = makeModal(this, 760, 460, 'PRACTICE');
    const c = m.content;
    const y = m.headerY + 110;
    c.add(this.add.text(0, y, `vs the computer in ${economy.tour.name}  ·  training only, no rewards`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
    const ids: Difficulty[] = ['easy', 'normal', 'hard'];
    ids.forEach((d, i) => {
      c.add(makeButton(this, -220 + i * 220, y + 110, 200, 90, d.toUpperCase(), () => {
        m.close();
        this.practice(d);
      }, { skin: d === profile.difficulty ? 'gold' : 'primary', size: 30 }));
    });
  }

  // ── chests: a 2×2 grid of portrait cards under FREE COINS on the right ────
  private drawChests() {
    const cx = screenEdges(this).right - 200;
    const gapX = 14;
    const rowTop = [252, 252 + SLOT_H + 54];
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const x = cx + (i % 2 === 0 ? -1 : 1) * (SLOT_W + gapX) / 2;
      const y = rowTop[Math.floor(i / 2)]! + SLOT_H / 2;
      pinToEdge(this, 'right', drawChestSlot(this, x, y, i, () => this.scene.restart()));
    }
    const odds = this.add.text(cx + SLOT_W + gapX / 2, rowTop[1]! + SLOT_H + 26, 'odds', plainLabel(22, CSS.tertiary)).setOrigin(1, 0.5);
    odds.setInteractive({ useHandCursor: true }).on('pointerup', () => showOdds(this));
    pinToEdge(this, 'right', odds);
  }

  private playOnline() {
    goTo(this, 'Tours');
  }

  private practice(d: Difficulty) {
    profile.difficulty = d;
    commitProfile();
    const data: GameSceneData = { mode: 'cpu', difficulty: d, character: profile.character, tour: economy.tourIndex };
    goTo(this, 'Game', data);
  }
}
