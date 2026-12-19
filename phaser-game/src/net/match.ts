import { DAMAGE, MATCH } from '../config';
import { statsFor } from '../economy/stats';
import { AbilityId, abilityOf, isAbilityId, limbDamage, METER, meterAfterHit, shotsFor } from '../game/abilities';
import { archerOrUnknown, Gear, isArrowId, isBowId, STARTER_GEAR } from '../economy/data';
import type { ZoneName } from '../game/ballistics';
import type { Vec } from '../util/math';
import { generateArena } from '../game/arena';
import { DuckState, duckedZone, SIT_NET_GRACE_SEC } from '../game/duck';
import { bowPointFor } from '../game/geometry';
import {
  DRAW_WINDOW_MS,
  MatchEndReason,
  NetMsg,
  PeerProfile,
  PLAYER_TTL_MS,
  REMATCH_TIMEOUT_MS,
  RoomMatchState,
  ROUND_LEAD_MS,
  Seat,
  validateFire,
} from './protocol';
import type { ConnectionState, NetClient } from './types';

type FireMsg = Extract<NetMsg, { t: 'fire' }>;
type HitMsg = Extract<NetMsg, { t: 'hit' }>;

export interface MatchResultInfo {
  matchId: string;
  winner: Seat | null;
  reason: MatchEndReason;
  scores: [number, number];
  mySeat: Seat;
}

/** What the game scene implements to show an online match. */
export interface MatchView {
  roundStart(info: { round: number; seed: number; startAt: number; scores: [number, number] }): void;
  remoteCharge(seat: Seat, on: boolean): void;
  /** The other player sat down or stood up (already checked by the host when we are host). Optional. */
  remoteSit?(seat: Seat, down: boolean): void;
  /** An opponent arrow; `ageMs` is how long it has already been flying (fast-forward it). */
  remoteFire(msg: FireMsg, ageMs: number): void;
  hit(msg: HitMsg): void;
  /** Ability meters changed (spent, or a rejoin). Hits carry them too. Optional. */
  meters?(m: [number, number]): void;
  roundEnd(info: { scores: [number, number]; draw: boolean; nextAt: number }): void;
  matchEnd(result: MatchResultInfo): void;
  /** Opponent connection: 'here', or reconnecting with seconds left. */
  opponentStatus(state: 'here' | 'reconnecting', secondsLeft: number): void;
  selfConnection(state: ConnectionState): void;
  rematch(state: 'none' | 'requestedByMe' | 'requestedByThem' | 'starting' | 'declined' | 'expired'): void;
}

interface ShotRecord {
  seat: Seat;
  round: number;
  firedAt: number;
  resolved: boolean;
  ability?: AbilityId;
}

const newId = () => Math.random().toString(36).slice(2, 10);
/** After a match is decided the host repeats matchEnd this often, for this long. */
const END_RESEND_EVERY_MS = 1_000;
const END_RESEND_FOR_MS = 30_000;
/**
 * The host shows the result only once the guest confirms it got matchEnd (or this long has passed
 * while the host itself is connected). A host cut off at the final kill would otherwise declare a
 * win alone while the guest took over refereeing and played on — two different matches.
 */
const END_ACK_WAIT_MS = 5_000;

/**
 * Online duel rules on top of a NetClient (docs/ONLINE_AND_ACCOUNTS.md).
 *
 * The room's master client is the referee: it validates shots, decides hits/HP/score/rounds and
 * keeps the authoritative state in room properties. Both players simulate arrows locally from FIRE
 * messages; on the non-host, hits are visual until the host's HIT arrives (G4).
 */
