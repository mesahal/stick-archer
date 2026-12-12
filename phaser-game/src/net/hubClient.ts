import type { FromHub, ToHub } from './hub';
import type { NetMsg } from './protocol';
import type { ActorInfo, ConnectionState, NetClient, NetEvents } from './types';

/** A bidirectional pipe to a Hub (in memory for tests, a SharedWorker port in the browser). */
export interface HubLink {
  send(m: ToHub): void;
  onMessage(fn: (m: FromHub) => void): void;
  close(): void;
}

export interface NetConditions {
  /** One-way delay added to every message, ms. */
  latencyMs: number;
  jitterMs: number;
  /** While true, nothing gets through in either direction (a dead connection). */
  blackout: boolean;
  /** While true, traffic is held and delivered in order once it clears (a TCP stall, not a loss). */
  stalled: boolean;
  /** Every Nth incoming event is delivered twice (0 = never). Tests that handlers are idempotent. */
  duplicateEvery: number;
}

const PING_EVERY_MS = 1_000;
/** No traffic from the server for this long → assume the connection died and reconnect. */
const SILENCE_LIMIT_MS = 3_500;
const RECONNECT_EVERY_MS = 1_000;

type Listener = (...args: unknown[]) => void;

/**
 * NetClient over a Hub. Behaves like Photon's LoadBalancingClient for everything the game uses,
 * including ReconnectAndRejoin after a drop. Time and delivery are driven by update(dt), so tests
 * can step it deterministically.
 */
export class HubClient implements NetClient {
  connection: ConnectionState = 'offline';
  actorId = 0;
  roomId: string | null = null;
  conditions: NetConditions = { latencyMs: 0, jitterMs: 0, blackout: false, stalled: false, duplicateEvery: 0 };
  private incomingEvents = 0;

  private link: HubLink | null = null;
  private userId = '';
  private actorList = new Map<number, ActorInfo>();
  private master = 0;
  private props: Record<string, unknown> = {};
  private listeners = new Map<string, Set<Listener>>();
  private outQ: { at: number; m: ToHub }[] = [];
  private inQ: { at: number; m: FromHub }[] = [];
  private lastHeard = 0;
  private sincePing = 0;
  private serverOffset = 0;
  private rttMs = 0;
  private pingSentAt = 0;
  private droppedAt = 0;
  private reconnectTimer = 0;
  private pendingJoin: { resolve: (v: { created: boolean }) => void; reject: (e: Error) => void } | null = null;
  private pendingConnect: (() => void) | null = null;
  private rejoining = false;

  constructor(
    private readonly linkFactory: () => HubLink,
    private readonly now: () => number = () => Date.now(),
    /** How long a dropped client keeps trying to rejoin before giving up (Photon player TTL). */
    private readonly rejoinWindowMs = 15_000,
  ) {}

  isMaster() {
    return this.actorId !== 0 && this.master === this.actorId;
  }
  serverTime() {
    return this.now() + this.serverOffset;
  }
  actors() {
    return [...this.actorList.values()];
  }
  roomProps() {
    return { ...this.props };
  }
  rtt() {
    return this.rttMs;
  }

  connect(userId: string): Promise<void> {
    this.userId = userId;
    this.setConnection('connecting');
    this.openLink();
    return new Promise((resolve) => {
      this.pendingConnect = resolve;
      this.push({ op: 'connect', userId });
    });
  }

  joinRandomOrCreate(opts: { version: string; ttlMs: number; props: Record<string, unknown> }) {
    return new Promise<{ created: boolean }>((resolve, reject) => {
      this.pendingJoin = { resolve, reject };
      this.push({ op: 'joinRandom', version: opts.version, maxPlayers: 2, ttlMs: opts.ttlMs, props: opts.props });
    });
  }

  closeRoom() {
    this.push({ op: 'setOpen', open: false });
  }

  send(msg: NetMsg) {
    this.push({ op: 'event', payload: msg });
  }

  setProps(p: Record<string, unknown>) {
    Object.assign(this.props, p); // optimistic, like Photon's local cache
    this.push({ op: 'setProps', props: p });
  }

  leave() {
    this.push({ op: 'leave' });
    this.roomId = null;
    this.actorId = 0;
    this.actorList.clear();
    this.props = {};
  }

  disconnect() {
    this.link?.close();
    this.link = null;
    this.outQ = [];
    this.inQ = [];
    this.setConnection('offline');
  }

