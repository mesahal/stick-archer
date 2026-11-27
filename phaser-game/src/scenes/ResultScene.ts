import Phaser from 'phaser';
import { CHARACTERS, GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { formatNumber, grantMatchRewards, profile, xpToAdvance } from '../state/save';
import { bodyText, COLORS, CSS, gameLabel } from '../ui/theme';
import { makeButton, makeProfileBadge } from '../ui/widgets';
import type { MatchResult } from './GameScene';

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(r: MatchResult) {
    const rewards = grantMatchRewards(r.won);
    this.add.image(GAME_W / 2, GAME_H / 2, r.won ? 'bg_victory' : 'bg_defeat').setDisplaySize(GAME_W, GAME_H);
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.25);
    this.cameras.main.fadeIn(350, 10, 14, 28);
    makeProfileBadge(this, GAME_W - 40, 66);
    if (r.won) Sfx.victory();
    else Sfx.defeat();

    const title = this.add
      .text(GAME_W / 2, 200, r.won ? 'VICTORY' : 'DEFEAT', gameLabel(150, r.won ? CSS.goldTitle : CSS.danger))
      .setOrigin(0.5)
      .setScale(0.3)
      .setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 450, ease: 'Back.Out' });

    // Score card
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(GAME_W / 2 - 380, 320 + 8, 760, 220, 32);
    g.fillStyle(COLORS.ink, 0.9).fillRoundedRect(GAME_W / 2 - 380, 320, 760, 220, 32);
    g.lineStyle(4, r.won ? COLORS.gold : COLORS.danger, 0.7).strokeRoundedRect(GAME_W / 2 - 380, 320, 760, 220, 32);
    const side = (x: number, char: keyof typeof CHARACTERS, name: string, color: number) => {
      this.add.circle(x, 400, 62, color);
      this.add.image(x, 400, CHARACTERS[char].avatar).setDisplaySize(110, 110);
      this.add.text(x, 490, name, gameLabel(30)).setOrigin(0.5);
    };
    side(GAME_W / 2 - 250, r.character, 'YOU', COLORS.gold);
    side(GAME_W / 2 + 250, r.opponent, `CPU ${r.difficulty.toUpperCase()}`, COLORS.gem);
    this.add.text(GAME_W / 2, 425, `${r.scores[0]}  –  ${r.scores[1]}`, gameLabel(110)).setOrigin(0.5);

    const acc = r.shots ? Math.round((r.hits / r.shots) * 100) : 0;
    this.add
      .text(GAME_W / 2, 585, `Shots ${r.shots}   ·   Hits ${r.hits}   ·   Accuracy ${acc}%   ·   Headshots ${r.headshots}`, bodyText(24))
      .setOrigin(0.5);

    // Rewards strip
    const strip = this.add.container(GAME_W / 2, 680).setAlpha(r.won ? 1 : 0.8);
    const sg = this.add.graphics();
    sg.fillStyle(COLORS.ink, 0.85).fillRoundedRect(-330, -50, 660, 100, 50);
    strip.add(sg);
    strip.add(this.add.image(-230, 0, 'coin').setDisplaySize(56, 56));
    const coinText = this.add.text(-190, -2, '+0', gameLabel(48)).setOrigin(0, 0.5);
    strip.add(coinText);
    strip.add(this.add.image(90, 0, 'xp').setDisplaySize(60, 60));
    const xpText = this.add.text(132, -2, '+0', gameLabel(48)).setOrigin(0, 0.5);
    strip.add(xpText);
    const counter = { c: 0, x: 0 };
    this.tweens.add({
      targets: counter,
      c: rewards.coins,
      x: rewards.xp,
      duration: 900,
      delay: 500,
      onStart: () => Sfx.coins(),
      onUpdate: () => {
        coinText.setText(`+${Math.round(counter.c)}`);
        xpText.setText(`+${Math.round(counter.x)} XP`);
      },
    });

    // XP progress toward the next level
    const need = xpToAdvance(profile.level);
    const bx = GAME_W / 2 - 300;
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(bx, 760, 600, 20, 10);
    bar.fillStyle(COLORS.gem, 1).fillRoundedRect(bx, 760, Math.max(20, (600 * profile.xp) / need), 20, 10);
    this.add.text(GAME_W / 2, 800, `LV ${profile.level}  ·  ${profile.xp} / ${need} XP`, bodyText(20, CSS.secondary, 800)).setOrigin(0.5, 0);

    if (rewards.levelsGained > 0) {
      const lv = this.add
        .text(GAME_W / 2, 330, `LEVEL UP!  LV ${profile.level}   +${formatNumber(rewards.levelUpCoins)}`, gameLabel(54, CSS.gold))
        .setOrigin(0.5)
        .setDepth(10)
        .setAlpha(0);
      this.tweens.add({ targets: lv, alpha: 1, y: 300, delay: 1500, duration: 300, hold: 1600, yoyo: true });
      this.time.delayedCall(1500, () => Sfx.point());
    }

    makeButton(this, GAME_W / 2 - 200, 930, 360, 110, 'REMATCH', () => this.go('Game', { difficulty: r.difficulty, character: profile.character }), {
      skin: 'lime',
      icon: 'retry',
    });
    makeButton(this, GAME_W / 2 + 200, 930, 360, 110, 'MENU', () => this.go('Menu'), { skin: 'primary', icon: 'home' });
  }

  private go(scene: string, data?: object) {
    this.cameras.main.fadeOut(250, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data));
  }
}
