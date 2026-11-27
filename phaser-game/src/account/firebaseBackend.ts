import { initializeApp } from 'firebase/app';
import {
  AuthCredential,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInAnonymously,
  signInWithCredential,
  signOut,
} from 'firebase/auth';
import { deleteDoc, doc, getDoc, getFirestore, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore';
import type { AccountBackend, LinkResult } from './backend';
import type { CloudProfile } from './merge';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

/**
 * Firebase Auth (anonymous + Google) and Firestore `profiles/{uid}`.
 * Loaded with a dynamic import only when a Firebase config is present (account.ts).
 *
 * Android note: popups don't work inside a Capacitor WebView — the packaged app will need the
 * native Google sign-in plugin (@capacitor-firebase/authentication) behind this same interface.
 */
export function createFirebaseBackend(cfg: FirebaseWebConfig): AccountBackend {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const google = new GoogleAuthProvider();

  return {
    onUser(fn) {
      onAuthStateChanged(auth, (u) => fn(u ? { uid: u.uid, isAnonymous: u.isAnonymous, email: u.email } : null));
    },

    async ensureSignedIn() {
      await auth.authStateReady();
      if (!auth.currentUser) await signInAnonymously(auth);
    },

    async linkGoogle(): Promise<LinkResult> {
      const user = auth.currentUser;
      if (!user) return { kind: 'error', message: 'Not signed in' };
      try {
        await linkWithPopup(user, google);
        await user.reload();
        return { kind: 'linked' };
      } catch (e) {
        const err = e as { code?: string; message?: string };
        if (err.code === 'auth/credential-already-in-use' || err.code === 'auth/email-already-in-use') {
          const cred = GoogleAuthProvider.credentialFromError(e as never);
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
    },

    async deleteAccount(uid) {
      await deleteDoc(doc(db, 'profiles', uid));
      const user = auth.currentUser;
      if (!user) return;
      try {
        await deleteUser(user);
      } catch (e) {
        // Google accounts must have signed in recently to be deleted.
        if ((e as { code?: string }).code === 'auth/requires-recent-login') {
          await reauthenticateWithPopup(user, google);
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
  };
}
