import { afterAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { STARTING } from '../../phaser-game/src/economy/snapshot';
import { ECONOMY } from '../../phaser-game/src/config';

// Load: 20 players hit the real `eco` callable at the same time, 5 calls each (100 in all, 20 in flight at
// once). Every call must either succeed or be refused for a stated reason (invalid argument / "not enough"),
// never crash, and each wallet must equal exactly what that player's successful calls paid and charged.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const aDb = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'load-seed'));
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const USERS = 20;
const apps: FirebaseApp[] = [];

async function player(i: number) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-load-${i}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, `load-${i}-${RUN}`);
  apps.push(app);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  await signInAnonymously(auth);
  const eco = httpsCallable(fns, 'eco');
  return { uid: auth.currentUser!.uid, call: async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any } };
}

describe('eco under load (emulator)', () => {
  afterAll(async () => {
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('100 concurrent calls from 20 players: only expected refusals, wallets add up exactly', async () => {
    const t0 = Date.now();
    const players = await Promise.all(Array.from({ length: USERS }, (_, i) => player(i)));
    // Everyone loads first (creates the economy doc), then gets 1000 gems to spend.
    await Promise.all(players.map((p) => p.call('load')));
    await Promise.all(players.map((p) => aDb.doc(`economy/${p.uid}`).update({ gems: 1000 })));

    const plan: [string, unknown?][] = [
      ['claimTimedChest', { kind: 'hourly' }], // pays once
      ['buyCoinPack', { i: 0 }], // -100 gems, +5000 coins
      ['upgrade', { id: 'phoenix' }], // not owned: refused
      ['giveMeCoins', { coins: 1e9 }], // unknown action: invalid-argument
      ['buyCoinPack', { i: 0 }],
    ];
    const stats = players.map(() => ({ hourly: 0, packs: 0, bad: [] as string[], unexpected: [] as string[] }));
    // Calls of one player run in order, the 20 players run together: 20 in flight at any moment.
    await Promise.all(
      players.map(async (p, i) => {
        for (const [action, args] of plan) {
          try {
            const r = await p.call(action, args);
            if (r.result.ok === true && action === 'claimTimedChest') stats[i]!.hourly++;
            if (r.result.ok === true && action === 'buyCoinPack') stats[i]!.packs++;
            if (r.result.ok !== true && action === 'upgrade') stats[i]!.bad.push('refused');
          } catch (e) {
            const code = (e as { code?: string }).code ?? 'none';
            if (action === 'giveMeCoins' && code === 'functions/invalid-argument') stats[i]!.bad.push(code);
            else stats[i]!.unexpected.push(`${action}: ${code}`);
          }
        }
      }),
    );
    const wall = Date.now() - t0;
    const unexpected = stats.flatMap((s, i) => s.unexpected.map((u) => `player ${i} ${u}`));
    if (unexpected.length) console.info(`[load] ${unexpected.length} unexpected errors: ${[...new Set(unexpected.map((u) => u.replace(/^player \d+ /, '')))].join(' | ')}`);
    expect(unexpected, unexpected.join('\n')).toEqual([]);
    for (let i = 0; i < USERS; i++) {
      const s = stats[i]!;
      expect(s.hourly, `player ${i} hourly`).toBe(1);
      expect(s.packs, `player ${i} packs`).toBe(2);
      expect(s.bad).toEqual(['refused', 'functions/invalid-argument']);
      const doc = (await aDb.doc(`economy/${players[i]!.uid}`).get()).data()!;
      expect(doc.coins, `player ${i} coins`).toBe(STARTING.coins + ECONOMY.hourlyCoins + 5000 * s.packs);
      expect(doc.gems, `player ${i} gems`).toBe(1000 - 100 * s.packs);
    }
    console.info(`[load] 100 calls from ${USERS} players in ${wall} ms`);
    expect(wall).toBeLessThan(55_000);
  }, 70_000);
});
