/**
 * Weekly world leaderboard (docs/ONLINE_AND_ACCOUNTS.md "Leaderboard"). Pure helpers shared by
 * the eco Cloud Function (which writes rows) and the client (which reads them).
 *
 * Ranks by coins earned this week from verified online wins plus capped wins against server bots
 * (economy/bots.ts); the server bots have rows of their own. Practice, client-side bot matches and private friend duels
 * never count. Weeks run Monday 00:00 UTC → next Monday 00:00 UTC.
 */
import type { ArcherId } from './data';

const DAY_MS = 86_400_000;
/** How many rows the board shows. */
export const LEADERBOARD_SIZE = 20;

/**
 * Weekly prizes (parity slice g): Cricket League's "League" tab prizes, in coins, for the places the board
 * shows (the top LEADERBOARD_SIZE). 1st 5,000 · 2nd 2,500 · 3rd–6th 1,000 · 7th–20th 250. Nothing is staked
 * and nothing is random; the prize comes from the game. CL's Country and World tabs pay gems and need more
 * players than we have, so they are not built (DECISIONS "Cricket League parity, slice (g)").
 */
export const LEAGUE_PRIZES: { upTo: number; coins: number }[] = [
  { upTo: 1, coins: 5000 },
  { upTo: 2, coins: 2500 },
  { upTo: 6, coins: 1000 },
  { upTo: 20, coins: 250 },
];
/** Counted wins a player needs in the week to be paid, so one lucky win on a fresh account is not a prize. */
export const LEAGUE_MIN_WINS = 3;
/** Coins for a final rank (1-based, ties share a rank), 0 when the rank is outside the prizes. */
export function leaguePrize(rank: number): number {
  if (!Number.isFinite(rank) || rank < 1) return 0;
  return LEAGUE_PRIZES.find((p) => rank <= p.upTo)?.coins ?? 0;
}

/** Weeks since 1970 counted from Mondays (1970-01-01 was a Thursday, so shift by 3 days). */
export function weekIndex(now: number): number {
  return Math.floor((Math.floor(now / DAY_MS) + 3) / 7);
}

/** Firestore id of this week's board: `leaderboards/{weekKey}/players/{uid}`. */
export function weekKey(now: number): string {
  return `w${weekIndex(now)}`;
}

/** Epoch ms when the current week's board closes. */
export function weekEndsAt(now: number): number {
  return ((weekIndex(now) + 1) * 7 - 3) * DAY_MS;
}

/** "2d 5h" / "5h 12m" until the board resets. */
export function untilWeekEnd(now = Date.now()): string {
  const ms = Math.max(0, weekEndsAt(now) - now);
  const d = Math.floor(ms / DAY_MS);
  const h = Math.floor((ms % DAY_MS) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
}

/** One row of `leaderboards/{week}/players/{uid}` — written only by the eco function. */
export interface LeaderRow {
  name: string;
  /** Coins the counted wins paid this week — the ranking score. */
  coins: number;
  /** Counted wins this week (shown for context; not ranked). */
  wins: number;
  level: number;
  archer: ArcherId;
  /** Epoch ms of the latest counted win; orders tied rows on screen (ties still share a rank). */
  at: number;
  /** Google profile photo of a Google-linked player at their latest win; absent/null = show the archer. */
  photo?: string | null;
}

export interface LeaderEntry extends LeaderRow {
  uid: string;
}

export interface Leaderboard {
  week: string;
  top: LeaderEntry[];
  /** Me, when I have a row this week; rank is 1-based. */
  me: (LeaderEntry & { rank: number }) | null;
}

/** Display order: most coins first, then whoever got there first. */
export function compareRows(a: LeaderRow, b: LeaderRow): number {
  return b.coins - a.coins || a.at - b.at;
}

/**
 * The photo URL a board row may carry: only Google's own photo host over https, so a row can never
 * point other players' devices at an arbitrary URL. Anything else → null (the archer is shown).
 */
export function boardPhoto(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > 1000) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)googleusercontent\.com$/.test(u.hostname) ? url : null;
  } catch {
    return null;
  }
}
