/**
 * Economy tables — docs/ECONOMY.md is the design; every number here is a default that will move
 * to Remote Config with the server version (ECONOMY.md §14).
 */

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

export const RARITY_STYLE: Record<Rarity, { label: string; color: number; css: string }> = {
  common: { label: 'COMMON', color: 0x9aa3b8, css: '#c9d1e0' },
  rare: { label: 'RARE', color: 0x3d8bff, css: '#7fb2ff' },
  epic: { label: 'EPIC', color: 0xa64dff, css: '#c993ff' },
  legendary: { label: 'LEGENDARY', color: 0xffa31a, css: '#ffc46b' },
};

export type ArcherId =
  | 'adventurer'
  | 'soldier'
  | 'ranger'
  | 'hunter'
  | 'knight'
  | 'shadow'
  | 'phoenix'
  | 'scout'
  | 'woodsman'
  | 'trapper'
  | 'sailor'
  | 'nomad'
  | 'militia'
  | 'falconer'
  | 'duelist'
  | 'mercenary'
  | 'samurai'
  | 'warlock'
  | 'assassin'
  | 'dragoon';

export interface ArcherDef {
  id: ArcherId;
  name: string;
  rarity: Rarity;
  /** Sprite set to draw with (`chars/<art>_*.png`, `portraits/<art>.jpg`); every archer has its own. */
  art: ArcherId;
  /** Placeholder colour tint for archers without their own art; null = original colours. */
  tint: number | null;
  avatar: 'avatar_p1' | 'avatar_p2';
  unlockCoins: number;
  unlockGems: number | null;
  /** The tour shown as "Find it in Tour N" on a locked roster card. Display only: it never restricts a draw (owner, 2026-12-15, option A). */
  unlockTour: number;
}

/** ECONOMY.md §4.1. Every archer has its own bow-less art (the bow is a separate layer). */
export const ARCHERS: Record<ArcherId, ArcherDef> = {
  adventurer: { id: 'adventurer', name: 'ADVENTURER', rarity: 'common', art: 'adventurer', tint: null, avatar: 'avatar_p1', unlockCoins: 0, unlockGems: null, unlockTour: 1 },
  soldier: { id: 'soldier', name: 'SOLDIER', rarity: 'common', art: 'soldier', tint: null, avatar: 'avatar_p2', unlockCoins: 5000, unlockGems: null, unlockTour: 1 },
  ranger: { id: 'ranger', name: 'RANGER', rarity: 'rare', art: 'ranger', tint: null, avatar: 'avatar_p1', unlockCoins: 50000, unlockGems: null, unlockTour: 1 },
  hunter: { id: 'hunter', name: 'HUNTER', rarity: 'rare', art: 'hunter', tint: null, avatar: 'avatar_p1', unlockCoins: 50000, unlockGems: null, unlockTour: 2 },
  knight: { id: 'knight', name: 'KNIGHT', rarity: 'rare', art: 'knight', tint: null, avatar: 'avatar_p2', unlockCoins: 50000, unlockGems: null, unlockTour: 3 },
  shadow: { id: 'shadow', name: 'SHADOW', rarity: 'epic', art: 'shadow', tint: null, avatar: 'avatar_p2', unlockCoins: 150000, unlockGems: 1000, unlockTour: 4 },
  phoenix: { id: 'phoenix', name: 'PHOENIX', rarity: 'legendary', art: 'phoenix', tint: null, avatar: 'avatar_p1', unlockCoins: 400000, unlockGems: 2500, unlockTour: 8 },
  // Phase A (2026-12-15): 13 archers with our own names. Coins/gems per rarity as the existing archers; `unlockTour` is display only.
  scout: { id: 'scout', name: 'SCOUT', rarity: 'common', art: 'scout', tint: null, avatar: 'avatar_p1', unlockCoins: 5000, unlockGems: null, unlockTour: 1 },
  woodsman: { id: 'woodsman', name: 'WOODSMAN', rarity: 'common', art: 'woodsman', tint: null, avatar: 'avatar_p2', unlockCoins: 5000, unlockGems: null, unlockTour: 1 },
  trapper: { id: 'trapper', name: 'TRAPPER', rarity: 'common', art: 'trapper', tint: null, avatar: 'avatar_p1', unlockCoins: 5000, unlockGems: null, unlockTour: 2 },
  sailor: { id: 'sailor', name: 'SAILOR', rarity: 'common', art: 'sailor', tint: null, avatar: 'avatar_p2', unlockCoins: 5000, unlockGems: null, unlockTour: 2 },
  nomad: { id: 'nomad', name: 'NOMAD', rarity: 'common', art: 'nomad', tint: null, avatar: 'avatar_p1', unlockCoins: 5000, unlockGems: null, unlockTour: 3 },
  militia: { id: 'militia', name: 'MILITIA', rarity: 'common', art: 'militia', tint: null, avatar: 'avatar_p2', unlockCoins: 5000, unlockGems: null, unlockTour: 3 },
  falconer: { id: 'falconer', name: 'FALCONER', rarity: 'rare', art: 'falconer', tint: null, avatar: 'avatar_p1', unlockCoins: 50000, unlockGems: null, unlockTour: 3 },
  duelist: { id: 'duelist', name: 'DUELIST', rarity: 'rare', art: 'duelist', tint: null, avatar: 'avatar_p2', unlockCoins: 50000, unlockGems: null, unlockTour: 4 },
  mercenary: { id: 'mercenary', name: 'MERCENARY', rarity: 'rare', art: 'mercenary', tint: null, avatar: 'avatar_p1', unlockCoins: 50000, unlockGems: null, unlockTour: 5 },
  samurai: { id: 'samurai', name: 'SAMURAI', rarity: 'epic', art: 'samurai', tint: null, avatar: 'avatar_p2', unlockCoins: 150000, unlockGems: 1000, unlockTour: 5 },
  warlock: { id: 'warlock', name: 'WARLOCK', rarity: 'epic', art: 'warlock', tint: null, avatar: 'avatar_p1', unlockCoins: 150000, unlockGems: 1000, unlockTour: 6 },
  assassin: { id: 'assassin', name: 'ASSASSIN', rarity: 'epic', art: 'assassin', tint: null, avatar: 'avatar_p2', unlockCoins: 150000, unlockGems: 1000, unlockTour: 7 },
  dragoon: { id: 'dragoon', name: 'DRAGOON', rarity: 'legendary', art: 'dragoon', tint: null, avatar: 'avatar_p1', unlockCoins: 400000, unlockGems: 2500, unlockTour: 8 },
};
export const ARCHER_IDS = Object.keys(ARCHERS) as ArcherId[];
export const isArcherId = (x: unknown): x is ArcherId => typeof x === 'string' && Object.prototype.hasOwnProperty.call(ARCHERS, x);
/** What a client draws for an archer id it does not know (a newer client or server sent it): never crash, show a Soldier. */
export const UNKNOWN_ARCHER: ArcherId = 'soldier';
export const archerOrUnknown = (x: unknown): ArcherId => (isArcherId(x) ? x : UNKNOWN_ARCHER);
export const archersOf = (r: Rarity) => ARCHER_IDS.filter((id) => ARCHERS[id].rarity === r);

