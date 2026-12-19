import { economy } from '../economy';
import { readFeatures, setFeatures } from '../state/features';
import { commitProfile, onProfileChanged, profile, resetToFreshGuest, setClockOffset } from '../state/save';
import type { Invite, SocialDoc } from '../economy/social';
import type { Leaderboard } from '../economy/league';
import type { AccountBackend, AccountUser, LinkResult, Presence } from './backend';
import { applyCloud, CloudProfile, isPlausible, merge3, toCloud } from './merge';

/**
 * Player account + cloud save (docs/ONLINE_AND_ACCOUNTS.md §1).
 *
 * Without a Firebase config (VITE_FIREBASE_* env vars) accounts are 'disabled' and the game runs
 * on the local save only. With one: guest sign-in at launch, optional Google link, and a
 * background sync of the preferences after they change. Signed in, the economy is server-owned:
 * the `economy` facade is pointed at the `eco` Cloud Function (src/economy/remote.ts).
 */

export type AccountStatus = 'disabled' | 'starting' | 'guest' | 'google' | 'error';

export interface AccountState {
  status: AccountStatus;
  uid: string | null;
  email: string | null;
  /** Google profile photo URL when signed in with Google; null otherwise. */
  photoURL: string | null;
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
  state: AccountState = { status: 'disabled', uid: null, email: null, photoURL: null, syncing: false, lastSync: 0, pending: false, error: null };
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
    backend.watchFeatures?.((raw) => setFeatures(readFeatures(raw)));
    this.offProfile = onProfileChanged(() => this.onLocalChange());
    if (typeof window !== 'undefined')
      window.addEventListener('online', () => {
        if (this.state.uid) void economy.load(); // reconnect: resync and pay queued matches
        if (this.state.pending) this.schedule(0);
      });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.hidden && this.state.pending && this.schedule(0));
  }

  /** Stop listening (tests; the app keeps one account for its lifetime). */
  dispose() {
    this.offProfile?.();
    if (this.timer !== null) clearTimeout(this.timer);
    this.listeners.clear();
    this.backend = null;
    economy.setRemote(null, null);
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
   * progress is dropped); 'device' keeps this device's and overwrites the account's. The server
   * economy moves with a one-time ticket: issued to the guest, redeemed by the Google account.
   */
  async resolveConflict(pending: unknown, keep: 'account' | 'device') {
    if (!this.backend) return;
    const local = toCloud(profile, this.prefsAt);
    let ticket: string | null = null;
    if (keep === 'device') {
      const r = await this.backend.ecoTransport().call({ action: 'transferOut' });
      ticket = (r.result as { ticket?: string }).ticket ?? null;
    }
    await this.backend.signInPending(pending);
    const uid = await this.waitForUid((u) => u !== null);
    if (keep === 'device') {
      if (ticket) await this.backend.ecoTransport().call({ action: 'transferIn', args: { ticket } });
      await economy.load();
      // Overwrite the account's preferences with this device's, then continue normally.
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

  // ── friends: presence and invites (src/social/client.ts) ────────────────
  async setPresence(p: { name: string; state: 'online' | 'match' }) {
    if (this.backend && this.state.uid) await this.backend.setPresence(this.state.uid, p).catch(() => undefined);
  }

  async readPresence(uids: string[]): Promise<Record<string, Presence>> {
    if (!this.backend || !uids.length) return {};
    return this.backend.readPresence(uids).catch(() => ({}));
  }

  /** This week's leaderboard; null without accounts or when it can't be read (offline). */
  async readLeaderboard(week?: string): Promise<Leaderboard | null> {
    if (!this.backend) return null;
    return this.backend.readLeaderboard(this.state.uid ?? null, week).catch(() => null);
  }

  /** Firebase ID token for Photon's login check; null without accounts or while signed out. */
  async idToken(): Promise<string | null> {
    if (!this.backend || !this.state.uid) return null;
    return this.backend.idToken().catch(() => null);
  }

  watchInvites(fn: (invites: (Invite & { id: string })[]) => void): () => void {
    if (!this.backend || !this.state.uid) return () => {};
    return this.backend.watchInvites(this.state.uid, fn);
  }

  watchSocial(fn: (d: SocialDoc | null) => void): () => void {
    if (!this.backend || !this.state.uid) return () => {};
    return this.backend.watchSocial(this.state.uid, fn);
  }

  watchInvite(id: string, fn: (inv: Invite | null) => void): () => void {
    if (!this.backend) return () => {};
    return this.backend.watchInvite(id, fn);
  }

  /** Push now if anything is waiting (e.g. before leaving the app). */
  async flush() {
    if (this.state.pending) await this.sync();
  }

  // ── internals ──────────────────────────────────────────────────────────
  private offDevice: (() => void) | null = null;

  private onUser(u: AccountUser | null) {
    if (!u) {
      this.offDevice?.();
      this.offDevice = null;
      void import('../native/ads').then((m) => m.ads.setUser(null)).catch(() => {});
      economy.setRemote(null, null);
      this.set({ uid: null, email: null, photoURL: null, status: 'starting' });
      return;
    }
    if (u.uid !== this.state.uid) {
      // New player id: the server's economy replaces whatever the device had (fresh start).
      economy.setRemote(this.backend!.ecoTransport(), u.uid);
      // Loaded lazily: the store plugin needs a browser (`window`), and the web build never starts it.
      void import('../native/billing').then((m) => m.billing.init(u.uid)).catch((e) => console.warn('billing init failed', e));
      void import('../native/ads').then((m) => m.ads.setUser(u.uid)).catch((e) => console.warn('ads init failed', e));
      // One device per account, newest wins: signing in / launching takes the account for this
      // device (a full resync, like load). The old device hears it through devices/{uid}.
      void economy.claimDevice();
      this.offDevice?.();
      this.offDevice =
        this.backend!.watchDevice?.(u.uid, (device) => {
          if (device && device !== economy.deviceId) void economy.checkDevice();
        }) ?? null;
    }
    this.set({ uid: u.uid, email: u.email, photoURL: u.isAnonymous ? null : (u.photoURL ?? null), status: u.isAnonymous ? 'guest' : 'google', error: null });
    void this.sync();
  }

  private onLocalChange() {
    if (this.applying || !this.backend || !this.state.uid) return;
    // Only preferences live in the cloud save; economy changes go through the `eco` function.
    const p = this.prefs();
    if (p === this.prefsSnapshot) return;
    this.prefsSnapshot = p;
    this.prefsAt = Date.now();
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
    return `${profile.difficulty}|${profile.displayName}|${profile.country}`;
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
  const emulator = env.VITE_FIREBASE_EMULATOR === '1';
  if (!cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) return null;
  return { apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId, emulator };
}

export const account = new Account();
