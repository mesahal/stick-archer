import type { Presence } from '../account/backend';
import type { Result } from '../economy/economy';
import { claimableGifts, Invite, SocialDoc } from '../economy/social';

/**
 * The device side of friends, gifts and private-duel invites (docs/superpowers/specs/2026-11-28-friends-design.md).
 * Actions go through the eco function (economy.call); presence and invites are read straight from
 * Firestore (account.ts → firebaseBackend.ts).
 */
export type PresenceState = 'online' | 'match';
export type LiveInvite = Invite & { id: string };

export const HEARTBEAT_MS = 60_000;
export const OFFLINE_AFTER_MS = 150_000;
/** How long after sending a friend request I keep looking for a bot's answer on each heartbeat. */
export const ANSWER_WATCH_MS = 10 * 60_000;

/** What the client needs from the rest of the game — injected so it can be tested alone. */
export interface SocialDeps {
  call(action: string, args?: unknown): Promise<unknown | null>;
  serverMode(): boolean;
  name(): string;
  now(): number;
  account: {
    on(fn: (s: { uid: string | null }) => void): () => void;
    setPresence(p: { name: string; state: PresenceState }): Promise<void>;
    readPresence(uids: string[]): Promise<Record<string, Presence>>;
    watchInvites(fn: (invites: LiveInvite[]) => void): () => void;
    /** My social doc, live (requests and gifts arrive while the app is open). */
    watchSocial(fn: (d: SocialDoc | null) => void): () => void;
  };
}