// ── Stats (ECONOMY.md §4.2) ─────────────────────────────────────────────────
/**
 * Whole numbers, like Cricket League: Health in HP, Damage = HP taken by a body hit (a leg hit is
 * half), Arrow speed on an index where 100 is the Common level-1 arrow. Each level adds the step.
 */
export const RARITY_BASE: Record<Rarity, { hp: number; hpStep: number; body: number; bodyStep: number; speed: number; speedStep: number }> = {
  common: { hp: 100, hpStep: 5, body: 30, bodyStep: 1, speed: 100, speedStep: 1 },
  rare: { hp: 110, hpStep: 6, body: 32, bodyStep: 1, speed: 102, speedStep: 1 },
  epic: { hp: 120, hpStep: 6, body: 35, bodyStep: 1, speed: 104, speedStep: 1 },
  legendary: { hp: 130, hpStep: 7, body: 37, bodyStep: 1, speed: 106, speedStep: 1 },
};
/** Seconds to full power — the same for every archer and bow (it was a stat until 2026-12-06). */
export const BASE_DRAW_TIME = 1.5;
export const MAX_ARCHER_LEVEL = 10;

// ── Bows and arrows (ECONOMY.md §4.6) ───────────────────────────────────────
/** 'starter' = the unlimited default item. */
export type GearRarity = 'starter' | Rarity;
export type BowId = 'training' | 'oak' | 'falcon' | 'storm' | 'dragonbone' | 'ashwood' | 'gale';
export type ArrowId = 'wooden' | 'iron' | 'steel' | 'obsidian' | 'starfire' | 'flint' | 'bronze' | 'thunder';

export interface BowDef {
  id: BowId;
  name: string;
  rarity: GearRarity;
  /** Extra HP on top of the archer's Health, for the whole match. */
  hp: number;
  /** Multiplies both ends of the arrow speed range. */
  speed: number;
}
export interface ArrowDef {
  id: ArrowId;
  name: string;
  rarity: GearRarity;
  /** Multiplies body/leg damage. */
  dmg: number;
  /** Multiplies the wind's push on this arrow. */
  wind: number;
}

