import { ECONOMY } from '../config';
import type { Limit } from './guard';
import { makeRng } from '../util/math';
import {
  ACHIEVEMENTS,
  AchievementDef,
  ARCHER_IDS,
  ARCHERS,
  ArcherId,
  archersOf,
  ArrowId,
  ARROWS,
  BowId,
  BOWS,
  CHEST_GEAR,
  GEAR_USES_PER_ITEM,
  DailyPrize,
  SMASH,
  SMASH_PRIZES,
  SPIN_PRIZES,
  Gear,
  gearOfRarity,
  isArrowId,
  isBowId,
  STARTER_ARROW,
  STARTER_BOW,
  CHEST_ODDS_FLAWLESS,
  CHEST_ODDS_WIN,
  CHEST_PACK_ODDS,
  SPIN_CARD_SPLIT,
  CHEST_SLOTS,
  CHEST_TIERS,
  ChestTier,
  CHESTS,
  LEGACY_CHEST_MINUTES,
  LEVEL_UP_SEEN,
  CHALLENGES,
  ChallengeDef,
  ChallengeMetric,
  DAILY_CHALLENGES,
  SOCIAL_METRICS,
  DEALS,
  MATCH_REWARDS,
  MAX_ARCHER_LEVEL,
  OVERFLOW_COINS,
  Rarity,
  RARITIES,
  TOURS,
  UPGRADE_POINTS,
  upgradeBarDef,
  upgradeCards,
  upgradeCoins,
  WEEKLY_CHALLENGES,
  WILD_RARITIES,
  WildRarity,
} from './data';
import { defaultTunables, matchCoinsOf, Tunables } from './tunables';
import { LEAGUE_MIN_WINS, leaguePrize, weekIndex } from './league';
import { Grant, grantOf, isProductId, ProductId, STARTER } from './purchases';
import { ADS, AD_PLACEMENTS, AdPlacement, AdsState, TOTAL_EXEMPT, defaultAds, migrateAds, zeroCounts } from './ads';

/**
 * The economy rules (docs/ECONOMY.md), run on the device for now. Every public method is one
 * future Cloud Function (ECONOMY.md §13.2): same inputs, same checks, same result — only where
 * it runs changes. Methods never let a balance go negative and return a reason when they refuse.
 */

export interface ArcherState {
  owned: boolean;
  level: number;
  cards: number;
}

export interface ChestSlot {
  tier: ChestTier;
  /** 0 = waiting to be started. */
  startedAt: number;
  /** Tour coin multiplier when it was earned. */
  mult: number;
  /** Unlock time in ms, fixed when it starts; saves from before it existed use the old table. */
  ms?: number;
}

export interface ChallengeState {
  id: string;
  progress: number;
  claimed: boolean;
}

/** Bows and arrows (ECONOMY.md §4.6): uses left per item; Starter items are unlimited and never stored. */
export interface GearState {
  bows: Partial<Record<BowId, number>>;
  arrows: Partial<Record<ArrowId, number>>;
  bow: BowId;
  arrow: ArrowId;
}

export interface EcoState {
  archers: Record<ArcherId, ArcherState>;
  gear: GearState;
  tour: number;
  chests: (ChestSlot | null)[];
  day: number;
  deals: { sold: [boolean, boolean, boolean, boolean]; refreshes: number; gemArcher: ArcherId; gear: GearItemRef; wild: [boolean, boolean, boolean] };
  /** The Starter Bundle's window (ECONOMY.md §11.2): set at the player's 3rd match. */
  starter: { offeredAt: number | null; bought: boolean };
  /** Gems taken back by refunds since the player last saw the notice. */
  refunds: { gems: number };
  /** Rewarded-ad counters, open tickets and the last paid match (ECONOMY.md §11.3). */
  ads: AdsState;
  /** Challenge points toward the next pack (0 to packPoints-1). */
  points: number;
  /** Packs the bar has earned and the player has not opened. */
  packsReady: number;
  /** Upgrade points (UPGRADE_POINTS): points in the current bar, and how many bars have been filled. */
  upgrade: { points: number; bar: number };
  /** The latest weekly league prize paid, as a week index (league.ts weekIndex); -1 = none yet. */
  league: { claimedWeek: number };
  daily: {
    challenges: ChallengeState[];
    /** Challenge swaps used today (CHALLENGES.freeSwaps are free, the rest need an ad). */
    swaps: number;
    matches: number;
    practice: number;
    /** Spin & Win used today (ECONOMY.md §9.6). */
    spun: boolean;
    /**
     * Today's Target Smash (§9.7); null = not started. `pending` = prizes won so far, rolled but not
     * yet paid (a cross wipes them, a cash-out pays them); `lastAt` = time of the last bird hit.
     */
    smash: { startedAt: number; lastAt?: number; pending?: ChestContents[]; claimed: boolean; /** which hit (1-based) is the cross; drawn at the start, held on the server */ crossAt?: number } | null;
  };
  week: number;
  weekly: ChallengeState;
  /** Profile "Current week": counted matches since Monday 00:00 UTC (reset when the week rolls). */
  weekStats: { matches: number; wins: number; headshots: number; flawless: number; bestStreak: number };
  totals: { wins: number; headshots: number; flawless: number; birds: number; chestsOpened: number; friends: number; friendWins: number;
    /** Wins in a row now / the longest run; any counted loss resets the first (practice vs the computer is ignored). */
    winStreak: number; bestStreak: number };
  claimedAchievements: string[];
}

