import { MATCH } from '../config';
import { ARCHER_IDS, ArcherId, CHEST_SLOTS, TOURS } from './data';
import { issueTicket, judgeOnline, MatchDoc, PendingWin, registerOnline, settlePending, takeTicket, Ticket } from './anticheat';
import { Economy, EcoProfile, MatchEvent, MatchReward } from './economy';
import { LOADOUT_TTL_MS, LoadoutClaim } from './loadout';
import { EcoSnapshot, applySnapshot, freshSnapshot, snapshotOf } from './snapshot';

export type EcoAction =
  | 'load' | 'selectArcher' | 'selectTour' | 'unlock' | 'upgrade' | 'claimTimedChest' | 'startChest'
  | 'buyCoinBundle' | 'buyPickCards' | 'buyGemCards' | 'refreshDeals' | 'claimChallenge' | 'claimAchievement'
  | 'reportMatch' | 'reportMatches' | 'openChest' | 'skipChest' | 'rerollChallenge'
  /** Anti-cheat: a match ticket / online registration, and a claim for a signed loadout. */
  | 'startMatch' | 'issueLoadout'
  /** Friends, gifts, private-duel invites — socialServer.ts (the function routes them). */
  | 'social' | 'friendRequest' | 'respondFriend' | 'removeFriend' | 'sendGift' | 'claimGifts' | 'invite' | 'respondInvite' | 'cancelInvite'
  /** Account moves — handled in functions/src/index.ts (Firestore), never by runAction. */
  | 'transferOut' | 'transferIn';

export interface EcoRequest { action: EcoAction; args?: unknown }
export interface EcoResponse { result: unknown; state: EcoSnapshot }

/** Actions whose outcome depends on a roll — the device never predicts these. */
export const RANDOM_ACTIONS: ReadonlySet<EcoAction> = new Set(['reportMatch', 'reportMatches', 'openChest', 'skipChest', 'rerollChallenge']);

export class ArgError extends Error {}