export const BOWS: Record<BowId, BowDef> = {
  training: { id: 'training', name: 'TRAINING BOW', rarity: 'starter', hp: 0, speed: 1 },
  oak: { id: 'oak', name: 'OAK LONGBOW', rarity: 'common', hp: 3, speed: 1.02 },
  falcon: { id: 'falcon', name: 'FALCON BOW', rarity: 'rare', hp: 6, speed: 1.04 },
  storm: { id: 'storm', name: 'STORM BOW', rarity: 'epic', hp: 9, speed: 1.06 },
  dragonbone: { id: 'dragonbone', name: 'DRAGONBONE BOW', rarity: 'legendary', hp: 12, speed: 1.08 },
  // Phase A (2026-12-15): stats inside each rarity band, so duel balance is not disturbed.
  ashwood: { id: 'ashwood', name: 'ASHWOOD BOW', rarity: 'common', hp: 2, speed: 1.01 },
  gale: { id: 'gale', name: 'GALE BOW', rarity: 'epic', hp: 8, speed: 1.055 },
};
export const ARROWS: Record<ArrowId, ArrowDef> = {
  wooden: { id: 'wooden', name: 'WOODEN ARROW', rarity: 'starter', dmg: 1, wind: 1 },
  iron: { id: 'iron', name: 'IRON ARROW', rarity: 'common', dmg: 1.04, wind: 0.9 },
  steel: { id: 'steel', name: 'STEEL ARROW', rarity: 'rare', dmg: 1.08, wind: 0.8 },
  obsidian: { id: 'obsidian', name: 'OBSIDIAN ARROW', rarity: 'epic', dmg: 1.12, wind: 0.7 },
  starfire: { id: 'starfire', name: 'STARFIRE ARROW', rarity: 'legendary', dmg: 1.15, wind: 0.6 },
  flint: { id: 'flint', name: 'FLINT ARROW', rarity: 'common', dmg: 1.02, wind: 0.95 },
  bronze: { id: 'bronze', name: 'BRONZE ARROW', rarity: 'rare', dmg: 1.06, wind: 0.85 },
  thunder: { id: 'thunder', name: 'THUNDER ARROW', rarity: 'epic', dmg: 1.10, wind: 0.75 },
};
export const BOW_IDS = Object.keys(BOWS) as BowId[];
export const ARROW_IDS = Object.keys(ARROWS) as ArrowId[];
export const STARTER_BOW: BowId = 'training';
export const STARTER_ARROW: ArrowId = 'wooden';

/** What one archer carries into a duel. */
export interface Gear {
  bow: BowId;
  arrow: ArrowId;
}
export const STARTER_GEAR: Gear = { bow: STARTER_BOW, arrow: STARTER_ARROW };
export const isBowId = (x: unknown): x is BowId => typeof x === 'string' && (BOW_IDS as string[]).includes(x);
export const isArrowId = (x: unknown): x is ArrowId => typeof x === 'string' && (ARROW_IDS as string[]).includes(x);
/**
 * The non-Starter bow or arrow of a rarity, picked by a [0,1) roll: the lower half is a bow, the upper half an arrow, and
 * within its half the roll picks uniformly among that rarity's items (Common and Epic have two bows or arrows since phase A;
 * with one item per rarity this is the same pick as before). A rarity with no bow falls back to an arrow and vice versa.
 */
export function gearOfRarity(rarity: Rarity, r: number): { kind: 'bow'; id: BowId } | { kind: 'arrow'; id: ArrowId } {
  const bows = BOW_IDS.filter((b) => BOWS[b].rarity === rarity);
  const arrows = ARROW_IDS.filter((a) => ARROWS[a].rarity === rarity);
  const within = r < 0.5 ? r / 0.5 : (r - 0.5) / 0.5;
  const pick = <T,>(list: T[]): T => list[Math.min(list.length - 1, Math.floor(within * list.length))]!;
  if ((r < 0.5 && bows.length > 0) || arrows.length === 0) return { kind: 'bow', id: pick(bows) };
  return { kind: 'arrow', id: pick(arrows) };
}
// ── Spin & Win (ECONOMY.md §9.6) — free, once per UTC day ───────────────────
export type DailyPrize =
  | { kind: 'coins'; n: number }
  | { kind: 'gear'; rarity: Rarity; n: number }
  | { kind: 'cards'; n: number }
  | { kind: 'chest'; tier: ChestTier }
  | { kind: 'gems'; n: number };
