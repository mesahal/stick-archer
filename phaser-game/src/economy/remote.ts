import { ChestContents, Economy, EcoProfile, MatchEvent, MatchReward, Result } from './economy';
import type { BotOpponent } from './bots';
import type { PlayerProfile } from './profile';
import type { ArcherId, ArrowId, BowId, WildRarity } from './data';
import type { EcoRequest, EcoResponse } from './protocol';
import type { AdPlacement } from './ads';
import type { ProductId } from './purchases';
import { applySnapshot, snapshotOf } from './snapshot';
import { coerceTunables, liveTunables, resetLiveTunables, setLiveTunables } from './tunables';
import { integrityToken } from '../native/integrity';
import { fakeAdsOn } from '../native/adsMode';

export const OFFLINE = 'No connection';

export type AdTicketReply =
  | { ok: true; ticketId: string; reused: boolean; live: boolean; testDevices: string[] }
  | { ok: false; reason: string };
export type AdGrantReply = { ok: true; coins: number; gems: number; contents?: ChestContents } | { ok: false; reason: string; pending?: boolean };
const TIMEOUT_MS = 8_000;
const MAX_QUEUE = 20;
/** An online win waiting for the opponent's report is re-sent this often, this many times in all. */
const PENDING_RETRY_MS = 3_000;
const PENDING_RETRIES = 5;
/** While offline, actions try to reconnect at most this often. */
const RETRY_MS = 5_000;

export interface EcoTransport {
  call(req: EcoRequest): Promise<EcoResponse>;
}

type Prof = EcoProfile & { pendingMatches: MatchEvent[] };
const NO_REWARD: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null };

/**
 * The game's economy API (docs/superpowers/specs/2026-11-28-server-economy-design.md §4).
 * No remote → the local engine, exactly as before. With a remote → deterministic actions are
 * predicted locally and confirmed by the server; random ones wait for it; offline matches queue.
 */
export class EconomyFacade {
  private remote: EcoTransport | null = null;
  private fakeAdSeq = 0;
  private uid: string | null = null;
  private down = false;
  private connFns = new Set<() => void>();
  /** Highest server version applied; older answers that arrive late are ignored. */
  private version = -1;
  private lastRetry = -Infinity;
  private notices = new Set<(msg: string) => void>();
  private readonly engine: Economy;

  constructor(private readonly p: () => Prof, private readonly commit: () => void, now: () => number) {
    // Daily rotations are seeded by player id: use the server uid when signed in so both sides agree.
    const view = () => (this.uid ? new Proxy(this.p(), { get: (t, k) => (k === 'localUid' ? this.uid : Reflect.get(t, k)) }) : this.p());
    this.engine = new Economy(view as () => EcoProfile, commit, now, Math.random, () => this.remote !== null, liveTunables);
  }

  get serverMode() {
    return this.remote !== null;
  }

  setRemote(t: EcoTransport | null, uid: string | null) {
    this.remote = t;
    this.uid = t ? uid : null;
    // Guests and signed-out players use the numbers the game ships with; a signed-in device learns the server's on load.
    if (!t) resetLiveTunables();
    this.setDown(false);
    this.version = -1;
    this.replaced = false;
  }

  /** The last server call failed (no connection / timeout) and none has succeeded since. */
  get isDown() {
    return this.down;
  }

  /** Called whenever isDown flips; returns an unsubscribe. */
  onConnection(fn: () => void) {
    this.connFns.add(fn);
    return () => this.connFns.delete(fn);
  }

  private setDown(v: boolean) {
    if (this.down === v) return;
    this.down = v;
    this.connFns.forEach((fn) => fn());
  }

  onNotice(fn: (msg: string) => void) {
    this.notices.add(fn);
    return () => this.notices.delete(fn);
  }

  // ── one device per account (newest wins) ────────────────────────────────
  private kickedFns = new Set<() => void>();
  private replaced = false;
  private claiming = false;
  /** Every server call gets a number; claimDoneSeq is the last number sent before our latest claim finished. */
  private reqSeq = 0;
  private claimDoneSeq = 0;
  /** Device predictions waiting for the server, and the state to return to if they never get there (QA B15). */
  private inFlight = 0;
  private rollbackTo: ReturnType<typeof snapshotOf> | null = null;
  private rolledBack = false;

