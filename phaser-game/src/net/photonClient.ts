import type { NetMsg } from './protocol';
import type { CreateRoomOptions, Lbc, PhotonActor, PhotonConsts } from './photonSdk';
import type { ActorInfo, ConnectionState, NetClient, NetEvents } from './types';

/** Photon turned us away: the plan's player limit is reached, or the login was rejected. */
export class NetRefused extends Error {
  constructor(readonly reason: 'full' | 'auth') {
    super(`Photon refused the connection (${reason})`);
  }
}

/** Every game message travels as one Photon event code. */
const MSG = 1;
/** While dropped, try to rejoin this often (Photon keeps our seat for the player TTL). */
const RETRY_MS = 2_000;

type Listener = (...args: unknown[]) => void;
type Pending<T> = { resolve: (v: T) => void; reject: (e: Error) => void };

/**
 * NetClient over Photon Realtime (docs/superpowers/specs/2026-11-28-photon-and-android-google-design.md).
 * Same semantics as the local hub client: 2-player rooms found by queue string, private rooms by
 * name, player TTL with rejoin, room properties, master hand-over, server clock.
 */
export class PhotonClient implements NetClient {
  connection: ConnectionState = 'offline';
  actorId = 0;
  roomId: string | null = null;

  private lbc: Lbc | null = null;
  private C: PhotonConsts | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private props: Record<string, unknown> = {};
  private known = new Map<number, ActorInfo>();
  private master = 0;
  private pendingConnect: Pending<void> | null = null;
  private pendingJoin: Pending<{ created: boolean }> | null = null;
  private rejoining = false;
  private droppedAt = 0;
  private retryIn = 0;
  private deliberate = false;

  constructor(
    private readonly make: () => Promise<{ lbc: Lbc; consts: PhotonConsts }>,
    private readonly opts: {
      region: string;
      getToken: () => Promise<string | null>;
      rejoinWindowMs: number;
      now?: () => number;
    },
  ) {}

  isMaster() {
    return this.actorId !== 0 && this.master === this.actorId;
  }
  serverTime() {
    const t = this.lbc?.getServerTimeMs();
    return t && Number.isFinite(t) ? t : this.now();
  }
  actors() {
    return [...this.known.values()];
  }
  roomProps() {
    return { ...this.props };
  }
  rtt() {
    return this.lbc?.getRtt() ?? 0;
  }

  async connect(userId: string): Promise<void> {
    this.deliberate = false;
    this.setConnection('connecting');
    const token = await this.opts.getToken();
    if (!token) {
      this.setConnection('offline');
      throw new NetRefused('auth');
    }
    const { lbc, consts } = await this.make();
    this.lbc = lbc;
    this.C = consts;
    this.wire(lbc, consts);
    lbc.setCustomAuthentication(`token=${encodeURIComponent(token)}`, consts.CustomAuth);
    lbc.setUserId(userId);
    return new Promise<void>((resolve, reject) => {
      this.pendingConnect = { resolve, reject };
      if (!lbc.connectToRegionMaster(this.opts.region)) this.failConnect(new Error('Photon connect not possible'));
    });
  }

  joinRandomOrCreate(opts: { version: string; ttlMs: number; props: Record<string, unknown> }) {
    const lbc = this.lbc;
    if (!lbc) return Promise.reject(new Error('not connected'));
    const isPrivate = opts.version.includes(':p:');
    // Sent along with the join, so the other player sees our profile at once.
    lbc.myActor().setCustomProperties(opts.props);
    const create: CreateRoomOptions = {
      maxPlayers: 2,
      isVisible: !isPrivate,
      suspendedPlayerLiveTime: opts.ttlMs,
      emptyRoomLiveTime: 0,
      customGameProperties: { v: opts.version },
      propsListedInLobby: ['v'],
    };
    return new Promise<{ created: boolean }>((resolve, reject) => {
      this.pendingJoin = { resolve, reject };
      const ok = isPrivate
        ? lbc.joinRoom(opts.version, { createIfNotExists: true }, create)
        : lbc.joinRandomOrCreateRoom({ expectedCustomRoomProperties: { v: opts.version }, expectedMaxPlayers: 2 }, undefined, create);
      if (!ok) {
        this.pendingJoin = null;
        reject(new Error('join not possible'));
      }
    });
  }

  closeRoom() {
    if (this.lbc?.isJoinedToRoom()) this.lbc.myRoom().setIsOpen(false);
  }

  send(msg: NetMsg) {
    if (this.lbc?.isJoinedToRoom()) this.lbc.raiseEvent(MSG, msg, { receivers: this.C!.ReceiverOthers });
  }