/** The slice of the player profile the economy reads and writes. */
export interface EcoProfile {
  coins: number;
  gems: number;
  level: number;
  xp: number;
  totalXp: number;
  wins: number;
  losses: number;
  character: ArcherId;
  rewardedMatchIds: string[];
  activeMatchId: string | null;
  localUid: string;
  eco: EcoState;
  lastHourlyClaim: number; // epoch ms, 0 = never
  last12hClaim: number;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

export interface MatchEvent {
  /** 'friend' = a private duel with a friend (XP only, ECONOMY.md §7). */
  mode: 'online' | 'bot' | 'cpu' | 'friend';
  won: boolean;
  matchId?: string;
  /** [me, opponent] */
  scores: [number, number];
  headshots: number;
  birds: number;
  /** The player left or lost the connection (C4/C6): a loss with no rewards that concedes the win. */
  abandon?: true;
}

export interface MatchReward {
  coins: number;
  xp: number;
  gems: number;
  levelsGained: number;
  levelUpCoins: number;
  chest: ChestTier | null;
  chestSlotsFull: boolean;
  capped: boolean;
  completed: string[];
  newTour: number | null;
  /** Offline: the report is queued and pays on reconnect. */
  queued?: boolean;
  /** No valid ticket (offline, too fast, reused): only the win/loss record changed. */
  statsOnly?: boolean;
  /** Online win waiting for the opponent's report. */
  pending?: boolean;
  /** Anti-cheat v2: why this paid match gave XP only (per-opponent limit, cheat flag, integrity). */
  limited?: Limit;
}

export interface ChestContents {
  coins: number;
  gems: number;
  cards: Partial<Record<ArcherId, number>>;
  overflowCoins: number;
  /** Bow or arrow uses (ECONOMY.md §8); absent in chests rolled before bows and arrows existed, and in Basic chests. */
  gear?: GearGrant;
  /** The rest of the gear when a chest holds several. Older app builds read only `gear` and ignore this, so they show one item. */
  extraGear?: GearGrant[];
}

/** One bow or arrow (no count). */
export type GearItemRef = { kind: 'bow'; id: BowId } | { kind: 'arrow'; id: ArrowId };

export type GearGrant = { kind: 'bow'; id: BowId; n: number } | { kind: 'arrow'; id: ArrowId; n: number };

export const DAY_MS = 86_400_000;
/** XP to go from `level` to the next (ECONOMY.md §6): 136 at level 1, 240 at level 2, about 10,000 at level 85. */
export const xpToAdvance = (level: number) =>
  Math.round(MATCH_REWARDS.xpFirst + (level - 1) * MATCH_REWARDS.xpStep + (level - 1) * (level - 2) * MATCH_REWARDS.xpCurve);

export function defaultEco(): EcoState {
  const archers = {} as Record<ArcherId, ArcherState>;
  for (const id of ARCHER_IDS) archers[id] = { owned: id === 'adventurer', level: 1, cards: 0 };
  return {
    archers,
    gear: { bows: {}, arrows: {}, bow: STARTER_BOW, arrow: STARTER_ARROW },
    tour: 0,
    chests: Array(CHEST_SLOTS).fill(null),
    day: -1,
    deals: { sold: [false, false, false, false], refreshes: 0, gemArcher: 'ranger', gear: { kind: 'bow', id: 'oak' }, wild: [false, false, false] },
    starter: { offeredAt: null, bought: false },
    refunds: { gems: 0 },
    ads: defaultAds(),
    points: 0,
    packsReady: 0,
    upgrade: { points: 0, bar: 0 },
    league: { claimedWeek: -1 },
    daily: { challenges: [], swaps: 0, matches: 0, practice: 0, spun: false, smash: null },
    week: -1,
    weekStats: { matches: 0, wins: 0, headshots: 0, flawless: 0, bestStreak: 0 },
    weekly: { id: WEEKLY_CHALLENGES[0].id, progress: 0, claimed: false },
    totals: { wins: 0, headshots: 0, flawless: 0, birds: 0, chestsOpened: 0, friends: 0, friendWins: 0, winStreak: 0, bestStreak: 0 },
    claimedAchievements: [],
  };
}

/** Fill in anything an older save is missing (additive migration). */
export function migrateEco(raw: Partial<EcoState> | undefined, ownedSoldier: boolean): EcoState {
  const d = defaultEco();
  const e = { ...d, ...(raw ?? {}) } as EcoState;
  e.archers = { ...d.archers, ...(raw?.archers ?? {}) };
  if (ownedSoldier) e.archers.soldier.owned = true;
  e.archers.adventurer.owned = true;
  e.totals = { ...d.totals, ...(raw?.totals ?? {}) };
  e.weekStats = { ...d.weekStats, ...(raw?.weekStats ?? {}) };
  e.daily = { ...d.daily, ...(raw?.daily ?? {}) };
  const oldFlag = (raw?.daily as { rerolled?: boolean } | undefined)?.rerolled;
  delete (e.daily as { rerolled?: boolean }).rerolled;
  e.daily.swaps = Math.min(CHALLENGES.swapsPerDay, Math.max(0, Math.floor(Number(raw?.daily?.swaps ?? (oldFlag ? 1 : 0)) || 0)));
  e.points = Math.max(0, Math.floor(Number(raw?.points) || 0));
  e.packsReady = Math.max(0, Math.floor(Number(raw?.packsReady) || 0));
  e.league = { claimedWeek: Math.floor(Number(raw?.league?.claimedWeek)) >= 0 ? Math.floor(Number(raw?.league?.claimedWeek)) : -1 };
  e.upgrade = { points: Math.max(0, Math.floor(Number(raw?.upgrade?.points) || 0)), bar: Math.max(0, Math.floor(Number(raw?.upgrade?.bar) || 0)) };
  e.deals = { ...d.deals, ...(raw?.deals ?? {}) };
  e.deals.sold = [0, 1, 2, 3].map((i) => !!e.deals.sold?.[i]) as EcoState['deals']['sold'];
  e.deals.wild = [0, 1, 2].map((i) => !!e.deals.wild?.[i]) as EcoState['deals']['wild'];
  e.starter = { offeredAt: typeof raw?.starter?.offeredAt === 'number' ? raw.starter.offeredAt : null, bought: !!raw?.starter?.bought };
  e.refunds = { gems: Math.max(0, Math.floor(Number(raw?.refunds?.gems) || 0)) };
  e.ads = migrateAds(raw?.ads);
  if (!e.deals.gear || !(e.deals.gear.kind === 'bow' ? isBowId(e.deals.gear.id) : isArrowId(e.deals.gear.id))) e.deals.gear = d.deals.gear;
  const g = raw?.gear;
  e.gear = {
    bows: { ...(g?.bows ?? {}) },
    arrows: { ...(g?.arrows ?? {}) },
    bow: isBowId(g?.bow) ? g.bow : STARTER_BOW,
    arrow: isArrowId(g?.arrow) ? g.arrow : STARTER_ARROW,
  };
  e.chests = Array.from({ length: CHEST_SLOTS }, (_, i) => e.chests?.[i] ?? null);
  return e;
}

export class Economy {
  constructor(
    private readonly p: () => EcoProfile,
    private readonly commit: () => void,
    private readonly now: () => number = () => Date.now(),
    private readonly rng: () => number = Math.random,
    /** Social features on (accounts): friend challenges can be rolled. */
    private readonly social: () => boolean = () => false,
    /** The owner-editable numbers (tunables.ts): the defaults unless the server passes its own. */
    private readonly tun: () => Tunables = defaultTunables,
  ) {}

  private get prof() {
    return this.p();
  }
  private get e() {
    return this.prof.eco;
  }

  // ── archers ─────────────────────────────────────────────────────────────
  archer(id: ArcherId) {
    return this.e.archers[id];
  }

  selectArcher(id: ArcherId): Result {
    if (!this.archer(id).owned) return { ok: false, reason: 'Not unlocked yet' };
    this.prof.character = id;
    this.commit();
    return { ok: true };
  }

  // ── bows and arrows (ECONOMY.md §4.6) ───────────────────────────────────
  /** Uses left; Infinity for the Starter items. */
  bowCount(id: BowId): number {
    return BOWS[id].rarity === 'starter' ? Infinity : this.e.gear.bows[id] ?? 0;
  }
  arrowCount(id: ArrowId): number {
    return ARROWS[id].rarity === 'starter' ? Infinity : this.e.gear.arrows[id] ?? 0;
  }
  /** The gear the next match uses: the equipped items, or Starter for any that ran out. */
  get gear(): Gear {
    const g = this.e.gear;
    return { bow: this.bowCount(g.bow) > 0 ? g.bow : STARTER_BOW, arrow: this.arrowCount(g.arrow) > 0 ? g.arrow : STARTER_ARROW };
  }
  equipBow(id: BowId): Result {
    if (!isBowId(id)) return { ok: false, reason: 'Unknown bow' };
    if (this.bowCount(id) <= 0) return { ok: false, reason: 'None left' };
    this.e.gear.bow = id;
    this.commit();
    return { ok: true };
  }
  equipArrow(id: ArrowId): Result {
    if (!isArrowId(id)) return { ok: false, reason: 'Unknown arrow' };
    if (this.arrowCount(id) <= 0) return { ok: false, reason: 'None left' };
    this.e.gear.arrow = id;
    this.commit();
    return { ok: true };
  }
  /**
   * A bot or online match starts: uses up 1 of each equipped non-Starter item and returns the gear
   * the match is played with. An item that runs out falls back to Starter for the next match.
   */
  useGear(): Gear {
    const used = this.gear;
    const g = this.e.gear;
    if (BOWS[used.bow].rarity !== 'starter') {
      g.bows[used.bow] = Math.max(0, (g.bows[used.bow] ?? 0) - 1);
      if (!g.bows[used.bow]) g.bow = STARTER_BOW;
    }
    if (ARROWS[used.arrow].rarity !== 'starter') {
      g.arrows[used.arrow] = Math.max(0, (g.arrows[used.arrow] ?? 0) - 1);
      if (!g.arrows[used.arrow]) g.arrow = STARTER_ARROW;
    }
    this.commit();
    return used;
  }
  addGear(grant: GearGrant) {
    const n = Math.max(0, Math.floor(grant.n));
    if (grant.kind === 'bow') this.e.gear.bows[grant.id] = (this.e.gear.bows[grant.id] ?? 0) + n;
    else this.e.gear.arrows[grant.id] = (this.e.gear.arrows[grant.id] ?? 0) + n;
  }
  private rollSpinRarity(): Rarity {
    let r = this.rng();
    for (const ra of RARITIES) {
      const p = SPIN_CARD_SPLIT[ra] ?? 0;
      if (r < p) return ra;
      r -= p;
    }
    return 'common';
  }
  /** The gear a chest tier holds (CHEST_GEAR): each entry rolls once; the grants come back in table order. */
  rollGear(tier: ChestTier): GearGrant[] {
    const out: GearGrant[] = [];
    for (const e of CHEST_GEAR[tier]) {
      if (e.chance < 1 && this.rng() >= e.chance) continue;
      const items = e.min + Math.floor(this.rng() * (e.max - e.min + 1));
      // Pick uniformly among that rarity's bows (or arrows): Common and Epic have two of each since roster phase A.
      const half = this.rng() * 0.5;
      const g = gearOfRarity(e.rarity, e.kind === 'bow' ? half : 0.5 + half);
      out.push({ ...g, n: items * GEAR_USES_PER_ITEM[e.kind] });
    }
    return out;
  }

