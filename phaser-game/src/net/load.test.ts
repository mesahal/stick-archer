import { describe, expect, it } from 'vitest';
import { MATCH } from '../config';
import type { HubClient } from './hubClient';
import { MatchResultInfo, MatchView, OnlineMatch } from './match';
import { DRAW_WINDOW_MS, PeerProfile, PLAYER_TTL_MS, PROTOCOL_VERSION, ROUND_LEAD_MS, Seat } from './protocol';
import { makeNet } from './testkit';

/**
 * Load: 50 online matches (100 players) on ONE in-memory hub at the same time, with random
 * disconnects, stalls and backgrounding. Every match must end with exactly one result per side,
 * agreeing on one winner (or a forfeit/abandon that names the other side), no side left
 * reconnecting, and the whole thing within a time budget. Fake clock; wall-time budget below.
 */

const BOWS = { 0: { x: -5, y: 0 }, 1: { x: 5, y: 0 } };
const roundGap = DRAW_WINDOW_MS + MATCH.respawnDelay * 1000 + ROUND_LEAD_MS + 300;
const MATCHES = 50;

class View implements MatchView {
  results: MatchResultInfo[] = [];
  roundStart() {}
  remoteCharge() {}
  remoteFire() {}
  hit() {}
  roundEnd() {}
  matchEnd(r: MatchResultInfo) {
    this.results.push(r);
  }
  opponentStatus() {}
  selfConnection() {}
  rematch() {}
}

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
const profile = (uid: string): PeerProfile => ({ uid, name: uid, level: 3, character: 'adventurer' });

interface M { i: number; a: HubClient; b: HubClient; host: OnlineMatch; guest: OnlineMatch; va: View; vb: View; fate: string }

async function runLoad(seed: number) {
  const net = makeNet();
  const rand = rng(seed);
  const ms: M[] = [];
  // Matchmaking under load: pairs join one after the other, as a lobby would pair them.
  for (let i = 0; i < MATCHES; i++) {
    const a = net.client();
    const b = net.client();
    await Promise.all([a.connect(`h${i}`), b.connect(`g${i}`), net.step(100)]);
    const ja = a.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile(`h${i}`) } });
    await net.step(100);
    const jb = b.joinRandomOrCreate({ version: PROTOCOL_VERSION, ttlMs: PLAYER_TTL_MS, props: { ...profile(`g${i}`) } });
    await net.step(100);
    await ja;
    await jb;
    const va = new View();
    const vb = new View();
    const host = new OnlineMatch(a, profile(`h${i}`), va, (s) => BOWS[s]);
    const guest = new OnlineMatch(b, profile(`g${i}`), vb, (s) => BOWS[s]);
    ms.push({ i, a, b, host, guest, va, vb, fate: '' });
  }
  ms.forEach((m) => m.host.begin());
  await net.step(ROUND_LEAD_MS + 300);

  const done = (m: M) => m.va.results.length > 0 && m.vb.results.length > 0;
  const killAll = async () => {
    const shots: { m: M; id: string; victim: Seat }[] = [];
    for (const m of ms) {
      if (done(m)) continue;
      const shooter: Seat = rand() < 0.5 ? 0 : 1;
      const id = (shooter === 0 ? m.host : m.guest).localFire(BOWS[shooter], { x: shooter === 0 ? 15 : -15, y: 2 });
      if (id) shots.push({ m, id, victim: (1 - shooter) as Seat });
    }
    await net.step(150);
    for (const s of shots) (s.m.host.isHost ? s.m.host : s.m.guest).reportHit(s.id, s.victim, 'head');
    await net.step(100);
  };

  // Round 1 plays cleanly, then a quarter of the matches each get their own kind of trouble.
  await killAll();
  await net.step(roundGap);
  const fates = ['clean', 'blip', 'dropForfeit', 'hostFrozenForfeit', 'stall', 'bgShort', 'flap'];
  const frozen: HubClient[] = [];
  for (const m of ms) {
    m.fate = fates[Math.floor(rand() * fates.length)]!;
    switch (m.fate) {
      case 'blip': m.b.conditions.blackout = true; break;
      case 'dropForfeit': m.b.conditions.blackout = true; break;
      case 'hostFrozenForfeit': net.freeze(m.a); frozen.push(m.a); break;
      case 'stall': m.a.conditions.stalled = true; break;
      case 'bgShort': net.freeze(m.b); frozen.push(m.b); break;
      case 'flap': m.a.conditions.latencyMs = 900; m.b.conditions.duplicateEvery = 2; break;
    }
  }
  // Short troubles end after 3-5 s; the forfeits last past the reconnect window.
  await net.step(3_000 + Math.floor(rand() * 2_000));
  for (const m of ms) {
    if (m.fate === 'blip') m.b.conditions.blackout = false;
    if (m.fate === 'stall') m.a.conditions.stalled = false;
    if (m.fate === 'bgShort') {
      net.thaw(m.b);
      frozen.splice(frozen.indexOf(m.b), 1);
    }
  }
  await net.step(PLAYER_TTL_MS + 3_000);
  // Everyone comes back.
  for (const m of ms) {
    for (const c of [m.a, m.b]) c.conditions = { latencyMs: 0, jitterMs: 0, blackout: false, stalled: false, duplicateEvery: 0 };
  }
  frozen.forEach((c) => net.thaw(c));
  await net.step(8_000);

  // Finish whatever is still being played.
  for (let r = 0; r < MATCH.scoreToWin * 2 + 2 && !ms.every(done); r++) {
    await net.step(roundGap);
    await killAll();
  }
  await net.step(DRAW_WINDOW_MS + 10_000);
  return { ms, net };
}

