/**
 * A small in-process stand-in for Photon Realtime's room server, with the same semantics the
 * game relies on: join-random-or-create, max players, closed rooms, one user per room
 * (CheckUserOnJoin), player TTL with inactive actors and rejoin, master-client hand-over, room
 * properties and a server clock.
 *
 * It runs in unit tests (in memory) and in a SharedWorker so two browser tabs can play each other
 * without Photon. The production PhotonClient talks to Photon Cloud instead; game code only sees
 * the NetClient interface (net/types.ts).
 */

export interface ActorInfo {
  actorId: number;
  userId: string;
  props: Record<string, unknown>;
  active: boolean;
}

export type ToHub =
  | { op: 'connect'; userId: string }
  | { op: 'joinRandom'; version: string; maxPlayers: number; ttlMs: number; props: Record<string, unknown> }
  | { op: 'rejoin'; roomId: string }
  | { op: 'leave' }
  | { op: 'event'; payload: unknown }
  | { op: 'setProps'; props: Record<string, unknown> }
  | { op: 'setOpen'; open: boolean }
  | { op: 'ping' };

export type FromHub =
  | { op: 'connected'; serverTime: number }
  | { op: 'joined'; roomId: string; actorId: number; actors: ActorInfo[]; master: number; props: Record<string, unknown>; created: boolean; serverTime: number }
  | { op: 'joinFailed'; reason: 'noRoom' | 'roomFull' | 'roomClosed' | 'userInRoom' | 'notConnected' }
  | { op: 'actorJoined'; actor: ActorInfo }
  | { op: 'actorLeft'; actorId: number; inactive: boolean }
  | { op: 'actorRejoined'; actorId: number }
  | { op: 'masterChanged'; master: number }
  | { op: 'props'; props: Record<string, unknown> }
  | { op: 'event'; from: number; payload: unknown }
  | { op: 'pong'; serverTime: number };

/** A session with no traffic for this long is treated as a dropped connection. */
export const HEARTBEAT_TIMEOUT_MS = 4_000;

interface Actor {
  actorId: number;
  userId: string;
  props: Record<string, unknown>;
  session: Session | null;
  inactiveSince: number | null;
}

interface Room {
  id: string;
  version: string;
  maxPlayers: number;
  ttlMs: number;
  open: boolean;
  actors: Map<number, Actor>;
  master: number;
  props: Record<string, unknown>;
  nextActorId: number;
}

export interface Session {
  receive(msg: ToHub): void;
  /** Transport closed (tab closed, socket died). Not a "leave": the actor goes inactive. */
  close(): void;
}

interface SessionState {
  send: (m: FromHub) => void;
  userId: string | null;
  roomId: string | null;
  actorId: number | null;
  lastSeen: number;
  closed: boolean;
}

export class Hub {
  private rooms = new Map<string, Room>();
  private sessions = new Set<SessionState>();
  private roomSeq = 0;

  constructor(private readonly now: () => number = () => Date.now()) {}

  connect(send: (m: FromHub) => void): Session {
    const s: SessionState = { send, userId: null, roomId: null, actorId: null, lastSeen: this.now(), closed: false };
    this.sessions.add(s);
    return {
      receive: (m) => this.onMessage(s, m),
      close: () => this.dropSession(s),
    };
  }

  /** Expire silent sessions and inactive actors past their TTL. Call regularly. */
  tick() {
    const t = this.now();
    for (const s of [...this.sessions]) if (!s.closed && t - s.lastSeen > HEARTBEAT_TIMEOUT_MS) this.dropSession(s);
    for (const room of [...this.rooms.values()]) {
      for (const a of [...room.actors.values()]) {
        if (a.inactiveSince !== null && t - a.inactiveSince >= room.ttlMs) this.removeActor(room, a, false);
      }
      if (room.actors.size === 0) this.rooms.delete(room.id);
    }
  }

  /** Debug/test view. */
  roomCount() {
    return this.rooms.size;
  }

  private onMessage(s: SessionState, m: ToHub) {
    if (s.closed) return;
    s.lastSeen = this.now();
    switch (m.op) {
      case 'connect':
        s.userId = m.userId;
        s.send({ op: 'connected', serverTime: this.now() });
        return;
      case 'ping':
        s.send({ op: 'pong', serverTime: this.now() });
        return;
      case 'joinRandom':
        return this.joinRandom(s, m);
      case 'rejoin':
        return this.rejoin(s, m.roomId);
      case 'leave':
        return this.leave(s);
      case 'event': {
        const room = this.roomOf(s);
        if (!room || s.actorId === null) return;
        for (const a of room.actors.values()) {
          if (a.actorId !== s.actorId && a.session) this.sendTo(a.session, { op: 'event', from: s.actorId, payload: m.payload });
        }
        return;
      }
      case 'setProps': {
        const room = this.roomOf(s);
        if (!room) return;
        Object.assign(room.props, m.props);
        this.broadcast(room, { op: 'props', props: { ...m.props } });
        return;
      }
      case 'setOpen': {
        const room = this.roomOf(s);
        if (room) room.open = m.open;
        return;
      }
    }
  }

