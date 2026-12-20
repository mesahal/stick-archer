import Phaser from 'phaser';
import { goTo } from '../ui/shell';
import { CharacterId, GAME_H, GAME_W } from '../config';
import { Sfx } from '../audio/sfx';
import type { MatchResultInfo, MatchView } from '../net/match';
import { economy, MatchReward } from '../economy';
import { ARCHERS, ARROWS, BOWS, ChestTier, CHESTS, STARTER_GEAR } from '../economy/data';
import { liveTours } from '../economy/tunables';
import { clearActiveMatch, formatNumber, profile, recordAbandon } from '../state/save';
import { flagEmoji } from '../state/country';
import { account } from '../account/account';
import { friendOffer } from '../economy/social';
import { social } from '../social';
import { bodyText, CSS, gameLabel } from '../ui/theme';
import { addPanel, coinStackTexture, loadPhoto, roundTexture } from '../ui/paint';
import { BLEED_X, BLEED_Y, coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { Button, makeButton, currencyBar, toast } from '../ui/widgets';
import { chestImage } from '../ui/chests';
import { buttonCase } from '../ui/textCase';
import { adReward, watchAd } from '../ui/watchAd';

// Face-off layout (1920×1080 safe area), after Cricket League's match result.
const LEFT_X = GAME_W / 2 - 420;
const RIGHT_X = GAME_W / 2 + 420;
const AVATAR_Y = 440;
const SCORE_Y = 700;
const REMATCH_Y = 815;
const REWARD_Y = 850;
const FRIEND_Y = 930;
const CONTINUE_Y = 975;
import type { GameSceneData, MatchResult } from './GameScene';

/**
 * Match result, Cricket League style: tour badge, the two players face to face with WINNER over the
 * winner and the scores under them, then the rewards one beat at a time, then Continue / Rematch.
 * In online play it also keeps the connection alive and runs the rematch vote.
 */
export class ResultScene extends Phaser.Scene implements MatchView {
  private r!: MatchResult;
  private rematchBtn: Button | null = null;
  private rematchNote!: Phaser.GameObjects.Text;
  private wallet!: Phaser.GameObjects.Container;

  constructor() {
    super('Result');
  }

  create(r: MatchResult) {
    this.r = r;
    this.rematchBtn = null;
    this.rewardItems = [];

    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, r.won ? 'bg_victory' : 'bg_defeat'));
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W + 2 * BLEED_X, GAME_H + 2 * BLEED_Y, 0x000000, 0.3);
    this.cameras.main.fadeIn(350, 10, 14, 28);
    this.wallet = currencyBar(this, screenEdges(this).right - 40, 66);
    pinToEdge(this, 'right', this.wallet);
    pinToEdge(this, 'top', this.wallet);
    if (r.won) Sfx.victory();
    else Sfx.defeat();

    // Cricket League-style face-off: tour badge, the two players with WINNER over one, VS, scores.
    this.tourBadge(GAME_W / 2, 150);
    const why = this.reasonText(r);
    if (why) this.add.text(GAME_W / 2, 292, why, { ...bodyText(26, CSS.white, 800), stroke: CSS.ink, strokeThickness: 5 }).setOrigin(0.5);
    const winner = r.draw ? -1 : r.won ? 0 : 1;
    this.player(LEFT_X, profile.displayName || 'You', r.character, profile.level, profile.country, winner === 0, true);
    this.player(RIGHT_X, r.opponent.name, r.opponent.character, r.opponent.level, '', winner === 1, false, r.opponent.uid);
    this.score(LEFT_X, r.scores[0], 0);
    this.score(RIGHT_X, r.scores[1], 1);
    const vs = this.add
      .text(GAME_W / 2, AVATAR_Y + 10, 'VS', { ...gameLabel(130, '#3d8bff'), fontStyle: 'italic 700', stroke: '#ffffff', strokeThickness: 12 })
      .setOrigin(0.5)
      .setScale(2.4)
      .setAlpha(0);
    this.tweens.add({ targets: vs, scale: 1, alpha: 1, duration: 360, delay: 250, ease: 'Back.Out' });
    if (r.draw) this.add.text(GAME_W / 2, AVATAR_Y - 190, 'DRAW', gameLabel(56, CSS.goldTitle)).setOrigin(0.5);
    const acc = r.shots ? Math.round((r.hits / r.shots) * 100) : 0;
    this.add
      .text(GAME_W / 2, SCORE_Y, `Hits ${r.hits}/${r.shots}\n${acc}%  ·  ${r.headshots} headshot${r.headshots === 1 ? '' : 's'}`, {
        ...bodyText(22, CSS.white, 800),
        align: 'center',
        stroke: CSS.ink,
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    if (r.gear && (r.gear.bow !== STARTER_GEAR.bow || r.gear.arrow !== STARTER_GEAR.arrow) && r.mode !== 'cpu') {
      // What the match was played with and what is left of it (Starter is unlimited).
      const left = (n: number) => (Number.isFinite(n) ? `${n} left` : '');
      const parts = [
        r.gear.bow !== STARTER_GEAR.bow ? `${BOWS[r.gear.bow].name} ${left(economy.bowCount(r.gear.bow))}` : '',
        r.gear.arrow !== STARTER_GEAR.arrow ? `${ARROWS[r.gear.arrow].name} ${left(economy.arrowCount(r.gear.arrow))}` : '',
      ].filter(Boolean);
      this.add.text(GAME_W / 2, SCORE_Y + 58, parts.join('  ·  '), { ...bodyText(22, CSS.white, 800), align: 'center', stroke: CSS.ink, strokeThickness: 4 }).setOrigin(0.5);
    }

    // Signed in, the server decides the reward — show a placeholder until it answers.
    // An online win can take a few seconds: the server waits for the opponent's report too.
    const waitText = r.mode === 'online' && r.won ? 'Confirming result…' : '…';
    const pending = this.add.text(GAME_W / 2, REWARD_Y, waitText, gameLabel(waitText === '…' ? 48 : 36, CSS.tertiary)).setOrigin(0.5);

    // Buttons: Continue in the middle, Rematch under the opponent's score. They appear once the
    // rewards have played (or after a few seconds, whatever happens), but exist from the start so a
    // rematch offer that arrives early still lands on the button.
    // A left bot match ends like a left online duel: FIND MATCH, never an instant rematch.
    const canRematch = r.mode === 'online' ? !!r.online && r.reason === 'score' : r.reason !== 'abandon';
    const side = canRematch
      ? (this.rematchBtn = makeButton(this, RIGHT_X, REMATCH_Y, 290, 84, 'REMATCH', () => this.onRematch(), { skin: 'primary', size: 30 }))
      : makeButton(this, RIGHT_X, REMATCH_Y, 290, 84, 'FIND MATCH', () => this.go('Matchmaking'), { skin: 'primary', size: 30 });
    const cont = makeButton(this, GAME_W / 2, CONTINUE_Y, 440, 116, 'CONTINUE', () => this.toMenu(), { skin: 'primary', size: 46, shine: true });
    this.rematchNote = this.add
      .text(RIGHT_X, REMATCH_Y + 64, '', { ...bodyText(20, CSS.white, 800), stroke: CSS.ink, strokeThickness: 4 })
      .setOrigin(0.5);
    // "WATCH AD +N" for coins, only after a match that paid coins (ECONOMY.md §11.3); shown with the buttons.
    const adBtn = makeButton(this, GAME_W - RIGHT_X - 100, REMATCH_Y, 250, 84, 'WATCH AD', () => {
      if (!r.matchId) return;
      void watchAd(this, 'double', r.matchId).then((res) => {
        if (res.ok) adBtn.setVisible(false);
      });
    }, { skin: 'lime', size: 26 });
    adBtn.setVisible(false).setAlpha(0);
    const friend = this.friendButton(r);
    const finals: Phaser.GameObjects.Container[] = [side, cont, ...(friend ? [friend] : [])];
    finals.forEach((b) => b.setVisible(false).setAlpha(0));
    let shown = false;
    const showButtons = () => {
      if (shown || !this.sys.isActive()) return;
      shown = true;
      finals.forEach((b, k) => {
        b.setVisible(true);
        this.tweens.add({ targets: b, alpha: 1, y: { from: b.y + 30, to: b.y }, duration: 260, delay: k * 120, ease: 'Back.Out' });
      });
      const bonus = r.matchId ? adReward('double', r.matchId) : null;
      if (bonus) {
        adBtn.setLabel(`WATCH AD ${bonus}`);
        adBtn.setVisible(true);
        this.tweens.add({ targets: adBtn, alpha: 1, duration: 260, delay: 240 });
      }
    };
    this.time.delayedCall(6000, showButtons);

    void this.settle(r).then((rewards) => {
      if (!this.sys.isActive()) return;
      pending.destroy();
      this.playRewards(rewards, showButtons);
    });

    if (r.online) r.online.match.setView(this);
  }

  /** ADD FRIEND under REMATCH after an online or bot-fallback match (human and bot look the same). */
  private friendButton(r: MatchResult): Button | null {
    const uid = r.opponent.uid;
    if (!uid || r.friendly || !social.enabled || !social.view) return null;
    if (r.mode !== 'online' && r.mode !== 'bot') return null;
    let offer = friendOffer(social.view, uid);
    let busy = false;
    const label = () => ({ add: 'ADD FRIEND', sent: 'REQUEST SENT', accept: 'ACCEPT FRIEND', friends: 'FRIENDS' })[offer];
    const btn = makeButton(this, RIGHT_X, FRIEND_Y, 290, 72, label(), () => {
      if (busy || offer === 'sent' || offer === 'friends') return;
      busy = true;
      const done = offer === 'accept' ? social.respond(uid, true) : social.request({ uid }, { won: r.won, margin: r.scores[0] - r.scores[1] });
      void done.then((res) => {
        busy = false;
        if (!this.sys.isActive()) return;
        if (!res.ok) return toast(this, res.reason, CSS.danger);
        offer = res.friends ? 'friends' : 'sent';
        btn.setLabel(label());
      });
    }, { skin: 'lime', size: 26 });
    // A bot's quick answer lands while this screen is open. The global toast in ui/invite.ts stays silent on
    // Result (BUSY), so this is the only toast: no double.
    const offFriend = social.onNewFriend((u) => {
      if (!this.sys.isActive() || u !== uid) return;
      offer = 'friends';
      btn.setLabel(label());
      toast(this, `${r.opponent.name} accepted your request`, CSS.gold);
    });
    const offChange = social.onChange(() => {
      if (!this.sys.isActive() || !social.view) return;
      const next = friendOffer(social.view, uid);
      if (next === offer) return;
      offer = next;
      btn.setLabel(label());
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offFriend();
      offChange();
    });
    return btn;
  }

  /** Round tour emblem with a gold ring and the tour's name on a ribbon (CL's city badge). */
  private tourBadge(x: number, y: number) {
    const t = liveTours()[economy.tourIndex] ?? liveTours()[0]!;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.35).fillCircle(0, 8, 104);
    g.fillStyle(0x7a4a06, 1).fillCircle(0, 0, 104);
    g.fillStyle(0xffc933, 1).fillCircle(0, 0, 98);
    c.add(g);
    if (this.textures.exists(t.bg)) c.add(this.add.image(0, 0, roundTexture(this, t.bg, 180)));
    const name = this.add.text(0, 84, t.name, gameLabel(36)).setOrigin(0.5);
    const w = Math.max(220, name.width + 70);
    c.add(addPanel(this, 0, 84, w, 64, { top: '#ff7a3d', bottom: '#c2380f', radius: 16, border: 4, borderColor: '#ffd96a' }));
    c.add(name);
    c.setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 380, ease: 'Back.Out' });
  }

  /** One side of the face-off: round portrait, level star, flag, name plate, WINNER on top. */
  private player(x: number, name: string, char: CharacterId, level: number, country: string, winner: boolean, me: boolean, uid?: string) {
    const D = 230;
    const c = this.add.container(x, AVATAR_Y);
    const ring = this.add.graphics();
    ring.fillStyle(0x000000, 0.35).fillCircle(0, 8, D / 2 + 8);
    ring.fillStyle(winner ? 0xffc933 : 0xffffff, 1).fillCircle(0, 0, D / 2 + 8);
    c.add(ring);
    const key = this.textures.exists(`portrait_${char}`) ? `portrait_${char}` : ARCHERS[char].avatar;
    const face = this.add.image(0, 0, roundTexture(this, key, D, 0.3));
    c.add(face);
    // My Google photo, when signed in with one (same as the HOME profile tile).
    const url = me ? account.state.photoURL : null;
    if (url) {
      void loadPhoto(url).then((img) => {
        if (!img || !face.scene) return;
        const k = `photo_${url}`;
        if (!this.textures.exists(k)) this.textures.addImage(k, img);
        face.setTexture(roundTexture(this, k, D, 0.4));
      });
    }
    c.add(this.add.image(D * 0.36, D * 0.36, 'star').fitSize(78));
    c.add(this.add.text(D * 0.36, D * 0.36 + 2, String(level), gameLabel(level >= 100 ? 24 : 30)).setOrigin(0.5));
    if (country) {
      const f = this.add.graphics();
      f.fillStyle(0x0b1d4a, 0.9).fillRoundedRect(-D * 0.36 - 40, D * 0.36 - 26, 80, 54, 10);
      f.lineStyle(3, 0xffffff, 1).strokeRoundedRect(-D * 0.36 - 40, D * 0.36 - 26, 80, 54, 10);
      c.add([f, this.add.text(-D * 0.36, D * 0.36 + 1, flagEmoji(country), gameLabel(36)).setOrigin(0.5)]);
    }
    const plateY = D / 2 + 58;
    c.add(addPanel(this, 0, plateY, 340, 66, { top: '#3f8fff', bottom: '#1f56c8', radius: 14, border: 3, borderColor: '#9cc7ff' }));
    const nameT = this.add.text(0, plateY - 2, name, gameLabel(32)).setOrigin(0.5);
    nameT.setScale(Math.min(1, 300 / Math.max(1, nameT.width)));
    c.add(nameT);
    // Tap the opponent to see their profile (and add them as a friend).
    if (uid && this.r.mode !== 'cpu') {
      face.setInteractive({ useHandCursor: true }).on('pointerup', () => goTo(this, 'Profile', { uid, back: { key: 'Result', data: this.r } }));
    }
    c.setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 360, delay: me ? 80 : 160, ease: 'Back.Out' });
    if (winner) {
      const w = this.add.text(x, AVATAR_Y - D / 2 - 50, 'WINNER', gameLabel(52, '#ffc933')).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets: w, alpha: 1, y: { from: w.y - 30, to: w.y }, duration: 340, delay: 500, ease: 'Back.Out' });
      this.tweens.add({ targets: w, scale: 1.08, duration: 700, yoyo: true, repeat: -1, delay: 900, ease: 'Sine.InOut' });
    }
  }

  private score(x: number, n: number, k: number) {
    const t = this.add.text(x, SCORE_Y, String(n), gameLabel(120)).setOrigin(0.5).setAlpha(0).setScale(1.6);
    this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 300, delay: 420 + k * 120, ease: 'Back.Out' });
  }

  /**
   * The rewards, one beat at a time under the face-off: coins (+XP) fly into the wallet, a level-up
   * if any, then the chest earned with its name and tour. Ends on a compact summary row.
   */
  private playRewards(rewards: MatchReward | null, done: () => void) {
    const msg = this.noRewardText(rewards);
    const beats: ((next: () => void) => void)[] = [];
    if (msg || !rewards) {
      beats.push((next) => {
        const t = this.add.text(GAME_W / 2, REWARD_Y, msg ?? 'No rewards', gameLabel(!msg || msg === 'No rewards' ? 44 : 34, CSS.secondary)).setOrigin(0.5).setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, duration: 250 });
        this.time.delayedCall(500, next);
      });
    } else {
      beats.push((next) => this.coinsBeat(rewards, next));
      if (rewards.levelsGained > 0) beats.push((next) => this.levelBeat(rewards, next));
      if (rewards.chest) beats.push((next) => this.chestBeat(rewards.chest!, next));
      else if (rewards.chestSlotsFull || rewards.capped) {
        beats.push((next) => {
          const line = rewards.chestSlotsFull ? 'Chest slots full — open one to make room' : 'Daily reward limit reached — XP only today';
          // Just above Continue (top edge CONTINUE_Y - 58), clear of the "+XP" line (QA B13).
          const t = this.add.text(GAME_W / 2, CONTINUE_Y - 76, line, { ...bodyText(20, CSS.white, 800), stroke: CSS.ink, strokeThickness: 4 }).setOrigin(0.5);
          this.rewardItems.push(t);
          this.time.delayedCall(300, next);
        });
      }
      this.economyNotes(rewards);
    }
    let i = 0;
    const run = () => {
      if (!this.sys.isActive()) return;
      const beat = beats[i++];
      if (beat) beat(run);
      else {
        // Settle the coin row small so Continue has room under it.
        const coins = this.rewardItems[0];
        if (coins instanceof Phaser.GameObjects.Container && coins.scale > 0.75) {
          this.tweens.add({ targets: coins, scale: 0.72, y: REWARD_Y - 12, duration: 300, ease: 'Cubic.Out' });
        }
        done();
      }
    };
    run();
  }

  private rewardItems: Phaser.GameObjects.GameObject[] = [];

  /** Big coin stack and "+200" with a glow; coins fly to the wallet. XP sits beside it. */
  private coinsBeat(r: MatchReward, next: () => void) {
    const c = this.add.container(GAME_W / 2, REWARD_Y);
    const glow = this.add.image(-90, 0, 'glow').setDisplaySize(300, 260).setTint(0xfff2a0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.8);
    const stack = this.add.image(-90, 0, coinStackTexture(this)).fitSize(150);
    const amount = this.add.text(10, -4, '+0', gameLabel(80)).setOrigin(0, 0.5);
    c.add([glow, stack, amount]);
    if (r.xp) {
      const xp = this.add.text(10, 52, `+${r.xp} XP`, gameLabel(30, '#9fc2ff')).setOrigin(0, 0.5);
      c.add(xp);
    }
    c.setScale(0).setAlpha(0);
    this.rewardItems.push(c);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 320, ease: 'Back.Out' });
    this.tweens.add({ targets: glow, scale: glow.scale * 1.12, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const counter = { v: 0 };
    this.tweens.add({
      targets: counter,
      v: r.coins,
      duration: 700,
      delay: 250,
      onUpdate: () => amount.setText(`+${formatNumber(Math.round(counter.v))}`),
    });
    if (r.coins > 0) {
      Sfx.coins();
      const b = this.wallet.getBounds();
      const tx = b.right - Math.min(130, b.width * 0.3);
      const ty = b.centerY;
      for (let k = 0; k < 8; k++) {
        const coin = this.add.image(GAME_W / 2 - 90 + Phaser.Math.Between(-30, 30), REWARD_Y + Phaser.Math.Between(-20, 20), 'coin').fitSize(54).setDepth(20);
        const sx = coin.x;
        const sy = coin.y;
        const arc = Phaser.Math.Between(-160, -40);
        this.tweens.addCounter({
          from: 0,
          to: 1,
          delay: 500 + k * 60,
          duration: 620,
          ease: 'Quad.In',
          onUpdate: (t) => {
            const v = t.getValue() ?? 0;
            coin.setPosition(Phaser.Math.Linear(sx, tx, v), Phaser.Math.Linear(sy, ty, v) + Math.sin(v * Math.PI) * arc);
          },
          onComplete: () => {
            coin.destroy();
            if (k === 7 && this.wallet.active) this.tweens.add({ targets: this.wallet, scale: { from: 1.08, to: 1 }, duration: 180 });
          },
        });
      }
    }
    this.time.delayedCall(1500, next);
  }

  private levelBeat(r: MatchReward, next: () => void) {
    const gems = r.gems ? `  +${r.gems} gems` : '';
    const lv = this.add
      .text(GAME_W / 2, REWARD_Y - 110, `LEVEL UP!  LV ${profile.level}   +${formatNumber(r.levelUpCoins)} coins${gems}`, gameLabel(46, CSS.gold))
      .setOrigin(0.5)
      .setDepth(10)
      .setAlpha(0);
    Sfx.point();
    this.tweens.add({ targets: lv, alpha: 1, y: lv.y - 20, duration: 300, hold: 1300, yoyo: true, onComplete: () => lv.destroy() });
    this.time.delayedCall(1200, next);
  }

  /** The chest that was earned pops up over the coins with its name and tour, then settles small. */
  private chestBeat(tier: ChestTier, next: () => void) {
    const coins = this.rewardItems[0] as Phaser.GameObjects.Container | undefined;
    if (coins) this.tweens.add({ targets: coins, x: GAME_W / 2 - 260, scale: 0.7, duration: 300, ease: 'Cubic.Out' });
    const x = GAME_W / 2 + 170;
    const glow = this.add.image(x, REWARD_Y, 'glow').setDisplaySize(360, 320).setTint(CHESTS[tier].color).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    const chest = chestImage(this, x, REWARD_Y, tier, 190);
    const s = chest.scale;
    chest.setScale(0).setAngle(-12);
    const tour = liveTours()[economy.tourIndex] ?? liveTours()[0]!;
    const label = this.add
      .text(GAME_W / 2, REWARD_Y + 118, `${buttonCase(CHESTS[tier].label)} chest – ${buttonCase(tour.name)}`, gameLabel(46))
      .setOrigin(0.5)
      .setAlpha(0);
    this.rewardItems.push(glow, chest, label);
    Sfx.point();
    this.tweens.add({ targets: chest, scale: s, angle: 0, duration: 420, ease: 'Back.Out' });
    this.tweens.add({ targets: glow, alpha: 0.9, duration: 300 });
    this.tweens.add({ targets: glow, scale: glow.scale * 1.15, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 300 });
    this.tweens.add({ targets: label, alpha: 1, y: { from: label.y + 20, to: label.y }, duration: 280, delay: 200 });
    this.tweens.add({ targets: chest, y: chest.y - 10, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 420 });
    // Make room for Continue: the line moves up beside the chest once it has been read.
    this.time.delayedCall(1700, () => {
      if (!label.active) return;
      this.tweens.add({ targets: label, alpha: 0, duration: 250 });
      this.tweens.killTweensOf(chest);
      this.tweens.add({ targets: chest, scale: s * 0.72, y: REWARD_Y - 12, duration: 300, ease: 'Cubic.Out' });
      this.tweens.add({ targets: glow, scale: glow.scale * 0.7, y: REWARD_Y - 12, duration: 300, ease: 'Cubic.Out' });
      next();
    });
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
    // A win is no longer "unfinished" the moment it is reported: a held win's report keeps retrying
    // for a while, and an app closed meanwhile must not turn it into a loss at launch (QA B8).
    if (r.won) clearActiveMatch(r.matchId);
    return economy
      .reportMatch({
        mode: r.friendly ? 'friend' : r.mode, // a friendly duel pays XP only (ECONOMY.md §7)
        won: r.won,
        matchId: r.matchId,
        scores: r.scores,
        headshots: r.headshots,
        birds: r.birds,
      })
      .finally(() => clearActiveMatch(r.matchId)); // sent, held or queued: no longer "unfinished" (QA B8)
  }

  private reasonText(r: MatchResult) {
    if (r.reason === 'forfeit') return r.won ? 'Your opponent left the match' : '';
    if (r.reason === 'abandon') return 'You left or lost connection — counts as a loss';
    return '';
  }

  /** Why the strip shows no coins, or null when the match paid (anti-cheat spec §2–3). */
  private noRewardText(rewards: MatchReward | null): string | null {
    if (this.r.mode === 'cpu') return 'Practice — training only, no rewards';
    if (!rewards) return 'No rewards';
    if (rewards.pending) return 'Win reward arrives when confirmed';
    if (rewards.queued) return this.r.ticketed ? "Rewards when you're back online" : 'Offline — no rewards, result recorded';
    if (rewards.statsOnly) return 'No rewards for this match';
    if (rewards.limited === 'pair') return 'No coins vs this player again today';
    if (rewards.limited === 'flag') return 'No coins from bot matches right now';
    if (rewards.limited === 'integrity') return 'Rewards need the Google Play app';
    return null;
  }

  /** Finished challenges and a new tour, as toasts (ECONOMY.md §7–9). */
  private economyNotes(r: MatchReward) {
    r.completed.forEach((c, i) =>
      this.time.delayedCall(900 + i * 1400, () => toast(this, `Challenge complete: ${c}`, CSS.gold)),
    );
    if (r.newTour !== null) {
      const t = liveTours()[r.newTour]!;
      this.time.delayedCall(2600, () => toast(this, `New tour unlocked: ${t.name}  ×${t.mult.toFixed(2)} coins`, CSS.gold));
    }
  }

  private onRematch() {
    const r = this.r;
    if (r.online) {
      r.online.match.requestRematch();
      return;
    }
    const data: GameSceneData = { mode: r.mode, difficulty: r.difficulty, character: profile.character, opponent: r.mode === 'cpu' ? undefined : r.opponent, tour: economy.tourIndex, rematch: r.mode === 'bot' };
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
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data ?? {})); // fresh start (see goTo)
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
