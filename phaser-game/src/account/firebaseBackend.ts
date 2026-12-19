import { initializeApp } from 'firebase/app';
import {
  AuthCredential,
  connectAuthEmulator,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithCredential,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, connectFirestoreEmulator, deleteDoc, doc, getCountFromServer, getDoc, getDocs, getFirestore, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp, where } from 'firebase/firestore';
import { compareRows, LEADERBOARD_SIZE, LeaderRow, weekKey, type Leaderboard } from '../economy/league';
import type { Invite, SocialDoc } from '../economy/social';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import type { EcoRequest, EcoResponse } from '../economy/protocol';
import type { AccountBackend, AccountUser, LinkResult, Presence } from './backend';
import type { CloudProfile } from './merge';
import { isNative } from '../native/platform';
import { nativeGoogleCredential, nativeGoogleSignOut } from './nativeGoogle';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  /** Talk to the local Firebase emulators (npm run dev:emulator). */
  emulator?: boolean;
}

/**
 * Firebase Auth (anonymous + Google), Firestore `profiles/{uid}` and the `eco` Cloud Function.
 * Loaded with a dynamic import only when a Firebase config is present (account.ts).
 *
 * Android note: popups don't work inside a Capacitor WebView — the packaged app will need the
 * native Google sign-in plugin (@capacitor-firebase/authentication) behind this same interface.
 */
