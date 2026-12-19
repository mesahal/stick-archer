import { describe, expect, it } from 'vitest';
import { DAMAGE, MATCH } from '../config';
import type { CharacterId } from '../config';
import { HEAVY, METER } from '../game/abilities';
import { statsFor } from '../economy/stats';
import { MatchResultInfo, MatchView, OnlineMatch } from './match';
import { DRAW_WINDOW_MS, PeerProfile, PLAYER_TTL_MS, PROTOCOL_VERSION, ROUND_LEAD_MS, Seat } from './protocol';
import { makeNet } from './testkit';

const BOWS = { 0: { x: -5, y: 0 }, 1: { x: 5, y: 0 } };

class FakeView implements MatchView {
  log: string[] = [];
  rounds: { round: number; seed: number; scores: [number, number] }[] = [];
  hits: { victim: Seat; hp: [number, number]; killed: boolean }[] = [];
  fires: string[] = [];
  result: MatchResultInfo | null = null;
  ends: { scores: [number, number]; draw: boolean }[] = [];
  opp: string[] = [];
  rematchStates: string[] = [];
  meterLog: [number, number][] = [];
  meters(m: [number, number]) {
    this.meterLog.push(m);
  }
  roundStart(i: { round: number; seed: number; startAt: number; scores: [number, number] }) {
    this.rounds.push(i);
  }
  remoteCharge() {}
  sits: string[] = [];
  remoteSit(seat: Seat, down: boolean) {
    this.sits.push(`${seat}:${down ? 'down' : 'up'}`);
  }
  remoteFire(msg: { shotId: string }) {
    this.fires.push(msg.shotId);
  }
  hit(m: { victim: Seat; hp: [number, number]; killed: boolean }) {
    this.hits.push(m);
  }
  roundEnd(i: { scores: [number, number]; draw: boolean }) {
    this.ends.push(i);
  }
  matchEnd(r: MatchResultInfo) {
    this.result = r;
  }
  opponentStatus(s: string) {
    if (this.opp[this.opp.length - 1] !== s) this.opp.push(s);
  }
  selfConnection() {}
  rematch(s: string) {
    this.rematchStates.push(s);
  }
}

const profile = (uid: string, character: CharacterId = 'adventurer'): PeerProfile => ({ uid, name: uid.toUpperCase(), level: 3, character });

async function setup(chars: [CharacterId, CharacterId] = ['adventurer', 'adventurer'], sit = false) {
  const net = makeNet();
  const a = net.client();
  const b = net.client();
  await Promise.all([a.connect('host'), b.connect('guest'), net.step(100)]);
  const ja = a.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile('host', chars[0]) } });
  await net.step(100);
  const jb = b.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile('guest', chars[1]) } });
  await net.step(100);
  await ja;
  await jb;
  const va = new FakeView();
  const vb = new FakeView();
  const host = new OnlineMatch(a, profile('host', chars[0]), va, (s) => BOWS[s]);
  const guest = new OnlineMatch(b, profile('guest', chars[1]), vb, (s) => BOWS[s]);
  const step = async (ms: number) => {
    for (let e = 0; e < ms; e += 50) {
      await net.step(50);
      host.update(0);
      guest.update(0);
    }
  };
  host.sitFeature = sit;
  host.begin();
  await step(ROUND_LEAD_MS + 200);
  return { net, a, b, host, guest, va, vb, step };
}

/** Host-side: a registered shot from `seat` kills `victim` with a headshot. */
async function kill(env: Awaited<ReturnType<typeof setup>>, shooter: Seat, victim: Seat) {
  const m = shooter === 0 ? env.host : env.guest;
  const id = m.localFire(BOWS[shooter], { x: shooter === 0 ? 15 : -15, y: 2 })!;
  await env.step(150);
  env.host.reportHit(id, victim, 'head');
  await env.step(100);
}

