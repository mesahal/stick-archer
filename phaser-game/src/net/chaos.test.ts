import { describe, expect, it } from 'vitest';
import { MATCH } from '../config';
import type { HubClient } from './hubClient';
import { MatchResultInfo, MatchView, OnlineMatch } from './match';
import { DRAW_WINDOW_MS, PeerProfile, PLAYER_TTL_MS, PROTOCOL_VERSION, ROUND_LEAD_MS, Seat } from './protocol';
import { makeNet } from './testkit';

/**
 * Bad-network and app-lifecycle scenarios (QA_TEST_PLAN §7, "Chaos" cases). Everything runs on the
 * fake clock: `blackout` = dead connection, `stalled` = traffic held then delivered in a burst,
 * `freeze` = the app is in the background (no timers run, the server's clock does).
 */

const BOWS = { 0: { x: -5, y: 0 }, 1: { x: 5, y: 0 } };
const roundGap = DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300;

class View implements MatchView {
  results: MatchResultInfo[] = [];
  opp: string[] = [];
  rounds: { round: number; scores: [number, number] }[] = [];
  roundStart(i: { round: number; scores: [number, number] }) {
    this.rounds.push(i);
  }
  remoteCharge() {}
  remoteFire() {}
  hit() {}
  roundEnd() {}
  matchEnd(r: MatchResultInfo) {
    this.results.push(r);
  }
  opponentStatus(s: string) {
    if (this.opp.at(-1) !== s) this.opp.push(s);
  }
  selfConnection() {}
  rematch() {}
  get result() {
    return this.results.at(-1) ?? null;
  }
}

const profile = (uid: string): PeerProfile => ({ uid, name: uid, level: 3, character: 'adventurer' });

async function setup() {
  const net = makeNet();
  const a = net.client();
  const b = net.client();
  await Promise.all([a.connect('host'), b.connect('guest'), net.step(100)]);
  const ja = a.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile('host') } });
  await net.step(100);
  const jb = b.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile('guest') } });
  await net.step(100);
  await ja;
  await jb;
  const va = new View();
  const vb = new View();
  const host = new OnlineMatch(a, profile('host'), va, (s) => BOWS[s]);
  const guest = new OnlineMatch(b, profile('guest'), vb, (s) => BOWS[s]);
  const step = (ms: number) => net.step(ms);
  host.begin();
  await step(ROUND_LEAD_MS + 200);
  /** The current referee scores a kill by `shooter` on the other seat (if that seat is the referee's own, via its view). */
  const kill = async (shooter: Seat) => {
    const m = shooter === 0 ? host : guest;
    const ref = host.isHost ? host : guest;
    const id = m.localFire(BOWS[shooter], { x: shooter === 0 ? 15 : -15, y: 2 });
    if (!id) return;
    await step(150);
    ref.reportHit(id, (1 - shooter) as Seat, 'head');
    await step(100);
  };
  return { net, a, b, host, guest, va, vb, step, kill };
}
type Env = Awaited<ReturnType<typeof setup>>;

/** Seat 0 scores `n` rounds, leaving the next round live. */
async function lead(env: Env, n: number) {
  for (let i = 0; i < n; i++) {
    await env.kill(0);
    await env.step(roundGap);
  }
}