  /** Cards needed for the next upgrade (null while locked: unlocking costs coins/gems, not cards; null at max). */
  nextCardGoal(id: ArcherId): number | null {
    const a = this.archer(id);
    const r = ARCHERS[id].rarity;
    if (!a.owned) return null;
    return a.level >= MAX_ARCHER_LEVEL ? null : this.tun().archers[id]?.upgradeCards[a.level - 1] ?? upgradeCards(r, a.level);
  }

  unlock(id: ArcherId, route: 'coins' | 'gems'): Result {
    const a = this.archer(id);
    const def = ARCHERS[id];
    if (a.owned) return { ok: false, reason: 'Already unlocked' };
    if (route === 'coins') {
      const price = this.tun().archers[id]?.unlockCoins ?? def.unlockCoins;
      if (this.prof.coins < price) return { ok: false, reason: 'Not enough coins' };
      this.prof.coins -= price;
    } else if (route === 'gems') {
      const price = def.unlockGems === null ? null : this.tun().archers[id]?.unlockGems ?? def.unlockGems;
      if (price === null) return { ok: false, reason: "Can't be bought with gems" };
      if (this.prof.gems < price) return { ok: false, reason: 'Not enough gems' };
      this.prof.gems -= price;
    } else {
      return { ok: false, reason: 'Bad route' };
    }
    a.owned = true;
    a.cards += 1; // an unlock starts the archer's upgrade track
    this.commit();
    return { ok: true };
  }

  upgradeCost(id: ArcherId): { coins: number; cards: number } | null {
    const a = this.archer(id);
    if (!a.owned || a.level >= MAX_ARCHER_LEVEL) return null;
    const r = ARCHERS[id].rarity;
    const mine = this.tun().archers[id];
    return { coins: mine?.upgradeCoins[a.level - 1] ?? upgradeCoins(r, a.level), cards: mine?.upgradeCards[a.level - 1] ?? upgradeCards(r, a.level) };
  }

  canUpgrade(id: ArcherId) {
    const c = this.upgradeCost(id);
    return !!c && this.archer(id).cards >= c.cards && this.prof.coins >= c.coins;
  }

  /**
   * Last week's league prize (league.ts LEAGUE_PRIZES), paid once. The server read the rank and win count from
   * the closed board (`rank` ties share a place); only the week just ended can be claimed.
   */
  claimLeaguePrize(week: number, rank: number, wins: number): Result<{ coins: number; rank: number }> {
    const current = weekIndex(this.now());
    if (!Number.isInteger(week) || week !== current - 1) return { ok: false, reason: 'That week is closed' };
    if (week <= this.e.league.claimedWeek) return { ok: false, reason: 'Already collected' };
    if (wins < LEAGUE_MIN_WINS) return { ok: false, reason: `Win ${LEAGUE_MIN_WINS} ranked matches in a week to be paid` };
    const coins = leaguePrize(rank);
    if (coins <= 0) return { ok: false, reason: 'No prize for that place' };
    this.prof.coins += coins;
    this.e.league.claimedWeek = week;
    this.commit();
    return { ok: true, coins, rank };
  }

  /** True when last week's prize could still be collected (the screen then asks the server for the rank). */
  leagueClaimable(): boolean {
    return this.e.league.claimedWeek < weekIndex(this.now()) - 1;
  }

  /** The upgrade-points bar as the Archers screen draws it: points in the bar, its size, and what it pays. */
  upgradeBar(): { points: number; target: number; coins: number; gems: number } {
    const d = upgradeBarDef(this.e.upgrade.bar);
    return { points: this.e.upgrade.points, target: d.points, coins: d.coins ?? 0, gems: d.gems ?? 0 };
  }

  upgrade(id: ArcherId): Result<{ level: number; points: number; bonus: { coins: number; gems: number } }> {
    const a = this.archer(id);
    const c = this.upgradeCost(id);
    if (!c) return { ok: false, reason: a.owned ? 'Already at max level' : 'Not unlocked yet' };
    if (a.cards < c.cards) return { ok: false, reason: 'Not enough cards' };
    if (this.prof.coins < c.coins) return { ok: false, reason: 'Not enough coins' };
    a.cards -= c.cards;
    this.prof.coins -= c.coins;
    a.level++;
    if (a.level === MAX_ARCHER_LEVEL) this.convertOverflow(id);
    // Upgrade points: every full bar pays its listed reward; extra points carry into the next bar.
    const points = this.tun().archers[id]?.upgradePoints ?? UPGRADE_POINTS.perUpgrade[ARCHERS[id].rarity];
    const bonus = { coins: 0, gems: 0 };
    const u = this.e.upgrade;
    u.points += points;
    for (let d = upgradeBarDef(u.bar); u.points >= d.points; d = upgradeBarDef(u.bar)) {
      u.points -= d.points;
      u.bar++;
      bonus.coins += d.coins ?? 0;
      bonus.gems += d.gems ?? 0;
    }
    this.prof.coins += bonus.coins;
    this.prof.gems += bonus.gems;
    this.commit();
    return { ok: true, level: a.level, points, bonus };
  }

  /** Cards go to an archer; on a maxed archer they become coins (ECONOMY.md §4.4). Returns overflow coins. */
  private addCards(id: ArcherId, n: number): number {
    const a = this.archer(id);
    a.cards += n;
    return a.owned && a.level >= MAX_ARCHER_LEVEL ? this.convertOverflow(id) : 0;
  }

  private convertOverflow(id: ArcherId): number {
    const a = this.archer(id);
    const coins = a.cards * (this.tun().archers[id]?.overflowCoins ?? OVERFLOW_COINS[ARCHERS[id].rarity]);
    this.prof.coins += coins;
    a.cards = 0;
    return coins;
  }

  // ── tours ───────────────────────────────────────────────────────────────
  unlockedTours(level = this.prof.level) {
    return this.tun().tours.filter((t) => level >= t.level).length;
  }

  selectTour(i: number): Result {
    if (i < 0 || i >= this.unlockedTours()) return { ok: false, reason: 'Tour locked' };
    this.e.tour = i;
    this.commit();
    return { ok: true };
  }

  // ── timed chest (hourly) ────────────────────────────────────────────────
  claimTimedChest(kind: 'hourly'): Result<{ coins: number; gems: number }> {
    if (kind !== 'hourly') return { ok: false, reason: 'Unknown reward' };
    const p = this.prof;
    const now = this.now();
    if (p.lastHourlyClaim + ECONOMY.hourlyCooldownMs > now) return { ok: false, reason: 'Not ready yet' };
    p.coins += ECONOMY.hourlyCoins;
    p.lastHourlyClaim = now;
    this.commit();
    return { ok: true, coins: ECONOMY.hourlyCoins, gems: 0 };
  }

  get tourIndex() {
    return Math.max(0, Math.min(this.e.tour, this.unlockedTours() - 1));
  }

  get tour() {
    return { ...TOURS[this.tourIndex]!, ...this.tun().tours[this.tourIndex] };
  }