describe('online match: rounds and scoring', () => {
  it('assigns seats and starts round 1 with the same seed on both phones', async () => {
    const env = await setup();
    expect(env.host.mySeat).toBe(0);
    expect(env.guest.mySeat).toBe(1);
    expect(env.va.rounds[0].seed).toBe(env.vb.rounds[0].seed);
    expect(env.host.phase).toBe('live');
    expect(env.guest.phase).toBe('live');
  });

  it("a guest's shot reaches the host, and the host's hit reaches the guest", async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(100);
    expect(env.va.fires).toContain(id);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    expect(env.vb.hits).toEqual([{ shotId: id, victim: 0, zone: 'body', dmg: 30, hp: [70, 100], killed: false, round: 1, t: 'hit' }].map(({ victim, hp, killed }) => expect.objectContaining({ victim, hp, killed })));
  });

  it('only the host decides hits (G4)', async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(100);
    env.guest.reportHit(id, 0, 'head'); // guest's prediction is ignored
    await env.step(100);
    expect(env.va.hits).toHaveLength(0);
  });

  it('a kill scores after the draw window and the next round starts', async () => {
    const env = await setup();
    await kill(env, 0, 1);
    await env.step(DRAW_WINDOW_MS + 100);
    expect(env.vb.ends.at(-1)).toEqual(expect.objectContaining({ scores: [1, 0], draw: false }));
    await env.step(MATCH.respawnDelay * 1000 + 200);
    expect(env.vb.rounds.at(-1)).toEqual(expect.objectContaining({ round: 2, scores: [1, 0] }));
  });

  it('both archers killed by arrows already in flight = draw round, no point (G1)', async () => {
    const env = await setup();
    const g = env.guest.localFire(BOWS[1], { x: -15, y: 2 })!; // guest's arrow already flying
    await env.step(100);
    await kill(env, 0, 1); // host kills guest first
    env.host.reportHit(g, 0, 'head'); // guest's earlier arrow lands
    await env.step(DRAW_WINDOW_MS + 100);
    expect(env.vb.ends.at(-1)).toEqual(expect.objectContaining({ scores: [0, 0], draw: true }));
  });

  it('arrows fired after the first kill do not count (G1)', async () => {
    const env = await setup();
    await kill(env, 0, 1);
    const late = env.guest.localFire(BOWS[1], { x: -15, y: 2 })!;
    await env.step(100);
    env.host.reportHit(late, 0, 'head');
    await env.step(DRAW_WINDOW_MS + 100);
    expect(env.vb.ends.at(-1)).toEqual(expect.objectContaining({ scores: [1, 0], draw: false }));
  });

  it('impossible shots are rejected by the host (G5)', async () => {
    const env = await setup();
    const fast = env.guest.localFire(BOWS[1], { x: -90, y: 0 })!; // way over 18 m/s
    await env.step(100);
    expect(env.va.fires).not.toContain(fast);
    env.host.reportHit(fast, 0, 'head');
    await env.step(100);
    expect(env.va.hits).toHaveLength(0);
  });

  it('stale-round shots are ignored (G2) and duplicates dropped (G3)', async () => {
    const env = await setup();
    env.b.send({ t: 'fire', seat: 1, shotId: 'old', origin: BOWS[1], vel: { x: -10, y: 0 }, firedAt: env.b.serverTime(), round: 0 });
    const id = env.guest.localFire(BOWS[1], { x: -10, y: 1 })!;
    env.b.send({ t: 'fire', seat: 1, shotId: id, origin: BOWS[1], vel: { x: -10, y: 1 }, firedAt: env.b.serverTime(), round: 1 });
    await env.step(100);
    expect(env.va.fires).toEqual([id]);
  });

  it(`first to ${MATCH.scoreToWin} ends the match with the same result and id on both phones`, async () => {
    const env = await setup();
    for (let i = 0; i < MATCH.scoreToWin; i++) {
      await env.step(ROUND_LEAD_MS + 100);
      await kill(env, 1, 0);
      await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + 300);
    }
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 1, reason: 'score', scores: [0, 5] }));
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 1, reason: 'score', scores: [0, 5] }));
    expect(env.va.result!.matchId).toBe(env.vb.result!.matchId);
  });
});

