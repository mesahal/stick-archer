/**
 * Server bot accounts (owner decision 2026-11-28, DECISIONS.md): while there are few real players,
 * 60 bot players live on the server and behave like real accounts. They have names, countries,
 * levels, an archer and a win/loss record; they are handed out by matchmaking when no human is
 * found, their record changes with every match against a player, they play background matches
 * every hour on their own schedule, and they sit on the weekly leaderboard like anyone else.
 *
 * Pure: shared by the eco Cloud Function (functions/src/index.ts), which stores them in
 * `bots/{id}` (server-only) and their weekly rows in `leaderboards/{week}/players/{id}`.
 */
import { ARCHERS, ARCHER_IDS, ArcherId, MATCH_REWARDS, MAX_ARCHER_LEVEL, matchCoins, Rarity, TOURS } from './data';
import { xpToAdvance } from './economy';
import { LeaderRow, weekKey } from './league';
import { powerOf } from './stats';
import { NAME_ADJ, NAME_NOUN } from '../state/names';

export const BOT_COUNT = 60;
/** A player's wins against bots that count on the weekly board, per UTC day (anti-farming). */
export const BOT_BOARD_DAILY_CAP = 10;
/** How many recently met bots a player won't be handed again. */
export const RECENT_BOTS = 5;
/** Matchmaking picks at random among this many bots nearest the player's Power. */
const NEAREST = 6;

export type BotStyle = 'casual' | 'regular' | 'grinder';

/** `bots/{id}` — written only by the eco function. */
export interface BotDoc {
  name: string;
  /** ISO country code. */
  country: string;
  level: number;
  /** XP into the current level (the real curve, economy.ts xpToAdvance). */
  xp: number;
  character: ArcherId;
  archerLevel: number;
  wins: number;
  losses: number;
  style: BotStyle;
  /** Chance to win a background match (0–1). */
  skill: number;
  /** UTC hour the bot's daily play starts, and for how many hours it plays. */
  activeFrom: number;
  activeHours: number;
  lastSeen: number;
  /** Weekly board: which week `weekWins` belongs to, and when its latest win was. */
  week: string;
  weekWins: number;
  /** Coins this week's wins paid (the board's score); absent on bots saved before coin ranking. */
  weekCoins?: number;
  lastWinAt: number;
}

export interface Bot {
  id: string;
  doc: BotDoc;
}

/** What a player is told about the bot they're about to play (looks like any opponent). */
export interface BotOpponent {
  name: string;
  level: number;
  character: ArcherId;
  archerLevel: number;
  country: string;
}

/** Small seeded PRNG so the roster is the same on every run (bot ids must stay stable). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ROSTER_SEED = 0x5a17ac;

/** Bot n's document id: 28 letters and digits, the same shape as a Firebase uid. */
export function botId(n: number): string {
  const r = mulberry32(ROSTER_SEED + n * 7919);
  let s = '';
  for (let i = 0; i < 28; i++) s += ID_CHARS[Math.floor(r() * ID_CHARS.length)];
  return s;
}

export const BOT_IDS: readonly string[] = Array.from({ length: BOT_COUNT }, (_, n) => botId(n));
export const isBotId = (id: string) => BOT_IDS.includes(id);

/** Handles real players pick for themselves (the rest use the generated "SwiftHawk42" style). */
const HANDLES = [
  'Rafi_09', 'ArrowKing', 'Tanvir99', 'NightShot', 'Ayaan7', 'Zara_X', 'HawkEye21', 'Sami.bd', 'QuickDraw', 'Imran_77',
  'Lina88', 'StormBow', 'Nadia_k', 'Rizwan10', 'Bullseye_7', 'Faisal.07', 'Mehedi_X', 'Ariyan5', 'SilverQuill', 'Kabir_22',
  'Nayeem01', 'Arif_khan', 'Sadia.r', 'Hasib_10', 'DeadEye', 'Rohan_k', 'Tasin44', 'Shuvo_bd',
];
const COUNTRIES = ['BD', 'BD', 'BD', 'BD', 'IN', 'IN', 'IN', 'PK', 'PK', 'NP', 'LK', 'AE', 'SA', 'MY', 'ID', 'EG', 'TR', 'GB', 'US'];

/** Which archers a player of this level plausibly owns as their main. */
function archerFor(level: number, r: () => number): ArcherId {
  const allowed: Rarity[] = level >= 20 ? ['common', 'rare', 'epic', 'legendary'] : level >= 10 ? ['common', 'rare', 'epic'] : level >= 4 ? ['common', 'rare'] : ['common'];
  const ids = ARCHER_IDS.filter((id) => allowed.includes(ARCHERS[id].rarity));
  return ids[Math.floor(r() * ids.length)]!;
}