export class OnlineMatch {
  mySeat: Seat = 0;
  private _opponent: PeerProfile | null;
  private state: RoomMatchState;
  private shots = new Map<string, ShotRecord>();
  private lastShotAt: [number | undefined, number | undefined] = [undefined, undefined];
  private shotSeq = 0;
  /** Host: when the draw window after the first kill closes, and who died first. */
  private ending: { closesAt: number; firstVictim: Seat; killTime: number; secondVictim: Seat | null } | null = null;
  private nextRoundAt = 0;
  private opponentAwaySince: number | null = null;
  private rematchVotes: [boolean, boolean] = [false, false];
  private rematchDeadline = 0;
  private finished = false;
  private offs: (() => void)[] = [];
  private seenMsgs = new Set<string>();
  /**
   * Host: after the match is decided, keep repeating matchEnd for a while. A phone that blinked
   * out at the final kill otherwise never hears the match is over and sits in a dead game screen
   * (it only resyncs after a full reconnect, which a short blip never triggers).
   */
  private endResend: { until: number; next: number; msg: NetMsg } | null = null;
  /** The last match this side finished, so a repeated matchEnd is ignored. */
  private lastEndedId: string | null = null;
  /** Host: the match is decided but not yet shown — waiting for the guest's matchEndAck. */
  private pendingEnd: { winner: Seat | null; reason: MatchEndReason; deadline: number } | null = null;
  /** Host: each seat's Sit state as the referee sees it (game/duck.ts rules), stepped on the server clock. */
  private ducks: [DuckState, DuckState] = [new DuckState(), new DuckState()];
  private ducksAt = 0;
  /**
   * Host: the game-wide Sit switch (state/features.ts), read when the match is made. Each round
   * start carries it, so the guest follows the host even if its own copy of the switch differs.
   */
  sitFeature = false;

  constructor(
    private readonly net: NetClient,
    private readonly me: PeerProfile,
    private view: MatchView,
    /** Bow position of a seat in the current round (FIRE validation). Defaults to the arena's. */
    private readonly bowOf: (seat: Seat) => Vec = (seat) => arenaBow(this.state.seed, seat),
  ) {
    const opp = net.actors().find((a) => a.actorId !== net.actorId);
    const theirs = (opp?.props as unknown as PeerProfile) ?? null;
    // An archer id this build does not know (a newer client) plays and shows as a Soldier instead of crashing.
    this._opponent = theirs ? { ...theirs, character: archerOrUnknown(theirs.character) } : null;
    const existing = net.roomProps().match as RoomMatchState | undefined;
    this.state = existing ?? {
      matchId: newId(),
      phase: 'waiting',
      round: 0,
      seed: 0,
      startAt: 0,
      scores: [0, 0],
      meters: [0, 0],
      hp: [100, 100], // replaced with each archer's health when a round starts
      winner: null,
      reason: null,
      seats: [net.isMaster() ? me.uid : opp?.userId ?? '', net.isMaster() ? opp?.userId ?? '' : me.uid],
    };
    this.mySeat = this.state.seats[1] === me.uid ? 1 : 0;

    this.offs.push(
      net.on('message', (_from, msg) => this.onMessage(msg)),
      net.on('actorLeft', (_id, inactive) => this.onOpponentLeft(inactive)),
      net.on('actorRejoined', () => this.onOpponentBack()),
      net.on('masterChanged', () => {
        /* becoming host is handled lazily: host-only paths check net.isMaster() */
      }),
      net.on('connection', (s) => this.onSelfConnection(s)),
      net.on('joined', (info) => info.rejoin && this.resync()),
      net.on('tick', (dt) => this.update(dt)),
    );
  }

  get opponent(): PeerProfile | null {
    return this._opponent;
  }

  /** The opponent's archer level and gear after checking their signed loadout (MatchmakingScene). */
  setOpponentLevel(level: number, gear: Gear = STARTER_GEAR) {
    if (this._opponent) this._opponent = { ...this._opponent, archerLevel: level, bow: gear.bow, arrow: gear.arrow };
  }

  /** The bow and arrow in a seat (Starter when unknown). */
  gearOf(seat: Seat): Gear {
    const p = this.profileOf(seat);
    return { bow: isBowId(p?.bow) ? p.bow : STARTER_GEAR.bow, arrow: isArrowId(p?.arrow) ? p.arrow : STARTER_GEAR.arrow };
  }

  /** The profile (archer + level) sitting in a seat. */
  profileOf(seat: Seat): PeerProfile | null {
    return seat === this.mySeat ? this.me : this.opponent;
  }

