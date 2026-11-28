import Phaser from 'phaser';
import { GAME_W } from '../config';
import { account } from '../account/account';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import { ACHIEVEMENTS } from '../economy/data';
import type { ChallengeState } from '../economy/economy';
import { profile } from '../state/save';
import { buildShell, untilUtcMidnight } from '../ui/shell';
import { pinToEdge } from '../ui/view';
import { bodyText, CSS, gameLabel, INSET, PANEL, plainLabel } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { makeButton, progressPill, restartWithToast, tabStrip, toast } from '../ui/widgets';

/** GOALS: daily/weekly challenges and achievements (docs/ECONOMY.md §9.3–9.4). */
export class GoalsScene extends Phaser.Scene {
  constructor() {
    super('Goals');
  }

  create(data?: { tab?: number }) {
    economy.ensureDaily();
    buildShell(this, 'Goals');
    const tab = data?.tab ?? 0;
    // Header-row title: moves up with the header on screens narrower than 16:9.
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'GOALS', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    tabStrip(this, 150, 200, ['CHALLENGES', 'ACHIEVEMENTS'], tab, (i) => this.scene.restart({ tab: i }));
    if (tab === 0) {
      this.add.text(GAME_W - 150, 202, `New in ${untilUtcMidnight()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
      profile.eco.daily.challenges.forEach((c, i) => this.challengeRow(c, GAME_W / 2 - 700, 260 + i * 160, false));
      this.add.text(GAME_W / 2 - 700, 760, 'WEEKLY', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
      this.challengeRow(profile.eco.weekly, GAME_W / 2 - 700, 790, true);
    } else {
      this.achievements();
    }
  }

  private achievements() {
    const linked = account.state.status === 'google';
    ACHIEVEMENTS.forEach((a, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const w = 560;
      const h = 100;
      const x = GAME_W / 2 - 590 + col * 590;
      const y = 300 + row * 110;
      const v = economy.achievementValue(a, linked);
      const done = v >= a.target;
      const claimed = profile.eco.claimedAchievements.includes(a.id);
      addPanel(this, x, y, w, h, claimed ? INSET : { ...PANEL, radius: 20, border: done ? 4 : 3, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
      this.add.image(x - w / 2 + 46, y, a.gems ? 'gem' : 'star').fitSize(52).setAlpha(claimed ? 0.5 : 1);
      this.add.text(x - w / 2 + 84, y - 20, a.text, plainLabel(22, claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
      const reward = a.gems ? `${a.gems} gems` : `${a.cards} cards`;
      this.add.text(x - w / 2 + 84, y + 18, claimed ? 'Claimed' : `${Math.min(v, a.target)} / ${a.target}  ·  ${reward}`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);
      if (done && !claimed) {
        makeButton(this, x + w / 2 - 80, y, 130, 60, 'CLAIM', () => {
          const r = economy.claimAchievement(a.id, linked);
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.coins();
          restartWithToast(this, `+${r.gems ? `${r.gems} gems` : `${r.cards} cards`}`, CSS.gold);
        }, { skin: 'lime', size: 22 });
      }
    });
  }

  private challengeRow(c: ChallengeState, x: number, y: number, weekly: boolean) {
    const def = economy.challengeDef(c.id);
    const w = 1400;
    const h = 140;
    const done = c.progress >= def.target;
    addPanel(this, x + w / 2, y + h / 2, w, h, c.claimed ? INSET : { ...PANEL, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
    this.add.image(x + 70, y + h / 2, def.gems ? 'gem' : def.cards ? 'star' : 'coin').fitSize(84).setAlpha(c.claimed ? 0.5 : 1);
    x += 120;
    this.add.text(x + 28, y + 38, def.text, gameLabel(30, c.claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
    const reward = [def.coins ? `${def.coins} coins` : '', def.gems ? `${def.gems} gems` : '', def.cards ? `${def.cards} cards` : ''].filter(Boolean).join(' + ');
    this.add.text(x + 28, y + 76, reward, bodyText(20, CSS.gold, 800)).setOrigin(0, 0.5);
    progressPill(this, x + 28 + 300, y + 111, 600, 28, c.progress, def.target);

    if (c.claimed) {
      this.add.text(x + w - 230, y + h / 2, 'DONE', gameLabel(30, CSS.tertiary)).setOrigin(0.5);
    } else if (done) {
      makeButton(this, x + w - 240, y + h / 2, 200, 76, 'CLAIM', () => {
        const r = economy.claimChallenge(c.id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.coins();
        restartWithToast(this, 'Reward claimed!', CSS.gold);
      }, { skin: 'lime', size: 30 });
    } else if (!weekly && !profile.eco.daily.rerolled) {
      makeButton(this, x + w - 240, y + h / 2, 200, 70, 'SWAP', () => {
        void economy.rerollChallenge(c.id).then((r) => {
          if (!this.sys.isActive()) return;
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.click();
          this.scene.restart();
        });
      }, { skin: 'primary', size: 26, icon: 'retry' });
    }
  }
}