  private joinRandom(s: SessionState, m: Extract<ToHub, { op: 'joinRandom' }>) {
    if (!s.userId) return s.send({ op: 'joinFailed', reason: 'notConnected' });
    if (s.roomId) this.leave(s);
    const candidate = [...this.rooms.values()].find(
      (r) =>
        r.open &&
        r.version === m.version &&
        r.actors.size < r.maxPlayers &&
        ![...r.actors.values()].some((a) => a.userId === s.userId) &&
        [...r.actors.values()].some((a) => a.session !== null),
    );
    if (candidate) return this.addActor(candidate, s, m.props, false);
    const room: Room = {
      id: `room-${++this.roomSeq}-${Math.floor(this.now() % 100000)}`,
      version: m.version,
      maxPlayers: m.maxPlayers,
      ttlMs: m.ttlMs,
      open: true,
      actors: new Map(),
      master: 0,
      props: {},
      nextActorId: 1,
    };
    this.rooms.set(room.id, room);
    this.addActor(room, s, m.props, true);
  }

  private addActor(room: Room, s: SessionState, props: Record<string, unknown>, created: boolean) {
    const actor: Actor = { actorId: room.nextActorId++, userId: s.userId!, props, session: null, inactiveSince: null };
    const sessionHandle = this.sessionHandle(s);
    actor.session = sessionHandle;
    room.actors.set(actor.actorId, actor);
    if (created || !room.actors.has(room.master)) room.master = actor.actorId;
    s.roomId = room.id;
    s.actorId = actor.actorId;
    s.send({
      op: 'joined',
      roomId: room.id,
      actorId: actor.actorId,
      actors: this.actorInfos(room),
      master: room.master,
      props: { ...room.props },
      created,
      serverTime: this.now(),
    });
    for (const a of room.actors.values()) {
      if (a !== actor && a.session) this.sendTo(a.session, { op: 'actorJoined', actor: this.info(actor) });
    }
  }

  private rejoin(s: SessionState, roomId: string) {
    const room = this.rooms.get(roomId);
    if (!room) return s.send({ op: 'joinFailed', reason: 'noRoom' });
    const actor = [...room.actors.values()].find((a) => a.userId === s.userId);
    if (!actor) return s.send({ op: 'joinFailed', reason: 'noRoom' });
    if (actor.session && actor.inactiveSince === null) {
      // Still marked active (the drop wasn't noticed yet): take the seat over.
      this.detach(actor);
    }
    actor.session = this.sessionHandle(s);
    actor.inactiveSince = null;
    s.roomId = room.id;
    s.actorId = actor.actorId;
    if (!this.isActive(room, room.master)) room.master = actor.actorId;
    s.send({
      op: 'joined',
      roomId: room.id,
      actorId: actor.actorId,
      actors: this.actorInfos(room),
      master: room.master,
      props: { ...room.props },
      created: false,
      serverTime: this.now(),
    });
    for (const a of room.actors.values()) {
      if (a !== actor && a.session) this.sendTo(a.session, { op: 'actorRejoined', actorId: actor.actorId });
    }
  }

  private leave(s: SessionState) {
    const room = this.roomOf(s);
    if (room && s.actorId !== null) {
      const actor = room.actors.get(s.actorId);
      if (actor) this.removeActor(room, actor, false);
      if (room.actors.size === 0) this.rooms.delete(room.id);
    }
    s.roomId = null;
    s.actorId = null;
  }

  private dropSession(s: SessionState) {
    if (s.closed) return;
    s.closed = true;
    this.sessions.delete(s);
    const room = this.roomOf(s);
    if (!room || s.actorId === null) return;
    const actor = room.actors.get(s.actorId);
    if (!actor || actor.inactiveSince !== null) return;
    // The seat was already taken over by a newer session (fast rejoin) — don't knock it out.
    if (actor.session !== this.sessionHandles.get(s)) return;
    actor.session = null;
    actor.inactiveSince = this.now();
    this.broadcast(room, { op: 'actorLeft', actorId: actor.actorId, inactive: true });
    this.reassignMaster(room);
  }

  private removeActor(room: Room, actor: Actor, _inactive: boolean) {
    room.actors.delete(actor.actorId);
    this.broadcast(room, { op: 'actorLeft', actorId: actor.actorId, inactive: false });
    this.reassignMaster(room);
  }

  private reassignMaster(room: Room) {
    if (this.isActive(room, room.master)) return;
    const next = [...room.actors.values()].find((a) => a.session && a.inactiveSince === null);
    if (next && next.actorId !== room.master) {
      room.master = next.actorId;
      this.broadcast(room, { op: 'masterChanged', master: room.master });
    }
  }

  private isActive(room: Room, actorId: number) {
    const a = room.actors.get(actorId);
    return !!a && a.session !== null && a.inactiveSince === null;
  }

  private detach(actor: Actor) {
    actor.session = null;
  }

  private sessionHandles = new WeakMap<SessionState, Session>();
  private sessionStates = new WeakMap<Session, SessionState>();

  private sessionHandle(s: SessionState): Session {
    let h = this.sessionHandles.get(s);
    if (!h) {
      h = { receive: (m) => this.onMessage(s, m), close: () => this.dropSession(s) };
      this.sessionHandles.set(s, h);
      this.sessionStates.set(h, s);
    }
    return h;
  }

  private sendTo(handle: Session, m: FromHub) {
    const s = this.sessionStates.get(handle);
    if (s && !s.closed) s.send(m);
  }

  private broadcast(room: Room, m: FromHub) {
    for (const a of room.actors.values()) if (a.session) this.sendTo(a.session, m);
  }

  private roomOf(s: SessionState) {
    return s.roomId ? this.rooms.get(s.roomId) ?? null : null;
  }

  private info(a: Actor): ActorInfo {
    return { actorId: a.actorId, userId: a.userId, props: a.props, active: a.session !== null && a.inactiveSince === null };
  }

  private actorInfos(room: Room) {
    return [...room.actors.values()].map((a) => this.info(a));
  }
}