/** Wheel slices in drawing order (clockwise from the top); weights sum to 100. */
export const SPIN_PRIZES: { prize: DailyPrize; weight: number }[] = [
  // Slice (i): CL's wheel pays 35% coins, 43% gems, 22% a pack (seen on a level-85 account). Free daily spin, odds published.
  { prize: { kind: 'coins', n: 250 }, weight: 18 },
  { prize: { kind: 'gems', n: 3 }, weight: 22 },
  { prize: { kind: 'chest', tier: 'basic' }, weight: 12 },
  { prize: { kind: 'coins', n: 500 }, weight: 8 },
  { prize: { kind: 'gems', n: 5 }, weight: 10 },
  { prize: { kind: 'coins', n: 1000 }, weight: 5 },
  { prize: { kind: 'chest', tier: 'silver' }, weight: 7 },
  { prize: { kind: 'gems', n: 10 }, weight: 11 },
  { prize: { kind: 'coins', n: 10000 }, weight: 4 },
  { prize: { kind: 'chest', tier: 'gold' }, weight: 3 },
];
/** What a bird pays in Daily Target Smash (ECONOMY.md §9.7). */
export const SMASH_PRIZES: { prize: DailyPrize; weight: number }[] = [
  { prize: { kind: 'coins', n: 3000 }, weight: 40 },
  { prize: { kind: 'gear', rarity: 'common', n: 3 }, weight: 25 },
  { prize: { kind: 'gear', rarity: 'rare', n: 2 }, weight: 15 },
  { prize: { kind: 'cards', n: 5 }, weight: 15 },
  { prize: { kind: 'gems', n: 2 }, weight: 5 },
];
/**
 * Target Smash: shoot birds. Each bird hit is either a prize (kept at risk) or a cross (lose it all, run over).
 * One of the first `birds` birds hit is the cross, at a position drawn when the run starts and held
 * on the server (never shown to the player). So the chance rises by itself, 1/6, 1/5 … and the 6th
 * would be certain: after `birds - 1` prizes the run cashes out by itself.
 * `minHitMs` = fastest believable gap between two hits.
 */
export const SMASH = { birds: 6, minHitMs: 600 };

/**
 * Bows and arrows inside a chest (ECONOMY.md §8), after Cricket League's bats and balls. Each entry rolls once per chest:
 * on a hit (`chance`, 1 = always) it grants `min`..`max` items of a rarity, `GEAR_USES_PER_ITEM` uses each.
 */
export interface ChestGearEntry { kind: 'bow' | 'arrow'; rarity: Rarity; min: number; max: number; chance: number }
/** Uses per bow or arrow item: our own number (CL sells its balls in stacks of 10 / 50 / 100). Estimate. */
export const GEAR_USES_PER_ITEM = { bow: 3, arrow: 5 } as const;

// ── Costs (ECONOMY.md §4.4) — index = current level − 1 ──────────────────────
// Sized to Cricket League's upgrade steps (parity slice d). Card steps for Common, Rare and Epic, and the Common coin
// steps, are CL's shipped `upgradeTemplates` (1.38.0 default config; CL's cheapest Common table), set 2026-12-26.
// Rare / Epic coins stay our own, lower than CL's, because we charge no entry fees (designs/research/
// cricket-league-numbers-vs-stick-archer.md §3.1). Legendary (CL has no such rarity) is fitted and marked est.
export const UPGRADE_CARDS: Record<Rarity, number[]> = {
  common: [4, 6, 10, 20, 50, 100, 150, 200, 250],
  rare: [4, 6, 10, 15, 25, 40, 60, 80, 100],
  epic: [3, 4, 6, 10, 14, 20, 25, 30, 50],
  legendary: [2, 3, 4, 6, 8, 12, 18, 25, 35],
};
export const UPGRADE_COINS: Record<Rarity, number[]> = {
  common: [500, 1000, 3000, 8000, 20_000, 40_000, 80_000, 150_000, 220_000],
  rare: [50_000, 55_000, 65_000, 100_000, 120_000, 140_000, 170_000, 220_000, 300_000],
  epic: [150_000, 150_000, 190_000, 240_000, 300_000, 380_000, 480_000, 600_000, 750_000],
  legendary: [200_000, 260_000, 330_000, 420_000, 530_000, 670_000, 840_000, 1_050_000, 1_300_000],
};
export const UNLOCK_CARDS: Record<Rarity, number> = { common: 20, rare: 50, epic: 125, legendary: 250 };
export const OVERFLOW_COINS: Record<Rarity, number> = { common: 50, rare: 100, epic: 250, legendary: 600 };

export const upgradeCoins = (r: Rarity, level: number) => UPGRADE_COINS[r][level - 1];
export const upgradeCards = (r: Rarity, level: number) => UPGRADE_CARDS[r][level - 1];

/**
 * Upgrade points (Cricket League's "P" bar, ECONOMY.md §4.5): each upgrade adds points, and a full bar pays a
 * fixed, listed reward. Never random. After the last bar the final one repeats.
 */
export interface UpgradeBar {
  points: number;
  coins?: number;
  gems?: number;
}
export const UPGRADE_POINTS = {
  perUpgrade: { common: 10, rare: 50, epic: 100, legendary: 200 } as Record<Rarity, number>,
  bars: [
    { points: 30, gems: 5 },
    { points: 150, coins: 2500 },
    { points: 300, gems: 10 },
    { points: 500, coins: 5000 },
    { points: 750, gems: 15 },
  ] as UpgradeBar[],
};
export const upgradeBarDef = (n: number): UpgradeBar => UPGRADE_POINTS.bars[Math.min(Math.max(0, n), UPGRADE_POINTS.bars.length - 1)];

