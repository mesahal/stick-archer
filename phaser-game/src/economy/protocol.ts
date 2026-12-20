import { MATCH } from '../config';
import { ARCHER_IDS, ArcherId, CHEST_SLOTS, DEALS, isArrowId, isBowId, TOURS, WILD_RARITIES } from './data';
import { issueTicket, judgeOnline, MATCH_TTL_MS, MatchDoc, PendingWin, recordOutcome, registerOnline, settlePending, takeTicket, Ticket, TICKET_TTL_MS } from './anticheat';
import { activeFlag, AntiCheatConfig, countPair, DEFAULT_ANTICHEAT, detectCheat, Flag, FLAG_MS, IntegrityResult, Limit, logBotMatch, pairCapped, pairsToday } from './guard';
import { Economy, EcoProfile, MatchEvent, MatchReward } from './economy';
import { LOADOUT_TTL_MS, LoadoutClaim } from './loadout';
import { EcoSnapshot, applySnapshot, freshSnapshot, snapshotOf } from './snapshot';
import { Bot, BOT_BOARD_DAILY_CAP, botOpponent, pickBot, RECENT_BOTS, skillCapFor } from './bots';
import { skillOnTheWire } from './botLife';
import { isAdPlacement } from './ads';
import { isProductId, PurchaseDoc } from './purchases';
import { powerOf } from './stats';
import { defaultTunables, Tunables } from './tunables';

/** Bot match records are stored as `b-<ticket id>` so they can never collide with a Photon room id. */
export const botRecordId = (ticketId: string) => `b-${ticketId}`;
export const isBotRecordId = (id: string) => id.startsWith('b-');

export type EcoAction =
  | 'load' | 'selectArcher' | 'selectTour' | 'unlock' | 'upgrade' | 'claimTimedChest' | 'startChest'
  | 'buyCoinBundle' | 'buyPickCards' | 'buyGemCards' | 'refreshDeals' | 'claimChallenge' | 'claimAchievement'
  | 'reportMatch' | 'reportMatches' | 'openChest' | 'rerollChallenge' | 'openChallengePack'
  /** Bows and arrows (ECONOMY.md §4.6). */
  | 'equipBow' | 'equipArrow' | 'buyGearDeal'
  /** Shop storefront: wild cards, coin packs, gear packs (known contents; docs/ECONOMY.md §9.8). */
  | 'buyWildCard' | 'buyCoinPack' | 'buyGearPack'
  /** Real-money purchases (docs/superpowers/specs/2026-12-07-play-billing-design.md). */
  | 'redeemPurchase' | 'ackRefund'
  /** Last week's league prize (economy/league.ts): the function reads the rank from the closed board. */
  | 'claimLeaguePrize'
  /** Rewarded ads (docs/superpowers/specs/2026-12-07-rewarded-ads-design.md). */
  | 'requestAdTicket' | 'grantAdReward'
  /** Spin & Win and Daily Target Smash (ECONOMY.md §9.6, §9.7). */
  | 'spin' | 'startSmash' | 'smashHit' | 'claimSmash'
  /** Anti-cheat: a match ticket / online registration, and a claim for a signed loadout. */
  | 'startMatch' | 'issueLoadout'
  /** Friends, gifts, private-duel invites — socialServer.ts (the function routes them). */
  | 'social' | 'friendRequest' | 'respondFriend' | 'removeFriend' | 'sendGift' | 'claimGifts' | 'invite' | 'respondInvite' | 'cancelInvite'
  /** Another player's card — handled in functions/src/index.ts (read-only), never by runAction. */
  | 'profile'
  /** Account moves — handled in functions/src/index.ts (Firestore), never by runAction. */
  | 'transferOut' | 'transferIn'
  /** One device per account: this device takes the account over (newest wins). */
  | 'claimDevice';

/** `deviceId`: this install's id; once a device has claimed the account, only it may play. */
export interface EcoRequest { action: EcoAction; args?: unknown; deviceId?: string }

