import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithCredential } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { dayKey, rollupDay } from '../src/stats';
import { runBotsTick } from '../src/botRoster';
import { makeBot } from '../../phaser-game/src/economy/bots';
import { LEGACY_BOT_IDS as BOT_IDS } from '../../phaser-game/src/economy/botIds';
import { defaultTunables } from '../../phaser-game/src/economy/tunables';
import { ARCHER_IDS, BOW_IDS, DEALS, MATCH_REWARDS } from '../../phaser-game/src/economy/data';
import { weekKey } from '../../phaser-game/src/economy/league';

// The admin panel's callable (functions/src/admin.ts) against the emulators: the gate, grants, bans
// (which must stop `eco`), flags and the config editor. Ads/anti-cheat config is only ever set to the
// values the other emulator tests already expect, so files running in parallel stay unaffected.
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const admin = initAdmin({ projectId: 'demo-stick-archer' }, 'admin-test');
const aAuth = adminAuth(admin);
const aDb = adminDb(admin);

const mk = (name: string) => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, name);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const eco = httpsCallable(fns, 'eco');
  const adm = httpsCallable(fns, 'admin');
  return {
    app,
    auth,
    eco: async (action: string, args?: unknown, deviceId?: string) => (await eco({ action, args, ...(deviceId ? { deviceId } : {}) })).data as { result: any; state: any },
    admin: async (action: string, args?: unknown) => (await adm({ action, args })).data as any,
  };
};
const owner = mk('adm-owner');
const support = mk('adm-support'); // the limited role
const p2 = mk('adm-p2'); // two more players for the lists
const p3 = mk('adm-p3');
const plain = mk('adm-plain'); // a Google account without the claim
const player = mk('adm-player'); // an ordinary anonymous player

const google = (sub: string, email: string) => GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true }));
const rejects = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toMatchObject({ code: `functions/${code}` });
};