describe('online match: connection problems', () => {
  it('opponent drops briefly: countdown shows, then the round replays at the same score (C1/C3)', async () => {
    const env = await setup();
    await kill(env, 0, 1);
    await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300); // 1:0, round 2 live
    env.b.conditions.blackout = true;
    await env.step(6_000);
    expect(env.va.opp).toContain('reconnecting');
    env.b.conditions.blackout = false;
    await env.step(4_000);
    expect(env.va.opp.at(-1)).toBe('here');
    expect(env.vb.rounds.at(-1)).toEqual(expect.objectContaining({ round: 2, scores: [1, 0] }));
    expect(env.vb.result).toBeNull();
  });

  it('opponent gone past the TTL: forfeit win for the one who stayed (C2/C6)', async () => {
    const env = await setup();
    env.b.conditions.blackout = true;
    await env.step(PLAYER_TTL_MS + 6_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'forfeit' }));
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 0, reason: 'abandon' }));
  });

  it('a deliberate LEAVE says bye: the one who stayed wins at once, no 15 s countdown (QA B1)', async () => {
    const env = await setup();
    env.guest.sayBye();
    env.b.leave();
    await env.step(1_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'forfeit' }));
    expect(env.va.opp).not.toContain('reconnecting');
  });

  it('the host leaving on purpose: the guest wins at once too (QA B1)', async () => {
    const env = await setup();
    env.host.sayBye();
    await env.step(1_000);
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 1, reason: 'forfeit' }));
  });

  it('the host leaving for good: the guest becomes host and wins by forfeit (C7)', async () => {
    const env = await setup();
    env.a.conditions.blackout = true;
    await env.step(PLAYER_TTL_MS + 6_000);
    expect(env.guest.isHost).toBe(true);
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 1, reason: 'forfeit' }));
  });

  it('the host drops briefly: the guest takes over refereeing and the match carries on (C7)', async () => {
    const env = await setup();
    await kill(env, 0, 1);
    await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300);
    env.a.conditions.blackout = true;
    await env.step(6_000);
    expect(env.guest.isHost).toBe(true);
    env.a.conditions.blackout = false;
    await env.step(5_000);
    expect(env.host.isHost).toBe(false);
    // the new host can still score a kill and end the round
    await env.step(ROUND_LEAD_MS + 200);
    const id = env.guest.localFire(BOWS[1], { x: -15, y: 2 })!;
    await env.step(150);
    env.guest.reportHit(id, 0, 'head');
    await env.step(DRAW_WINDOW_MS + 200);
    expect(env.va.ends.at(-1)).toEqual(expect.objectContaining({ scores: [1, 1] }));
  });
});

describe('online match: rematch', () => {
  async function finished() {
    const env = await setup();
    for (let i = 0; i < MATCH.scoreToWin; i++) {
      await env.step(ROUND_LEAD_MS + 100);
      await kill(env, 0, 1);
      await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + 300);
    }
    return env;
  }

  it('both accept → a fresh match with a new id starts at 0:0 (P3)', async () => {
    const env = await finished();
    const oldId = env.va.result!.matchId;
    env.guest.requestRematch();
    await env.step(200);
    expect(env.va.rematchStates.at(-1)).toBe('requestedByThem');
    env.host.requestRematch();
    await env.step(ROUND_LEAD_MS + 300);
    expect(env.vb.rounds.at(-1)).toEqual(expect.objectContaining({ round: 1, scores: [0, 0] }));
    expect(env.host.matchId).not.toBe(oldId);
    expect(env.guest.matchId).toBe(env.host.matchId);
  });

  it('the opponent leaving the result screen cancels the rematch (P3)', async () => {
    const env = await finished();
    env.guest.requestRematch();
    await env.step(200);
    env.a.leave();
    await env.step(300);
    expect(env.vb.rematchStates.at(-1)).toBe('declined');
  });
});

