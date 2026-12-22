import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithCredential, type Auth } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { STARTING } from '../../phaser-game/src/economy/snapshot';
import { ECONOMY } from '../../phaser-game/src/config';
import { ADS } from '../../phaser-game/src/economy/ads';
import { accountHash } from '../../phaser-game/src/economy/purchases';

// Callable abuse against the real `eco` / `admin` / `adReward` functions on the emulators: signed-out
// and banned callers, malformed and hostile payloads, replayed tickets, the one-device-per-account
// lock, and parallel claims that must pay exactly once. Every case checks the wallet in Firestore
// (read with the admin SDK) did not move. Users are unique per run; nothing global is asserted.
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const admin = initAdmin({ projectId: 'demo-stick-archer' }, 'abuse-seed');
const aDb = adminDb(admin);
const aAuth = adminAuth(admin);
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

interface Player {
  app: FirebaseApp;
  auth: Auth;
  uid: string;
  /** Raw callable: rejects with the HttpsError, resolves with the data. */
  raw: (data: unknown) => Promise<{ result: any; state: any }>;
  adm: (action: string, args?: unknown) => Promise<any>;
  call: (action: string, args?: unknown, deviceId?: string) => Promise<{ result: any; state: any }>;
}
const apps: FirebaseApp[] = [];
async function mk(name: string, kind: 'anon' | 'none' | 'admin' | 'support' = 'anon'): Promise<Player> {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-abuse-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, `abuse-${name}-${RUN}`);
  apps.push(app);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  if (kind === 'anon') await signInAnonymously(auth);
  if (kind === 'admin' || kind === 'support') {
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `abuse-${kind}-${name}-${RUN}`, email: `abuse-${kind}-${name}-${RUN}@example.com`, email_verified: true })));
    await aAuth.setCustomUserClaims(auth.currentUser!.uid, kind === 'admin' ? { admin: true } : { adminRole: 'support' });
    await auth.currentUser!.getIdToken(true);
  }
  const eco = httpsCallable(fns, 'eco');
  const adm = httpsCallable(fns, 'admin');
  return {
    app,
    auth,
    uid: auth.currentUser?.uid ?? '',
    raw: async (data) => (await eco(data)).data as { result: any; state: any },
    adm: async (action, args) => (await adm({ action, args })).data,
    call: async (action, args, deviceId) => (await eco({ action, args, ...(deviceId ? { deviceId } : {}) })).data as { result: any; state: any },
  };
}

const wallet = async (uid: string) => {
  const s = await aDb.doc(`economy/${uid}`).get();
  return s.exists ? { coins: s.get('coins') as number, gems: s.get('gems') as number, wins: s.get('wins') as number, losses: s.get('losses') as number } : null;
};
const setWallet = (uid: string, patch: Record<string, unknown>) => aDb.doc(`economy/${uid}`).update(patch);
const codeOf = (e: unknown) => (e as { code?: string }).code ?? 'none';
/** Outcome of a call, as the kind of refusal (functions/<code>) or 'resolved:<ok>'. */
const outcome = async (p: Promise<{ result: any }>) => {
  try {
    const r = await p;
    return `resolved:${(r.result && typeof r.result === 'object' && 'ok' in r.result) ? String(r.result.ok) : 'n/a'}`;
  } catch (e) {
    return codeOf(e);
  }
};
const CLEAN_REFUSALS = ['functions/invalid-argument', 'functions/permission-denied', 'functions/unauthenticated', 'functions/failed-precondition', 'functions/not-found'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));


/** Fires n identical calls at once. Contention may make some fail (counted, never a payout); returns the tallies. */
async function race(n: number, fn: () => Promise<{ result: any }>) {
  const rs = await Promise.allSettled(Array.from({ length: n }, fn));
  const ok = rs.filter((r) => r.status === 'fulfilled' && r.value.result.ok === true).length;
  const errs = rs.filter((r) => r.status === 'rejected').map((r) => codeOf((r as PromiseRejectedResult).reason));
  if (errs.length) console.info(`[race] ${errs.length}/${n} calls errored (${[...new Set(errs)].join(',')}), ${ok} paid`);
  return { ok, errs, results: rs };
}

let a: Player;
let b: Player;
let none: Player;
let owner: Player;
let support: Player;

