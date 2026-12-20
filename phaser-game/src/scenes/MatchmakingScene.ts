import Phaser from 'phaser';
import { featureOn, sitKey } from '../state/features';
import { CHARACTERS, CharacterId, Difficulty, GAME_H, GAME_W } from '../config';
import { ARCHER_IDS, archerOrUnknown, Gear, isArrowId, isBowId, STARTER_GEAR } from '../economy/data';
import { account } from '../account/account';
import { economy } from '../economy';
import { verifyLoadout } from '../economy/loadout';
import { loadoutNearPower, powerOf } from '../economy/stats';
import { Sfx } from '../audio/sfx';
import { createNetClient } from '../net/factory';
import { NetRefused } from '../net/photonClient';
import { MatchResultInfo, MatchView, OnlineMatch } from '../net/match';
import { botFallbackMs, PeerProfile, PLAYER_TTL_MS, PROTOCOL_VERSION } from '../net/protocol';
import type { NetClient } from '../net/types';
import { profile, randomPlayerName, rememberOpponent } from '../state/save';
import { CSS, gameLabel, plainLabel } from '../ui/theme';
import { gearLine } from '../ui/gear';
import { addPanel, roundTexture } from '../ui/paint';
import { coverBackground, pinToEdge, screenEdges } from '../ui/view';
import { backButton, currencyBar, makeButton, toast } from '../ui/widgets';
import { goTo } from '../ui/shell';
import type { GameSceneData, OpponentInfo } from './GameScene';

/** How long a friendly duel waits for the friend to enter the private room. */
const PRIVATE_WAIT_MS = 30_000;
/** The device says it has no network (browsers and WebViews flip this at once; sockets lag). */
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