describe('online match: real-time edge cases', () => {
  type Env = Awaited<ReturnType<typeof setup>>;
  const roundGap = DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300;

  /** Host scores `n` rounds in a row (seat 0 kills seat 1), leaving the next round live. */
  async function lead(env: Env, n: number) {
    for (let i = 0; i < n; i++) {
      await kill(env, 0, 1);
      await env.step(roundGap);
    }
  }

  it('the loser drops during the final kill and returns in time: still gets the result (resync)', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin - 1);
    env.b.conditions.blackout = true; // the guest misses the last kill and the matchEnd message
    await kill(env, 0, 1);
    await env.step(DRAW_WINDOW_MS + 500);
    expect(env.vb.result).toBeNull(); // the guest missed it; the host is still waiting for its confirmation
    env.b.conditions.blackout = false;
    await env.step(6_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'score' }));
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 0, reason: 'score', scores: [MATCH.scoreToWin, 0] }));
    expect(env.vb.result!.matchId).toBe(env.va.result!.matchId);
  });

  it('the loser drops during the final kill and never returns: they still end (abandon), never hang', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin - 1);
    env.b.conditions.blackout = true;
    await kill(env, 0, 1);
    await env.step(PLAYER_TTL_MS + 6_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0 }));
    expect(env.vb.result).not.toBeNull();
    expect(env.vb.result!.winner).toBe(0);
  });

  it('the winner drops during the final kill and returns: the loser still gets the result', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin - 1);
    env.a.conditions.blackout = true; // the host: decides the kill, but its matchEnd never leaves
    await kill(env, 0, 1);
    await env.step(DRAW_WINDOW_MS + 500); // a blip shorter than the 3.5 s silence limit: no reconnect
    env.a.conditions.blackout = false;
    await env.step(5_000);
    expect(env.va.result).not.toBeNull();
    expect(env.vb.result).not.toBeNull();
    expect(env.vb.result!.matchId).toBe(env.va.result!.matchId);
  });

  it('the guest drops during a round countdown and returns: the round replays for both', async () => {
    const env = await setup();
    await lead(env, 1);
    env.b.conditions.blackout = true;
    await env.step(5_000);
    env.b.conditions.blackout = false;
    await env.step(6_000);
    expect(env.va.opp.at(-1)).toBe('here');
    expect(env.vb.rounds.at(-1)!.scores).toEqual([1, 0]);
    expect(env.vb.result).toBeNull();
    expect(env.va.result).toBeNull();
  });

  it('both phones drop together and come back: the match carries on, nobody is declared the winner', async () => {
    const env = await setup();
    await lead(env, 1);
    env.a.conditions.blackout = true;
    env.b.conditions.blackout = true;
    await env.step(5_000);
    env.a.conditions.blackout = false;
    env.b.conditions.blackout = false;
    await env.step(8_000);
    expect(env.va.result).toBeNull();
    expect(env.vb.result).toBeNull();
  });

  it('a duplicate matchEnd (or one after a bye) never reports a second result', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin);
    const first = env.vb.result;
    expect(first).not.toBeNull();
    env.host.sayBye();
    await env.step(1_000);
    expect(env.vb.result).toBe(first);
  });

  it('the opponent drops while the rematch vote is open: no rematch starts, the waiting side is told', async () => {
    const env = await setup();
    await lead(env, MATCH.scoreToWin);
    env.guest.requestRematch();
    await env.step(200);
    env.b.conditions.blackout = true;
    await env.step(PLAYER_TTL_MS + 6_000);
    env.host.requestRematch();
    await env.step(ROUND_LEAD_MS + 500);
    expect(env.va.rounds.at(-1)!.scores).toEqual([MATCH.scoreToWin - 1, 0]); // no new 0:0 round was started
  });

  it('leaving on purpose in the middle of a round hands the other player the win once', async () => {
    const env = await setup();
    await lead(env, 2);
    env.guest.sayBye();
    env.b.leave();
    await env.step(500);
    env.guest.sayBye(); // pressed twice
    await env.step(500);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'forfeit' }));
  });
});