describe('chaos: the app goes to the background (frozen timers)', () => {
  it('guest backgrounded 5 s: the host sees "reconnecting", then "here"; the match carries on, no result', async () => {
    const env = await setup();
    await lead(env, 1);
    env.net.freeze(env.b);
    await env.step(5_000);
    env.net.thaw(env.b);
    await env.step(5_000);
    expect(env.va.opp).toEqual(['reconnecting', 'here']);
    expect(env.b.connection).toBe('online');
    expect(env.va.results).toHaveLength(0);
    expect(env.vb.results).toHaveLength(0);
    expect(env.vb.rounds.at(-1)).toEqual(expect.objectContaining({ scores: [1, 0] }));
  });

  it('guest backgrounded past the window: host wins by forfeit; the guest, back later, ends with a loss once', async () => {
    const env = await setup();
    env.net.freeze(env.b);
    await env.step(PLAYER_TTL_MS + 5_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'forfeit' }));
    env.net.thaw(env.b);
    await env.step(8_000);
    expect(env.va.results).toHaveLength(1);
    expect(env.vb.results).toHaveLength(1);
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 0, reason: 'abandon' }));
  });

  it('host backgrounded 5 s: the guest refereed meanwhile, the host comes back as a guest, play goes on', async () => {
    const env = await setup();
    await lead(env, 1);
    env.net.freeze(env.a);
    await env.step(5_000);
    expect(env.guest.isHost).toBe(true);
    env.net.thaw(env.a);
    await env.step(6_000);
    expect(env.host.isHost).toBe(false);
    expect(env.va.results).toHaveLength(0);
    expect(env.vb.results).toHaveLength(0);
    // and the new referee can still score
    await env.step(ROUND_LEAD_MS + 500);
    await env.kill(1);
    await env.step(roundGap);
    expect(env.va.rounds.at(-1)!.scores).toEqual([1, 1]);
  });

  it('host backgrounded past the window: the guest wins by forfeit, the host never declares itself the winner', async () => {
    const env = await setup();
    env.net.freeze(env.a);
    await env.step(PLAYER_TTL_MS + 5_000);
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 1, reason: 'forfeit' }));
    env.net.thaw(env.a);
    await env.step(8_000);
    expect(env.va.results).toHaveLength(1);
    expect(env.va.result!.winner).toBe(1);
    expect(env.vb.results).toHaveLength(1);
  });

  it('both phones backgrounded together for 5 s: the match carries on', async () => {
    const env = await setup();
    await lead(env, 1);
    env.net.freeze(env.a);
    env.net.freeze(env.b);
    await env.step(5_000);
    env.net.thaw(env.a);
    env.net.thaw(env.b);
    await env.step(8_000);
    expect(env.va.results).toHaveLength(0);
    expect(env.vb.results).toHaveLength(0);
  });

  it('backgrounded exactly across the final kill, back in time: the result is the same on both and shown once', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin - 1);
    env.net.freeze(env.b);
    await env.kill(0);
    await env.step(DRAW_WINDOW_MS + 500);
    env.net.thaw(env.b);
    await env.step(8_000);
    expect(env.va.results).toHaveLength(1);
    expect(env.vb.results).toHaveLength(1);
    expect(env.vb.result!.winner).toBe(0);
    expect(env.vb.result!.matchId).toBe(env.va.result!.matchId);
  });
});

describe('chaos: slow and stalling network', () => {
  it('a 2 s stall (shorter than the 4 s heartbeat timeout) is invisible: no "reconnecting", nothing lost, same order', async () => {
    const env = await setup();
    await lead(env, 1);
    env.b.conditions.stalled = true;
    await env.step(2_000); // pings go out every 1 s and the hub gives up after 4 s of silence
    env.b.conditions.stalled = false;
    await env.step(2_000);
    expect(env.va.opp).not.toContain('reconnecting');
    expect(env.b.connection).toBe('online');
    expect(env.va.results).toHaveLength(0);
  });

  it('a 10 s stall behaves like a drop and recovers', async () => {
    const env = await setup();
    await lead(env, 1);
    env.b.conditions.stalled = true;
    await env.step(10_000);
    expect(env.va.opp).toContain('reconnecting');
    env.b.conditions.stalled = false;
    await env.step(8_000);
    expect(env.va.opp.at(-1)).toBe('here');
    expect(env.va.results).toHaveLength(0);
    expect(env.vb.results).toHaveLength(0);
  });

  it('every other event delivered twice: the match still ends 5–0, each side shows the result once', async () => {
    const env = await setup();
    env.a.conditions.duplicateEvery = 2;
    env.b.conditions.duplicateEvery = 2;
    await lead(env, MATCH.scoreToWin - 1);
    await env.kill(0);
    await env.step(DRAW_WINDOW_MS + 6_000);
    expect(env.va.results).toHaveLength(1);
    expect(env.vb.results).toHaveLength(1);
    expect(env.vb.result!.scores).toEqual([MATCH.scoreToWin, 0]);
    expect(env.va.result!.scores).toEqual([MATCH.scoreToWin, 0]);
  });

  it('heavy latency and jitter (1.2 s ± 0.6 s each way) on the guest: the match still plays through and agrees', async () => {
    const env = await setup();
    env.b.conditions.latencyMs = 1_200;
    env.b.conditions.jitterMs = 600;
    await lead(env, MATCH.scoreToWin - 1);
    await env.kill(0);
    await env.step(DRAW_WINDOW_MS + 8_000);
    expect(env.va.results).toHaveLength(1);
    expect(env.vb.results).toHaveLength(1);
    expect(env.vb.result!.winner).toBe(0);
  });
});

// ── random sequences ─────────────────────────────────────────────────────────

