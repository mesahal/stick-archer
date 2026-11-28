import Phaser from 'phaser';
import { CHARACTERS, GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import type { MatchResultInfo, MatchView } from '../net/match';
import { economy, MatchReward } from '../economy';
import { CHESTS, TOURS } from '../economy/data';
import { formatNumber, profile, recordAbandon, xpToAdvance } from '../state/save';
import { bodyText, COLORS, CSS, gameLabel, INSET, PANEL } from '../ui/theme';
import { addPanel } from '../ui/paint';
import { BLEED_X, BLEED_Y, coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { archerAvatar, Button, makeButton, currencyBar, toast } from '../ui/widgets';
import type { GameSceneData, MatchResult } from './GameScene';

/** Victory / defeat. In online play it also keeps the connection alive and runs the rematch vote. */
export class ResultScene extends Phaser.Scene implements MatchView {
  private r!: MatchResult;
  private rematchBtn: Button | null = null;
  private rematchNote!: Phaser.GameObjects.Text;

  constructor() {
    super('Result');
  }

  create(r: MatchResult) {
    this.r = r;
    this.rematchBtn = null;

    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, r.won ? 'bg_victory' : 'bg_defeat'));
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0x000000, 0.25);
    this.cameras.main.fadeIn(350, 10, 14, 28);
    const wallet = currencyBar(this, screenEdges(this).right - 40, 66);
    pinToEdge(this, 'right', wallet);
    pinToEdge(this, 'top', wallet);
    if (r.won) Sfx.victory();
    else Sfx.defeat();

    const title = this.add
      .text(GAME_W / 2, 190, r.won ? 'VICTORY' : 'DEFEAT', gameLabel(150, r.won ? CSS.goldTitle : CSS.danger))
      .setOrigin(0.5)
      .setScale(0.3)
      .setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 450, ease: 'Back.Out' });
    const why = this.reasonText(r);
    if (why) this.add.text(GAME_W / 2, 282, why, bodyText(26, CSS.secondary, 800)).setOrigin(0.5);

    // Score card
    addPanel(this, GAME_W / 2, 430, 760, 220, { ...PANEL, borderColor: r.won ? '#ffd933' : '#ff7070' });
    const side = (x: number, char: keyof typeof CHARACTERS, name: string, color: number) => {
      this.add.circle(x, 400, 62, color);
      archerAvatar(this, x, 400, char, 110);
      this.add.text(x, 490, name, gameLabel(name.length > 14 ? 24 : 30)).setOrigin(0.5);
    };
    side(GAME_W / 2 - 250, r.character, 'YOU', COLORS.gold);
    side(GAME_W / 2 + 250, r.opponent.character, r.opponent.name, COLORS.gem);
    this.add.text(GAME_W / 2, 425, `${r.scores[0]}  –  ${r.scores[1]}`, gameLabel(110)).setOrigin(0.5);

    const acc = r.shots ? Math.round((r.hits / r.shots) * 100) : 0;
    this.add
      .text(GAME_W / 2, 585, `Shots ${r.shots}   ·   Hits ${r.hits}   ·   Accuracy ${acc}%   ·   Headshots ${r.headshots}`, bodyText(24))
      .setOrigin(0.5);

    // Signed in, the server decides the reward — show a placeholder until it answers.
    // An online win can take a few seconds: the server waits for the opponent's report too.
    const waitText = r.mode === 'online' && r.won ? 'Confirming result…' : '…';
    const pending = this.add.text(GAME_W / 2, 680, waitText, gameLabel(waitText === '…' ? 48 : 36, CSS.tertiary)).setOrigin(0.5);
    void this.settle(r).then((rewards) => {
      if (!this.sys.isActive()) return;
      pending.destroy();
      this.rewardsStrip(rewards);
    });

    // Buttons
    // A left bot match ends like a left online duel: FIND MATCH, never an instant rematch.
    const canRematch = r.mode === 'online' ? !!r.online && r.reason === 'score' : r.reason !== 'abandon';
    if (canRematch) {
      this.rematchBtn = makeButton(this, GAME_W / 2 - 200, 955, 360, 104, 'REMATCH', () => this.onRematch(), { skin: 'lime', icon: 'retry' });
    } else {
      makeButton(this, GAME_W / 2 - 200, 955, 360, 104, 'FIND MATCH', () => this.go('Matchmaking'), { skin: 'lime', icon: 'globe' });
    }
    makeButton(this, GAME_W / 2 + 200, 955, 360, 104, 'MENU', () => this.toMenu(), { skin: 'primary', icon: 'home' });
    this.rematchNote = this.add.text(GAME_W / 2 - 200, 1030, '', bodyText(20, CSS.secondary, 800)).setOrigin(0.5);

    if (r.online) r.online.match.setView(this);
  }

  private settle(r: MatchResult): Promise<MatchReward | null> {
    if (r.reason === 'abandon') {
      if (!r.matchId) return Promise.resolve(null);
      // A loss with no rewards. Signed in, the server records it (a local count would be replaced
      // by the server's on the next sync) and the report concedes the opponent's win.
      recordAbandon(r.matchId);
      const mode = r.friendly ? 'friend' : r.mode;
      return economy
        .reportMatch({ mode, won: false, abandon: true, matchId: r.matchId, scores: r.scores, headshots: r.headshots, birds: r.birds })
        .then(() => null);
    }
    return economy.reportMatch({
      mode: r.friendly ? 'friend' : r.mode, // a friendly duel pays XP only (ECONOMY.md §7)
      won: r.won,
      matchId: r.matchId,
      scores: r.scores,
      headshots: r.headshots,
      birds: r.birds,
    });
  }

  private reasonText(r: MatchResult) {
    if (r.reason === 'forfeit') return r.won ? 'Your opponent left the match' : '';
    if (r.reason === 'abandon') return 'You left or lost connection — counts as a loss';
    return '';
  }

  /** Why the strip shows no coins, or null when the match paid (anti-cheat spec §2–3). */
  private noRewardText(rewards: MatchReward | null): string | null {
    if (!rewards) return 'No rewards';
    if (rewards.pending) return 'Win reward arrives when confirmed';
    if (rewards.queued) return this.r.ticketed ? "Rewards when you're back online" : 'Offline — no rewards, result recorded';
    if (rewards.statsOnly) return 'No rewards for this match';
    return null;
  }

  private rewardsStrip(rewards: MatchReward | null) {
    const strip = this.add.container(GAME_W / 2, 680).setAlpha(this.r.won ? 1 : 0.8);
    strip.add(addPanel(this, 0, 0, 660, 100, { ...INSET, radius: 50 }));
    const msg = this.noRewardText(rewards);
    if (msg || !rewards) {
      strip.add(this.add.text(0, -2, msg ?? 'No rewards', gameLabel(!msg || msg === 'No rewards' ? 40 : 30, CSS.tertiary)).setOrigin(0.5));
    } else {
      strip.add(this.add.image(-230, 0, 'coin').fitSize(56));
      const coinText = this.add.text(-190, -2, '+0', gameLabel(48)).setOrigin(0, 0.5);
      strip.add(coinText);
      strip.add(this.add.image(90, 0, 'xp').fitSize(60));
      const xpText = this.add.text(132, -2, '+0', gameLabel(48)).setOrigin(0, 0.5);
      strip.add(xpText);
      const counter = { c: 0, x: 0 };
      this.tweens.add({
        targets: counter,
        c: rewards.coins,
        x: rewards.xp,
        duration: 900,
        delay: 500,
        onStart: () => rewards.coins && Sfx.coins(),
        onUpdate: () => {
          coinText.setText(`+${Math.round(counter.c)}`);
          xpText.setText(`+${Math.round(counter.x)} XP`);
        },
      });
      if (rewards.levelsGained > 0) {
        const gems = rewards.gems ? `  +${rewards.gems} GEMS` : '';
        const lv = this.add
          .text(GAME_W / 2, 330, `LEVEL UP!  LV ${profile.level}   +${formatNumber(rewards.levelUpCoins)} COINS${gems}`, gameLabel(50, CSS.gold))
          .setOrigin(0.5)
          .setDepth(10)
          .setAlpha(0);
        this.tweens.add({ targets: lv, alpha: 1, y: 300, delay: 1500, duration: 300, hold: 1600, yoyo: true });
        this.time.delayedCall(1500, () => Sfx.point());
      }
    }

    const need = xpToAdvance(profile.level);
    const bx = GAME_W / 2 - 300;
    const bar = this.add.graphics();
    bar.fillStyle(COLORS.track, 1).fillRoundedRect(bx, 760, 600, 20, 10);
    bar.fillStyle(COLORS.gem, 1).fillRoundedRect(bx, 760, Math.max(20, (600 * profile.xp) / need), 20, 10);
    this.add.text(GAME_W / 2, 800, `LV ${profile.level}  ·  ${profile.xp} / ${need} XP`, bodyText(20, CSS.secondary, 800)).setOrigin(0.5, 0);
    if (rewards && !msg) this.economyNotes(rewards);
  }

  /** Chest earned, daily cap, finished challenges, new tour (ECONOMY.md §7–9). */
  private economyNotes(r: MatchReward) {
    let line = '';
    if (r.chest) {
      line = `${CHESTS[r.chest].label} CHEST earned!`;
      const icon = this.add.image(GAME_W / 2 - 250, 862, r.chest === 'epic' || r.chest === 'gold' ? 'chest_mega' : 'chest_hourly').setDisplaySize(64, 56);
      icon.setTint(CHESTS[r.chest].color);
      this.tweens.add({ targets: icon, scale: icon.scale * 1.15, duration: 500, yoyo: true, repeat: -1 });
    } else if (r.chestSlotsFull) line = 'Chest slots full — open one to make room';
    else if (r.capped) line = 'Daily reward limit reached — XP only today';
    if (line) this.add.text(GAME_W / 2 + 20, 862, line, gameLabel(34, r.chest ? CSS.gold : CSS.secondary)).setOrigin(0.5);

    r.completed.forEach((c, i) =>
      this.time.delayedCall(900 + i * 1400, () => toast(this, `Challenge complete: ${c}`, CSS.gold)),
    );
    if (r.newTour !== null) {
      const t = TOURS[r.newTour];
      this.time.delayedCall(2600, () => toast(this, `New tour unlocked: ${t.name}  ×${t.mult.toFixed(2)} coins`, CSS.gold));
    }
  }

  private onRematch() {
    const r = this.r;
    if (r.online) {
      r.online.match.requestRematch();
      return;
    }
    const data: GameSceneData = { mode: r.mode, difficulty: r.difficulty, character: profile.character, opponent: r.mode === 'cpu' ? undefined : r.opponent, tour: economy.tourIndex };
    this.go('Game', data);
  }

  /** Another device took the account over (KickedScene): drop the rematch room. */
  onKicked() {
    if (!this.r.online) return;
    this.r.online.match.declineRematch();
    this.r.online.match.dispose();
    this.r.online.net.leave();
    this.r.online.net.disconnect();
  }

  /** Also the Android back button (src/native/back.ts). */
  toMenu() {
    if (this.r.online) {
      this.r.online.match.declineRematch();
      this.r.online.match.dispose();
      this.r.online.net.leave();
      this.r.online.net.disconnect();
    }
    this.go('Menu');
  }

  private go(scene: string, data?: object) {
    this.cameras.main.fadeOut(250, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data));
  }

  // ── MatchView: rematch vote while on this screen ─────────────────────────────
  rematch(state: 'none' | 'requestedByMe' | 'requestedByThem' | 'starting' | 'declined' | 'expired') {
    const btn = this.rematchBtn;
    if (!btn) return;
    switch (state) {
      case 'requestedByMe':
        btn.setLabel('WAITING…');
        btn.setEnabled(false);
        this.rematchNote.setText('Waiting for your opponent');
        break;
      case 'requestedByThem':
        btn.setLabel('ACCEPT');
        this.rematchNote.setText(`${this.r.opponent.name} wants a rematch!`);
        break;
      case 'starting':
        btn.setLabel('STARTING…');
        btn.setEnabled(false);
        break;
      case 'declined':
        btn.setLabel('LEFT');
        btn.setEnabled(false);
        this.rematchNote.setText('Your opponent left');
        break;
      case 'expired':
        btn.setLabel('EXPIRED');
        btn.setEnabled(false);
        this.rematchNote.setText('Rematch offer expired');
        break;
    }
  }

  roundStart(info: { round: number; seed: number; startAt: number; scores: [number, number] }) {
    const r = this.r;
    if (!r.online) return;
    const data: GameSceneData = {
      mode: 'online',
      difficulty: r.difficulty,
      character: profile.character,
      opponent: r.opponent,
      tour: economy.tourIndex,
      online: { match: r.online.match, net: r.online.net, firstRound: info },
      friendly: r.friendly,
    };
    this.scene.start('Game', data);
  }

  remoteCharge() {}
  remoteFire() {}
  hit() {}
  roundEnd() {}
  matchEnd(_r: MatchResultInfo) {}
  opponentStatus() {}
  selfConnection() {}
}
