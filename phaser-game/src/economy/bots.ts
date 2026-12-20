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
import { ARCHERS, ARCHER_IDS, ArcherId, ARROW_IDS, ARROWS, BOW_IDS, BOWS, MATCH_REWARDS, MAX_ARCHER_LEVEL, matchCoins, Rarity, TOURS, UPGRADE_CARDS } from './data';
import { DAY_MS, xpToAdvance } from './economy';
import { LeaderRow, weekKey } from './league';
import { earnedAchievements, MatchEntry, ProfileCollection, ProfilePresence, pushRecent, RECENT_MAX } from './profile';
import { powerOf } from './stats';
import { NAME_ADJ, NAME_NOUN } from '../state/names';
import { hashStr, mulberry32 } from './hash';
import { LEGACY_BOT_IDS, legacyBotId } from './botIds';
import { botConfig } from './botConfig';
import { baseMatchesPerHour, botActive, effectiveSkill, lifeSeed, loserPoints, Slot, slotOf, weekFactor } from './botLife';

export const BOT_COUNT = 60;
/** Seeds the starting stats of the original roster (name, level, skill, ...). Not an id secret; changing it would change every new bot. */
const STATS_SEED = 0x5a17ac;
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
  /** When the account was made (backdated to fit the level). Shown on the profile as member since. */
  joinedAt: number;
  /** Last 10 matches, newest first, scores [bot, opponent]. */
  recent: MatchEntry[];
  headshots: number;
  flawless: number;
  /** Stopped playing: never active, never handed out, "last seen days ago". */
  lapsed: boolean;
  /**
   * What this bot's derived behaviour (friendliness, friend answers, gifts, a made-up past) is seeded from. Absent = its
   * own id. The re-key (docs/superpowers/specs/2026-12-20-bot-rekey-design.md) gives a bot a new id and sets this to the
   * old one, so nothing about how it behaves changes.
   */
  traitSeed?: string;
  /** 2 once `rebalanceSkill` has spread this bot's skill over the whole range (absent on bots made before 2026-12-20). */
  skillV?: number;
  /** Friend requests waiting for this bot's answer, by requester uid. */
  pending: Record<string, PendingAnswer>;
  /** Lifetime coins this bot's wins paid (the admin shows it; there is no wallet). Absent on older bots: `botCoinsEarned` estimates it. */
  coinsEarned?: number;
  /** When the bot last gained a level (a short run of form follows). */
  levelUpAt?: number;
  /** The week the bot last considered changing its main archer (once a week at most). */
  archerWeek?: string;
  /** The main archer before the last switch (the bot may go back to it). */
  prevCharacter?: ArcherId;
  /** Archers the bot owns on top of what its seed says (the ones it switched away from). */
  alsoOwns?: ArcherId[];
  /** What `botCollection` is derived from, when the name or country has changed since: the original `name|country`. */
  seedKey?: string;
  /** When the bot last renamed itself (once at most). */
  renamedAt?: number;
}

/** The string a bot's derived behaviour is seeded from (see `BotDoc.traitSeed`). */
export const traitOf = (id: string, d: Pick<BotDoc, 'traitSeed'>): string => d.traitSeed ?? id;

export type PendingAnswer = { at: number; answer: 'accept' | 'decline' | 'ignore' };

/** `bots/{id}` as first deployed (before profiles); `upgradeBotDoc` brings it forward. */
export type BotDocV1 = Omit<BotDoc, 'joinedAt' | 'recent' | 'headshots' | 'flawless' | 'lapsed' | 'pending'>;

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

export { hashStr, mulberry32 };

/** One seed per bot, from fields that never change (a rename or a move keeps the original in `seedKey`). */
const seedOf = (d: Pick<BotDoc, 'name' | 'country' | 'seedKey'>) => hashStr(d.seedKey ?? `${d.name}|${d.country}`);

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
export function makeBot(n: number, now: number, id: string = legacyBotId(n)): Bot {
  const v1 = makeBotV1(n, now, id);
  return { id: v1.id, doc: upgradeBotDoc(v1.id, v1.doc, now) };
}

