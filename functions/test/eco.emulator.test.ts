import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, deleteUser, getAuth, signInAnonymously } from 'firebase/auth';
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { SOCIAL } from '../../phaser-game/src/economy/social';
import { STARTING } from '../../phaser-game/src/economy/snapshot';
import { DEV_LOADOUT_PUBLIC_JWK } from '../../phaser-game/src/economy/dev-loadout-key';
import { weekIndex, weekKey } from '../../phaser-game/src/economy/league';
import { verifyLoadout } from '../../phaser-game/src/economy/loadout';

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app', authDomain: 'demo-stick-archer.firebaseapp.com' });
const auth = getAuth(app);
const fns = getFunctions(app, 'asia-south1');
const db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFunctionsEmulator(fns, '127.0.0.1', 5001);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const eco = httpsCallable(fns, 'eco');
const call = async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any };

// A second player for online duels.
const appB = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app-b', authDomain: 'demo-stick-archer.firebaseapp.com' }, 'b');
const authB = getAuth(appB);
const fnsB = getFunctions(appB, 'asia-south1');
connectAuthEmulator(authB, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFunctionsEmulator(fnsB, '127.0.0.1', 5001);
const ecoB = httpsCallable(fnsB, 'eco');
const dbB = getFirestore(appB);
connectFirestoreEmulator(dbB, '127.0.0.1', 8080);
// A third player, who must not see other people's invites.
const appC = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app-c', authDomain: 'demo-stick-archer.firebaseapp.com' }, 'c');
const authC = getAuth(appC);
const dbC = getFirestore(appC);
connectAuthEmulator(authC, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(dbC, '127.0.0.1', 8080);
const callB = async (action: string, args?: unknown) => (await ecoB({ action, args })).data as { result: any; state: any };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('eco callable (emulator)', () => {
  beforeAll(async () => {
    await signInAnonymously(auth);
    await signInAnonymously(authB);
    await signInAnonymously(authC);
  });
  afterAll(async () => {
    await deleteApp(app);
    await deleteApp(appB);
    await deleteApp(appC);
  });

  it('anti-cheat v2: integrity is logged as missing on the emulator and the match still starts', async () => {
    const uid = auth.currentUser!.uid;
    const st = await call('startMatch', { mode: 'bot', nonce: 'qa-nonce', integrity: 'not-a-real-token' });
    expect(st.result.ok).toBe(true);
    // integrity/{uid} is server-only (clients are denied), so read it with the emulator's admin access.
    const res = await fetch(`http://127.0.0.1:8080/v1/projects/demo-stick-archer/databases/(default)/documents/integrity/${uid}`, { headers: { Authorization: 'Bearer owner' } });
    const fields = ((await res.json()) as { fields?: Record<string, { integerValue?: string; stringValue?: string }> }).fields ?? {};
    expect(Number(fields.missing?.integerValue ?? 0)).toBeGreaterThanOrEqual(1);
    expect(fields.lastReason?.stringValue).toBe('emulator');
    await expect(getDoc(doc(db, 'integrity', uid))).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('load creates a fresh player', async () => {
    const r = await call('load');
    expect(r.state).toMatchObject({ coins: STARTING.coins, gems: STARTING.gems, level: 1 });
  });

  it('a match without a ticket only counts in the record, once per matchId', async () => {
    const ev = { mode: 'bot', won: true, matchId: 'emu-1', scores: [5, 1], headshots: 0, birds: 0 };
    const a = await call('reportMatch', ev);
    const b = await call('reportMatch', ev);
    expect(a.result.statsOnly).toBe(true);
    expect(a.state.coins).toBe(STARTING.coins); // a stats-only match pays nothing
    expect(b.state.wins).toBe(a.state.wins);
  });

  it('a report too soon after startMatch is stats only', async () => {
    const { result } = await call('startMatch', { mode: 'bot' });
    const before = (await call('load')).state;
    const r = await call('reportMatch', { mode: 'bot', won: true, matchId: result.matchId, scores: [5, 0], headshots: 0, birds: 0 });
    expect(r.result.statsOnly).toBe(true);
    expect(r.state.coins).toBe(before.coins);
    expect(r.state.wins).toBe(before.wins + 1);
  });

  it('online reports are stats only until 20 s after both players joined', async () => {
    const id = `early-${Date.now()}`;
    await call('startMatch', { mode: 'online', matchId: id, opponentUid: authB.currentUser!.uid });
    await callB('startMatch', { mode: 'online', matchId: id, opponentUid: auth.currentUser!.uid });
    const r = await call('reportMatch', { mode: 'online', won: true, matchId: id, scores: [5, 1], headshots: 0, birds: 0 });
    expect(r.result.statsOnly).toBe(true);
  });

  it('after the minimum time: a ticket pays, an agreed duel pays both, a double win pays no win', async () => {
    const uidA = auth.currentUser!.uid;
    const uidB = authB.currentUser!.uid;
    const ticket = (await call('startMatch', { mode: 'bot' })).result.matchId;
    const agreed = `agree-${Date.now()}`;
    const forged = `forge-${Date.now()}`;
    for (const id of [agreed, forged]) {
      await call('startMatch', { mode: 'online', matchId: id, opponentUid: uidB });
      await callB('startMatch', { mode: 'online', matchId: id, opponentUid: uidA });
    }
    await sleep(21_000);

    const bot = await call('reportMatch', { mode: 'bot', won: true, matchId: ticket, scores: [5, 0], headshots: 0, birds: 0 });
    expect(bot.result.coins).toBeGreaterThan(0);
    const reused = await call('reportMatch', { mode: 'bot', won: true, matchId: ticket, scores: [5, 0], headshots: 0, birds: 0 });
    expect(reused.result.coins).toBe(0);

    const win = { mode: 'online', won: true, scores: [5, 2], headshots: 0, birds: 0 };
    const a1 = await call('reportMatch', { ...win, matchId: agreed });
    expect(a1.result.pending).toBe(true);
    const b1 = await callB('reportMatch', { ...win, won: false, scores: [2, 5], matchId: agreed });
    expect(b1.result.coins).toBe(0); // a loss pays no coins (win-only pay, ECONOMY.md §5)
    const a2 = await call('reportMatch', { ...win, matchId: agreed }); // the device's retry
    expect(a2.result.coins).toBeGreaterThan(b1.result.coins);
    expect(a2.state.pendingWins).toEqual([]);

    const fa = await call('reportMatch', { ...win, matchId: forged });
    expect(fa.result.pending).toBe(true);
    const fb = await callB('reportMatch', { ...win, matchId: forged }); // B also claims the win
    const fa2 = await call('reportMatch', { ...win, matchId: forged });
    expect(fb.result.coins).toBe(b1.result.coins); // paid as a loss
    expect(fa2.result.coins).toBe(b1.result.coins);

    // Weekly leaderboard: the agreed online win and the paid bot win count (bot wins are capped
    // per day, economy/bots.ts) — not the reused ticket, the loss or the forged duel.
    const board = (uid: string) => getDoc(doc(db, 'leaderboards', weekKey(Date.now()), 'players', uid));
    const rowA = await board(uidA);
    expect(rowA.get('wins')).toBe(2);
    expect(rowA.get('coins')).toBeGreaterThan(0);
    expect(rowA.get('level')).toBe(a2.state.level);
    expect(rowA.get('photo')).toBeNull(); // a guest has no Google photo: the archer is shown
    expect((await board(uidB)).exists()).toBe(false);
  }, 40_000);

  it('leaderboard: anyone signed in reads it, nobody writes it, the owner may delete their row', async () => {
    const uidA = auth.currentUser!.uid;
    const week = weekKey(Date.now());
    const mine = doc(db, 'leaderboards', week, 'players', uidA);
    expect((await getDoc(doc(dbC, 'leaderboards', week, 'players', uidA))).get('wins')).toBe(2);
    await expect(setDoc(mine, { wins: 99 }, { merge: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(dbC, 'leaderboards', week, 'players', authC.currentUser!.uid), { name: 'x', wins: 5 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(deleteDoc(doc(dbC, 'leaderboards', week, 'players', uidA))).rejects.toMatchObject({ code: 'permission-denied' });
    await deleteDoc(mine);
    expect((await getDoc(mine)).exists()).toBe(false);
  });

  it('the league prize: the rank is read from last week\'s closed board, paid once, and refused for too few wins or a closed week', async () => {
    const week = weekIndex(Date.now()) - 1;
    const seed = async (uid: string, coins: number, wins: number) => {
      const url = `http://127.0.0.1:8080/v1/projects/demo-stick-archer/databases/(default)/documents/leaderboards/w${week}/players/${uid}`;
      const body = { fields: { name: { stringValue: uid }, coins: { integerValue: String(coins) }, wins: { integerValue: String(wins) }, level: { integerValue: '3' }, archer: { stringValue: 'adventurer' }, at: { integerValue: '1' } } };
      const r = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      expect(r.ok).toBe(true);
    };
    const uidA = auth.currentUser!.uid;
    const uidB = authB.currentUser!.uid;
    await seed('rival-1', 9000, 9);
    await seed('rival-2', 7000, 7);
    await seed(uidA, 5000, 5); // third place: 1,000 coins
    await seed(uidB, 4000, 2); // fourth, but only 2 ranked wins
    const before = (await call('load')).state.coins as number;
    const early = await call('claimLeaguePrize', { week: week + 1 }); // this week is still open
    expect(early.result).toMatchObject({ ok: false });
    const paid = await call('claimLeaguePrize', { week });
    expect(paid.result).toMatchObject({ ok: true, coins: 1000, rank: 3 });
    expect(paid.state.coins).toBe(before + 1000);
    const again = await call('claimLeaguePrize', { week });
    expect(again.result).toMatchObject({ ok: false, reason: 'Already collected' });
    expect(again.state.coins).toBe(before + 1000);
    const few = await callB('claimLeaguePrize', { week });
    expect(few.result).toMatchObject({ ok: false });
    expect(few.result.reason).toMatch(/Win 3 ranked/);
    // A player with no row that week gets nothing, and a bad argument is refused.
    await signInAnonymously(authC);
    await expect(call('claimLeaguePrize', { week: 'x' })).rejects.toBeTruthy();
  }, 40_000);

  it('a stranger cannot join or report on a duel', async () => {
    const id = `private-${Date.now()}`;
    await call('startMatch', { mode: 'online', matchId: id, opponentUid: 'someone-else' });
    const r = await callB('startMatch', { mode: 'online', matchId: id, opponentUid: auth.currentUser!.uid });
    expect(r.result).toMatchObject({ ok: false });
  });

  it('a loadout token verifies with the dev public key', async () => {
    const { result } = await call('issueLoadout');
    const claim = await verifyLoadout(result.token, DEV_LOADOUT_PUBLIC_JWK, { uid: auth.currentUser!.uid, archer: 'adventurer' }, Date.now());
    expect(claim).toMatchObject({ archer: 'adventurer', level: 1 });
  });

  it('a refused action leaves the balance as it was', async () => {
    const before = (await call('load')).state.coins;
    const r = await call('upgrade', { id: 'phoenix' }); // not owned
    expect(r.result.ok).toBe(false);
    expect(r.state.coins).toBe(before);
  });

  it('rejects bad arguments and unknown actions', async () => {
    await expect(call('upgrade', { id: 'dragon' })).rejects.toMatchObject({ code: 'functions/invalid-argument' });
    await expect(call('giveMeGems')).rejects.toMatchObject({ code: 'functions/invalid-argument' });
  });

  it('clients cannot write their economy document', async () => {
    await expect(setDoc(doc(db, 'economy', auth.currentUser!.uid), { coins: 999999 })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('a transfer ticket moves progress to a new account', async () => {
    const mine = (await call('load')).state;
    const from = auth.currentUser!.uid;
    const { result } = await call('transferOut');
    await auth.signOut();
    await signInAnonymously(auth); // a different uid
    const fresh = (await call('load')).state;
    const r = await call('transferIn', { ticket: result.ticket });
    expect(r.state.coins).toBe(mine.coins);
    expect(r.state.version).toBeGreaterThan(Math.max(mine.version, fresh.version));
    expect(r.state.updatedAt).toBeUndefined();
    await expect(call('transferIn', { ticket: result.ticket })).rejects.toMatchObject({ code: 'functions/failed-precondition' });
    expect(from).not.toBe(auth.currentUser!.uid);
  });

  it('a player can delete their own economy document (account deletion)', async () => {
    await call('load');
    const ref = doc(db, 'economy', auth.currentUser!.uid);
    expect((await getDoc(ref)).exists()).toBe(true);
    await deleteDoc(ref);
    expect((await getDoc(ref)).exists()).toBe(false);
  });

  it('friends: code, request, accept, gift, collect, invite, accept', async () => {
    const uidA = auth.currentUser!.uid;
    const uidB = authB.currentUser!.uid;
    const code = (await call('social')).result.social.code as string;
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect((await callB('friendRequest', { code })).result).toMatchObject({ ok: true });
    expect((await call('respondFriend', { uid: uidB, accept: true })).result).toMatchObject({ ok: true, friends: true });
    expect((await callB('social')).result.social.friends[uidA]).toBeDefined();

    expect((await call('sendGift', { uid: uidB })).result).toMatchObject({ ok: true });
    const before = (await callB('load')).state.coins;
    const claim = await callB('claimGifts');
    expect(claim.result).toMatchObject({ ok: true, coins: SOCIAL.giftCoins, claimed: 1 });
    expect(claim.state.coins).toBe(before + SOCIAL.giftCoins);

    const inv = (await call('invite', { uid: uidB })).result;
    expect(inv).toMatchObject({ ok: true });
    const mine = await getDocs(query(collection(dbB, 'invites'), where('to', '==', uidB)));
    expect(mine.docs.map((d) => d.id)).toContain(inv.id);
    expect((await callB('respondInvite', { id: inv.id, accept: true })).result).toMatchObject({ ok: true, status: 'accepted', room: inv.room });
    expect((await getDoc(doc(db, 'invites', inv.id))).get('status')).toBe('accepted');
    await expect(getDoc(doc(dbC, 'invites', inv.id))).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('profiles: country is optional and must be empty or a two-capital-letter code', async () => {
    const uid = auth.currentUser!.uid;
    const ref = doc(db, 'profiles', uid);
    const prefs = { difficulty: 'normal', displayName: 'Ann', prefsAt: 1, updatedAt: serverTimestamp() };
    await setDoc(ref, prefs); // saves from before the country field still work
    await setDoc(ref, { ...prefs, country: '' });
    await setDoc(ref, { ...prefs, country: 'BD' });
    expect((await getDoc(ref)).get('country')).toBe('BD');
    await expect(setDoc(ref, { ...prefs, country: 'bd' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(ref, { ...prefs, country: 'BDX' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(ref, { ...prefs, country: 7 })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('presence: the owner writes name/state, anyone signed in reads it, level is server-written', async () => {
    const uidB = authB.currentUser!.uid;
    await setDoc(doc(dbB, 'presence', uidB), { name: 'Bee', state: 'online', at: serverTimestamp() }, { merge: true });
    const seen = await getDoc(doc(db, 'presence', uidB));
    expect(seen.get('name')).toBe('Bee');
    expect(seen.get('level')).toBeGreaterThanOrEqual(1); // written by the eco function
    await expect(setDoc(doc(dbB, 'presence', uidB), { level: 50 }, { merge: true })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('a bot match hands out a server bot whose record and board row move with the result', async () => {
    const t = await call('startMatch', { mode: 'bot' });
    expect(t.result.ok).toBe(true);
    const bot = t.result.bot as { name: string; level: number; character: string; archerLevel: number };
    expect(bot.name.length).toBeGreaterThan(3);
    // Leaving straight away: a loss for the player, a win on the bot's own record.
    await call('reportMatch', { mode: 'bot', won: false, abandon: true, matchId: t.result.matchId, scores: [0, 2], headshots: 0, birds: 0 });
    const rows = await getDocs(query(collection(db, `leaderboards/${weekKey(Date.now())}/players`), where('name', '==', bot.name)));
    expect(rows.size).toBe(1);
    expect(rows.docs[0]!.data().wins).toBeGreaterThanOrEqual(1);
    expect(rows.docs[0]!.id).toMatch(/^[A-Za-z0-9]{28}$/); // looks like any player's uid
    // The bots themselves are server-only.
    await expect(getDoc(doc(db, `bots/${rows.docs[0]!.id}`))).rejects.toThrow();
  });

  it('deleting an account removes its friend links, presence, invites and board rows', async () => {
    const appD = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app-d', authDomain: 'demo-stick-archer.firebaseapp.com' }, 'd');
    const authD = getAuth(appD);
    connectAuthEmulator(authD, 'http://127.0.0.1:9099', { disableWarnings: true });
    const fnsD = getFunctions(appD, 'asia-south1');
    connectFunctionsEmulator(fnsD, '127.0.0.1', 5001);
    const dbD = getFirestore(appD);
    connectFirestoreEmulator(dbD, '127.0.0.1', 8080);
    const ecoD = httpsCallable(fnsD, 'eco');
    const callD = async (action: string, args?: unknown) => (await ecoD({ action, args })).data as { result: any; state: any };
    try {
      const uidD = (await signInAnonymously(authD)).user.uid;
      const uidB = authB.currentUser!.uid;
      await setDoc(doc(dbD, 'presence', uidD), { name: 'Dee', state: 'online', at: serverTimestamp() });
      const codeB = (await callB('social')).result.social.code as string;
      expect((await callD('friendRequest', { code: codeB })).result).toMatchObject({ ok: true });
      expect((await callB('respondFriend', { uid: uidD, accept: true })).result).toMatchObject({ ok: true, friends: true });
      expect((await callD('sendGift', { uid: uidB })).result).toMatchObject({ ok: true });
      const inv = (await callD('invite', { uid: uidB })).result;
      expect(inv).toMatchObject({ ok: true });

      await deleteUser(authD.currentUser!);
      // The auth trigger runs in the background; wait for it.
      let social: any = null;
      for (let i = 0; i < 40; i++) {
        social = (await callB('social')).result.social;
        if (!social.friends[uidD]) break;
        await sleep(250);
      }
      expect(social.friends[uidD]).toBeUndefined();
      expect(social.inbox.some((g: { from: string }) => g.from === uidD)).toBe(false);
      expect((await getDoc(doc(dbB, 'presence', uidD))).exists()).toBe(false);
      expect((await getDoc(doc(dbB, 'invites', inv.id)).catch(() => null))?.exists() ?? false).toBe(false);
    } finally {
      await deleteApp(appD);
    }
  });
});