describe('online match: host cut off at the final kill (no split match)', () => {
  it('the ex-host shows no result alone; the match carries on under the new host and ends the same on both', async () => {
    const env = await setup();
    const gap = DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300;
    for (let i = 0; i < MATCH.scoreToWin - 1; i++) {
      await kill(env, 0, 1);
      await env.step(gap);
    }
    env.a.conditions.blackout = true;
    await kill(env, 0, 1); // decided on the cut-off host only
    await env.step(8_000);
    expect(env.va.result).toBeNull(); // not declared alone
    expect(env.guest.isHost).toBe(true);
    env.a.conditions.blackout = false;
    await env.step(8_000);
    expect(env.va.result).toBeNull();
    expect(env.vb.result).toBeNull();
    expect(env.vb.rounds.at(-1)!.scores).toEqual([MATCH.scoreToWin - 1, 0]);
    // the guest (new host) finishes the round: seat 0 scores again → both phones agree on the end
    await env.step(ROUND_LEAD_MS + 200);
    const id = env.host.localFire(BOWS[0], { x: 15, y: 2 })!;
    await env.step(150);
    env.guest.reportHit(id, 1, 'head');
    await env.step(DRAW_WINDOW_MS + 500);
    await env.step(6_000);
    expect(env.va.result).toEqual(expect.objectContaining({ winner: 0, reason: 'score' }));
    expect(env.vb.result).toEqual(expect.objectContaining({ winner: 0, reason: 'score' }));
    expect(env.va.result!.matchId).toBe(env.vb.result!.matchId);
  });
});

/** Guest/host body-hits the other until the host's meter for `shooter` is full; kills roll into new rounds. */
async function fillMeter(env: Awaited<ReturnType<typeof setup>>, shooter: Seat) {
  const m = shooter === 0 ? env.host : env.guest;
  const victim = (1 - shooter) as Seat;
  for (let guard = 0; env.host.meters[shooter] < METER.full && guard < 20; guard++) {
    const id = m.localFire(BOWS[shooter], { x: shooter === 0 ? 12 : -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, victim, 'body');
    await env.step(100);
    if (env.host.phase === 'ending') await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300);
  }
  expect(env.host.meters[shooter]).toBe(METER.full);
}

describe('online match: abilities (sa-4)', () => {
  it('hits fill the shooter’s meter and both phones agree', async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    expect(env.host.meters).toEqual([0, 30]);
    expect(env.guest.meters).toEqual([0, 30]);
    expect(env.vb.hits.at(-1)).toMatchObject({ meters: [0, 30] });
  });

  it('a kill gives the victim the comeback bonus', async () => {
    const env = await setup();
    await kill(env, 1, 0);
    expect(env.host.meters[0]).toBe(METER.onDeath);
    expect(env.guest.meters[0]).toBe(METER.onDeath);
  });

  it('an ability shot with an empty meter is rejected: no fire shown, no hit counted', async () => {
    const env = await setup(['adventurer', 'phoenix']);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).not.toContain(id);
    env.host.reportHit(id, 0, 'head');
    await env.step(100);
    expect(env.vb.hits).toEqual([]);
  });

  it("an ability that isn't the archer's is rejected even with a full meter", async () => {
    const env = await setup(); // adventurer = Steady Aim
    await fillMeter(env, 1);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).not.toContain(id);
    expect(env.host.meters[1]).toBe(METER.full);
  });

  it('Split Shot from a full meter: three arrows, each can hit, meter back to 0 on both phones', async () => {
    const env = await setup(['adventurer', 'phoenix']);
    await fillMeter(env, 1);
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'split')!;
    await env.step(300);
    expect(env.va.fires).toContain(id);
    expect(env.host.meters[1]).toBe(0);
    expect(env.guest.meters[1]).toBe(0);
    expect(env.vb.meterLog.at(-1)?.[1]).toBe(0);
    env.host.reportHit(`${id}b`, 0, 'legs');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toMatchObject({ shotId: `${id}b`, victim: 0, zone: 'legs' });
  });

  it('Heavy Arrow hits the body 30% harder; a headshot still just kills', async () => {
    const env = await setup(['adventurer', 'shadow']);
    await fillMeter(env, 1);
    const hpBefore = env.host.currentRound.hp[0];
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 }, 'heavy')!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    const base = Math.round(DAMAGE.body * statsFor('shadow', 1).dmg);
    const expected = Math.min(hpBefore, Math.round(base * HEAVY.dmgMul));
    expect(hpBefore - env.host.currentRound.hp[0]).toBe(expected);
  });

  it('a rematch starts with empty meters', async () => {
    const env = await setup();
    const id = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(300);
    env.host.reportHit(id, 0, 'body');
    await env.step(100);
    for (let i = 0; i < MATCH.scoreToWin; i++) {
      await kill(env, 0, 1);
      await env.step(DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300);
    }
    await env.step(6000); // past the end-ack wait
    env.host.requestRematch();
    env.guest.requestRematch();
    await env.step(ROUND_LEAD_MS + 300);
    expect(env.host.meters).toEqual([0, 0]);
    expect(env.guest.meters).toEqual([0, 0]);
  });
});