  // ── matches ─────────────────────────────────────────────────────────────
  reportMatch(ev: MatchEvent, opts: { xpOnly?: Limit } = {}): MatchReward {
    this.ensureDaily();
    const p = this.prof;
    if (ev.abandon) {
      // Left or dropped (C4/C6): a loss on the record, no coins or XP.
      if (p.activeMatchId === ev.matchId) p.activeMatchId = null;
      return this.recordResult(ev.matchId, false);
    }
    const none: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null };
    if (ev.matchId) {
      if (p.rewardedMatchIds.includes(ev.matchId)) return none; // paid once (P1)
      p.rewardedMatchIds = [...p.rewardedMatchIds, ev.matchId].slice(-30);
      if (p.activeMatchId === ev.matchId) p.activeMatchId = null;
    }
    // Practice vs the computer is training only (owner decision 2026-11-29): no coins, XP or
    // chest, no challenge or achievement progress, and the win/loss record is left alone.
    if (ev.mode === 'cpu') {
      this.commit();
      return none;
    }
    this.tally(ev.won);

    const friendly = ev.mode === 'friend';
    const d = this.e.daily;
    const capped = d.matches >= MATCH_REWARDS.dailyRewardedMatches;
    d.matches++;

    const mult = this.tour.mult;
    // Friendly duels pay XP only, and nothing past the daily cap (stops friends farming level-ups).
    const xpOnly = opts.xpOnly;
    const coins = capped || friendly || xpOnly ? 0 : matchCoinsOf(this.tun(), this.tour.matchMult, ev.won);
    const xp = friendly && capped ? 0 : this.tun().match.xpPerMatch + (ev.won ? this.tun().match.xpPerWin : 0);
    p.coins += coins;
    // The match that paid coins is the one a rewarded ad can add to (ECONOMY.md §11.3).
    if (coins > 0 && ev.matchId) this.e.ads.lastMatch = { id: ev.matchId, coins: Math.round(ADS.doubleCoins * mult), used: false };
    const toursBefore = this.unlockedTours();
    const lv = this.addXp(xp);
    const newTour = this.unlockedTours() > toursBefore ? this.unlockedTours() - 1 : null;

    // Chest on a win (not a friendly duel, not past the daily cap).
    let chest: ChestTier | null = null;
    let chestSlotsFull = false;
    if (ev.won && !friendly && !capped && !xpOnly) {
      const slot = this.e.chests.findIndex((c) => c === null);
      if (slot < 0) chestSlotsFull = true;
      else {
        const flawless = ev.scores[1] === 0;
        chest = this.rollTier(flawless ? CHEST_ODDS_FLAWLESS : CHEST_ODDS_WIN);
        this.e.chests[slot] = { tier: chest, startedAt: 0, mult: this.tour.mult };
      }
    }

    // Challenges and achievements.
    const completed: string[] = [];
    const bump = (metric: ChallengeMetric, by: number) => completed.push(...this.progress(metric, by));
    if (friendly) {
      // Friendly duels count only for friend goals (ECONOMY.md §7, §10).
      bump('friendDuels', 1);
      if (ev.won) this.e.totals.friendWins++;
      this.commit();
      return { coins, xp, gems: lv.gems, levelsGained: lv.levels, levelUpCoins: lv.coins, chest, chestSlotsFull, capped, completed, newTour, ...(xpOnly ? { limited: xpOnly } : {}) };
    }
    bump('plays', 1);
    {
      const flawless = ev.won && ev.scores[1] === 0;
      if (ev.won) {
        bump('wins', 1);
        this.e.totals.wins++;
        if (this.e.tour === this.unlockedTours() - 1) bump('winTopTour', 1);
        if (ARCHERS[p.character].rarity !== 'common') bump('winRarePlus', 1);
      }
      if (flawless) {
        bump('flawless', 1);
        this.e.totals.flawless++;
        this.e.weekStats.flawless++;
      }
      bump('headshots', ev.headshots);
      this.e.totals.headshots += ev.headshots;
      this.e.weekStats.headshots += ev.headshots;
      if (ev.headshots >= 3) bump('headshotsOneMatch', 1);
      bump('birds', ev.birds);
      this.e.totals.birds += ev.birds;
    }
    this.commit();
    return { coins, xp, gems: lv.gems, levelsGained: lv.levels, levelUpCoins: lv.coins, chest, chestSlotsFull, capped, completed, newTour, ...(xpOnly ? { limited: xpOnly } : {}) };
  }

  // ── social side effects (the eco function's social actions) ─────────────
  /** A gift was sent: progresses "Send 3 gifts". Returns completed challenge texts. */
  recordGiftSent(): string[] {
    const done = this.progress('giftsSent', 1);
    this.commit();
    return done;
  }

  /** Collected gift coins (they come from the game, not the sender's wallet). */
  receiveGifts(coins: number) {
    this.prof.coins += coins;
    this.commit();
  }

  /** Current friend count, for the "Add 5 friends" achievement. */
  setFriendCount(n: number) {
    this.e.totals.friends = n;
    this.commit();
  }

  /** The win/loss record, the win streaks and this week's counts for one counted match. */
  private tally(won: boolean) {
    const p = this.prof;
    if (won) p.wins++;
    else p.losses++;
    if (this.e.starter.offeredAt === null && p.wins + p.losses >= STARTER.afterMatches) this.e.starter.offeredAt = this.now();
    const tt = this.e.totals;
    tt.winStreak = won ? tt.winStreak + 1 : 0;
    tt.bestStreak = Math.max(tt.bestStreak, tt.winStreak);
    const w = this.e.weekStats;
    w.matches++;
    if (won) w.wins++;
    w.bestStreak = Math.max(w.bestStreak, tt.winStreak);
  }

  /** Stats-only result: the win/loss record, nothing that pays (anti-cheat spec §2). */
  recordResult(matchId: string | undefined, won: boolean): MatchReward {
    const p = this.prof;
    const none: MatchReward = { coins: 0, xp: 0, gems: 0, levelsGained: 0, levelUpCoins: 0, chest: null, chestSlotsFull: false, capped: false, completed: [], newTour: null, statsOnly: true };
    if (matchId) {
      if (p.rewardedMatchIds.includes(matchId)) return none;
      p.rewardedMatchIds = [...p.rewardedMatchIds, matchId].slice(-30);
    }
    this.ensureDaily();
    this.tally(won);
    this.commit();
    return none;
  }

  /** XP with the level cap, 500 × level coins per level and gems every 5th (ECONOMY.md §6). */
  addXp(xp: number) {
    const p = this.prof;
    let levels = 0;
    let coins = 0;
    let gems = 0;
    p.totalXp += xp;
    p.xp += xp;
    while (p.level < MATCH_REWARDS.maxLevel && p.xp >= xpToAdvance(p.level)) {
      p.xp -= xpToAdvance(p.level);
      p.level++;
      levels++;
      const seen = LEVEL_UP_SEEN[p.level];
      coins += seen ? seen.coins : 500 * p.level;
      if (seen) gems += seen.gems;
      else if (p.level % MATCH_REWARDS.milestoneEvery === 0) gems += MATCH_REWARDS.milestoneGems;
    }
    if (p.level >= MATCH_REWARDS.maxLevel && p.xp > 0) {
      coins += p.xp * 10; // past the cap, XP pays 10 coins each
      p.xp = 0;
    }
    p.coins += coins;
    p.gems += gems;
    return { levels, coins, gems };
  }

  private rollTier(odds: Record<ChestTier, number>): ChestTier {
    let r = this.rng();
    for (const t of CHEST_TIERS) {
      if ((r -= odds[t]) < 0) return t;
    }
    return 'basic';
  }

  // ── chests ──────────────────────────────────────────────────────────────
  chestRemainingMs(i: number): number {
    const c = this.e.chests[i];
    if (!c) return 0;
    const total = this.chestTotalMs(c);
    if (!c.startedAt) return total;
    return Math.max(0, c.startedAt + total - this.now());
  }

  /** A started chest keeps the unlock time it began with; a waiting one will take today's. */
  private chestTotalMs(c: ChestSlot): number {
    if (!c.startedAt) return this.tun().chestMinutes[c.tier] * 60_000;
    return c.ms ?? LEGACY_CHEST_MINUTES[c.tier] * 60_000;
  }

