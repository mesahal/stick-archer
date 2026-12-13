import type { PendingWin, Ticket } from './anticheat';
import type { BotLogEntry, Flag, IntegrityVerdict, Pairs } from './guard';
import type { ArcherId } from './data';
import type { MatchEntry } from './profile';
import { defaultEco, EcoProfile, EcoState, migrateEco } from './economy';

/** New players start with these (same as the local save's defaults). */
export const STARTING = { coins: 2000, gems: 20 } as const;

/** Everything the server owns for one player — `economy/{uid}` minus the timestamp. */
export interface EcoSnapshot {
  coins: number;
  gems: number;
  level: number;
  xp: number;
  totalXp: number;
  wins: number;
  losses: number;
  character: ArcherId;
  rewardedMatchIds: string[];
  lastHourlyClaim: number;
  last12hClaim: number;
  eco: EcoState;
  /** Open practice/bot match tickets (anti-cheat). */
  tickets: Ticket[];
  /** Online wins waiting for the opponent's report. */
  pendingWins: PendingWin[];
  /** The one device allowed to play this account (newest claim wins); unset = any. */
  device?: string;
  /** Server bots met in the last few bot matches (matchmaking hands out others first). */
  recentBots?: string[];
  /** Wins against bots counted on the weekly board today (capped, bots.ts BOT_BOARD_DAILY_CAP). */
  boardBot?: { day: number; n: number };
  /** Anti-cheat v2: paid matches per opponent today. */
  pairs?: Pairs;
  /** Anti-cheat v2: the last paid bot matches, for cheat detection. */
  botLog?: BotLogEntry[];
  /** Anti-cheat v2: bot matches pay XP only until `until`. */
  flag?: Flag;
  /** Anti-cheat v2: the latest online/friend registration's integrity verdict. */
  lastIntegrity?: { verdict: IntegrityVerdict; at: number };
  /** Last 10 finished matches, newest first, scores [me, opponent]; written by the eco function, shown on the profile. */
  recent?: MatchEntry[];
  version: number;
}

export function freshSnapshot(): EcoSnapshot {
  return {
    coins: STARTING.coins, gems: STARTING.gems, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0,
    character: 'adventurer', rewardedMatchIds: [], lastHourlyClaim: 0, last12hClaim: 0, eco: defaultEco(), tickets: [], pendingWins: [], version: 0,
  };
}

type ServerOnly = Pick<EcoSnapshot, 'tickets' | 'pendingWins' | 'device' | 'recentBots' | 'boardBot' | 'pairs' | 'botLog' | 'flag' | 'lastIntegrity' | 'recent'>;

/** `extra` carries the server-only fields the live profile doesn't hold. */
export function snapshotOf(p: EcoProfile, version: number, extra: ServerOnly = { tickets: [], pendingWins: [] }): EcoSnapshot {
  const { device, recentBots, boardBot, pairs, botLog, flag, lastIntegrity, recent, ...rest } = extra;
  return {
    ...rest,
    ...(device ? { device } : {}),
    ...(recentBots?.length ? { recentBots } : {}),
    ...(boardBot ? { boardBot } : {}),
    ...(pairs && Object.keys(pairs.n).length ? { pairs } : {}),
    ...(botLog?.length ? { botLog } : {}),
    ...(flag ? { flag } : {}),
    ...(lastIntegrity ? { lastIntegrity } : {}),
    ...(recent?.length ? { recent } : {}),
    coins: p.coins, gems: p.gems, level: p.level, xp: p.xp, totalXp: p.totalXp, wins: p.wins, losses: p.losses,
    character: p.character, rewardedMatchIds: [...p.rewardedMatchIds], lastHourlyClaim: p.lastHourlyClaim,
    last12hClaim: p.last12hClaim, eco: structuredClone(p.eco), version,
  };
}

/** Overwrites the economy fields of a live profile with a server snapshot. */
export function applySnapshot(p: EcoProfile, s: EcoSnapshot) {
  p.coins = s.coins; p.gems = s.gems; p.level = s.level; p.xp = s.xp; p.totalXp = s.totalXp;
  p.wins = s.wins; p.losses = s.losses; p.character = s.character;
  p.rewardedMatchIds = [...s.rewardedMatchIds];
  p.lastHourlyClaim = s.lastHourlyClaim; p.last12hClaim = s.last12hClaim;
  p.eco = migrateEco(structuredClone(s.eco), false);
}
