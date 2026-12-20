import Phaser from 'phaser';
import { ARENA, ARROW, CharacterId, DAMAGE, Difficulty, ENV, GAME_H, GAME_W, MATCH, PPU } from '../config';

/** The wind bar over a head: length in world units and the tilt at the strongest wind. */
const WIND_BAR_LEN = 1.0;
const WIND_BAR_MAX_DEG = 32;
import { economy } from '../economy';
import { social } from '../social';
import { ARCHERS, Gear, STARTER_GEAR, TOURS } from '../economy/data';
import { loadoutNearPower, powerOf } from '../economy/stats';
import { archerAvatar } from '../ui/widgets';
import { Sfx } from '../audio/sfx';
import { AIController } from '../game/ai';
import { PlayStyle, playStyleFor } from '../game/playStyle';
import { ARROW_TRAIL, arrowSprite } from '../ui/gear';
import { Archer } from '../game/archer';
import { fxTimeScale, hitStopMs, KILLCAM, killCamBlend, KillCamKind, killCamFor, killCamOver } from '../game/killcam';
import { ArenaLayout, generateArena } from '../game/arena';
import { Env, envFor, envForArrow, firstSolid, segmentZones, SIM_DT, speedForCharge, step, tracePath, velocityFor, ZoneName } from '../game/ballistics';
import { BIRD_RADIUS, birdPos, BirdSpec, birdSchedule } from '../game/birds';
import { ABILITIES, AbilityId, AI_ARMS, HAWKEYE, limbDamage, METER, meterAfterHit, shotsFor, shotWindMul } from '../game/abilities';
import { windTell, WindTell } from '../game/windTells';
import { GhostTrails } from '../game/ghostTrail';
import { AI_DUCK_CHANCE, AI_DUCK_REACT_SEC, duckedZone, predictHit, SIT_NET_GRACE_SEC } from '../game/duck';
import { FIGURE_UNITS, zonesFor } from '../game/geometry';
import { TIMING_COLOR, timingLabel, TimingLabel } from '../game/timing';
import type { FireMsg, HitMsg, MatchResultInfo, MatchView, OnlineMatch } from '../net/match';
import { DRAW_WINDOW_MS, MatchEndReason, PLAYER_TTL_MS, Seat } from '../net/protocol';
import type { ConnectionState, NetClient } from '../net/types';
import { markActiveMatch, recordAbandon, settings } from '../state/save';
import { featureOn, sitKey } from '../state/features';
import { confirm } from '../ui/modals';
import { bodyText, COLORS, CSS, gameLabel, hpColor } from '../ui/theme';
import { coverBackground, pinToEdge, screenEdges, viewRect } from '../ui/view';
import { bowArrowTexture } from '../ui/paint';
import { makeButton, makeIconButton, makeModal } from '../ui/widgets';
import { rand, segmentCircle, sx, sy, Vec, view, viewSign } from '../util/math';

/**
 * - cpu:    practice vs the computer (labelled CPU)
 * - bot:    the matchmaking fallback — the computer shown as a player (owner decision, DECISIONS)
 * - online: a real opponent; the OnlineMatch host referees hits and score
 */
export type GameMode = 'cpu' | 'bot' | 'online';

export interface OpponentInfo {
  name: string;
  /** Account level (shown as "LV n"). */
  level: number;
  character: CharacterId;
  /** The archer's upgrade level (sets its stats). */
  archerLevel: number;
  /** Bow and arrow (ECONOMY.md §4.6); Starter when absent (bots, CPU). */
  gear?: Gear;
  /** The opponent's account id (online players and server-played accounts): opens their profile. */
  uid?: string;
  /** A server-played account's skill: its play style comes from this and its uid (game/playStyle.ts). */
  play?: { s: number };
}

export interface GameSceneData {
  mode?: GameMode;
  difficulty: Difficulty;
  character: CharacterId;
  opponent?: OpponentInfo;
  /** Tour index (arena + coin multiplier). Defaults to the selected tour. */
  tour?: number;
  online?: { match: OnlineMatch; net: NetClient; firstRound: RoundInfo };
  /** A private duel with a friend (an online match that pays XP only). */
  friendly?: boolean;
  /** Bot match: the server ticket matchmaking already got along with the server bot. */
  ticket?: string;
  /** Bot match from REMATCH: the ticket must be for the same server bot as the last match. */
  rematch?: boolean;
}

interface RoundInfo {
  round: number;
  seed: number;
  startAt: number;
  scores: [number, number];
}

export interface MatchResult {
  mode: GameMode;
  won: boolean;
  draw: boolean;
  reason: MatchEndReason;
  matchId?: string;
  /** [me, opponent] */
  scores: [number, number];
  character: CharacterId;
  opponent: OpponentInfo;
  difficulty: Difficulty;
  headshots: number;
  shots: number;
  hits: number;
  birds: number;
  online?: { match: OnlineMatch; net: NetClient };
  /** Signed in: the match has a server ticket / online registration, so its report can pay. */
  ticketed?: boolean;
  /** My bow and arrow in this match (shown on the result screen). */
  gear?: Gear;
  /** A private duel with a friend. */
  friendly?: boolean;
}

interface ArrowState {
  pos: Vec;
  vel: Vec;
  seat: Seat;
  shotId: string;
  firedAt: number;
  age: number;
  stuck: boolean;
  stuckAge: number;
  sprite: Phaser.GameObjects.Image;
  trail: Phaser.GameObjects.Graphics;
  history: Vec[];
  ability?: AbilityId;
  /** Wind factor this arrow feels (its shooter's arrow, or 0 for Heavy Arrow). */
  windMul: number;
}

const HUD_STRIP = GAME_H * 0.13;

/**
 * World zoom: the arena is drawn a little larger than the 1920×1080 layout, with the extra
 * cropped off the bottom (the empty floor below the ground line at y≈982) and a little off the
 * top, so the archers read bigger and the pillar rises out of the frame. Most of the top is kept
 * so high lobs stay visible. The HUD is on its own unzoomed camera. Objects at or above this depth are HUD (unless flagged `world`).
 */
const UI_DEPTH = 50;
const WORLD_ZOOM_MIN = 1.15;
const WORLD_ZOOM_MAX = 1.25;
/** Lowest world y kept on screen: the crates (solid cover, y≈923–982) must stay whole; the pillar art is extended below so its foot is off-screen. */
const WORLD_BOTTOM = 990;
/** How far (world units) the pillar art is extended below the ground line — keeps its foot off-screen. */
const PILLAR_SINK = 0.4;
/** Widest part of the arena (platform outer edges) plus a margin, in world px. */
const ARENA_SPAN = 1500;

export class GameScene extends Phaser.Scene implements MatchView {
  private d!: GameSceneData;
  private mode: GameMode = 'cpu';
  private mySeat: Seat = 0;
  private layout!: ArenaLayout;
  private env!: Env;
  private arenaLayer!: Phaser.GameObjects.Container;
  private bg!: Phaser.GameObjects.Image;
  private worldCam!: Phaser.Cameras.Scene2D.Camera;
  private unsorted: Phaser.GameObjects.GameObject[] = [];
  private archers!: [Archer, Archer];
  private ai: AIController | null = null;
  private match: OnlineMatch | null = null;
  private net: NetClient | null = null;
  private arrows: ArrowState[] = [];
  private birdSpecs: BirdSpec[] = [];
  private birdSprites = new Map<number, Phaser.GameObjects.Image>();
  private birdsDown = new Set<number>();
  private accumulator = 0;
  private lastFrameAt = 0;
  private round = 0;
  private roundStartAt = 0;
  private roundPending = false;
  private roundLive = false;
  private paused = false;
  private matchOver = false;
  private netBlocked = false;
  private shotSeq = 0;
  private scores: [number, number] = [0, 0];
  private stats = { headshots: 0, shots: 0, hits: 0, birds: 0 };
  /** Local referee (cpu/bot): first kill of the round and the draw window (G1). */
  private ending: { victim: Seat; at: number; closesAt: number; second: Seat | null } | null = null;
  /** performance.now() until which the picture is frozen (hit-stop). Visual only. */
  private tell!: WindTell;
  private flagG!: Phaser.GameObjects.Graphics;
  /** The white wind bars over the archers' heads. */
  private windBarG!: Phaser.GameObjects.Graphics;
  private leafG!: Phaser.GameObjects.Graphics;
  private ghostG!: Phaser.GameObjects.Graphics;
  private ghosts = new GhostTrails();
  private leaves: { x: number; y: number; phase: number; size: number }[] = [];
  private leafDebt = 0;
  private flagT = 0;
  private abilityMeters: [number, number] = [0, 0];
  /** The seat the computer plays (practice/bot: 1; ?autoplay online: mine); null = none. */
  private aiSeat: Seat | null = null;
  private abilityBtn!: Phaser.GameObjects.Container;
  /** Duck prototype: practice against the computer with the setting on (src/game/duck.ts). */
  private duckOn = false;
  private duckBtn?: Phaser.GameObjects.Container;
  /** "HOLD LEFT SIDE TO SIT", shown once per match when Sit first turns on. */
  private sitTip?: Phaser.GameObjects.Text;
  /** The pointer holding the left (sit) half of the screen, if any. */
  private sitPointer: number | null = null;
  private duckDisc?: Phaser.GameObjects.Arc;
  /** Shots the computer has already decided whether to duck (one roll per arrow). */
  private aiDuckRolled = new Set<string>();
  /** The server-played account's style, when the opponent has one (Sit follows it too). */
  private aiStyle: PlayStyle | undefined;
  /** Enemy arrows the computer has already had its one "needless duck" roll for. */
  private aiSeen = new Set<string>();
  private abilityRing!: Phaser.GameObjects.Graphics;
  private abilityLabel!: Phaser.GameObjects.Text;
  private hitStopUntil = 0;
  /** The running kill cam: who it looks at and when it began (performance.now()). */
  private killCam: { focus: Vec; startedAt: number; kind: KillCamKind } | null = null;