function makeBotV1(n: number, now: number, id: string): { id: string; doc: BotDocV1 } {
  const r = mulberry32(STATS_SEED ^ (n * 104729 + 17));
  const style: BotStyle = n % 15 < 2 ? 'grinder' : n % 15 < 9 ? 'regular' : 'casual';
  const [lo, hi] = style === 'grinder' ? [12, 30] : style === 'regular' ? [5, 18] : [1, 9];
  const level = lo + Math.floor(r() * (hi - lo + 1));
  const skill = Math.round((0.42 + r() * 0.2) * 100) / 100;
  const matches = Math.round(level * (7 + r() * 4));
  const wins = Math.round(matches * skill);
  const name = n % 5 < 3 || n >= HANDLES.length
    ? `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`
    : HANDLES[n]!;
  return {
    id,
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

function opponentNameFor(r: () => number): string {
  if (r() < 0.4) return HANDLES[Math.floor(r() * HANDLES.length)]!;
  return `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`;
}

/** Two bots must never share a name. Returns only the bots that had to be renamed (a later duplicate gets a generated name). */
export function fixDuplicateNames(bots: Bot[], order: readonly string[] = LEGACY_BOT_IDS): Bot[] {
  const at = (id: string) => (order.includes(id) ? order.indexOf(id) : Infinity);
  const taken = new Set<string>();
  const out: Bot[] = [];
  for (const b of [...bots].sort((x, y) => at(x.id) - at(y.id))) {
    if (!taken.has(b.doc.name)) {
      taken.add(b.doc.name);
      continue;
    }
    const r = mulberry32(hashStr(traitOf(b.id, b.doc)) ^ 0x2545f491);
    let name = b.doc.name;
    while (taken.has(name)) name = `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`;
    taken.add(name);
    out.push({ id: b.id, doc: { ...b.doc, name } });
  }
  return out;
}

const CARDS_PER_MATCH = 0.5;
/** The main archer's level after `matches` matches, paying the real card costs (data.ts UPGRADE_CARDS). */
export function archerLevelFor(rarity: Rarity, matches: number): number {
  let cards = Math.floor(matches * CARDS_PER_MATCH);
  let level = 1;
  for (const need of UPGRADE_CARDS[rarity]) {
    if (cards < need) break;
    cards -= need;
    level++;
  }
  return Math.min(level, MAX_ARCHER_LEVEL);
}

function synthRecent(id: string, d: BotDocV1): MatchEntry[] {
  const r = mulberry32(hashStr(id) ^ 0x9e3779b9);
  const out: MatchEntry[] = [];
  let at = d.lastSeen;
  const n = Math.min(RECENT_MAX, d.wins + d.losses);
  for (let i = 0; i < n; i++) {
    const won = r() < d.skill;
    const loserScore = Math.floor(r() * 5);
    out.push({ opponent: opponentNameFor(r), scores: won ? [5, loserScore] : [loserScore, 5], won, at });
    at -= Math.floor((8 + r() * 40) * 60_000);
    if (r() < 0.25) at -= Math.floor((3 + r() * 20) * 3_600_000);
  }
  return out;
}

/** Brings a stored bot to the current shape. Never changes level, XP, record or archer; safe to repeat. */
export function upgradeBotDoc(id: string, d: BotDocV1 | BotDoc, now: number): BotDoc {
  if ('joinedAt' in d && typeof d.joinedAt === 'number') return d;
  const v1 = d as BotDocV1;
  const seedId = traitOf(id, d as BotDoc);
  const r = mulberry32(hashStr(seedId) ^ 0x51ed27);
  const lapsed = hashStr(seedId) % 10 === 0;
  const seen = lapsed ? now - (4 + Math.floor(r() * 6)) * DAY_MS : v1.lastSeen;
  const recent = synthRecent(seedId, { ...v1, lastSeen: seen });
  const perDay = v1.style === 'grinder' ? 8 : v1.style === 'regular' ? 3 : 1.2;
  const days = Math.min(160, Math.max(3, Math.round((v1.wins + v1.losses) / perDay)));
  const oldest = recent.length ? recent[recent.length - 1]!.at : seen;
  return {
    ...v1,
    lastSeen: seen,
    recent,
    joinedAt: Math.min(now - days * DAY_MS - Math.floor(r() * DAY_MS), oldest - DAY_MS),
    headshots: Math.round(v1.wins * (1.5 + r() * 1.5)),
    flawless: Math.floor(v1.wins * (0.02 + r() * 0.05)),
    lapsed,
    pending: {},
  };
}

const RARITY_ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
const allowedRarities = (level: number): Rarity[] => RARITY_ORDER.slice(0, level >= 20 ? 4 : level >= 10 ? 3 : level >= 4 ? 2 : 1);
const OWN_CHANCE: Record<Rarity, number> = { common: 0.9, rare: 0.6, epic: 0.4, legendary: 0.25 };
const unit = (seed: number, key: string) => mulberry32(seed ^ hashStr(key))();

/** What the bot owns: derived from level and a fixed per-bot seed, so it only ever grows with level. */
export function botCollection(d: BotDoc): ProfileCollection {
  const seed = seedOf(d);
  const allowed = allowedRarities(d.level);
  const archers: { id: ArcherId; level: number }[] = [{ id: d.character, level: d.archerLevel }];
  for (const id of ARCHER_IDS) {
    if (id === d.character) continue;
    const rarity = ARCHERS[id].rarity;
    if (id === 'adventurer' || (d.alsoOwns ?? []).includes(id) || (allowed.includes(rarity) && unit(seed, id) < OWN_CHANCE[rarity])) {
      archers.push({ id, level: Math.max(1, Math.min(MAX_ARCHER_LEVEL, Math.floor(d.archerLevel * (0.3 + 0.6 * unit(seed, `${id}:lv`))))) });
    }
  }
  const gearOwned = <T extends string>(ids: readonly T[], rarityOf: (id: T) => string) =>
    ids.filter((id) => rarityOf(id) === 'starter' || (allowed.includes(rarityOf(id) as Rarity) && unit(seed, `g:${id}`) < 0.5));
  const bows = gearOwned(BOW_IDS, (id) => BOWS[id].rarity);
  const arrows = gearOwned(ARROW_IDS, (id) => ARROWS[id].rarity);
  const rares = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
  const matches = d.wins + d.losses;
  const achievements = earnedAchievements({
    wins: d.wins, headshots: d.headshots, flawless: d.flawless, unlocked: archers.length,
    maxed: archers.filter((a) => a.level >= MAX_ARCHER_LEVEL).length,
    tour: TOURS.filter((t) => t.level <= d.level).length, level: d.level, chestsOpened: Math.floor(d.wins * 0.4 + matches * 0.05),
    friends: seed % 8, friendWins: (seed >>> 3) % 12, rareUnlockedAll: rares.every((id) => archers.some((a) => a.id === id)), linked: seed % 3 === 0,
  });
  return { archers, bows, arrows, achievements };
}

export const botPower = (d: BotDoc) => powerOf(d.character, d.archerLevel);

/** Coins the bot's wins have paid in all. Stored once it has moved; before that, an estimate from its wins and level. */
export const botCoinsEarned = (d: BotDoc): number => d.coinsEarned ?? d.wins * botWinCoins(Math.max(1, Math.round(d.level * 0.7)));

export function botOpponent(d: BotDoc): BotOpponent {
  return { name: d.name, level: d.level, character: d.character, archerLevel: d.archerLevel, country: d.country };
}

/** Matchmaking: a bot near the player's Power, not one they met in their last few matches. */
export function pickBot(bots: Bot[], playerPower: number, recent: readonly string[], rng: () => number, now?: number, maxSkill?: number): Bot | null {
  const notLapsed = bots.filter((b) => !b.doc.lapsed);
  // A new player is not handed a very strong bot (skillCapFor), even if that bot is out of its play window: being crushed
  // matters more than a profile that says "offline". If too few bots are weak enough, take the weakest few instead.
  const skillOf = (b: Bot) => effectiveSkill(b.doc, now ?? 0);
  const capped = maxSkill === undefined ? notLapsed : notLapsed.filter((b) => skillOf(b) <= maxSkill);
  const base = capped.length >= NEAREST ? capped : [...notLapsed].sort((a, b) => skillOf(a) - skillOf(b)).slice(0, NEAREST);
  // Then a bot that is in its play window when the player meets it (so its profile does not say "offline" a moment later);
  // only when none is in its window does any other bot in the pool serve.
  const inWindow = now === undefined ? [] : base.filter((b) => botActive(b.doc, now));
  const awake = inWindow.length ? inWindow : base;
  const pool = awake.filter((b) => !recent.includes(b.id));
  const from = pool.length ? pool : awake;
  if (!from.length) return null;
  const near = [...from].sort((a, b) => Math.abs(botPower(a.doc) - playerPower) - Math.abs(botPower(b.doc) - playerPower)).slice(0, NEAREST);
  return near[Math.floor(rng() * near.length)] ?? null;
}

/**
 * The strongest bot (win chance) a player with this record is matched with: a beginner meets beginners, and the cap lifts as
 * they play and win. Undefined = no cap. A player who wins most of their first matches is not held back.
 */
export function skillCapFor(wins: number, losses: number): number | undefined {
  const played = wins + losses;
  if (played >= 12 && wins / played >= 0.7) return undefined; // clearly strong already
  if (played < 6) return 0.4;
  if (played < 15) return 0.55;
  if (played < 30) return 0.7;
  return undefined;
}

/** Coins a win pays a bot of this level: the same formula as a player on the best tour they'd have unlocked. */
export function botWinCoins(level: number): number {
  const tour = [...TOURS].reverse().find((t) => t.level <= level) ?? TOURS[0]!;
  return matchCoins(tour.matchMult, true);
}

const GATES = [4, 10, 20];
const rank = (id: ArcherId) => RARITY_ORDER.indexOf(ARCHERS[id].rarity);

/** On crossing a rarity gate, sometimes move to a rarer archer the bot owns (never a weaker one). */
function maybeSwitchMain(before: number, d: BotDoc): BotDoc {
  if (!GATES.some((g) => before < g && d.level >= g)) return d;
  if (mulberry32(seedOf(d) ^ d.level)() < 0.5) return d;
  const better = botCollection(d).archers
    .filter((a) => rank(a.id) > rank(d.character))
    .sort((a, b) => rank(b.id) - rank(a.id) || b.level - a.level)[0];
  return better ? { ...d, character: better.id, archerLevel: better.level, alsoOwns: [...new Set([...(d.alsoOwns ?? []), d.character])] } : d;
}

/**
 * Once a week a bot may swap its main archer for one it owns within one rarity step (either direction), and may go back
 * to the one before. Pure of (bot, week). The old main stays owned (`alsoOwns`), so the collection never loses an archer.
 */
export function weeklyArcherChange(d: BotDoc, now: number): BotDoc {
  if (!botConfig().archers || d.lapsed) return d;
  const wk = weekKey(now);
  if (d.archerWeek === wk) return d;
  const seed = lifeSeed(d);
  const roll = unit(seed, `arch:${wk}`);
  const back = d.prevCharacter && roll < 0.3 && d.prevCharacter !== d.character;
  const owned = botCollection(d).archers;
  const options = owned.filter((a) => a.id !== d.character && Math.abs(rank(a.id) - rank(d.character)) <= 1);
  const to = back ? owned.find((a) => a.id === d.prevCharacter) : roll < 0.04 ? options[Math.floor(unit(seed, `arch-pick:${wk}`) * options.length)] : undefined;
  if (!to) return { ...d, archerWeek: wk };
  return { ...d, archerWeek: wk, prevCharacter: d.character, character: to.id, archerLevel: to.level, alsoOwns: [...new Set([...(d.alsoOwns ?? []), d.character])] };
}

/** One finished match on the bot's record, exactly as a real player's would progress. `entry.scores` = [bot, opponent]. */
export function recordBotMatch(d: BotDoc, botWon: boolean, now: number, entry?: { opponent: string; scores: [number, number] }): BotDoc {
  const b: BotDoc = { ...d };
  const levelBefore = b.level;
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
    b.coinsEarned = botCoinsEarned(d) + botWinCoins(b.level);
    b.lastWinAt = now;
    b.headshots += 2 + (b.wins % 3);
    if (entry && entry.scores[1] === 0) b.flawless++;
  } else b.losses++;
  // Cards from playing slowly upgrade the main archer, at the real card costs, one level at a time.
  if (b.archerLevel < MAX_ARCHER_LEVEL && archerLevelFor(ARCHERS[b.character].rarity, b.wins + b.losses) > b.archerLevel) b.archerLevel++;
  b.xp += MATCH_REWARDS.xpPerMatch + (botWon ? MATCH_REWARDS.xpPerWin : 0);
  while (b.level < MATCH_REWARDS.maxLevel && b.xp >= xpToAdvance(b.level)) {
    b.xp -= xpToAdvance(b.level);
    b.level++;
  }
  if (b.level > levelBefore) b.levelUpAt = now;
  b.lastSeen = now;
  if (entry) b.recent = pushRecent(b.recent, { opponent: entry.opponent, scores: entry.scores, won: botWon, at: now });
  return maybeSwitchMain(levelBefore, b);
}

export { botActive, slotOf };

const playsNow = (d: BotDoc, now: number) => !d.lapsed && botActive(d, now);

/**
 * What a friends list or profile shows for a bot right now. `slot` = the background match the bot is in at `now`
 * (botLife.ts `slotOf` on this hour's plan), if any: it then shows `match`, like a player in a duel.
 */
export function botPresence(d: BotDoc, now: number, slot?: Slot | null): ProfilePresence {
  if (!d.lapsed && botConfig().presenceMatch && slot && slot.start <= now && now < slot.end) return { state: 'match', lastSeen: now };
  return playsNow(d, now) ? { state: 'online', lastSeen: now } : { state: 'offline', lastSeen: d.lastSeen };
}

function matchesThisHour(d: BotDoc, rng: () => number, now: number): number {
  return baseMatchesPerHour(d, rng) * weekFactor(d, now);
}

/** Applies one finished background match to both bots' records, at `at`. `sa`/`sb` are `a`'s and `b`'s scores. */
export function recordBackgroundMatch(a: BotDoc, b: BotDoc, sa: number, sb: number, at: number): [BotDoc, BotDoc] {
  const aWins = sa > sb;
  return [
    recordBotMatch(a, aWins, at, { opponent: b.name, scores: [sa, sb] }),
    recordBotMatch(b, !aWins, at, { opponent: a.name, scores: [sb, sa] }),
  ];
}

/**
 * The hour's planned matches, recorded: both bots' records and histories agree (botLife.ts planHour decided them, so a
 * profile that said "in a match" during a slot now has that match in its history). Returns the changed bots.
 */
export function resolvePlan(bots: Bot[], plan: readonly Slot[]): Bot[] {
  const docs = new Map(bots.map((b) => [b.id, b.doc]));
  const changed = new Set<string>();
  for (const s of plan) {
    const a = docs.get(s.a);
    const b = docs.get(s.b);
    if (!a || !b) continue; // one of them has left the roster since the plan was made
    const [na, nb] = recordBackgroundMatch(a, b, s.sa, s.sb, s.end);
    docs.set(s.a, na);
    docs.set(s.b, nb);
    changed.add(s.a).add(s.b);
  }
  return [...changed].map((id) => ({ id, doc: docs.get(id)! }));
}

/**
 * One hour of the bots' lives when no plan is kept (presence `match` switched off): each bot in its play window plays a
 * few matches against another bot in its window, so both records and both histories agree. Returns the changed bots.
 */
export function tickRoster(bots: Bot[], now: number, rng: () => number): Bot[] {
  const docs = new Map(bots.map((b) => [b.id, b.doc]));
  const changed = new Set<string>();
  const awake = () => bots.filter((b) => playsNow(docs.get(b.id)!, now));
  for (const me of awake()) {
    // A match involves two bots, so each one starts about half of its hourly share.
    const n = Math.floor(matchesThisHour(docs.get(me.id)!, rng, now) / 2 + rng());
    if (n === 0) {
      if (!changed.has(me.id)) {
        docs.set(me.id, { ...docs.get(me.id)!, lastSeen: now - Math.floor(rng() * 50) * 60_000 });
        changed.add(me.id);
      }
      continue;
    }
    for (let i = 0; i < n; i++) {
      const others = awake().filter((o) => o.id !== me.id);
      if (!others.length) break;
      const other = others[Math.floor(rng() * others.length)]!;
      const a = docs.get(me.id)!;
      const o = docs.get(other.id)!;
      const sa0 = effectiveSkill(a, now);
      const aWins = rng() < sa0 / (sa0 + effectiveSkill(o, now));
      const lose = loserPoints(rng);
      const at = now - (n - i) * 600_000;
      const [na, no] = recordBackgroundMatch(a, o, aWins ? 5 : lose, aWins ? lose : 5, at);
      docs.set(me.id, na);
      docs.set(other.id, no);
      changed.add(me.id).add(other.id);
    }
  }
  return [...changed].map((id) => ({ id, doc: docs.get(id)! }));
}

/** The bot's row on the current week's board (null = no wins this week). */
export function botBoardRow(d: BotDoc, now: number): LeaderRow | null {
  if (d.week !== weekKey(now) || d.weekWins <= 0) return null;
  return { name: d.name, coins: d.weekCoins ?? 0, wins: d.weekWins, level: d.level, archer: d.character, at: d.lastWinAt };
}

/** The roster's skill spread (2026-12-20): easy to very hard, like people. Lowest and highest skill a bot is given. */
export const SKILL_SPREAD: readonly [number, number] = [0.1, 0.9];

/**
 * A bot's skill on the whole scale, from its fixed life seed and its level: stronger accounts tend to be higher level, but not
 * always (a casual level-6 account can be very good, a grinder can be poor). Deterministic, so a re-run gives the same value.
 * The mix (65 % luck, 35 % level) gives a roughly bell-shaped roster: a few beginners, a few very hard ones, most in between.
 */
export function spreadSkill(d: Pick<BotDoc, 'joinedAt' | 'activeFrom' | 'activeHours' | 'level'>): number {
  const luck = (mulberry32(lifeSeed(d) ^ 0x5bd1e995)() + mulberry32(lifeSeed(d) ^ 0x27d4eb2f)()) / 2; // two draws: bell-shaped, not flat
  const lvl = Math.max(0, Math.min(1, (d.level - 1) / 34));
  const u = 0.65 * luck + 0.35 * lvl;
  const [lo, hi] = SKILL_SPREAD;
  // u has mean ~0.5 and most of its mass in 0.25..0.75; stretch that onto the full range (a little more weight on the strong side).
  return Math.round(Math.max(lo, Math.min(hi, lo + (hi - lo) * ((u - 0.15) / 0.6))) * 100) / 100;
}

/**
 * Gives a bot its place on the wide skill scale and makes its record and recent matches agree with it (a very strong bot
 * with a 45 % record would be a tell). Matches played stay the same; wins follow the new skill; the last ten results are
 * redrawn from it with the same opponents and times. Runs once (`skillV`).
 */
export function rebalanceSkill(d: BotDoc): BotDoc {
  if (d.skillV === 2) return d;
  const skill = spreadSkill(d);
  const matches = d.wins + d.losses;
  const wins = Math.round(matches * skill);
  const r = mulberry32(lifeSeed(d) ^ 0x1b873593);
  const scale = d.wins > 0 ? wins / d.wins : 1;
  return {
    ...d,
    skill,
    wins,
    losses: matches - wins,
    headshots: Math.round(d.headshots * scale),
    flawless: Math.round(d.flawless * scale),
    recent: d.recent.map((m) => {
      const won = r() < skill;
      const lose = loserPoints(r);
      return { ...m, won, scores: (won ? [5, lose] : [lose, 5]) as [number, number] };
    }),
    skillV: 2,
  };
}