  /** This install's id: the device the server lets play the account. */
  get deviceId() {
    return this.p().localUid;
  }

  /** True once another device has taken this account over (until claimDevice). */
  get kicked() {
    return this.replaced;
  }

  /** Called when another device takes this account over: show the "another device" screen. */
  onKicked(fn: () => void) {
    this.kickedFns.add(fn);
    return () => this.kickedFns.delete(fn);
  }

  /** Another device holds the account (from a server answer or the devices/{uid} listener). */
  markReplaced() {
    if (this.replaced || !this.remote) return;
    this.replaced = true;
    this.kickedFns.forEach((fn) => fn());
  }

  /**
   * Takes the account for this device (at sign-in / launch, and PLAY HERE). Like load it is a full
   * resync, and then sends queued matches. false = no connection.
   */
  async claimDevice(): Promise<boolean> {
    if (!this.remote) return false;
    this.version = -1;
    this.claiming = true;
    const r = await this.send({ action: 'claimDevice' }).finally(() => (this.claiming = false));
    if (!r) return false;
    // Answers to calls sent before this point may still name the old device (QA B12).
    this.claimDoneSeq = this.reqSeq;
    this.replaced = false;
    await this.flushQueue();
    return true;
  }

  /**
   * The devices/{uid} listener saw another device: ask the server, which has the final word (a
   * listener can deliver an old value before our own claim lands). Skipped while claiming.
   */
  async checkDevice() {
    if (this.claiming || this.replaced || !this.remote) return;
    await this.send({ action: 'load' });
  }

  async load() {
    if (!this.remote) return;
    // A load is a full resync: accept its state even if the server's version went backwards
    // (doc reset). Answers to calls sent after this one still carry higher versions and win.
    this.version = -1;
    const r = await this.send({ action: 'load' });
    if (r) await this.flushQueue();
  }

  /** One flush at a time: a reconnect and load() can both ask for one. */
  private flushing: Promise<void> | null = null;
  flushQueue(): Promise<void> {
    this.flushing ??= this.flushQueueRaw().finally(() => (this.flushing = null));
    return this.flushing;
  }
  private async flushQueueRaw() {
    const q = this.p().pendingMatches;
    if (!this.remote || !q.length) return;
    const r = await this.send({ action: 'reportMatches', args: { events: q.slice(0, MAX_QUEUE) } });
    if (r) {
      this.p().pendingMatches = q.slice(MAX_QUEUE);
      this.commit();
    }
  }

  // ── reads ───────────────────────────────────────────────────────────────
  archer(id: ArcherId) { return this.engine.archer(id); }
  nextCardGoal(id: ArcherId) { return this.engine.nextCardGoal(id); }
  upgradeCost(id: ArcherId) { return this.engine.upgradeCost(id); }
  upgradeBar() { return this.engine.upgradeBar(); }
  bowCount(id: BowId) { return this.engine.bowCount(id); }
  arrowCount(id: ArrowId) { return this.engine.arrowCount(id); }
  /** The bow and arrow the next match uses (Starter for any that ran out). */
  get gear() { return this.engine.gear; }
  /** The equipped ids as chosen, even if one has run out (the UI's check mark). */
  get equipped() { return { bow: this.p().eco.gear.bow, arrow: this.p().eco.gear.arrow }; }
  canUpgrade(id: ArcherId) { return this.engine.canUpgrade(id); }
  unlockedTours(level?: number) { return this.engine.unlockedTours(level); }
  get tourIndex() { return this.engine.tourIndex; }
  get tour() { return this.engine.tour; }
  chestRemainingMs(i: number) { return this.engine.chestRemainingMs(i); }
  chestState(i: number) { return this.engine.chestState(i); }
  ensureDaily() { this.engine.ensureDaily(); }
  gemDeal() { return this.engine.gemDeal(); }
  gearDeal() { return this.engine.gearDeal(); }
  starterOffer() { return this.engine.starterOffer(); }
  challengeDef(id: string) { return this.engine.challengeDef(id); }
  achievementValue(...a: Parameters<Economy['achievementValue']>) { return this.engine.achievementValue(...a); }
  pendingCounts(linked?: boolean) { return this.engine.pendingCounts(linked); }