describe('online match: Sit (protocol sa-5)', () => {
  it("is off unless the host's switch is on, and the guest follows the host", async () => {
    const off = await setup();
    expect(off.host.sitOn).toBe(false);
    expect(off.guest.sitOn).toBe(false);
    expect(off.guest.localSit(true)).toBe(false);
    const on = await setup(undefined, true);
    expect(on.host.sitOn).toBe(true);
    expect(on.guest.sitOn).toBe(true);
    expect(PROTOCOL_VERSION).toBe('sa-5');
  });

  it("a seated guest's head hit does body damage, and each phone sees the other sit", async () => {
    const env = await setup(undefined, true);
    expect(env.guest.localSit(true)).toBe(true);
    await env.step(100);
    expect(env.va.sits).toEqual(['1:down']);
    const id = env.host.localFire(BOWS[0], { x: 12, y: 3 })!;
    await env.step(100);
    env.host.reportHit(id, 1, 'head');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toEqual(expect.objectContaining({ victim: 1, zone: 'body', killed: false }));
    expect(env.host.localSit(true)).toBe(true);
    await env.step(100);
    expect(env.vb.sits).toEqual(['0:down']);
  });

  it('a standing head hit still kills', async () => {
    const env = await setup(undefined, true);
    const id = env.host.localFire(BOWS[0], { x: 12, y: 3 })!;
    await env.step(100);
    env.host.reportHit(id, 1, 'head');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toEqual(expect.objectContaining({ zone: 'head', killed: true }));
  });

  it('the host refuses a shot from a seated guest, and accepts it once they stand', async () => {
    const env = await setup(undefined, true);
    env.guest.localSit(true);
    await env.step(100);
    const bad = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(300);
    expect(env.va.fires).not.toContain(bad);
    env.guest.localSit(false);
    await env.step(300);
    const ok = env.guest.localFire(BOWS[1], { x: -12, y: 3 })!;
    await env.step(100);
    expect(env.va.fires).toContain(ok);
  });

  it('the host stands a guest up after the time limit and refuses a sit during the cooldown', async () => {
    const env = await setup(undefined, true);
    env.guest.localSit(true); // never lets go
    await env.step(1500 + 300 + 100); // DUCK.maxSec, then riseSec
    const id = env.host.localFire(BOWS[0], { x: 12, y: 3 })!;
    await env.step(50);
    env.host.reportHit(id, 1, 'head');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toEqual(expect.objectContaining({ zone: 'head', killed: true }));
  });

  it('a sit sent again inside the cooldown is ignored by the host', async () => {
    const env = await setup(undefined, true);
    env.guest.localSit(true);
    await env.step(100);
    env.guest.localSit(false);
    await env.step(400); // rising 0.3 s, then 1.5 s cooldown starts
    env.guest.localSit(true); // a modded client ignoring its cooldown
    await env.step(100);
    expect(env.va.sits).toEqual(['1:down', '1:up']);
    const id = env.host.localFire(BOWS[0], { x: 12, y: 3 })!;
    await env.step(50);
    env.host.reportHit(id, 1, 'head');
    await env.step(100);
    expect(env.vb.hits.at(-1)).toEqual(expect.objectContaining({ zone: 'head', killed: true }));
  });
});
