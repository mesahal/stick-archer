import { commitProfile, onProfileChanged, profile, resetToFreshGuest, setClockOffset } from '../state/save';
import type { AccountBackend, AccountUser, LinkResult } from './backend';
import { applyCloud, CloudProfile, isPlausible, merge3, toCloud } from './merge';

/**
 * Player account + cloud save (docs/ONLINE_AND_ACCOUNTS.md §1).
 *
 * Without a Firebase config (VITE_FIREBASE_* env vars) accounts are 'disabled' and the game runs
 * on the local save only. With one: guest sign-in at launch, optional Google link, and a
 * background sync of the profile after every change.
 */

export type AccountStatus = 'disabled' | 'starting' | 'guest' | 'google' | 'error';

export interface AccountState {
  status: AccountStatus;
  uid: string | null;
  email: string | null;
  syncing: boolean;
  /** Epoch ms of the last successful sync, 0 = never. */
  lastSync: number;
  /** True while a change hasn't reached the cloud (offline or failed — retried, P2). */
  pending: boolean;
  error: string | null;
}

type Listener = (s: AccountState) => void;

const SYNC_DEBOUNCE_MS = 2_500;
const RETRY_MS = 30_000;
const baseKey = (uid: string) => `stickarcher.syncbase.${uid}`;

export class Account {
  state: AccountState = { status: 'disabled', uid: null, email: null, syncing: false, lastSync: 0, pending: false, error: null };
  private backend: AccountBackend | null = null;
  private listeners = new Set<Listener>();
  private applying = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private prefsSnapshot = '';
  private prefsAt = 0;
  private offProfile: (() => void) | null = null;

  /** Starts the account system. Safe to call once at boot; never throws. */
  async init() {
    const cfg = firebaseConfig();
    if (!cfg) return; // disabled: local save only
    this.set({ status: 'starting' });
    try {
      const { createFirebaseBackend } = await import('./firebaseBackend');
      this.attach(createFirebaseBackend(cfg));
      await this.backend!.ensureSignedIn();
    } catch (e) {
      this.set({ status: 'error', error: String(e) });
    }
  }