export interface ActionContext {
  /** matches/{id} docs this call needs (matchIdsNeeded); null = doesn't exist. */
  matches?: Record<string, MatchDoc | null>;
}
export interface RunOutput extends EcoResponse {
  /** matches/{id} docs to write in the same transaction. */
  matchWrites: Record<string, MatchDoc>;
  /** Verified online wins paid by this call — the weekly leaderboard counts these (league.ts). */
  rankedWins: number;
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
  return {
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
export function engineFor(prev: EcoSnapshot | null, uid: string, now: number, rng: () => number) {
  const base = prev ?? freshSnapshot();
  const prof: EcoProfile = { ...freshSnapshot(), activeMatchId: null, localUid: uid } as EcoProfile;
  applySnapshot(prof, base);
  const eco = new Economy(() => prof, () => {}, () => now, rng, () => true);
  eco.ensureDaily();
  return { base, prof, eco };
}

export function runAction(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, linked: boolean, ctx: ActionContext = {}): RunOutput {
  const { base, prof, eco } = engineFor(prev, uid, now, rng);
  const matches: Record<string, MatchDoc | null> = { ...(ctx.matches ?? {}) };
  const matchWrites: Record<string, MatchDoc> = {};
  const putMatch = (id: string, d: MatchDoc) => {
    matches[id] = d;
    matchWrites[id] = d;
  };
  let tickets: Ticket[] = base.tickets ?? [];
  let pendingWins: PendingWin[] = base.pendingWins ?? [];
  // Only public online duels rank: never practice, disguised bots ('bot') or friend duels.
  let rankedWins = 0;

  // Held online wins that can be decided now (anti-cheat spec §3).
  const settled: Record<string, MatchReward> = {};
  pendingWins = pendingWins.filter((p) => {
    const v = settlePending(p, matches[p.matchId] ?? null, uid, now);
    if (v === 'wait') return true;
    if (v === 'payWin' && p.event.mode === 'online') rankedWins++;
    settled[p.matchId] = v === 'drop' ? eco.recordResult(p.matchId, true) : eco.reportMatch({ ...p.event, won: v === 'payWin' });
    return false;
  });

  const report = (ev: MatchEvent): MatchReward => {
    const id = ev.matchId!;
    if (settled[id]) return settled[id]!;
    if (ev.mode !== 'online' && ev.mode !== 'friend') {
      const t = takeTicket(tickets, id, ev.mode, now);
      tickets = t.tickets;
      return t.verdict === 'pay' ? eco.reportMatch(ev) : eco.recordResult(id, ev.won);
    }
    const j = judgeOnline(matches[id] ?? null, uid, { won: ev.won, scores: ev.scores, headshots: ev.headshots, birds: ev.birds, at: now }, now);
    if (j.doc && j.doc !== matches[id]) putMatch(id, j.doc);
    switch (j.verdict) {
      case 'stats':
        return eco.recordResult(id, ev.won);
      case 'payLoss':
        return eco.reportMatch({ ...ev, won: false });
      case 'payWin':
        pendingWins = pendingWins.filter((p) => p.matchId !== id);
        if (ev.mode === 'online') rankedWins++;
        return eco.reportMatch({ ...ev, won: true });
      case 'pending':
        if (!pendingWins.some((p) => p.matchId === id)) pendingWins = [...pendingWins, { matchId: id, event: ev, at: now }];
        return { ...NO_REWARD, pending: true };
    }
  };

  const a = rec(req.args);
  let result: unknown;
  switch (req.action) {
    case 'load': result = { ok: true }; break;
    case 'selectArcher': result = eco.selectArcher(archer(a.id)); break;
    case 'selectTour': result = eco.selectTour(int(a.i, 0, TOURS.length - 1, 'tour')); break;
    case 'unlock': {
      if (a.route !== 'coins' && a.route !== 'gems' && a.route !== 'cards') throw new ArgError('bad route');
      result = eco.unlock(archer(a.id), a.route);
      break;
    }
    case 'upgrade': result = eco.upgrade(archer(a.id)); break;
    case 'claimTimedChest': {
      if (a.kind !== 'hourly' && a.kind !== 'twelve') throw new ArgError('bad kind');
      result = eco.claimTimedChest(a.kind);
      break;
    }
    case 'startChest': result = eco.startChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'openChest': result = eco.openChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'skipChest': result = eco.skipChest(int(a.i, 0, CHEST_SLOTS - 1, 'slot')); break;
    case 'buyCoinBundle': result = eco.buyCoinBundle(); break;
    case 'buyPickCards': result = eco.buyPickCards(archer(a.id)); break;
    case 'buyGemCards': result = eco.buyGemCards(); break;
    case 'refreshDeals': result = eco.refreshDeals(); break;
    case 'claimChallenge': result = eco.claimChallenge(str(a.id, 40, 'challenge')); break;
    case 'rerollChallenge': result = eco.rerollChallenge(str(a.id, 40, 'challenge')); break;
    case 'claimAchievement': result = eco.claimAchievement(str(a.id, 40, 'achievement'), linked); break;
    case 'reportMatch': result = report(parseMatch(a)); break;
    case 'reportMatches': {
      const evs = Array.isArray(a.events) ? a.events : null;
      if (!evs || evs.length > 20) throw new ArgError('bad events');
      result = evs.map((e) => report(parseMatch(e)));
      break;
    }
    case 'startMatch': {
      if (a.mode === 'online' || a.mode === 'friend') {
        const id = str(a.matchId, 64, 'matchId');
        const opp = str(a.opponentUid, 128, 'opponent');
        if (opp === uid) throw new ArgError('bad opponent');
        const d = registerOnline(matches[id] ?? null, uid, opp, now);
        if (d) putMatch(id, d);
        result = d ? { ok: true, matchId: id } : { ok: false, reason: 'Not your match' };
      } else if (a.mode === 'cpu' || a.mode === 'bot') {
        // Unique per player: the version changes on every write; the random part hides the pattern.
        const id = `t${now.toString(36)}${base.version.toString(36)}${Math.floor(rng() * 2 ** 40).toString(36)}`;
        tickets = issueTicket(tickets, a.mode, id, now);
        result = { ok: true, matchId: id };
      } else throw new ArgError('bad mode');
      break;
    }
    case 'issueLoadout': {
      const claim: LoadoutClaim = { uid, archer: prof.character, level: eco.archer(prof.character).level, exp: now + LOADOUT_TTL_MS };
      result = { ok: true, claim };
      break;
    }
    default:
      throw new ArgError(`unknown action ${String(req.action)}`);
  }
  return { result, state: snapshotOf(prof, base.version + 1, { tickets, pendingWins }), matchWrites, rankedWins };
}
