import { ACHIEVEMENTS, AchievementStat, ArcherId, ArrowId, BowId } from './data';

/** Another player's card (docs/superpowers/specs/2026-12-13-bot-players-design.md §1). Same type for everyone. */
export const RECENT_MAX = 10;
/** Presence older than this counts as offline (the client's OFFLINE_AFTER_MS). */
export const PRESENCE_STALE_MS = 150_000;

/** One finished match on a player's history; `scores` are [owner, opponent]. */
export interface MatchEntry {
  opponent: string;
  scores: [number, number];
  won: boolean;
  at: number;
}

export const pushRecent = (list: readonly MatchEntry[] | undefined, e: MatchEntry): MatchEntry[] => [e, ...(list ?? [])].slice(0, RECENT_MAX);

export interface ProfileCollection {
  archers: { id: ArcherId; level: number }[];
  bows: BowId[];
  arrows: ArrowId[];
  achievements: string[];
}

export interface ProfilePresence {
  state: 'online' | 'match' | 'offline';
  lastSeen: number;
}

export interface PlayerProfile {
  uid: string;
  name: string;
  photo: string | null;
  country: string;
  joinedAt: number;
  level: number;
  power: number;
  character: ArcherId;
  archerLevel: number;
  wins: number;
  losses: number;
  weekRank: number | null;
  collection: ProfileCollection;
  recent: MatchEntry[];
  presence: ProfilePresence;
}

export interface AchievementInput {
  wins: number;
  headshots: number;
  flawless: number;
  unlocked: number;
  maxed: number;
  tour: number;
  level: number;
  chestsOpened: number;
  friends: number;
  friendWins: number;
  rareUnlockedAll: boolean;
  linked: boolean;
}

/** Achievements the player has reached, by the real definitions in data.ts (claimed or not). */
export function earnedAchievements(s: AchievementInput): string[] {
  const stat: Record<AchievementStat, number> = {
    wins: s.wins, headshots: s.headshots, flawless: s.flawless, unlocked: s.unlocked,
    rareUnlockedAll: s.rareUnlockedAll ? 1 : 0, maxed: s.maxed, tour: s.tour, level: s.level,
    chestsOpened: s.chestsOpened, linked: s.linked ? 1 : 0, friends: s.friends, friendWins: s.friendWins,
  };
  return ACHIEVEMENTS.filter((a) => stat[a.stat] >= a.target).map((a) => a.id);
}