export function createFirebaseBackend(cfg: FirebaseWebConfig): AccountBackend {
  // One Firebase app (and sign-in) per ?profile= slot, so two test tabs are two players.
  const slot = new URLSearchParams(globalThis.location?.search ?? '').get('profile');
  const app = initializeApp(cfg, slot ? `slot-${slot.replace(/[^\w-]/g, '')}` : undefined);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const google = new GoogleAuthProvider();
  const functions = getFunctions(app, 'asia-south1'); // the eco function's region (functions/src/index.ts)
  if (cfg.emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
  let userFn: ((u: AccountUser | null) => void) | null = null;
  // A guest that links Google may keep an empty top-level photoURL; the Google provider entry has it.
  const photoOf = (u: User) => u.photoURL ?? u.providerData.find((p) => p.providerId === 'google.com')?.photoURL ?? null;
  const toUser = (u: User | null): AccountUser | null => (u ? { uid: u.uid, isAnonymous: u.isAnonymous, email: u.email, photoURL: photoOf(u) } : null);
  const ecoFn = httpsCallable<EcoRequest, EcoResponse>(functions, 'eco', { timeout: 8_000 });

  return {
    onUser(fn) {
      userFn = fn;
      onAuthStateChanged(auth, (u) => fn(toUser(u)));
    },

    async ensureSignedIn() {
      await auth.authStateReady();
      if (!auth.currentUser) await signInAnonymously(auth);
    },

    async linkGoogle(): Promise<LinkResult> {
      const user = auth.currentUser;
      if (!user) return { kind: 'error', message: 'Not signed in' };
      let picked: AuthCredential | null = null;
      try {
        if (isNative()) {
          // Android app: the native account picker instead of the web popup.
          picked = await nativeGoogleCredential();
          if (!picked) return { kind: 'cancelled' };
          await linkWithCredential(user, picked);
        } else {
          await linkWithPopup(user, google);
        }
        await user.reload();
        // Linking keeps the same user, so onAuthStateChanged stays silent: report the change.
        userFn?.(toUser(auth.currentUser));
        return { kind: 'linked' };
      } catch (e) {
        const err = e as { code?: string; message?: string };
        console.warn('[account] Google link failed:', err.code ?? '', err.message ?? String(e));
        if (err.code === 'auth/credential-already-in-use' || err.code === 'auth/email-already-in-use') {
          const cred = GoogleAuthProvider.credentialFromError(e as never) ?? picked;
          if (cred) return { kind: 'conflict', pending: cred };
        }
        if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return { kind: 'cancelled' };
        return { kind: 'error', message: err.message ?? String(e) };
      }
    },

    async signInPending(pending) {
      await signInWithCredential(auth, pending as AuthCredential);
    },

    async signOut() {
      await signOut(auth);
      if (isNative()) await nativeGoogleSignOut();
    },

    async deleteAccount(uid) {
      await deleteDoc(doc(db, 'profiles', uid));
      await deleteDoc(doc(db, 'economy', uid));
      await deleteDoc(doc(db, 'devices', uid)).catch(() => undefined);
      await deleteDoc(doc(db, 'leaderboards', weekKey(Date.now()), 'players', uid)).catch(() => undefined);
      const user = auth.currentUser;
      if (!user) return;
      try {
        await deleteUser(user);
      } catch (e) {
        // Google accounts must have signed in recently to be deleted.
        if ((e as { code?: string }).code === 'auth/requires-recent-login') {
          if (isNative()) {
            const cred = await nativeGoogleCredential();
            if (!cred) throw e;
            await reauthenticateWithCredential(user, cred);
          } else {
            await reauthenticateWithPopup(user, google);
          }
          await deleteUser(user);
        } else throw e;
      }
    },

    async transact(uid, fn) {
      const ref = doc(db, 'profiles', uid);
      const data = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const cloud = snap.exists() ? (snap.data() as CloudProfile) : null;
        const next = fn(cloud);
        tx.set(ref, { ...next, updatedAt: serverTimestamp() });
        return next;
      });
      // Read back the server timestamp to correct the local clock (chest cooldowns).
      const after = await getDoc(ref);
      const ts = after.get('updatedAt') as Timestamp | undefined;
      return { data, serverTime: ts ? ts.toMillis() : Date.now() };
    },

    async idToken() {
      return (await auth.currentUser?.getIdToken()) ?? null;
    },

    ecoTransport() {
      return { call: async (req) => (await ecoFn(req)).data };
    },

    async setPresence(uid, p) {
      await setDoc(doc(db, 'presence', uid), { name: p.name.slice(0, 24), state: p.state, at: serverTimestamp() }, { merge: true });
    },

    async readLeaderboard(uid, weekArg) {
      const week = weekArg ?? weekKey(Date.now());
      const players = collection(db, 'leaderboards', week, 'players');
      const [top, mine] = await Promise.all([
        getDocs(query(players, orderBy('coins', 'desc'), limit(LEADERBOARD_SIZE))),
        uid ? getDoc(doc(players, uid)) : Promise.resolve(null),
      ]);
      const rows = top.docs.map((d) => ({ uid: d.id, ...(d.data() as LeaderRow) })).sort(compareRows);
      let me: Leaderboard['me'] = null;
      if (mine?.exists()) {
        const row = mine.data() as LeaderRow;
        // Ties share a rank: 1 + everyone with more coins.
        const ahead = await getCountFromServer(query(players, where('coins', '>', row.coins ?? 0)));
        me = { uid: uid!, ...row, rank: ahead.data().count + 1 };
      }
      return { week, top: rows, me };
    },

    async readPresence(uids) {
      const snaps = await Promise.all(uids.map((u) => getDoc(doc(db, 'presence', u)).catch(() => null)));
      const out: Record<string, Presence> = {};
      snaps.forEach((s, i) => {
        if (!s?.exists()) return;
        const d = s.data();
        const at = d.at as Timestamp | undefined;
        out[uids[i]!] = { name: d.name ?? '', state: d.state ?? 'online', at: at ? at.toMillis() : 0, level: d.level, archer: d.archer, power: d.power };
      });
      return out;
    },

    watchInvites(uid, fn) {
      const q = query(collection(db, 'invites'), where('to', '==', uid), where('status', '==', 'open'));
      return onSnapshot(q, (snap) => fn(snap.docs.map((d) => ({ ...(d.data() as Invite), id: d.id }))), () => fn([]));
    },

    watchSocial(uid, fn) {
      return onSnapshot(doc(db, 'social', uid), (s) => fn(s.exists() ? (s.data() as SocialDoc) : null), () => fn(null));
    },

    watchInvite(id, fn) {
      return onSnapshot(doc(db, 'invites', id), (s) => fn(s.exists() ? (s.data() as Invite) : null), () => fn(null));
    },

    watchDevice(uid, fn) {
      // An error (offline, rules) is ignored: the server still refuses a replaced device's calls.
      return onSnapshot(doc(db, 'devices', uid), (s) => fn((s.get('device') as string | undefined) ?? null), () => undefined);
    },
    watchFeatures(fn) {
      // An error (offline, rules not deployed yet) is ignored: the last value seen stays in use.
      return onSnapshot(doc(db, 'config', 'features'), (s) => fn(s.data() ?? null), () => undefined);
    },
  };
}
