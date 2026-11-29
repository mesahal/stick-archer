import { describe, expect, it } from 'vitest';
import { NetRefused, PhotonClient } from './photonClient';
import type { CreateRoomOptions, Lbc, PhotonActor, PhotonConsts } from './photonSdk';

const C: PhotonConsts = {
  State: { Error: -1, ConnectedToMaster: 4, JoinedLobby: 5, Joined: 8, Disconnected: 10 },
  ReceiverOthers: 0,
  CustomAuth: 0,
  Err: { MaxCcuReached: 32757, CustomAuthenticationFailed: 32755, InvalidAuthentication: 32767, ServerFull: 32762 },
};

function actor(nr: number, userId: string, props: Record<string, unknown> = {}, isLocal = false) {
  let suspended = false;
  const a = {
    actorNr: nr,
    userId,
    isLocal,
    getCustomProperties: () => props,
    setCustomProperties: (p: Record<string, unknown>) => Object.assign(props, p),
    isSuspended: () => suspended,
    suspend: (s: boolean) => (suspended = s),
  };
  return a;
}

/** Records what the adapter asks Photon to do; tests fire Photon's callbacks by hand. */
class FakeLbc implements Lbc {
  calls: { op: string; args: unknown[] }[] = [];
  st = 0;
  me = actor(0, '', {}, true);
  others: ReturnType<typeof actor>[] = [];
  roomName = '';
  roomProps: Record<string, unknown> = {};
  masterNr = 0;
  joined = false;
  serverMs = 5_000;

  private log(op: string, ...args: unknown[]) {
    this.calls.push({ op, args });
  }
  last(op: string) {
    return [...this.calls].reverse().find((c) => c.op === op);
  }
  state() {
    return this.st;
  }
  setUserId(id: string) {
    this.log('setUserId', id);
  }
  getUserId() {
    return 'uid-from-auth';
  }
  setCustomAuthentication(params: string, type: number) {
    this.log('auth', params, type);
  }
  connectToRegionMaster(region: string) {
    this.log('connect', region);
    return true;
  }
  joinRandomOrCreateRoom(join: unknown, name: string | undefined, create: CreateRoomOptions) {
    this.log('joinRandom', join, name, create);
    return true;
  }
  joinRoom(name: string, join: unknown, create: CreateRoomOptions) {
    this.log('joinRoom', name, join, create);
    return true;
  }
  reconnectAndRejoin() {
    this.log('rejoin');
    return true;
  }
  leaveRoom() {
    this.log('leave');
    this.joined = false;
  }
  disconnect() {
    this.log('disconnect');
  }
  raiseEvent(code: number, data: unknown, opts: { receivers: number }) {
    this.log('raise', code, data, opts);
  }
  isJoinedToRoom() {
    return this.joined;
  }
  myRoom() {
    return {
      name: this.roomName,
      getCustomProperties: () => this.roomProps,
      setCustomProperties: (p: Record<string, unknown>) => {
        this.log('roomProps', p);
        Object.assign(this.roomProps, p);
      },
      setIsOpen: (open: boolean) => this.log('setIsOpen', open),
    };
  }
  myActor(): PhotonActor {
    return this.me;
  }
  myRoomActorsArray(): PhotonActor[] {
    return [this.me, ...this.others];
  }
  myRoomMasterActorNr() {
    return this.masterNr;
  }
  getServerTimeMs() {
    return this.serverMs;
  }
  getRtt() {
    return 42;
  }
  onStateChange: Lbc['onStateChange'] = () => {};
  onError: Lbc['onError'] = () => {};
  onOperationResponse: Lbc['onOperationResponse'] = () => {};
  onJoinRoom: Lbc['onJoinRoom'] = () => {};
  onActorJoin: Lbc['onActorJoin'] = () => {};
  onActorLeave: Lbc['onActorLeave'] = () => {};
  onActorSuspend: Lbc['onActorSuspend'] = () => {};
  onMyRoomPropertiesChange: Lbc['onMyRoomPropertiesChange'] = () => {};
  onEvent: Lbc['onEvent'] = () => {};

  // ── test helpers: what Photon would do ──
  setState(s: number) {
    this.st = s;
    this.onStateChange(s);
  }
  enterRoom(name: string, myNr: number, created: boolean, others: ReturnType<typeof actor>[] = [], master = myNr) {
    this.roomName = name;
    this.me.actorNr = myNr;
    this.others = others;
    this.masterNr = master;
    this.joined = true;
    this.setState(C.State.Joined);
    this.onJoinRoom(created);
  }
}