  setProps(p: Record<string, unknown>) {
    Object.assign(this.props, p); // optimistic, like the hub client
    if (this.lbc?.isJoinedToRoom()) this.lbc.myRoom().setCustomProperties(p);
  }

  leave() {
    if (this.lbc?.isJoinedToRoom()) this.lbc.leaveRoom();
    this.clearRoom();
  }

  disconnect() {
    this.deliberate = true;
    this.lbc?.disconnect();
    this.clearRoom();
    this.setConnection('offline');
  }

  on<K extends keyof NetEvents>(event: K, fn: NetEvents[K]) {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn as Listener);
    return () => set!.delete(fn as Listener);
  }

  update(dtMs: number) {
    if (this.connection === 'reconnecting' && this.lbc && this.C) {
      if (this.now() - this.droppedAt > this.opts.rejoinWindowMs) {
        this.lose();
      } else {
        this.retryIn -= dtMs;
        const st = this.lbc.state();
        if (this.retryIn <= 0 && (st === this.C.State.Disconnected || st === this.C.State.Error)) {
          this.retryIn = RETRY_MS;
          this.rejoining = true;
          // false = the SDK can't try right now; the next interval tries again, and the window
          // above still ends it.
          this.lbc.reconnectAndRejoin();
        }
      }
    }
    this.emit('tick', dtMs);
  }

  // ── Photon callbacks ─────────────────────────────────────────────────────────
  private wire(lbc: Lbc, C: PhotonConsts) {
    lbc.onStateChange = (s) => {
      // Ready only once in the lobby: Photon refuses join requests between ConnectedToMaster and
      // JoinedLobby, and matchmaking asks for a room as soon as connect() resolves.
      if (s === C.State.JoinedLobby) {
        if (this.pendingConnect) {
          this.pendingConnect.resolve();
          this.pendingConnect = null;
        }
        if (!this.roomId && this.connection !== 'reconnecting') this.setConnection('online');
      } else if (s === C.State.Disconnected || s === C.State.Error) {
        this.onDropped();
      }
    };
    // onError: the SDK's own transport errors (no socket, timeout, auth); onOperationResponse: a
    // server's answer. During a rejoin only the second (or a failed login) is final.
    lbc.onError = (code, msg) => this.onFailure(code, msg, false);
    lbc.onOperationResponse = (code, msg) => {
      if (code) this.onFailure(code, msg, true);
    };
    lbc.onJoinRoom = (createdByMe) => this.onJoined(createdByMe);
    lbc.onActorJoin = (a) => this.onActorJoin(a);
    // photon-realtime 4.4: a drop (Disconnect event, or Leave with IsInactive) calls onActorSuspend;
    // a Leave for good — including the server dropping an inactive seat after the player TTL — calls
    // onActorLeave(actor, false). `cleanup = true` only comes from the SDK clearing the room when
    // *our* socket dies, before it reports Disconnected: that is our drop, not the opponent leaving.
    // (QA B20: reading `cleanup` the other way round meant a forfeit was never reported.)
    // Departures are still held for a tick and kept only if we're in the room.
    lbc.onActorSuspend = (a) => this.whileInRoom(() => this.onActorGone(a, true));
    lbc.onActorLeave = (a, cleanup) => {
      if (cleanup) return;
      this.whileInRoom(() => this.onActorGone(a, false));
    };
    lbc.onMyRoomPropertiesChange = () => {
      const p = { ...this.lbc!.myRoom().getCustomProperties() };
      Object.assign(this.props, p);
      this.emit('props', p);
      this.checkMaster();
    };
    lbc.onEvent = (code, content, from) => {
      if (code === MSG) this.emit('message', from, content as NetMsg);
    };
  }

  private whileInRoom(fn: () => void) {
    const lbc = this.lbc;
    setTimeout(() => {
      if (lbc === this.lbc && lbc?.isJoinedToRoom() && this.connection === 'online') fn();
    }, 0);
  }

  private onDropped() {
    if (this.deliberate) return;
    if (this.pendingConnect) {
      // Photon reports the Error state before onError explains it: give onError the first say.
      const pending = this.pendingConnect;
      setTimeout(() => {
        if (this.pendingConnect === pending) this.failConnect(new Error('Photon connection failed'));
      }, 0);
      return;
    }
    if (this.connection === 'reconnecting') return; // a rejoin attempt failed; update() retries
    if (this.roomId) {
      this.droppedAt = this.now();
      this.retryIn = 0;
      this.setConnection('reconnecting');
    } else {
      this.setConnection('lost');
    }
  }

  private onFailure(code: number, msg: string, fromServer: boolean) {
    const C = this.C!;
    if (this.pendingConnect) {
      // Name-server failures arrive as a client error (e.g. 3101) with the server's code in the text.
      const codes = [code, ...(msg?.match(/\b\d{5}\b/g) ?? []).map(Number)];
      const has = (...c: number[]) => codes.some((x) => c.includes(x));
      if (has(C.Err.MaxCcuReached, C.Err.ServerFull)) return this.failConnect(new NetRefused('full'));
      if (has(C.Err.CustomAuthenticationFailed, C.Err.InvalidAuthentication)) return this.failConnect(new NetRefused('auth'));
      return this.failConnect(new Error(msg || `Photon error ${code}`));
    }
    if (this.rejoining) {
      // The server refused (our seat expired, the room is gone) or our login no longer works: final.
      // A transport error (no network yet — a phone turning Wi-Fi/data back on) is not: update()
      // keeps retrying until the rejoin window ends.
      // 1101 / 2101 / 3101: the SDK's master / game / name-server authentication failed.
      const authFailed = code === C.Err.CustomAuthenticationFailed || code === C.Err.InvalidAuthentication || [1101, 2101, 3101].includes(code);
      if (fromServer || authFailed) return this.lose();
      return;
    }
    if (this.pendingJoin) {
      this.pendingJoin.reject(new Error(msg || `Photon join failed (${code})`));
      this.pendingJoin = null;
    }
  }

  private failConnect(e: Error) {
    this.pendingConnect?.reject(e);
    this.pendingConnect = null;
    this.deliberate = true;
    this.lbc?.disconnect();
    this.setConnection('offline');
  }

  private onJoined(created: boolean) {
    const lbc = this.lbc!;
    const room = lbc.myRoom();
    this.roomId = room.name;
    this.actorId = lbc.myActor().actorNr;
    this.props = { ...room.getCustomProperties() };
    const list = lbc.myRoomActorsArray();
    if (!list.some((a) => a.actorNr === this.actorId)) list.push(lbc.myActor());
    // Photon leaves the local actor's userId empty; ours is what photonAuth assigned.
    this.known = new Map(list.map((a) => [a.actorNr, a.actorNr === this.actorId ? { ...info(a), userId: a.userId || lbc.getUserId() } : info(a)]));
    this.master = lbc.myRoomMasterActorNr();
    const rejoin = this.rejoining;
    this.rejoining = false;
    if (this.connection !== 'online') this.setConnection('online');
    this.emit('joined', { roomId: room.name, actorId: this.actorId, actors: this.actors(), created, rejoin });
    this.pendingJoin?.resolve({ created });
    this.pendingJoin = null;
  }

  private onActorJoin(a: PhotonActor) {
    if (a.isLocal || !this.roomId || a.actorNr === this.actorId) return;
    const known = this.known.get(a.actorNr);
    if (known) {
      if (!known.active) {
        known.active = true;
        this.emit('actorRejoined', a.actorNr);
      }
    } else {
      const i = info(a);
      this.known.set(a.actorNr, i);
      this.emit('actorJoined', i);
    }
    this.checkMaster();
  }

  /** inactive = dropped but may rejoin within the TTL; false = gone for good. */
  private onActorGone(a: PhotonActor, inactive: boolean) {
    if (a.isLocal || a.actorNr === this.actorId) return;
    const known = this.known.get(a.actorNr);
    if (!known) return;
    if (inactive) {
      if (!known.active) return; // already reported (Photon may send suspend and leave)
      known.active = false;
    } else {
      this.known.delete(a.actorNr);
    }
    this.emit('actorLeft', a.actorNr, inactive);
    this.checkMaster();
  }

  private checkMaster() {
    if (!this.roomId || !this.lbc) return;
    const m = this.lbc.myRoomMasterActorNr();
    if (m && m !== this.master) {
      this.master = m;
      this.emit('masterChanged', m);
    }
  }

  private lose() {
    this.rejoining = false;
    this.clearRoom();
    this.setConnection('lost');
  }

  private clearRoom() {
    this.roomId = null;
    this.actorId = 0;
    this.known.clear();
    this.props = {};
    this.master = 0;
  }

  private now() {
    return (this.opts.now ?? Date.now)();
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

function info(a: PhotonActor): ActorInfo {
  return { actorId: a.actorNr, userId: a.userId, props: { ...a.getCustomProperties() }, active: !a.isSuspended() };
}