/** Small seeded PRNG so a failing seed can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('chaos: random sequences of drops, stalls, backgrounding and kills', () => {
  const SEEDS = 100;
  for (let seed = 1; seed <= SEEDS; seed++) {
    it(`seed ${seed}: results never conflict, are shown once, and the match never hangs`, async () => {
      const env = await setup();
      const rand = rng(seed);
      const players: { c: HubClient; name: string }[] = [
        { c: env.a, name: 'host' },
        { c: env.b, name: 'guest' },
      ];
      const frozen = new Set<HubClient>();
      const log: string[] = [];

      // 60 s of mayhem, one random action every 0.5–3 s.
      for (let t = 0; t < 60_000; ) {
        const gap = 500 + Math.floor(rand() * 2_500);
        const p = players[Math.floor(rand() * 2)];
        const roll = rand();
        let what = '';
        if (roll < 0.2) {
          p.c.conditions.blackout = !p.c.conditions.blackout;
          what = `blackout=${p.c.conditions.blackout}`;
        } else if (roll < 0.35) {
          p.c.conditions.stalled = !p.c.conditions.stalled;
          what = `stalled=${p.c.conditions.stalled}`;
        } else if (roll < 0.5) {
          if (frozen.has(p.c)) {
            env.net.thaw(p.c);
            frozen.delete(p.c);
            what = 'thaw';
          } else {
            env.net.freeze(p.c);
            frozen.add(p.c);
            what = 'freeze';
          }
        } else if (roll < 0.55) {
          p.c.conditions.latencyMs = Math.floor(rand() * 1_500);
          what = `latency=${p.c.conditions.latencyMs}`;
        } else if (roll < 0.6) {
          p.c.conditions.duplicateEvery = Math.floor(rand() * 3);
          what = `dup=${p.c.conditions.duplicateEvery}`;
        } else {
          await env.kill(rand() < 0.5 ? 0 : 1);
          what = 'kill';
        }
        log.push(`${t}ms ${p.name} ${what}`);
        await env.step(gap);
        t += gap;
      }

      // Heal everything and let the dust settle.
      for (const p of players) p.c.conditions = { latencyMs: 0, jitterMs: 0, blackout: false, stalled: false, duplicateEvery: 0 };
      frozen.forEach((c) => env.net.thaw(c));
      await env.step(25_000);

      const note = `seed ${seed}\n${log.join('\n')}\nhost=${env.a.connection} guest=${env.b.connection} results=${JSON.stringify([env.va.results, env.vb.results])}`;

      // 1. A side never shows two results for one match.
      for (const v of [env.va, env.vb]) {
        const ids = v.results.map((r) => r.matchId);
        expect(new Set(ids).size, note).toBe(ids.length);
      }
      // 2. No two sides both claim a win for different players (score/forfeit), nor disagree on a score result.
      const ra = env.va.result;
      const rb = env.vb.result;
      if (ra && rb && ra.reason !== 'abandon' && rb.reason !== 'abandon') {
        expect(ra.winner, note).toBe(rb.winner);
        expect(ra.scores, note).toEqual(rb.scores);
      }
      // 3. A forfeit or abandon by one side always has the other side as the winner.
      for (const r of [ra, rb]) {
        if (r && r.reason === 'forfeit') expect(r.winner, note).toBe(r.mySeat);
        if (r && r.reason === 'abandon') expect(r.winner, note).toBe(1 - r.mySeat);
      }
      // 4. Nobody is left reconnecting: either online, or the match has a result.
      for (const [c, v] of [[env.a, env.va], [env.b, env.vb]] as const) {
        expect(c.connection === 'online' || v.result !== null, note).toBe(true);
        expect(c.connection, note).not.toBe('reconnecting');
      }
      // 5. Never hangs: if both are still playing after the mayhem, the match can be finished normally.
      if (!ra && !rb) {
        const ref = env.host.isHost ? env.host : env.guest;
        const refSeat = ref.mySeat;
        for (let i = 0; i < MATCH.scoreToWin + 1 && !(env.va.result && env.vb.result); i++) {
          await env.step(roundGap);
          await env.kill(0);
        }
        await env.step(DRAW_WINDOW_MS + 8_000);
        expect(env.va.result, note + ` ref=${refSeat}`).not.toBeNull();
        expect(env.vb.result, note + ` ref=${refSeat}`).not.toBeNull();
        expect(env.va.result!.winner, note).toBe(env.vb.result!.winner);
      }
    });
  }
});