/** Structural equality for the small JSON docs this client holds. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const OFFLINE: { ok: false; reason: string } = { ok: false, reason: 'No connection' };

export class SocialClient {
  view: SocialDoc | null = null;
  presence: Record<string, Presence> = {};
  private uid: string | null = null;
  private state: PresenceState = 'online';
  private friendFns = new Set<(uid: string) => void>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private offInvites: (() => void) | null = null;
  private offSocial: (() => void) | null = null;
  private seenInvites = new Set<string>();
  private changeFns = new Set<() => void>();
  private inviteFns = new Set<(inv: LiveInvite) => void>();

  constructor(private readonly deps: SocialDeps) {}

  /** Follow sign-in: refresh, heartbeat and invite watch while signed in. Call once at boot. */
  start() {
    this.deps.account.on((s) => {
      if (s.uid === this.uid) return;
      this.stop();
      this.uid = s.uid;
      if (!s.uid) return;
      void this.refresh();
      this.beat();
      this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
      this.offInvites = this.deps.account.watchInvites((list) => this.onInvites(list));
      this.offSocial = this.deps.account.watchSocial((d) => d && this.onSocial(d));
    });
  }

  private stop() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.offInvites?.();
    this.offInvites = null;
    this.offSocial?.();
    this.offSocial = null;
    this.view = null;
    this.presence = {};
    this.seenInvites.clear();
    this.changed();
  }

  get enabled() {
    return this.deps.serverMode();
  }

  onChange(fn: () => void) {
    this.changeFns.add(fn);
    return () => this.changeFns.delete(fn);
  }

  onInvite(fn: (inv: LiveInvite) => void) {
    this.inviteFns.add(fn);
    return () => this.inviteFns.delete(fn);
  }

  private changed() {
    this.changeFns.forEach((fn) => fn());
  }

  /** Someone I asked has become my friend (a bot's answer arrives while the app is open). */
  onNewFriend(fn: (uid: string) => void) {
    this.friendFns.add(fn);
    return () => this.friendFns.delete(fn);
  }

  private noteFriends(prev: SocialDoc | null, next: SocialDoc) {
    if (!prev) return;
    for (const u of Object.keys(next.friends)) if (!prev.friends[u] && prev.requestsOut[u]) this.friendFns.forEach((fn) => fn(u));
  }

  /** A live update of my social doc; reads presence for anyone new on it. */
  private onSocial(d: SocialDoc) {
    this.noteFriends(this.view, d);
    this.view = d;
    this.changed();
    const fresh = [...Object.keys(d.friends), ...Object.keys(d.requestsIn), ...d.inbox.map((g) => g.from)].filter((u) => !this.presence[u]);
    if (!fresh.length) return;
    void this.deps.account.readPresence([...new Set(fresh)]).then((p) => {
      this.presence = { ...this.presence, ...p };
      this.changed();
    });
  }

  /** Each open, unexpired invite is announced once. */
  onInvites(list: LiveInvite[]) {
    const now = this.deps.now();
    for (const inv of list) {
      if (this.seenInvites.has(inv.id) || inv.status !== 'open' || inv.expiresAt <= now) continue;
      this.seenInvites.add(inv.id);
      this.inviteFns.forEach((fn) => fn(inv));
    }
  }

  // ── presence ────────────────────────────────────────────────────────────
  setPresence(state: PresenceState) {
    this.state = state;
    this.beat();
  }

  private beat() {
    if (!this.uid || (typeof document !== 'undefined' && document.hidden)) return;
    void this.deps.account.setPresence({ name: this.deps.name(), state: this.state });
    // A bot's answer is applied on my next social call, so while a recent request is waiting I look once a minute
    // (not during a match, and not forever for a request that is ignored).
    if (this.heartbeat && this.view && this.state !== 'match') {
      const now = this.deps.now();
      if (Object.values(this.view.requestsOut).some((r) => now - r.at < ANSWER_WATCH_MS)) void this.refresh();
    }
  }

  isOnline(uid: string, now = this.deps.now()) {
    const p = this.presence[uid];
    return !!p && now - p.at < OFFLINE_AFTER_MS;
  }

  /** Incoming requests + gifts collectable today (the FRIENDS tab badge). */
  pendingCount(now = this.deps.now()) {
    if (!this.view) return 0;
    return Object.keys(this.view.requestsIn).length + claimableGifts(this.view, now);
  }

  // ── actions (all through the eco function) ──────────────────────────────
  private async act<T extends object = object>(action: string, args?: unknown): Promise<Result<T>> {
    const r = (await this.deps.call(action, args)) as (Result<T> & { social?: SocialDoc }) | null;
    if (!r) return OFFLINE;
    if (r.social && !same(this.view, r.social)) {
      this.noteFriends(this.view, r.social);
      this.view = r.social;
      this.changed();
    }
    return r;
  }

  /** My social doc and the presence of everyone on it. */
  async refresh() {
    const r = await this.act('social');
    if (!r.ok || !this.view) return;
    const uids = [...Object.keys(this.view.friends), ...Object.keys(this.view.requestsIn), ...this.view.inbox.map((g) => g.from)];
    const presence = await this.deps.account.readPresence([...new Set(uids)]);
    // Nothing new → no change event: listeners (the Friends screen) redraw on every one.
    if (same(this.presence, presence)) return;
    this.presence = presence;
    this.changed();
  }

  request(target: { code?: string; uid?: string }, after?: { won: boolean; margin: number }) {
    return this.act<{ friends: boolean }>('friendRequest', after ? { ...target, after } : target);
  }
  respond(uid: string, accept: boolean) {
    return this.act<{ friends: boolean }>('respondFriend', { uid, accept });
  }
  remove(uid: string) {
    return this.act('removeFriend', { uid });
  }
  gift(uid: string) {
    return this.act<{ completed: string[] }>('sendGift', { uid });
  }
  claim() {
    return this.act<{ coins: number; claimed: number }>('claimGifts');
  }
  invite(uid: string) {
    return this.act<{ id: string; room: string }>('invite', { uid });
  }
  respondInvite(id: string, accept: boolean) {
    return this.act<{ room: string; status: string }>('respondInvite', { id, accept });
  }
  cancelInvite(id: string) {
    return this.act('cancelInvite', { id });
  }
}
