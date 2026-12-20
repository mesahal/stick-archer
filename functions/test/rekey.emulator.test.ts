import { beforeAll, describe, expect, it } from 'vitest';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { BotDoc, traitOf, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { mulberry32 } from '../../phaser-game/src/economy/hash';
import { friendliness } from '../../phaser-game/src/economy/botFriends';
import { LEGACY_BOT_IDS } from '../../phaser-game/src/economy/botIds';
import { freshSocial } from '../../phaser-game/src/economy/social';
import { ensureBotCodes, ensureBots } from '../src/botRoster';
import { botsPaused, loadRoster, resetRosterCache, ROSTER_DOC } from '../src/roster';
import { rekey, REKEY_DOC } from '../src/rekey';

// The bot re-key against the emulators (docs/superpowers/specs/2026-12-20-bot-rekey-design.md §3.5 step 3).
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
// A database of its own: the re-key flips the roster, which must not happen under the other test files running in parallel.
const db = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'rekey-test'), 'rekey-test-db');

const [A, B, C] = [LEGACY_BOT_IDS[3]!, LEGACY_BOT_IDS[17]!, LEGACY_BOT_IDS[44]!];
const NOW = Date.UTC(2026, 11, 20, 12);
const WEEK = 'w9999';

/** Every document in the database (all collections, the leaderboard sub-collections too) as path -> JSON text. */
async function dump(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const col of await db.listCollections()) {
    const docs = col.id === 'leaderboards'
      ? (await Promise.all((await col.listDocuments()).map(async (w) => (await Promise.all((await w.listCollections()).map((c) => c.get()))).flatMap((s) => s.docs)))).flat()
      : (await col.get()).docs;
    for (const d of docs) out[d.ref.path] = JSON.stringify(d.data());
  }
  return out;
}
/** Paths of documents mentioning an old id (in the path or the text), apart from what the test allows. */
const mentioning = (d: Record<string, string>, olds: string[], allow: (p: string) => boolean) =>
  Object.entries(d).filter(([p, t]) => !allow(p) && olds.some((o) => p.includes(o) || t.includes(o))).map(([p]) => p);

beforeAll(async () => {
  // Start from a database that has the original 60 bots, their codes, and some human data that points at them.
  resetRosterCache();
  await db.doc(ROSTER_DOC).delete();
  await db.doc(REKEY_DOC).delete();
  await db.doc('config/bots').delete();
  await ensureBots(db, NOW);
  await ensureBotCodes(db, mulberry32(7));
  const code = (await db.doc(`social/${A}`).get()).get('code') as string;
  await db.doc('social/rk-h1').set({
    ...freshSocial('HUMAN001'),
    friends: { [A]: { since: NOW - 5 * 864e5 }, 'rk-h2': { since: NOW - 864e5 } },
    requestsOut: { [B]: { at: NOW - 1000 } },
    giftedToday: [A],
    botGifts: { [A]: 20442 },
    inbox: [{ id: `${A}-20442`, from: A, amount: 200, expiresAt: NOW + 864e5 }],
  });
  await db.doc('social/rk-h2').set({ ...freshSocial('HUMAN002'), friends: { 'rk-h1': { since: NOW } } });
  await db.doc('codes/HUMAN001').set({ uid: 'rk-h1' });
  await db.doc('economy/rk-h1').set({ coins: 10, recentBots: [A, C], tickets: [{ id: 't1', mode: 'bot', issuedAt: NOW, botId: B }], botLog: { [C]: [NOW] } });
  await db.doc('economy/rk-h2').set({ coins: 5, recentBots: [] });
  await db.doc('matches/b-ticket1').set({ players: ['rk-h1', A], winner: A, payouts: { 'rk-h1': { coins: 0 }, [A]: { coins: 0 } }, reports: { [A]: { won: true } }, when: NOW });
  await db.doc('matches/rk-m2').set({ players: ['rk-h1', 'rk-h2'], winner: 'rk-h1', payouts: {}, reports: {}, when: NOW });
  await db.doc('invites/rk-i1').set({ from: B, fromName: 'x', to: 'rk-h1', room: 'l:abc', expiresAt: NOW + 6e4, status: 'open' });
  await db.doc(`leaderboards/${WEEK}/players/${A}`).set({ name: 'BotA', coins: 500, wins: 3, level: 5, archer: 'adventurer', at: NOW });
  await db.doc(`leaderboards/${WEEK}/players/rk-h1`).set({ name: 'Human', coins: 100, wins: 1, level: 2, archer: 'adventurer', at: NOW });
  expect(code).toBeTruthy();
});

