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

export type ArcherId = 'adventurer' | 'soldier' | 'ranger' | 'hunter' | 'knight' | 'shadow' | 'phoenix';

export interface ArcherDef {
  id: ArcherId;
  name: string;
  rarity: Rarity;
  /** Sprite set to draw with (new archers reuse the two painted sets until their art exists). */
  art: 'adventurer' | 'soldier';
  /** Placeholder colour tint for archers without their own art; null = original colours. */
  tint: number | null;
  avatar: 'avatar_p1' | 'avatar_p2';
  unlockCoins: number;
  unlockGems: number | null;
}

/** ECONOMY.md §4.1. Ids 2–6 are placeholders (tinted) until their art lands. */
export const ARCHERS: Record<ArcherId, ArcherDef> = {
  adventurer: { id: 'adventurer', name: 'ADVENTURER', rarity: 'common', art: 'adventurer', tint: null, avatar: 'avatar_p1', unlockCoins: 0, unlockGems: null },
  soldier: { id: 'soldier', name: 'SOLDIER', rarity: 'common', art: 'soldier', tint: null, avatar: 'avatar_p2', unlockCoins: 500, unlockGems: null },
  ranger: { id: 'ranger', name: 'RANGER', rarity: 'rare', art: 'adventurer', tint: 0x9cf09c, avatar: 'avatar_p1', unlockCoins: 2500, unlockGems: null },
  hunter: { id: 'hunter', name: 'HUNTER', rarity: 'rare', art: 'adventurer', tint: 0xffb08a, avatar: 'avatar_p1', unlockCoins: 4000, unlockGems: null },
  knight: { id: 'knight', name: 'KNIGHT', rarity: 'rare', art: 'soldier', tint: 0xffe08a, avatar: 'avatar_p2', unlockCoins: 6000, unlockGems: null },
  shadow: { id: 'shadow', name: 'SHADOW', rarity: 'epic', art: 'soldier', tint: 0xc9a2ff, avatar: 'avatar_p2', unlockCoins: 12000, unlockGems: 450 },
  phoenix: { id: 'phoenix', name: 'PHOENIX', rarity: 'legendary', art: 'adventurer', tint: 0xff8a5c, avatar: 'avatar_p1', unlockCoins: 30000, unlockGems: 1200 },
};
export const ARCHER_IDS = Object.keys(ARCHERS) as ArcherId[];
export const archersOf = (r: Rarity) => ARCHER_IDS.filter((id) => ARCHERS[id].rarity === r);

// ── Stats (ECONOMY.md §4.2) ─────────────────────────────────────────────────
export const RARITY_BASE: Record<Rarity, { hp: number; dmg: number; draw: number }> = {
  common: { hp: 100, dmg: 1.0, draw: 1.5 },
  rare: { hp: 110, dmg: 1.08, draw: 1.4 },
  epic: { hp: 120, dmg: 1.15, draw: 1.3 },
  legendary: { hp: 130, dmg: 1.22, draw: 1.2 },
};
export const UPGRADE_STEP = { hp: 0.05, dmg: 0.04, draw: 0.03 };
export const MAX_ARCHER_LEVEL = 10;

// ── Costs (ECONOMY.md §4.4) — index = current level − 1 ──────────────────────
export const UPGRADE_CARDS: Record<Rarity, number[]> = {
  common: [2, 4, 8, 15, 30, 60, 120, 250, 500],
  rare: [1, 2, 4, 8, 15, 30, 60, 125, 250],
  epic: [1, 1, 2, 4, 8, 15, 30, 60, 125],
  legendary: [1, 1, 1, 2, 4, 8, 15, 30, 60],
};
export const UPGRADE_COIN_BASE: Record<Rarity, number> = { common: 100, rare: 250, epic: 500, legendary: 1000 };
export const UNLOCK_CARDS: Record<Rarity, number> = { common: 20, rare: 50, epic: 125, legendary: 250 };
export const OVERFLOW_COINS: Record<Rarity, number> = { common: 5, rare: 10, epic: 25, legendary: 60 };

export const upgradeCoins = (r: Rarity, level: number) => UPGRADE_COIN_BASE[r] * 2 ** (level - 1);
export const upgradeCards = (r: Rarity, level: number) => UPGRADE_CARDS[r][level - 1];

// ── Tours (ECONOMY.md §5) — the table ends where arena art ends ───────────────
export interface TourDef {
  name: string;
  level: number;
  mult: number;
  bg: 'arena_forest' | 'arena_canyon' | 'arena_fortress' | 'arena_duel';
}
export const TOURS: TourDef[] = [
  { name: 'FOREST', level: 1, mult: 1.0, bg: 'arena_forest' },
  { name: 'CANYON', level: 3, mult: 1.2, bg: 'arena_canyon' },
  { name: 'FORTRESS', level: 6, mult: 1.45, bg: 'arena_fortress' },
  { name: 'DUEL GROUNDS', level: 10, mult: 1.75, bg: 'arena_duel' },
];

// ── Match rewards (ECONOMY.md §6–7) ──────────────────────────────────────────
export const MATCH_REWARDS = {
  coinsPerMatch: 10,
  coinsPerWin: 25,
  xpPerMatch: 25,
  xpPerWin: 75,
  practiceMult: 0.5,
  dailyRewardedMatches: 40,
  dailyRewardedPractice: 10,
  maxLevel: 50,
  milestoneEvery: 5,
  milestoneGems: 10,
};

/** Coins a rewarded match pays at a coin multiplier (tour × practice). Shown on the tour cards. */
export const matchCoins = (mult: number, won: boolean) => Math.round((MATCH_REWARDS.coinsPerMatch + (won ? MATCH_REWARDS.coinsPerWin : 0)) * mult);