  statsOf(seat: Seat) {
    const p = this.profileOf(seat);
    return statsFor(archerOrUnknown(p?.character ?? 'adventurer'), p?.archerLevel ?? 1, this.gearOf(seat));
  }

  private fullHp(): [number, number] {
    return [this.statsOf(0).maxHp, this.statsOf(1).maxHp];
  }

  /** Hand the match to another screen (game ↔ result screen for rematches). */
  setView(view: MatchView) {
    this.view = view;
  }

  get opponentSeat(): Seat {
    return (1 - this.mySeat) as Seat;
  }

  /** The round being played right now (a screen that opens late starts from this, not round 1). */
  get currentRound() {
    const s = this.state;
    return { round: s.round, seed: s.seed, startAt: s.startAt, scores: [...s.scores] as [number, number], hp: [...s.hp] as [number, number] };
  }

  get matchId() {
    return this.state.matchId;
  }
  get scores() {
    return this.state.scores;
  }
  get meters(): [number, number] {
    return [...(this.state.meters ?? [0, 0])] as [number, number];
  }
  get round() {
    return this.state.round;
  }
  get isHost() {
    return this.net.isMaster();
  }
  get phase() {
    return this.state.phase;
  }
  /** Sit is on in this match (the host's switch, as of the current round). */
  get sitOn() {
    return this.state.sit === true;
  }

  /** Host kicks off round 1 once both players are in. Non-host waits for ROUND_START. */
  begin() {
    if (!this.isHost) return;
    this.net.closeRoom();
    this.startRound(1);
  }

