import Phaser from 'phaser';
import { GAME_W } from '../config';
import { account } from '../account/account';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ACHIEVEMENTS } from '../economy/data';
import type { ChallengeState } from '../economy/economy';
import { profile } from '../state/save';
import { buildShell, untilUtcMidnight } from '../ui/shell';
import { bodyText, COLORS, CSS, gameLabel, plainLabel } from '../ui/theme';
import { makeButton, restartWithToast, toast } from '../ui/widgets';

/** GOALS: daily/weekly challenges and achievements (docs/ECONOMY.md §9.3–9.4). */
export class GoalsScene extends Phaser.Scene {
  constructor() {
    super('Goals');
  }

  create() {
    economy.ensureDaily();
    buildShell(this, 'Goals');
    this.add.text(GAME_W / 2, 92, 'GOALS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5);

    // Challenges (left)
    this.add.text(80, 200, 'CHALLENGES', gameLabel(34, CSS.gold)).setOrigin(0, 0.5);
    this.add.text(420, 202, `New in ${untilUtcMidnight()}`, bodyText(20, CSS.secondary, 800)).setOrigin(0, 0.5);
    profile.eco.daily.challenges.forEach((c, i) => this.challengeRow(c, 80, 250 + i * 160, false));
    this.add.text(80, 745, 'WEEKLY', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
    this.challengeRow(profile.eco.weekly, 80, 790, true);

    // Achievements (right, two columns)
    this.add.text(1000, 200, 'ACHIEVEMENTS', gameLabel(34, CSS.gold)).setOrigin(0, 0.5);
    const linked = account.state.status === 'google';
    ACHIEVEMENTS.forEach((a, i) => {
      const col = i < 9 ? 0 : 1;
      const row = i % 9;
      const x = 1000 + col * 440;
      const y = 245 + row * 77;
      const v = economy.achievementValue(a, linked);
      const done = v >= a.target;
      const claimed = profile.eco.claimedAchievements.includes(a.id);
      const g = this.add.graphics();
      g.fillStyle(claimed ? 0x1b2236 : COLORS.ink, 0.92).fillRoundedRect(x, y, 420, 68, 16);
      if (done && !claimed) g.lineStyle(3, COLORS.success, 1).strokeRoundedRect(x, y, 420, 68, 16);
      this.add.text(x + 16, y + 22, a.text, plainLabel(22, claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
      const reward = a.gems ? `${a.gems} gems` : `${a.cards} cards`;
      this.add
        .text(x + 16, y + 48, claimed ? 'Claimed' : `${Math.min(v, a.target)} / ${a.target}  ·  ${reward}`, bodyText(16, CSS.tertiary, 800))
        .setOrigin(0, 0.5);
      if (done && !claimed) {
        makeButton(this, x + 350, y + 34, 120, 52, 'CLAIM', () => {
          const r = economy.claimAchievement(a.id, linked);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          restartWithToast(this, `+${r.gems ? `${r.gems} gems` : `${r.cards} cards`}`, CSS.gold);
        }, { skin: 'lime', size: 20 });
      }
    });
  }

  private challengeRow(c: ChallengeState, x: number, y: number, weekly: boolean) {
    const def = economy.challengeDef(c.id);
    const w = 860;
    const h = 140;
    const done = c.progress >= def.target;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRoundedRect(x, y + 6, w, h, 22);
    g.fillStyle(c.claimed ? 0x1b2236 : COLORS.ink, 0.94).fillRoundedRect(x, y, w, h, 22);
    if (done && !c.claimed) g.lineStyle(3, COLORS.success, 1).strokeRoundedRect(x, y, w, h, 22);
    this.add.text(x + 28, y + 38, def.text, gameLabel(30, c.claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
    const reward = [def.coins ? `${def.coins} coins` : '', def.gems ? `${def.gems} gems` : '', def.cards ? `${def.cards} cards` : ''].filter(Boolean).join(' + ');
    this.add.text(x + 28, y + 76, reward, bodyText(20, CSS.gold, 800)).setOrigin(0, 0.5);
    const bw = 480;
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(x + 28, y + 100, bw, 22, 11);
    bar.fillStyle(done ? COLORS.success : COLORS.gem, 1).fillRoundedRect(x + 28, y + 100, Math.max(22, bw * Math.min(1, c.progress / def.target)), 22, 11);
    this.add.text(x + 28 + bw + 16, y + 111, `${c.progress} / ${def.target}`, plainLabel(22)).setOrigin(0, 0.5);

    if (c.claimed) {
      this.add.text(x + w - 110, y + h / 2, 'DONE', gameLabel(30, CSS.tertiary)).setOrigin(0.5);
    } else if (done) {
      makeButton(this, x + w - 120, y + h / 2, 200, 76, 'CLAIM', () => {
        const r = economy.claimChallenge(c.id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.coins();
        restartWithToast(this, 'Reward claimed!', CSS.gold);
      }, { skin: 'lime', size: 30 });
    } else if (!weekly && !profile.eco.daily.rerolled) {
      makeButton(this, x + w - 120, y + h / 2, 200, 70, 'SWAP', () => {
        const r = economy.rerollChallenge(c.id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.click();
        this.scene.restart();
      }, { skin: 'primary', size: 26, icon: 'retry' });
    }
  }
}