// ── Tours (ECONOMY.md §5) — the table ends where arena art ends ───────────────
export interface TourDef {
  name: string;
  level: number;
  /** Coin multiplier for chests, ad rewards and wheel prizes. */
  mult: number;
  /** Multiplier on a rewarded match's coins only; far steeper than `mult` (ECONOMY.md §5). */
  matchMult: number;
  bg: 'arena_forest' | 'arena_canyon' | 'arena_fortress' | 'arena_duel' | 'arena_frozen' | 'arena_ruins' | 'arena_volcano' | 'arena_sky';
}
/**
 * Win prize = `coinsPerWin` 100 x `matchMult`: 50 / 100 / 200 / 500 / 1,000 / 2,000 / 5,000 / 10,000 coins at tours 1-8, the
 * owner's own ladder (2026-12-14). Cricket League's net wins (100 ... 240,000) assume an entry fee that cancels most of a prize;
 * we stake nothing and a loss pays 0, so copying them would flood coins and make coin-bought items too easy. Unlock levels of
 * tours 5-8 (10 / 12 / 14 / 16) are as seen in Cricket League; the settings are our own.
 */
export const TOURS: TourDef[] = [
  { name: 'FOREST', level: 1, mult: 1.0, matchMult: 0.5, bg: 'arena_forest' },
  { name: 'CANYON', level: 3, mult: 1.2, matchMult: 1, bg: 'arena_canyon' },
  { name: 'FORTRESS', level: 5, mult: 1.45, matchMult: 2, bg: 'arena_fortress' },
  { name: 'DUEL GROUNDS', level: 8, mult: 1.75, matchMult: 5, bg: 'arena_duel' },
  { name: 'FROZEN PASS', level: 10, mult: 2.1, matchMult: 10, bg: 'arena_frozen' },
  { name: 'DESERT RUINS', level: 12, mult: 2.5, matchMult: 20, bg: 'arena_ruins' },
  { name: 'VOLCANO RIM', level: 14, mult: 3.0, matchMult: 50, bg: 'arena_volcano' },
  { name: 'SKY CITADEL', level: 16, mult: 3.6, matchMult: 100, bg: 'arena_sky' },
];

// ── Match rewards (ECONOMY.md §6–7) ──────────────────────────────────────────
export const MATCH_REWARDS = {
  coinsPerMatch: 0,
  coinsPerWin: 100,
  // A loss pays 50 XP at Tour 1 in Cricket League (seen 2026-12-14); a win's XP was not seen, so a win keeps its 100 total (est.).
  xpPerMatch: 50,
  xpPerWin: 50,
  dailyRewardedMatches: 40,
  maxLevel: 100,
  /** Account XP to go from level L to L+1: `xpFirst + (L − 1) × xpStep + (L − 1)(L − 2) × xpCurve`, through Cricket League's 136 (level 1), 240 (level 2) and about 10,000 (level 85). */
  xpFirst: 136,
  xpStep: 104,
  /** Curvature fitted so level 85 needs about 10,000 (CL seen: level 1 = 136, level 2 = 240, level 85 ≈ 10,000). */
  xpCurve: 0.1618,
  milestoneEvery: 5,
  milestoneGems: 10,
};

/**
 * What reaching a level pays when Cricket League's own reward was seen: level 2 gave 20 gems and no coins
 * (a fresh account, 2026-12-14). Every other level keeps our rule (500 × level coins, gems every 5th) until seen.
 */
export const LEVEL_UP_SEEN: Record<number, { coins: number; gems: number }> = { 2: { coins: 0, gems: 20 } };

/** Coins a rewarded match pays at a tour's `matchMult`. Shown on the tour cards. */
export const matchCoins = (mult: number, won: boolean) => Math.round((MATCH_REWARDS.coinsPerMatch + (won ? MATCH_REWARDS.coinsPerWin : 0)) * mult);