function setup(token: string | null = 'tok') {
  const lbc = new FakeLbc();
  let t = 0;
  const client = new PhotonClient(async () => ({ lbc, consts: C }), {
    region: 'in',
    getToken: async () => token,
    rejoinWindowMs: 15_000,
    now: () => t,
  });
  const events: unknown[][] = [];
  for (const e of ['message', 'actorJoined', 'actorLeft', 'actorRejoined', 'masterChanged', 'props', 'connection', 'joined'] as const) {
    client.on(e, ((...a: unknown[]) => events.push([e, ...a])) as never);
  }
  const advance = (ms: number) => {
    t += ms;
    client.update(ms);
  };
  return { lbc, client, events, advance };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

async function connected(token?: string) {
  const s = setup(token);
  const p = s.client.connect('uid-me');
  await Promise.resolve();
  await Promise.resolve();
  s.lbc.setState(C.State.JoinedLobby);
  await p;
  return s;
}

describe('PhotonClient', () => {
  it('connects to Chennai with the Firebase token as custom auth', async () => {
    const { lbc, client } = await connected();
    expect(lbc.last('auth')?.args).toEqual(['token=tok', 0]);
    expect(lbc.last('setUserId')?.args).toEqual(['uid-me']);
    expect(lbc.last('connect')?.args).toEqual(['in']);
    expect(client.connection).toBe('online');
  });

  it('is not ready until Photon has joined the lobby (joins are refused before that)', async () => {
    const s = setup();
    let done = false;
    const p = s.client.connect('u').then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    s.lbc.setState(C.State.ConnectedToMaster);
    await tick();
    expect(done).toBe(false);
    s.lbc.setState(C.State.JoinedLobby);
    await p;
    expect(done).toBe(true);
  });

  it('refuses without a token, and reports a full server or a failed login as NetRefused', async () => {
    await expect(setup(null).client.connect('u')).rejects.toMatchObject({ reason: 'auth' });

    for (const [code, reason] of [
      [C.Err.MaxCcuReached, 'full'],
      [C.Err.CustomAuthenticationFailed, 'auth'],
    ] as const) {
      const s = setup();
      const p = s.client.connect('u');
      await Promise.resolve();
      await Promise.resolve();
      s.lbc.onOperationResponse(code, 'no', 230, null);
      const err = await p.catch((e) => e);
      expect(err).toBeInstanceOf(NetRefused);
      expect(err.reason).toBe(reason);
    }
  });

  it('a name-server login failure (error state first, code inside the message) is NetRefused auth', async () => {
    const s = setup();
    const p = s.client.connect('u');
    await Promise.resolve();
    await Promise.resolve();
    s.lbc.setState(C.State.Error);
    s.lbc.onError(3101, 'NameServer authentication failed: 32755 Authentication type not supported (none configured)');
    const err = await p.catch((e) => e);
    expect(err).toBeInstanceOf(NetRefused);
    expect(err.reason).toBe('auth');
    expect(s.client.connection).toBe('offline');
  });

  it('a connection that just fails is a plain error (offline screen)', async () => {
    const s = setup();
    const p = s.client.connect('u');
    await Promise.resolve();
    await Promise.resolve();
    s.lbc.setState(C.State.Error);
    const err = await p.catch((e) => e);
    expect(err).not.toBeInstanceOf(NetRefused);
  });

  it('public queue: join-random filtered on the queue string, 2 players, player TTL', async () => {
    const { lbc, client, events } = await connected();
    const j = client.joinRandomOrCreate({ version: 'sa-1:t0', ttlMs: 15_000, props: { name: 'Me' } });
    const call = lbc.last('joinRandom')!;
    expect(call.args[0]).toEqual({ expectedCustomRoomProperties: { v: 'sa-1:t0' }, expectedMaxPlayers: 2 });
    expect(call.args[2]).toMatchObject({ maxPlayers: 2, isVisible: true, suspendedPlayerLiveTime: 15_000, customGameProperties: { v: 'sa-1:t0' }, propsListedInLobby: ['v'] });
    expect(lbc.me.getCustomProperties()).toEqual({ name: 'Me' });
    lbc.enterRoom('room1', 1, true);
    expect(await j).toEqual({ created: true });
    expect(client.roomId).toBe('room1');
    expect(client.isMaster()).toBe(true);
    expect(events.find((e) => e[0] === 'joined')?.[1]).toMatchObject({ roomId: 'room1', actorId: 1, created: true, rejoin: false });
  });

  it('private (friend) room: a named room hidden from random matchmaking', async () => {
    const { lbc, client } = await connected();
    void client.joinRandomOrCreate({ version: 'sa-1:p:abc', ttlMs: 15_000, props: {} });
    const call = lbc.last('joinRoom')!;
    expect(call.args[0]).toBe('sa-1:p:abc');
    expect(call.args[1]).toEqual({ createIfNotExists: true });
    expect(call.args[2]).toMatchObject({ isVisible: false, maxPlayers: 2 });
    expect(lbc.last('joinRandom')).toBeUndefined();
  });

  it('a failed join rejects', async () => {
    const { lbc, client } = await connected();
    const j = client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.onOperationResponse(32765, 'Game full', 226, null);
    await expect(j).rejects.toThrow();
  });

  it('maps the opponent joining, dropping (suspended), returning and leaving for good', async () => {
    const { lbc, client, events } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    const opp = actor(2, 'uid-opp', { name: 'Opp' });
    lbc.others = [opp];
    lbc.onActorJoin(lbc.me); // Photon reports the local actor too: ignored
    lbc.onActorJoin(opp);
    expect(events.filter((e) => e[0] === 'actorJoined')).toEqual([['actorJoined', { actorId: 2, userId: 'uid-opp', props: { name: 'Opp' }, active: true }]]);
    expect(client.actors().map((a) => a.actorId).sort()).toEqual([1, 2]);

    // The SDK (photon-realtime 4.4): a Disconnect event, or a Leave with IsInactive, calls
    // onActorSuspend; a Leave for good calls removeActor + onActorLeave(actor, false). Only its own
    // room cleanup (our socket died) calls onActorLeave(actor, true).
    opp.suspend(true);
    lbc.onActorSuspend(opp);
    await tick();
    expect(events.filter((e) => e[0] === 'actorLeft')).toEqual([['actorLeft', 2, true]]);
    expect(client.actors().find((a) => a.actorId === 2)?.active).toBe(false);

    opp.suspend(false);
    lbc.onActorJoin(opp);
    expect(events.filter((e) => e[0] === 'actorRejoined')).toEqual([['actorRejoined', 2]]);

    lbc.onActorLeave(opp, false);
    await tick();
    expect(events.filter((e) => e[0] === 'actorLeft').at(-1)).toEqual(['actorLeft', 2, false]);
    expect(client.actors().map((a) => a.actorId)).toEqual([1]);
  });

  it('a suspended opponent whose rejoin window runs out leaves for good (QA B20)', async () => {
    const { lbc, client, events } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    const opp = actor(2, 'uid-opp');
    lbc.others = [opp];
    lbc.onActorJoin(opp);
    opp.suspend(true);
    lbc.onActorSuspend(opp); // phone lost signal
    await tick();
    lbc.others = [];
    lbc.onActorLeave(opp, false); // server drops the inactive seat after the player TTL
    await tick();
    expect(events.filter((e) => e[0] === 'actorLeft')).toEqual([
      ['actorLeft', 2, true],
      ['actorLeft', 2, false],
    ]);
    expect(client.actors().map((a) => a.actorId)).toEqual([1]);
  });

  it('a joiner sees the room creator already there', async () => {
    const { lbc, client } = await connected();
    const j = client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 2, false, [actor(1, 'uid-host', { name: 'Host' })], 1);
    expect(await j).toEqual({ created: false });
    expect(client.isMaster()).toBe(false);
    expect(client.actors().find((a) => a.actorId === 1)?.userId).toBe('uid-host');
    expect(client.actors().find((a) => a.actorId === 2)?.userId).toBe('uid-from-auth');
  });

  it('messages go to the other player on event code 1; room props and master changes surface', async () => {
    const { lbc, client, events } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 2, false, [actor(1, 'h')], 1);
    const msg = { t: 'rematch', seat: 0, action: 'request' } as const;
    client.send(msg);
    expect(lbc.last('raise')?.args).toEqual([1, msg, { receivers: 0 }]);
    lbc.onEvent(1, msg, 1);
    lbc.onEvent(99, 'x', 1);
    expect(events.filter((e) => e[0] === 'message')).toEqual([['message', 1, msg]]);

    client.setProps({ phase: 'live' });
    expect(client.roomProps()).toEqual({ phase: 'live' });
    expect(lbc.last('roomProps')?.args).toEqual([{ phase: 'live' }]);
    lbc.roomProps.round = 2;
    lbc.onMyRoomPropertiesChange();
    expect(events.filter((e) => e[0] === 'props').at(-1)?.[1]).toMatchObject({ phase: 'live', round: 2 });

    lbc.masterNr = 2;
    lbc.onActorLeave(lbc.others[0], false);
    await tick();
    expect(events.filter((e) => e[0] === 'masterChanged')).toEqual([['masterChanged', 2]]);
    expect(client.isMaster()).toBe(true);

    client.closeRoom();
    expect(lbc.last('setIsOpen')?.args).toEqual([false]);
  });

  it('our own drop is not the opponent leaving: Photon clears the room before reporting Disconnected', async () => {
    const { lbc, client, events } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    const opp = actor(1, 'uid-host');
    lbc.enterRoom('r', 2, false, [opp], 1);
    // What the SDK does when our socket dies: everyone "leaves" (cleanup), then Disconnected.
    lbc.onActorLeave(opp, true);
    lbc.onActorLeave(lbc.me, true);
    lbc.joined = false;
    lbc.setState(C.State.Disconnected);
    await tick();
    expect(events.filter((e) => e[0] === 'actorLeft')).toEqual([]);
    expect(client.connection).toBe('reconnecting');
    expect(client.actors().map((a) => a.actorId).sort()).toEqual([1, 2]);
  });

  it('a drop in a room retries rejoin every 2 s and comes back online', async () => {
    const { lbc, client, events, advance } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    lbc.setState(C.State.Disconnected);
    expect(client.connection).toBe('reconnecting');
    advance(50);
    expect(lbc.calls.filter((c) => c.op === 'rejoin')).toHaveLength(1);
    lbc.setState(C.State.Disconnected); // that attempt failed too
    advance(1000);
    expect(lbc.calls.filter((c) => c.op === 'rejoin')).toHaveLength(1);
    advance(1000);
    expect(lbc.calls.filter((c) => c.op === 'rejoin')).toHaveLength(2);
    lbc.enterRoom('r', 1, false);
    expect(client.connection).toBe('online');
    expect(events.filter((e) => e[0] === 'joined').at(-1)?.[1]).toMatchObject({ rejoin: true });
  });

  it('no network during a rejoin attempt (transport error) keeps trying within the window', async () => {
    // Seen on Android: with Wi-Fi and data off, the rejoin attempt fails to open a socket. That
    // used to count as "seat gone" and ended the match at once instead of waiting up to 15 s.
    const { lbc, client, advance } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    lbc.setState(C.State.Disconnected);
    advance(50);
    expect(lbc.calls.filter((c) => c.op === 'rejoin')).toHaveLength(1);
    lbc.onError(2002, 'Game peer connect failed');
    lbc.setState(C.State.Error);
    expect(client.connection).toBe('reconnecting');
    advance(2100);
    expect(lbc.calls.filter((c) => c.op === 'rejoin')).toHaveLength(2);
    lbc.enterRoom('r', 1, false); // network back: the seat was still held
    expect(client.connection).toBe('online');
  });

  it('a rejoin the server refuses (seat expired, room gone) is lost at once', async () => {
    const { lbc, client, advance } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    lbc.setState(C.State.Disconnected);
    advance(50);
    lbc.onOperationResponse(32758, 'Game does not exist', 226, null);
    expect(client.connection).toBe('lost');
  });

  it('gives up after the rejoin window; a drop outside a room is lost at once', async () => {
    const a = await connected();
    void a.client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    a.lbc.enterRoom('r', 1, true);
    a.lbc.setState(C.State.Disconnected);
    a.advance(15_100);
    expect(a.client.connection).toBe('lost');

    const b = await connected();
    b.lbc.setState(C.State.Disconnected);
    expect(b.client.connection).toBe('lost');
  });

  it('leave and disconnect are deliberate: no reconnect', async () => {
    const { lbc, client, advance } = await connected();
    void client.joinRandomOrCreate({ version: 'v', ttlMs: 1, props: {} });
    lbc.enterRoom('r', 1, true);
    client.leave();
    expect(lbc.last('leave')).toBeDefined();
    expect(client.roomId).toBeNull();
    expect(client.actors()).toEqual([]);
    client.disconnect();
    lbc.setState(C.State.Disconnected);
    advance(3000);
    expect(client.connection).toBe('offline');
    expect(lbc.last('rejoin')).toBeUndefined();
  });

  it('clock and ping come from Photon', async () => {
    const { client } = await connected();
    expect(client.serverTime()).toBe(5_000);
    expect(client.rtt()).toBe(42);
  });
});