  chestState(i: number): 'empty' | 'waiting' | 'unlocking' | 'ready' {
    const c = this.e.chests[i];
    if (!c) return 'empty';
    if (!c.startedAt) return 'waiting';
    return this.chestRemainingMs(i) > 0 ? 'unlocking' : 'ready';
  }

  /** Only one chest unlocks at a time. */
  startChest(i: number): Result {
    const c = this.e.chests[i];
    if (!c) return { ok: false, reason: 'Empty slot' };
    if (c.startedAt) return { ok: false, reason: 'Already started' };
    if (this.e.chests.some((o, j) => j !== i && o && o.startedAt && this.chestRemainingMs(j) > 0)) return { ok: false, reason: 'Another chest is unlocking' };
    c.startedAt = this.now();
    c.ms = this.tun().chestMinutes[c.tier] * 60_000;
    this.commit();
    return { ok: true };
  }

  openChest(i: number): Result<{ contents: ChestContents }> {
    if (this.chestState(i) !== 'ready') return { ok: false, reason: 'Not ready yet' };
    return this.grantChest(i);
  }

  private grantChest(i: number): Result<{ contents: ChestContents }> {
    const c = this.e.chests[i]!;
    const def = CHESTS[c.tier];
    const contents = this.rollChest(c.tier, c.mult);
    this.pay(contents);
    this.e.chests[i] = null;
    this.e.totals.chestsOpened++;
    this.progress('chestsOpened', 1);
    this.commit();
    void def;
    return { ok: true, contents };
  }

  /** Pays out a bundle (chest, spin or Smash prize); overflow cards on maxed archers become coins. */
  private pay(contents: ChestContents) {
    this.prof.coins += contents.coins;
    this.prof.gems += contents.gems;
    for (const [id, n] of Object.entries(contents.cards)) contents.overflowCoins += this.addCards(id as ArcherId, n!);
    if (contents.gear) this.addGear(contents.gear);
    for (const g of contents.extraGear ?? []) this.addGear(g);
  }

  /** What a daily prize (spin / Smash) is worth right now, rolled; `chest` handled by the caller. */
  private prizeContents(p: DailyPrize): ChestContents {
    const out: ChestContents = { coins: 0, gems: 0, cards: {}, overflowCoins: 0 };
    if (p.kind === 'coins') out.coins = Math.round(p.n * this.tour.mult);
    else if (p.kind === 'gems') out.gems = p.n;
    else if (p.kind === 'gear') out.gear = { ...gearOfRarity(p.rarity, this.rng()), n: p.n };
    else if (p.kind === 'cards') {
      // Gold-chest rarities (the `silver` key), archer uniform within the rarity.
      for (let k = 0; k < p.n; k++) {
        const pool = archersOf(this.rollSpinRarity());
        const id = pool[Math.floor(this.rng() * pool.length)];
        out.cards[id] = (out.cards[id] ?? 0) + 1;
      }
    }
    return out;
  }

  private rollPrize(table: { prize: DailyPrize; weight: number }[]): number {
    const total = table.reduce((s, x) => s + x.weight, 0);
    let r = this.rng() * total;
    for (let i = 0; i < table.length; i++) {
      if (r < table[i].weight) return i;
      r -= table[i].weight;
    }
    return table.length - 1;
  }

  // ── Spin & Win (ECONOMY.md §9.6) ───────────────────────────────────────
  get spinReady() {
    this.ensureDaily();
    return !this.e.daily.spun;
  }

  /**
   * The free daily spin: the slice it lands on and what was paid. A chest prize goes into a free
   * slot (chestTier set); with no free slot its contents are paid at once.
   */
  spin(): Result<{ slice: number; contents: ChestContents; chest: ChestTier | null }> {
    this.ensureDaily();
    if (this.e.daily.spun) return { ok: false, reason: 'Come back tomorrow for another spin' };
    const slice = this.rollPrize(SPIN_PRIZES);
    const prize = SPIN_PRIZES[slice].prize;
    let contents: ChestContents = { coins: 0, gems: 0, cards: {}, overflowCoins: 0 };
    let chest: ChestTier | null = null;
    if (prize.kind === 'chest') {
      const free = this.e.chests.findIndex((c) => c === null);
      if (free >= 0) {
        chest = prize.tier;
        this.e.chests[free] = { tier: prize.tier, startedAt: 0, mult: this.tour.mult };
      } else contents = this.rollChest(prize.tier, this.tour.mult);
    } else contents = this.prizeContents(prize);
    this.pay(contents);
    this.e.daily.spun = true;
    this.commit();
    return { ok: true, slice, contents, chest };
  }

  // ── Daily Target Smash (ECONOMY.md §9.7) ────────────────────────────────
  /** 'ready' = not played today; 'started' = prizes rolled, not yet claimed; 'done' = claimed. */
  get smashState(): 'ready' | 'started' | 'done' {
    this.ensureDaily();
    const s = this.e.daily.smash;
    return !s ? 'ready' : s.claimed ? 'done' : 'started';
  }

  /** Starts today's run; a second start the same day is refused. */
  startSmash(): Result {
    this.ensureDaily();
    if (this.e.daily.smash) return { ok: false, reason: 'Target Smash is once a day' };
    this.e.daily.smash = { startedAt: this.now(), lastAt: 0, pending: [], claimed: false, crossAt: 1 + Math.floor(this.rng() * SMASH.birds) };
    this.commit();
    return { ok: true };
  }

  /**
   * A bird was hit: the server decides what it was. A cross ends the run and wipes everything won so
   * far; a prize joins `pending`. The cross is hit number `crossAt`; after surviving every bird before the last
   * one the run cashes out by itself (`paid`), since the next hit could only be the cross.
   */
  smashHit(): Result<{ outcome: 'cross'; lost: number } | { outcome: 'prize'; contents: ChestContents; count: number; paid: ChestContents[] | null }> {
    this.ensureDaily();
    const s = this.e.daily.smash;
    if (!s) return { ok: false, reason: 'Not started' };
    if (s.claimed) return { ok: false, reason: 'Run is over' };
    const pending = (s.pending ??= []);
    // Hits can't come faster than arrows can fly.
    if (this.now() - Math.max(s.startedAt, s.lastAt ?? 0) < SMASH.minHitMs) return { ok: false, reason: 'Too fast' };
    s.lastAt = this.now();
    this.progress('smashCards', 1);
    // One cross hides among the first SMASH.birds hits. A run saved before this existed draws it on its first hit.
    s.crossAt ??= 1 + Math.floor(this.rng() * SMASH.birds);
    if (pending.length + 1 >= s.crossAt) {
      const lost = pending.length;
      s.pending = [];
      s.claimed = true;
      this.commit();
      return { ok: true, outcome: 'cross', lost };
    }
    const contents = this.prizeContents(SMASH_PRIZES[this.rollPrize(SMASH_PRIZES)].prize);
    pending.push(contents);
    const count = pending.length;
    const paid = count >= SMASH.birds - 1 ? this.cashOutSmash(s) : null;
    this.commit();
    return { ok: true, outcome: 'prize', contents, count, paid };
  }

  /** Cash out: pays what's been won so far (maybe nothing) and ends today's run. */
  claimSmash(): Result<{ contents: ChestContents[] }> {
    this.ensureDaily();
    const s = this.e.daily.smash;
    if (!s) return { ok: false, reason: 'Not started' };
    if (s.claimed) return { ok: false, reason: 'Already claimed today' };
    const contents = this.cashOutSmash(s);
    this.commit();
    return { ok: true, contents };
  }

  private cashOutSmash(s: NonNullable<EcoState['daily']['smash']>): ChestContents[] {
    const contents = s.pending ?? [];
    contents.forEach((c) => this.pay(c));
    s.pending = [];
    s.claimed = true;
    return contents;
  }