// ── Chests (ECONOMY.md §8) ───────────────────────────────────────────────────
export type ChestTier = 'basic' | 'silver' | 'gold' | 'epic';
export const CHEST_TIERS: ChestTier[] = ['basic', 'silver', 'gold', 'epic'];
export const CHEST_SLOTS = 4;
/** Slot-card gradient per tier (top, bottom) so each chest reads by colour at a glance. */
export const CHEST_PLATE: Record<ChestTier, [string, string]> = {
  basic: ['#8fb2ea', '#34508f'], // deeper blue than the pale silver chest, so the metal stands out
  silver: ['#ffdb6e', '#c27a0c'],
  gold: ['#c8f6f8', '#3e98ad'],
  epic: ['#c98cff', '#5e22a8'],
};
export const CHESTS: Record<ChestTier, { label: string; minutes: number; coins: number; gems: number; /** top of the gem range; absent = always `gems` */ gemsMax?: number; cards: number; color: number }> = {
  // Shown names are one step up from the keys (owner request 2026-11-28): basic → SILVER,
  // silver → GOLD, gold → PLATINUM. Keys stay as they are — saves and the server use them.
  // Sized to Cricket League's packs (ECONOMY.md §8, parity slice c): Basic 3 cards + 100 coins in 3 h,
  // Deluxe 9 cards + about 300 coins (at the 1.75 tour) + 2 gems. Timers are CL's shipped `timedBoxes` (3 h / 8 h / 12 h,
  // set 2026-12-26; the old 4 h 4 m and 8 h 12 m were countdowns caught mid-timer). Epic's contents are estimates.
  basic: { label: 'SILVER', minutes: 180, coins: 100, gems: 0, cards: 3, color: 0xd4e2fa },
  silver: { label: 'GOLD', minutes: 480, coins: 170, gems: 2, gemsMax: 3, cards: 9, color: 0xffc933 },
  gold: { label: 'PLATINUM', minutes: 720, coins: 600, gems: 3, gemsMax: 4, cards: 13, color: 0x3fe4f5 },
  epic: { label: 'EPIC', minutes: 720, coins: 1500, gems: 15, cards: 45, color: 0xb35cff },
};
/** The unlock times before parity slice (c): a chest already unlocking when it shipped keeps its old timer. */
export const LEGACY_CHEST_MINUTES: Record<ChestTier, number> = { basic: 15, silver: 60, gold: 180, epic: 480 };
export const CHEST_ODDS_WIN: Record<ChestTier, number> = { basic: 0.55, silver: 0.3, gold: 0.13, epic: 0.02 };
export const CHEST_ODDS_FLAWLESS: Record<ChestTier, number> = { basic: 0.2, silver: 0.4, gold: 0.32, epic: 0.08 };
/**
 * Card rarities are rolled per pack, not per card (Cricket League's odds screens, §17.4): `guaranteed` cards of a rarity are always
 * in the chest, then each `chance` entry rolls once and, on a hit, one more card is that rarity. The rest are Common.
 * Basic, Deluxe (GOLD) and Elite (PLATINUM) are CL's published numbers; EPIC (Superstar) is an estimate: CL never showed it.
 */
export interface ChestPackOdds { guaranteed: Partial<Record<Rarity, number>>; chance: Partial<Record<Rarity, number>> }
export const CHEST_PACK_ODDS: Record<ChestTier, ChestPackOdds> = {
  basic: { guaranteed: {}, chance: { rare: 0.17, epic: 0.01 } },
  silver: { guaranteed: {}, chance: { rare: 0.7, epic: 0.02 } },
  gold: { guaranteed: { rare: 1 }, chance: { rare: 0.26, epic: 0.03 } },
  epic: { guaranteed: { rare: 13, epic: 5, legendary: 1 }, chance: { legendary: 0.35 } }, // est.: the old per-card 55/30/12/3 average
};
/** Card rarity of the Spin & Win "cards" prize: the old Gold-chest split, kept as it was (not a chest, so not part of this table). */
export const SPIN_CARD_SPLIT: Partial<Record<Rarity, number>> = { common: 0.85, rare: 0.15 };
export const CHEST_GEAR: Record<ChestTier, ChestGearEntry[]> = {
  basic: [],
  silver: [{ kind: 'arrow', rarity: 'common', min: 1, max: 3, chance: 1 }],
  gold: [
    { kind: 'bow', rarity: 'common', min: 1, max: 1, chance: 1 },
    { kind: 'arrow', rarity: 'common', min: 3, max: 3, chance: 1 },
    { kind: 'arrow', rarity: 'common', min: 1, max: 5, chance: 0.9 },
    { kind: 'bow', rarity: 'common', min: 1, max: 1, chance: 0.1 },
  ], // est. (epic below too): CL's Elite pack list, our uses per item
  epic: [
    { kind: 'bow', rarity: 'common', min: 1, max: 1, chance: 1 },
    { kind: 'arrow', rarity: 'common', min: 3, max: 5, chance: 1 },
    { kind: 'arrow', rarity: 'rare', min: 1, max: 2, chance: 0.5 },
    { kind: 'bow', rarity: 'rare', min: 1, max: 1, chance: 0.25 },
  ],
};

// ── Daily deals (ECONOMY.md §9.2) ────────────────────────────────────────────
/** Rarities a Wild Card can be bought for (ECONOMY.md §9.8); index = its flag in `deals.wild`. */
export const WILD_RARITIES = ['common', 'rare', 'epic'] as const;
export type WildRarity = (typeof WILD_RARITIES)[number];

