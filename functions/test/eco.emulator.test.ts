import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: 'demo-app', authDomain: 'demo-stick-archer.firebaseapp.com' });
const auth = getAuth(app);
const fns = getFunctions(app, 'us-central1');
const db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFunctionsEmulator(fns, '127.0.0.1', 5001);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const eco = httpsCallable(fns, 'eco');
const call = async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any };

describe('eco callable (emulator)', () => {
  beforeAll(async () => {
    await signInAnonymously(auth);
  });
  afterAll(async () => {
    await deleteApp(app);
  });

  it('load creates a fresh player', async () => {
    const r = await call('load');
    expect(r.state).toMatchObject({ coins: 250, gems: 5, level: 1 });
  });

  it('a match pays once per matchId', async () => {
    const ev = { mode: 'bot', won: true, matchId: 'emu-1', scores: [5, 1], headshots: 0, birds: 0 };
    const a = await call('reportMatch', ev);
    const b = await call('reportMatch', ev);
    expect(a.state.coins).toBeGreaterThan(250);
    expect(b.state.coins).toBe(a.state.coins);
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
});