  /**
   * A chest's contents. Rarity is rolled per pack (CHEST_PACK_ODDS): the guaranteed cards, then one roll per chance entry
   * for one more. The card total is always `cards`; the rest are Common. The archer is uniform within a rarity (owned or not).
   */
  rollChest(tier: ChestTier, mult: number): ChestContents {
    const def = this.tun().chests[tier];
    const odds = CHEST_PACK_ODDS[tier];
    const rarities: Rarity[] = [];
    for (const ra of RARITIES) for (let k = 0; k < (odds.guaranteed[ra] ?? 0); k++) rarities.push(ra);
    for (const ra of RARITIES) {
      const p = odds.chance[ra] ?? 0;
      if (p > 0 && this.rng() < p) rarities.push(ra);
    }
    rarities.splice(def.cards); // an admin override with fewer cards than the pack's rares keeps the total
    while (rarities.length < def.cards) rarities.push('common');
    const cards: Partial<Record<ArcherId, number>> = {};
    for (const rarity of rarities) {
      const pool = archersOf(rarity);
      const id = pool[Math.floor(this.rng() * pool.length)];
      cards[id] = (cards[id] ?? 0) + 1;
    }
    // Gems: the shipped range (CHESTS gems..gemsMax) moved with any admin override of the minimum.
    const spread = (CHESTS[tier].gemsMax ?? CHESTS[tier].gems) - CHESTS[tier].gems;
    const gems = def.gems + (spread > 0 ? Math.floor(this.rng() * (spread + 1)) : 0);
    const grants = this.rollGear(tier);
    const out: ChestContents = { coins: Math.round(def.coins * mult), gems, cards, overflowCoins: 0 };
    if (grants.length) out.gear = grants[0];
    if (grants.length > 1) out.extraGear = grants.slice(1);
    return out;
  }

  // ── daily deals ─────────────────────────────────────────────────────────
  /** Rolls the day's deals and challenges at 00:00 UTC, and the weekly on Mondays. */
  ensureDaily() {
    const day = Math.floor(this.now() / DAY_MS);
    const e = this.e;
    if (e.day !== day) {
      e.day = day;
      e.deals = { sold: [false, false, false, false], refreshes: 0, gemArcher: this.rollGemArcher(day, 0), gear: this.rollGearDeal(day, 0), wild: [false, false, false] };
      e.daily = { challenges: this.rollDaily(day), swaps: 0, matches: 0, practice: 0, spun: false, smash: null };
      e.ads = { ...e.ads, day, count: zeroCounts(), open: {} };
    }
    const week = Math.floor((day - 4) / 7); // weeks start Monday (epoch day 4 was a Monday)
    if (e.week !== week) {
      e.week = week;
      e.weekStats = { matches: 0, wins: 0, headshots: 0, flawless: 0, bestStreak: 0 };
      const r = makeRng((week * 7919) ^ this.uidHash());
      e.weekly = { id: WEEKLY_CHALLENGES[Math.floor(r() * WEEKLY_CHALLENGES.length)].id, progress: 0, claimed: false };
    }
  }