export const DEALS = {
  // Coins are cheap in gems, as in Cricket League: 50 coins per gem (ECONOMY.md §3.2).
  coinBundle: { gems: 100, coins: 5000 },
  pickCards: { common: [20, 4000], rare: [6, 10_000], epic: [3, 15_000], legendary: [1, 30_000] } as Record<Rarity, [number, number]>,
  // One card per deal, at Cricket League's single-card prices: [cards, gems per card].
  gemCards: { common: [1, 10], rare: [1, 75], epic: [1, 250], legendary: [1, 600] } as Record<Rarity, [number, number]>,
  refreshGems: 20,
  /** Shop wild cards: fixed cards for an archer of that rarity you pick, once per rarity per day. */
  wildCards: { common: { cards: 5, gems: 100 }, rare: { cards: 4, gems: 600 }, epic: { cards: 4, gems: 2000 } } as Record<WildRarity, { cards: number; gems: number }>,
  /** Shop coin packs, gems → coins at a flat 50 coins per gem; no daily limit. */
  coinPacks: [{ coins: 5000, gems: 100 }, { coins: 25_000, gems: 500 }, { coins: 75_000, gems: 1500 }] as { coins: number; gems: number }[],
  /**
   * Shop gear packs, bought with gems in three stacks of [uses, gems] (slice j, CL's shop: bats 5 / 15 / 35, balls 10 / 50 / 100).
   * Common to Epic average the two CL items of a tier; Legendary has no CL item and is 1.5× Epic (est.).
   */
  gearPacks: {
    bow: {
      common: [[5, 22], [15, 55], [35, 100]], rare: [[5, 58], [15, 133], [35, 288]],
      epic: [[5, 110], [15, 270], [35, 515]], legendary: [[5, 165], [15, 405], [35, 770]],
    },
    arrow: {
      common: [[10, 15], [50, 50], [100, 80]], rare: [[10, 28], [50, 115], [100, 205]],
      epic: [[10, 55], [50, 225], [100, 370]], legendary: [[10, 85], [50, 340], [100, 555]],
    },
  } as Record<'bow' | 'arrow', Record<Rarity, [number, number][]>>,
  /** Slot 4 (ECONOMY.md §9.2): [uses, coins] of the day's rolled bow or arrow; coins only. */
  gear: { common: [5, 6000], rare: [3, 15_000], epic: [2, 40_000], legendary: [1, 90_000] } as Record<Rarity, [number, number]>,
  /** The day's gear-deal rarity. */
  gearOdds: { common: 0.55, rare: 0.3, epic: 0.12, legendary: 0.03 } as Record<Rarity, number>,
};

// ── Challenges (ECONOMY.md §9.3) — friend/gift ones are rolled only with accounts (server mode) ──
export type ChallengeMetric = 'wins' | 'headshots' | 'headshotsOneMatch' | 'flawless' | 'winTopTour' | 'birds' | 'chestsOpened' | 'plays' | 'winRarePlus' | 'friendDuels' | 'giftsSent' | 'smashCards';
/** Challenges that need friends: only rolled when social features are on. */
export const SOCIAL_METRICS: ReadonlySet<ChallengeMetric> = new Set<ChallengeMetric>(['friendDuels', 'giftsSent']);
/** Challenges screen rules (docs/superpowers/specs/2026-12-07-challenges-redesign-design.md). */
export const CHALLENGES = {
  dailyPoints: 15,
  weeklyPoints: 40,
  /** Points that fill the bar and give one pack. */
  packPoints: 500,
  /** Swaps a day in all; the first `freeSwaps` are free, the rest need a rewarded ad. */
  swapsPerDay: 3,
  freeSwaps: 1,
} as const;

export interface ChallengeDef {
  id: string;
  text: string;
  /** One line under the title: what to do, in plain words. */
  desc: string;
  metric: ChallengeMetric;
  target: number;
  coins: number;
  gems?: number;
  cards?: number;
  /** Added to the points bar when claimed. */
  points: number;
}
type RawChallenge = Omit<ChallengeDef, 'points'>;
const withPoints = (list: RawChallenge[], points: number): ChallengeDef[] => list.map((c) => ({ ...c, points }));