describe('bot re-key (emulator)', () => {
  let before: Record<string, string>;
  let map: Record<string, string>;
  const olds = [...LEGACY_BOT_IDS];

  it('a dry run changes nothing and lists what it would touch', async () => {
    before = await dump();
    const lines: string[] = [];
    const r = await rekey(db, { apply: false, now: NOW, backup: (p) => lines.push(p), log: () => undefined });
    expect(r.mode).toBe('plan');
    expect(r.written).toBe(0);
    expect(r.unexpected).toEqual([]);
    // the bots and their social docs, the human friend lists, economy, matches, the invite, the board row, the codes
    for (const col of ['bots', 'social', 'economy', 'matches', 'invites', 'codes', 'leaderboards']) expect(r.byCollection[col], col).toBeGreaterThan(0);
    expect(lines).toContain('social/rk-h1');
    expect(lines).toContain(`bots/${A}`);
    expect(await dump()).toEqual(before); // not one byte changed (the roster doc is created by loadRoster, then identical)
  });

  it('apply rewrites every reference and flips the roster', async () => {
    const backups: string[] = [];
    const r = await rekey(db, { apply: true, now: NOW, settleMs: 0, backup: (p) => backups.push(p), log: () => undefined });
    expect(r.flipped).toBe(true);
    expect(r.leftover).toEqual([]);
    expect(backups).toContain('economy/rk-h1');
    map = (await db.doc(REKEY_DOC).get()).get('map') as Record<string, string>;
    expect(Object.keys(map).sort()).toEqual([...olds].sort());
    expect(new Set(Object.values(map)).size).toBe(60);
    for (const n of Object.values(map)) expect(n).toMatch(/^[A-Za-z0-9]{28}$/);
    resetRosterCache();
    const roster = await loadRoster(db);
    expect(roster.has(map[A]!)).toBe(true);
    expect(roster.has(A)).toBe(false);
    expect(roster.ids).toEqual(LEGACY_BOT_IDS.map((id) => map[id]!)); // same order
    expect(await botsPaused(db)).toBe(false); // jobs resumed
  });

  it('no document anywhere holds an old id, apart from the old bot/social docs waiting for finalize and the bots\' traitSeed', async () => {
    const after = await dump();
    const stale = mentioning(after, olds, (p) => olds.some((o) => p === `bots/${o}` || p === `social/${o}`) || p === REKEY_DOC);
    // the new bot docs carry the old id in traitSeed only
    const seedOnly = stale.filter((p) => !p.startsWith('bots/'));
    expect(seedOnly).toEqual([]);
    for (const p of stale) {
      const d = JSON.parse(after[p]!) as Record<string, unknown>;
      const { traitSeed, ...rest } = d;
      expect(olds.some((o) => JSON.stringify(rest).includes(o)), p).toBe(false);
      expect(olds).toContain(traitSeed);
    }
  });

  it('every player keeps their bot friends, codes and gifts; only the id changed', async () => {
    const h1 = (await db.doc('social/rk-h1').get()).data()!;
    expect(Object.keys(h1.friends).sort()).toEqual([map[A]!, 'rk-h2'].sort());
    expect(h1.friends[map[A]!]).toEqual({ since: NOW - 5 * 864e5 });
    expect(Object.keys(h1.requestsOut)).toEqual([map[B]!]);
    expect(h1.giftedToday).toEqual([map[A]!]);
    expect(h1.botGifts).toEqual({ [map[A]!]: 20442 });
    expect(h1.inbox[0]).toMatchObject({ id: `${map[A]}-20442`, from: map[A], amount: 200 });
    const eco = (await db.doc('economy/rk-h1').get()).data()!;
    expect(eco.recentBots).toEqual([map[A]!, map[C]!]);
    expect(eco.tickets[0].botId).toBe(map[B]);
    expect(Object.keys(eco.botLog)).toEqual([map[C]!]);
    expect((await db.doc('matches/b-ticket1').get()).data()).toMatchObject({ players: ['rk-h1', map[A]!], winner: map[A] });
    expect(Object.keys((await db.doc('matches/b-ticket1').get()).get('payouts')).sort()).toEqual(['rk-h1', map[A]!].sort());
    expect((await db.doc('invites/rk-i1').get()).get('from')).toBe(map[B]);
    // the human with no bot data is untouched
    expect((await db.doc('social/rk-h2').get()).data()).toEqual(JSON.parse(before['social/rk-h2']!));
    expect((await db.doc('economy/rk-h2').get()).data()).toEqual(JSON.parse(before['economy/rk-h2']!));
  });

  it('a bot keeps its code, board row and exact record; its derived behaviour is the same', async () => {
    const oldBot = JSON.parse(before[`bots/${A}`]!) as BotDoc;
    const newSnap = await db.doc(`bots/${map[A]}`).get();
    const { traitSeed, ...rest } = newSnap.data() as BotDoc;
    expect(traitSeed).toBe(A);
    expect(rest).toEqual(oldBot);
    expect(traitOf(map[A]!, newSnap.data() as BotDoc)).toBe(A);
    expect(friendliness(traitOf(map[A]!, newSnap.data() as BotDoc))).toBe(friendliness(A));
    // upgradeBotDoc leaves a stored, up-to-date bot alone
    expect(upgradeBotDoc(map[A]!, newSnap.data() as BotDoc, NOW)).toEqual(newSnap.data());
    // the friend code string is the same and now points at the new id
    const oldSocial = JSON.parse(before[`social/${A}`]!) as { code: string };
    expect((await db.doc(`social/${map[A]}`).get()).get('code')).toBe(oldSocial.code);
    expect((await db.doc(`codes/${oldSocial.code}`).get()).get('uid')).toBe(map[A]);
    // the board: the bot's row moved, nothing is left at the old id, the human's row is untouched
    expect((await db.doc(`leaderboards/${WEEK}/players/${map[A]}`).get()).get('coins')).toBe(500);
    expect((await db.doc(`leaderboards/${WEEK}/players/${A}`).get()).exists).toBe(false);
    expect((await db.doc(`leaderboards/${WEEK}/players/rk-h1`).get()).exists).toBe(true);
  });

  it('running apply again writes nothing', async () => {
    const quiet = async () => { const { 'config/bots': _pause, ...rest } = await dump(); return rest; }; // the pause flag is toggled by design
    const snapshot = await quiet();
    const r = await rekey(db, { apply: true, now: NOW, settleMs: 0, log: () => undefined });
    expect(r.written).toBe(0);
    expect(r.flipped).toBe(true);
    expect(await quiet()).toEqual(snapshot);
  });

  it('refuses to run when an old id sits in a collection nobody expected', async () => {
    await db.doc('stray/one').set({ note: `see ${LEGACY_BOT_IDS[1]}` });
    await expect(rekey(db, { apply: true, now: NOW, settleMs: 0, log: () => undefined })).rejects.toThrow(/were not expected/);
    expect(await botsPaused(db)).toBe(false); // refused before the jobs were paused
    await db.doc('stray/one').delete();
  });

  it('finalize deletes the old bot and social docs, after which no old id remains anywhere', async () => {
    const r = await rekey(db, { finalize: true, log: () => undefined });
    expect(r.written).toBe(120);
    const after = await dump();
    const stale = mentioning(after, olds, (p) => p === REKEY_DOC).filter((p) => {
      const d = JSON.parse(after[p]!) as Record<string, unknown>;
      const { traitSeed: _t, ...rest } = d;
      return olds.some((o) => p.includes(o) || JSON.stringify(rest).includes(o));
    });
    expect(stale).toEqual([]);
    expect((await db.doc(`bots/${A}`).get()).exists).toBe(false);
    expect((await db.doc(`social/${A}`).get()).exists).toBe(false);
    expect((await db.doc(`bots/${map[A]}`).get()).exists).toBe(true);
  });
});
