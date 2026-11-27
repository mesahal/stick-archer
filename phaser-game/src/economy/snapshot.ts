import type { PendingWin, Ticket } from './anticheat';
import type { ArcherId } from './data';
import { defaultEco, EcoProfile, EcoState, migrateEco } from './economy';

/** New players start with these (same as the local save's defaults). */
export const STARTING = { coins: 250, gems: 5 } as const;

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
  version: number;
}

export function freshSnapshot(): EcoSnapshot {
  return {
    coins: STARTING.coins, gems: STARTING.gems, level: 1, xp: 0, totalXp: 0, wins: 0, losses: 0,
    character: 'adventurer', rewardedMatchIds: [], lastHourlyClaim: 0, last12hClaim: 0, eco: defaultEco(), tickets: [], pendingWins: [], version: 0,
  };
}

type ServerOnly = Pick<EcoSnapshot, 'tickets' | 'pendingWins'>;

/** `extra` carries the server-only fields the live profile doesn't hold. */
export function snapshotOf(p: EcoProfile, version: number, extra: ServerOnly = { tickets: [], pendingWins: [] }): EcoSnapshot {
  return {
    ...extra,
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