const CONNECT_TIMEOUT_MS = 6_000;
/** How long a friend challenge to a server bot waits before "Opponent found": a human friend's connect + join + level check takes about this long. */
const FRIEND_BOT_WAIT_MS = [1_800, 5_200] as const;
/** Ratchet clicks per archer face that rolls past the matchmaking reel. */
const REEL_TEETH = 3;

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
  /** The friend being challenged (a friend the server plays has a local room, `l:…`). */
  private friendUid: string | null = null;
  /** 'pickingBot': nobody found, waiting for the server's bot (the reel keeps spinning). */
  private state: 'connecting' | 'searching' | 'pickingBot' | 'found' | 'leaving' | 'offline' = 'connecting';
  private status!: Phaser.GameObjects.Text;
  private oppName!: Phaser.GameObjects.Text;
  private oppStar!: Phaser.GameObjects.Container;
  /** Two portraits scrolling down through the opponent's ring while searching (a slot reel). */
  private reel: Phaser.GameObjects.Image[] = [];
  private reeling = false;
  /** Reel travel (px) since the last ratchet click; clicks come REEL_TEETH times per face. */
  private reelTravel = 0;
  private spinner!: Phaser.GameObjects.Graphics;
  private ui: Phaser.GameObjects.GameObject[] = [];
  /** This search's wait before the bot takes the seat: about 8–28 s (usually 10–14), never the same twice in a row. */
  private botAfterMs = 0;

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
      ...economy.gear,
      ...(this.loadout ? { loadout: this.loadout } : {}),
    };
  }

  /**
   * The opponent's level and gear from their signed loadout; level 1 and Starter gear if it's
   * missing or forged. Unchecked without a key.
   */
  private async opponentLevel(p: PeerProfile): Promise<{ level: number; gear: Gear }> {
    const raw = import.meta.env.VITE_LOADOUT_PUBLIC_JWK as string | undefined;
    if (!raw || !economy.serverMode) {
      return { level: p.archerLevel ?? 1, gear: { bow: isBowId(p.bow) ? p.bow : STARTER_GEAR.bow, arrow: isArrowId(p.arrow) ? p.arrow : STARTER_GEAR.arrow } };
    }
    const claim = await verifyLoadout(p.loadout, JSON.parse(raw) as JsonWebKey, { uid: p.uid, archer: p.character }, Date.now());
    return claim ? { level: claim.level, gear: { bow: claim.bow ?? STARTER_GEAR.bow, arrow: claim.arrow ?? STARTER_GEAR.arrow } } : { level: 1, gear: STARTER_GEAR };
  }

  create(data?: { privateRoom?: string; friendUid?: string }) {
    this.privateRoom = data?.privateRoom ?? null;
    this.friendUid = data?.friendUid ?? null;
    this.going = false;
    this.elapsed = 0;
    this.botAfterMs = botFallbackMs();
    this.state = 'connecting';
    this.match = null;
    this.ui = [];
    // The tour's own arena behind everything, darkened so the portraits and labels read.
    const tour = economy.tour;
    coverBackground(this, this.add.image(GAME_W / 2, GAME_H / 2, tour.bg));
    const shade = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 2, GAME_H * 2, 0x0a1430, 0.45);
    shade.setDepth(-1);
    this.children.sendToBack(shade);
    this.children.sendToBack(this.children.list.find((o) => o instanceof Phaser.GameObjects.Image && o.texture.key === tour.bg)!);
    this.cameras.main.fadeIn(250, 10, 14, 28);

    const edge = screenEdges(this);
    pinToEdge(this, 'right', currencyBar(this, edge.right - 40, 66));

    // Tour medallion + name ribbon (a friendly duel says so instead).
    const cx = GAME_W / 2;
    this.add.circle(cx, 118, 84, 0xffd75a).setStrokeStyle(6, 0x8a5a00);
    this.add.image(cx, 118, roundTexture(this, tour.bg, 156, 0.8));
    addPanel(this, cx, 214, 420, 70, { top: '#ffd75a', bottom: '#e09a1c', radius: 20, border: 4, borderColor: '#8a5a00' });
    this.add.text(cx, 210, this.privateRoom ? 'FRIENDLY DUEL' : tour.name, gameLabel(40)).setOrigin(0.5);

    // Me  VS  them: a big round portrait each, level star, name pill.
    const PX = 440;
    const PY = 500;
    const R = 150;
    const ring = (x: number, level: number, name: string) => {
      this.add.circle(x, PY, R).setStrokeStyle(10, 0xffffff);
      const star = this.add.container(x + R * 0.72, PY + R * 0.72);
      star.add([this.add.image(0, 0, 'star').fitSize(92), this.add.text(0, 2, String(level), gameLabel(level >= 10 ? 30 : 36)).setOrigin(0.5)]);
      addPanel(this, x, PY + R + 70, 400, 70, { top: '#3d7bf0', bottom: '#1f4fc0', radius: 22, border: 3, borderColor: 'rgba(255,255,255,0.85)' });
      const t = this.add.text(x, PY + R + 68, name, gameLabel(36)).setOrigin(0.5);
      if (t.width > 370) t.setScale(370 / t.width);
      return { t, star };
    };

    const meX = cx - PX;
    this.add.circle(meX, PY + 10, R + 10, 0x000000, 0.35);
    const myMask = this.make.graphics({ x: 0, y: 0 }, false).fillCircle(meX, PY, R).createGeometryMask();
    this.setFace(this.add.image(meX, PY, '').setDisplaySize(R * 2, R * 2).setMask(myMask), profile.character);
    ring(meX, profile.level, profile.displayName);

    const vs = this.add.text(cx, PY, 'VS', { ...gameLabel(160, '#ffffff'), fontStyle: 'italic 700', stroke: '#1d4fc4', strokeThickness: 16 }).setOrigin(0.5);
    this.tweens.add({ targets: vs, scale: 1.06, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // The opponent: random archers scroll down through the ring until someone is found.
    const oppX = cx + PX;
    this.add.circle(oppX, PY + 10, R + 10, 0x000000, 0.35);
    this.add.circle(oppX, PY, R, 0x16306b);
    const mask = this.make.graphics({ x: 0, y: 0 }, false).fillCircle(oppX, PY, R).createGeometryMask();
    this.reel = [0, 1].map((k) => {
      const img = this.add.image(oppX, PY - k * R * 2, '').setDisplaySize(R * 2, R * 2).setMask(mask);
      this.setReelFace(img);
      return img;
    });
    this.reeling = true;
    const opp = ring(oppX, 1, 'Searching…');
    this.oppName = opp.t;
    this.oppStar = opp.star.setVisible(false);
    this.spinner = this.add.graphics({ x: oppX, y: PY });
    this.spinner.lineStyle(10, 0xffd75a, 1).beginPath().arc(0, 0, R + 22, 0, Math.PI * 1.3).strokePath();

    // Status banner across the bottom.
    addPanel(this, cx, 960, 980, 92, { top: 'rgba(29,79,196,0.92)', bottom: 'rgba(16,44,120,0.92)', radius: 46, border: 3, borderColor: 'rgba(255,255,255,0.6)', shadow: false });
    this.status = this.add.text(cx, 956, 'Connecting…', gameLabel(40)).setOrigin(0.5);

    const back = backButton(this, edge.left + 80, GAME_H - 80, () => this.cancel());
    pinToEdge(this, 'left', back);
    this.ui.push(back);
    // A challenge to a friend the server plays has no Photon room: a local match against the AI with a friendly ticket.
    if (!featureOn('online')) this.onlineOff();
    else if (this.privateRoom?.startsWith('l:') && this.friendUid) void this.startFriendBot(this.friendUid);
    else void this.start();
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
      // Look like any other search, then the bot after the same random wait (fallbackToBot).
      this.state = 'searching';
      this.status.setText('Searching for opponents…');
      return;
    }
    if (connected !== 'ok') return this.showOffline();
    this.loadout = await loadout;
    // The player may have cancelled while we waited (TS narrowed state before the await).
    if (!this.scene.isActive() || (this.state as string) === 'leaving') return;

    this.state = 'searching';
    this.status.setText(this.privateRoom ? 'Waiting for your friend…' : 'Searching for opponents…');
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

  /** An archer's face on a round slot: their own bust portrait, else the tinted placeholder avatar. */
  private setFace(img: Phaser.GameObjects.Image, id: CharacterId) {
    const size = img.displayWidth;
    const portrait = `portrait_${id}`;
    const own = this.textures.exists(portrait);
    img.setTexture(own ? portrait : CHARACTERS[id].avatar).setDisplaySize(size, size);
    const tint = own ? null : CHARACTERS[id].tint;
    if (tint !== null) img.setTint(tint);
    else img.clearTint();
    return img;
  }

  /** A random archer on one reel image (any archer, owned or not), never the face just above it. */
  private setReelFace(img: Phaser.GameObjects.Image, id?: CharacterId) {
    const shown = this.reel.filter((r) => r !== img).map((r) => r.getData('id') as CharacterId);
    const pick = id ?? Phaser.Utils.Array.GetRandom(ARCHER_IDS.filter((a) => !shown.includes(a)));
    img.setData('id', pick);
    this.setFace(img, pick);
  }

  update(_t: number, dtMs: number) {
    this.spinner.rotation += dtMs * 0.004;
    if (this.reeling) {
      // Scroll down; a face that leaves the bottom wraps to the top with a new random archer.
      const size = this.reel[0].displayHeight;
      const step = dtMs * 1.4;
      for (const r of this.reel) {
        r.y += step;
        if (r.y >= this.spinner.y + size) {
          r.y -= 2 * size;
          this.setReelFace(r);
        }
      }
      // A ratchet with several teeth per face (~15 clicks a second), not one click per face.
      this.reelTravel += step;
      const tooth = size / REEL_TEETH;
      if (this.reelTravel >= tooth) {
        this.reelTravel %= tooth; // a long frame still clicks once, not in a burst
        Sfx.reelTick();
      }
    }
    if (this.state !== 'searching') return;

    this.elapsed += dtMs;
    if (this.privateRoom) {
      if (this.elapsed >= PRIVATE_WAIT_MS) this.friendNoShow();
    } else if (this.elapsed >= this.botAfterMs) void this.fallbackToBot();
  }

  /**
   * The owner switched online duels off (config/features.online). A public search still looks like any other and
   * ends with the server's bot, exactly as when Photon is full; a friend duel can't happen, so it goes back to FRIENDS.
   */
  private onlineOff() {
    if (this.privateRoom) {
      this.state = 'leaving';
      toast(this, 'Online duels are switched off right now', CSS.danger);
      this.time.delayedCall(1400, () => goTo(this, 'Friends'));
      return;
    }
    this.state = 'searching';
    this.status.setText('Searching for opponents…');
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
    if (this.state !== 'searching') return;
    // Offline now (the match socket can take seconds to notice): a bot match would open on
    // "reconnecting" and end as a loss by leaving without a shot fired (QA B6).
    if (isOffline()) return this.showOffline();
    if (!this.net) return void this.startBot(); // never connected (Photon busy): nothing to close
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
    void this.startBot();
  }

  private onPaired() {
    if (!this.net || this.match || (this.state !== 'searching' && this.state !== 'leaving')) return;
    if (this.net.actors().length < 2) return;
    this.state = 'found';
    const opp = this.net.actors().find((a) => a.actorId !== this.net!.actorId)!;
    const p = opp.props as unknown as PeerProfile;
    rememberOpponent(p.uid, p.name);
    this.showOpponent(p.name, p.level, archerOrUnknown(p.character));
    const match = new OnlineMatch(this.net, this.me(), this);
    match.sitFeature = featureOn(sitKey('online', !!this.privateRoom)); // used only if this phone is the host
    this.match = match;
    void this.opponentLevel(p).then(({ level, gear }) => {
      if (this.match !== match) return;
      match.setOpponentLevel(level, gear);
      match.begin(); // host starts round 1 with the checked level; the guest waits for it
    });
  }

  private showOpponent(name: string, level: number, character: CharacterId) {
    Sfx.point();
    this.status.setText('Opponent found! Get ready');
    const g = economy.gear;
    if (g.bow !== STARTER_GEAR.bow || g.arrow !== STARTER_GEAR.arrow) {
      const t = this.add.text(GAME_W / 2, this.status.y - 78, `Your gear: ${gearLine(g)}`, { ...plainLabel(28, CSS.white), stroke: CSS.ink, strokeThickness: 5 }).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, duration: 300 });
      this.ui.push(t);
    }
    this.spinner.setVisible(false);
    // Stop the reel on their archer, centred, with a little bounce.
    this.reeling = false;
    const [face, other] = this.reel;
    other.setVisible(false);
    this.setReelFace(face, character);
    this.tweens.add({ targets: face, y: { from: this.spinner.y - 40, to: this.spinner.y }, duration: 320, ease: 'Back.Out' });
    this.oppName.setText(name).setScale(1);
    this.oppName.setScale(Math.min(1, 370 / this.oppName.width));
    (this.oppStar.list[1] as Phaser.GameObjects.Text).setText(String(level));
    this.oppStar.setVisible(true);
  }

  /**
   * Nobody found: play a bot. Signed in, the server hands out one of its bot players (with the
   * match ticket) so the result lands on that bot's real record; otherwise a made-up opponent.
   */
  private async startBot() {
    this.state = 'pickingBot';
    const server = await economy.startBotMatch();
    if (this.state !== 'pickingBot' || !this.scene.isActive()) return; // backed out meanwhile
    if (isOffline()) {
      this.state = 'searching'; // showOffline ignores a search that already found someone
      return this.showOffline();
    }
    let opponent: OpponentInfo;
    if (server?.bot) {
      const b = server.bot;
      opponent = { name: b.name, level: b.level, character: archerOrUnknown(b.character), archerLevel: b.archerLevel, uid: b.uid, play: b.play };
      // Like a human opponent, it shows under RECENT OPPONENTS in FRIENDS (where it can be added).
      rememberOpponent(b.uid, b.name);
    } else {
      const level = Math.max(1, profile.level + Phaser.Math.Between(-1, 1));
      // The bot brings an archer within ±5% of your Power (ECONOMY.md §5).
      const loadout = loadoutNearPower(powerOf(profile.character, economy.archer(profile.character).level, economy.gear));
      opponent = { name: randomPlayerName(), level, character: loadout.id, archerLevel: loadout.level };
    }
    this.state = 'found';
    this.showOpponent(opponent.name, opponent.level, opponent.character);
    // It plays like a player of its level would.
    const difficulty: Difficulty = opponent.level >= 10 ? 'hard' : opponent.level >= 3 ? 'normal' : 'easy';
    const data: GameSceneData = {
      mode: 'bot', difficulty, character: profile.character, opponent, tour: economy.tourIndex, ...(server ? { ticket: server.matchId } : {}),
    };
    // Unless the player backed out in the meantime (cancel sets 'leaving').
    this.time.delayedCall(1200, () => this.state === 'found' && this.go('Game', data));
  }

  /** A challenge to a friend the server plays: a local match with a friendly ticket (XP only, docs ONLINE_AND_ACCOUNTS.md §2.1). */
  private async startFriendBot(friendUid: string) {
    this.state = 'pickingBot';
    // A human friend has to connect and join the private room first (a second or three, then the level check), so this
    // path says the same and takes about as long: the server's bot is ready at once, and an instant start gives it away.
    this.status.setText('Waiting for your friend…');
    const wait = new Promise<void>((done) => this.time.delayedCall(FRIEND_BOT_WAIT_MS[0] + Math.random() * (FRIEND_BOT_WAIT_MS[1] - FRIEND_BOT_WAIT_MS[0]), done));
    const [server] = await Promise.all([economy.startBotMatch(friendUid), wait]);
    if (this.state !== 'pickingBot' || !this.scene.isActive()) return; // backed out meanwhile
    if (!server?.bot) return this.showOffline('Could not start the match. Try again soon');
    const b = server.bot;
    const opponent: OpponentInfo = { name: b.name, level: b.level, character: archerOrUnknown(b.character), archerLevel: b.archerLevel, uid: b.uid, play: b.play };
    this.state = 'found';
    this.showOpponent(opponent.name, opponent.level, opponent.character);
    const difficulty: Difficulty = opponent.level >= 10 ? 'hard' : opponent.level >= 3 ? 'normal' : 'easy';
    const data: GameSceneData = { mode: 'bot', difficulty, character: profile.character, opponent, tour: economy.tourIndex, ticket: server.matchId };
    this.time.delayedCall(1200 + Math.random() * 900, () => this.state === 'found' && this.go('Game', data));
  }

  private showOffline(message = "You're offline — online duels need an internet connection") {
    if (this.state === 'offline' || this.state === 'found') return;
    this.state = 'offline';
    this.net?.disconnect();
    this.net = null;
    this.spinner.setVisible(false);
    this.reeling = false;
    this.oppName.setText('—');
    this.ui.forEach((o) => o.destroy());
    this.status.setText(message).setScale(Math.min(1, 940 / this.status.width));
    // Offline: the choices go in the middle, under VS.
    makeButton(this, GAME_W / 2, 720, 420, 100, 'VS COMPUTER', () => {
      const data: GameSceneData = { mode: 'cpu', difficulty: profile.difficulty, character: profile.character };
      this.go('Game', data);
    }, { skin: 'lime', icon: 'robot' });
    makeButton(this, GAME_W / 2, 840, 420, 100, 'BACK', () => this.go('Menu'), { skin: 'primary', icon: 'back' });
  }

  /** Another device took the account over (KickedScene): leave the room, go nowhere. */
  onKicked() {
    this.state = 'leaving';
    this.match?.dispose();
    this.net?.leave();
    this.net?.disconnect();
    this.net = null;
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

  /** Leaves this screen once: a second call (e.g. Cancel racing the match start) is ignored. */
  private going = false;
  private go(scene: string, data?: object) {
    if (this.going) return;
    this.going = true;
    this.cameras.main.fadeOut(250, 10, 14, 28);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(scene, data ?? {})); // fresh start (see goTo)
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
      opponent: { name: p?.name ?? 'Opponent', uid: p?.uid, level: p?.level ?? 1, character: archerOrUnknown(p?.character ?? 'soldier'), archerLevel: this.match.opponent?.archerLevel ?? 1, gear: this.match.gearOf(this.match.mySeat === 0 ? 1 : 0) },
      tour: economy.tourIndex,
      online: { match: this.match, net: this.net, firstRound: info },
      friendly: this.privateRoom !== null,
    };
    // setTimeout, not the scene clock: it must fire even if this tab is in the background.
    // Skipped if the player cancelled meanwhile, or the menu and the match would both run.
    setTimeout(() => this.state === 'found' && this.scene.isActive() && this.scene.start('Game', data), 700);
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