/** What a replaced device is told; the client shows the "playing on another device" screen. */
export const OTHER_DEVICE = 'Your account is playing on another device';

/**
 * Another device has taken this account over and this request isn't the one taking it back.
 * Such a device may only report matches, and those count as abandons.
 */
export function isStaleDevice(prev: EcoSnapshot | null, req: EcoRequest) {
  return req.action !== 'claimDevice' && !!prev?.device && req.deviceId !== prev.device;
}
export interface EcoResponse { result: unknown; state: EcoSnapshot }

/** Actions whose outcome depends on a roll — the device never predicts these. */
export const RANDOM_ACTIONS: ReadonlySet<EcoAction> = new Set(['reportMatch', 'reportMatches', 'openChest', 'rerollChallenge', 'openChallengePack', 'spin', 'startSmash', 'smashHit', 'claimSmash']);

export class ArgError extends Error {}

export interface ActionContext {
  /** matches/{id} docs this call needs (matchIdsNeeded); null = doesn't exist. */
  matches?: Record<string, MatchDoc | null>;
  /** The owner-editable numbers (config/economy, tunables.ts); absent = the defaults. A signed-in device is sent them on load. */
  tunables?: Tunables;
  /** The server bots, for startMatch mode 'bot' (botsNeeded); absent = no server bots. */
  bots?: Bot[];
  /** Server bots on the caller's friend list (a challenge to a friend the server plays). */
  friendBotIds?: string[];
  /** config/anticheat (guard.readConfig); absent = DEFAULT_ANTICHEAT. */
  config?: AntiCheatConfig;
  /** The Play Integrity verdict the function decoded for this startMatch. */
  integrity?: IntegrityResult;
  /** For redeemPurchase: Google Play confirmed the purchase (the function checked); the ledger doc if the token was redeemed before. */
  purchase?: { ledger: PurchaseDoc | null };
  /** For requestAdTicket: the one-time id the function minted. For grantAdReward: the ad network confirmed this ticket for this account (the function checked adEarned). */
  ad?: { ticketId?: string; earned?: boolean };
  /** For claimLeaguePrize: the caller's place on that week's closed board, read by the function. */
  league?: { week: number; rank: number; wins: number };
  /** The owner deleted flags/{uid}: drop the snapshot's flag. */
  flagCleared?: boolean;
}

/** One bot match result for the bot's own record (the function writes bots/{id}). */
export interface BotResult {
  botId: string;
  botWon: boolean;
  /** [player, bot] — the player's view of the final score. */
  scores: [number, number];
}

/** A finished match that belongs in the player's history (practice vs the computer does not). */
export interface FinishedMatch {
  opponentUid?: string;
  botId?: string;
  won: boolean;
  /** [me, opponent] */
  scores: [number, number];
  at: number;
}

/** Does this call need the server bots read first? */
export function botsNeeded(req: EcoRequest): boolean {
  return req.action === 'startMatch' && rec(req.args).mode === 'bot';
}
export interface RunOutput extends EcoResponse {
  /** matches/{id} docs to write in the same transaction. */
  matchWrites: Record<string, MatchDoc>;
  /** Wins paid by this call that the weekly leaderboard counts (league.ts): verified online wins,
   * and wins against server bots up to a daily cap. */
  rankedWins: number;
  /** Coins those ranked wins paid: the weekly board's score. */
  rankedCoins: number;
  /** Finished matches against server bots, for the bots' own records. */
  botResults: BotResult[];
  /** Matches this call finished for the player's history ring (index.ts writes the names). */
  finished: FinishedMatch[];
  /** A cheat flag set by this call: the function writes flags/{uid}. */
  newFlag?: Flag;
  /** purchases/{sha256(token)} ledger docs to write in the same transaction, keyed by purchase token. */
  purchaseWrites?: Record<string, PurchaseDoc>;
  /** adEarned/{id} to delete in the same transaction once its ticket is paid. */
  adEarnedConsumed?: string;
}
export type { LoadoutClaim };

const NO_REWARD: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null };

