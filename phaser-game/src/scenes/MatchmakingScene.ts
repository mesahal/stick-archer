import Phaser from 'phaser';
import { CHARACTERS, CharacterId, Difficulty, GAME_H, GAME_W } from '../config';
import { account } from '../account/account';
import { economy } from '../economy';
import { verifyLoadout } from '../economy/loadout';
import { loadoutNearPower, powerOf } from '../economy/stats';
import { Sfx } from '../audio/sfx';
import { createNetClient } from '../net/factory';
import { NetRefused } from '../net/photonClient';
import { MatchResultInfo, MatchView, OnlineMatch } from '../net/match';
import { BOT_FALLBACK_MS, PeerProfile, PLAYER_TTL_MS, PROTOCOL_VERSION } from '../net/protocol';
import type { NetClient } from '../net/types';
import { profile, randomPlayerName, rememberOpponent } from '../state/save';
import { bodyText, COLORS, CSS, gameLabel } from '../ui/theme';
import { coverBackground } from '../ui/view';
import { archerAvatar, makeButton, toast } from '../ui/widgets';
import { goTo } from '../ui/shell';
import type { GameSceneData, OpponentInfo } from './GameScene';

/** How long a friendly duel waits for the friend to enter the private room. */
const PRIVATE_WAIT_MS = 30_000;

const CONNECT_TIMEOUT_MS = 6_000;

/**
 * Finds an online opponent (docs/ONLINE_AND_ACCOUNTS.md §2 "Matchmaking"):
 * join a random room or open one; after 10 s alone, close the room (so nobody can join late),
 * then start a bot match shown as a player (owner decision, DECISIONS).
 */
export class MatchmakingScene extends Phaser.Scene implements MatchView {
  private net: NetClient | null = null;
  private match: OnlineMatch | null = null;
  private elapsed = 0;
  /** Friendly duel: the invite's private room (no strangers, no bot). */
  private privateRoom: string | null = null;
  private state: 'connecting' | 'searching' | 'found' | 'leaving' | 'offline' = 'connecting';
  private status!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private oppName!: Phaser.GameObjects.Text;
  private oppAvatar!: Phaser.GameObjects.Image;
  private spinner!: Phaser.GameObjects.Graphics;
  private ui: Phaser.GameObjects.GameObject[] = [];
  private shuffleT = 0;

  constructor() {
    super('Matchmaking');
  }

  /** Server-signed loadout (anti-cheat); null without accounts or connection. */
  private loadout: string | null = null;

  private me(): PeerProfile {
    return {
      uid: account.playerId(),
      name: profile.displayName,
      level: profile.level,
      character: profile.character,
      archerLevel: economy.archer(profile.character).level,
      ...(this.loadout ? { loadout: this.loadout } : {}),
    };
  }

  /** The opponent's level from their signed loadout; level 1 if it's missing or forged. Unchecked without a key. */
  private async opponentLevel(p: PeerProfile): Promise<number> {
    const raw = import.meta.env.VITE_LOADOUT_PUBLIC_JWK as string | undefined;
    if (!raw || !economy.serverMode) return p.archerLevel ?? 1;
    const claim = await verifyLoadout(p.loadout, JSON.parse(raw) as JsonWebKey, { uid: p.uid, archer: p.character }, Date.now());
    return claim?.level ?? 1;
  }