/** Bot n as first created: a plausible history for its play style. */
export function makeBot(n: number, now: number): Bot {
  const r = mulberry32(ROSTER_SEED ^ (n * 104729 + 17));
  const style: BotStyle = n % 15 < 2 ? 'grinder' : n % 15 < 9 ? 'regular' : 'casual';
  const [lo, hi] = style === 'grinder' ? [12, 30] : style === 'regular' ? [5, 18] : [1, 9];
  const level = lo + Math.floor(r() * (hi - lo + 1));
  const skill = Math.round((0.42 + r() * 0.2) * 100) / 100;
  const matches = Math.round(level * (7 + r() * 4));
  const wins = Math.round(matches * skill);
  const name = n % 5 < 3
    ? `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`
    : HANDLES[n % HANDLES.length]!;
  return {
    id: BOT_IDS[n]!,
    doc: {
      name,
      country: COUNTRIES[Math.floor(r() * COUNTRIES.length)]!,
      level,
      xp: Math.floor(r() * xpToAdvance(level)),
      character: archerFor(level, r),
      archerLevel: Math.min(MAX_ARCHER_LEVEL, 1 + Math.floor(level / 3 + r() * 2)),
      wins,
      losses: matches - wins,
      style,
      skill,
      activeFrom: Math.floor(r() * 24),
      activeHours: style === 'grinder' ? 6 + Math.floor(r() * 4) : style === 'regular' ? 3 + Math.floor(r() * 4) : 2 + Math.floor(r() * 3),
      lastSeen: now - Math.floor(r() * 36) * 3_600_000,
      week: weekKey(now),
      weekWins: 0,
      weekCoins: 0,
      lastWinAt: 0,
    },
  };
}

export const botPower = (d: BotDoc) => powerOf(d.character, d.archerLevel);

export function botOpponent(d: BotDoc): BotOpponent {
  return { name: d.name, level: d.level, character: d.character, archerLevel: d.archerLevel, country: d.country };
}

/** Matchmaking: a bot near the player's Power, not one they met in their last few matches. */
export function pickBot(bots: Bot[], playerPower: number, recent: readonly string[], rng: () => number): Bot | null {
  const pool = bots.filter((b) => !recent.includes(b.id));
  const from = pool.length ? pool : bots;
  if (!from.length) return null;
  const near = [...from].sort((a, b) => Math.abs(botPower(a.doc) - playerPower) - Math.abs(botPower(b.doc) - playerPower)).slice(0, NEAREST);
  return near[Math.floor(rng() * near.length)] ?? null;
}

/** Coins a win pays a bot of this level: the same formula as a player on the best tour they'd have unlocked. */
export function botWinCoins(level: number): number {
  const tour = [...TOURS].reverse().find((t) => t.level <= level) ?? TOURS[0]!;
  return matchCoins(tour.matchMult, true);
}

/** One finished match on the bot's record, exactly as a real player's would progress. */
export function recordBotMatch(d: BotDoc, botWon: boolean, now: number): BotDoc {
  const b: BotDoc = { ...d };
  const week = weekKey(now);
  if (b.week !== week) {
    b.week = week;
    b.weekWins = 0;
    b.weekCoins = 0;
  }
  if (botWon) {
    b.wins++;
    b.weekWins++;
    b.weekCoins = (b.weekCoins ?? 0) + botWinCoins(b.level);
    b.lastWinAt = now;
    // Cards from winning slowly upgrade the main archer.
    if (b.wins % 20 === 0 && b.archerLevel < MAX_ARCHER_LEVEL) b.archerLevel++;
  } else b.losses++;
  b.xp += MATCH_REWARDS.xpPerMatch + (botWon ? MATCH_REWARDS.xpPerWin : 0);
  while (b.level < MATCH_REWARDS.maxLevel && b.xp >= xpToAdvance(b.level)) {
    b.xp -= xpToAdvance(b.level);
    b.level++;
  }
  b.lastSeen = now;
  return b;
}

/** Is the bot in its daily play window at this time? */
export function botActive(d: BotDoc, now: number): boolean {
  const hour = new Date(now).getUTCHours();
  return (hour - d.activeFrom + 24) % 24 < d.activeHours;
}

/**
 * One hour of the bot's life when no player happens to meet it: while in its play window it
 * plays a few matches against "other players" at its skill. Returns null when nothing changed.
 */
export function tickBot(d: BotDoc, now: number, rng: () => number): BotDoc | null {
  if (!botActive(d, now)) return null;
  const n = d.style === 'grinder' ? 1 + (rng() < 0.4 ? 1 : 0) : d.style === 'regular' ? (rng() < 0.6 ? 1 : 0) + (rng() < 0.15 ? 1 : 0) : rng() < 0.3 ? 1 : 0;
  let b = d;
  for (let i = 0; i < n; i++) b = recordBotMatch(b, rng() < d.skill, now - (n - i) * 600_000);
  if (n === 0) b = { ...d, lastSeen: now - Math.floor(rng() * 50) * 60_000 };
  return b;
}

/** The bot's row on the current week's board (null = no wins this week). */
export function botBoardRow(d: BotDoc, now: number): LeaderRow | null {
  if (d.week !== weekKey(now) || d.weekWins <= 0) return null;
  return { name: d.name, coins: d.weekCoins ?? 0, wins: d.weekWins, level: d.level, archer: d.character, at: d.lastWinAt };
}