// ── Chests (ECONOMY.md §8) ───────────────────────────────────────────────────
export type ChestTier = 'basic' | 'silver' | 'gold' | 'epic';
export const CHEST_TIERS: ChestTier[] = ['basic', 'silver', 'gold', 'epic'];
export const CHEST_SLOTS = 4;
/** Slot-card gradient per tier (top, bottom) so each chest reads by colour at a glance. */
export const CHEST_PLATE: Record<ChestTier, [string, string]> = {
  basic: ['#dfe6f2', '#7f8ca6'],
  silver: ['#ffdb6e', '#c27a0c'],
  gold: ['#c8f6f8', '#3e98ad'],
  epic: ['#c98cff', '#5e22a8'],
};
export const CHESTS: Record<ChestTier, { label: string; minutes: number; coins: number; gems: number; cards: number; color: number }> = {
  // Shown names are one step up from the keys (owner request 2026-11-28): basic → SILVER,
  // silver → GOLD, gold → PLATINUM. Keys stay as they are — saves and the server use them.
  basic: { label: 'SILVER', minutes: 15, coins: 150, gems: 0, cards: 8, color: 0xc9d3e3 },
  silver: { label: 'GOLD', minutes: 60, coins: 350, gems: 0, cards: 20, color: 0xffc933 },
  gold: { label: 'PLATINUM', minutes: 180, coins: 700, gems: 3, cards: 45, color: 0x8fe6ee },
  epic: { label: 'EPIC', minutes: 480, coins: 1200, gems: 15, cards: 100, color: 0xb35cff },
};
export const CHEST_ODDS_WIN: Record<ChestTier, number> = { basic: 0.55, silver: 0.3, gold: 0.13, epic: 0.02 };
export const CHEST_ODDS_FLAWLESS: Record<ChestTier, number> = { basic: 0.2, silver: 0.4, gold: 0.32, epic: 0.08 };
export const CHEST_RARITY_SPLIT: Record<ChestTier, Partial<Record<Rarity, number>>> = {
  basic: { common: 1 },
  silver: { common: 0.85, rare: 0.15 },
  gold: { common: 0.7, rare: 0.24, epic: 0.05, legendary: 0.01 },
  epic: { common: 0.55, rare: 0.3, epic: 0.12, legendary: 0.03 },
};
export const SKIP_MINUTES_PER_GEM = 10;

// ── Daily deals (ECONOMY.md §9.2) ────────────────────────────────────────────
export const DEALS = {
  coinBundle: { gems: 100, coins: 10_000 },
  pickCards: { common: [20, 400], rare: [6, 1000], epic: [3, 1500], legendary: [1, 3000] } as Record<Rarity, [number, number]>,
  gemCards: { common: [10, 2], rare: [10, 6], epic: [5, 15], legendary: [2, 40] } as Record<Rarity, [number, number]>,
  refreshGems: 20,
};

// ── Challenges (ECONOMY.md §9.3) — friend/gift ones are rolled only with accounts (server mode) ──
export type ChallengeMetric = 'wins' | 'headshots' | 'headshotsOneMatch' | 'flawless' | 'winTopTour' | 'birds' | 'chestsOpened' | 'plays' | 'winRarePlus' | 'friendDuels' | 'giftsSent';
/** Challenges that need friends: only rolled when social features are on. */
export const SOCIAL_METRICS: ReadonlySet<ChallengeMetric> = new Set<ChallengeMetric>(['friendDuels', 'giftsSent']);
export interface ChallengeDef {
  id: string;
  text: string;
  metric: ChallengeMetric;
  target: number;
  coins: number;
  gems?: number;
  cards?: number;
}
export const DAILY_CHALLENGES: ChallengeDef[] = [
  { id: 'win2', text: 'Win 2 duels', metric: 'wins', target: 2, coins: 100 },
  { id: 'win4', text: 'Win 4 duels', metric: 'wins', target: 4, coins: 200 },
  { id: 'hs5', text: 'Land 5 headshots', metric: 'headshots', target: 5, coins: 150 },
  { id: 'hs3one', text: 'Land 3 headshots in one match', metric: 'headshotsOneMatch', target: 3, coins: 200 },
  { id: 'flawless', text: 'Win without losing a round', metric: 'flawless', target: 1, coins: 200 },
  { id: 'toptour', text: 'Win a duel in your highest tour', metric: 'winTopTour', target: 1, coins: 150 },
  { id: 'bird', text: 'Hit a bird', metric: 'birds', target: 1, coins: 50 },
  { id: 'chest2', text: 'Open 2 chests', metric: 'chestsOpened', target: 2, coins: 100, cards: 5 },
  { id: 'play5', text: 'Play 5 duels', metric: 'plays', target: 5, coins: 100 },
  { id: 'rarewin', text: 'Win with a Rare-or-better archer', metric: 'winRarePlus', target: 1, coins: 150 },
  { id: 'friend1', text: 'Play a friend', metric: 'friendDuels', target: 1, coins: 100 },
  { id: 'gift3', text: 'Send 3 gifts', metric: 'giftsSent', target: 3, coins: 50 },
];
export const WEEKLY_CHALLENGES: ChallengeDef[] = [
  { id: 'w_win15', text: 'Win 15 duels', metric: 'wins', target: 15, coins: 0, gems: 10 },
  { id: 'w_hs30', text: 'Land 30 headshots', metric: 'headshots', target: 30, coins: 0, gems: 10 },
  { id: 'w_chest10', text: 'Open 10 chests', metric: 'chestsOpened', target: 10, coins: 0, gems: 10, cards: 20 },
];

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
