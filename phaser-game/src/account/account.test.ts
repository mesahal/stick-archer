import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { profile } from '../state/save';
import { Account } from './account';
import type { AccountBackend, AccountUser, LinkResult } from './backend';
import type { CloudProfile } from './merge';
import { EcoRequest, EcoResponse, matchIdsNeeded, runAction, transferredState } from '../economy/protocol';
import type { MatchDoc } from '../economy/anticheat';
import { EcoSnapshot, freshSnapshot } from '../economy/snapshot';

/** In-memory stand-in for Firebase Auth + Firestore. */
class FakeBackend implements AccountBackend {
  cloud = new Map<string, CloudProfile>();
  user: AccountUser | null = null;
  googleOwner: string | null = null; // uid that already owns the Google identity, if any
  offline = false;
  /** The server economy (economy/{uid}) and transfer tickets, run by the real server logic. */
  econ = new Map<string, EcoSnapshot>();
  tickets = new Map<string, string>();
  matches = new Map<string, MatchDoc>();
  private listener: (u: AccountUser | null) => void = () => {};
  private seq = 0;

  onUser(fn: (u: AccountUser | null) => void) {
    this.listener = fn;
  }
  private setUser(u: AccountUser | null) {
    this.user = u;
    this.listener(u);
  }
  async ensureSignedIn() {
    if (!this.user) this.setUser({ uid: `anon-${++this.seq}`, isAnonymous: true, email: null });
  }
  async linkGoogle(): Promise<LinkResult> {
    if (this.googleOwner && this.googleOwner !== this.user!.uid) return { kind: 'conflict', pending: this.googleOwner };
    this.googleOwner = this.user!.uid;
    this.setUser({ ...this.user!, isAnonymous: false, email: 'p@example.com' });
    return { kind: 'linked' };
  }
  async signInPending(pending: unknown) {
    this.setUser({ uid: pending as string, isAnonymous: false, email: 'p@example.com' });
  }
  async signOut() {
    this.setUser(null);
  }
  async deleteAccount(uid: string) {
    this.cloud.delete(uid);
    this.econ.delete(uid);
    this.setUser(null);
  }
  async transact(uid: string, fn: (c: CloudProfile | null) => CloudProfile) {
    if (this.offline) throw new Error('offline');
    const next = fn(this.cloud.get(uid) ?? null);
    this.cloud.set(uid, structuredClone(next));
    return { data: next, serverTime: Date.now() };
  }
  async setPresence() {}
  async readPresence() {
    return {};
  }
  async readLeaderboard() {
    return { week: 'w0', top: [], me: null };
  }
  watchInvites() {
    return () => {};
  }
  watchInvite() {
    return () => {};
  }
  watchSocial() {
    return () => {};
  }
  async idToken() {
    return this.user ? `token-${this.user.uid}` : null;
  }
  ecoTransport() {
    return {
      call: async (req: EcoRequest): Promise<EcoResponse> => {
        if (this.offline) throw new Error('offline');
        const uid = this.user!.uid;
        if (req.action === 'transferOut') {
          const t = `t-${++this.seq}`;
          this.tickets.set(t, uid);
          return { result: { ok: true, ticket: t }, state: this.econ.get(uid)! };
        }
        if (req.action === 'transferIn') {
          const from = this.tickets.get((req.args as { ticket: string }).ticket)!;
          this.econ.set(uid, transferredState(this.econ.get(from)!, this.econ.get(uid) ?? null));
          this.econ.delete(from);
          return { result: { ok: true }, state: this.econ.get(uid)! };
        }
        const prev = this.econ.get(uid) ?? null;
        const matches = Object.fromEntries(matchIdsNeeded(prev, req).map((id) => [id, this.matches.get(id) ?? null]));
        const out = runAction(prev, uid, req, Date.now(), Math.random, false, { matches });
        this.econ.set(uid, out.state);
        Object.entries(out.matchWrites).forEach(([id, d]) => this.matches.set(id, d));
        return { result: out.result, state: out.state };
      },
    };
  }
}

const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