const MAX_SCORE = MATCH.scoreToWin;
const rec = (a: unknown) => (a && typeof a === 'object' ? (a as Record<string, unknown>) : {});
const int = (v: unknown, lo: number, hi: number, name: string) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) throw new ArgError(`bad ${name}`);
  return v;
};
const str = (v: unknown, max: number, name: string) => {
  if (typeof v !== 'string' || !v || v.length > max) throw new ArgError(`bad ${name}`);
  return v;
};
const archer = (v: unknown): ArcherId => {
  if (!ARCHER_IDS.includes(v as ArcherId)) throw new ArgError('bad archer');
  return v as ArcherId;
};

/**
 * transferIn: the guest's economy replaces the account's. The version moves past both, so a
 * device that already showed the account's snapshot accepts the moved one (remote.ts ignores
 * older versions).
 */
export function transferredState(from: EcoSnapshot, into: EcoSnapshot | null): EcoSnapshot {
  return { ...structuredClone(from), version: Math.max(from.version, into?.version ?? 0) + 1 };
}

export function parseMatch(a: unknown): MatchEvent {
  const r = rec(a);
  if (r.mode !== 'online' && r.mode !== 'bot' && r.mode !== 'cpu' && r.mode !== 'friend') throw new ArgError('bad mode');
  if (typeof r.won !== 'boolean') throw new ArgError('bad won');
  const scores = Array.isArray(r.scores) ? r.scores : [];
  if (scores.length !== 2) throw new ArgError('bad scores');
  if (r.abandon !== undefined && (r.abandon !== true || r.won)) throw new ArgError('bad abandon');
  return {
    ...(r.abandon ? { abandon: true as const } : {}),
    mode: r.mode,
    won: r.won,
    matchId: str(r.matchId, 64, 'matchId'),
    scores: [int(scores[0], 0, MAX_SCORE, 'score'), int(scores[1], 0, MAX_SCORE, 'score')],
    headshots: int(r.headshots, 0, 50, 'headshots'),
    birds: int(r.birds, 0, 50, 'birds'),
  };
}

const onlineId = (e: unknown) => {
  const r = rec(e);
  return (r.mode === 'online' || r.mode === 'friend') && typeof r.matchId === 'string' ? [r.matchId] : [];
};

/** What the integrity token's request hash binds to: the online match id, or the bot match's nonce. */
export function matchKeyOf(req: EcoRequest): string | null {
  if (req.action !== 'startMatch') return null;
  const a = rec(req.args);
  if ((a.mode === 'online' || a.mode === 'friend') && typeof a.matchId === 'string') return a.matchId;
  if (a.mode === 'bot' && typeof a.nonce === 'string' && a.nonce.length <= 64) return a.nonce;
  return null;
}

/** The matches/* docs the server must read before runAction. */
export function matchIdsNeeded(prev: EcoSnapshot | null, req: EcoRequest): string[] {
  const ids = (prev?.pendingWins ?? []).map((p) => p.matchId);
  const a = rec(req.args);
  if (req.action === 'startMatch' || req.action === 'reportMatch') ids.push(...onlineId(a));
  if (req.action === 'reportMatches' && Array.isArray(a.events)) a.events.slice(0, 20).forEach((e) => ids.push(...onlineId(e)));
  return [...new Set(ids)].slice(0, 30);
}

/**
 * The server's whole economy logic, pure: previous snapshot (null = new player) + request + the
 * match docs it needs → new snapshot, the engine's result and match docs to write.
 * functions/src/index.ts wraps it in a Firestore transaction.
 */
/** The server's engine over a stored snapshot (social features on: the player has an account). */
export function engineFor(prev: EcoSnapshot | null, uid: string, now: number, rng: () => number, tun: Tunables = defaultTunables()) {
  const base = prev ?? freshSnapshot();
  const prof: EcoProfile = { ...freshSnapshot(), activeMatchId: null, localUid: uid } as EcoProfile;
  applySnapshot(prof, base);
  const eco = new Economy(() => prof, () => {}, () => now, rng, () => true, () => tun);
  eco.ensureDaily();
  return { base, prof, eco };
}

