import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import { CHALLENGES } from '../economy/data';
import { economy } from '../economy';
import type { ChallengeState } from '../economy/economy';
import { profile } from '../state/save';
import { goTo, untilUtcMidnight } from '../ui/shell';
import { bodyText, CSS, gameLabel, INSET, PANEL } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { chestImage, showOdds } from '../ui/chests';
import { playChestReveal } from '../ui/chestReveal';
import { watchAd } from '../ui/watchAd';
import { backButton, currencyBar, makeButton, makeIconButton, makeModal, progressPill, restartWithToast, showQueuedToast, toast } from '../ui/widgets';

const CARD_W = 1400;
const CARD_H = 130;
const CARD_GAP = 12;
const CARD_X = GAME_W / 2 - CARD_W / 2;
const CARD_Y0 = 312;

/** CHALLENGES (from HOME): the points bar, three daily challenges and the weekly one (docs/ECONOMY.md §9.3). */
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

    this.add.text(CARD_X + CARD_W, 158, `New in ${untilUtcMidnight()}`, bodyText(22, CSS.secondary, 800)).setOrigin(1, 0.5);
    this.pointsBar(GAME_W / 2, 232);
    const rows = [...profile.eco.daily.challenges, profile.eco.weekly];
    rows.forEach((c, i) => this.card(c, CARD_X, CARD_Y0 + i * (CARD_H + CARD_GAP), i === rows.length - 1));

    showQueuedToast(this);
    const offNotice = economy.onNotice((msg) => toast(this, msg, CSS.danger));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offNotice);
  }

  /** The persistent points bar: "Challenge Pack" fills as challenges are claimed; a full bar gives an instant pack. */
  private pointsBar(cx: number, cy: number) {
    const e = profile.eco;
    const w = CARD_W;
    const h = 110;
    addPanel(this, cx, cy, w, h, PANEL);
    chestImage(this, cx - w / 2 + 84, cy, 'silver', 110);
    this.add.text(cx - w / 2 + 170, cy - 28, 'CHALLENGE PACK', gameLabel(34, CSS.goldTitle)).setOrigin(0, 0.5);
    this.add.image(cx - w / 2 + 190, cy + 22, 'star').fitSize(40);
    progressPill(this, cx - w / 2 + 170 + 20 + 330, cy + 22, 700, 34, e.points, CHALLENGES.packPoints, `${e.points}/${CHALLENGES.packPoints}`);
    const q = this.add.container(cx + w / 2 - 330, cy);
    q.add(this.add.circle(0, 0, 24).setStrokeStyle(4, 0xffffff));
    q.add(this.add.text(0, 1, '?', gameLabel(30)).setOrigin(0.5));
    q.setSize(56, 56).setInteractive({ useHandCursor: true }).on('pointerup', () => {
      Sfx.click();
      showOdds(this);
    });
    if (e.packsReady > 0) {
      makeButton(this, cx + w / 2 - 150, cy, 260, 84, e.packsReady > 1 ? `OPEN (${e.packsReady})` : 'OPEN', () => {
        void economy.openChallengePack().then((r) => {
          if (!this.sys.isActive()) return;
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          playChestReveal(this, 'silver', r.contents, () => this.scene.restart());
        });
      }, { skin: 'lime', size: 32, shine: true });
    } else {
      this.add.text(cx + w / 2 - 150, cy, 'Claim challenges\nto fill the bar', { ...bodyText(20, CSS.secondary, 800), align: 'center' }).setOrigin(0.5);
    }
  }

  private card(c: ChallengeState, x: number, y: number, weekly: boolean) {
    const def = economy.challengeDef(c.id);
    const done = c.progress >= def.target;
    addPanel(this, x + CARD_W / 2, y + CARD_H / 2, CARD_W, CARD_H, c.claimed ? INSET : { ...PANEL, borderColor: done ? '#5bd980' : 'rgba(255,255,255,0.6)' });
    const dim = c.claimed ? 0.5 : 1;
    this.add.image(x + 70, y + CARD_H / 2, def.gems ? 'gem' : def.cards ? 'star' : 'coin').fitSize(84).setAlpha(dim);
    this.add.text(x + 140, y + 30, weekly ? `WEEKLY · ${def.text}` : def.text, gameLabel(32, c.claimed ? CSS.tertiary : CSS.white)).setOrigin(0, 0.5);
    this.add.text(x + 140, y + 66, def.desc, bodyText(21, CSS.secondary, 700)).setOrigin(0, 0.5).setAlpha(dim);
    progressPill(this, x + 140 + 330, y + 102, 660, 26, c.progress, def.target);

    // Reward box: what it pays plus the points it adds to the bar.
    const rx = x + 920;
    this.add.rectangle(rx + 150, y + CARD_H / 2, 300, 96, 0x0c1a55, 0.55).setStrokeStyle(2, 0xffffff, 0.12);
    this.add.text(rx + 150, y + 26, 'REWARD', bodyText(16, CSS.tertiary, 800)).setOrigin(0.5);
    const reward = [def.coins ? `${def.coins} coins` : '', def.gems ? `${def.gems} gems` : '', def.cards ? `${def.cards} cards` : ''].filter(Boolean).join(' + ');
    this.add.text(rx + 150, y + 58, reward, bodyText(22, CSS.gold, 800)).setOrigin(0.5);
    this.add.image(rx + 110, y + 98, 'star').fitSize(26);
    this.add.text(rx + 130, y + 98, `+${def.points} points`, bodyText(18, CSS.secondary, 800)).setOrigin(0, 0.5);

    const bx = x + CARD_W - 150;
    if (c.claimed) {
      this.add.text(bx, y + CARD_H / 2, 'DONE', gameLabel(30, CSS.tertiary)).setOrigin(0.5);
    } else if (done) {
      makeButton(this, bx, y + CARD_H / 2, 200, 76, 'CLAIM', () => {
        const r = economy.claimChallenge(c.id);
        if (!r.ok) return toast(this, r.reason, CSS.danger);
        Sfx.coins();
        restartWithToast(this, r.points ? `Reward claimed! +${r.points} points` : 'Reward claimed!', CSS.gold);
      }, { skin: 'lime', size: 30 });
    } else if (!weekly && economy.swapState().left > 0) {
      makeIconButton(this, x + CARD_W - 40, y + 40, 'retry', 64, () => this.swapPopup(c));
    }
  }

  /** The confirm popup: the free swap asks "Yes"; later ones ask for a rewarded ad (never gems). */
  private swapPopup(c: ChallengeState) {
    const s = economy.swapState();
    const m = makeModal(this, 820, 470, 'REPLACE A CHALLENGE', undefined, 200);
    const body = s.freeLeft
      ? 'Are you sure you want to replace this challenge?\nYou can only replace 1 challenge per day for free'
      : `Watch an ad to replace this challenge\n(${s.left} swap${s.left === 1 ? '' : 's'} left today)`;
    m.content.add(this.add.text(0, -40, body, { ...bodyText(28, CSS.secondary), align: 'center' }).setOrigin(0.5));
    m.content.add(makeButton(this, -190, 120, 300, 90, 'MAYBE LATER', () => m.close(), { skin: 'danger', size: 30 }));
    m.content.add(makeButton(this, 190, 120, 300, 90, s.freeLeft ? 'YES' : 'WATCH AD', () => {
      m.close();
      if (s.freeLeft) {
        void economy.rerollChallenge(c.id).then((r) => {
          if (!this.sys.isActive()) return;
          if (!r.ok) return toast(this, r.reason, CSS.danger);
          Sfx.click();
          this.scene.restart();
        });
        return;
      }
      const offer = economy.adOffer('swap', c.id);
      if (!offer.ok) return toast(this, offer.reason, CSS.danger);
      void watchAd(this, 'swap', c.id).then((r) => {
        if (r.ok && this.sys.isActive()) this.scene.restart();
      });
    }, { skin: 'lime', size: 30 }));
  }
}