  /** For tests / alternative providers. */
  attach(backend: AccountBackend) {
    this.backend = backend;
    this.prefsSnapshot = this.prefs();
    backend.onUser((u) => this.onUser(u));
    this.offProfile = onProfileChanged(() => this.onLocalChange());
    if (typeof window !== 'undefined') window.addEventListener('online', () => this.state.pending && this.schedule(0));
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.hidden && this.state.pending && this.schedule(0));
  }

  /** Stop listening (tests; the app keeps one account for its lifetime). */
  dispose() {
    this.offProfile?.();
    if (this.timer !== null) clearTimeout(this.timer);
    this.listeners.clear();
    this.backend = null;
  }

  get enabled() {
    return this.state.status !== 'disabled';
  }

  /** The id used for matchmaking: the account's when signed in, else the install's local id. */
  playerId() {
    return this.state.uid ?? profile.localUid;
  }

  on(fn: Listener) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  async linkGoogle(): Promise<LinkResult> {
    if (!this.backend) return { kind: 'error', message: 'Accounts are not set up in this build' };
    const r = await this.backend.linkGoogle();
    if (r.kind === 'linked') await this.sync();
    return r;
  }

  /**
   * A1: the Google account already has progress. 'account' keeps it (this device's guest
   * progress is dropped); 'device' keeps this device's and overwrites the account's.
   */
  async resolveConflict(pending: unknown, keep: 'account' | 'device') {
    if (!this.backend) return;
    const local = toCloud(profile, this.prefsAt);
    await this.backend.signInPending(pending);
    const uid = await this.waitForUid((u) => u !== null);
    if (keep === 'device') {
      // Overwrite the account with this device's save, then continue normally.
      const r = await this.backend.transact(uid, () => local);
      this.adopt(uid, r.data, r.serverTime);
    } else {
      removeBase(uid); // no base → merge keeps the account's save
      await this.sync();
    }
  }

  async signOut() {
    if (!this.backend) return;
    await this.flush();
    await this.backend.signOut();
    resetToFreshGuest(); // A2: next player on this device starts fresh
    await this.backend.ensureSignedIn();
  }

  async deleteAccount() {
    if (!this.backend || !this.state.uid) return;
    const uid = this.state.uid;
    await this.backend.deleteAccount(uid);
    removeBase(uid);
    resetToFreshGuest(); // A5
    await this.backend.ensureSignedIn();
  }

  /** Push now if anything is waiting (e.g. before leaving the app). */
  async flush() {
    if (this.state.pending) await this.sync();
  }

  // ── internals ──────────────────────────────────────────────────────────
  private onUser(u: AccountUser | null) {
    if (!u) {
      this.set({ uid: null, email: null, status: 'starting' });
      return;
    }
    this.set({ uid: u.uid, email: u.email, status: u.isAnonymous ? 'guest' : 'google', error: null });
    void this.sync();
  }

  private onLocalChange() {
    if (this.applying || !this.backend || !this.state.uid) return;
    const p = this.prefs();
    if (p !== this.prefsSnapshot) {
      this.prefsSnapshot = p;
      this.prefsAt = Date.now();
    }
    this.set({ pending: true });
    this.schedule(SYNC_DEBOUNCE_MS);
  }

  private schedule(ms: number) {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sync();
    }, ms);
  }

  private async sync() {
    const uid = this.state.uid;
    if (!this.backend || !uid || this.state.syncing) return;
    this.set({ syncing: true });
    try {
      const base = readBase(uid);
      const local = toCloud(profile, this.prefsAt || base?.prefsAt || 0);
      const r = await this.backend.transact(uid, (cloud) => {
        const merged = merge3(cloud, local, base);
        return isPlausible(merged) ? merged : cloud ?? local;
      });
      if (this.state.uid !== uid) return; // signed out meanwhile
      this.adopt(uid, r.data, r.serverTime);
    } catch (e) {
      this.set({ pending: true, error: String(e) });
      this.schedule(RETRY_MS);
    } finally {
      this.set({ syncing: false });
    }
  }

  private adopt(uid: string, data: CloudProfile, serverTime: number) {
    writeBase(uid, data);
    setClockOffset(serverTime - Date.now());
    this.applying = true;
    applyCloud(profile, data);
    commitProfile();
    this.applying = false;
    this.prefsSnapshot = this.prefs();
    this.prefsAt = data.prefsAt;
    this.set({ pending: false, lastSync: Date.now(), error: null });
  }

  private waitForUid(pred: (uid: string | null) => boolean): Promise<string> {
    if (this.state.uid && pred(this.state.uid)) return Promise.resolve(this.state.uid);
    return new Promise((resolve) => {
      const fn: Listener = (s) => {
        if (s.uid && pred(s.uid)) {
          this.listeners.delete(fn);
          resolve(s.uid);
        }
      };
      this.listeners.add(fn);
    });
  }

  private prefs() {
    return `${profile.character}|${profile.difficulty}|${profile.displayName}`;
  }

  private set(patch: Partial<AccountState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn(this.state));
  }
}

function readBase(uid: string): CloudProfile | null {
  try {
    const raw = localStorage.getItem(baseKey(uid));
    return raw ? (JSON.parse(raw) as CloudProfile) : null;
  } catch {
    return null;
  }
}

function removeBase(uid: string) {
  try {
    localStorage.removeItem(baseKey(uid));
  } catch {
    /* storage unavailable */
  }
}

function writeBase(uid: string, data: CloudProfile) {
  try {
    localStorage.setItem(baseKey(uid), JSON.stringify(data));
  } catch {
    /* storage unavailable */
  }
}

function firebaseConfig() {
  const env = import.meta.env;
  const cfg = {
    apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
    projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
    appId: env.VITE_FIREBASE_APP_ID as string | undefined,
  };
  if (!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) return null;
  return { apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId };
}

export const account = new Account();