export function runAction(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, linked: boolean, ctx: ActionContext = {}): RunOutput {
  const stale = isStaleDevice(prev, req);
  if (stale && req.action !== 'reportMatch' && req.action !== 'reportMatches') {
    // Replaced by a newer device: nothing changes; the answer carries the state so it can tell.
    return { result: { ok: false, reason: OTHER_DEVICE, otherDevice: true }, state: prev!, matchWrites: {}, rankedWins: 0, rankedCoins: 0, botResults: [], finished: [] };
  }
  // A replaced device's match ended when the account moved: a loss, no rewards, conceding.
  const parse = (e: unknown): MatchEvent => {
    const ev = parseMatch(e);
    return stale ? { ...ev, won: false, abandon: true } : ev;
  };
  let device = prev?.device;
  const { base, prof, eco } = engineFor(prev, uid, now, rng, ctx.tunables);
  // Records of matches against server bots live under `b-<ticket id>` and are written only here, after the match is
  // settled. A client can name that id in an online report, so such ids are never loaded or written on its behalf:
  // otherwise a settled bot match could be replayed as an online duel whose "opponent" never reports.
  const matches: Record<string, MatchDoc | null> = Object.fromEntries(Object.entries(ctx.matches ?? {}).filter(([id]) => !isBotRecordId(id)));
  const matchWrites: Record<string, MatchDoc> = {};
  const purchaseWrites: Record<string, PurchaseDoc> = {};
  let adEarnedConsumed: string | undefined;
  const putMatch = (id: string, d: MatchDoc) => {
    if (isBotRecordId(id)) return;
    matches[id] = d;
    matchWrites[id] = d;
  };
  /** The server's own write of a bot match record (admin panel: Games). Never read back by the referee. */
  const putBotRecord = (ticket: Ticket, ev: MatchEvent, paid: MatchReward, pays: boolean) => {
    const bot = ticket.botId!;
    const id = botRecordId(ticket.id);
    const startedAt = ticket.issuedAt;
    matchWrites[id] = {
      players: [uid, bot],
      joined: { [uid]: startedAt, [bot]: startedAt },
      reports: { [uid]: { won: ev.won, scores: ev.scores, headshots: ev.headshots ?? 0, birds: ev.birds ?? 0, at: now, ...(ev.abandon ? { conceded: true as const } : {}) } },
      mode: ticket.friendly ? 'friend' : 'bot',
      createdAt: startedAt,
      endedAt: now,
      winner: ev.won && !ev.abandon ? uid : bot,
      reason: ev.abandon ? 'abandon' : 'score',
      payouts: { [uid]: { verdict: pays ? (ev.won ? 'payWin' : 'payLoss') : 'stats', coins: paid.coins, xp: paid.xp, at: now } },
      expireAt: now + MATCH_TTL_MS,
    };
  };
  let tickets: Ticket[] = base.tickets ?? [];
  let pendingWins: PendingWin[] = base.pendingWins ?? [];
  // The weekly board counts public online duels and (capped) wins against server bots — never
  // practice or friend duels.
  let rankedWins = 0;
  let rankedCoins = 0;
  const botResults: BotResult[] = [];
  const finished: FinishedMatch[] = [];
  let recentBots: string[] = base.recentBots ?? [];
  const today = Math.floor(now / 86_400_000);
  let boardBot = base.boardBot?.day === today ? base.boardBot : { day: today, n: 0 };

  // Anti-cheat v2 (guard.ts): config, per-opponent counts, bot log, flag, integrity.
  const cfg = ctx.config ?? DEFAULT_ANTICHEAT;
  let pairs = pairsToday(base.pairs, today);
  let botLog = base.botLog ?? [];
  let flag = ctx.flagCleared ? undefined : base.flag;
  let newFlag: Flag | undefined;
  let lastIntegrity = base.lastIntegrity;
  const enforceIntegrity = cfg.integrity === 'enforce';
  /** The limit for one paid match, in the spec's order; undefined = pay in full. */
  const limitFor = (opp: string | undefined, bot: boolean, integrity: string | undefined): Limit | undefined => {
    if (opp && pairCapped(pairs, opp, cfg.pairLimit)) return 'pair';
    if (bot && cfg.detect === 'enforce' && activeFlag(flag, now)) return 'flag';
    if (enforceIntegrity && integrity !== 'ok') return 'integrity';
    return undefined;
  };
  const onlineIntegrity = () => (lastIntegrity && now - lastIntegrity.at < TICKET_TTL_MS ? lastIntegrity.verdict : undefined);
  const opponentOf = (d: MatchDoc) => d.players.find((p) => p !== uid)!;
  const opponentIn = (id: string) => matches[id]?.players.find((p) => p !== uid);
  /** Pays one decided online match (payLoss/payWin) through the limits. */
  const payOnline = (ev: MatchEvent, won: boolean): MatchReward => {
    if (ev.mode !== 'online') return eco.reportMatch({ ...ev, won }); // friendly duels: XP only already
    const opp = opponentIn(ev.matchId!);
    const lim = limitFor(opp, false, onlineIntegrity());
    if (!lim && opp) pairs = countPair(pairs, opp);
    return eco.reportMatch({ ...ev, won }, lim ? { xpOnly: lim } : {});
  };

  // Held online wins that can be decided now (anti-cheat spec §3).
  const settled: Record<string, MatchReward> = {};
  pendingWins = pendingWins.filter((p) => {
    const v = settlePending(p, matches[p.matchId] ?? null, uid, now);
    if (v === 'wait') return true;
    const paid = v === 'drop' ? eco.recordResult(p.matchId, true) : payOnline(p.event, v === 'payWin');
    if (v === 'payWin' && p.event.mode === 'online') {
      rankedWins++;
      rankedCoins += paid.coins;
    }
    settled[p.matchId] = paid;
    const held = matches[p.matchId];
    if (held) putMatch(p.matchId, recordOutcome(held, uid, { verdict: v === 'payWin' ? 'payWin' : 'payLoss', coins: paid.coins, xp: paid.xp, won: true, timedOut: !held.reports[opponentOf(held)] }, now));
    return false;
  });

  const report = (ev: MatchEvent): MatchReward => {
    const id = ev.matchId!;
    if (settled[id]) return settled[id]!;
    if (ev.mode !== 'online' && ev.mode !== 'friend') {
      const ticket = ev.mode === 'bot' ? tickets.find((x) => x.id === id && x.mode === 'bot') : undefined;
      const botId = ticket?.botId;
      const t = takeTicket(tickets, id, ev.mode, now);
      tickets = t.tickets;
      const pays = t.verdict === 'pay' && !ev.abandon;
      // Every settled match against a server bot also leaves a record (admin panel: Games), whatever it paid.
      const done = (paid: MatchReward): MatchReward => {
        if (ticket && botId && ev.mode === 'bot') putBotRecord(ticket, ev, paid, pays);
        return paid;
      };
      // A server bot's record takes every real result, a player leaving included (the bot won).
      if (botId && (pays || ev.abandon)) {
        botResults.push({ botId, botWon: !ev.won, scores: ev.scores });
        finished.push({ botId, won: ev.won, scores: ev.scores, at: now });
      }
      // A challenge to a friend the server plays: XP only, like a duel with a human friend; nothing else counts.
      if (ticket?.friendly) {
        if (!pays) return done(eco.recordResult(id, ev.won));
        return done(eco.reportMatch({ ...ev, mode: 'friend' }));
      }
      let botRanked = false;
      if (botId && pays && ev.won && boardBot.n < BOT_BOARD_DAILY_CAP) {
        rankedWins++;
        botRanked = true;
        boardBot = { day: today, n: boardBot.n + 1 };
      }
      // Leaving a bot match: a loss, never paid (C4/C6), but the ticket is used up.
      if (!pays) return done(eco.recordResult(id, ev.won));
      if (ev.mode !== 'bot') return eco.reportMatch(ev); // practice: the engine pays nothing
      botLog = logBotMatch(botLog, { at: now, won: ev.won, scores: ev.scores, ms: now - (ticket?.issuedAt ?? now), headshots: ev.headshots });
      const why = detectCheat(botLog, now);
      if (why && !activeFlag(flag, now)) {
        flag = { until: now + FLAG_MS, reason: why };
        newFlag = flag;
      }
      const lim = limitFor(botId, true, ticket?.integrity);
      if (!lim && botId) pairs = countPair(pairs, botId);
      const paid = eco.reportMatch(ev, lim ? { xpOnly: lim } : {});
      if (botRanked) rankedCoins += paid.coins;
      return done(paid);
    }
    const j = judgeOnline(matches[id] ?? null, uid, { won: ev.won, scores: ev.scores, headshots: ev.headshots, birds: ev.birds, at: now, ...(ev.abandon ? { conceded: true as const } : {}) }, now);
    if (j.doc && j.doc !== matches[id]) putMatch(id, j.doc);
    const paid = payJudged(ev, id, j.verdict);
    finished.push({ opponentUid: opponentIn(id) ?? matches[id]?.players.find((p) => p !== uid), won: ev.won, scores: ev.scores, at: now });
    // Logging only: what this report paid, and how the match ended.
    if (j.doc) putMatch(id, recordOutcome(matches[id] ?? j.doc, uid, { verdict: j.verdict, coins: paid.coins, xp: paid.xp, won: ev.won, abandon: ev.abandon, mode: ev.mode === 'friend' ? 'friend' : 'online' }, now));
    return paid;
  };

  const payJudged = (ev: MatchEvent, id: string, verdict: ReturnType<typeof judgeOnline>['verdict']): MatchReward => {
    // Left or dropped: the report concedes (the opponent's win can pay now), the loss pays nothing.
    if (ev.abandon) return eco.recordResult(id, false);
    switch (verdict) {
      case 'stats':
        return eco.recordResult(id, ev.won);
      case 'payLoss':
        return payOnline(ev, false);
      case 'payWin':
        pendingWins = pendingWins.filter((p) => p.matchId !== id);
        {
          const paid = payOnline(ev, true);
          if (ev.mode === 'online') {
            rankedWins++;
            rankedCoins += paid.coins;
          }
          return paid;
        }
      case 'pending':
        if (!pendingWins.some((p) => p.matchId === id)) pendingWins = [...pendingWins, { matchId: id, event: ev, at: now }];
        return { ...NO_REWARD, pending: true };
    }
  };

  const a = rec(req.args);
  let result: unknown;
  switch (req.action) {
    // The numbers the server pays with, so this device draws the same prices (it reads them on load and when it claims the account).
    case 'load': result = { ok: true, ...(ctx.tunables ? { tunables: ctx.tunables } : {}) }; break;
    case 'selectArcher': result = eco.selectArcher(archer(a.id)); break;
    case 'selectTour': result = eco.selectTour(int(a.i, 0, TOURS.length - 1, 'tour')); break;
    case 'unlock': {
      if (a.route !== 'coins' && a.route !== 'gems') throw new ArgError('bad route');
      result = eco.unlock(archer(a.id), a.route);
      break;
    }
    case 'upgrade': result = eco.upgrade(archer(a.id)); break;
    case 'equipBow': {
      if (!isBowId(a.id)) throw new ArgError('bad bow');
      result = eco.equipBow(a.id);
      break;
    }
    case 'equipArrow': {
      if (!isArrowId(a.id)) throw new ArgError('bad arrow');
      result = eco.equipArrow(a.id);
      break;
    }
    case 'claimTimedChest': {
      if (a.kind !== 'hourly') throw new ArgError('bad kind');
      result = eco.claimTimedChest(a.kind);
      break;
    }
    case 'startChest': result = eco.startChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'openChest': result = eco.openChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'buyCoinBundle': result = eco.buyCoinBundle(); break;
    case 'buyPickCards': result = eco.buyPickCards(archer(a.id)); break;
    case 'buyGemCards': result = eco.buyGemCards(); break;
    case 'buyGearDeal': result = eco.buyGearDeal(); break;
    case 'buyWildCard': {
      const rarity = WILD_RARITIES.find((r) => r === a.rarity);
      if (!rarity) throw new ArgError('bad rarity');
      result = eco.buyWildCard(rarity, archer(a.id));
      break;
    }
    case 'buyCoinPack': result = eco.buyCoinPack(int(a.i, 0, DEALS.coinPacks.length - 1, 'pack')); break;
    case 'buyGearPack': {
      const pack = a.pack === undefined ? 0 : int(a.pack, 0, 2, 'pack');
      if (a.kind === 'bow' && isBowId(a.id)) result = eco.buyGearPack('bow', a.id, pack);
      else if (a.kind === 'arrow' && isArrowId(a.id)) result = eco.buyGearPack('arrow', a.id, pack);
      else throw new ArgError('bad gear');
      break;
    }
    case 'redeemPurchase': {
      if (!isProductId(a.productId)) throw new ArgError('bad product');
      const token = str(a.token, 4096, 'token');
      const archerId = a.archerId == null ? null : archer(a.archerId);
      const p = ctx.purchase;
      if (!p) throw new ArgError('purchase not verified');
      if (p.ledger) {
        result = p.ledger.uid === uid ? { ok: true, alreadyProcessed: true, grant: p.ledger.grant } : { ok: false, reason: 'Purchase token already used' };
        break;
      }
      const g = eco.grantPurchase(a.productId, archerId);
      result = g;
      if (g.ok) purchaseWrites[token] = { uid, productId: a.productId, token, grant: g.grant, archerId: g.archerId, createdAt: now, voidedAt: null, taken: null };
      break;
    }
    case 'ackRefund': result = eco.ackRefund(); break;
    case 'claimLeaguePrize': {
      const week = int(a.week, 0, 1_000_000, 'week');
      const l = ctx.league;
      if (!l || l.week !== week) {
        result = { ok: false, reason: 'You had no ranked wins that week' };
        break;
      }
      // A flagged account is paid nothing until the flag ends (anti-cheat v2).
      result = activeFlag(flag, now) ? { ok: false, reason: 'Prizes are paused for this account' } : eco.claimLeaguePrize(week, l.rank, l.wins);
      break;
    }
    case 'requestAdTicket': {
      if (!isAdPlacement(a.placement)) throw new ArgError('bad placement');
      const ref = str(a.ref, 64, 'ref');
      const id = ctx.ad?.ticketId;
      if (!id) throw new ArgError('no ticket');
      result = eco.adRequest(a.placement, ref, id);
      break;
    }
    case 'grantAdReward': {
      if (!isAdPlacement(a.placement)) throw new ArgError('bad placement');
      const id = str(a.ticketId, 64, 'ticket');
      if (ctx.ad?.earned !== true) {
        result = { ok: false, pending: true, reason: 'Ad not confirmed yet' };
        break;
      }
      const g = eco.adGrant(a.placement, id);
      result = g;
      if (g.ok) adEarnedConsumed = id;
      break;
    }
    case 'spin': result = eco.spin(); break;
    case 'startSmash': result = eco.startSmash(); break;
    case 'smashHit': result = eco.smashHit(); break;
    case 'claimSmash': result = eco.claimSmash(); break;
    case 'refreshDeals': result = eco.refreshDeals(); break;
    case 'claimChallenge': result = eco.claimChallenge(str(a.id, 40, 'challenge')); break;
    case 'rerollChallenge': result = eco.rerollChallenge(str(a.id, 40, 'challenge')); break;
    case 'openChallengePack': result = eco.openChallengePack(); break;
    case 'claimAchievement': result = eco.claimAchievement(str(a.id, 40, 'achievement'), linked); break;
    case 'reportMatch': result = report(parse(a)); break;
    case 'reportMatches': {
      const evs = Array.isArray(a.events) ? a.events : null;
      if (!evs || evs.length > 20) throw new ArgError('bad events');
      result = evs.map((e) => report(parse(e)));
      break;
    }
    case 'startMatch': {
      if (a.mode === 'online' || a.mode === 'friend') {
        const id = str(a.matchId, 64, 'matchId');
        const opp = str(a.opponentUid, 128, 'opponent');
        if (opp === uid) throw new ArgError('bad opponent');
        const d = registerOnline(matches[id] ?? null, uid, opp, now, a.mode);
        if (d) putMatch(id, d);
        // A public online duel uses up the equipped bow and arrow (ECONOMY.md §4.6); a friendly one doesn't.
        if (d && a.mode === 'online') eco.useGear();
        if (d && ctx.integrity) lastIntegrity = { verdict: ctx.integrity.verdict, at: now };
        result = d ? { ok: true, matchId: id } : { ok: false, reason: 'Not your match' };
      } else if (a.mode === 'cpu' || a.mode === 'bot') {
        // Unique per player: the version changes on every write; the random part hides the pattern.
        const id = `t${now.toString(36)}${base.version.toString(36)}${Math.floor(rng() * 2 ** 40).toString(36)}`;
        // Matchmaking found nobody: hand out a server bot near the player's Power.
        // A rematch is against the bot just played (only that one, so it can't be used to pick a
        // weak bot); if it's gone, a ticket with no bot rather than a new one behind the old name.
        const last = recentBots[recentBots.length - 1];
        // A challenge to a friend the server plays: that bot only, and only if it is on my friend list.
        const friendBot = a.mode === 'bot' && typeof a.friendBot === 'string' ? a.friendBot : null;
        if (friendBot && !(ctx.friendBotIds ?? []).includes(friendBot)) throw new ArgError('bad friend');
        const bot = a.mode !== 'bot' || !ctx.bots?.length
          ? null
          : friendBot
            ? ctx.bots.find((b) => b.id === friendBot) ?? null
            : a.rematch === true
              ? ctx.bots.find((b) => b.id === last) ?? null
              : pickBot(ctx.bots, powerOf(prof.character, eco.archer(prof.character).level, eco.gear), recentBots, rng, now, skillCapFor(prof.wins, prof.losses));
        if (a.mode === 'bot') eco.useGear();
        tickets = issueTicket(tickets, a.mode, id, now, bot?.id, a.mode === 'bot' ? ctx.integrity?.verdict : undefined, !!friendBot && !!bot);
        if (bot && !friendBot) recentBots = [...recentBots.filter((b) => b !== bot.id), bot.id].slice(-RECENT_BOTS);
        result = { ok: true, matchId: id, ...(bot ? { bot: { ...botOpponent(bot.doc), uid: bot.id, play: { s: skillOnTheWire(bot.doc, now, rng) } } } : {}) };
      } else throw new ArgError('bad mode');
      break;
    }
    case 'claimDevice':
      device = str(req.deviceId, 64, 'deviceId');
      result = { ok: true, ...(ctx.tunables ? { tunables: ctx.tunables } : {}) };
      break;
    case 'issueLoadout': {
      const claim: LoadoutClaim = { uid, archer: prof.character, level: eco.archer(prof.character).level, ...eco.gear, exp: now + LOADOUT_TTL_MS };
      result = { ok: true, claim };
      break;
    }
    default:
      throw new ArgError(`unknown action ${String(req.action)}`);
  }
  const boardOut = boardBot.n > 0 ? boardBot : undefined;
  return {
    result,
    state: snapshotOf(prof, base.version + 1, { tickets, pendingWins, device, recentBots, boardBot: boardOut, pairs, botLog, flag, lastIntegrity, recent: base.recent }),
    matchWrites,
    rankedWins,
    rankedCoins,
    botResults,
    finished,
    ...(newFlag ? { newFlag } : {}),
    ...(Object.keys(purchaseWrites).length ? { purchaseWrites } : {}),
    ...(adEarnedConsumed ? { adEarnedConsumed } : {}),
  };
}
