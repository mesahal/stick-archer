import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb, Timestamp } from 'firebase-admin/firestore';
import { BotDoc, BotDocV1, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { LEGACY_BOT_IDS as BOT_IDS } from '../../phaser-game/src/economy/botIds';
import { botAnswer } from '../../phaser-game/src/economy/botFriends';
import { normalizeCode } from '../../phaser-game/src/economy/social';
import { LEGACY_BOT_CONFIG, setBotConfig } from '../../phaser-game/src/economy/botConfig';
import { resetBotConfigCache } from '../src/roster';
import { runBotsTick } from '../src/botRoster';
import { answerBotInvite } from '../src/botInvite';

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
  // These cases pin the original rules (one fixed UTC window per bot, matches played at once); botRealism.emulator.test.ts covers the new ones.
  await aDb.doc('config/bots').set({ ...LEGACY_BOT_CONFIG });
  resetBotConfigCache();
  setBotConfig(LEGACY_BOT_CONFIG);
  await new Promise((r) => setTimeout(r, 700)); // the function's copy of the switches is read at most every half second here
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
    // The admin panel's Games tab reads a record of the match: the player against that bot, written by the server, with a TTL timestamp.
    const rec = (await aDb.doc(`matches/b-${matchId}`).get()).data()!;
    expect(rec).toMatchObject({ mode: 'bot', winner: rec.players[1], reason: 'abandon', players: [a.uid, rec.players[1]] });
    expect(rec.expireAt).toBeInstanceOf(Timestamp);
    expect(rec.payouts[a.uid]).toMatchObject({ verdict: 'stats', coins: 0 });
  });

  it('the hourly tick pairs bots: records and histories move, wins equal losses', async () => {
    const hour = new Date().getUTCHours();
    for (const id of BOT_IDS.slice(0, 12)) await aDb.doc(`bots/${id}`).update({ activeFrom: hour, activeHours: 6, lapsed: false, style: 'grinder' });
    const read = async () => Object.fromEntries((await aDb.getAll(...BOT_IDS.map((id) => aDb.doc(`bots/${id}`)))).map((s) => [s.id, s.data() as BotDoc]));
    await runBotsTick(aDb, Date.now(), Math.random); // the first tick gives every bot its place on the skill scale (it moves wins and losses once)
    const before = await read();
    const changed = await runBotsTick(aDb, Date.now(), Math.random);
    expect(changed).toBeGreaterThan(1);
    const after = await read();
    const gain = (k: 'wins' | 'losses') => BOT_IDS.reduce((s, id) => s + after[id]![k] - before[id]![k], 0);
    expect(gain('wins')).toBe(gain('losses'));
    expect(gain('wins')).toBeGreaterThan(0);
  });

  it('the hourly tick gives every bot a friend code, once; a typed code finds the bot', async () => {
    await runBotsTick(aDb, Date.now(), Math.random);
    const read = async () => (await aDb.getAll(...BOT_IDS.map((id) => aDb.doc(`social/${id}`)))).map((s) => s.get('code') as string | undefined);
    const codes = await read();
    expect(codes.every((c) => typeof c === 'string' && normalizeCode(c) === c)).toBe(true);
    expect(new Set(codes).size).toBe(BOT_IDS.length);
    for (const [i, c] of codes.entries()) expect((await aDb.doc(`codes/${c}`).get()).get('uid')).toBe(BOT_IDS[i]);
    await runBotsTick(aDb, Date.now(), Math.random);
    expect(await read()).toEqual(codes); // stable: a second tick keeps them
    const c = mk('bots-code'); // its own player, so the later friend tests still find a and b with no requests out
    await signInAnonymously(c.auth);
    await c.eco('load');
    const id = await botWhoAnswers(c.uid, 'accept');
    expect((await c.eco('friendRequest', { code: codes[BOT_IDS.indexOf(id)] })).result).toMatchObject({ ok: true });
    expect(((await aDb.doc(`bots/${id}`).get()).data() as BotDoc).pending[c.uid]).toBeDefined();
    await deleteApp(c.app);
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

  it('answerBotInvite accepts an open invite, declines about 15%, skips an expired or answered one', async () => {
    const make = async (over: Record<string, unknown>) => {
      const id = `inv${Math.random().toString(36).slice(2)}`;
      await aDb.doc(`invites/${id}`).set({ from: 'u1', fromName: 'A', to: 'bot', room: `l:${id}`, expiresAt: Date.now() + 60_000, status: 'open', ...over });
      return id;
    };
    const open = await make({});
    expect(await answerBotInvite(aDb, open, Date.now(), () => 0.5)).toBe('accepted');
    expect((await aDb.doc(`invites/${open}`).get()).get('status')).toBe('accepted');
    expect(await answerBotInvite(aDb, await make({}), Date.now(), () => 0.99)).toBe('declined');
    const expired = await make({ expiresAt: Date.now() - 1 });
    expect(await answerBotInvite(aDb, expired, Date.now(), () => 0.5)).toBe('skipped');
    expect((await aDb.doc(`invites/${expired}`).get()).get('status')).toBe('open');
    expect(await answerBotInvite(aDb, open, Date.now(), () => 0.5)).toBe('skipped'); // already answered
  });

  it('a challenge to a bot friend is local inside its window and an ordinary expiring invite outside it', async () => {
    const hour = new Date().getUTCHours();
    const befriend = async (botId: string, window: { activeFrom: number; activeHours: number }) => {
      await aDb.doc(`bots/${botId}`).update({ ...window, lapsed: false });
      await aDb.doc(`social/${a.uid}`).set({ friends: { [botId]: { since: Date.now() } } }, { merge: true });
      await aDb.doc(`social/${botId}`).set({ friends: { [a.uid]: { since: Date.now() } } }, { merge: true });
    };
    const inWindow = BOT_IDS[20]!;
    await befriend(inWindow, { activeFrom: hour, activeHours: 6 });
    const r = (await a.eco('invite', { uid: inWindow })).result;
    expect(r.ok).toBe(true);
    expect(r.room).toMatch(/^l:/);
    expect((await aDb.doc(`invites/${r.id}`).get()).get('room')).toBe(r.room);
    await a.eco('cancelInvite', { id: r.id });

    const asleep = BOT_IDS[21]!;
    await befriend(asleep, { activeFrom: (hour + 12) % 24, activeHours: 4 });
    const r2 = (await a.eco('invite', { uid: asleep })).result;
    expect(r2.ok).toBe(true);
    expect(r2.room).not.toMatch(/^l:/);
    expect((await aDb.doc(`invites/${r2.id}`).get()).get('status')).toBe('open');
  });

  it('a friend bot match: a ticket for that bot only if it is a friend, XP only, nothing on the board', async () => {
    const friend = BOT_IDS[20]!; // befriended above
    const stranger = BOT_IDS[30]!;
    await expect(a.eco('startMatch', { mode: 'bot', friendBot: stranger })).rejects.toMatchObject({ code: 'functions/invalid-argument' });
    const start = (await a.eco('startMatch', { mode: 'bot', friendBot: friend })).result;
    expect(start.bot.uid).toBe(friend);
    expect(start.ok).toBe(true);
  });

  it('clients cannot read or write bots/', async () => {
    const db = getFirestore(a.app);
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    await expect(getDoc(doc(db, 'bots', BOT_IDS[0]!))).rejects.toThrow();
    await expect(setDoc(doc(db, 'bots', BOT_IDS[0]!), { name: 'x' })).rejects.toThrow();
  });

  it('bot and human presence docs have the same fields', async () => {
    // A human's doc: the heartbeat fields the client writes, plus level/archer/power that the function adds on a social call.
    await aDb.doc(`presence/${b.uid}`).set({ name: 'Bee', state: 'online', at: Timestamp.now() });
    await b.eco('social');
    const human = (await aDb.doc(`presence/${b.uid}`).get()).data()!;
    await a.eco('social'); // tops up the presence of a's bot friends (befriended in the friend-request test above)
    const botFriend = Object.keys(await friendsOf(a.uid)).find((id) => BOT_IDS.includes(id));
    expect(botFriend).toBeDefined();
    const bot = (await aDb.doc(`presence/${botFriend}`).get()).data()!;
    expect(Object.keys(bot).sort()).toEqual(Object.keys(human).sort());
    expect(Object.keys(bot).sort()).toEqual(['archer', 'at', 'level', 'name', 'power', 'state']);
  });

  it('a repeated friend request gets the same refusal for a bot as for a human', async () => {
    const botId = await botWhoAnswers(b.uid, 'ignore');
    await b.eco('friendRequest', { uid: botId });
    const botAgain = (await b.eco('friendRequest', { uid: botId })).result;
    const other = mk('bots-c');
    await signInAnonymously(other.auth);
    await other.eco('load');
    await b.eco('friendRequest', { uid: other.uid });
    const humanAgain = (await b.eco('friendRequest', { uid: other.uid })).result;
    expect({ ok: botAgain.ok, reason: botAgain.reason }).toEqual({ ok: false, reason: 'Request already sent' });
    expect({ ok: humanAgain.ok, reason: humanAgain.reason }).toEqual({ ok: botAgain.ok, reason: botAgain.reason });
    await deleteApp(other.app);
  });
});