  // ── deterministic actions: predict, then confirm ────────────────────────
  selectArcher(id: ArcherId) { return this.det(() => this.engine.selectArcher(id), { action: 'selectArcher', args: { id } }); }
  selectTour(i: number) { return this.det(() => this.engine.selectTour(i), { action: 'selectTour', args: { i } }); }
  unlock(id: ArcherId, route: 'coins' | 'gems') { return this.det(() => this.engine.unlock(id, route), { action: 'unlock', args: { id, route } }); }
  upgrade(id: ArcherId) { return this.det(() => this.engine.upgrade(id), { action: 'upgrade', args: { id } }); }
  equipBow(id: BowId) { return this.det(() => this.engine.equipBow(id), { action: 'equipBow', args: { id } }); }
  equipArrow(id: ArrowId) { return this.det(() => this.engine.equipArrow(id), { action: 'equipArrow', args: { id } }); }
  claimTimedChest(kind: 'hourly') { return this.det(() => this.engine.claimTimedChest(kind), { action: 'claimTimedChest', args: { kind } }); }
  startChest(i: number) { return this.det(() => this.engine.startChest(i), { action: 'startChest', args: { i } }); }
  buyCoinBundle() { return this.det(() => this.engine.buyCoinBundle(), { action: 'buyCoinBundle' }); }
  buyPickCards(id: ArcherId) { return this.det(() => this.engine.buyPickCards(id), { action: 'buyPickCards', args: { id } }); }
  buyGemCards() { return this.det(() => this.engine.buyGemCards(), { action: 'buyGemCards' }); }
  buyGearDeal() { return this.det(() => this.engine.buyGearDeal(), { action: 'buyGearDeal' }); }
  buyWildCard(rarity: WildRarity, id: ArcherId) { return this.det(() => this.engine.buyWildCard(rarity, id), { action: 'buyWildCard', args: { rarity, id } }); }
  buyCoinPack(i: number) { return this.det(() => this.engine.buyCoinPack(i), { action: 'buyCoinPack', args: { i } }); }
  buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId, pack = 0) { return this.det(() => this.engine.buyGearPack(kind, id, pack), { action: 'buyGearPack', args: { kind, id, pack } }); }
  /** Server-only: the function verifies the purchase with Google Play, so nothing is predicted on the device. */
  async redeemPurchase(productId: ProductId, token: string, archerId: ArcherId | null): Promise<{ ok: boolean; reason?: string; alreadyProcessed?: boolean }> {
    if (!this.remote) return { ok: false, reason: 'Purchases need an account' };
    const r = (await this.send({ action: 'redeemPurchase', args: { productId, token, archerId } })) as { ok: boolean; reason?: string; alreadyProcessed?: boolean } | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  ackRefund() { return this.det(() => this.engine.ackRefund(), { action: 'ackRefund' }); }
  /** Whether last week's league prize could still be collected (read from the synced state; no call). */
  leagueClaimable() { return this.engine.leagueClaimable(); }
  /** Server-only: the function reads my place on that week's closed board, so nothing is predicted on the device. */
  async claimLeaguePrize(week: number): Promise<{ ok: boolean; reason?: string; coins?: number; rank?: number }> {
    if (!this.remote) return { ok: false, reason: 'Prizes need an account' };
    const r = (await this.send({ action: 'claimLeaguePrize', args: { week } })) as { ok: boolean; reason?: string; coins?: number; rank?: number } | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  // ── rewarded ads (docs/superpowers/specs/2026-12-07-rewarded-ads-design.md): server-only ──
  /** What the ad would give right now, or why not (read from the synced state; no call). */
  adOffer(placement: AdPlacement, ref: string) { return this.engine.adOffer(placement, ref); }
  ladderState() { return this.engine.ladderState(); }
  ladderRows() { return this.engine.ladderRows(); }
  async requestAdTicket(placement: AdPlacement, ref: string): Promise<AdTicketReply> {
    if (!this.remote) {
      // DEV only (?fakeads=1): the local engine plays the server so the buttons can be tried in a browser.
      if (fakeAdsOn()) {
        const r = this.engine.adRequest(placement, ref, `fake-${++this.fakeAdSeq}`);
        return r.ok ? { ...r, live: false, testDevices: [] } : r;
      }
      return { ok: false, reason: 'Ads need an account' };
    }
    const r = (await this.send({ action: 'requestAdTicket', args: { placement, ref } })) as AdTicketReply | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  async grantAdReward(placement: AdPlacement, ticketId: string): Promise<AdGrantReply> {
    if (!this.remote) {
      if (fakeAdsOn()) return this.engine.adGrant(placement, ticketId);
      return { ok: false, reason: 'Ads need an account' };
    }
    const r = (await this.send({ action: 'grantAdReward', args: { placement, ticketId } })) as AdGrantReply | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  refreshDeals() { return this.det(() => this.engine.refreshDeals(), { action: 'refreshDeals' }); }
  claimChallenge(id: string) { return this.det(() => this.engine.claimChallenge(id), { action: 'claimChallenge', args: { id } }); }
  claimAchievement(id: string, linked = false) { return this.det(() => this.engine.claimAchievement(id, linked), { action: 'claimAchievement', args: { id } }); }

  /** A raw eco call (social actions): applies the server state, returns the result; null offline. */
  async call(action: EcoRequest['action'], args?: unknown): Promise<unknown | null> {
    if (!this.remote) return null;
    return this.send({ action, args });
  }

  // ── anti-cheat (docs/superpowers/specs/2026-11-28-anti-cheat-design.md) ──
  /** A server match ticket (practice/bot) or online registration. null = local economy or no connection. */
  async startMatch(mode: 'cpu' | 'bot' | 'online' | 'friend', online?: { matchId: string; opponentUid: string }, rematch = false): Promise<string | null> {
    // Local economy: the device uses up the gear itself (signed in, the server does it here).
    if (!this.remote) {
      if (mode === 'bot' || mode === 'online') this.engine.useGear();
      return null;
    }
    if (!(await this.reconnectIfDown())) return null;
    // rematch (bot): the server reuses the bot it handed out last instead of picking a new one.
    const extra = mode === 'bot' || mode === 'online' || mode === 'friend' ? await this.integrityArgs(online?.matchId ?? null) : {};
    const r = (await this.send({ action: 'startMatch', args: { mode, ...online, ...(rematch ? { rematch: true } : {}), ...extra } })) as { ok?: boolean; matchId?: string } | null;
    return r?.ok ? r.matchId ?? null : null;
  }

  /**
   * Matchmaking found nobody: a bot match ticket plus the server bot to play (economy/bots.ts).
   * null = local economy or no connection (the caller makes up a local opponent instead).
   */
  async startBotMatch(friendBot?: string): Promise<{ matchId: string; bot: (BotOpponent & { uid: string; play: { s: number } }) | null } | null> {
    if (!this.remote || !(await this.reconnectIfDown())) return null;
    const extra = await this.integrityArgs(null);
    const r = (await this.send({ action: 'startMatch', args: { mode: 'bot', ...extra, ...(friendBot ? { friendBot } : {}) } })) as { ok?: boolean; matchId?: string; bot?: BotOpponent & { uid: string; play: { s: number } } } | null;
    return r?.ok && r.matchId ? { matchId: r.matchId, bot: r.bot ?? null } : null;
  }

  /** Another player's profile (bots look the same); null offline or when the player is gone. */
  async profile(uid: string): Promise<PlayerProfile | null> {
    if (!this.remote) return null;
    const r = (await this.send({ action: 'profile', args: { uid } })) as { ok?: boolean; profile?: PlayerProfile } | null;
    return r?.ok && r.profile ? r.profile : null;
  }

  /** A server-signed loadout for matchmaking; null = local economy or no connection. */
  async issueLoadout(): Promise<string | null> {
    if (!this.remote) return null;
    const r = (await this.send({ action: 'issueLoadout' })) as { token?: string } | null;
    return r?.token ?? null;
  }

  /**
   * A match the app was closed in the middle of (C6), found at launch before sign-in finishes:
   * queued like an offline match, sent with the next load / reconnect. Once per match.
   */
  queueAbandon(ev: MatchEvent) {
    const p = this.p();
    if (!ev.matchId || p.pendingMatches.some((m) => m.matchId === ev.matchId)) return;
    p.pendingMatches = [...p.pendingMatches, ev].slice(-MAX_QUEUE);
    this.commit();
    if (this.remote) void this.flushQueue();
  }

  // ── random actions: the server decides ──────────────────────────────────
  async reportMatch(ev: MatchEvent): Promise<MatchReward> {
    const reward = await this.reportMatchRaw(ev);
    this.emitAction({ action: 'reportMatch', args: ev }, reward);
    return reward;
  }
  private async reportMatchRaw(ev: MatchEvent): Promise<MatchReward> {
    if (!this.remote) return this.engine.reportMatch(ev);
    let r = await this.send({ action: 'reportMatch', args: ev });
    // An online win waits for the opponent's report: ask again a few times (the server is idempotent).
    for (let i = 0; r && (r as MatchReward).pending && i < PENDING_RETRIES - 1; i++) {
      await new Promise((res) => setTimeout(res, PENDING_RETRY_MS));
      r = (await this.send({ action: 'reportMatch', args: ev })) ?? r;
    }
    if (r) return r as MatchReward;
    const p = this.p();
    if (ev.matchId && !p.pendingMatches.some((m) => m.matchId === ev.matchId)) {
      p.pendingMatches = [...p.pendingMatches, ev].slice(-MAX_QUEUE);
      this.commit();
    }
    return { ...NO_REWARD, queued: true };
  }
  openChest(i: number) { return this.rnd(() => this.engine.openChest(i), { action: 'openChest', args: { i } }); }
  spin() { return this.rnd(() => this.engine.spin(), { action: 'spin' }); }
  startSmash() { return this.rnd(() => this.engine.startSmash(), { action: 'startSmash' }); }
  smashHit() { return this.rnd(() => this.engine.smashHit(), { action: 'smashHit' }); }
  claimSmash() { return this.rnd(() => this.engine.claimSmash(), { action: 'claimSmash' }); }
  get spinReady() { return this.engine.spinReady; }
  get smashState() { return this.engine.smashState; }
  /** Swaps used today and left (read from the synced state; no call). */
  swapState() { return this.engine.swapState(); }
  openChallengePack() { return this.rnd(() => this.engine.openChallengePack(), { action: 'openChallengePack' }); }
  rerollChallenge(id: string) { return this.rnd(() => this.engine.rerollChallenge(id), { action: 'rerollChallenge', args: { id } }); }

  // ── internals ───────────────────────────────────────────────────────────
  private det<T extends Result>(local: () => T, req: EcoRequest): T {
    const r = this.detRaw(local, req);
    if (r.ok) this.emitAction(req, r);
    return r;
  }
  private async rnd<T extends Result>(local: () => T, req: EcoRequest): Promise<T> {
    const r = await this.rndRaw(local, req);
    if (r.ok) this.emitAction(req, r);
    return r;
  }
  private detRaw<T extends Result>(local: () => T, req: EcoRequest): T {
    if (!this.remote) return local();
    if (this.down) return this.offline<T>();
    // The state before the oldest prediction still waiting for the server (several can be in
    // flight: COLLECT NOW claims two rewards at once).
    const before = this.inFlight === 0 ? snapshotOf(this.p(), this.version) : null;
    const predicted = local();
    if (!predicted.ok) return predicted;
    if (before) this.rollbackTo = before;
    this.inFlight++;
    void this.send(req)
      .then((r) => {
        const res = r as Result | null;
        if (res && !res.ok) this.notify(res.reason);
        if (res === null && this.remote) {
          // It never reached the server (the connection had just dropped): undo every prediction
          // still waiting and say so once, instead of showing them done until a reconnect quietly
          // reverts them (QA B15). A newer server answer since then already holds the truth.
          const to = this.rollbackTo;
          if (to && this.version === to.version) {
            applySnapshot(this.p(), to);
            this.commit();
          }
          if (!this.rolledBack) this.notify(OFFLINE);
          this.rolledBack = true;
        }
      })
      .finally(() => {
        if (--this.inFlight > 0) return;
        this.rollbackTo = null;
        this.rolledBack = false;
      });
    return predicted;
  }

  private async rndRaw<T extends Result>(local: () => T, req: EcoRequest): Promise<T> {
    if (!this.remote) return local();
    if (this.down) return this.offline<T>();
    const r = await this.send(req);
    return (r ?? { ok: false, reason: OFFLINE }) as T;
  }

  /**
   * Before a match: after a failed call, try the server again (at most every RETRY_MS) rather than
   * play the match unticketed — one timeout used to make every later match pay nothing.
   * false = still no connection.
   */
  /** startMatch args for anti-cheat v2: a Play Integrity token bound to the match (and a nonce for bot matches). */
  private async integrityArgs(matchKey: string | null): Promise<Record<string, string>> {
    const nonce = matchKey ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('');
    const token = this.uid ? await integrityToken(this.uid, nonce) : null;
    return { ...(matchKey ? {} : { nonce }), ...(token ? { integrity: token } : {}) };
  }

  private async reconnectIfDown(): Promise<boolean> {
    if (!this.down) return true;
    const now = Date.now();
    if (now - this.lastRetry < RETRY_MS) return false;
    this.lastRetry = now;
    await this.load();
    return !this.down;
  }

  /** Refuses while offline and, at most every RETRY_MS, tries to reconnect in the background. */
  private offline<T>(): T {
    const now = Date.now();
    if (now - this.lastRetry >= RETRY_MS) {
      this.lastRetry = now;
      void this.load();
    }
    return { ok: false, reason: OFFLINE } as T;
  }

  /** Calls the server and applies its state. null = no connection (state untouched). */
  private async send(req: EcoRequest): Promise<unknown | null> {
    const t = this.remote;
    if (!t) return null;
    const seq = ++this.reqSeq;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const res = await Promise.race([
        t.call({ ...req, deviceId: this.deviceId }),
        new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error('timeout')), TIMEOUT_MS))),
      ]);
      if (this.remote !== t) return null; // signed out meanwhile
      // Back after a failed call (a timeout, not only a lost network — so no 'online' event):
      // send the matches queued meanwhile.
      if (this.down && req.action !== 'reportMatches') queueMicrotask(() => void this.flushQueue());
      this.setDown(false);
      // Another device took the account over (newest wins): this one stops playing. Only an answer
      // to a call sent after our latest claim finished counts — at launch, calls race the claim and
      // can come back with the old device, which used to show "Playing on another device" (QA B12).
      const stale = this.claiming || seq <= this.claimDoneSeq;
      if (res.state?.device && res.state.device !== this.deviceId && req.action !== 'claimDevice' && !stale) this.markReplaced();
      if (res.state.version >= this.version) {
        this.version = res.state.version;
        applySnapshot(this.p(), res.state);
        this.commit();
      }
      const tun = (res.result as { tunables?: unknown } | null)?.tunables;
      if (tun !== undefined && (req.action === 'load' || req.action === 'claimDevice')) setLiveTunables(coerceTunables(tun));
      return res.result;
    } catch {
      if (this.remote === t) this.setDown(true);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ── analytics hook (native/telemetry.ts): every action the player took that went through ──
  private actionFns = new Set<(req: EcoRequest, result: unknown) => void>();
  /** Called after each successful player action and every match report; returns an unsubscribe. */
  onAction(fn: (req: EcoRequest, result: unknown) => void) {
    this.actionFns.add(fn);
    return () => this.actionFns.delete(fn);
  }
  private emitAction(req: EcoRequest, result: unknown) {
    this.actionFns.forEach((fn) => {
      try {
        fn(req, result);
      } catch {
        /* analytics must never break the game */
      }
    });
  }

  private notify(msg: string) {
    this.notices.forEach((fn) => fn(msg));
  }
}