describe('callable abuse (emulator)', () => {
  beforeAll(async () => {
    a = await mk('a');
    b = await mk('b');
    none = await mk('none', 'none');
    owner = await mk('owner', 'admin');
    support = await mk('support', 'support');
    await a.call('load');
    await b.call('load');
  });
  afterAll(async () => {
    await Promise.all(apps.map((x) => deleteApp(x)));
  });

  describe('signed-out callers', () => {
    it('eco and admin refuse a client with no sign-in', async () => {
      for (const action of ['load', 'claimTimedChest', 'buyCoinPack', 'sendGift', 'startMatch']) {
        await expect(none.call(action, { kind: 'hourly', i: 0 })).rejects.toMatchObject({ code: 'functions/unauthenticated' });
      }
      await expect(none.adm('whoami')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
      await expect(none.adm('players.grant', { uid: a.uid, kind: 'coins', amount: 1000, reason: 'forged' })).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    });
    it('raw HTTP: no token, a garbage token and a wrong method are all refused', async () => {
      const url = (fn: string) => `http://127.0.0.1:5001/demo-stick-archer/asia-south1/${fn}`;
      const body = JSON.stringify({ data: { action: 'claimTimedChest', args: { kind: 'hourly' } } });
      const noAuth = await fetch(url('eco'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      expect(noAuth.status).toBe(401);
      const junk = await fetch(url('eco'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer not.a.token' }, body });
      expect([401, 403]).toContain(junk.status);
      const adminJunk = await fetch(url('admin'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer not.a.token' }, body: JSON.stringify({ data: { action: 'whoami' } }) });
      expect([401, 403]).toContain(adminJunk.status);
      const get = await fetch(url('eco'), { method: 'GET' });
      expect(get.status).toBeGreaterThanOrEqual(400);
    });
    it('the AdMob callback endpoint refuses unsigned, badly signed and non-GET requests and records nothing', async () => {
      const id = `forged-${RUN}`;
      const base = 'http://127.0.0.1:5001/demo-stick-archer/asia-south1/adReward';
      const post = await fetch(base, { method: 'POST' });
      expect(post.status).toBe(405);
      const noSig = await fetch(`${base}?custom_data=${id}&user_id=${await accountHash(a.uid)}&timestamp=${Date.now()}`);
      expect(noSig.status).toBe(403);
      const badSig = await fetch(`${base}?custom_data=${id}&user_id=${await accountHash(a.uid)}&timestamp=${Date.now()}&signature=AAAA&key_id=1`);
      expect([403, 500]).toContain(badSig.status); // 500 only if Google's key list cannot be fetched (no network)
      expect((await aDb.doc(`adEarned/${id}`).get()).exists).toBe(false);
    });
  });

  describe('banned callers', () => {
    it('a banned player is refused on every action and nothing changes; unbanning restores access', async () => {
      const p = await mk('banned');
      await p.call('load');
      const before = await wallet(p.uid);
      await aDb.doc(`bans/${p.uid}`).set({ reason: 'abuse test', at: Date.now(), by: 'test' });
      try {
        for (const [action, args] of [['load'], ['claimTimedChest', { kind: 'hourly' }], ['buyCoinPack', { i: 0 }], ['social'], ['sendGift', { uid: b.uid }], ['claimDevice'], ['startMatch', { mode: 'bot' }], ['profile', { uid: b.uid }], ['transferOut']] as [string, unknown?][]) {
          await expect(p.call(action, args, 'dev-x')).rejects.toMatchObject({ code: 'functions/permission-denied' });
        }
        expect(await wallet(p.uid)).toEqual(before);
      } finally {
        await aDb.doc(`bans/${p.uid}`).delete();
      }
      expect((await p.call('claimTimedChest', { kind: 'hourly' })).result.ok).toBe(true);
    });
    it('a ban is stored by uid: a banned player cannot dodge it by moving the account (transferIn/transferOut)', async () => {
      const p = await mk('banned2');
      await p.call('load');
      await aDb.doc(`bans/${p.uid}`).set({ reason: 'abuse test', at: Date.now(), by: 'test' });
      try {
        await expect(p.call('transferOut')).rejects.toMatchObject({ code: 'functions/permission-denied' });
        await expect(p.call('transferIn', { ticket: 'whatever' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
      } finally {
        await aDb.doc(`bans/${p.uid}`).delete();
      }
    });
  });

  describe('malformed and hostile payloads (eco)', () => {
    const huge = 'x'.repeat(200_000);
    const polluted = (s: string) => JSON.parse(s);
    const cases: [string, unknown][] = [
      ['null payload', null],
      ['undefined payload', undefined],
      ['string payload', 'claimTimedChest'],
      ['number payload', 42],
      ['array payload', ['claimTimedChest']],
      ['numeric action', { action: 123 }],
      ['null action', { action: null }],
      ['empty action', { action: '' }],
      ['unknown action', { action: 'giveMeCoins', args: { coins: 1e9 } }],
      ['__proto__ action', { action: '__proto__' }],
      ['constructor action', { action: 'constructor' }],
      ['toString action', { action: 'toString' }],
      ['hasOwnProperty action', { action: 'hasOwnProperty' }],
      ['huge action name', { action: huge }],
      ['args is a string', { action: 'claimTimedChest', args: 'hourly' }],
      ['args is an array', { action: 'startChest', args: [0] }],
      ['kind __proto__', polluted('{"action":"claimTimedChest","args":{"kind":"__proto__"}}')],
      ['kind object', { action: 'claimTimedChest', args: { kind: { $ne: 1 } } }],
      ['negative slot', { action: 'openChest', args: { i: -1 } }],
      ['float slot', { action: 'openChest', args: { i: 0.5 } }],
      ['NaN slot (serialises to null)', { action: 'openChest', args: { i: NaN } }],
      ['Infinity slot', { action: 'startChest', args: { i: Infinity } }],
      ['1e308 slot', { action: 'startChest', args: { i: 1e308 } }],
      ['string slot', { action: 'startChest', args: { i: '0' } }],
      ['__proto__ slot', polluted('{"action":"startChest","args":{"i":"__proto__"}}')],
      ['negative pack', { action: 'buyCoinPack', args: { i: -1 } }],
      ['pack out of range', { action: 'buyCoinPack', args: { i: 99 } }],
      ['pack 1e21', { action: 'buyCoinPack', args: { i: 1e21 } }],
      ['pack __proto__', polluted('{"action":"buyCoinPack","args":{"i":"__proto__"}}')],
      ['archer __proto__', polluted('{"action":"upgrade","args":{"id":"__proto__"}}')],
      ['archer constructor', { action: 'unlock', args: { id: 'constructor', route: 'coins' } }],
      ['unlock bad route', { action: 'unlock', args: { id: 'adventurer', route: 'free' } }],
      ['huge challenge id', { action: 'claimChallenge', args: { id: huge } }],
      ['huge achievement id', { action: 'claimAchievement', args: { id: huge } }],
      ['proto-polluting args', polluted('{"action":"upgrade","args":{"__proto__":{"id":"phoenix","coins":1000000000},"constructor":{"prototype":{"coins":1000000000,"admin":true}}}}')],
      ['proto-polluting top level', polluted('{"__proto__":{"action":"load","coins":1000000000},"action":"selectTour","args":{"i":0}}')],
      ['reportMatch won as string', { action: 'reportMatch', args: { mode: 'bot', won: 'yes', matchId: 'm', scores: [5, 0] } }],
      ['reportMatch giant scores', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: 'm', scores: [1e12, -5], headshots: 1e12, birds: -1 } }],
      ['reportMatch three scores', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: 'm', scores: [1, 2, 3] } }],
      ['reportMatch mode __proto__', polluted('{"action":"reportMatch","args":{"mode":"__proto__","won":true,"matchId":"m","scores":[5,0]}}')],
      ['reportMatch huge matchId', { action: 'reportMatch', args: { mode: 'bot', won: true, matchId: huge, scores: [5, 0] } }],
      ['reportMatches not an array', { action: 'reportMatches', args: { events: 'many' } }],
      ['reportMatches 1000 events', { action: 'reportMatches', args: { events: Array.from({ length: 1000 }, () => ({ mode: 'bot', won: true, matchId: 'x', scores: [5, 0] })) } }],
      ['startMatch self opponent', { action: 'startMatch', args: { mode: 'online', matchId: 'm1', opponentUid: 'SELF' } }],
      ['startMatch bad mode', { action: 'startMatch', args: { mode: 'god' } }],
      ['startMatch unfriended friendBot', { action: 'startMatch', args: { mode: 'bot', friendBot: 'bot-1' } }],
      ['startMatch huge integrity', { action: 'startMatch', args: { mode: 'bot', integrity: huge } }],
      ['redeemPurchase bad product', { action: 'redeemPurchase', args: { productId: '__proto__', token: 'x' } }],
      ['redeemPurchase huge token', { action: 'redeemPurchase', args: { productId: 'coins_5000', token: huge } }],
      ['redeemPurchase forged token', { action: 'redeemPurchase', args: { productId: 'gems_1000', token: 'forged-token' } }],
      ['grantAdReward bad placement', { action: 'grantAdReward', args: { placement: '__proto__', ticketId: 't' } }],
      ['grantAdReward huge ticket', { action: 'grantAdReward', args: { placement: 'ladder', ticketId: huge } }],
      ['grantAdReward invented ticket', { action: 'grantAdReward', args: { placement: 'ladder', ticketId: 'invented' } }],
      ['claimLeaguePrize week NaN', { action: 'claimLeaguePrize', args: { week: NaN } }],
      ['claimLeaguePrize week 1e9', { action: 'claimLeaguePrize', args: { week: 1e9 } }],
      ['claimLeaguePrize week negative', { action: 'claimLeaguePrize', args: { week: -1 } }],
      ['claimDevice huge id', { action: 'claimDevice', deviceId: huge }],
      ['claimDevice object id', { action: 'claimDevice', deviceId: { a: 1 } }],
      ['transferIn object ticket', { action: 'transferIn', args: { ticket: { a: 1 } } }],
      ['profile path traversal', { action: 'profile', args: { uid: 'economy/someone' } }],
      ['profile object uid', { action: 'profile', args: { uid: { a: 1 } } }],
      ['friendRequest bad code', { action: 'friendRequest', args: { code: huge } }],
      ['friendRequest slash uid', { action: 'friendRequest', args: { uid: 'social/x' } }],
      ['sendGift huge uid', { action: 'sendGift', args: { uid: huge } }],
      ['sendGift numeric uid', { action: 'sendGift', args: { uid: 12345 } }],
      ['sendGift to nobody', { action: 'sendGift', args: { uid: `ghost-${RUN}` } }],
      ['respondInvite slash id', { action: 'respondInvite', args: { id: 'a/b', accept: true } }],
    ];
    it.each(cases)('%s: refused or inert, never an internal error, wallet unchanged', async (_name, data) => {
      const before = await wallet(a.uid);
      const payload = JSON.parse(JSON.stringify(data === undefined ? null : data, (_k, v) => (v === 'SELF' ? a.uid : v)) ?? 'null');
      // JSON.stringify drops NaN/Infinity to null exactly like the wire format; re-parse keeps own "__proto__" keys.
      const res = await outcome(a.raw(_name.startsWith('proto-polluting') || _name.includes('__proto__') ? data : payload));
      expect(res).not.toBe('functions/internal');
      expect(res).not.toBe('functions/unknown');
      expect(res.startsWith('resolved:') || CLEAN_REFUSALS.includes(res)).toBe(true);
      expect(await wallet(a.uid)).toEqual(before);
    });
    it('after all that, the server did not get prototype-polluted: a brand new player gets exactly the starting wallet', async () => {
      const fresh = await mk('fresh-after-pollution');
      const r = await fresh.call('load');
      expect(r.state).toMatchObject({ coins: STARTING.coins, gems: STARTING.gems, level: 1 });
      expect(({} as Record<string, unknown>).coins).toBeUndefined();
      expect(({} as Record<string, unknown>).admin).toBeUndefined();
      await expect(fresh.adm('whoami')).rejects.toMatchObject({ code: 'functions/permission-denied' });
    });
    it('a huge (9 MB) payload is rejected before it can do anything', async () => {
      const before = await wallet(a.uid);
      const res = await outcome(a.raw({ action: 'claimChallenge', args: { id: 'x'.repeat(9_000_000) } }));
      expect(res).not.toBe('resolved:true');
      expect(await wallet(a.uid)).toEqual(before);
    }, 30_000);
  });

  describe('KNOWN BUGS found by this suite (documented as it.fails: they flip to failing once fixed, then drop the .fails)', () => {
    // LOW: a hostile `action` object whose toString is not callable makes `String(req.action)` throw inside
    // runAction (protocol.ts, default branch), so the caller gets functions/internal instead of invalid-argument.
    // No state change, only an unhandled 500 + error log noise.
    it.fails('an action that is an object gets invalid-argument, not internal', async () => {
      await expect(a.raw({ action: { toString: 'x' } })).rejects.toMatchObject({ code: 'functions/invalid-argument' });
    });
    // LOW: transferIn builds db.doc(`transfers/${ticket}`) from the raw string, so a ticket containing '/' or '..'
    // throws an invalid-path error inside the transaction -> functions/internal (and ~6 s of retries) instead of invalid-argument.
    it.fails('a transferIn ticket with a path separator gets invalid-argument, not internal', async () => {
      await expect(a.call('transferIn', { ticket: '../economy/x' })).rejects.toMatchObject({ code: 'functions/invalid-argument' });
    });
  });

  describe('the admin callable under abuse', () => {
    it('a non-admin (anonymous, or Google without the claim) cannot reach any admin action, known or not', async () => {
      for (const action of ['whoami', 'players.grant', 'players.ban', 'config.set', 'audit.list', 'players.find', 'nope', '__proto__', 'constructor', 'hasOwnProperty', '']) {
        await expect(a.adm(action, { uid: b.uid, kind: 'coins', amount: 5000, reason: 'forged grant' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
      }
      await expect(a.adm(undefined as unknown as string)).rejects.toMatchObject({ code: 'functions/permission-denied' });
    });
    it('a player cannot grant themselves coins, flip config or read the audit log through the admin function', async () => {
      const before = await wallet(a.uid);
      await expect(a.adm('players.grant', { uid: a.uid, kind: 'coins', amount: 100_000, reason: 'self-serve' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
      await expect(a.adm('config.set', { doc: 'ads', value: { live: true, testUids: [], testDevices: [] }, reason: 'go live' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
      await expect(a.adm('audit.list')).rejects.toMatchObject({ code: 'functions/permission-denied' });
      expect(await wallet(a.uid)).toEqual(before);
    });
    it('the support role cannot use owner-only actions (ban, config, reset device, rollup, rescan)', async () => {
      const before = await wallet(b.uid);
      for (const [action, args] of [
        ['players.ban', { uid: b.uid, reason: 'support tries a ban' }],
        ['players.unban', { uid: b.uid, reason: 'support tries unban' }],
        ['players.resetDevice', { uid: b.uid, reason: 'support tries' }],
        ['config.set', { doc: 'features', value: {}, reason: 'support tries' }],
        ['stats.rollup', { day: '2020-01-01', reason: 'support tries' }],
        ['catalog.rescan', { reason: 'support tries' }],
      ] as [string, unknown][]) {
        await expect(support.adm(action, args)).rejects.toMatchObject({ code: 'functions/permission-denied' });
      }
      expect((await aDb.doc(`bans/${b.uid}`).get()).exists).toBe(false);
      expect(await wallet(b.uid)).toEqual(before);
    });
    it('an admin with malformed grants gets invalid-argument and the wallet does not move', async () => {
      const before = await wallet(b.uid);
      const bad: unknown[] = [
        { uid: b.uid, kind: 'coins', amount: null, reason: 'null amount (what NaN becomes on the wire)' },
        { uid: b.uid, kind: 'coins', amount: 1.5, reason: 'float amount' },
        { uid: b.uid, kind: 'coins', amount: '1000', reason: 'string amount' },
        { uid: b.uid, kind: 'coins', amount: 0, reason: 'zero amount' },
        { uid: b.uid, kind: 'coins', amount: 1e12, reason: 'giant amount' },
        { uid: b.uid, kind: 'gems', amount: 501, reason: 'over per-action cap' },
        { uid: b.uid, kind: '__proto__', amount: 5, reason: 'proto kind' },
        { uid: b.uid, kind: 'level', amount: 5, reason: 'wrong kind' },
        { uid: '', kind: 'coins', amount: 5, reason: 'empty uid' },
        { uid: 'economy/' + b.uid, kind: 'coins', amount: 5, reason: 'slash uid' },
        { uid: 'x'.repeat(500), kind: 'coins', amount: 5, reason: 'long uid' },
        { uid: { $ne: 1 }, kind: 'coins', amount: 5, reason: 'object uid' },
        { uid: b.uid, kind: 'coins', amount: 5, reason: 'x' },
        { uid: b.uid, kind: 'coins', amount: 5, reason: 'y'.repeat(5000) },
        { uid: b.uid, kind: 'coins', amount: 5 },
        null,
        'string args',
        [1, 2],
      ];
      for (const args of bad) {
        await expect(owner.adm('players.grant', args)).rejects.toMatchObject({ code: 'functions/invalid-argument' });
      }
      await expect(owner.adm('__proto__')).rejects.toMatchObject({ code: 'functions/invalid-argument' });
      await expect(owner.adm('constructor')).rejects.toMatchObject({ code: 'functions/invalid-argument' });
      expect(await wallet(b.uid)).toEqual(before);
    });
    it('an admin cannot ban themselves, and cannot grant to an unsaved account', async () => {
      const r = await owner.adm('players.ban', { uid: owner.uid, reason: 'self-ban test' });
      expect(r).toMatchObject({ ok: false });
      expect((await aDb.doc(`bans/${owner.uid}`).get()).exists).toBe(false);
      const ghost = await owner.adm('players.grant', { uid: `ghost-${RUN}`, kind: 'coins', amount: 10, reason: 'no such player' });
      expect(ghost).toMatchObject({ ok: false });
      expect((await aDb.doc(`economy/ghost-${RUN}`).get()).exists).toBe(false);
    });
    it('20 parallel admin grants of 100,000 coins: the daily cap (500,000) lets exactly 5 through', async () => {
      const p = await mk('capped');
      await p.call('load');
      const before = (await wallet(p.uid))!.coins;
      const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => owner.adm('players.grant', { uid: p.uid, kind: 'coins', amount: 100_000, reason: `race ${i}` })));
      const ok = results.filter((r) => r.status === 'fulfilled' && (r.value as { ok?: boolean }).ok === true).length;
      const crashed = results.filter((r) => r.status === 'rejected').map((r) => codeOf((r as PromiseRejectedResult).reason));
      if (crashed.length) console.info(`[race] ${crashed.length}/20 admin grants errored (${[...new Set(crashed)].join(',')}) under contention; ${ok} applied`);
      expect(ok).toBeLessThanOrEqual(5); // the cap is never exceeded, however the calls interleave
      expect((await wallet(p.uid))!.coins).toBe(before + ok * 100_000);
      expect(ok).toBeGreaterThanOrEqual(1);
    }, 40_000);
  });

  describe('parallel claims pay exactly once', () => {
    it('20 simultaneous hourly claims on a brand-new account (no economy doc yet): one pays', async () => {
      const p = await mk('race-hourly-new');
      const { ok } = await race(20, () => p.call('claimTimedChest', { kind: 'hourly' }));
      expect(ok).toBeLessThanOrEqual(1);
      const gain = ((await wallet(p.uid))?.coins ?? STARTING.coins) - STARTING.coins;
      expect(gain === 0 || gain === ECONOMY.hourlyCoins).toBe(true);
      if (ok === 1) expect(gain).toBe(ECONOMY.hourlyCoins);
      // A later, single claim settles it: paid exactly once overall.
      await p.call('claimTimedChest', { kind: 'hourly' });
      expect((await wallet(p.uid))!.coins).toBe(STARTING.coins + ECONOMY.hourlyCoins);
    }, 40_000);

    it('20 simultaneous hourly claims on a loaded account: one pays', async () => {
      const p = await mk('race-hourly');
      await p.call('load');
      const { ok } = await race(20, () => p.call('claimTimedChest', { kind: 'hourly' }));
      expect(ok).toBeLessThanOrEqual(1);
      await p.call('claimTimedChest', { kind: 'hourly' });
      expect((await wallet(p.uid))!.coins).toBe(STARTING.coins + ECONOMY.hourlyCoins);
    }, 40_000);

    it('20 simultaneous purchases of the once-a-day coin bundle: one sale, one charge', async () => {
      const p = await mk('race-bundle');
      await p.call('load');
      await setWallet(p.uid, { gems: 1000 });
      const { ok } = await race(20, () => p.call('buyCoinBundle'));
      expect(ok).toBeLessThanOrEqual(1);
      await p.call('buyCoinBundle'); // sold out if a racer got it, bought now otherwise
      expect(await wallet(p.uid)).toMatchObject({ coins: STARTING.coins + 5000, gems: 900 });
    }, 40_000);

    it('20 simultaneous unlimited coin-pack purchases: no lost updates (gems and coins agree with the successes)', async () => {
      const p = await mk('race-pack');
      await p.call('load');
      await setWallet(p.uid, { gems: 5000 });
      const { ok } = await race(20, () => p.call('buyCoinPack', { i: 0 }));
      expect(ok).toBeGreaterThanOrEqual(1);
      expect(await wallet(p.uid)).toMatchObject({ coins: STARTING.coins + 5000 * ok, gems: 5000 - 100 * ok });
    }, 40_000);

    it('20 simultaneous grants of one confirmed ad ticket: paid once, ticket consumed', async () => {
      const p = await mk('race-ad');
      await p.call('load');
      const t = await p.call('requestAdTicket', { placement: 'ladder', ref: '1' });
      expect(t.result.ok).toBe(true);
      const ticketId = t.result.ticketId as string;
      await aDb.doc(`adEarned/${ticketId}`).set({ accountHash: await accountHash(p.uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
      const before = (await wallet(p.uid))!.coins;
      const { ok } = await race(20, () => p.call('grantAdReward', { placement: 'ladder', ticketId }));
      expect(ok).toBe(1);
      expect((await wallet(p.uid))!.coins).toBe(before + ADS.ladderCoins[0]);
      expect((await aDb.doc(`adEarned/${ticketId}`).get()).exists).toBe(false);
    }, 40_000);

    it('a replayed ad ticket, an unconfirmed one, an expired confirmation and another account\'s ticket all pay nothing', async () => {
      const p = await mk('ad-replay');
      await p.call('load');
      const before = await wallet(p.uid);
      const t = await p.call('requestAdTicket', { placement: 'ladder', ref: '1' });
      const id = t.result.ticketId as string;
      // Not confirmed.
      expect((await p.call('grantAdReward', { placement: 'ladder', ticketId: id })).result).toMatchObject({ ok: false, pending: true });
      // Confirmed for someone else.
      await aDb.doc(`adEarned/${id}`).set({ accountHash: await accountHash(b.uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
      expect((await p.call('grantAdReward', { placement: 'ladder', ticketId: id })).result).toMatchObject({ ok: false, pending: true });
      // Confirmed for me but already expired.
      await aDb.doc(`adEarned/${id}`).set({ accountHash: await accountHash(p.uid), earnedAt: 1, expireAt: Date.now() - 1000 });
      expect((await p.call('grantAdReward', { placement: 'ladder', ticketId: id })).result).toMatchObject({ ok: false, pending: true });
      // A confirmation for a ticket this account never opened (made-up id).
      const made = `made-${RUN}`;
      await aDb.doc(`adEarned/${made}`).set({ accountHash: await accountHash(p.uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
      const forged = await p.call('grantAdReward', { placement: 'ladder', ticketId: made });
      expect(forged.result.ok).toBe(false);
      // A ticket used for a different placement than it was opened for.
      await aDb.doc(`adEarned/${id}`).set({ accountHash: await accountHash(p.uid), earnedAt: Date.now(), expireAt: Date.now() + 60_000 });
      const wrong = await p.call('grantAdReward', { placement: 'double', ticketId: id });
      expect(wrong.result.ok).toBe(false);
      expect(await wallet(p.uid)).toEqual(before);
      // ...and the one legitimate grant still works once, then never again.
      const good = await p.call('grantAdReward', { placement: 'ladder', ticketId: id });
      expect(good.result.ok).toBe(true);
      const again = await p.call('grantAdReward', { placement: 'ladder', ticketId: id });
      expect(again.result.ok).toBe(false);
      expect((await wallet(p.uid))!.coins).toBe(before!.coins + ADS.ladderCoins[0]);
    }, 40_000);

    it('a replayed match ticket pays once even when reported 10 times in parallel', async () => {
      const p = await mk('race-ticket');
      await p.call('load');
      const ticket = (await p.call('startMatch', { mode: 'bot' })).result.matchId as string;
      await sleep(21_000); // the minimum match time
      const before = (await wallet(p.uid))!.coins;
      const ev = { mode: 'bot', won: true, matchId: ticket, scores: [5, 0], headshots: 0, birds: 0 };
      const results = await Promise.allSettled(Array.from({ length: 10 }, () => p.call('reportMatch', ev)));
      const paid = results.filter((r) => r.status === 'fulfilled' && (r.value.result.coins ?? 0) > 0);
      expect(paid.length).toBe(1);
      const gained = (paid[0] as PromiseFulfilledResult<{ result: { coins: number } }>).value.result.coins;
      const after = await wallet(p.uid);
      expect(after!.coins).toBe(before + gained);
      expect(after!.wins).toBe(1); // counted once
      // A later replay is still worth nothing.
      expect((await p.call('reportMatch', ev)).result.coins).toBe(0);
      expect((await wallet(p.uid))!.coins).toBe(before + gained);
    }, 60_000);

    it("another player's match ticket cannot be reported for a payout", async () => {
      const victim = await mk('ticket-victim');
      const thief = await mk('ticket-thief');
      await victim.call('load');
      await thief.call('load');
      const ticket = (await victim.call('startMatch', { mode: 'bot' })).result.matchId as string;
      const before = await wallet(thief.uid);
      const r = await thief.call('reportMatch', { mode: 'bot', won: true, matchId: ticket, scores: [5, 0], headshots: 0, birds: 0 });
      expect(r.result.coins ?? 0).toBe(0);
      expect((await wallet(thief.uid))!.coins).toBe(before!.coins);
    });
  });

  describe('one device per account', () => {
    it('after a device claims the account, other device ids (or none) are refused everywhere and nothing moves', async () => {
      const p = await mk('dev');
      await p.call('load');
      const claimed = await p.call('claimDevice', undefined, 'dev-1');
      expect(claimed.result.ok).toBe(true);
      const before = await wallet(p.uid);
      for (const [action, args] of [['claimTimedChest', { kind: 'hourly' }], ['buyCoinPack', { i: 0 }], ['startMatch', { mode: 'bot' }], ['sendGift', { uid: b.uid }], ['friendRequest', { uid: b.uid }], ['social']] as [string, unknown?][]) {
        for (const device of ['dev-2', undefined]) {
          const r = await p.call(action, args, device);
          expect(r.result, `${action} from device ${device}`).toMatchObject({ ok: false, otherDevice: true });
        }
      }
      expect(await wallet(p.uid)).toEqual(before);
      // The real device still works.
      expect((await p.call('claimTimedChest', { kind: 'hourly' }, 'dev-1')).result.ok).toBe(true);
    });
    it("a stale device's match report is only an abandon: no coins, no win", async () => {
      const p = await mk('dev-report');
      await p.call('load');
      await p.call('claimDevice', undefined, 'dev-1');
      const ticket = (await p.call('startMatch', { mode: 'bot' }, 'dev-1')).result.matchId as string;
      const before = await wallet(p.uid);
      const r = await p.call('reportMatch', { mode: 'bot', won: true, matchId: ticket, scores: [5, 0], headshots: 0, birds: 0 }, 'stolen-device');
      expect(r.result.coins ?? 0).toBe(0);
      const after = await wallet(p.uid);
      expect(after!.coins).toBe(before!.coins);
      expect(after!.wins).toBe(before!.wins);
    });
    it("using another player's device id does not unlock their account, and cannot be used to claim it", async () => {
      const victim = await mk('dev-victim');
      const other = await mk('dev-other');
      await victim.call('load');
      await victim.call('claimDevice', undefined, 'victim-device');
      await other.call('load');
      const before = await wallet(victim.uid);
      // The other player presents the victim's device id: it only affects their own account.
      await other.call('claimDevice', undefined, 'victim-device');
      expect((await aDb.doc(`economy/${victim.uid}`).get()).get('device')).toBe('victim-device');
      expect((await aDb.doc(`devices/${victim.uid}`).get()).get('device')).toBe('victim-device');
      expect(await wallet(victim.uid)).toEqual(before);
      // They cannot act on the victim's account at all (calls are always for the caller's own uid).
      const r = await other.call('profile', { uid: victim.uid }, 'victim-device');
      expect(r.state.coins).not.toBe(undefined);
      const mine = await wallet(other.uid);
      await other.call('sendGift', { uid: victim.uid }, 'victim-device'); // not friends: refused
      expect(await wallet(victim.uid)).toEqual(before);
      expect((await wallet(other.uid))!.coins).toBe(mine!.coins);
    });
    it('claimDevice requires a plain string id', async () => {
      const p = await mk('dev-bad');
      await p.call('load');
      for (const id of ['', 'x'.repeat(65)]) {
        await expect(p.call('claimDevice', undefined, id || undefined)).rejects.toMatchObject({ code: 'functions/invalid-argument' });
        if (id) expect((await aDb.doc(`economy/${p.uid}`).get()).get('device')).toBeUndefined();
      }
    });
  });

  describe('social callables under abuse', () => {
    it('friend requests and gifts to yourself, strangers, bots by guess or nonsense are inert', async () => {
      const p = await mk('social');
      await p.call('load');
      const before = await wallet(p.uid);
      for (const [action, args] of [
        ['friendRequest', { uid: p.uid }],
        ['friendRequest', { code: 'ZZZZZZ' }],
        ['sendGift', { uid: p.uid }],
        ['sendGift', { uid: b.uid }], // not friends
        ['respondFriend', { uid: b.uid, accept: true }], // nothing pending
        ['respondInvite', { id: 'nope', accept: true }],
        ['cancelInvite', { id: 'nope' }],
        ['invite', { uid: b.uid }], // not friends
      ] as [string, unknown][]) {
        const r = await p.call(action, args).catch((e) => ({ result: { ok: false, err: codeOf(e) } }));
        expect(r.result.ok, `${action} ${JSON.stringify(args)}`).toBe(false);
      }
      expect(await wallet(p.uid)).toEqual(before);
    });
    it('gifts cannot be minted: parallel gift sends and parallel claims move only what was actually sent', async () => {
      const s = await mk('gift-sender');
      const r = await mk('gift-receiver');
      await s.call('load');
      await r.call('load');
      const code = (await r.call('social')).result.social.code as string;
      const req = await s.call('friendRequest', { code });
      expect(req.result.ok).toBe(true);
      expect((await r.call('respondFriend', { uid: s.uid, accept: true })).result.ok).toBe(true);
      const raced = await race(20, () => s.call('sendGift', { uid: r.uid }));
      let sent = raced.ok;
      if (sent === 0) sent += (await s.call('sendGift', { uid: r.uid })).result.ok ? 1 : 0; // contention ate them all
      expect(sent).toBeGreaterThanOrEqual(1);
      expect(sent).toBeLessThan(20); // per-day limit per friend
      const before = (await wallet(r.uid))!.coins;
      await race(20, () => r.call('claimGifts'));
      const got = (await wallet(r.uid))!.coins - before;
      expect(got).toBeLessThanOrEqual(sent * 100); // SOCIAL.giftCoins
      // Nothing left to claim.
      expect((await r.call('claimGifts')).result.coins).toBe(0);
    }, 60_000);
  });
});