  private uidHash() {
    let h = 2166136261;
    for (const ch of this.prof.localUid || 'x') h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  /** `not`: the archer on offer now — a paid refresh must change it (QA B14). */
  /** Slot 4's bow or arrow for the day (rarity per DEALS.gearOdds). */
  private rollGearDeal(day: number, refresh: number): GearItemRef {
    const r = makeRng((day * 131 + refresh * 7919 + 17) ^ this.uidHash());
    let x = r();
    let rarity: Rarity = 'common';
    for (const ra of RARITIES) {
      if (x < DEALS.gearOdds[ra]) {
        rarity = ra;
        break;
      }
      x -= DEALS.gearOdds[ra];
    }
    return gearOfRarity(rarity, r());
  }

  /** Slot 4: uses of the day's bow or arrow, for coins (ECONOMY.md §9.2). */
  gearDeal(): GearItemRef & { uses: number; coins: number } {
    this.ensureDaily();
    const g = this.e.deals.gear;
    const rarity = (g.kind === 'bow' ? BOWS[g.id].rarity : ARROWS[g.id].rarity) as Rarity;
    const [uses, coins] = this.tun().shop.gear[rarity] ?? this.tun().shop.gear.common;
    return { ...g, uses, coins };
  }

  buyGearDeal(): Result<{ uses: number }> {
    const d = this.gearDeal();
    if (this.e.deals.sold[3]) return { ok: false, reason: 'Sold out today' };
    if (this.prof.coins < d.coins) return { ok: false, reason: 'Not enough coins' };
    this.prof.coins -= d.coins;
    this.addGear(d.kind === 'bow' ? { kind: 'bow', id: d.id, n: d.uses } : { kind: 'arrow', id: d.id, n: d.uses });
    this.e.deals.sold[3] = true;
    this.commit();
    return { ok: true, uses: d.uses };
  }

  /** Shop wild card: fixed cards for an archer of the card's own rarity, once per rarity per day. */
  buyWildCard(rarity: WildRarity, id: ArcherId): Result<{ cards: number }> {
    this.ensureDaily();
    const slot = WILD_RARITIES.indexOf(rarity);
    if (slot < 0) return { ok: false, reason: 'Unknown wild card' };
    if (ARCHERS[id].rarity !== rarity) return { ok: false, reason: `Pick a ${rarity} archer` };
    if (this.e.deals.wild[slot]) return { ok: false, reason: 'Sold out today' };
    const { cards, gems } = this.tun().shop.wildCards[rarity];
    if (this.prof.gems < gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= gems;
    this.addCards(id, cards);
    this.e.deals.wild[slot] = true;
    this.commit();
    return { ok: true, cards };
  }

  /** Shop coin pack i: fixed coins for gems; unlimited. */
  buyCoinPack(i: number): Result<{ coins: number }> {
    const p = this.tun().shop.coinPacks[i];
    if (!p) return { ok: false, reason: 'Unknown pack' };
    if (this.prof.gems < p.gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= p.gems;
    this.prof.coins += p.coins;
    this.commit();
    return { ok: true, coins: p.coins };
  }

  /** Shop gear pack: a stack (0 to 2) of a chosen bow or arrow for gems (this.tun().shop.gearPacks); unlimited, never Starter gear. */
  buyGearPack(kind: 'bow' | 'arrow', id: BowId | ArrowId, pack = 0): Result<{ uses: number }> {
    const rarity = kind === 'bow' ? BOWS[id as BowId]?.rarity : ARROWS[id as ArrowId]?.rarity;
    const offer = rarity && rarity !== 'starter' ? this.tun().shop.gearPacks[kind][rarity as Rarity]?.[pack] : undefined;
    if (!offer) return { ok: false, reason: 'Not for sale' };
    const [uses, gems] = offer;
    if (this.prof.gems < gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= gems;
    this.addGear(kind === 'bow' ? { kind: 'bow', id: id as BowId, n: uses } : { kind: 'arrow', id: id as ArrowId, n: uses });
    this.commit();
    return { ok: true, uses };
  }

  /** The Starter Bundle's state: open for 72 h after the 3rd match, until bought. */
  starterOffer(): { open: boolean; bought: boolean; endsAt: number | null } {
    const s = this.e.starter;
    if (s.bought) return { open: false, bought: true, endsAt: null };
    if (s.offeredAt === null) return { open: false, bought: false, endsAt: null };
    const endsAt = s.offeredAt + STARTER.windowMs;
    return { open: this.now() < endsAt, bought: false, endsAt };
  }

  /**
   * Credits a verified purchase (the server calls this after checking Google Play). A gem pack adds
   * its gems; the Starter Bundle adds gems, coins and cards for a Rare archer, once, inside its window.
   */
  grantPurchase(id: ProductId, archerId?: ArcherId | null): Result<{ grant: Grant; archerId: ArcherId | null }> {
    if (!isProductId(id)) return { ok: false, reason: 'Unknown product' };
    const grant = grantOf(id);
    if (id !== STARTER.id) {
      this.prof.gems += grant.gems;
      this.commit();
      return { ok: true, grant, archerId: null };
    }
    const offer = this.starterOffer();
    if (offer.bought) return { ok: false, reason: 'Starter Bundle already bought' };
    if (!offer.open) return { ok: false, reason: 'Starter Bundle is not available' };
    const target = archerId && ARCHERS[archerId]?.rarity === 'rare' ? archerId : this.firstUnownedRare();
    this.prof.gems += grant.gems;
    this.prof.coins += grant.coins;
    this.addCards(target, grant.cards);
    this.e.starter.bought = true;
    this.commit();
    return { ok: true, grant, archerId: target };
  }

  private firstUnownedRare(): ArcherId {
    const rares = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
    return rares.find((id) => !this.e.archers[id].owned) ?? rares[0];
  }

  // ── rewarded ads (ECONOMY.md §11.3): the server pays these, the device only reads adOffer ──
  /** What the ad would give for this placement and ref now, or why not. No side effects. */
  adOffer(placement: AdPlacement, ref: string): Result<{ coins: number; gems: number }> {
    this.ensureDaily();
    const a = this.e.ads;
    const counted = AD_PLACEMENTS.filter((p) => !TOTAL_EXEMPT.includes(p));
    if (!TOTAL_EXEMPT.includes(placement) && counted.reduce((n, p) => n + a.count[p], 0) >= ADS.dailyTotal) return { ok: false, reason: 'No more ads today' };
    if (a.count[placement] >= ADS.perDay[placement]) return { ok: false, reason: 'No more of these ads today' };
    switch (placement) {
      case 'double': {
        const m = a.lastMatch;
        if (!m || m.id !== ref || m.used || m.coins <= 0) return { ok: false, reason: 'No coins to add to' };
        return { ok: true, coins: m.coins, gems: 0 };
      }
      case 'skip': {
        const i = Number(ref);
        if (!Number.isInteger(i) || this.chestState(i) !== 'unlocking') return { ok: false, reason: 'No chest is unlocking' };
        return { ok: true, coins: 0, gems: 0 };
      }
      case 'swap': {
        const why = this.swapBlock(ref, true);
        return why ? { ok: false, reason: why } : { ok: true, coins: 0, gems: 0 };
      }
      case 'ladder': {
        const row = Number(ref);
        if (!Number.isInteger(row) || row < 1 || row > ADS.ladderRows) return { ok: false, reason: 'Unknown reward' };
        const { step } = this.ladderState();
        if (step >= ADS.ladderRows) return { ok: false, reason: 'All collected, wait for the reset' };
        if (row <= step) return { ok: false, reason: 'Already collected' };
        if (row > step + 1) return { ok: false, reason: 'Collect the one before first' };
        const r = this.ladderRows()[row - 1];
        return { ok: true, coins: r.coins, gems: r.gems };
      }
    }
  }

  /** Opens a ticket for one ad. Asking again for the same thing returns the open ticket (the ad may already be watched). */
  adRequest(placement: AdPlacement, ref: string, ticketId: string): Result<{ ticketId: string; reused: boolean }> {
    const offer = this.adOffer(placement, ref);
    if (!offer.ok) return offer;
    const now = this.now();
    const open = this.e.ads.open[placement];
    if (open && open.ref === ref && now - open.at <= ADS.ticketTtlMs) return { ok: true, ticketId: open.id, reused: true };
    this.e.ads.open[placement] = { id: ticketId, ref, at: now };
    this.commit();
    return { ok: true, ticketId, reused: false };
  }

  /** Pays the open ticket once. The caller (the eco function) has checked the ad network confirmed it. */
  adGrant(placement: AdPlacement, ticketId: string): Result<{ coins: number; gems: number; contents?: ChestContents }> {
    this.ensureDaily();
    const a = this.e.ads;
    const open = a.open[placement];
    if (!open || open.id !== ticketId) return { ok: false, reason: 'This ad was already used' };
    const now = this.now();
    if (now - open.at > ADS.ticketTtlMs) {
      delete a.open[placement];
      this.commit();
      return { ok: false, reason: 'This ad expired, watch another' };
    }
    const offer = this.adOffer(placement, open.ref);
    if (!offer.ok) return offer;
    const p = this.prof;
    let contents: ChestContents | undefined;
    p.coins += offer.coins;
    p.gems += offer.gems;
    if (placement === 'double') a.lastMatch!.used = true;
    else if (placement === 'skip') {
      const c = this.e.chests[Number(open.ref)]!;
      c.startedAt = now - this.chestTotalMs(c);
    } else if (placement === 'swap') this.doSwap(open.ref);
    else if (placement === 'ladder') {
      if (this.ladderState().step === 0) a.ladder = { windowStart: now, step: 0 }; // first claim of a new window
      a.ladder.step++;
      if (this.ladderRows()[Number(open.ref) - 1].kind === 'pack') {
        contents = this.rollChest('basic', this.tour.mult); // the Silver pack
        this.pay(contents);
      }
    }
    a.count[placement]++;
    delete a.open[placement];
    this.commit();
    return { ok: true, coins: offer.coins, gems: offer.gems, ...(contents ? { contents } : {}) };
  }

  /** The ladder as the popup draws it: rows claimed in this window, and the time left in it. */
  ladderState(): { step: number; remainingMs: number } {
    const l = this.e.ads.ladder;
    const left = l.windowStart ? l.windowStart + ADS.ladderWindowMs - this.now() : 0;
    if (left <= 0) return { step: 0, remainingMs: 0 };
    return { step: l.step, remainingMs: left };
  }

  /** What each ladder row gives right now (the coin rows scale with the tour). */
  ladderRows(): { kind: 'coins' | 'pack' | 'gems'; coins: number; gems: number }[] {
    // Even steps from tour 1 to tour 8 (CL: 150 / 250 at the start, 750 / 850 at the end).
    const f = Math.min(1, this.tourIndex / 7);
    const row = (i: 0 | 1) => Math.round(ADS.ladderCoins[i] + (ADS.ladderCoinsTop[i] - ADS.ladderCoins[i]) * f);
    return [
      { kind: 'coins', coins: row(0), gems: 0 },
      { kind: 'coins', coins: row(1), gems: 0 },
      { kind: 'pack', coins: 0, gems: 0 },
      { kind: 'gems', coins: 0, gems: ADS.ladderGems },
    ];
  }

  /** The player has seen the "a purchase was refunded" notice. */
  ackRefund(): Result {
    this.e.refunds.gems = 0;
    this.commit();
    return { ok: true };
  }

  private rollGemArcher(day: number, refresh: number, not?: ArcherId): ArcherId {
    const r = makeRng((day * 31 + refresh * 977) ^ this.uidHash());
    const locked = ARCHER_IDS.filter((id) => id !== 'adventurer' && id !== not);
    return locked[Math.floor(r() * locked.length)];
  }

  private rollDaily(day: number): ChallengeState[] {
    const r = makeRng((day * 2654435761) ^ this.uidHash());
    const pool = this.dailyPool();
    const out: ChallengeState[] = [];
    while (out.length < 3 && pool.length) out.push({ id: pool.splice(Math.floor(r() * pool.length), 1)[0].id, progress: 0, claimed: false });
    return out;
  }

  buyCoinBundle(): Result {
    this.ensureDaily();
    if (this.e.deals.sold[0]) return { ok: false, reason: 'Sold out today' };
    if (this.prof.gems < this.tun().shop.coinBundle.gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= this.tun().shop.coinBundle.gems;
    this.prof.coins += this.tun().shop.coinBundle.coins;
    this.e.deals.sold[0] = true;
    this.commit();
    return { ok: true };
  }

  /** Slot 2: cards for an archer the player picks, priced in coins. */
  buyPickCards(id: ArcherId): Result<{ cards: number }> {
    this.ensureDaily();
    if (this.e.deals.sold[1]) return { ok: false, reason: 'Sold out today' };
    const [n, price] = this.tun().shop.pickCards[ARCHERS[id].rarity];
    if (this.prof.coins < price) return { ok: false, reason: 'Not enough coins' };
    this.prof.coins -= price;
    this.addCards(id, n);
    this.e.deals.sold[1] = true;
    this.commit();
    return { ok: true, cards: n };
  }

  /** Slot 3: a gem card bundle for the day's rolled archer. */
  gemDeal() {
    this.ensureDaily();
    const id = this.e.deals.gemArcher;
    const [n, perCard] = this.tun().shop.gemCards[ARCHERS[id].rarity];
    return { id, cards: n, gems: n * perCard };
  }

  buyGemCards(): Result<{ cards: number }> {
    const d = this.gemDeal();
    if (this.e.deals.sold[2]) return { ok: false, reason: 'Sold out today' };
    if (this.prof.gems < d.gems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= d.gems;
    this.addCards(d.id, d.cards);
    this.e.deals.sold[2] = true;
    this.commit();
    return { ok: true, cards: d.cards };
  }

  refreshDeals(): Result {
    this.ensureDaily();
    if (this.e.deals.refreshes >= 1) return { ok: false, reason: 'Already refreshed today' };
    if (this.prof.gems < this.tun().shop.refreshGems) return { ok: false, reason: 'Not enough gems' };
    this.prof.gems -= this.tun().shop.refreshGems;
    const n = this.e.deals.refreshes + 1;
    this.e.deals = { sold: [false, false, false, false], refreshes: n, gemArcher: this.rollGemArcher(this.e.day, n, this.e.deals.gemArcher), gear: this.rollGearDeal(this.e.day, n), wild: this.e.deals.wild };
    this.commit();
    return { ok: true };
  }

  // ── challenges ──────────────────────────────────────────────────────────
  /**
   * Friend/gift challenges only for a player who has an account and at least one friend — with
   * none, "Send 3 gifts" / "Play a friend" can't be done that day (QA B5).
   */
  private dailyPool() {
    const friendsOk = this.social() && this.e.totals.friends > 0;
    return DAILY_CHALLENGES.filter((c) => friendsOk || !SOCIAL_METRICS.has(c.metric));
  }

  challengeDef(id: string): ChallengeDef {
    return [...DAILY_CHALLENGES, ...WEEKLY_CHALLENGES].find((c) => c.id === id)!;
  }

  /** Advance every open challenge on `metric`; returns ids that just completed. */
  private progress(metric: ChallengeMetric, by: number): string[] {
    if (by <= 0) return [];
    this.ensureDaily();
    const done: string[] = [];
    for (const c of [...this.e.daily.challenges, this.e.weekly]) {
      const def = this.challengeDef(c.id);
      if (def.metric !== metric || c.claimed || c.progress >= def.target) continue;
      c.progress = Math.min(def.target, c.progress + by);
      if (c.progress >= def.target) done.push(def.text);
    }
    return done;
  }

  claimChallenge(id: string): Result<{ coins: number; gems: number; cards: number; points: number }> {
    this.ensureDaily();
    const c = [...this.e.daily.challenges, this.e.weekly].find((x) => x.id === id);
    if (!c) return { ok: false, reason: 'No such challenge' };
    const def = this.challengeDef(id);
    if (c.claimed) return { ok: false, reason: 'Already claimed' };
    if (c.progress < def.target) return { ok: false, reason: 'Not finished yet' };
    c.claimed = true;
    this.prof.coins += def.coins;
    this.prof.gems += def.gems ?? 0;
    if (def.cards) this.addCards(this.prof.character, def.cards);
    this.addPoints(def.points);
    this.commit();
    return { ok: true, coins: def.coins, gems: def.gems ?? 0, cards: def.cards ?? 0, points: def.points };
  }

  /** Adds challenge points; every full bar becomes one unopened pack and the overflow carries over. */
  private addPoints(n: number) {
    const e = this.e;
    e.points += n;
    while (e.points >= CHALLENGES.packPoints) {
      e.points -= CHALLENGES.packPoints;
      e.packsReady++;
    }
  }

  /** Opens one earned pack: Epic-table contents, paid at once, shown by the chest reveal. */
  openChallengePack(): Result<{ contents: ChestContents }> {
    this.ensureDaily();
    if (this.e.packsReady < 1) return { ok: false, reason: 'No pack to open' };
    const contents = this.rollChest('epic', this.tour.mult);
    this.pay(contents);
    this.e.packsReady--;
    this.commit();
    return { ok: true, contents };
  }

  /** Swaps used today and what is left (the first CHALLENGES.freeSwaps are free, the rest need an ad). */
  swapState() {
    this.ensureDaily();
    const used = this.e.daily.swaps;
    return { used, left: Math.max(0, CHALLENGES.swapsPerDay - used), freeLeft: used < CHALLENGES.freeSwaps };
  }

  /** Why this daily challenge can't be swapped now (null = it can). `viaAd`: the ad-paid kind of swap. */
  private swapBlock(id: string, viaAd: boolean): string | null {
    const d = this.e.daily;
    const i = d.challenges.findIndex((c) => c.id === id);
    if (i < 0 || d.challenges[i].claimed || d.challenges[i].progress >= this.challengeDef(id).target) return "Can't swap this one";
    if (d.swaps >= CHALLENGES.swapsPerDay) return 'No swaps left today';
    if (viaAd && d.swaps < CHALLENGES.freeSwaps) return 'Use your free swap first';
    if (!viaAd && d.swaps >= CHALLENGES.freeSwaps) return 'Watch an ad to swap again';
    const taken = new Set(d.challenges.map((c) => c.id));
    if (!this.dailyPool().some((c) => !taken.has(c.id))) return 'Nothing to swap to';
    return null;
  }

  private doSwap(id: string) {
    const d = this.e.daily;
    const i = d.challenges.findIndex((c) => c.id === id);
    const taken = new Set(d.challenges.map((c) => c.id));
    const pool = this.dailyPool().filter((c) => !taken.has(c.id));
    d.challenges[i] = { id: pool[Math.floor(this.rng() * pool.length)].id, progress: 0, claimed: false };
    d.swaps++;
  }

  /** The free swap of an unfinished daily challenge (once a day). Further swaps go through the `swap` ad. */
  rerollChallenge(id: string): Result {
    this.ensureDaily();
    const why = this.swapBlock(id, false);
    if (why) return { ok: false, reason: why };
    this.doSwap(id);
    this.commit();
    return { ok: true };
  }

  // ── achievements ────────────────────────────────────────────────────────
  achievementValue(def: AchievementDef, linked = false): number {
    const e = this.e;
    switch (def.stat) {
      case 'wins':
        return e.totals.wins;
      case 'headshots':
        return e.totals.headshots;
      case 'flawless':
        return e.totals.flawless;
      case 'chestsOpened':
        return e.totals.chestsOpened;
      case 'unlocked':
        return ARCHER_IDS.filter((id) => e.archers[id].owned).length;
      case 'rareUnlockedAll':
        return archersOf('rare').every((id) => e.archers[id].owned) ? 1 : 0;
      case 'maxed':
        return ARCHER_IDS.filter((id) => e.archers[id].level >= MAX_ARCHER_LEVEL).length;
      case 'tour':
        return this.unlockedTours();
      case 'level':
        return this.prof.level;
      case 'linked':
        return linked ? 1 : 0;
      case 'friends':
        return e.totals.friends;
      case 'friendWins':
        return e.totals.friendWins;
    }
  }

  claimAchievement(id: string, linked = false): Result<{ gems: number; cards: number }> {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return { ok: false, reason: 'No such achievement' };
    if (this.e.claimedAchievements.includes(id)) return { ok: false, reason: 'Already claimed' };
    if (this.achievementValue(def, linked) < def.target) return { ok: false, reason: 'Not finished yet' };
    this.e.claimedAchievements.push(id);
    this.prof.gems += def.gems ?? 0;
    if (def.cards) this.addCards(this.prof.character, def.cards);
    this.commit();
    return { ok: true, gems: def.gems ?? 0, cards: def.cards ?? 0 };
  }

  /** Badge counts for the nav bar. */
  pendingCounts(linked = false) {
    this.ensureDaily();
    const challenges = [...this.e.daily.challenges, this.e.weekly].filter((c) => !c.claimed && c.progress >= this.challengeDef(c.id).target).length;
    const achievements = ACHIEVEMENTS.filter((a) => !this.e.claimedAchievements.includes(a.id) && this.achievementValue(a, linked) >= a.target).length;
    const upgrades = ARCHER_IDS.filter((id) => this.canUpgrade(id)).length;
    const chests = this.e.chests.filter((_, i) => this.chestState(i) === 'ready').length;
    // GOALS (tab) badges achievements; challenges badge HOME's CHALLENGES button.
    return { goals: achievements, challenges, archers: upgrades, chests };
  }
}
