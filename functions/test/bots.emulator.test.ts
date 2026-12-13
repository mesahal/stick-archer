import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { botAnswer, BOT_IDS, BotDoc, BotDocV1, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { runBotsTick } from '../src/botRoster';

// Bot players against the emulators: backfill, history on both sides, the hourly tick.
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
export const aDb = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'bots-test'));

export const mk = (name: string) => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, name);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const eco = httpsCallable(fns, 'eco');
  return {
    app,
    auth,
    get uid() { return auth.currentUser!.uid; },
    eco: async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any },
  };
};

/** A stored bot whose answer to `uid` today is `answer` (the answer is a pure function of bot, requester and day). */
async function botWhoAnswers(uid: string, answer: 'accept' | 'decline' | 'ignore'): Promise<string> {
  for (const id of BOT_IDS) {
    const d = upgradeBotDoc(id, (await aDb.doc(`bots/${id}`).get()).data() as BotDoc, Date.now());
    if (!d.lapsed && botAnswer(id, uid, d, Date.now()).answer === answer) return id;
  }
  throw new Error(`no bot answers ${answer}`);
}
const friendsOf = async (uid: string) => ((await aDb.doc(`social/${uid}`).get()).get('friends') ?? {}) as Record<string, unknown>;
const requestsOutOf = async (uid: string) => Object.keys(((await aDb.doc(`social/${uid}`).get()).get('requestsOut') ?? {}) as object);

const a = mk('bots-a');
const b = mk('bots-b');
beforeAll(async () => {
  await signInAnonymously(a.auth);
  await signInAnonymously(b.auth);
  await a.eco('load');
  await b.eco('load');
  await a.eco('startMatch', { mode: 'bot' }); // creates the roster (ensureBots)
});
afterAll(async () => {
  await Promise.all([deleteApp(a.app), deleteApp(b.app)]);
});

describe('bot players (emulator)', () => {
  it('backfills a stored v1 bot without moving level, record or archer', async () => {
    const id = BOT_IDS[10]!;
    const now = (await aDb.doc(`bots/${id}`).get()).data() as BotDoc;
    const { joinedAt: _j, recent: _r, headshots: _h, flawless: _f, lapsed: _l, pending: _p, ...v1 } = now;
    await aDb.doc(`bots/${id}`).set(v1 as BotDocV1);
    await a.eco('startMatch', { mode: 'bot' }); // ensureBots runs on every bot start
    const after = (await aDb.doc(`bots/${id}`).get()).data() as BotDoc;
    expect(typeof after.joinedAt).toBe('number');
    for (const k of ['name', 'level', 'xp', 'wins', 'losses', 'character', 'archerLevel'] as const) expect(after[k]).toEqual(v1[k]);
    expect(upgradeBotDoc(id, after, Date.now())).toEqual(after);
  });

  it('a bot match writes the same history entry on the player and on the bot', async () => {
    const start = await a.eco('startMatch', { mode: 'bot' });
    const { matchId, bot } = start.result as { matchId: string; bot: { name: string } };
    // Leaving counts at once (no 20 s wait): a loss for the player, a win for the bot.
    await a.eco('reportMatch', { mode: 'bot', won: false, abandon: true, matchId, scores: [0, 0], headshots: 0, birds: 0 });
    const me = (await aDb.doc(`economy/${a.uid}`).get()).data()!;
    expect(me.recent[0]).toMatchObject({ opponent: bot.name, won: false });
    const botDoc = (await aDb.collection('bots').where('name', '==', bot.name).get()).docs[0]!.data() as BotDoc;
    expect(botDoc.recent[0]).toMatchObject({ won: true, scores: [0, 0] });
    expect(botDoc.recent[0]!.opponent).toBe('Archer'); // the presence doc of a plain guest has no name yet
  });

  it('the hourly tick pairs bots: records and histories move, wins equal losses', async () => {
    const hour = new Date().getUTCHours();
    for (const id of BOT_IDS.slice(0, 12)) await aDb.doc(`bots/${id}`).update({ activeFrom: hour, activeHours: 6, lapsed: false, style: 'grinder' });
    const read = async () => Object.fromEntries((await aDb.getAll(...BOT_IDS.map((id) => aDb.doc(`bots/${id}`)))).map((s) => [s.id, s.data() as BotDoc]));
    const before = await read();
    const changed = await runBotsTick(aDb, Date.now(), Math.random);
    expect(changed).toBeGreaterThan(1);
    const after = await read();
    const gain = (k: 'wins' | 'losses') => BOT_IDS.reduce((s, id) => s + after[id]![k] - before[id]![k], 0);
    expect(gain('wins')).toBe(gain('losses'));
    expect(gain('wins')).toBeGreaterThan(0);
  });

  it('profile: a bot and a human come back in the same shape, a bad uid is refused', async () => {
    const botId = BOT_IDS[0]!;
    const asBot = (await a.eco('profile', { uid: botId })).result;
    const asHuman = (await a.eco('profile', { uid: b.uid })).result;
    expect(asBot.ok).toBe(true);
    expect(asHuman.ok).toBe(true);
    expect(Object.keys(asBot.profile).sort()).toEqual(Object.keys(asHuman.profile).sort());
    expect(Object.keys(asBot.profile.collection).sort()).toEqual(Object.keys(asHuman.profile.collection).sort());
    expect(JSON.stringify(asBot)).not.toMatch(/isBot/i);
    expect((await a.eco('profile', { uid: 'nobody' })).result).toEqual({ ok: false, reason: 'Player not found' });
    expect((await a.eco('profile', { uid: 'a/b' })).result).toEqual({ ok: false, reason: 'Player not found' });
  });

  it('friend request to a bot: stored, answered lazily once due, presence topped up', async () => {
    const botId = await botWhoAnswers(a.uid, 'accept');
    expect((await a.eco('friendRequest', { uid: botId })).result).toMatchObject({ ok: true, friends: false });
    const bot = (await aDb.doc(`bots/${botId}`).get()).data() as BotDoc;
    expect(bot.pending[a.uid]!.answer).toBe('accept');
    await a.eco('social'); // not due yet
    expect(Object.keys(await friendsOf(a.uid))).not.toContain(botId);
    await aDb.doc(`bots/${botId}`).update({ [`pending.${a.uid}.at`]: Date.now() - 1000 });
    await a.eco('social');
    expect(Object.keys(await friendsOf(a.uid))).toContain(botId);
    expect(Object.keys(await friendsOf(botId))).toContain(a.uid);
    expect((await aDb.doc(`bots/${botId}`).get()).get(`pending.${a.uid}`)).toBeUndefined();
    expect((await aDb.doc(`presence/${botId}`).get()).data()).toMatchObject({ name: bot.name, level: bot.level, archer: bot.character });
  });

  it('a declined request leaves no friendship; an ignored one stays pending', async () => {
    const no = await botWhoAnswers(b.uid, 'decline');
    await b.eco('friendRequest', { uid: no });
    await aDb.doc(`bots/${no}`).update({ [`pending.${b.uid}.at`]: Date.now() - 1000 });
    await b.eco('social');
    expect(Object.keys(await friendsOf(b.uid))).not.toContain(no);
    expect(await requestsOutOf(b.uid)).not.toContain(no);

    const ghost = await botWhoAnswers(b.uid, 'ignore');
    await b.eco('friendRequest', { uid: ghost });
    await b.eco('social');
    expect(Object.keys(await friendsOf(b.uid))).not.toContain(ghost);
    expect(await requestsOutOf(b.uid)).toContain(ghost);
  });
});