  dispose() {
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  // ── local player → network ────────────────────────────────────────────────
  localCharge(on: boolean) {
    if (this.state.phase !== 'live') return;
    this.net.send({ t: 'charge', seat: this.mySeat, on, round: this.state.round });
  }

  /**
   * The local player sat down or stood up. False when the host's own sit breaks the rules (the
   * scene checks first, so that only happens if the two copies drift); a guest's sit is checked by the host.
   */
  localSit(down: boolean): boolean {
    if (!this.sitOn || this.state.phase !== 'live') return false;
    if (this.isHost && !this.applySit(this.mySeat, down, 0)) return false;
    this.net.send({ t: 'sit', seat: this.mySeat, down, round: this.state.round });
    return true;
  }

  /** Host: apply a sit or stand to a seat's referee state. False if the rules refuse it. */
  private applySit(seat: Seat, down: boolean, graceSec: number): boolean {
    this.stepDucks();
    const d = this.ducks[seat];
    if (!down) {
      d.release();
      return true;
    }
    return this.state.hp[seat] > 0 && d.press(graceSec);
  }

  private stepDucks() {
    const now = this.net.serverTime();
    const dt = this.ducksAt ? Math.max(0, now - this.ducksAt) / 1000 : 0;
    this.ducksAt = now;
    if (dt > 0) this.ducks.forEach((d) => d.step(dt));
  }

  private resetDucks() {
    this.ducks.forEach((d) => d.reset());
    this.ducksAt = this.net.serverTime();
  }

  localFire(origin: Vec, vel: Vec, ability?: AbilityId): string | null {
    if (this.state.phase !== 'live' && this.state.phase !== 'ending') return null;
    const shotId = `${this.mySeat}-${this.state.round}-${++this.shotSeq}`;
    const msg: FireMsg = { t: 'fire', seat: this.mySeat, shotId, origin, vel, firedAt: this.net.serverTime(), round: this.state.round, ...(ability ? { ability } : {}) };
    // The host validates its own ability shot first: a rejected one is never shown to the guest.
    const accepted = this.isHost ? this.registerShot(msg) : true;
    if (!accepted && ability) return null;
    this.net.send(msg);
    return shotId;
  }

  /**
   * The scene's arrow simulation touched an archer. Only the host turns that into damage;
   * everyone else waits for HIT.
   */
  reportHit(shotId: string, victim: Seat, zone: ZoneName) {
    if (!this.isHost || this.finished) return;
    const shot = this.shots.get(shotId);
    if (!shot || shot.resolved || shot.round !== this.state.round) return;
    if (this.state.phase !== 'live' && this.state.phase !== 'ending') return;
    if (this.state.hp[victim] <= 0) return;
    // In the draw window only arrows already in flight at the first kill still count (G1).
    if (this.ending && shot.firedAt > this.ending.killTime) return;
    shot.resolved = true;
    // Sit: a seated archer's tucked head takes body damage (the scene already used the lower zones).
    this.stepDucks();
    zone = duckedZone(zone, this.sitOn && this.ducks[victim].down);

    // Headshots always kill; body/leg damage scales with the shooter's archer (ECONOMY.md §4.2).
    const base = Math.round((zone === 'body' ? DAMAGE.body : DAMAGE.limb) * this.statsOf(shot.seat).dmg);
    const dmg = zone === 'head' ? this.state.hp[victim] : limbDamage(base, shot.ability);
    const hp: [number, number] = [...this.state.hp] as [number, number];
    const before = hp[victim];
    hp[victim] = Math.max(0, hp[victim] - dmg);
    const killed = hp[victim] === 0;
    this.state.hp = hp;
    this.state.meters = meterAfterHit(this.meters, shot.seat, victim, before - hp[victim], killed);
    const msg: HitMsg = { t: 'hit', shotId, victim, zone, dmg, hp, killed, round: this.state.round, meters: this.meters };
    this.net.send(msg);
    this.view.hit(msg);

    if (killed) {
      if (!this.ending) {
        this.ending = { closesAt: this.net.serverTime() + DRAW_WINDOW_MS, firstVictim: victim, killTime: this.net.serverTime(), secondVictim: null };
        this.state.phase = 'ending';
      } else if (victim !== this.ending.firstVictim) {
        this.ending.secondVictim = victim;
      }
    }
    this.publish();
  }

  /** Player tapped Rematch on the result screen. */
  requestRematch() {
    if (this.state.phase !== 'over' || this.state.reason !== 'score') return;
    this.rematchVotes[this.mySeat] = true;
    this.rematchDeadline = this.net.serverTime() + REMATCH_TIMEOUT_MS;
    this.net.send({ t: 'rematch', seat: this.mySeat, action: this.rematchVotes[1 - this.mySeat] ? 'accept' : 'request' });
    this.view.rematch(this.rematchVotes[1 - this.mySeat] ? 'starting' : 'requestedByMe');
    this.maybeStartRematch();
  }

  declineRematch() {
    this.net.send({ t: 'rematch', seat: this.mySeat, action: 'decline' });
  }

  /** Leaving on purpose: tell the opponent, so they win at once rather than after the 15 s rejoin window (QA B1). */
  sayBye() {
    this.net.send({ t: 'bye', seat: this.mySeat });
  }

  // ── frame tick ────────────────────────────────────────────────────────────
  /** Runs on every network tick (subscribed in the constructor); safe to call extra times. */
  update(_dtMs = 0) {
    const now = this.net.serverTime();
    this.stepDucks();

    if (this.opponentAwaySince !== null && this.state.phase !== 'over') {
      const left = Math.max(0, Math.ceil((PLAYER_TTL_MS - (now - this.opponentAwaySince)) / 1000));
      this.view.opponentStatus('reconnecting', left);
    }

    if (this.state.phase === 'countdown' && now >= this.state.startAt) {
      this.state.phase = 'live';
    }

    if (this.pendingEnd) {
      if (!this.isHost) this.pendingEnd = null; // refereeing moved to the other phone: its state wins (resync)
      else if (now >= this.pendingEnd.deadline && this.net.connection === 'online') this.settleEnd();
    }
    if (this.endResend) {
      if (this.state.phase !== 'over' || !this.isHost || now >= this.endResend.until) this.endResend = null;
      else if (now >= this.endResend.next) {
        this.endResend.next = now + END_RESEND_EVERY_MS;
        this.net.send(this.endResend.msg);
      }
    }

    if (!this.isHost || this.finished) {
      if (this.state.phase === 'over' && this.rematchDeadline && now > this.rematchDeadline && !this.rematchStarted) {
        this.rematchDeadline = 0;
        this.view.rematch('expired');
      }
      return;
    }

    // Host duties.
    if (this.ending && now >= this.ending.closesAt) this.closeRound();
    if (this.state.phase === 'ending' && !this.ending && this.nextRoundAt && now >= this.nextRoundAt) {
      this.nextRoundAt = 0;
      this.startRound(this.state.round + 1);
    }
  }

  // ── host logic ────────────────────────────────────────────────────────────
  private startRound(round: number) {
    const seed = (Math.random() * 2 ** 31) | 0;
    const startAt = this.net.serverTime() + ROUND_LEAD_MS;
    this.state = { ...this.state, phase: 'countdown', round, seed, startAt, hp: this.fullHp(), sit: this.sitFeature };
    this.endResend = null;
    this.ending = null;
    this.shots.clear();
    this.lastShotAt = [undefined, undefined];
    this.resetDucks();
    const msg: NetMsg = { t: 'roundStart', round, seed, startAt, scores: this.state.scores, sit: this.sitFeature };
    this.publish(); // props first: the joiner reads the (new) matchId from them on roundStart
    this.net.send(msg);
    this.view.roundStart({ round, seed, startAt, scores: this.state.scores });
  }

  private closeRound() {
    const e = this.ending!;
    this.ending = null;
    const draw = e.secondVictim !== null;
    const scores: [number, number] = [...this.state.scores] as [number, number];
    if (!draw) scores[(1 - e.firstVictim) as Seat]++;
    this.state.scores = scores;
    const winner = scores[0] >= MATCH.scoreToWin ? 0 : scores[1] >= MATCH.scoreToWin ? 1 : null;
    if (winner !== null) {
      this.endMatch(winner as Seat, 'score');
      return;
    }
    this.nextRoundAt = this.net.serverTime() + MATCH.respawnDelay * 1000;
    const msg: NetMsg = { t: 'roundEnd', round: this.state.round, scores, draw, nextAt: this.nextRoundAt };
    this.net.send(msg);
    this.publish();
    this.view.roundEnd({ scores, draw, nextAt: this.nextRoundAt });
  }

  private endMatch(winner: Seat | null, reason: MatchEndReason) {
    if (this.finished || this.pendingEnd) return;
    this.state = { ...this.state, phase: 'over', winner, reason };
    const msg: NetMsg = { t: 'matchEnd', winner, reason, scores: this.state.scores, matchId: this.state.matchId };
    this.net.send(msg);
    const at = this.net.serverTime();
    this.endResend = { until: at + END_RESEND_FOR_MS, next: at + END_RESEND_EVERY_MS, msg };
    this.publish();
    // A decided score is shown once the guest has it too; a forfeit has nobody left to ask.
    if (reason === 'score') this.pendingEnd = { winner, reason, deadline: at + END_ACK_WAIT_MS };
    else this.finish(winner, reason);
  }

  /** The guest confirmed (or the wait ran out while we were connected): show the result. */
  private settleEnd() {
    const p = this.pendingEnd;
    if (!p) return;
    this.pendingEnd = null;
    this.finish(p.winner, p.reason);
  }

  private finish(winner: Seat | null, reason: MatchEndReason) {
    if (this.finished) return;
    this.finished = true;
    this.lastEndedId = this.state.matchId;
    this.state = { ...this.state, phase: 'over', winner, reason };
    this.view.matchEnd({ matchId: this.state.matchId, winner, reason, scores: this.state.scores, mySeat: this.mySeat });
  }

  private registerShot(msg: FireMsg): boolean {
    const reason = validateFire(msg, this.bowOf(msg.seat), this.lastShotAt[msg.seat], this.state.round, this.statsOf(msg.seat).speedMul);
    if (reason) return false;
    // Sit: no shot while seated. Standing up (rising) is allowed here: the stand message is sent
    // before the shot, and the host's copy runs a little behind the shooter's own.
    this.stepDucks();
    if (this.sitOn && this.ducks[msg.seat].down) return false;
    let ability: AbilityId | undefined;
    if (msg.ability !== undefined) {
      const own = abilityOf(archerOrUnknown(this.profileOf(msg.seat)?.character ?? 'adventurer'));
      if (!isAbilityId(msg.ability) || msg.ability !== own || this.meters[msg.seat] < METER.full) return false;
      ability = msg.ability;
      const m = this.meters;
      m[msg.seat] = 0;
      this.state.meters = m;
      this.net.send({ t: 'meter', meters: m, round: this.state.round });
      this.view.meters?.(m);
      this.publish();
    }
    this.lastShotAt[msg.seat] = msg.firedAt;
    for (const s of shotsFor(msg.shotId, msg.vel, ability)) {
      this.shots.set(s.shotId, { seat: msg.seat, round: msg.round, firedAt: msg.firedAt, resolved: false, ability });
    }
    return true;
  }

  private publish() {
    if (this.isHost) this.net.setProps({ match: { ...this.state } });
  }

  // ── network → match ───────────────────────────────────────────────────────
  private onMessage(msg: NetMsg) {
    // Drop duplicates (G3). Fire ids are unique; others keyed by type+round.
    const key = msg.t === 'fire' ? `f:${msg.shotId}` : msg.t === 'hit' ? `h:${msg.shotId}` : null;
    if (key) {
      if (this.seenMsgs.has(key)) return;
      this.seenMsgs.add(key);
    }
    switch (msg.t) {
      case 'roundStart':
        if (msg.round < this.state.round && !(msg.round === 1 && this.rematchStarted)) return;
        // A match we already finished stays finished: a late ROUND_START (held up by a stalled or
        // backgrounded connection) must not reopen it and report a second, different result.
        if (this.finished && !this.rematchStarted) return;
        this.rematchStarted = false;
        this.finished = false;
        {
          const pm = this.net.roomProps().match as RoomMatchState | undefined;
          if (pm?.matchId) this.state.matchId = pm.matchId;
        }
        this.state = { ...this.state, phase: 'countdown', round: msg.round, seed: msg.seed, startAt: msg.startAt, scores: msg.scores, hp: this.fullHp(), sit: msg.sit === true };
        this.resetDucks();
        if (msg.round === 1) this.state.meters = [0, 0];
        this.view.roundStart({ round: msg.round, seed: msg.seed, startAt: msg.startAt, scores: msg.scores });
        return;
      case 'charge':
        if (msg.round === this.state.round && msg.seat !== this.mySeat) this.view.remoteCharge(msg.seat, msg.on);
        return;
      case 'sit':
        if (msg.round !== this.state.round || msg.seat === this.mySeat || !this.sitOn) return;
        // The host shows (and referees) only a sit the rules allow; the guest mirrors the host.
        if (this.isHost && !this.applySit(msg.seat, msg.down, SIT_NET_GRACE_SEC)) return;
        this.view.remoteSit?.(msg.seat, msg.down);
        return;
      case 'fire': {
        if (msg.round !== this.state.round || msg.seat === this.mySeat) return; // G2: stale round
        if (this.isHost && !this.registerShot(msg)) return; // G5: impossible shot
        const age = Math.max(0, Math.min(500, this.net.serverTime() - msg.firedAt));
        this.view.remoteFire(msg, age);
        return;
      }
      case 'hit':
        if (msg.round !== this.state.round || this.isHost) return;
        this.state.hp = msg.hp;
        this.state.meters = msg.meters;
        this.view.hit(msg);
        return;
      case 'meter':
        if (msg.round !== this.state.round || this.isHost) return;
        this.state.meters = msg.meters;
        this.view.meters?.(msg.meters);
        return;
      case 'roundEnd':
        if (msg.round !== this.state.round) return;
        this.state.scores = msg.scores;
        this.state.phase = 'ending';
        this.view.roundEnd({ scores: msg.scores, draw: msg.draw, nextAt: msg.nextAt });
        return;
      case 'matchEnd':
        this.net.send({ t: 'matchEndAck', matchId: msg.matchId });
        if (msg.matchId === this.lastEndedId) return; // a repeat (see endResend)
        this.lastEndedId = msg.matchId;
        this.state.scores = msg.scores;
        this.state.matchId = msg.matchId;
        this.finish(msg.winner, msg.reason);
        return;
      case 'rematch':
        if (msg.action === 'decline') {
          this.view.rematch('declined');
          return;
        }
        this.rematchVotes[msg.seat] = true;
        this.rematchDeadline = this.net.serverTime() + REMATCH_TIMEOUT_MS;
        this.view.rematch(this.rematchVotes[this.mySeat] ? 'starting' : 'requestedByThem');
        this.maybeStartRematch();
        return;
      case 'matchEndAck':
        if (this.isHost && msg.matchId === this.state.matchId) this.settleEnd();
        return;
      case 'bye':
        // Only the opponent can concede for themselves; it ends the match like a drop past the window.
        if (msg.seat === this.mySeat) return;
        this.onOpponentLeft(false);
        return;
      case 'hello':
        return;
    }
  }

  private rematchStarted = false;

  private maybeStartRematch() {
    if (!this.rematchVotes[0] || !this.rematchVotes[1]) return;
    this.rematchVotes = [false, false];
    this.rematchDeadline = 0;
    this.rematchStarted = true;
    if (!this.isHost) return;
    this.finished = false;
    this.state = { ...this.state, matchId: newId(), scores: [0, 0], winner: null, reason: null, round: 0, meters: [0, 0] };
    this.startRound(1);
  }

  private onOpponentLeft(inactive: boolean) {
    console.info('[match] opponent left', { inactive, phase: this.state.phase });
    if (this.state.phase === 'over') {
      if (!inactive) this.settleEnd(); // gone for good: nobody left to confirm
      // Opponent left the result screen: no rematch possible (P3).
      if (!inactive) {
        this.rematchVotes = [false, false];
        this.rematchDeadline = 0;
        this.view.rematch('declined');
      }
      return;
    }
    if (inactive) {
      this.opponentAwaySince = this.net.serverTime();
      this.view.opponentStatus('reconnecting', Math.ceil(PLAYER_TTL_MS / 1000));
      return;
    }
    // Gone for good: forfeit win for us (C2/C6). We are master now if we weren't.
    this.opponentAwaySince = null;
    const winner = this.mySeat;
    if (this.isHost) this.endMatch(winner, 'forfeit');
    else this.finish(winner, 'forfeit');
  }

  private onOpponentBack() {
    this.opponentAwaySince = null;
    this.view.opponentStatus('here', 0);
    // Replay the interrupted round from full health, same score — simplest fair restart.
    if (this.isHost && this.state.phase !== 'over') {
      this.ending = null;
      this.startRound(Math.max(1, this.state.round));
    }
  }

  private onSelfConnection(s: ConnectionState) {
    this.view.selfConnection(s);
    if (s === 'lost' && !this.finished) {
      // Could not get back in within the TTL: it counts as a loss (C4).
      this.finish((1 - this.mySeat) as Seat, 'abandon');
    }
  }

  /** We rejoined after a drop: adopt the room's authoritative state (C3). */
  private resync() {
    const s = this.net.roomProps().match as RoomMatchState | undefined;
    if (!s) return;
    this.pendingEnd = null;
    this.endResend = null;
    this.ending = null;
    this.resetDucks();
    this.state = { ...s };
    this.view.meters?.(this.meters);
    if (s.phase === 'over') this.finish(s.winner, s.reason ?? 'score');
    // The host replays the round on actorRejoined; if *we* are host now (C7), restart it ourselves.
    else if (this.isHost) this.startRound(Math.max(1, s.round));
  }
}

export type { FireMsg, HitMsg };

let bowCache: { seed: number; bows: [Vec, Vec] } | null = null;
/** Where each seat's bow is in the arena generated from `seed`. */
function arenaBow(seed: number, seat: Seat): Vec {
  if (!bowCache || bowCache.seed !== seed) {
    const L = generateArena(seed);
    bowCache = {
      seed,
      bows: [bowPointFor({ x: L.platforms[0].x, y: L.surfaces[0] }, 1), bowPointFor({ x: L.platforms[1].x, y: L.surfaces[1] }, -1)],
    };
  }
  return bowCache.bows[seat];
}
