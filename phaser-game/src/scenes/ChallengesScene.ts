import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { economy } from '../economy';
import type { ChallengeState } from '../economy/economy';
import { profile } from '../state/save';
import { goTo, untilUtcMidnight } from '../ui/shell';
import { bodyText, CSS, gameLabel, INSET, PANEL } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { backButton, currencyBar, makeButton, progressPill, restartWithToast, showQueuedToast, toast } from '../ui/widgets';

/** CHALLENGES (from HOME, under PRACTICE): three daily challenges and the weekly one (docs/ECONOMY.md §9.3). */
export class ChallengesScene extends Phaser.Scene {
  constructor() {
    super('Challenges');
  }

  create() {
    economy.ensureDaily();
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
    this.cameras.main.fadeIn(220, 10, 14, 28);
    const edge = screenEdges(this);
    pinToEdge(this, 'top', this.add.text(GAME_W / 2, 92, 'CHALLENGES', gameLabel(80, CSS.goldTitle)).setOrigin(0.5));
    const wallet = currencyBar(this, edge.right - 40, 66, () => goTo(this, 'Shop')).setDepth(40);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    const back = backButton(this, edge.left + 80, GAME_H - 80, () => goTo(this, 'Menu')).setDepth(40);
    pinToEdge(this, 'left', back);
    pinToEdge(this, 'bottom', back);
    this.input.keyboard?.on('keydown-ESC', () => goTo(this, 'Menu'));

    this.add.text(GAME_W / 2 + 700, 202, `New in ${untilUtcMidnight()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    this.add.text(GAME_W / 2 - 700, 202, 'DAILY', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
    profile.eco.daily.challenges.forEach((c, i) => this.challengeRow(c, GAME_W / 2 - 700, 240 + i * 160, false));
    this.add.text(GAME_W / 2 - 700, 740, 'WEEKLY', gameLabel(28, CSS.gold)).setOrigin(0, 0.5);
    this.challengeRow(profile.eco.weekly, GAME_W / 2 - 700, 770, true);

    showQueuedToast(this);
    const offNotice = economy.onNotice((msg) => toast(this, msg, CSS.danger));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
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