  create(data?: { privateRoom?: string; friendUid?: string }) {
    this.privateRoom = data?.privateRoom ?? null;
    this.elapsed = 0;
    this.state = 'connecting';
    this.match = null;
    this.ui = [];
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, 'menu_bg'));
    this.cameras.main.fadeIn(250, 10, 14, 28);

    this.add.text(GAME_W / 2, 170, this.privateRoom ? 'FRIENDLY DUEL' : 'ONLINE DUEL', gameLabel(96, CSS.goldTitle)).setOrigin(0.5);
    this.status = this.add.text(GAME_W / 2, 270, 'Connecting…', bodyText(30, CSS.secondary, 800)).setOrigin(0.5);

    // Me vs ?
    const card = (x: number, char: CharacterId, name: string, color: number) => {
      this.add.circle(x, 520, 120, color);
      const img = archerAvatar(this, x, 520, char, 210);
      const t = this.add.text(x, 690, name, gameLabel(40)).setOrigin(0.5);
      return { img, t };
    };
    card(GAME_W / 2 - 360, profile.character, profile.displayName, COLORS.gold);
    this.add.text(GAME_W / 2 - 360, 740, `LV ${profile.level}`, bodyText(24, CSS.secondary, 800)).setOrigin(0.5);
    this.add.text(GAME_W / 2, 520, 'VS', gameLabel(110)).setOrigin(0.5);
    const opp = card(GAME_W / 2 + 360, 'soldier', '???', COLORS.gem);
    this.oppAvatar = opp.img.setAlpha(0.35);
    this.oppName = opp.t;
    this.spinner = this.add.graphics({ x: GAME_W / 2 + 360, y: 520 });
    this.spinner.lineStyle(12, COLORS.gold, 1).beginPath().arc(0, 0, 70, 0, Math.PI * 1.4).strokePath();
    this.timerText = this.add.text(GAME_W / 2 + 360, 740, '0:00', bodyText(24, CSS.secondary, 800)).setOrigin(0.5);

    this.ui.push(makeButton(this, GAME_W / 2, 930, 360, 100, 'CANCEL', () => this.cancel(), { skin: 'danger', icon: 'close' }));
    void this.start();
  }

  private async start() {
    const net = createNetClient();
    this.net = net;
    this.loadout = null;
    const loadout = economy.issueLoadout(); // signed while we connect
    net.on('connection', (s) => {
      if (s === 'lost' && this.state !== 'found') this.showOffline();
    });
    const connected = await Promise.race([
      net.connect(this.me().uid).then(
        () => 'ok' as const,
        (e) => (e instanceof NetRefused ? ('refused' as const) : ('failed' as const)),
      ),
      new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), CONNECT_TIMEOUT_MS)),
    ]);
    if (!this.scene.isActive() || this.state === 'leaving') return;
    if (connected === 'refused') {
      // Photon is full (plan's player limit) or didn't accept the login: a public duel plays the
      // disguised bot, as when nobody is found; a friendly duel can't happen.
      net.disconnect();
      this.net = null;
      if (this.privateRoom) return this.showOffline('Online play is busy right now. Try again soon');
      return this.startBot();
    }
    if (connected !== 'ok') return this.showOffline();
    this.loadout = await loadout;
    // The player may have cancelled while we waited (TS narrowed state before the await).
    if (!this.scene.isActive() || (this.state as string) === 'leaving') return;

    this.state = 'searching';
    this.status.setText(this.privateRoom ? 'Waiting for your friend…' : 'Finding an opponent…');
    net.on('actorJoined', () => this.onPaired());
    try {
      // One queue per tour (ECONOMY.md §5); the Power band arrives with the server version.
      // A friendly duel meets in the invite's own room; strangers can never match into it.
      const version = this.privateRoom ? `${PROTOCOL_VERSION}:p:${this.privateRoom}` : `${PROTOCOL_VERSION}:t${economy.tourIndex}`;
      await net.joinRandomOrCreate({ version, ttlMs: PLAYER_TTL_MS, props: { ...this.me() } });
    } catch {
      return this.showOffline();
    }
    if (net.actors().length >= 2) this.onPaired();
  }

  update(_t: number, dtMs: number) {
    this.spinner.rotation += dtMs * 0.004;
    if (this.state !== 'searching') return;

    this.elapsed += dtMs;
    const s = Math.floor(this.elapsed / 1000);
    this.timerText.setText(`0:${String(s).padStart(2, '0')}`);
    // Avatar shuffle while searching.
    this.shuffleT += dtMs;
    if (this.shuffleT > 350) {
      this.shuffleT = 0;
      this.oppAvatar.setTexture(Math.random() < 0.5 ? 'avatar_p1' : 'avatar_p2');
    }

    if (this.privateRoom) {
      if (this.elapsed >= PRIVATE_WAIT_MS) this.friendNoShow();
    } else if (this.elapsed >= BOT_FALLBACK_MS) void this.fallbackToBot();
  }

  /** The friend never arrived in the private room: back to FRIENDS (no bot for friendly duels). */
  private friendNoShow() {
    this.state = 'leaving';
    this.net?.leave();
    this.net?.disconnect();
    toast(this, "Your friend didn't join", CSS.danger);
    this.time.delayedCall(1200, () => goTo(this, 'Friends'));
  }

  /** M1/M2: close the room first; if a human slipped in meanwhile, play them instead. */
  private async fallbackToBot() {
    if (this.state !== 'searching' || !this.net) return;
    this.state = 'leaving';
    this.net.closeRoom();
    await new Promise((r) => setTimeout(r, 400));
    if (this.net.actors().length >= 2) {
      this.state = 'searching';
      this.onPaired();
      return;
    }
    this.net.leave();
    this.net.disconnect();
    this.net = null;
    this.startBot();
  }

  private onPaired() {
    if (!this.net || this.match || (this.state !== 'searching' && this.state !== 'leaving')) return;
    if (this.net.actors().length < 2) return;
    this.state = 'found';
    const opp = this.net.actors().find((a) => a.actorId !== this.net!.actorId)!;
    const p = opp.props as unknown as PeerProfile;
    rememberOpponent(p.uid, p.name);
    this.showOpponent(p.name, p.level, p.character);
    const match = new OnlineMatch(this.net, this.me(), this);
    this.match = match;
    void this.opponentLevel(p).then((lvl) => {
      if (this.match !== match) return;
      match.setOpponentLevel(lvl);
      match.begin(); // host starts round 1 with the checked level; the guest waits for it
    });
  }

  private showOpponent(name: string, level: number, character: CharacterId) {
    Sfx.point();
    this.status.setText('Opponent found!');
    this.spinner.setVisible(false);
    this.oppAvatar.setTexture(CHARACTERS[character].avatar).setAlpha(1);
    const tint = CHARACTERS[character].tint;
    if (tint !== null) this.oppAvatar.setTint(tint);
    else this.oppAvatar.clearTint();
    this.oppName.setText(name);
    this.timerText.setText(`LV ${level}`);
  }

  private startBot() {
    const level = Math.max(1, profile.level + Phaser.Math.Between(-1, 1));
    // The bot brings an archer within ±5% of your Power (ECONOMY.md §5).
    const loadout = loadoutNearPower(powerOf(profile.character, economy.archer(profile.character).level));
    const opponent: OpponentInfo = { name: randomPlayerName(), level, character: loadout.id, archerLevel: loadout.level };
    this.state = 'found';
    this.showOpponent(opponent.name, opponent.level, opponent.character);
    const difficulty: Difficulty = profile.level >= 10 ? 'hard' : profile.level >= 3 ? 'normal' : 'easy';
    const data: GameSceneData = { mode: 'bot', difficulty, character: profile.character, opponent, tour: economy.tourIndex };
    this.time.delayedCall(1200, () => this.go('Game', data));
  }

  private showOffline(message = "You're offline — online duels need an internet connection") {
    if (this.state === 'offline' || this.state === 'found') return;
    this.state = 'offline';
    this.net?.disconnect();
    this.net = null;
    this.status.setText(message);
    this.spinner.setVisible(false);
    this.ui.forEach((o) => o.destroy());
    makeButton(this, GAME_W / 2 - 220, 930, 400, 100, 'VS COMPUTER', () => {
      const data: GameSceneData = { mode: 'cpu', difficulty: profile.difficulty, character: profile.character };
      this.go('Game', data);
    }, { skin: 'lime', icon: 'robot' });
    makeButton(this, GAME_W / 2 + 220, 930, 360, 100, 'BACK', () => this.go('Menu'), { skin: 'primary', icon: 'back' });
  }

  /** Also the Android back button (src/native/back.ts). */
  cancel() {
    this.state = 'leaving';
    this.match?.dispose();
    if (this.net) {
      this.net.leave();
      this.net.disconnect();
    }
    this.go('Menu');
  }

  private go(scene: string, data?: object) {
    this.cameras.main.fadeOut(250, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data));
  }

  // ── MatchView while waiting for round 1 ──────────────────────────────────
  roundStart(info: { round: number; seed: number; startAt: number; scores: [number, number] }) {
    if (!this.match || !this.net) return;
    const opp = this.net.actors().find((a) => a.actorId !== this.net!.actorId);
    const p = opp?.props as unknown as PeerProfile;
    const data: GameSceneData = {
      mode: 'online',
      difficulty: 'normal',
      character: profile.character,
      // archerLevel from the match: the level checked against the opponent's signed loadout.
      opponent: { name: p?.name ?? 'Opponent', level: p?.level ?? 1, character: p?.character ?? 'soldier', archerLevel: this.match.opponent?.archerLevel ?? 1 },
      tour: economy.tourIndex,
      online: { match: this.match, net: this.net, firstRound: info },
      friendly: this.privateRoom !== null,
    };
    // setTimeout, not the scene clock: it must fire even if this tab is in the background.
    setTimeout(() => this.scene.start('Game', data), 700);
  }

  matchEnd(_r: MatchResultInfo) {
    // The opponent vanished before round 1: search again.
    toast(this, 'Opponent left — searching again');
    this.match?.dispose();
    this.net?.leave();
    this.net?.disconnect();
    this.time.delayedCall(900, () => this.scene.restart());
  }

  remoteCharge() {}
  remoteFire() {}
  hit() {}
  roundEnd() {}
  opponentStatus() {}
  selfConnection() {}
  rematch() {}
}