  on<K extends keyof NetEvents>(event: K, fn: NetEvents[K]) {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn as Listener);
    return () => set!.delete(fn as Listener);
  }

  update(dtMs: number) {
    this.pump(dtMs);
    this.emit('tick', dtMs);
  }

  private pump(dtMs: number) {
    const t = this.now();
    // deliver delayed traffic
    if (!this.conditions.blackout && !this.conditions.stalled) {
      const out = this.outQ.filter((q) => q.at <= t);
      this.outQ = this.outQ.filter((q) => q.at > t);
      out.forEach((q) => this.link?.send(q.m));
      const inn = this.inQ.filter((q) => q.at <= t);
      this.inQ = this.inQ.filter((q) => q.at > t);
      inn.forEach((q) => {
        this.handle(q.m);
        const n = this.conditions.duplicateEvery;
        if (n > 0 && q.m.op === 'event' && ++this.incomingEvents % n === 0) this.handle(q.m);
      });
    }

    if (this.connection === 'online') {
      this.sincePing += dtMs;
      if (this.sincePing >= PING_EVERY_MS) {
        this.sincePing = 0;
        this.pingSentAt = t;
        this.push({ op: 'ping' });
      }
      if (t - this.lastHeard > SILENCE_LIMIT_MS) this.beginReconnect();
    } else if (this.connection === 'reconnecting') {
      if (t - this.droppedAt > this.rejoinWindowMs) {
        this.setConnection('lost');
        this.link?.close();
        this.link = null;
        return;
      }
      this.reconnectTimer -= dtMs;
      if (this.reconnectTimer <= 0) {
        this.reconnectTimer = RECONNECT_EVERY_MS;
        this.link?.close();
        this.outQ = [];
        this.inQ = [];
        this.openLink();
        this.push({ op: 'connect', userId: this.userId });
        if (this.roomId) {
          this.rejoining = true;
          this.push({ op: 'rejoin', roomId: this.roomId });
        }
      }
    }
  }

  // ── internals ──────────────────────────────────────────────────────────────
  private openLink() {
    const link = this.linkFactory();
    this.link = link;
    this.lastHeard = this.now();
    link.onMessage((m) => {
      if (this.link !== link) return; // message from a link we already abandoned
      if (this.conditions.blackout) return;
      this.inQ.push({ at: this.now() + this.delay(), m });
    });
  }

  private push(m: ToHub) {
    if (this.conditions.blackout) return;
    this.outQ.push({ at: this.now() + this.delay(), m });
  }

  private delay() {
    const { latencyMs, jitterMs } = this.conditions;
    return latencyMs + (jitterMs ? Math.random() * jitterMs : 0);
  }

  private beginReconnect() {
    this.droppedAt = this.now();
    this.reconnectTimer = 0;
    this.setConnection('reconnecting');
  }

  private handle(m: FromHub) {
    this.lastHeard = this.now();
    switch (m.op) {
      case 'connected':
        this.serverOffset = m.serverTime - this.now();
        if (this.connection !== 'reconnecting') this.setConnection('online');
        else if (!this.roomId) this.setConnection('online');
        this.pendingConnect?.();
        this.pendingConnect = null;
        return;
      case 'pong':
        this.rttMs = this.now() - this.pingSentAt;
        this.serverOffset = m.serverTime + this.rttMs / 2 - this.now();
        return;
      case 'joined': {
        this.roomId = m.roomId;
        this.actorId = m.actorId;
        this.master = m.master;
        this.props = { ...m.props };
        this.actorList = new Map(m.actors.map((a) => [a.actorId, a]));
        const rejoin = this.rejoining;
        this.rejoining = false;
        if (this.connection === 'reconnecting') this.setConnection('online');
        this.emit('joined', { roomId: m.roomId, actorId: m.actorId, actors: m.actors, created: m.created, rejoin });
        this.pendingJoin?.resolve({ created: m.created });
        this.pendingJoin = null;
        return;
      }
      case 'joinFailed':
        if (this.rejoining) {
          // The room is gone or our seat expired: the match is over for us.
          this.rejoining = false;
          this.roomId = null;
          this.setConnection('lost');
          return;
        }
        this.pendingJoin?.reject(new Error(m.reason));
        this.pendingJoin = null;
        return;
      case 'actorJoined':
        this.actorList.set(m.actor.actorId, m.actor);
        this.emit('actorJoined', m.actor);
        return;
      case 'actorLeft': {
        const a = this.actorList.get(m.actorId);
        if (m.inactive && a) a.active = false;
        else this.actorList.delete(m.actorId);
        this.emit('actorLeft', m.actorId, m.inactive);
        return;
      }
      case 'actorRejoined': {
        const a = this.actorList.get(m.actorId);
        if (a) a.active = true;
        this.emit('actorRejoined', m.actorId);
        return;
      }
      case 'masterChanged':
        this.master = m.master;
        this.emit('masterChanged', m.master);
        return;
      case 'props':
        Object.assign(this.props, m.props);
        this.emit('props', m.props);
        return;
      case 'event':
        this.emit('message', m.from, m.payload as NetMsg);
        return;
    }
  }

  private setConnection(s: ConnectionState) {
    if (this.connection === s) return;
    this.connection = s;
    this.emit('connection', s);
  }

  private emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((fn) => fn(...args));
  }
}

/** In-memory link to a Hub in the same JS context (tests, single-page fallback). */
export function memoryLink(hub: { connect: (send: (m: FromHub) => void) => { receive(m: ToHub): void; close(): void } }): () => HubLink {
  return () => {
    let handler: ((m: FromHub) => void) | null = null;
    const session = hub.connect((m) => handler?.(m));
    return {
      send: (m) => session.receive(m),
      onMessage: (fn) => (handler = fn),
      close: () => session.close(),
    };
  };
}
