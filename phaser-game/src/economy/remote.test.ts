import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS, defaultEco, EcoProfile, MatchEvent } from './economy';
import { OFFLINE, EconomyFacade, EcoTransport } from './remote';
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
    expect(prof.coins).toBe(350);
    expect(facade.serverMode).toBe(false);
  });

  it('load replaces local progress with the server (fresh start)', async () => {
    const { prof, facade, transport } = setup();
    prof.coins = 99999;
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(prof.coins).toBe(250);
  });

  it('deterministic actions apply instantly and are confirmed by the server', async () => {
    const { prof, facade, transport, server } = setup();
    facade.setRemote(transport as EcoTransport, 'uid-1');
    await facade.load();
    expect(facade.claimTimedChest('hourly').ok).toBe(true);
    expect(prof.coins).toBe(350); // predicted
    await tick();
    expect(server().coins).toBe(350); // confirmed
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
    expect(prof.coins).toBe(350);
    held.forEach((r) => r());
    await tick();
    expect(prof.coins).toBe(350); // the version-2 snapshot (250 coins) was ignored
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
    expect(prof.coins).toBe(350);
    const fresh = runAction(null, 'uid-1', { action: 'load' }, T, makeRng(1), false);
    transport.call = async () => fresh; // the player's doc was wiped: version 1, 250 coins
    await facade.load();
    expect(prof.coins).toBe(250);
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