export const DAILY_CHALLENGES: ChallengeDef[] = withPoints([
  { id: 'win2', text: 'Win 2 duels', desc: 'Win 2 duels against players or bots', metric: 'wins', target: 2, coins: 500 },
  { id: 'win4', text: 'Win 4 duels', desc: 'Win 4 duels against players or bots', metric: 'wins', target: 4, coins: 1000 },
  { id: 'hs5', text: 'Land 5 headshots', desc: 'Land 5 headshots over any number of duels', metric: 'headshots', target: 5, coins: 700 },
  { id: 'hs3one', text: 'Land 3 headshots in one match', desc: 'Hit 3 headshots inside a single duel', metric: 'headshotsOneMatch', target: 3, coins: 1000 },
  { id: 'flawless', text: 'Win without losing a round', desc: 'Win a duel 5–0', metric: 'flawless', target: 1, coins: 1000 },
  { id: 'toptour', text: 'Win a duel in your highest tour', desc: 'Win a duel in the highest tour you have unlocked', metric: 'winTopTour', target: 1, coins: 700 },
  { id: 'bird', text: 'Hit a bird', desc: 'Shoot a bird out of the sky in a duel', metric: 'birds', target: 1, coins: 300 },
  { id: 'chest2', text: 'Open 2 chests', desc: 'Open 2 chests from your slots', metric: 'chestsOpened', target: 2, coins: 500, cards: 5 },
  { id: 'play5', text: 'Play 5 duels', desc: 'Play 5 duels, win or lose', metric: 'plays', target: 5, coins: 500 },
  { id: 'rarewin', text: 'Win with a Rare-or-better archer', desc: 'Win a duel with a Rare, Epic or Legendary archer', metric: 'winRarePlus', target: 1, coins: 700 },
  { id: 'friend1', text: 'Play a friend', desc: 'Finish a friendly duel with a friend', metric: 'friendDuels', target: 1, coins: 500 },
  { id: 'gift3', text: 'Send 3 gifts', desc: 'Send 3 gifts to your friends', metric: 'giftsSent', target: 3, coins: 300 },
  { id: 'smash2', text: 'Hit 2 Target Smash birds', desc: 'Hit 2 birds in today’s Target Smash', metric: 'smashCards', target: 2, coins: 500 },
], CHALLENGES.dailyPoints);
export const WEEKLY_CHALLENGES: ChallengeDef[] = withPoints([
  { id: 'w_win15', text: 'Win 15 duels', desc: 'Win 15 duels this week', metric: 'wins', target: 15, coins: 0, gems: 10 },
  { id: 'w_hs30', text: 'Land 30 headshots', desc: 'Land 30 headshots this week', metric: 'headshots', target: 30, coins: 0, gems: 10 },
  { id: 'w_chest10', text: 'Open 10 chests', desc: 'Open 10 chests this week', metric: 'chestsOpened', target: 10, coins: 0, gems: 10, cards: 20 },
], CHALLENGES.weeklyPoints);

// ── Achievements (ECONOMY.md §9.4) ───────────────────────────────────────────
export type AchievementStat = 'wins' | 'headshots' | 'flawless' | 'unlocked' | 'rareUnlockedAll' | 'maxed' | 'tour' | 'level' | 'chestsOpened' | 'linked' | 'friends' | 'friendWins';
export interface AchievementDef {
  id: string;
  text: string;
  stat: AchievementStat;
  target: number;
  gems?: number;
  cards?: number;
}
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'win1', text: 'First win', stat: 'wins', target: 1, gems: 5 },
  { id: 'hs1', text: 'First headshot', stat: 'headshots', target: 1, gems: 5 },
  { id: 'win10', text: 'Win 10 duels', stat: 'wins', target: 10, gems: 10 },
  { id: 'win100', text: 'Win 100 duels', stat: 'wins', target: 100, gems: 25 },
  { id: 'win1000', text: 'Win 1,000 duels', stat: 'wins', target: 1000, gems: 50 },
  { id: 'hs100', text: 'Land 100 headshots', stat: 'headshots', target: 100, gems: 10 },
  { id: 'hs1000', text: 'Land 1,000 headshots', stat: 'headshots', target: 1000, gems: 25 },
  { id: 'flawless1', text: 'Win 5–0', stat: 'flawless', target: 1, gems: 10 },
  { id: 'unlock1', text: 'Unlock a new archer', stat: 'unlocked', target: 2, cards: 20 },
  { id: 'rares', text: 'Unlock every Rare', stat: 'rareUnlockedAll', target: 1, gems: 25 },
  { id: 'max1', text: 'Max an archer to level 10', stat: 'maxed', target: 1, gems: 25 },
  { id: 'tour4', text: 'Reach the Duel Grounds', stat: 'tour', target: 4, gems: 10 },
  { id: 'lv10', text: 'Reach level 10', stat: 'level', target: 10, gems: 10 },
  { id: 'lv25', text: 'Reach level 25', stat: 'level', target: 25, gems: 15 },
  { id: 'lv50', text: 'Reach level 50', stat: 'level', target: 50, gems: 25 },
  { id: 'chest50', text: 'Open 50 chests', stat: 'chestsOpened', target: 50, gems: 15 },
  { id: 'link', text: 'Link a Google account', stat: 'linked', target: 1, gems: 100 },
  { id: 'friends5', text: 'Add 5 friends', stat: 'friends', target: 5, gems: 10 },
  { id: 'fwin10', text: 'Win 10 friendly duels', stat: 'friendWins', target: 10, gems: 10 },
];

/** Friend-list titles by account level, as Cricket League shows them (slice i): Trainee 4, Virtuoso 22, Expert 29, Professional 55. */
export const LEVEL_TITLES: { level: number; title: string }[] = [
  { level: 55, title: 'Professional' },
  { level: 29, title: 'Expert' },
  { level: 22, title: 'Virtuoso' },
  { level: 4, title: 'Trainee' },
];
export const levelTitle = (level: number): string => LEVEL_TITLES.find((t) => level >= t.level)?.title ?? 'Rookie';
