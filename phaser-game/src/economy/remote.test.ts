import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS, defaultEco, EcoProfile, MatchEvent } from './economy';
import { OFFLINE, EconomyFacade, EcoTransport } from './remote';
import { setIntegrityProvider } from '../native/integrity';
import { runAction, EcoRequest, EcoResponse } from './protocol';
import { EcoSnapshot } from './snapshot';

const T = DAY_MS * 20_000 + 3_600_000;

function setup() {
  const prof = {
    coins: 250, gems: 5, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0, character: 'adventurer',
    rewardedMatchIds: [], activeMatchId: null, localUid: 'local', eco: defaultEco(),
    lastHourlyClaim: 0, last12hClaim: 0, pendingMatches: [] as MatchEvent[],
  } as EcoProfile & { pendingMatches: MatchEvent[] };
  const facade = new EconomyFacade(() => prof, () => {}, () => T);
  /** A server that runs the real logic on its own copy. */
  let server: EcoSnapshot | null = null;
  const transport = {
    offline: false,
    calls: [] as EcoRequest[],
    async call(req: EcoRequest): Promise<EcoResponse> {
      this.calls.push(req);
      if (this.offline) throw new Error('unavailable');
      const out = runAction(server, 'uid-1', req, T, makeRng(1), false);
      server = out.state;
      return out;
    },
  };
  return { prof, facade, transport, server: () => server! };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('EconomyFacade', () => {
  it('without a remote it is the local economy', async () => {
    const { prof, facade } = setup();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(1250);
    expect(facade.serverMode).toBe(false);
  });

  it('load replaces local progress with the server (fresh start)', async () => {
    const { prof, facade, transport } = setup();
    prof.coins = 99999;
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(prof.coins).toBe(2500);
  });

  it('deterministic actions apply instantly and are confirmed by the server', async () => {
    const { prof, facade, transport, server } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(3500); // predicted
    await tick();
    expect(server().coins).toBe(3500); // confirmed
  });

  it('isDown flips with the connection and tells listeners once per change (offline banner)', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    let flips = 0;
    facade.onConnection(() => flips++);
    expect(facade.isDown).toBe(false);
    transport.offline = true;
    facade.claimTimedChest('hourly'); // the call fails → down
    await tick();
    expect(facade.isDown).toBe(true);
    expect(flips).toBe(1);
    expect(facade.selectArcher('adventurer')).toEqual({ ok: false, reason: OFFLINE }); // refused, with a reason to show
    expect(flips).toBe(1);
    transport.offline = false;
    await facade.load();
    expect(facade.isDown).toBe(false);
    expect(flips).toBe(2);
  });

  it('a server refusal rolls back and raises a notice', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const notes: string[] = [];
    facade.onNotice((m) => notes.push(m));
    prof.lastHourlyClaim = -1e12; // tampered cache: device thinks the chest is ready
    prof.coins = 250;
    transport.call = async function () { // the server already paid it
      return { result: { ok: false, reason: 'Not ready yet' }, state: { ...runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false).state, coins: 250 } };
    };
    facade.claimTimedChest('hourly');
    await tick();
    expect(prof.coins).toBe(250);
    expect(notes).toEqual(['Not ready yet']);
  });

  it('random actions wait for the server', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const r = await facade.reportMatch({ mode: 'bot', won: true, matchId: 'm1', scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.statsOnly).toBe(true); // no ticket: the server only records the win
    expect(transport.calls.at(-1)?.action).toBe('reportMatch');
  });

  it('an abandon is a stats-only loss locally and on the server', async () => {
    const local = setup();
    const before = local.prof.coins;
    const r = await local.facade.reportMatch({ mode: 'online', won: false, abandon: true, matchId: 'a1', scores: [0, 1], headshots: 0, birds: 0 });
    expect(r).toMatchObject({ coins: 0, xp: 0 });
    expect(local.prof.losses).toBe(1);
    expect(local.prof.coins).toBe(before);
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    await facade.reportMatch({ mode: 'bot', won: false, abandon: true, matchId: 'a2', scores: [0, 2], headshots: 0, birds: 0 });
    expect(transport.calls.at(-1)?.args).toMatchObject({ abandon: true });
    expect(prof.losses).toBe(1);
  });

  it('an abandon queued at launch (app closed mid-match) reaches the server once it connects', async () => {
    const { prof, facade, transport } = setup();
    const ev = { mode: 'online' as const, won: false, abandon: true as const, matchId: 'gone', scores: [0, 0] as [number, number], headshots: 0, birds: 0 };
    facade.queueAbandon(ev);
    facade.queueAbandon(ev); // once per match
    expect(prof.pendingMatches.length).toBe(1);
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(prof.pendingMatches.length).toBe(0);
    expect(prof.losses).toBe(1);
  });

  it('one device per account: the newest claim wins, the other device is told once', async () => {
    // Two installs (different localUid) signed in to the same account, sharing one server.
    let server: ReturnType<typeof runAction>['state'] | null = null;
    const transport = {
      async call(req: EcoRequest) {
        const out = runAction(server, 'uid-1', req, T, makeRng(1), false);
        server = out.state;
        return { result: out.result, state: out.state };
      },
    };
    const phone = setup();
    const tablet = setup();
    phone.prof.localUid = 'phone';
    tablet.prof.localUid = 'tablet';
    let kicks = 0;
    phone.facade.onKicked(() => kicks++);
    phone.facade.setRemote(transport as EcoTransport, 'uid-1');
    tablet.facade.setRemote(transport as EcoTransport, 'uid-1');
    expect(await phone.facade.claimDevice()).toBe(true);
    expect(await tablet.facade.claimDevice()).toBe(true);
    expect(phone.facade.kicked).toBe(false); // not told until it hears from the server
    await phone.facade.load(); // e.g. reconnect: a plain load never takes the account back
    expect(phone.facade.kicked).toBe(true);
    expect(server!.device).toBe('tablet');
    phone.facade.markReplaced(); // the devices/{uid} listener firing too: still one notice
    expect(kicks).toBe(1);
    expect(await phone.facade.claimDevice()).toBe(true); // PLAY HERE
    expect(phone.facade.kicked).toBe(false);
    expect(server!.device).toBe('phone');
  });

  it('a launch call that races the claim does not kick the new device (QA B12)', async () => {
    let server: ReturnType<typeof runAction>['state'] | null = null;
    const run = (req: EcoRequest) => {
      const out = runAction(server, 'uid-1', req, T, makeRng(1), false);
      server = out.state;
      return { result: out.result, state: out.state };
    };
    const phone = setup();
    phone.prof.localUid = 'phone';
    phone.facade.setRemote({ call: async (r: EcoRequest) => run(r) } as EcoTransport, 'uid-1');
    expect(await phone.facade.claimDevice()).toBe(true);

    const tablet = setup();
    tablet.prof.localUid = 'tablet';
    let releaseLoad = () => {};
    let delayed = false;
    tablet.facade.setRemote({
      call: async (r: EcoRequest) => {
        const answer = run(r); // the server answers from its state at this moment
        if (r.action === 'load' && !delayed) {
          delayed = true;
          await new Promise<void>((res) => (releaseLoad = res)); // ...but the answer arrives late
        }
        return answer;
      },
    } as EcoTransport, 'uid-1');
    const load = tablet.facade.load(); // decided while the phone still held the account
    await tick();
    expect(await tablet.facade.claimDevice()).toBe(true);
    releaseLoad();
    await load;
    expect(tablet.facade.kicked).toBe(false);

    // A call made after the claim still counts: the phone taking it back kicks the tablet.
    expect(await phone.facade.claimDevice()).toBe(true);
    await tablet.facade.load();
    expect(tablet.facade.kicked).toBe(true);
  });

  it('the first spend after the connection drops is undone at once with "No connection" (QA B15)', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const notes: string[] = [];
    facade.onNotice((m) => notes.push(m));
    transport.offline = true; // dropped, but no call has failed yet
    expect(facade.claimTimedChest('hourly').ok).toBe(true); // predicted on the device
    expect(prof.coins).toBe(3500);
    await tick();
    await tick();
    expect(prof.coins).toBe(2500); // undone
    expect(notes).toEqual([OFFLINE]);
    expect(facade.claimTimedChest('hourly')).toEqual({ ok: false, reason: OFFLINE }); // and now refused up front
  });

  it('two spends in flight when the connection drops are both undone, with one notice (QA B15)', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const notes: string[] = [];
    facade.onNotice((m) => notes.push(m));
    transport.offline = true;
    // COLLECT NOW: the hourly reward
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(2500 + 1000);
    for (let i = 0; i < 4; i++) await tick();
    expect(prof.coins).toBe(2500);
    expect(prof.gems).toBe(5);
    expect(notes).toEqual([OFFLINE]);
  });

  it('offline: matches queue, spending is refused, the queue flushes on reconnect', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    transport.offline = true;
    const r = await facade.reportMatch({ mode: 'cpu', won: true, matchId: 'q1', scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.queued).toBe(true);
    expect(prof.pendingMatches.length).toBe(1);
    const before = prof.coins;
    expect(facade.claimTimedChest('hourly')).toEqual({ ok: false, reason: OFFLINE });
    expect(prof.coins).toBe(before);
    transport.offline = false;
    await facade.flushQueue();
    expect(prof.pendingMatches.length).toBe(0);
    expect(prof.rewardedMatchIds).toContain('q1');
  });

  it('a late answer to an older call does not overwrite newer state', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const real = transport.call.bind(transport);
    const held: Array<() => void> = [];
    transport.call = async function (req) {
      const out = await real(req);
      if (req.action === 'selectTour') await new Promise<void>((r) => held.push(r)); // answer arrives late
      return out;
    };
    facade.selectTour(0); // version 2, held back
    facade.claimTimedChest('hourly'); // version 3, answered at once
    await tick();
    expect(prof.coins).toBe(3500);
    held.forEach((r) => r());
    await tick();
    expect(prof.coins).toBe(3500); // the version-2 snapshot (250 coins) was ignored
  });

  it('while offline an action tries to reconnect in the background', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    transport.offline = true;
    await facade.openChest(0); // fails → offline
    transport.offline = false;
    expect(facade.claimTimedChest('hourly')).toEqual({ ok: false, reason: OFFLINE });
    await tick();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
  });

  it('load accepts the server even when its version went backwards (server-side reset)', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    for (let i = 0; i < 3; i++) facade.selectTour(0);
    facade.claimTimedChest('hourly');
    await tick();
    expect(prof.coins).toBe(3500);
    const fresh = runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false);
    transport.call = async () => fresh; // the player's doc was wiped: version 1, 250 coins
    await facade.load();
    expect(prof.coins).toBe(2500);
  });
  it('after one failed call, startMatch reconnects instead of playing unticketed', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    transport.offline = true;
    await facade.openChest(0); // fails → marked down
    transport.offline = false;
    expect(await facade.startMatch('cpu')).toMatch(/^t/);
    expect((await facade.startBotMatch())?.matchId).toMatch(/^t/);
  });

  it('profile: asks the server for a player\'s card; null without a server or when the player is gone', async () => {
    const { facade, transport, server } = setup();
    expect(await facade.profile('someone')).toBeNull(); // local economy
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const card = { uid: 'someone', name: 'Rafi_09' };
    const answers: unknown[] = [{ ok: true, profile: card }, { ok: false, reason: 'Player not found' }];
    const real = transport.call.bind(transport);
    transport.call = async (req: EcoRequest) => {
      if (req.action !== 'profile') return real(req);
      transport.calls.push(req);
      return { result: answers.shift(), state: server() } as EcoResponse;
    };
    expect(await facade.profile('someone')).toEqual(card);
    expect(await facade.profile('gone')).toBeNull();
    expect(transport.calls.filter((c) => c.action === 'profile').map((c) => c.args)).toEqual([{ uid: 'someone' }, { uid: 'gone' }]);
  });

  it('the first call that succeeds after being down sends the queued matches', async () => {
    const { prof, facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    transport.offline = true;
    await facade.reportMatch({ mode: 'cpu', won: false, matchId: 'q2', scores: [0, 5], headshots: 0, birds: 0 });
    expect(prof.pendingMatches.length).toBe(1);
    transport.offline = false;
    await facade.startMatch('cpu');
    await tick();
    expect(prof.pendingMatches.length).toBe(0);
  });

  it('startMatch sends an integrity token bound to the match key, and a nonce for bot matches', async () => {
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    const seen: string[] = [];
    setIntegrityProvider(async (uid, key) => {
      seen.push(`${uid}|${key}`);
      return 'tok';
    });
    try {
      await facade.startBotMatch();
      await facade.startMatch('online', { matchId: 'm9', opponentUid: 'u2' });
    } finally {
      setIntegrityProvider(null);
    }
    const starts = transport.calls.filter((c) => c.action === 'startMatch').map((c) => c.args as { nonce?: string; integrity?: string });
    expect(starts[0]!.integrity).toBe('tok');
    expect(starts[0]!.nonce).toMatch(/^[a-z0-9]{16,}$/);
    expect(seen[0]).toBe(`uid-1|${starts[0]!.nonce}`);
    expect(starts[1]!.integrity).toBe('tok');
    expect(starts[1]!.nonce).toBeUndefined();
    expect(seen[1]).toBe('uid-1|m9');
  });

  it('startMatch returns a server ticket; without a server it is null', async () => {
    const { facade, transport } = setup();
    expect(await facade.startMatch('cpu')).toBeNull();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(await facade.startMatch('cpu')).toMatch(/^t/);
  });

  it('a pending online win is retried until it is decided', async () => {
    vi.useFakeTimers();
    const { facade, transport } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    let n = 0;
    transport.call = async function (req) {
      if (req.action !== 'reportMatch') return runAction(null, 'uid-1', req, T, makeRng(1), false);
      n++;
      const base = runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false);
      return { result: n < 3 ? { pending: true, coins: 0 } : { coins: 35 }, state: base.state };
    };
    const p = facade.reportMatch({ mode: 'online', won: true, matchId: 'm', scores: [5, 0], headshots: 0, birds: 0 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).coins).toBe(35);
    expect(n).toBe(3);
    vi.useRealTimers();
  });
});