describe('load: 50 simultaneous online matches with random disconnects', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: every match ends once, with one winner, and none is stuck (under 40 s of wall time)`, async () => {
      const t0 = Date.now();
      const { ms } = await runLoad(seed);
      const wall = Date.now() - t0;
      const problems: string[] = [];
      for (const m of ms) {
        const tag = `match ${m.i} (${m.fate})`;
        const { va, vb } = m;
        if (va.results.length !== 1) problems.push(`${tag}: host shows ${va.results.length} results`);
        if (vb.results.length !== 1) problems.push(`${tag}: guest shows ${vb.results.length} results`);
        const ra = va.results[0];
        const rb = vb.results[0];
        if (!ra || !rb) continue;
        if (ra.reason !== 'abandon' && rb.reason !== 'abandon') {
          if (ra.winner !== rb.winner) problems.push(`${tag}: winners differ ${ra.winner} vs ${rb.winner}`);
          if (JSON.stringify(ra.scores) !== JSON.stringify(rb.scores)) problems.push(`${tag}: scores differ`);
        }
        if (ra.winner === null || rb.winner === null) problems.push(`${tag}: no winner`);
        for (const r of [ra, rb]) {
          if (r.reason === 'forfeit' && r.winner !== r.mySeat) problems.push(`${tag}: forfeit not won by the staying side`);
          if (r.reason === 'abandon' && r.winner !== 1 - r.mySeat) problems.push(`${tag}: abandon not lost by the leaver`);
        }
        if (m.a.connection === 'reconnecting' || m.b.connection === 'reconnecting') problems.push(`${tag}: left reconnecting`);
        if (ra.matchId !== rb.matchId && ra.reason !== 'abandon' && rb.reason !== 'abandon') problems.push(`${tag}: match ids differ`);
      }
      // Both players of a match share a room; no two matches share one (no cross-talk).
      const ids = ms.map((m) => m.va.results[0]?.matchId).filter(Boolean);
      expect(new Set(ids).size, 'every match has its own id').toBe(ids.length);
      expect(problems, problems.join('\n')).toEqual([]);
      expect(wall).toBeLessThan(40_000);
    }, 60_000);
  }
});