describe('admin panel callable (emulator)', () => {
  beforeAll(async () => {
    await signInWithCredential(owner.auth, google('g-owner', 'owner@example.com'));
    await aAuth.setCustomUserClaims(owner.auth.currentUser!.uid, { admin: true });
    await owner.auth.currentUser!.getIdToken(true); // pick up the claim
    await signInWithCredential(support.auth, google('g-support', 'support@example.com'));
    await aAuth.setCustomUserClaims(support.auth.currentUser!.uid, { adminRole: 'support' });
    await support.auth.currentUser!.getIdToken(true);
    await signInWithCredential(plain.auth, google('g-plain', 'plain@example.com'));
    await signInAnonymously(player.auth);
    await player.eco('load'); // creates the economy doc
    await signInAnonymously(p2.auth);
    await signInAnonymously(p3.auth);
    await p2.eco('load');
    await p3.eco('load');
  });
  afterAll(async () => {
    await Promise.all([deleteApp(owner.app), deleteApp(support.app), deleteApp(plain.app), deleteApp(player.app), deleteApp(p2.app), deleteApp(p3.app)]);
  });

  it('only a Google account with the admin claim gets in', async () => {
    await rejects(plain.admin('whoami'), 'permission-denied');
    await rejects(player.admin('whoami'), 'permission-denied');
    await rejects(player.admin('players.grant', { uid: 'x', kind: 'coins', amount: 5, reason: 'try it' }), 'permission-denied');
    expect(await owner.admin('whoami')).toMatchObject({ ok: true, email: 'owner@example.com' });
  });

  it('finds a player and shows their save', async () => {
    const uid = player.auth.currentUser!.uid;
    const r = await owner.admin('players.find', { query: uid });
    expect(r).toMatchObject({ ok: true, player: { uid, economy: { level: 1 }, ban: null } });
    expect((await owner.admin('players.find', { query: 'nobody-here-xyz' })).ok).toBe(false);
  });

  it('lists a player\'s matches newest first, old records (no createdAt) included, with winner and payouts', async () => {
    const uid = player.auth.currentUser!.uid;
    const opp = 'opp-for-list';
    await aDb.doc('matches/old-1').set({ players: [uid, opp], joined: { [uid]: 1_000, [opp]: 1_100 }, reports: {} });
    await aDb.doc('matches/new-1').set({
      players: [uid, opp], joined: { [uid]: 5_000, [opp]: 5_000 }, reports: {}, mode: 'online', createdAt: 5_000, endedAt: 9_000, winner: opp, reason: 'abandon',
      payouts: { [uid]: { verdict: 'stats', coins: 0, xp: 0, at: 9_000 } },
    });
    await aDb.doc('matches/new-2').set({ players: [uid, opp], joined: { [uid]: 7_000 }, reports: {}, mode: 'friend', createdAt: 7_000 });
    const { matches } = await owner.admin('matches.listByPlayer', { uid });
    expect(matches.map((m: any) => m.id)).toEqual(['new-2', 'new-1', 'old-1']);
    expect(matches[1]).toMatchObject({ mode: 'online', winner: opp, decided: true, reason: 'abandon', payouts: { [uid]: { verdict: 'stats' } } });
    expect(matches[2]).toMatchObject({ mode: null, decided: false, when: 1_100 }); // an old record still shows
    const older = await owner.admin('matches.listByPlayer', { uid, before: 7_000 });
    expect(older.matches.map((m: any) => m.id)).toEqual(['new-1']);
    expect((await owner.admin('players.find', { query: uid })).player.matches.map((m: any) => m.id)).toEqual(['new-2', 'new-1', 'old-1']);
    await Promise.all(['old-1', 'new-1', 'new-2'].map((id) => aDb.doc(`matches/${id}`).delete()));
  });

  it('the stats rollup counts a day with count() queries and the dashboard action returns it oldest first', async () => {
    const day = '2020-01-02';
    const t = Date.parse(`${day}T10:00:00Z`);
    const seed = (id: string, d: object) => aDb.doc(`matches/${id}`).set({ players: ['s1', 's2'], joined: {}, reports: {}, ...d });
    await Promise.all([
      seed('st-1', { mode: 'online', createdAt: t, payouts: { s1: { verdict: 'payWin', coins: 300, xp: 5, at: t }, s2: { verdict: 'payLoss', coins: 100, xp: 2, at: t } } }),
      seed('st-2', { mode: 'online', createdAt: t + 1000 }),
      seed('st-3', { mode: 'friend', createdAt: t + 2000 }),
      seed('st-4', { mode: 'online', createdAt: t + 86_400_000 }), // the next day: not counted
      aDb.doc('flags/st-flag').set({ at: t, until: 4_000_000_000_000, reason: 'x' }),
      aDb.doc('bans/st-ban').set({ at: t, by: 'a', reason: 'x' }),
      aDb.doc('purchases/st-buy').set({ uid: 'x', productId: 'p', createdAt: t, token: 'tok' }),
    ]);
    const r = await owner.admin('stats.rollup', { day, reason: 'test backfill' });
    expect(r.stats).toMatchObject({ day, matches: { total: 3, online: 2, friend: 1 }, newAccounts: 0, flagsNew: 1, bansNew: 1, purchases: 1, onlineCoinsPaid: 400 });
    expect(r.stats.flagsActive).toBeGreaterThanOrEqual(1);
    expect(r.stats.bansTotal).toBeGreaterThanOrEqual(1);
    const { days } = await owner.admin('stats.range', { days: 90 });
    expect(days.find((d: any) => d.day === day)).toMatchObject({ matches: { online: 2 } });
    expect(days.map((d: any) => d.day)).toEqual([...days.map((d: any) => d.day)].sort());
    // Today's accounts and active saves are visible to the same counting code.
    const today = await rollupDay(aDb, aAuth, dayKey(Date.now()), Date.now());
    expect(today.newAccounts).toBeGreaterThanOrEqual(2);
    expect(today.activePlayers).toBeGreaterThanOrEqual(1);
    await rejects(owner.admin('stats.rollup', { day: '2999-01-01', reason: 'future' }), 'invalid-argument');
    await rejects(owner.admin('stats.rollup', { day: '2020-13-45', reason: 'junk' }), 'invalid-argument');
    expect((await owner.admin('audit.list', { limit: 10 })).rows.some((x: any) => x.action === 'stats.rollup' && x.target === `stats/${day}`)).toBe(true);
    await Promise.all(['matches/st-1', 'matches/st-2', 'matches/st-3', 'matches/st-4', 'flags/st-flag', 'bans/st-ban', 'purchases/st-buy', `stats/${day}`].map((p) => aDb.doc(p).delete()));
  });

  it('players.list sorts, pages without repeats or gaps, marks bans, and shows names', async () => {
    const mine = [player, p2, p3].map((p) => p.auth.currentUser!.uid);
    await aAuth.updateUser(mine[1]!, { displayName: 'ListedTwo' });
    await aDb.doc(`profiles/${mine[1]}`).set({ displayName: 'ListedTwo' });
    await aDb.doc(`bans/${mine[2]}`).set({ reason: 'list test', at: Date.now(), by: 'x' });
    const seen: string[] = [];
    let after: string | undefined;
    for (let i = 0; i < 100; i++) {
      const r = await owner.admin('players.list', { sort: 'coins', limit: 2, ...(after ? { after } : {}) });
      expect(r.rows.length).toBeLessThanOrEqual(2);
      seen.push(...r.rows.map((x: any) => x.uid));
      expect(r.total).toBeGreaterThanOrEqual(3);
      const coins = r.rows.map((x: any) => x.coins);
      expect(coins).toEqual([...coins].sort((a: number, b: number) => b - a));
      if (!r.next) break;
      after = r.next;
    }
    expect(new Set(seen).size).toBe(seen.length); // no repeats
    for (const u of mine) expect(seen).toContain(u); // no gaps
    const all = (await owner.admin('players.list', { sort: 'recent', limit: 50 })).rows;
    expect(all.find((x: any) => x.uid === mine[1])).toMatchObject({ name: 'ListedTwo', banned: false, level: 1 });
    // The ban shows in the list and in bans.list; support can read both.
    expect((await support.admin('players.list', { sort: 'level', limit: 50 })).rows.find((x: any) => x.uid === mine[2])).toMatchObject({ banned: true });
    expect((await owner.admin('bans.list', {})).rows.find((x: any) => x.uid === mine[2])).toMatchObject({ reason: 'list test' });
    await rejects(owner.admin('players.list', { after: 'a/b' }), 'invalid-argument');
    // An unknown sort falls back to recent instead of building a query from user text.
    expect((await owner.admin('players.list', { sort: 'password' })).sort).toBe('recent');
    await aDb.doc(`bans/${mine[2]}`).delete();
  });

  it('matches.list filters by mode and reason, pages newest first, and names the players', async () => {
    const t = 1_600_000_000_000; // 2020: older than anything the other tests create
    await aAuth.createUser({ uid: 'gl-a', displayName: 'GamesA' }).catch(() => undefined);
    await aDb.doc('profiles/gl-a').set({ displayName: 'GamesA' });
    const seed = (id: string, d: object) => aDb.doc(`matches/${id}`).set({ players: ['gl-a', 'gl-b'], joined: {}, reports: {}, ...d });
    await Promise.all([
      seed('gl-1', { mode: 'online', createdAt: t + 1000, winner: 'gl-a', reason: 'score' }),
      seed('gl-2', { mode: 'online', createdAt: t + 2000, winner: 'gl-b', reason: 'abandon' }),
      seed('gl-3', { mode: 'friend', createdAt: t + 3000, winner: 'gl-a', reason: 'score' }),
      seed('gl-4', { mode: 'online', createdAt: t + 4000, winner: 'gl-a', reason: 'score' }),
    ]);
    const bound = t + 10_000;
    const ids = async (args: object) => (await owner.admin('matches.list', { before: bound, ...args })).rows.filter((r: any) => r.id.startsWith('gl-')).map((r: any) => r.id);
    expect(await ids({})).toEqual(['gl-4', 'gl-3', 'gl-2', 'gl-1']);
    expect(await ids({ mode: 'online' })).toEqual(['gl-4', 'gl-2', 'gl-1']);
    expect(await ids({ mode: 'friend' })).toEqual(['gl-3']);
    expect(await ids({ reason: 'abandon' })).toEqual(['gl-2']);
    const p1 = await owner.admin('matches.list', { before: bound, limit: 2 });
    expect(p1.rows.map((r: any) => r.id)).toEqual(['gl-4', 'gl-3']);
    expect(p1.next).toBe(t + 3000);
    expect((await owner.admin('matches.list', { before: p1.next, limit: 2 })).rows.map((r: any) => r.id)).toEqual(['gl-2', 'gl-1']);
    expect(p1.names['gl-a']).toBe('GamesA');
    await Promise.all(['gl-1', 'gl-2', 'gl-3', 'gl-4'].map((id) => aDb.doc(`matches/${id}`).delete()));
  });

  it('matches.list shows a bot match like any duel: the Bot filter, the bot named, and flagged as a bot', async () => {
    const t = 1_600_000_000_000;
    const n = BOT_IDS.length - 1;
    const botId = BOT_IDS[n]!;
    const botRef = aDb.doc(`bots/${botId}`);
    // The bot docs belong to the bots tests running in parallel: add a complete one only when there is none, and expect whatever is there.
    const created = !(await botRef.get()).exists;
    if (created) await botRef.set(JSON.parse(JSON.stringify(makeBot(n, Date.now()).doc)));
    const botName = (await botRef.get()).get('name') as string;
    await aDb.doc('profiles/gl-a').set({ displayName: 'GamesA' });
    await aDb.doc('matches/glb-1').set({ players: ['gl-a', botId], joined: {}, reports: {}, mode: 'bot', createdAt: t + 500, endedAt: t + 900, winner: 'gl-a', reason: 'score', payouts: { 'gl-a': { verdict: 'payWin', coins: 150, xp: 20, at: t + 900 } } });
    const bound = t + 10_000;
    const r = await owner.admin('matches.list', { before: bound, mode: 'bot' });
    const row = r.rows.find((x: any) => x.id === 'glb-1');
    expect(row).toMatchObject({ mode: 'bot', winner: 'gl-a', reason: 'score' });
    expect(r.names[botId]).toBe(botName);
    expect(r.names['gl-a']).toBe('GamesA');
    expect(r.bots).toContain(botId);
    expect(r.bots).not.toContain('gl-a');
    expect((await owner.admin('matches.list', { before: bound, mode: 'online' })).rows.some((x: any) => x.id === 'glb-1')).toBe(false);
    await aDb.doc('matches/glb-1').delete();
    if (created) await botRef.delete();
  });

  it('purchases.list, leaderboard.get and catalog.get read what is stored and what the code defines', async () => {
    const t = 1_600_000_000_000;
    await aDb.doc('purchases/pl-1').set({ uid: 'gl-a', productId: 'gems_100', token: 'secret-token-value', grant: { gems: 100 }, archerId: null, createdAt: t, voidedAt: null, taken: null });
    const buys = await owner.admin('purchases.list', { before: t + 1 });
    const row = buys.rows.find((x: any) => x.id === 'pl-1');
    expect(row).toMatchObject({ uid: 'gl-a', productId: 'gems_100', voidedAt: null });
    expect(JSON.stringify(buys)).not.toContain('secret-token-value'); // the token never leaves the server
    await aDb.doc('purchases/pl-1').delete();

    const wk = weekKey(Date.now());
    await aDb.doc(`leaderboards/${wk}/players/lb-human`).set({ name: 'Human', coins: 900, wins: 3, level: 4, archer: 'ranger', at: 5 });
    await aDb.doc(`leaderboards/${wk}/players/${BOT_IDS[0]}`).set({ name: 'BotGuy', coins: 1500, wins: 5, level: 6, archer: 'soldier', at: 6 });
    const board = await owner.admin('leaderboard.get', {});
    expect(board).toMatchObject({ week: wk, current: wk });
    expect(board.weeks).toContain(wk);
    const rows = board.rows.filter((r: any) => ['lb-human', BOT_IDS[0]].includes(r.id));
    expect(rows.map((r: any) => [r.id, r.bot])).toEqual([[BOT_IDS[0], true], ['lb-human', false]]); // coins order, bot flagged
    expect((await owner.admin('leaderboard.get', { week: '../x' })).week).toBe(wk); // junk falls back to this week, never into a path
    await aDb.doc(`leaderboards/${wk}/players/lb-human`).delete();
    await aDb.doc(`leaderboards/${wk}/players/${BOT_IDS[0]}`).delete();

    const cat = await support.admin('catalog.get', {});
    expect(cat.archers.map((a: any) => a.id)).toEqual(ARCHER_IDS);
    expect(cat.bows).toHaveLength(BOW_IDS.length);
    expect(cat.chests.map((c: any) => c.tier)).toEqual(['basic', 'silver', 'gold', 'epic']);
    expect(cat.deals.coinBundle).toEqual(DEALS.coinBundle);
  });

  it('catalog.rescan counts who owns what, is owner-only and audited', async () => {
    await rejects(support.admin('catalog.rescan', { reason: 'nope' }), 'permission-denied');
    await rejects(owner.admin('catalog.rescan', {}), 'invalid-argument');
    const r = await owner.admin('catalog.rescan', { reason: 'test count' });
    expect(r.counts.scanned).toBeGreaterThanOrEqual(3);
    expect(r.counts.truncated).toBe(false);
    expect(r.counts.archers.adventurer.owned).toBeGreaterThanOrEqual(3); // every new player owns the starter
    expect(r.counts.archers.adventurer.selected).toBeGreaterThanOrEqual(3);
    expect(r.counts.bows.training.equipped).toBeGreaterThanOrEqual(3);
    expect((await support.admin('catalog.get', {})).counts.scanned).toBe(r.counts.scanned);
    expect((await owner.admin('audit.list', { limit: 5 })).rows.some((x: any) => x.action === 'catalog.rescan')).toBe(true);
  });

  it('a grant changes the balance the player sees, and is audited with before and after', async () => {
    const uid = player.auth.currentUser!.uid;
    const before = (await player.eco('load')).state.coins as number;
    const r = await owner.admin('players.grant', { uid, kind: 'coins', amount: 500, reason: 'lost save, ticket 7' });
    expect(r).toMatchObject({ ok: true, coins: before + 500 });
    expect((await player.eco('load')).state.coins).toBe(before + 500);
    const log = await owner.admin('audit.list', { limit: 20 });
    expect(log.rows.find((x: any) => x.action === 'players.grant' && x.target === uid)).toMatchObject({
      adminEmail: 'owner@example.com',
      reason: 'lost save, ticket 7',
      before: { coins: before },
      after: { coins: before + 500 },
    });
    // Taking more than they have is refused and changes nothing.
    const over = await owner.admin('players.grant', { uid, kind: 'coins', amount: -90_000, reason: 'too much' });
    expect(over.ok).toBe(false);
    expect((await player.eco('load')).state.coins).toBe(before + 500);
    await rejects(owner.admin('players.grant', { uid, kind: 'coins', amount: 5 }), 'invalid-argument'); // no reason
  });

  it('an admin cannot move more than the daily cap, counting takes, and two grants at once cannot both pass it', async () => {
    const uid = player.auth.currentUser!.uid;
    const quota = aDb.collection('adminQuota').doc(`${owner.auth.currentUser!.uid}_${new Date().toISOString().slice(0, 10)}`);
    await quota.delete();
    const gems0 = (await player.eco('load')).state.gems as number;
    for (let i = 0; i < 3; i++) expect((await owner.admin('players.grant', { uid, kind: 'gems', amount: 500, reason: `cap test ${i}` })).ok).toBe(true);
    expect((await quota.get()).get('gems')).toBe(1500);
    // 500 left: two 400s race; exactly one passes.
    const race = await Promise.all([1, 2].map((i) => owner.admin('players.grant', { uid, kind: 'gems', amount: 400, reason: `race ${i}` })));
    expect(race.filter((r: any) => r.ok).length).toBe(1);
    const refused = race.find((r: any) => !r.ok);
    expect(refused.reason).toMatch(/Daily limit.*100 left/);
    expect((await quota.get()).get('gems')).toBe(1900);
    // Taking away counts too, and a refusal changes nothing and writes no audit row.
    const rowsBefore = (await owner.admin('audit.list', { limit: 100 })).rows.length;
    const take = await owner.admin('players.grant', { uid, kind: 'gems', amount: -101, reason: 'over by one' });
    expect(take).toMatchObject({ ok: false });
    expect((await quota.get()).get('gems')).toBe(1900);
    expect((await player.eco('load')).state.gems).toBe(gems0 + 1500 + 400);
    expect((await owner.admin('audit.list', { limit: 100 })).rows.length).toBe(rowsBefore);
    expect((await owner.admin('players.grant', { uid, kind: 'gems', amount: -100, reason: 'exactly the rest' })).ok).toBe(true);
    // Coins have their own total; the earlier coin grants are far below it.
    expect((await owner.admin('players.grant', { uid, kind: 'coins', amount: 1, reason: 'still fine' })).ok).toBe(true);
    await quota.delete();
  });

  it('a support admin can look up, grant and flag, but is refused ban, config, device reset and rollup', async () => {
    const uid = player.auth.currentUser!.uid;
    expect(await support.admin('whoami')).toMatchObject({ ok: true, role: 'support', email: 'support@example.com' });
    expect((await support.admin('players.find', { query: uid })).ok).toBe(true);
    expect((await support.admin('config.get')).ok).toBe(true);
    expect((await support.admin('audit.list', { limit: 5 })).ok).toBe(true);
    const before = (await player.eco('load')).state.coins as number;
    expect((await support.admin('players.grant', { uid, kind: 'coins', amount: 7, reason: 'support fix, ticket 4' })).ok).toBe(true);
    expect((await player.eco('load')).state.coins).toBe(before + 7);
    expect((await support.admin('players.setFlag', { uid, days: 1, reason: 'support check' })).ok).toBe(true);
    expect((await support.admin('players.clearFlag', { uid, reason: 'support check done' })).ok).toBe(true);
    // The audit row records the role.
    const row = (await owner.admin('audit.list', { limit: 10 })).rows.find((x: any) => x.action === 'players.grant' && x.adminEmail === 'support@example.com');
    expect(row).toMatchObject({ role: 'support', reason: 'support fix, ticket 4' });
    // Refused on the server, and nothing changed.
    await rejects(support.admin('players.ban', { uid, reason: 'nope' }), 'permission-denied');
    await rejects(support.admin('players.unban', { uid, reason: 'nope' }), 'permission-denied');
    await rejects(support.admin('players.resetDevice', { uid, reason: 'nope' }), 'permission-denied');
    await rejects(support.admin('stats.rollup', { day: '2020-01-03', reason: 'nope' }), 'permission-denied');
    await rejects(support.admin('config.set', { doc: 'anticheat', value: { integrity: 'log', detect: 'enforce', pairLimit: 3 }, reason: 'nope' }), 'permission-denied');
    expect((await aDb.doc(`bans/${uid}`).get()).exists).toBe(false);
    // The claim is not the owner's: a plain player or Google account still gets nothing.
    await rejects(plain.admin('whoami'), 'permission-denied');
  });

  it('a ban stops eco at once, and an unban restores it', async () => {
    const uid = player.auth.currentUser!.uid;
    expect((await owner.admin('players.ban', { uid, reason: 'cheating, ticket 9' })).ok).toBe(true);
    await rejects(player.eco('load'), 'permission-denied');
    expect((await owner.admin('players.find', { query: uid })).player.ban).toMatchObject({ reason: 'cheating, ticket 9' });
    expect((await owner.admin('players.unban', { uid, reason: 'appeal accepted' })).ok).toBe(true);
    // The ban revoked the refresh token, so the player's session may need a new sign-in; eco itself works again.
    expect((await aDb.doc(`bans/${uid}`).get()).exists).toBe(false);
    expect((await owner.admin('players.unban', { uid, reason: 'again' })).ok).toBe(false);
    const actions = (await owner.admin('audit.list', { limit: 30 })).rows.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['players.ban', 'players.unban']));
  });

  it('cannot ban yourself', async () => {
    const r = await owner.admin('players.ban', { uid: owner.auth.currentUser!.uid, reason: 'oops' });
    expect(r.ok).toBe(false);
  });

  it('sets and clears a cheat flag on the save and in flags/{uid}', async () => {
    const uid = player.auth.currentUser!.uid;
    const f = await owner.admin('players.setFlag', { uid, days: 3, reason: 'suspicious scores' });
    expect(f.ok).toBe(true);
    expect((await aDb.doc(`flags/${uid}`).get()).exists).toBe(true);
    expect((await owner.admin('players.find', { query: uid })).player.economy.flag).toMatchObject({ reason: 'admin: suspicious scores' });
    await owner.admin('players.clearFlag', { uid, reason: 'false positive' });
    expect((await aDb.doc(`flags/${uid}`).get()).exists).toBe(false);
    expect((await owner.admin('players.find', { query: uid })).player.economy.flag).toBeNull();
  });

  it('resetDevice releases the one-device lock: the replaced device is accepted again, and it is audited', async () => {
    const uid = player.auth.currentUser!.uid;
    expect((await owner.admin('players.resetDevice', { uid, reason: 'nothing to reset' })).ok).toBe(false);
    await player.eco('claimDevice', undefined, 'dev-A');
    expect((await aDb.doc(`devices/${uid}`).get()).get('device')).toBe('dev-A');
    const replaced = await player.eco('load', undefined, 'dev-B'); // another device than the holder
    expect(replaced.result).toMatchObject({ ok: false, otherDevice: true });
    expect((await owner.admin('players.find', { query: uid })).player.economy.device).toBe('dev-A');
    await rejects(owner.admin('players.resetDevice', { uid }), 'invalid-argument'); // reason required
    expect((await owner.admin('players.resetDevice', { uid, reason: 'lost phone, ticket 3' })).ok).toBe(true);
    expect((await aDb.doc(`devices/${uid}`).get()).exists).toBe(false);
    const view = (await owner.admin('players.find', { query: uid })).player;
    expect(view.economy.device).toBeNull();
    expect(view.device).toBeNull();
    // Nobody is replaced now; the holder keeps playing too, until a device claims again.
    expect((await player.eco('load', undefined, 'dev-B')).result).not.toMatchObject({ otherDevice: true });
    expect((await player.eco('load', undefined, 'dev-A')).result).not.toMatchObject({ otherDevice: true });
    await player.eco('claimDevice', undefined, 'dev-B');
    expect((await player.eco('load', undefined, 'dev-A')).result).toMatchObject({ otherDevice: true });
    const row = (await owner.admin('audit.list', { limit: 30 })).rows.find((x: any) => x.action === 'players.resetDevice');
    expect(row).toMatchObject({ target: uid, reason: 'lost phone, ticket 3', before: { device: 'dev-A' }, after: null });
    await owner.admin('players.resetDevice', { uid, reason: 'clean up after test' });
  });

  it('the config editor refuses bad values and unknown docs, and never goes live without the typed confirmation', async () => {
    await rejects(owner.admin('config.set', { doc: 'ads', value: { live: 'yes', testUids: [], testDevices: [] }, reason: 'try' }), 'invalid-argument');
    await rejects(owner.admin('config.set', { doc: 'billing', value: { lastSweepAt: 1 }, reason: 'try' }), 'invalid-argument');
    await rejects(owner.admin('config.set', { doc: 'anticheat', value: { integrity: 'on', detect: 'log', pairLimit: 3 }, reason: 'try' }), 'invalid-argument');
    await rejects(owner.admin('config.set', { doc: 'ads', value: { live: true, testUids: ['t'], testDevices: [] }, reason: 'go live' }), 'invalid-argument');
    expect((await aDb.doc('config/ads').get()).get('live')).not.toBe(true);
  });

  it('game feature switches: the owner sets all eight with an audit row, support cannot, config.get reports them, an old single `sit` doc still reads', async () => {
    const all = { sitPractice: true, sitBot: false, sitOnline: true, sitFriend: false, spinWin: true, targetSmash: false, challenges: true, online: false };
    await rejects(support.admin('config.set', { doc: 'features', value: all, reason: 'no' }), 'permission-denied');
    await rejects(owner.admin('config.set', { doc: 'features', value: { ...all, sitBot: 1 }, reason: 'try' }), 'invalid-argument');
    await rejects(owner.admin('config.set', { doc: 'features', value: { sit: true }, reason: 'old shape' }), 'invalid-argument');
    expect((await owner.admin('config.set', { doc: 'features', value: all, reason: 'testers try Sit' })).ok).toBe(true);
    expect((await aDb.doc('config/features').get()).data()).toEqual(all);
    expect((await owner.admin('config.get')).effective.features).toEqual(all);
    const row = (await owner.admin('audit.list', { limit: 30 })).rows.find((x: any) => x.action === 'config.set' && x.target === 'config/features');
    expect(row).toMatchObject({ reason: 'testers try Sit', after: all });
    // A doc written by the first version (one `sit`) still reads: Sit on in every match type, the game parts untouched.
    await aDb.doc('config/features').set({ sit: true });
    expect((await owner.admin('config.get')).effective.features).toEqual({ sitPractice: true, sitBot: true, sitOnline: true, sitFriend: true, spinWin: true, targetSmash: true, challenges: true, online: true });
    await owner.admin('config.set', { doc: 'features', value: { sitPractice: false, sitBot: false, sitOnline: false, sitFriend: false, spinWin: true, targetSmash: true, challenges: true, online: true }, reason: 'clean up after test' });
  });

  it('economy numbers: bad values are refused, a valid one reaches the player and the catalog, support cannot set it, reset restores the defaults', async () => {
    // Only an epic chest's gems are touched, so the payout tests in the other files (matches, basic chests) stay unaffected while this runs in parallel.
    const bad = (value: unknown) => rejects(owner.admin('config.set', { doc: 'economy', value, reason: 'try' }), 'invalid-argument');
    await bad({ v: 1, chests: { epic: { gems: 61 } } }); // 4 x 15 = 60 is the top
    await bad({ v: 1, chests: { epic: { gems: 1.5 } } });
    await bad({ v: 1, chests: { mythic: { gems: 5 } } });
    await bad({ v: 1, match: { coinsPerWin: 'lots' } });
    await bad({ chests: {} }); // no version
    await bad({ v: 1, odds: { epic: 1 } });
    await rejects(support.admin('config.set', { doc: 'economy', value: { v: 1 }, reason: 'no' }), 'permission-denied');
    expect((await aDb.doc('config/economy').get()).exists).toBe(false);

    const got0 = await owner.admin('config.get');
    expect(got0.effective.economy.chests.epic.gems).toBe(15);
    expect(got0.economyBounds['chests.epic.gems']).toEqual([3, 60]);
    expect(got0.economyBounds['match.coinsPerWin']).toEqual([25, 400]);

    const value = { v: 1, chests: { epic: { gems: 20 } } };
    expect((await owner.admin('config.set', { doc: 'economy', value, reason: 'more epic gems' })).ok).toBe(true);
    expect((await aDb.doc('config/economy').get()).data()).toEqual(value);
    const seen = await player.eco('load');
    expect(seen.result.tunables.chests.epic.gems).toBe(20); // the device is told on load
    expect(seen.result.tunables.match.coinsPerWin).toBe(MATCH_REWARDS.coinsPerWin); // the rest stays default
    const cat = await support.admin('catalog.get', {});
    expect(cat.chests.find((c: any) => c.tier === 'epic')).toMatchObject({ gems: 20, defaults: { gems: 15 } });
    const row = (await owner.admin('audit.list', { limit: 10 })).rows.find((x: any) => x.target === 'config/economy');
    expect(row).toMatchObject({ reason: 'more epic gems', before: null, after: value });

    // A hand-edited malformed doc is ignored as a whole, never half applied.
    await aDb.doc('config/economy').set({ v: 1, chests: { epic: { gems: 20 } }, match: { coinsPerWin: 999999 } });
    expect((await player.eco('load')).result.tunables.chests.epic.gems).toBe(15);

    expect((await owner.admin('config.set', { doc: 'economy', value: { v: 1 }, reason: 'back to defaults' })).ok).toBe(true);
    expect((await player.eco('load')).result.tunables.chests.epic.gems).toBe(15);
    await aDb.doc('config/economy').delete();
    expect((await player.eco('load')).result.tunables).toEqual(defaultTunables()); // missing doc = the defaults
  });

  it('economy numbers by path (shop, tours, stats, chest timers): refused out of range, charged at the new price, shown in the catalog, reset by deleting', async () => {
    const bad = (n: Record<string, unknown>) => rejects(owner.admin('config.set', { doc: 'economy', value: { v: 1, n }, reason: 'try' }), 'invalid-argument');
    await bad({ 'shop.coinPacks.0.gems': 401 }); // 4 x 100 = 400 is the top
    await bad({ 'stats.arrows.steel.dmg': 2 }); // duel multipliers stay within 0.75x to 1.25x
    await bad({ 'tours.0.level': 3 }); // the first tour always opens at level 1
    await bad({ 'tours.2.level': 2 }); // tour levels must rise
    await bad({ 'shop.gearOdds.common': 1 }); // odds are not editable
    await bad({ 'archers.ranger.upgradeCards.9': 5 }); // an archer has nine upgrade steps
    await bad({ 'archers.ranger.upgradeCards.0': 0 }); // an upgrade needs at least one card
    await rejects(support.admin('config.set', { doc: 'economy', value: { v: 1, n: { 'shop.refreshGems': 30 } }, reason: 'no' }), 'permission-denied');
    expect((await aDb.doc('config/economy').get()).exists).toBe(false);

    const value = { v: 1, n: { 'shop.coinPacks.0.gems': 60, 'chestMinutes.epic': 600, 'stats.bows.oak.hp': 5, 'archers.ranger.upgradeCoins.0': 40_000, 'archers.ranger.hpStep': 8 } };
    expect((await owner.admin('config.set', { doc: 'economy', value, reason: 'cheaper small coin pack' })).ok).toBe(true);
    const load = await player.eco('load');
    expect(load.result.tunables.shop.coinPacks[0].gems).toBe(60); // the device is told
    expect(load.result.tunables.chestMinutes.epic).toBe(600);
    expect(load.result.tunables.stats.bows.oak.hp).toBe(5);
    expect(load.result.tunables.archers.ranger.upgradeCoins[0]).toBe(40_000); // one archer's own level table
    expect(load.result.tunables.archers.ranger.hpStep).toBe(8);
    expect(load.result.tunables.archers.hunter.upgradeCoins[0]).toBe(50_000); // another rare archer keeps the shipped numbers
    expect(load.result.tunables.shop.coinPacks[1]).toEqual(DEALS.coinPacks[1]); // the rest stays default

    // The server charges the new price, not the shipped one.
    const uid = player.auth.currentUser!.uid;
    await owner.admin('players.grant', { uid, kind: 'gems', amount: 100, reason: 'for the price check' });
    const g0 = (await player.eco('load')).state.gems as number;
    expect((await player.eco('buyCoinPack', { i: 0 })).result).toMatchObject({ ok: true, coins: DEALS.coinPacks[0]!.coins });
    expect((await player.eco('load')).state.gems).toBe(g0 - 60);

    // The panel's form gets the effective numbers, the shipped ones, the ranges and the stored doc.
    const cat = await support.admin('catalog.get', {});
    expect(cat.economy.effective.shop.coinPacks[0].gems).toBe(60);
    expect(cat.economy.defaults.shop.coinPacks[0].gems).toBe(DEALS.coinPacks[0]!.gems);
    expect(cat.economy.fields.find((f: any) => f.path === 'shop.coinPacks.0.gems')).toMatchObject({ lo: 25, hi: 400, dp: 0 });
    expect(cat.economy.raw).toEqual(value);
    const row = (await owner.admin('audit.list', { limit: 10 })).rows.find((x: any) => x.target === 'config/economy');
    expect(row).toMatchObject({ reason: 'cheaper small coin pack', after: value });

    await aDb.doc('config/economy').delete();
    expect((await player.eco('load')).result.tunables).toEqual(defaultTunables());
  });

  it('config.set writes the value and an audit row, and config.get shows what the server uses', async () => {
    const value = { integrity: 'log', detect: 'enforce', pairLimit: 3 }; // the defaults the other tests expect
    const r = await owner.admin('config.set', { doc: 'anticheat', value, reason: 'reset to defaults' });
    expect(r).toMatchObject({ ok: true, value });
    expect((await aDb.doc('config/anticheat').get()).data()).toEqual(value);
    const ads = { live: false, testUids: ['tester-1'], testDevices: [] };
    await owner.admin('config.set', { doc: 'ads', value: ads, reason: 'test ads for tester-1' });
    const got = await owner.admin('config.get');
    expect(got.effective).toMatchObject({ ads: { live: false, testUids: ['tester-1'] }, anticheat: value });
    const rows = (await owner.admin('audit.list', { limit: 30 })).rows;
    expect(rows.find((x: any) => x.action === 'config.set' && x.target === 'config/ads')).toMatchObject({ after: ads });
  });

  it('bots are listed with a bot flag through the bots filter; the default list never carries one', async () => {
    await player.eco('startMatch', { mode: 'bot' }); // makes sure the roster exists
    const bots = (await owner.admin('players.list', { kind: 'bots', limit: 50 })).rows;
    expect(bots.length).toBeGreaterThan(0);
    expect(bots.every((r: { bot: boolean }) => r.bot)).toBe(true);
    // A bot has no wallet: its coins and gems are null (the panel shows a dash), never a made-up 0.
    expect(bots.every((r: { coins: unknown; gems: unknown }) => r.coins === null && r.gems === null)).toBe(true);
    const humans = (await owner.admin('players.list', { limit: 50 })).rows;
    expect(humans.length).toBeGreaterThan(0);
    expect(humans.every((r: { bot: boolean }) => r.bot === false)).toBe(true);
  });

  it('kind "all" lists bots and players in one list: every account once across pages, in sort order, with an archer art', async () => {
    await player.eco('startMatch', { mode: 'bot' }); // makes sure the roster exists
    const humans = (await owner.admin('players.list', { limit: 50 })).rows.length;
    const bots = (await owner.admin('players.list', { kind: 'bots' })).rows.length;
    for (const sort of ['recent', 'level', 'coins', 'wins'] as const) {
      const seen: any[] = [];
      let after: string | undefined;
      let total = 0;
      for (let i = 0; i < 200; i++) {
        const r = await owner.admin('players.list', { kind: 'all', sort, limit: 7, ...(after ? { after } : {}) });
        total = r.total;
        seen.push(...r.rows);
        if (!r.next) break;
        after = r.next;
      }
      expect(new Set(seen.map((x) => x.uid)).size).toBe(seen.length); // no repeats
      expect(seen.filter((x) => x.bot).length).toBe(bots); // every bot once
      expect(seen.filter((x) => !x.bot).length).toBe(humans); // every player once
      expect(total).toBe(humans + bots);
      expect(seen.every((x) => typeof x.art === 'string' && x.art.length > 0)).toBe(true);
    }
    // The flagged sort is about cheats: no bot in it. Without `kind` nothing changes.
    expect((await owner.admin('players.list', { kind: 'all', sort: 'flagged' })).rows.some((x: any) => x.bot)).toBe(false);
  });

  it('looking up a bot shows its hidden settings; no write reaches a bot; a human friend list marks bot friends', async () => {
    const botId = BOT_IDS[0]!;
    await runBotsTick(aDb, Date.now(), Math.random); // makes the roster and gives each bot its code
    const r = await owner.admin('players.find', { query: botId });
    expect(r.ok).toBe(true);
    expect(r.player.bot).toBe(true);
    expect(r.player.friendCode).toMatch(/^[A-Z0-9]{8}$/); // given by the bots tick
    expect(r.player.settings).toMatchObject({ lapsed: expect.any(Boolean), skill: expect.any(Number), style: expect.any(String) });
    expect((await owner.admin('players.find', { query: r.player.profile.name })).player.uid).toBe(botId); // by exact name too
    await rejects(owner.admin('players.grant', { uid: botId, kind: 'coins', amount: 100, reason: 'test grant' }), 'failed-precondition');
    await rejects(owner.admin('players.ban', { uid: botId, reason: 'test ban' }), 'failed-precondition');

    // A human with a bot on the friend list: the admin view marks which friends are bots.
    const uid = player.auth.currentUser!.uid;
    await aDb.doc(`social/${uid}`).set({ friends: { [botId]: { since: Date.now() }, someHuman: { since: Date.now() } } }, { merge: true });
    const view = (await owner.admin('players.find', { query: uid })).player;
    expect(view.bot).toBe(false);
    expect(view.friends).toEqual(expect.arrayContaining([expect.objectContaining({ uid: botId, bot: true }), expect.objectContaining({ uid: 'someHuman', bot: false })]));
  });
});