describe('account + cloud save', () => {
  let store: Map<string, string>;
  let live: Account[] = [];
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    vi.useFakeTimers();
    Object.assign(profile, { coins: 250, gems: 5, totalXp: 0, level: 1, xp: 0, wins: 0, losses: 0, rewardedMatchIds: [], localUid: 'local-1', displayName: 'Tester', difficulty: 'normal', pendingMatches: [] });
  });
  afterEach(() => {
    live.forEach((a) => a.dispose());
    live = [];
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function start() {
    const fake = new FakeBackend();
    const acc = new Account();
    live.push(acc);
    acc.attach(fake);
    await fake.ensureSignedIn();
    await flush();
    return { fake, acc };
  }

  it('first launch signs in as a guest, uploads preferences and starts a server economy', async () => {
    const { fake, acc } = await start();
    expect(acc.state.status).toBe('guest');
    expect(fake.cloud.get(acc.state.uid!)?.displayName).toBe('Tester');
    expect(fake.econ.get(acc.state.uid!)?.coins).toBe(2500);
    expect(acc.playerId()).toBe(acc.state.uid);
  });

  it('local changes reach the cloud after the debounce', async () => {
    const { fake, acc } = await start();
    profile.difficulty = 'hard';
    const { commitProfile } = await import('../state/save');
    commitProfile();
    expect(acc.state.pending).toBe(true);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(fake.cloud.get(acc.state.uid!)?.difficulty).toBe('hard');
    expect(acc.state.pending).toBe(false);
  });

  it('offline changes are retried until they get through (P2/A4)', async () => {
    const { fake, acc } = await start();
    fake.offline = true;
    profile.difficulty = 'easy';
    (await import('../state/save')).commitProfile();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(acc.state.pending).toBe(true);
    fake.offline = false;
    await vi.advanceTimersByTimeAsync(31_000);
    expect(fake.cloud.get(acc.state.uid!)?.difficulty).toBe('easy');
    expect(acc.state.pending).toBe(false);
  });

  it('linking Google keeps the same id and progress', async () => {
    const { fake, acc } = await start();
    const uid = acc.state.uid;
    expect((await acc.linkGoogle()).kind).toBe('linked');
    expect(acc.state.status).toBe('google');
    expect(acc.state.uid).toBe(uid);
    expect(fake.econ.get(uid!)?.coins).toBe(2500);
  });

  it("conflict, keep the account's progress (A1 default)", async () => {
    const { fake, acc } = await start();
    fake.googleOwner = 'old-account';
    fake.cloud.set('old-account', { difficulty: 'hard', displayName: 'Veteran', prefsAt: 5 });
    fake.econ.set('old-account', { ...freshSnapshot(), coins: 9000, totalXp: 1000, level: 5, version: 3 });
    const r = await acc.linkGoogle();
    expect(r.kind).toBe('conflict');
    await acc.resolveConflict((r as { pending: unknown }).pending, 'account');
    await flush();
    expect(acc.state.uid).toBe('old-account');
    expect(profile.coins).toBe(9000);
    expect(profile.level).toBeGreaterThan(1);
    expect(profile.displayName).toBe('Veteran');
  });

  it("conflict, keep this device's progress overwrites the account (A1)", async () => {
    const { fake, acc } = await start();
    fake.googleOwner = 'old-account';
    fake.cloud.set('old-account', { difficulty: 'hard', displayName: 'Veteran', prefsAt: 5 });
    fake.econ.set('old-account', { ...freshSnapshot(), coins: 9000, totalXp: 1000, level: 5, version: 3 });
    const guest = acc.state.uid!;
    fake.econ.set(guest, { ...fake.econ.get(guest)!, coins: 400 });
    const r = await acc.linkGoogle();
    await acc.resolveConflict((r as { pending: unknown }).pending, 'device');
    await flush();
    expect(fake.econ.get('old-account')?.coins).toBe(400);
    expect(fake.econ.has(guest)).toBe(false);
    expect(profile.coins).toBe(400);
    expect(fake.cloud.get('old-account')?.displayName).toBe('Tester');
  });

  it('sign out starts a fresh guest with a new id (A2)', async () => {
    const { acc } = await start();
    const uid = acc.state.uid;
    profile.coins = 777;
    await acc.signOut();
    await flush();
    expect(acc.state.uid).not.toBe(uid);
    expect(acc.state.status).toBe('guest');
    expect(profile.coins).toBe(2500);
  });

  it('delete account removes the cloud save and starts fresh (A5)', async () => {
    const { fake, acc } = await start();
    const uid = acc.state.uid!;
    await acc.deleteAccount();
    await flush();
    expect(fake.cloud.has(uid)).toBe(false);
    expect(fake.econ.has(uid)).toBe(false);
    expect(acc.state.uid).not.toBe(uid);
  });
});