  // HUD
  private hpBars: { fill: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text; shown: number; barX: number; right: boolean }[] = [];
  private chargeAt = { x: 0, y: 0 };
  private scoreText!: Phaser.GameObjects.Text;
  private chargeFill!: Phaser.GameObjects.Graphics;
  private chargeLabel!: Phaser.GameObjects.Text;
  private preview!: Phaser.GameObjects.Graphics;
  private fireBtn!: Phaser.GameObjects.Container;
  private statusText!: Phaser.GameObjects.Text;
  private weakNet!: Phaser.GameObjects.Text;
  private statusBg!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('Game');
  }

  init(data: GameSceneData) {
    this.d = data;
    this.mode = data.mode ?? 'cpu';
    this.match = data.online?.match ?? null;
    this.net = data.online?.net ?? null;
    this.mySeat = this.match ? this.match.mySeat : 0;
    this.arrows = [];
    this.abilityMeters = [0, 0];
    this.aiSeat = null;
    this.ghosts = new GhostTrails();
    this.leaves = [];
    this.leafDebt = 0;
    this.hitStopUntil = 0;
    this.killCam = null;
    this.birdSprites = new Map();
    this.birdsDown = new Set();
    this.round = 0;
    this.matchOver = false;
    this.paused = false;
    this.netBlocked = false;
    this.accumulator = 0;
    this.scores = [0, 0];
    this.stats = { headshots: 0, shots: 0, hits: 0, birds: 0 };
    this.cpuOpponent = null;
    this.hpBars = [];
    this.ending = null;
    this.ai = null;
    this.ticket = null;
    this.registered = null;
  }

  private get me() {
    return this.archers[this.mySeat];
  }
  private get oppSeat(): Seat {
    return (1 - this.mySeat) as Seat;
  }
  private cpuOpponent: OpponentInfo | null = null;
  /** Server match ticket for practice/bot (anti-cheat); null = none yet, local economy or offline. */
  private ticket: string | null = null;
  /** The online match id registered with the server. */
  private registered: string | null = null;
  private get opponent(): OpponentInfo {
    if (this.d.opponent) return this.d.opponent;
    // Practice: the computer brings an archer of about your Power.
    if (!this.cpuOpponent) {
      const l = loadoutNearPower(powerOf(this.d.character, this.myLevel, economy.gear));
      this.cpuOpponent = { name: `CPU · ${this.d.difficulty.toUpperCase()}`, level: 1, character: l.id, archerLevel: l.level };
    }
    return this.cpuOpponent;
  }
  /** Online duels and disguised bot matches can't be paused: the "other player" keeps playing. */
  private get liveOpponent() {
    return this.mode !== 'cpu';
  }

  private get myLevel() {
    return economy.archer(this.d.character)?.level ?? 1;
  }
  private get tourIndex() {
    return this.d.tour ?? economy.tourIndex;
  }
  /** Shared clock: the server's in online play, the scene's otherwise. */
  private nowMs() {
    return this.net ? this.net.serverTime() : this.time.now;
  }

  create() {
    // Online guests see a mirrored world so they are on the left too.
    view.mirror = this.mySeat === 1;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      view.mirror = false;
      this.tweens.timeScale = 1;
      Sfx.cancelDraw();
    });

    this.setupCameras();
    this.bg = this.add.image(GAME_W / 2, GAME_H / 2, 'arena_duel').setDepth(0);
    this.arenaLayer = this.add.container(0, 0).setDepth(10);
    this.preview = this.add.graphics().setDepth(24);
    this.ghostG = this.add.graphics().setDepth(23);
    this.flagG = this.add.graphics().setDepth(12);
    this.windBarG = this.add.graphics().setDepth(30);
    this.leafG = this.add.graphics().setDepth(17);
    const chars: [CharacterId, CharacterId] = this.mySeat === 0 ? [this.d.character, this.opponent.character] : [this.opponent.character, this.d.character];
    const levels: [number, number] = this.mySeat === 0 ? [this.myLevel, this.opponent.archerLevel] : [this.opponent.archerLevel, this.myLevel];
    // My gear: what the online match told the opponent, else what's equipped now (before
    // startMatch uses it up, so the match is played with it even if this was the last use).
    const myGear = this.match ? this.match.gearOf(this.mySeat) : economy.gear;
    const oppGear = this.opponent.gear ?? STARTER_GEAR;
    const gears: [Gear, Gear] = this.mySeat === 0 ? [myGear, oppGear] : [oppGear, myGear];
    this.archers = [new Archer(this, 0, chars[0], levels[0], gears[0]), new Archer(this, 1, chars[1], levels[1], gears[1])];

    this.aiStyle = undefined; // a scene instance is reused between matches: never carry the last bot's style into an autoplay or practice match
    this.aiSeen.clear();
    if (this.mode === 'online') {
      this.match!.setView(this);
      markActiveMatch(this.match!.matchId);
      // If rendering stalls (hidden or throttled tab), keep the match running on the network clock.
      const off = this.net!.on('tick', (ms) => {
        if (performance.now() - this.lastFrameAt > 250 && !this.matchOver) this.simulate(Math.min(ms / 1000, 1));
      });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
      // ?autoplay=1 — the computer plays your side (testing online matches between two tabs).
      if (new URLSearchParams(location.search).has('autoplay')) {
        this.ai = new AIController(this.me, this.archers[this.oppSeat], 'normal', () => this.env, () => this.layout.solids);
        this.ai.fire = () => this.fire(this.mySeat);
        this.aiSeat = this.mySeat;
      }
    } else {
      // A server-played account shoots like a person (sway-riding release, by its skill and id); the rest use the tiers.
      const o = this.d.opponent;
      // Dev builds only: ?botSkill=0.92 makes any bot or computer opponent shoot like a bot of that skill (0.10 beginner .. 0.92 hardest).
      const devSkill = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('botSkill')) : NaN;
      const style = Number.isFinite(devSkill) && devSkill > 0 && (this.d.mode === 'bot' || this.d.mode === 'cpu')
        ? playStyleFor(devSkill, o?.uid ?? 'dev-bot')
        : this.d.mode === 'bot' && o?.play && o.uid ? playStyleFor(o.play.s, o.uid) : undefined;
      // Dev builds only, with ?botSkill=: ?botTol=2 &botMis=0.02 &botReact=1 &botHead=0.8 override the aim spread (degrees), the mistimed-release chance, the reaction time (seconds) and the chance of aiming for the head (0..1).
      if (style && import.meta.env.DEV) {
        const q = new URLSearchParams(location.search);
        const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
        style.tolerance = num('botTol') ?? style.tolerance;
        style.mistime = num('botMis') ?? style.mistime;
        style.reactionCentre = num('botReact') ?? style.reactionCentre;
        style.headAim = num('botHead') ?? style.headAim;
      }
      this.aiStyle = style;
      this.ai = new AIController(this.archers[1], this.archers[0], this.d.difficulty, () => this.env, () => this.layout.solids, style);
      this.ai.fire = () => this.fire(1);
      this.aiSeat = 1;
    }

    this.buildHud();
    // Sit: the owner's game-wide switch for this match type. Online, the host's copy decides (it arrives with each round).
    this.setSitOn(this.match ? this.match.sitOn : featureOn(sitKey(this.mode, this.d.friendly)));
    this.bindInput();
    this.cameras.main.fadeIn(300, 10, 14, 28);
    this.worldCam.fadeIn(300, 10, 14, 28);
    if (this.mode === 'bot') this.watchBotConnection();
    if (this.d.ticket) this.ticket = this.d.ticket;
    else if (this.mode !== 'online') void economy.startMatch(this.mode, undefined, this.d.rematch).then((id) => (this.ticket = id));
    // Friends see "in a match" (no challenges then).
    social.setPresence('match');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => social.setPresence('online'));
    if (this.match) {
      // Start from the match's current round, not the one that opened this screen: a hidden tab
      // can open the game screen late (Phaser pauses scene changes while hidden).
      const cur = this.match.currentRound;
      this.abilityMeters = this.match.meters;
      this.registerOnline(); // also when this screen opens mid-match (late or hidden tab)
      this.roundStart(cur.round > 0 ? cur : this.d.online!.firstRound);
      if (cur.round > 0) {
        this.archers[0].hp = cur.hp[0];
        this.archers[1].hp = cur.hp[1];
        this.updateHp(0, true);
        this.updateHp(1, true);
      }
    } else this.startLocalRound();
  }

  // ── Cameras ───────────────────────────────────────────────────────────────
  /**
   * Two cameras: `worldCam` (zoomed, drawn first) shows the arena, archers and arrows; the main
   * camera (unzoomed, on top, centred by ui/view.ts) shows the HUD and every modal. Each new
   * object is sorted onto one of them just before rendering, by depth (see UI_DEPTH).
   */
  private setupCameras() {
    this.worldCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    const cams = this.cameras.cameras;
    cams.splice(cams.indexOf(this.worldCam), 1);
    cams.unshift(this.worldCam);
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (o: Phaser.GameObjects.GameObject) => this.unsorted.push(o));
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, () => {
      this.fitWorldCam();
      for (const o of this.unsorted) {
        // Destroyed already, or a container's child (it follows its parent).
        if (!o.scene || (o as { parentContainer?: unknown }).parentContainer) continue;
        const hud = ((o as { depth?: number }).depth ?? 0) >= UI_DEPTH && !o.getData('world');
        (hud ? this.worldCam : this.cameras.main).ignore(o);
      }
      this.unsorted.length = 0;
    });
  }

  private fitWorldCam() {
    const v = viewRect(this);
    const zoom = Math.min(WORLD_ZOOM_MAX, Math.max(WORLD_ZOOM_MIN, v.h / GAME_H), v.w / ARENA_SPAN);
    const h = v.h / zoom;
    const top = Math.max(v.y, WORLD_BOTTOM - h);
    let cx = GAME_W / 2;
    let cy = top + h / 2;
    let z = zoom;
    if (this.killCam) {
      const k = killCamBlend(performance.now() - this.killCam.startedAt);
      z = zoom * (1 + (KILLCAM.zoomMul - 1) * k);
      cx += (sx(this.killCam.focus.x) - cx) * k;
      cy += (sy(this.killCam.focus.y) - cy) * k;
    }
    this.worldCam.setZoom(z);
    this.worldCam.centerOn(cx, cy);
  }

  // ── Round flow ────────────────────────────────────────────────────────────
  private startLocalRound() {
    const seed = (Math.random() * 2 ** 31) | 0;
    this.setupRound({ round: this.round + 1, seed, startAt: this.nowMs() + 1150, scores: this.scores });
  }

  /** MatchView: a round begins (from the host in online play). */
  roundStart(info: RoundInfo) {
    if (info.round === 1) this.registerOnline();
    this.setupRound(info);
    if (this.match) this.setSitOn(this.match.sitOn);
  }

  private setSitOn(on: boolean) {
    this.duckOn = on;
    this.duckBtn?.setVisible(on);
    if (!on) {
      this.archers.forEach((a) => a.releaseDuck());
      return;
    }
    const tip = this.sitTip;
    if (tip && !tip.visible) {
      tip.setVisible(true);
      this.tweens.add({ targets: tip, alpha: 0, delay: 5000, duration: 600, onComplete: () => tip.destroy() });
    }
  }

  /** Online: register this match (and each rematch) with the server so its result can pay. */
  private registerOnline() {
    const id = this.match?.matchId;
    const opp = this.match?.opponent?.uid;
    if (!id || !opp || id === this.registered) return;
    this.registered = id;
    void economy.startMatch(this.d.friendly ? 'friend' : 'online', { matchId: id, opponentUid: opp });
  }

  private setupRound(info: RoundInfo) {
    this.killCam = null;
    this.hitStopUntil = 0;
    this.tweens.timeScale = 1;
    this.round = info.round;
    this.scores = [...info.scores] as [number, number];
    this.updateScore();
    this.layout = generateArena(info.seed, TOURS[Math.min(this.tourIndex, TOURS.length - 1)].bg);
    this.env = envFor(this.layout);
    this.tell = windTell(this.layout.wind);
    this.ghosts.clear();
    this.leaves = [];
    this.bg.setTexture(this.layout.background);
    coverBackground(this, this.bg, 1.02);
    this.buildArena();
    this.arrows.forEach((a) => this.destroyArrow(a));
    this.arrows = [];
    this.birdSprites.forEach((s) => s.destroy());
    this.birdSprites.clear();
    this.birdsDown.clear();
    this.birdSpecs = birdSchedule(info.seed);
    this.ending = null;
    this.archers.forEach((a, i) => {
      a.respawn({ x: this.layout.platforms[i].x, y: this.layout.surfaces[i] });
      this.updateHp(i as Seat, true);
    });
    this.ai?.reset();
    this.roundLive = false;
    this.roundPending = true;
    this.roundStartAt = info.startAt;
    this.banner(`ROUND ${this.round}`, CSS.white);
  }

  private buildArena() {
    this.arenaLayer.removeAll(true);
    const L = this.layout;
    const rectImage = (key: string, r: { x: number; y: number; w: number; h: number }) =>
      this.add.image(sx(r.x), sy(r.y), key).setDisplaySize(r.w * PPU, r.h * PPU);
    // Art only: the column runs a little below the ground line so its foot is past the bottom
    // crop (WORLD_BOTTOM) and the pillar rises out of the frame. Collisions keep the logical rect.
    this.arenaLayer.add(rectImage('platform_pillar', { ...L.pillar, y: L.pillar.y - PILLAR_SINK / 2, h: L.pillar.h + PILLAR_SINK }));
    L.platforms.forEach((p) => {
      // platform_top.png paints a top face (rows 2–41 of 110) above its front edge. Lift the art so
      // the middle of that face sits on the platform's top line, where the archers' boots are —
      // otherwise they stand on the back rim and look like they float. Art only: collisions and
      // hit zones keep the logical rect.
      const artH = p.h * 1.08;
      const lift = p.h / 2 - (artH / 2 - artH * (21.5 / 110));
      this.arenaLayer.add(this.add.ellipse(sx(p.x), sy(p.y - p.h / 2 + lift) + 6, p.w * PPU * 0.85, 18, 0x000000, 0.25));
      this.arenaLayer.add(rectImage('platform_top', { ...p, y: p.y + lift, h: artH }));
    });
    L.crates.forEach((cr) => this.arenaLayer.add(rectImage('crate', cr)));
  }

  /** EARLY / GOOD / PERFECT / LATE over my archer after a release — feedback only. */
  private timingPop(seat: Seat, label: TimingLabel) {
    const a = this.archers[seat];
    const t = this.add.text(a.sprite.x, a.sprite.y - 3.1 * PPU, label, gameLabel(44, TIMING_COLOR[label])).setOrigin(0.5).setDepth(55).setScale(0.5).setData('world', true);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.Out' });
    this.tweens.add({ targets: t, y: t.y - 50, alpha: 0, delay: 500, duration: 400, onComplete: () => t.destroy() });
  }

  private banner(text: string, color: string) {
    const t = this.add.text(GAME_W / 2, GAME_H * 0.42, text, gameLabel(110, color)).setOrigin(0.5).setDepth(60).setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 280, ease: 'Back.Out' });
    this.tweens.add({ targets: t, alpha: 0, scale: 1.15, delay: 900, duration: 260, onComplete: () => t.destroy() });
  }

  // ── Input ─────────────────────────────────────────────────────────────────
  private bindInput() {
    this.input.addPointer(2);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || p.worldY < HUD_STRIP) return;
      // Two thumbs: with Sit on, the left half of the screen sits and the right half draws.
      if (this.duckOn && p.x < GAME_W / 2) {
        this.sitPointer = p.id;
        this.playerDuck(true);
        return;
      }
      this.playerPress();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      // Lifting the sitting thumb stands up; it never lets go of a draw held by the other thumb.
      if (p.id === this.sitPointer) {
        this.sitPointer = null;
        this.playerDuck(false);
        return;
      }
      this.playerRelease();
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.playerPress());
    this.input.keyboard?.on('keyup-SPACE', () => this.playerRelease());
    this.input.keyboard?.on('keydown-ESC', () => this.openPause());
    this.input.keyboard?.on('keydown-E', () => this.toggleArm());
    for (const k of ['S', 'DOWN']) {
      this.input.keyboard?.on(`keydown-${k}`, () => this.playerDuck(true));
      this.input.keyboard?.on(`keyup-${k}`, () => this.playerDuck(false));
    }
  }

  private playerDuck(down: boolean) {
    if (!this.duckOn) return;
    this.sitSeat(this.mySeat, down);
  }

  /**
   * A seat this phone controls (the player, or the computer) sits down or stands up; online, the
   * other phone is told. Returns whether it sat.
   */
  private sitSeat(seat: Seat, down: boolean): boolean {
    const a = this.archers[seat];
    if (!down) {
      if (!a.duck.down) return false;
      a.releaseDuck();
      if (seat === this.mySeat) this.match?.localSit(false);
      return false;
    }
    if (!this.canAct() || !a.pressDuck()) return false;
    if (seat === this.mySeat) {
      Sfx.vibrate(15);
      // The host refuses only if its referee copy drifted from ours: then stand back up to match it.
      if (this.match && !this.match.localSit(true)) {
        a.releaseDuck();
        return false;
      }
    }
    return true;
  }

  private updateDuckHud() {
    if (!this.duckBtn || !this.duckDisc) return;
    const d = this.me.duck;
    const ready = d.phase === 'up' && d.cooldown <= 0 && !this.me.dead;
    this.duckDisc.setFillStyle(d.down ? COLORS.gold : COLORS.ink, d.down ? 0.6 : 0.85);
    this.duckBtn.setAlpha(ready || d.down ? 1 : 0.45);
  }

  /** The computer ducks some arrows that would hit its head or body: by its own style (server bots) or by difficulty. */
  private aiDuck() {
    if (this.aiSeat === null) return;
    const me = this.archers[this.aiSeat];
    if (me.dead) return;
    const st = this.aiStyle;
    const react = st?.duckReact ?? AI_DUCK_REACT_SEC;
    const chance = st?.duckChance ?? AI_DUCK_CHANCE[this.d.difficulty];
    const standing = zonesFor(me.feet, me.facing);
    const threat = (a: ArrowState, horizon: number) =>
      a.seat !== this.aiSeat && !a.stuck && Number.isFinite(a.age) ? predictHit(a.pos, a.vel, this.arrowEnv(a), this.layout.solids, standing, horizon) : null;
    if (me.duck.down) {
      // Stand up once nothing is about to arrive (or DUCK.maxSec stands it up anyway).
      if (!this.arrows.some((a) => threat(a, react + 0.25))) this.sitSeat(this.aiSeat, false);
      return;
    }
    for (const a of this.arrows) {
      if (this.aiDuckRolled.has(a.shotId)) continue;
      const h = threat(a, react);
      if (!h) {
        // A person sometimes sits for an arrow that was never going to hit: once per enemy arrow, when it is first seen.
        if (st && a.seat !== this.aiSeat && !a.stuck && !this.aiSeen.has(a.shotId) && !threat(a, 3)) {
          this.aiSeen.add(a.shotId);
          if (Math.random() < st.falseDuck && this.sitSeat(this.aiSeat, true)) return;
        }
        continue;
      }
      if (h.zone === 'legs') continue;
      this.aiDuckRolled.add(a.shotId);
      if (Math.random() < chance) {
        this.sitSeat(this.aiSeat, true);
        return;
      }
    }
  }

  private toggleArm() {
    const me = this.me;
    if (me.armed) {
      me.armed = false;
      return;
    }
    if (!this.canAct() || me.dead || this.abilityMeters[this.mySeat] < METER.full) return;
    me.armed = true;
    Sfx.click();
    Sfx.vibrate(20);
  }

  private updateAbilityHud() {
    const m = this.abilityMeters[this.mySeat] / METER.full;
    const g = this.abilityRing;
    g.clear();
    g.lineStyle(8, 0x0f1421, 1).beginPath().arc(0, 0, 66, 0, Math.PI * 2).strokePath();
    if (m > 0) g.lineStyle(8, m >= 1 ? COLORS.gold : COLORS.gem, 1).beginPath().arc(0, 0, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m).strokePath();
    if (this.me.armed) g.fillStyle(COLORS.gold, 0.35).fillCircle(0, 0, 58);
    const ready = m >= 1 && !this.me.armed;
    this.abilityBtn.setScale(ready ? 1 + 0.05 * Math.sin(this.time.now / 150) : 1);
    this.abilityLabel.setColor(this.me.armed ? CSS.gold : CSS.white);
  }

  private canAct() {
    return this.roundLive && !this.paused && !this.matchOver && !this.netBlocked && !this.ending;
  }

  private playerPress() {
    if (!this.canAct()) return;
    if (this.me.beginCharge()) {
      Sfx.startDraw(this.me.drawTime);
      this.match?.localCharge(true);
    }
  }

  private playerRelease() {
    if (!this.me.charging) return;
    if (!this.canAct()) {
      this.me.cancelCharge();
      Sfx.cancelDraw();
      this.match?.localCharge(false);
      return;
    }
    this.fire(this.mySeat);
  }

  private fire(seat: Seat) {
    const archer = this.archers[seat];
    const ability = archer.armed ? archer.ability : undefined;
    const windMul = archer.shotWindMul; // read before release disarms
    const shot = archer.release();
    if (!shot) return;
    archer.armed = false;
    let shotId = `${seat}-${this.round}-${++this.shotSeq}`;
    if (this.match && seat === this.mySeat) {
      const id = this.match.localFire(shot.origin, shot.vel, ability);
      if (!id) return;
      shotId = id;
    }
    // Spend now: the local referee owns it; online the host confirms with a `meter` message.
    if (ability) this.abilityMeters[seat] = 0;
    if (seat === this.mySeat) {
      this.stats.shots++;
      this.timingPop(seat, timingLabel(shot.power, shot.heldAtFull));
      Sfx.release(shot.power);
      Sfx.vibrate(15);
    } else {
      Sfx.release(shot.power * 0.7);
    }
    for (const s of shotsFor(shotId, shot.vel, ability)) this.spawnArrow(seat, s.shotId, shot.origin, s.vel, this.nowMs(), 0, ability, windMul);
  }

  /** The round's env as this arrow feels it (its shooter's arrow wind factor). */
  private arrowEnv(a: ArrowState): Env {
    return envForArrow(this.env, a.windMul);
  }

  private spawnArrow(seat: Seat, shotId: string, origin: Vec, vel: Vec, firedAt: number, fastForwardMs: number, ability?: AbilityId, windMul = this.archers[seat].stats.windMul) {
    const sprite = arrowSprite(this, sx(origin.x), sy(origin.y), this.archers[seat].gear.arrow, ARROW.length * PPU).setDepth(25);
    const trail = this.add.graphics().setDepth(24);
    const a: ArrowState = { pos: { ...origin }, vel: { ...vel }, seat, shotId, firedAt, age: 0, stuck: false, stuckAge: 0, sprite, trail, history: [], ability, windMul };
    // Catch a remote arrow up to where it is "now" (latency), so it lands in sync.
    for (let t = 0; t < fastForwardMs / 1000; t += SIM_DT) {
      step(a.pos, a.vel, this.arrowEnv(a), SIM_DT);
      a.age += SIM_DT;
    }
    this.ghosts.begin(shotId, seat, origin);
    this.arrows.push(a);
  }

  // ── MatchView (online) ────────────────────────────────────────────────────
  remoteCharge(seat: Seat, on: boolean) {
    const a = this.archers[seat];
    if (on) a.beginCharge();
    else a.cancelCharge();
  }

  remoteSit(seat: Seat, down: boolean) {
    const a = this.archers[seat];
    if (down) a.pressDuck(SIT_NET_GRACE_SEC);
    else a.releaseDuck();
  }

  remoteFire(msg: FireMsg, ageMs: number) {
    this.archers[msg.seat].playRelease();
    Sfx.release(0.7);
    const windMul = shotWindMul(this.archers[msg.seat].stats.windMul, msg.ability);
    for (const s of shotsFor(msg.shotId, msg.vel, msg.ability)) this.spawnArrow(msg.seat, s.shotId, msg.origin, s.vel, msg.firedAt, ageMs, msg.ability, windMul);
  }

  meters(m: [number, number]) {
    this.abilityMeters = [...m] as [number, number];
  }

  hit(msg: HitMsg) {
    this.abilityMeters = [...msg.meters] as [number, number];
    const victim = this.archers[msg.victim];
    victim.hp = msg.hp[msg.victim];
    this.archers[1 - msg.victim].hp = msg.hp[1 - msg.victim];
    this.updateHp(0);
    this.updateHp(1);
    const shooterSeat = Number(msg.shotId.split('-')[0]) as Seat;
    if (shooterSeat === this.mySeat && msg.victim === this.oppSeat) {
      this.stats.hits++;
      if (msg.zone === 'head') this.stats.headshots++;
    }
    const at = victim.zones().body;
    this.hitFeedback({ x: at.x, y: at.y + 0.2 }, msg.dmg, msg.zone === 'head');
    this.hitStop(msg.zone, msg.killed);
    if (msg.killed && !victim.dead) {
      // Pushed away from the shooter (seat 0 shoots toward +x).
      victim.die({ x: msg.victim === 0 ? -8 : 8, y: 0 }, { head: msg.zone === 'head', floorAt: this.floorAt });
      this.maybeKillCam(msg.victim, shooterSeat, msg.zone);
      this.roundLive = false;
      this.worldCam.shake(300, 0.01);
    }
  }

  roundEnd(info: { scores: [number, number]; draw: boolean; nextAt: number }) {
    this.scores = [...info.scores] as [number, number];
    this.updateScore(true);
    if (info.draw) this.banner('DRAW', CSS.gold);
    else Sfx.point();
  }

  matchEnd(r: MatchResultInfo) {
    this.finishMatch({
      won: r.winner === this.mySeat,
      draw: r.winner === null,
      reason: r.reason,
      matchId: r.matchId,
      seatScores: r.scores,
    });
  }

  opponentStatus(state: 'here' | 'reconnecting', secondsLeft: number) {
    if (state === 'here') return this.setStatus(null);
    this.setStatus(`Opponent reconnecting… ${secondsLeft}`);
  }

  selfConnection(state: ConnectionState) {
    if (state === 'reconnecting') this.setStatus('Connection lost — reconnecting…');
    else if (state === 'online') this.setStatus(null);
  }

  rematch() {
    /* handled on the result screen */
  }

  private setStatus(text: string | null) {
    this.netBlocked = text !== null;
    this.statusBg.setVisible(text !== null);
    this.statusText.setVisible(text !== null).setText(text ?? '');
    if (text !== null && this.me.charging) {
      this.me.cancelCharge();
      Sfx.cancelDraw();
    }
  }

  // ── Main loop ─────────────────────────────────────────────────────────────
  update(_time: number, deltaMs: number) {
    this.lastFrameAt = performance.now();
    const fx = fxTimeScale(this.lastFrameAt, this.hitStopUntil, this.killCam?.startedAt ?? null);
    if (this.killCam && killCamOver(this.lastFrameAt - this.killCam.startedAt)) this.killCam = null;
    this.tweens.timeScale = fx;
    this.archers.forEach((a) => (a.fxScale = fx));
    if (this.paused && !this.liveOpponent) return;
    const dt = Math.min(deltaMs / 1000, 1 / 20);
    this.simulate(dt);
    // Hit-stop freezes the arrows on screen; the simulation keeps running and they catch up.
    if (fx > 0) this.renderArrows(dt);
    this.drawFlag(dt);
    this.drawWindBars();
    this.updateLeaves(dt);
    this.drawGhosts();
    this.updateBirds((this.nowMs() - this.roundStartAt) / 1000);
    this.updateChargeHud();
    this.updateAbilityHud();
    this.updateDuckHud();
    // The draw sound follows my charge, whatever ended it (hit, round reset, rejected shot).
    if (!this.me.charging) Sfx.cancelDraw();
    this.drawPreview();
    this.hpBars.forEach((_, i) => this.animateHp(i as Seat, dt));
    if (this.net) {
      // Show above 400 ms, hide below 300 ms, so it doesn't flicker at the line (C9).
      const rtt = this.net.rtt();
      const weak = !this.matchOver && (this.weakNet.visible ? rtt > 300 : rtt > 400);
      if (weak !== this.weakNet.visible) this.weakNet.setVisible(weak);
    }
  }

  /**
   * Game logic (round start, sway/charge, AI, arrows and hits). Normally run per frame; in an
   * online match whose rendering stalls (hidden or throttled tab) the network tick runs it instead —
   * otherwise a host in a background tab would stop refereeing and freeze the match.
   */
  private simulate(dt: number) {
    const now = this.nowMs();
    if (this.roundPending && !this.matchOver && now >= this.roundStartAt) {
      this.roundPending = false;
      this.roundLive = true;
    }
    this.archers.forEach((a) => a.update(dt));
    if (this.ai && this.roundLive && !this.matchOver && !this.ending && (!this.paused || this.liveOpponent) && !this.netBlocked) this.ai.update(dt);
    // The computer arms its ability as soon as it can — Heavy and Split only (DECISIONS "Archer abilities").
    if (this.aiSeat !== null && this.roundLive && !this.ending) {
      const a = this.archers[this.aiSeat];
      if (!a.armed && !a.charging && !a.dead && this.abilityMeters[this.aiSeat] >= METER.full && AI_ARMS.includes(a.ability)) a.armed = true;
    }
    if (this.duckOn && this.roundLive && !this.ending && !this.paused) this.aiDuck();

    this.accumulator += dt;
    while (this.accumulator >= SIM_DT) {
      this.stepArrows(SIM_DT);
      this.accumulator -= SIM_DT;
    }
    // Local referee: close the draw window (cpu/bot).
    if (!this.match && this.ending && now >= this.ending.closesAt) this.closeLocalRound();
  }

  private stepArrows(dt: number) {
    const roundT = (this.nowMs() - this.roundStartAt) / 1000;
    for (const a of this.arrows) {
      if (a.stuck) continue;
      a.age += dt;
      const prev = { ...a.pos };
      step(a.pos, a.vel, this.arrowEnv(a), dt);
      this.ghosts.add(a.shotId, a.pos);

      let bestT = Infinity;
      let resolve: (() => void) | null = null;
      this.archers.forEach((archer, idx) => {
        if (archer.dead) return;
        if (idx === a.seat && a.age < ARROW.grace) return;
        const hit = segmentZones(prev, a.pos, archer.zones());
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          resolve = () => this.onArcherHit(a, idx as Seat, hit.zone, prev);
        }
      });
      for (const b of this.birdSpecs) {
        if (this.birdsDown.has(b.id)) continue;
        const p = birdPos(b, roundT);
        if (!p) continue;
        const t = segmentCircle(prev, a.pos, p, BIRD_RADIUS);
        if (t >= 0 && t < bestT) {
          bestT = t;
          resolve = () => this.onBirdHit(a, b, p);
        }
      }
      const ts = firstSolid(prev, a.pos, this.layout.solids);
      if (ts >= 0 && ts < bestT) {
        bestT = ts;
        resolve = () => this.stick(a, { x: prev.x + (a.pos.x - prev.x) * ts, y: prev.y + (a.pos.y - prev.y) * ts });
      }
      if (resolve) (resolve as () => void)();
      else if (a.age > ARROW.lifetime || Math.abs(a.pos.x) > 14 || a.pos.y < -9) {
        this.noteAiShot(a, false);
        this.ghosts.end(a.shotId);
        a.age = Infinity;
      }
    }
    const dead = this.arrows.filter((a) => a.age === Infinity || (a.stuck && a.stuckAge > ARROW.stuckFadeAfter + 0.6));
    dead.forEach((a) => this.destroyArrow(a));
    if (dead.length) this.arrows = this.arrows.filter((a) => !dead.includes(a));
  }

  private renderArrows(dt: number) {
    for (const a of this.arrows) {
      if (a.stuck) {
        a.stuckAge += dt;
        if (a.stuckAge > ARROW.stuckFadeAfter) a.sprite.setAlpha(Math.max(0, 1 - (a.stuckAge - ARROW.stuckFadeAfter) / 0.6));
        a.trail.clear();
        continue;
      }
      a.sprite.setPosition(sx(a.pos.x), sy(a.pos.y));
      a.sprite.setRotation(Math.atan2(-a.vel.y, a.vel.x * viewSign()));
      a.history.push({ ...a.pos });
      if (a.history.length > 10) a.history.shift();
      a.trail.clear();
      for (let i = 1; i < a.history.length; i++) {
        const k = i / a.history.length;
        a.trail.lineStyle(4 * k, ARROW_TRAIL[this.archers[a.seat].gear.arrow], 0.35 * k + (this.archers[a.seat].gear.arrow === 'wooden' ? 0 : 0.15));
        a.trail.lineBetween(sx(a.history[i - 1].x), sy(a.history[i - 1].y), sx(a.history[i].x), sy(a.history[i].y));
      }
    }
  }

  private destroyArrow(a: ArrowState) {
    a.sprite.destroy();
    a.trail.destroy();
  }

  /** Tells the computer how its arrow ended (a server-played bot gives up the head after misses). */
  private noteAiShot(a: ArrowState, hit: boolean) {
    if (this.aiSeat !== null && a.seat === this.aiSeat) this.ai?.noteShot(hit);
  }

  private stick(a: ArrowState, at: Vec) {
    this.noteAiShot(a, false);
    this.ghosts.end(a.shotId, at);
    a.stuck = true;
    a.pos = at;
    const d = Math.hypot(a.vel.x, a.vel.y) || 1;
    a.sprite.setPosition(sx(at.x + (a.vel.x / d) * 0.18), sy(at.y + (a.vel.y / d) * 0.18));
    Sfx.thud();
    this.puff(at, 'dust', 0.6);
  }

  private onArcherHit(a: ArrowState, victimSeat: Seat, zone: ZoneName, prev: Vec) {
    a.age = Infinity; // the arrow is consumed either way
    this.noteAiShot(a, victimSeat !== a.seat);
    const at = { x: (prev.x + a.pos.x) / 2, y: (prev.y + a.pos.y) / 2 };
    this.ghosts.end(a.shotId, at);
    // Visual on every phone: the arrow stays in the archer it hit (online too, before HIT arrives).
    this.archers[victimSeat].pinArrow(at, a.vel, this.archers[a.seat].gear.arrow);

    if (this.match) {
      // Online: the host referees. Show the impact now; damage arrives with HIT (G4).
      this.puff(at, 'hit_burst', 0.9);
      this.match.reportHit(a.shotId, victimSeat, zone);
      return;
    }

    // Local referee (cpu/bot).
    const victim = this.archers[victimSeat];
    zone = duckedZone(zone, victim.duck.down); // duck prototype: a tucked head takes body damage
    if (this.ending && a.firedAt > this.ending.at) {
      this.puff(at, 'hit_burst', 0.6); // fired after the round was decided: no damage (G1)
      return;
    }
    // Headshots always kill; body/leg damage scales with the shooter's archer (ECONOMY.md §4.2).
    const shooter = this.archers[a.seat];
    const base = Math.round((zone === 'body' ? DAMAGE.body : DAMAGE.limb) * shooter.stats.dmg);
    const dmg = zone === 'head' ? victim.hp : limbDamage(base, a.ability);
    const hpBefore = victim.hp;
    if (a.seat === this.mySeat && victimSeat === this.oppSeat) {
      this.stats.hits++;
      if (zone === 'head') this.stats.headshots++;
    }
    const killed = victim.takeDamage(dmg);
    this.abilityMeters = meterAfterHit(this.abilityMeters, a.seat, victimSeat, hpBefore - victim.hp, killed);
    this.updateHp(victimSeat);
    this.hitFeedback(at, dmg, zone === 'head');
    this.hitStop(zone, killed);
    if (!killed) return;

    victim.die(a.vel, { head: zone === 'head', floorAt: this.floorAt });
    this.maybeKillCam(victimSeat, a.seat, zone);
    this.roundLive = false;
    this.worldCam.shake(300, 0.01);
    if (!this.ending) {
      const now = this.nowMs();
      this.ending = { victim: victimSeat, at: now, closesAt: now + DRAW_WINDOW_MS, second: null };
      if (this.me.charging) this.me.cancelCharge();
    } else if (victimSeat !== this.ending.victim) {
      this.ending.second = victimSeat;
    }
  }

  private closeLocalRound() {
    const e = this.ending!;
    this.ending = null;
    const draw = e.second !== null;
    if (!draw) this.scores[(1 - e.victim) as Seat]++;
    if (!draw && this.aiSeat !== null) this.ai?.noteRound(1 - e.victim === this.aiSeat);
    this.updateScore(!draw);
    if (draw) this.banner('DRAW', CSS.gold);
    else Sfx.point();
    const winner = this.scores.findIndex((s) => s >= MATCH.scoreToWin);
    if (winner >= 0) {
      this.time.delayedCall(800, () =>
        this.finishMatch({ won: winner === this.mySeat, draw: false, reason: 'score', seatScores: this.scores }),
      );
    } else {
      this.time.delayedCall(Math.max(500, MATCH.respawnDelay * 1000 - DRAW_WINDOW_MS), () => !this.matchOver && this.startLocalRound());
    }
  }

  /** Last arrow of each side as a faint dotted line (mine gold, theirs blue). */
  private drawGhosts() {
    this.ghostG.clear();
    ([0, 1] as Seat[]).forEach((seat) => {
      const pts = this.ghosts.last(seat);
      const color = seat === this.mySeat ? COLORS.gold : COLORS.gem;
      for (let i = 0; i < pts.length; i += 2) {
        this.ghostG.fillStyle(color, 0.5).fillCircle(sx(pts[i].x), sy(pts[i].y), 3.5);
      }
    });
  }

  /**
   * A short white bar over each head that tilts with the wind: flat in calm air, the end the wind blows toward rising more the
   * stronger it is (the Crazy Games reference does the same). No number. Owner request 2026-12-21, reversing the "no wind
   * icon" rule only for this bar (DECISIONS "Wind bars over the archers"). Off with Settings → Wind cues.
   */
  private drawWindBars() {
    const g = this.windBarG;
    g.clear();
    if (!settings.windCues) return;
    const tilt = Phaser.Math.DegToRad(Phaser.Math.Clamp(this.layout.wind / ENV.maxWind, -1, 1) * WIND_BAR_MAX_DEG);
    const half = 0.5 * WIND_BAR_LEN * PPU;
    const thick = 0.1 * PPU;
    for (const a of this.archers) {
      if (a.dead) continue;
      const cx = sx(a.feet.x);
      const cy = sy(a.feet.y + (FIGURE_UNITS + 0.45) * (a.duck.down ? 0.7 : 1));
      // World angle: the +x end rises for a wind toward +x. On screen (y down, possibly mirrored) that is a negative rotation.
      const rot = -tilt * viewSign();
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      const p = (x: number, y: number) => ({ x: cx + x * c - y * sn, y: cy + x * sn + y * c });
      const pts = [p(-half, -thick), p(half, -thick), p(half, thick), p(-half, thick)];
      g.fillStyle(0xffffff, 0.95).fillPoints(pts, true);
      g.lineStyle(2, 0x0f1421, 0.9).strokePoints(pts, true);
    }
  }

  /** A pennant on top of the pillar: hangs in calm air, streams out and flutters in strong wind. */
  private drawFlag(dt: number) {
    const g = this.flagG;
    g.clear();
    if (!settings.windCues) return;
    const t = this.tell;
    this.flagT += dt * t.flutterHz * Math.PI * 2;
    const P = this.layout.pillar;
    const baseX = sx(P.x);
    const topY = sy(P.y + P.h / 2 + 1.3);
    const footY = sy(P.y + P.h / 2);
    g.lineStyle(5, 0x3b2a1a, 1).lineBetween(baseX, footY, baseX, topY);
    // Cloth: from straight down (lift 0) toward the wind (lift 90°), drawn on screen (mirror-aware).
    const screenDir = (t.dir === 0 ? 1 : t.dir) * viewSign();
    const lift = Phaser.Math.DegToRad(t.flagLiftDeg + Math.sin(this.flagT) * 6 * (0.3 + t.strength));
    const len = 0.9 * PPU;
    const tipX = baseX + Math.sin(lift) * len * screenDir;
    const tipY = topY + Math.cos(lift) * len;
    const wave = Math.sin(this.flagT * 1.7) * 8 * t.strength;
    g.fillStyle(0xd23b2b, 1).fillTriangle(baseX, topY, baseX, topY + 0.36 * PPU, tipX, tipY + wave);
  }

  /** Leaves drifting with the wind; in calm air a few float about slowly. */
  private updateLeaves(dt: number) {
    const g = this.leafG;
    g.clear();
    if (!settings.windCues) return;
    const t = this.tell;
    const EDGE = 11.5;
    this.leafDebt += t.leavesPerSec * dt;
    while (this.leafDebt >= 1) {
      this.leafDebt -= 1;
      const from = t.dir === 0 ? rand(-EDGE, EDGE) : -t.dir * EDGE;
      this.leaves.push({ x: from, y: rand(-3.5, 5), phase: rand(0, 6.28), size: rand(4, 8) });
    }
    for (const l of this.leaves) {
      l.phase += dt * 3;
      l.x += (t.leafDrift + Math.sin(l.phase) * 0.25) * dt;
      l.y += (Math.cos(l.phase * 0.7) * 0.3 - 0.15) * dt;
      g.fillStyle(0x7a9a3a, 0.85).fillEllipse(sx(l.x), sy(l.y), l.size * 1.6, l.size);
    }
    this.leaves = this.leaves.filter((l) => Math.abs(l.x) <= EDGE + 0.5 && l.y > -5);
    if (this.leaves.length > 40) this.leaves.splice(0, this.leaves.length - 40);
  }

  /** The y of whatever an archer's corpse lands on at x: its platform top, else the ground. */
  private floorAt = (x: number) => {
    for (let i = 0; i < 2; i++) {
      const p = this.layout.platforms[i];
      if (Math.abs(x - p.x) <= p.w / 2) return this.layout.surfaces[i];
    }
    return ARENA.groundY;
  };

  private hitStop(zone: ZoneName, killed: boolean) {
    this.hitStopUntil = Math.max(this.hitStopUntil, performance.now() + hitStopMs(zone, killed));
  }

  /** Slow motion + zoom on the victim for a headshot kill or the match-winning kill. */
  private maybeKillCam(victim: Seat, shooter: Seat, zone: ZoneName) {
    const kind = killCamFor({ zone, killed: true, shooterScoreBefore: this.scores[shooter], scoreToWin: MATCH.scoreToWin });
    if (!kind) return;
    this.killCam = { focus: this.archers[victim].center(), startedAt: performance.now(), kind };
    if (kind === 'final') this.banner('FINAL BLOW', CSS.gold);
  }

  private hitFeedback(at: Vec, dmg: number, head: boolean) {
    this.puff(at, 'hit_burst', 0.9);
    this.damageNumber(at, dmg, head);
    if (head) {
      Sfx.headshot();
      Sfx.vibrate(80);
      this.worldCam.shake(260, 0.012);
      const t = this.add.text(GAME_W / 2, GAME_H * 0.3, 'HEADSHOT!', gameLabel(90, CSS.gold)).setOrigin(0.5).setDepth(61).setScale(0.3);
      this.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.Out' });
      this.tweens.add({ targets: t, alpha: 0, y: t.y - 40, delay: 700, duration: 300, onComplete: () => t.destroy() });
    } else {
      Sfx.hit();
      Sfx.vibrate(30);
      this.worldCam.shake(140, 0.005);
    }
  }

  private onBirdHit(a: ArrowState, b: BirdSpec, p: Vec) {
    this.noteAiShot(a, false);
    this.ghosts.end(a.shotId, p);
    a.age = Infinity;
    if (a.seat === this.mySeat) this.stats.birds++;
    this.birdsDown.add(b.id);
    Sfx.bird();
    this.puff(p, 'smoke', 0.5);
    const s = this.birdSprites.get(b.id);
    if (s) {
      this.birdSprites.delete(b.id);
      this.tweens.add({ targets: s, angle: b.dir * viewSign() > 0 ? 160 : -160, y: sy(-6), alpha: 0.2, duration: 900, ease: 'Quad.In', onComplete: () => s.destroy() });
    }
  }

  /** Birds are a pure function of round time, so they match on both phones online. */
  private updateBirds(roundT: number) {
    for (const b of this.birdSpecs) {
      if (this.birdsDown.has(b.id)) continue;
      const p = this.roundLive || this.ending ? birdPos(b, roundT) : null;
      let s = this.birdSprites.get(b.id);
      if (!p) {
        if (s) {
          s.destroy();
          this.birdSprites.delete(b.id);
        }
        continue;
      }
      if (!s) {
        s = this.add.image(0, 0, 'bird').setDepth(18).setDisplaySize(0.8 * PPU, 0.62 * PPU);
        s.setFlipX(b.dir * viewSign() < 0); // art faces right
        this.birdSprites.set(b.id, s);
      }
      s.setPosition(sx(p.x), sy(p.y));
      s.scaleY = Math.abs(s.scaleX) * (0.62 / 0.8) * (0.85 + 0.15 * Math.sin((roundT - b.spawnAt) * 14));
    }
  }

  // ── FX ────────────────────────────────────────────────────────────────────
  private puff(at: Vec, key: string, size: number) {
    const img = this.add.image(sx(at.x), sy(at.y), key).setDepth(30).setDisplaySize(size * PPU, size * PPU).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: img, scale: img.scale * 1.8, alpha: 0, duration: 380, onComplete: () => img.destroy() });
  }

  private damageNumber(at: Vec, dmg: number, head: boolean) {
    const t = this.add
      .text(sx(at.x), sy(at.y) - 20, `-${dmg}`, gameLabel(head ? 54 : 40, head ? CSS.gold : CSS.white))
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({ targets: t, y: t.y - 70, alpha: 0, duration: 800, ease: 'Quad.Out', onComplete: () => t.destroy() });
  }

  private drawPreview() {
    this.preview.clear();
    const me = this.me;
    const hawk = me.armed && me.ability === 'hawkeye';
    if ((!settings.aimAssist && !hawk) || !me.charging || me.dead) return;
    const vel = velocityFor(me.aimDeg, me.facing, speedForCharge(me.charge01, me.stats.speedMul));
    const pts = tracePath(me.bowPoint(), vel, envForArrow(this.env, me.shotWindMul), this.layout.solids, hawk ? HAWKEYE.previewSeconds : 0.9, 5);
    pts.forEach((p, i) => {
      if (i === 0) return;
      const k = 1 - i / pts.length;
      this.preview.fillStyle(COLORS.gold, 0.25 + 0.6 * k);
      this.preview.fillCircle(sx(p.x), sy(p.y), 3 + 4 * k);
    });
  }

  // ── HUD ───────────────────────────────────────────────────────────────────
  private buildHud() {
    const depth = 50;
    // Edge HUD hugs the real screen edges on wide phones and follows them on resize (ui/view.ts).
    const edge = screenEdges(this);
    const pause = makeIconButton(this, edge.left + 70, 66, 'pause', 80, () => this.openPause()).setDepth(depth);
    pinToEdge(this, 'left', pause);
    pinToEdge(this, 'top', pause);

    // Left card = me, right card = opponent, whatever the seats.
    const card = (seat: Seat, right: boolean) => {
      const x0 = right ? edge.right - 140 - 440 : edge.left + 140;
      const g = this.add.graphics().setDepth(depth);
      g.fillStyle(0x000000, 0.3).fillRoundedRect(x0, 26 + 5, 440, 84, 42);
      g.fillStyle(COLORS.ink, 0.85).fillRoundedRect(x0, 26, 440, 84, 42);
      g.lineStyle(3, right ? COLORS.gem : COLORS.gold, 0.6).strokeRoundedRect(x0, 26, 440, 84, 42);
      const archer = this.archers[seat];
      const avX = right ? x0 + 440 - 46 : x0 + 46;
      const disc = this.add.circle(avX, 68, 36, right ? COLORS.gem : COLORS.gold).setDepth(depth);
      const avatar = archerAvatar(this, avX, 68, archer.character, 64).setDepth(depth);
      const name = right ? this.opponentLabel() : 'YOU';
      const nameX = right ? x0 + 440 - 96 : x0 + 96;
      const nameText = this.add.text(nameX, 50, name, gameLabel(26)).setOrigin(right ? 1 : 0, 0.5).setDepth(depth);
      const barX = right ? x0 + 34 : x0 + 96;
      const barBg = this.add.graphics().setDepth(depth);
      barBg.fillStyle(0x0f1421, 1).fillRoundedRect(barX, 76, 310, 22, 11);
      const fill = this.add.graphics().setDepth(depth);
      const text = this.add.text(right ? barX + 6 : barX + 310 - 6, 87, '100', bodyText(16, CSS.white, 800)).setOrigin(right ? 0 : 1, 0.5).setDepth(depth + 1);
      // The fill is redrawn at barX in its own local space, so moving the object moves the bar.
      pinToEdge(this, right ? 'right' : 'left', g, disc, avatar, nameText, barBg, fill, text);
      pinToEdge(this, 'top', g, disc, avatar, nameText, barBg, fill, text);
      this.hpBars[seat] = { fill, text, shown: this.archers[seat].maxHp, barX, right };
    };
    card(this.mySeat, false);
    card(this.oppSeat, true);

    const g = this.add.graphics().setDepth(depth);
    g.fillStyle(0x000000, 0.3).fillRoundedRect(GAME_W / 2 - 130, 22 + 5, 260, 92, 46);
    g.fillStyle(COLORS.ink, 0.9).fillRoundedRect(GAME_W / 2 - 130, 22, 260, 92, 46);
    g.lineStyle(3, COLORS.gold, 0.7).strokeRoundedRect(GAME_W / 2 - 130, 22, 260, 92, 46);
    this.scoreText = this.add.text(GAME_W / 2, 64, '0  :  0', gameLabel(58)).setOrigin(0.5).setDepth(depth);
    const firstTo = this.add.text(GAME_W / 2, 132, `FIRST TO ${MATCH.scoreToWin}`, bodyText(18, CSS.tertiary, 800)).setOrigin(0.5).setDepth(depth);
    // C9: a slow connection (round trip over 400 ms) gets a small notice; play continues.
    this.weakNet = this.add.text(GAME_W / 2, 166, '⚠ Weak connection', bodyText(22, CSS.gold, 800)).setOrigin(0.5).setDepth(depth).setVisible(false);

    // No wind or gravity readout: players read the wind from the arrows' flight (owner request).
    pinToEdge(this, 'top', g, this.scoreText, firstTo, this.weakNet);

    // Charge meter bottom-middle, out from under both thumbs; bow button bottom-right
    // (owner requests 2026-11-28: bow on the right; 2026-12-19: left side is for Sit).
    const mx = GAME_W / 2 - 190;
    const my = GAME_H - 86;
    const m = this.add.graphics().setDepth(depth);
    m.fillStyle(0x000000, 0.35).fillRoundedRect(mx, my - 30 + 5, 380, 60, 30);
    m.fillStyle(COLORS.ink, 0.9).fillRoundedRect(mx, my - 30, 380, 60, 30);
    m.lineStyle(3, COLORS.gold, 0.5).strokeRoundedRect(mx, my - 30, 380, 60, 30);
    this.chargeFill = this.add.graphics().setDepth(depth);
    this.chargeAt = { x: mx, y: my };
    this.chargeLabel = this.add.text(mx + 190, my - 1, 'HOLD TO DRAW', gameLabel(26)).setOrigin(0.5).setDepth(depth + 1);
    // chargeFill is redrawn at chargeAt in its own local space, so moving the object is enough.
    pinToEdge(this, 'bottom', m, this.chargeFill, this.chargeLabel);

    this.fireBtn = this.add.container(edge.right - 150, GAME_H - 150).setDepth(depth);
    const ring = this.add.circle(0, 6, 92, 0x000000, 0.35);
    const disc = this.add.circle(0, 0, 92, COLORS.ink, 0.85).setStrokeStyle(5, COLORS.gold, 0.8);
    // Painted bow with a nocked arrow, no caption.
    const icon = this.add.image(0, 0, bowArrowTexture(this)).setDisplaySize(150, 150);
    this.fireBtn.add([ring, disc, icon]);
    disc.setInteractive();
    disc.on('pointerdown', () => {
      this.fireBtn.setScale(0.92);
      this.playerPress();
    });
    disc.on('pointerup', () => this.fireBtn.setScale(1));
    disc.on('pointerout', () => this.fireBtn.setScale(1));
    pinToEdge(this, 'right', this.fireBtn);
    pinToEdge(this, 'bottom', this.fireBtn);

    // Ability button above the fire button: ring = meter, glows when full, gold when armed.
    this.abilityBtn = this.add.container(edge.right - 150, GAME_H - 370).setDepth(depth);
    const abDisc = this.add.circle(0, 0, 58, COLORS.ink, 0.85).setStrokeStyle(4, COLORS.gold, 0.4);
    this.abilityRing = this.add.graphics();
    this.abilityLabel = this.add.text(0, 0, ABILITIES[this.me.ability].short, gameLabel(22)).setOrigin(0.5);
    this.abilityBtn.add([abDisc, this.abilityRing, this.abilityLabel]);
    abDisc.setInteractive();
    abDisc.on('pointerdown', () => this.toggleArm());
    pinToEdge(this, 'right', this.abilityBtn);
    pinToEdge(this, 'bottom', this.abilityBtn);

    // Sit (the duck prototype; players see "Sit"): the whole left half of the screen is the button,
    // the right half draws. This is the marker for the left thumb; it takes no input itself.
    // Built in every match and shown while Sit is on (setSitOn): online the host decides each round.
    {
      this.duckBtn = this.add.container(edge.left + 150, GAME_H - 150).setDepth(depth).setVisible(false);
      this.duckDisc = this.add.circle(0, 0, 92, COLORS.ink, 0.85).setStrokeStyle(5, COLORS.gold, 0.8);
      const ring = this.add.circle(0, 6, 92, 0x000000, 0.35);
      this.duckBtn.add([ring, this.duckDisc]);
      const art = `${ARCHERS[this.me.character].art}_duck`;
      if (this.textures.exists(art)) {
        // The player's own archer, kneeling.
        const icon = this.add.image(0, -12, art);
        icon.setScale(230 / icon.height); // the figure fills about half its frame
        this.duckBtn.add(icon);
      }
      // Above the disc, where the thumb doesn't cover it.
      this.duckBtn.add(this.add.text(0, -118, 'SIT', gameLabel(28)).setOrigin(0.5));
      const tip = this.add.text(edge.left + 60, GAME_H - 370, 'HOLD LEFT SIDE TO SIT', gameLabel(24)).setOrigin(0, 0.5).setDepth(depth).setVisible(false);
      this.sitTip = tip;
      pinToEdge(this, 'left', this.duckBtn, tip);
      pinToEdge(this, 'bottom', this.duckBtn, tip);
    }

    // Connection banner (opponent reconnecting / we are reconnecting).
    this.statusBg = this.add.rectangle(GAME_W / 2, GAME_H * 0.62, 880, 96, COLORS.ink, 0.9).setDepth(70).setStrokeStyle(3, COLORS.gold, 0.6).setVisible(false);
    this.statusText = this.add.text(GAME_W / 2, GAME_H * 0.62, '', gameLabel(40)).setOrigin(0.5).setDepth(71).setVisible(false);
  }

  private opponentLabel() {
    const o = this.opponent;
    return this.mode === 'cpu' ? o.name : `${o.name} · LV ${o.level}`;
  }

  private updateScore(pop = false) {
    this.scoreText.setText(`${this.scores[this.mySeat]}  :  ${this.scores[this.oppSeat]}`);
    if (pop) this.tweens.add({ targets: this.scoreText, scale: 1.35, duration: 120, yoyo: true });
  }

  private updateHp(seat: Seat, instant = false) {
    const bar = this.hpBars[seat];
    if (!bar) return;
    if (instant) bar.shown = this.archers[seat].hp;
    bar.text.setText(String(this.archers[seat].hp));
    this.drawHp(seat);
  }

  private animateHp(seat: Seat, dt: number) {
    const bar = this.hpBars[seat];
    const target = this.archers[seat].hp;
    if (Math.abs(bar.shown - target) < 0.5) return;
    bar.shown += (target - bar.shown) * Math.min(1, dt * 10);
    this.drawHp(seat);
  }

  private drawHp(seat: Seat) {
    const bar = this.hpBars[seat];
    const pct = Math.max(0, bar.shown / this.archers[seat].maxHp);
    bar.fill.clear();
    if (pct <= 0) return;
    const w = Math.max(22, 310 * pct);
    bar.fill.fillStyle(hpColor(pct), 1);
    bar.fill.fillRoundedRect(bar.right ? bar.barX + 310 - w : bar.barX, 76, w, 22, 11);
    bar.fill.fillStyle(0xffffff, 0.25).fillRoundedRect(bar.right ? bar.barX + 310 - w + 4 : bar.barX + 4, 79, w - 8, 6, 3);
  }

  private updateChargeHud() {
    const me = this.me;
    this.chargeFill.clear();
    if (me.charging) {
      const p = me.charge01;
      const color =
        p < 0.5
          ? Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(51, 184, 89), new Phaser.Display.Color(255, 217, 51), 100, p * 200)
          : Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(255, 217, 51), new Phaser.Display.Color(242, 63, 63), 100, (p - 0.5) * 200);
      const w = Math.max(40, 364 * p);
      this.chargeFill.fillStyle(Phaser.Display.Color.GetColor(color.r, color.g, color.b), 1).fillRoundedRect(this.chargeAt.x + 8, this.chargeAt.y - 22, w, 44, 22);
      this.chargeLabel.setText(`${Math.round(p * 100)}%`);
    } else {
      this.chargeLabel.setText(this.roundLive && !this.netBlocked ? 'HOLD TO DRAW' : '');
    }
  }

  // ── Pause / leave / end ───────────────────────────────────────────────────
  /** Also the Android back button (src/native/back.ts). */
  openPause() {
    if (this.paused || this.matchOver) return;
    // The winning point is already scored and the result screen is on its way.
    if (!this.match && this.scores.some((s) => s >= MATCH.scoreToWin)) return;
    if (this.me.charging) {
      this.me.cancelCharge();
      Sfx.cancelDraw();
    }
    if (this.liveOpponent) {
      // An online match can't be paused — the opponent keeps playing. Offer to leave. A disguised
      // bot match behaves the same, or the pause screen would give the bot away.
      this.paused = true;
      confirm(
        this,
        'LEAVE MATCH?',
        'The match keeps running while this is open.\nLeaving counts as a loss.',
        'LEAVE',
        () => (this.mode === 'online' ? this.leaveOnline() : this.leaveBot()),
        () => (this.paused = false),
      );
      return;
    }
    this.paused = true;
    const frozen = this.tweens.getTweens();
    frozen.forEach((t) => t.pause());
    const m = makeModal(this, 640, 520, 'PAUSED', () => {
      this.paused = false;
      frozen.forEach((t) => t.isPaused() && t.resume());
    });
    m.content.add(this.add.text(0, m.headerY + 60, `Round ${this.round}  ·  ${this.scores[this.mySeat]} : ${this.scores[this.oppSeat]}`, bodyText(24)).setOrigin(0.5));
    m.content.add(makeButton(this, 0, 20, 360, 96, 'RESUME', () => m.close(), { skin: 'lime', icon: 'play' }));
    m.content.add(
      makeButton(this, 0, 140, 360, 96, 'QUIT', () => {
        this.matchOver = true;
        this.scene.start('Menu');
      }, { skin: 'danger', icon: 'exit' }),
    );
  }

  /**
   * Another device took the account over (KickedScene): this match ends as left — a loss with no
   * rewards (the server would count this device's report as an abandon anyway).
   */
  onKicked() {
    if (this.matchOver) return;
    this.matchOver = true;
    this.roundLive = false;
    const matchId = this.match?.matchId ?? this.ticket ?? undefined;
    if (this.match) {
      this.net!.leave();
      this.net!.disconnect();
      this.match.dispose();
    }
    if (!matchId) return;
    recordAbandon(matchId);
    void economy.reportMatch({
      mode: this.d.friendly ? 'friend' : this.mode,
      won: false,
      abandon: true,
      matchId,
      scores: [this.scores[this.mySeat], this.scores[this.oppSeat]],
      headshots: this.stats.headshots,
      birds: this.stats.birds,
    });
  }

  /**
   * A bot match reacts to this device losing its connection exactly like an online duel does:
   * the same "reconnecting" banner, nobody can shoot (the bot waits too), and after the same 15 s
   * the match is lost by leaving. Without this the "opponent" would play on offline and give
   * itself away.
   */
  private watchBotConnection() {
    let drop: Phaser.Time.TimerEvent | null = null;
    const lost = () => {
      if (this.matchOver || drop) return;
      this.selfConnection('reconnecting');
      drop = this.time.delayedCall(PLAYER_TTL_MS, () => this.leaveBot());
    };
    const back = () => {
      if (this.matchOver || !drop) return;
      drop.remove();
      drop = null;
      this.selfConnection('online');
    };
    window.addEventListener('offline', lost);
    window.addEventListener('online', back);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', back);
    });
    if (!navigator.onLine) lost();
  }

  /** Leaving a disguised bot match: a loss with no rewards, exactly like leaving an online duel. */
  private leaveBot() {
    if (this.matchOver) return;
    this.finishMatch({ won: false, draw: false, reason: 'abandon', seatScores: this.scores });
  }

  private leaveOnline() {
    if (this.matchOver) return;
    const matchId = this.match!.matchId;
    const net = this.net!;
    // Say so first (QA B1), then give the message a moment to go out before the socket closes —
    // otherwise the opponent sees a plain drop and waits out the 15 s rejoin window.
    this.match!.sayBye();
    this.match!.dispose();
    setTimeout(() => {
      net.leave();
      net.disconnect();
    }, 400);
    this.finishMatch({ won: false, draw: false, reason: 'abandon', matchId, seatScores: this.scores, dropOnline: true });
  }

  private finishMatch(r: { won: boolean; draw: boolean; reason: MatchEndReason; matchId?: string; seatScores: [number, number]; dropOnline?: boolean }) {
    if (this.matchOver) return;
    this.matchOver = true;
    this.roundLive = false;
    this.tweens.timeScale = 1; // the result fade must run at full speed
    const result: MatchResult = {
      mode: this.mode,
      won: r.won,
      draw: r.draw,
      reason: r.reason,
      matchId: r.matchId ?? this.ticket ?? (this.mode === 'online' ? undefined : crypto.randomUUID()),
      ticketed: this.mode === 'online' ? this.registered !== null : this.ticket !== null,
      gear: this.archers[this.mySeat].gear,
      friendly: this.d.friendly,
      scores: [r.seatScores[this.mySeat], r.seatScores[this.oppSeat]],
      character: this.me.character,
      opponent: { ...this.opponent, character: this.archers[this.oppSeat].character },
      difficulty: this.d.difficulty,
      ...this.stats,
      online: this.match && !r.dropOnline ? { match: this.match, net: this.net! } : undefined,
    };
    console.info('[match] over', { mode: this.mode, reason: r.reason, won: r.won, scores: result.scores });
    // Leave for the result screen no matter what. A fade that is already running (force replaces
    // it) or a stalled game loop used to leave the scene frozen with input off; the timer below
    // runs outside the game loop as a last resort.
    let left = false;
    const toResult = (forced: boolean) => {
      if (left || !this.scene.isActive()) return;
      left = true;
      if (forced) console.warn('[match] result transition was forced after the fade stalled');
      this.scene.start('Result', result);
    };
    this.worldCam.fade(400, 10, 14, 28, true);
    this.cameras.main.fade(400, 10, 14, 28, true);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => toResult(false));
    setTimeout(() => toResult(true), 1500);
  }

}
