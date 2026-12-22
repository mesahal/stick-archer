import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInAnonymously, signInWithCredential } from 'firebase/auth';
import { setLogLevel, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminDb } from 'firebase-admin/firestore';

// Firestore security rules matrix (phaser-game/firestore.rules) through the real web client SDK
// against the emulator: anonymous (no sign-in), the owner of a doc, a different signed-in player,
// and an admin (custom claim; the rules deliberately give admins nothing extra: the admin panel
// goes through the `admin` callable). Unique ids per run; only own docs are asserted on.
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const admin = initAdmin({ projectId: 'demo-stick-archer' }, 'rules-seed');
const aDb = adminDb(admin);
const aAuth = adminAuth(admin);
setLogLevel('silent');
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

interface Client { app: FirebaseApp; db: Firestore; uid: string | null }
const apps: FirebaseApp[] = [];
async function mk(name: string, kind: 'anon' | 'none' | 'admin'): Promise<Client> {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-rules-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, `rules-${name}-${RUN}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  if (kind === 'none') return { app, db, uid: null };
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  if (kind === 'anon') {
    await signInAnonymously(auth);
  } else {
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `rules-admin-${RUN}`, email: `rules-admin-${RUN}@example.com`, email_verified: true })));
    await aAuth.setCustomUserClaims(auth.currentUser!.uid, { admin: true });
    await auth.currentUser!.getIdToken(true);
  }
  return { app, db, uid: auth.currentUser!.uid };
}

const denied = async (p: Promise<unknown>) => {
  await expect(p).rejects.toMatchObject({ code: 'permission-denied' });
};
const seed = (path: string, data: Record<string, unknown>) => aDb.doc(path).set(data);
const stillEquals = async (path: string, data: Record<string, unknown>) => {
  const s = await aDb.doc(path).get();
  expect(s.exists).toBe(true);
  for (const [k, v] of Object.entries(data)) expect(s.get(k)).toEqual(v);
};

let anon: Client, owner: Client, other: Client, adm: Client;
const validPrefs = () => ({ difficulty: 'normal', displayName: 'Rules', prefsAt: 1, updatedAt: serverTimestamp() });

describe('firestore rules matrix (emulator)', () => {
  beforeAll(async () => {
    anon = await mk('anon', 'none');
    owner = await mk('owner', 'anon');
    other = await mk('other', 'anon');
    adm = await mk('admin', 'admin');
  });
  afterAll(async () => {
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  describe('profiles/{uid} (cloud-save preferences)', () => {
    it('owner may write valid prefs and read them back', async () => {
      await setDoc(doc(owner.db, 'profiles', owner.uid!), validPrefs());
      expect((await getDoc(doc(owner.db, 'profiles', owner.uid!))).get('displayName')).toBe('Rules');
    });
    it('owner cannot smuggle economy / admin fields into prefs', async () => {
      for (const extra of [{ coins: 999999 }, { gems: 999 }, { level: 99 }, { eco: {} }, { admin: true }, { adminRole: 'owner' }, { banned: false }]) {
        await denied(setDoc(doc(owner.db, 'profiles', owner.uid!), { ...validPrefs(), ...extra }));
      }
      await denied(updateDoc(doc(owner.db, 'profiles', owner.uid!), { coins: 5 }));
    });
    it('owner cannot write malformed prefs', async () => {
      await denied(setDoc(doc(owner.db, 'profiles', owner.uid!), { ...validPrefs(), difficulty: 'godmode' }));
      await denied(setDoc(doc(owner.db, 'profiles', owner.uid!), { ...validPrefs(), displayName: 'x'.repeat(25) }));
      await denied(setDoc(doc(owner.db, 'profiles', owner.uid!), { ...validPrefs(), country: 'india' }));
      await denied(setDoc(doc(owner.db, 'profiles', owner.uid!), { ...validPrefs(), updatedAt: 12345 })); // not server time
    });
    it('another player, an admin and an anonymous client can neither read nor write it', async () => {
      const path = ['profiles', owner.uid!] as const;
      for (const c of [other, adm, anon]) {
        await denied(getDoc(doc(c.db, ...path)));
        await denied(setDoc(doc(c.db, ...path), validPrefs()));
        await denied(deleteDoc(doc(c.db, ...path)));
      }
      await denied(getDocs(collection(other.db, 'profiles'))); // no listing of everyone's prefs
    });
    it('the owner may delete theirs (account deletion)', async () => {
      await deleteDoc(doc(owner.db, 'profiles', owner.uid!));
      expect((await aDb.doc(`profiles/${owner.uid}`).get()).exists).toBe(false);
    });
  });

  describe('economy/{uid} (wallet, written only by the eco function)', () => {
    it('owner reads theirs; nobody else reads it', async () => {
      await seed(`economy/${owner.uid}`, { coins: 100, gems: 5, level: 3, version: 1 });
      expect((await getDoc(doc(owner.db, 'economy', owner.uid!))).get('coins')).toBe(100);
      for (const c of [other, adm, anon]) await denied(getDoc(doc(c.db, 'economy', owner.uid!)));
      await denied(getDocs(collection(other.db, 'economy')));
    });
    it('nobody (owner included) can write coins, gems, level or eco state', async () => {
      const path = `economy/${owner.uid}`;
      for (const c of [owner, other, adm, anon]) {
        await denied(setDoc(doc(c.db, path), { coins: 1_000_000, gems: 9999, level: 99 }));
        await denied(updateDoc(doc(c.db, path), { coins: 1_000_000 }));
        await denied(updateDoc(doc(c.db, path), { gems: 9999 }));
        await denied(updateDoc(doc(c.db, path), { level: 99, 'eco.archers': {} }));
      }
      await stillEquals(path, { coins: 100, gems: 5, level: 3 });
    });
    it('a player cannot create an economy doc for a fresh uid or someone else', async () => {
      await denied(setDoc(doc(owner.db, 'economy', owner.uid! + '-new'), { coins: 1e9 }));
      await denied(setDoc(doc(other.db, 'economy', 'brand-new-' + RUN), { coins: 1e9 }));
    });
    it('only the owner can delete theirs', async () => {
      for (const c of [other, adm, anon]) await denied(deleteDoc(doc(c.db, 'economy', owner.uid!)));
      expect((await aDb.doc(`economy/${owner.uid}`).get()).exists).toBe(true);
      await deleteDoc(doc(owner.db, 'economy', owner.uid!));
      expect((await aDb.doc(`economy/${owner.uid}`).get()).exists).toBe(false);
    });
  });

  describe('devices/{uid} (one device per account)', () => {
    it('owner reads / deletes, cannot write; others get nothing', async () => {
      await seed(`devices/${owner.uid}`, { device: 'dev-1', at: 1 });
      expect((await getDoc(doc(owner.db, 'devices', owner.uid!))).get('device')).toBe('dev-1');
      await denied(setDoc(doc(owner.db, 'devices', owner.uid!), { device: 'attacker', at: 2 }));
      await denied(updateDoc(doc(owner.db, 'devices', owner.uid!), { device: 'attacker' }));
      for (const c of [other, adm, anon]) {
        await denied(getDoc(doc(c.db, 'devices', owner.uid!)));
        await denied(setDoc(doc(c.db, 'devices', owner.uid!), { device: 'attacker' }));
        await denied(deleteDoc(doc(c.db, 'devices', owner.uid!)));
      }
      await stillEquals(`devices/${owner.uid}`, { device: 'dev-1' });
      await deleteDoc(doc(owner.db, 'devices', owner.uid!));
    });
  });

  describe('server-only collections: transfers, matches, flags, bans, adminLog, adminQuota, stats, integrity, codes', () => {
    const SERVER_ONLY = ['transfers', 'matches', 'flags', 'bans', 'adminLog', 'adminQuota', 'stats', 'integrity', 'codes'];
    it.each(SERVER_ONLY)('%s: no client of any kind can read, write, forge or delete', async (name) => {
      const id = `${name}-${RUN}`;
      await seed(`${name}/${id}`, { secret: 'server', from: owner.uid });
      for (const c of [owner, other, adm, anon]) {
        await denied(getDoc(doc(c.db, name, id)));
        await denied(getDocs(collection(c.db, name)));
        await denied(setDoc(doc(c.db, name, id), { secret: 'forged' }));
        await denied(setDoc(doc(c.db, name, `forged-${id}`), { secret: 'forged', players: [c.uid ?? 'x'] }));
        await denied(updateDoc(doc(c.db, name, id), { secret: 'forged' }));
        await denied(deleteDoc(doc(c.db, name, id)));
      }
      await stillEquals(`${name}/${id}`, { secret: 'server' });
      expect((await aDb.doc(`${name}/forged-${id}`).get()).exists).toBe(false);
      await aDb.doc(`${name}/${id}`).delete();
    });
    it('a player cannot unban themselves, forge a match record or read the audit log', async () => {
      await seed(`bans/${other.uid}`, { reason: 'test', at: 1, by: 'x' });
      await denied(deleteDoc(doc(other.db, 'bans', other.uid!)));
      await denied(getDoc(doc(other.db, 'bans', other.uid!)));
      await denied(setDoc(doc(other.db, 'matches', `m-${RUN}`), { players: [other.uid, 'x'], winner: other.uid }));
      await denied(getDocs(collection(adm.db, 'adminLog'))); // even an admin: it goes through the callable
      expect((await aDb.doc(`bans/${other.uid}`).get()).exists).toBe(true);
      await aDb.doc(`bans/${other.uid}`).delete();
    });
  });

  describe('config/{id}', () => {
    it('config/features is readable by anyone, including signed-out clients', async () => {
      for (const c of [owner, other, adm, anon]) await getDoc(doc(c.db, 'config', 'features')); // must not throw
    });
    it('every other config doc is unreadable and nothing in config is writable (even by an admin claim)', async () => {
      for (const id of ['anticheat', 'ads', 'economy', 'bots', 'botPlan', 'tunables']) {
        for (const c of [owner, other, adm, anon]) await denied(getDoc(doc(c.db, 'config', id)));
      }
      for (const c of [owner, other, adm, anon]) {
        await denied(getDocs(collection(c.db, 'config')));
        await denied(setDoc(doc(c.db, 'config', 'features'), { anything: true }));
        await denied(setDoc(doc(c.db, 'config', 'ads'), { live: true }));
        await denied(setDoc(doc(c.db, 'config', 'anticheat'), { integrity: 'off' }));
        await denied(updateDoc(doc(c.db, 'config', 'economy'), { x: 1 }));
        await denied(deleteDoc(doc(c.db, 'config', 'features')));
      }
    });
  });

  describe('social/{uid}', () => {
    it('owner reads their own friends doc but cannot write it; others cannot read', async () => {
      await seed(`social/${owner.uid}`, { code: 'ABC123', friends: {}, gifts: {} });
      expect((await getDoc(doc(owner.db, 'social', owner.uid!))).get('code')).toBe('ABC123');
      await denied(setDoc(doc(owner.db, 'social', owner.uid!), { code: 'HACKED', friends: { [other.uid!]: {} } }));
      await denied(updateDoc(doc(owner.db, 'social', owner.uid!), { gifts: { x: 1 } }));
      await denied(deleteDoc(doc(owner.db, 'social', owner.uid!)));
      for (const c of [other, adm, anon]) {
        await denied(getDoc(doc(c.db, 'social', owner.uid!)));
        await denied(setDoc(doc(c.db, 'social', owner.uid!), { friends: {} }));
      }
      await denied(getDocs(collection(other.db, 'social')));
      await stillEquals(`social/${owner.uid}`, { code: 'ABC123' });
    });
  });

  describe('invites/{id}', () => {
    it('readable only by the two players; never writable', async () => {
      const id = `inv-${RUN}`;
      await seed(`invites/${id}`, { from: owner.uid, to: other.uid, room: 'r1', at: 1 });
      expect((await getDoc(doc(owner.db, 'invites', id))).get('room')).toBe('r1');
      expect((await getDoc(doc(other.db, 'invites', id))).get('room')).toBe('r1');
      await denied(getDoc(doc(adm.db, 'invites', id)));
      await denied(getDoc(doc(anon.db, 'invites', id)));
      for (const c of [owner, other, adm, anon]) {
        await denied(setDoc(doc(c.db, 'invites', id), { from: c.uid ?? 'x', to: 'y' }));
        await denied(updateDoc(doc(c.db, 'invites', id), { room: 'evil' }));
        await denied(deleteDoc(doc(c.db, 'invites', id)));
        await denied(setDoc(doc(c.db, 'invites', `new-${id}`), { from: c.uid ?? 'x', to: 'y' }));
      }
      await denied(getDocs(collection(adm.db, 'invites')));
      await stillEquals(`invites/${id}`, { room: 'r1' });
    });
  });

  describe('leaderboards/{week}/players/{uid}', () => {
    const week = `w-rules-${RUN}`;
    it('any signed-in player reads rows; signed-out clients cannot', async () => {
      await seed(`leaderboards/${week}/players/${owner.uid}`, { name: 'O', coins: 50, wins: 1 });
      for (const c of [owner, other, adm]) expect((await getDoc(doc(c.db, 'leaderboards', week, 'players', owner.uid!))).get('coins')).toBe(50);
      await denied(getDoc(doc(anon.db, 'leaderboards', week, 'players', owner.uid!)));
    });
    it('nobody can create or edit a row (no self-awarded coins); only the owner can delete theirs', async () => {
      for (const c of [owner, other, adm, anon]) {
        await denied(setDoc(doc(c.db, 'leaderboards', week, 'players', owner.uid!), { name: 'Cheat', coins: 1e9, wins: 999 }));
        await denied(updateDoc(doc(c.db, 'leaderboards', week, 'players', owner.uid!), { coins: 1e9 }));
        await denied(setDoc(doc(c.db, 'leaderboards', week, 'players', `new-${RUN}`), { coins: 1e9 }));
      }
      for (const c of [other, adm, anon]) await denied(deleteDoc(doc(c.db, 'leaderboards', week, 'players', owner.uid!)));
      await stillEquals(`leaderboards/${week}/players/${owner.uid}`, { coins: 50 });
      await deleteDoc(doc(owner.db, 'leaderboards', week, 'players', owner.uid!));
      expect((await aDb.doc(`leaderboards/${week}/players/${owner.uid}`).get()).exists).toBe(false);
    });
  });

  describe('presence/{uid}', () => {
    const okPresence = () => ({ name: 'Rules', state: 'online', at: serverTimestamp() });
    it('owner writes name/state/at; any signed-in player reads; signed-out cannot', async () => {
      await setDoc(doc(owner.db, 'presence', owner.uid!), okPresence());
      expect((await getDoc(doc(other.db, 'presence', owner.uid!))).get('name')).toBe('Rules');
      expect((await getDoc(doc(adm.db, 'presence', owner.uid!))).exists()).toBe(true);
      await denied(getDoc(doc(anon.db, 'presence', owner.uid!)));
    });
    it('owner cannot fake server-set fields or send bad values', async () => {
      const p = doc(owner.db, 'presence', owner.uid!);
      await denied(setDoc(p, { ...okPresence(), level: 99 }, { merge: true }));
      await denied(setDoc(p, { ...okPresence(), power: 1e6 }, { merge: true }));
      await denied(setDoc(p, { ...okPresence(), archer: 'god' }, { merge: true }));
      await denied(setDoc(p, { ...okPresence(), state: 'banned' }));
      await denied(setDoc(p, { ...okPresence(), name: 'x'.repeat(25) }));
      await denied(setDoc(p, { ...okPresence(), name: 42 }));
      await denied(setDoc(p, { ...okPresence(), at: 1 })); // not server time
    });
    it("nobody can write another player's presence", async () => {
      for (const c of [other, adm, anon]) {
        await denied(setDoc(doc(c.db, 'presence', owner.uid!), okPresence()));
        await denied(deleteDoc(doc(c.db, 'presence', owner.uid!)));
      }
    });
  });

  describe('collections the rules do not mention (default deny)', () => {
    it.each(['bots', 'purchases', 'adEarned', 'tickets', 'friends', 'support', 'anything-else'])('%s: closed to every client', async (name) => {
      const id = `${name}-${RUN}`;
      await seed(`${name}/${id}`, { owner: owner.uid, v: 1 });
      for (const c of [owner, other, adm, anon]) {
        await denied(getDoc(doc(c.db, name, id)));
        await denied(setDoc(doc(c.db, name, id), { v: 2 }));
        await denied(setDoc(doc(c.db, name, `n-${id}`), { v: 2 }));
        await denied(deleteDoc(doc(c.db, name, id)));
      }
      await stillEquals(`${name}/${id}`, { v: 1 });
      await aDb.doc(`${name}/${id}`).delete();
    });
  });
});
