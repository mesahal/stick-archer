import { ARCHER_IDS, ARCHERS, ArcherId, ARROW_IDS, ARROWS, ArrowId, BOW_IDS, BOWS, BowId, CHEST_TIERS, ChestTier, CHESTS, DEALS, MATCH_REWARDS, OVERFLOW_COINS, Rarity, RARITY_BASE, TOURS, TourDef, UPGRADE_CARDS, UPGRADE_COINS, UPGRADE_POINTS } from './data';

/**
 * The economy numbers the owner can change from the admin panel (config/economy), as the engine uses them:
 * what a rewarded match pays and what a chest holds. Everything else stays a constant in data.ts.
 * Pure; docs/superpowers/specs/2026-12-13-economy-overrides-design.md.
 */
export interface Tunables {
  match: { coinsPerMatch: number; coinsPerWin: number; xpPerMatch: number; xpPerWin: number };
  chests: Record<ChestTier, { coins: number; gems: number; cards: number }>;
  /** Minutes a chest takes to unlock (a started chest keeps the time it began with). */
  chestMinutes: Record<ChestTier, number>;
  /** Shop prices and deal sizes: the same shapes as `DEALS` in data.ts (odds are not editable). */
  shop: Pick<typeof DEALS, 'coinBundle' | 'coinPacks' | 'refreshGems' | 'wildCards' | 'pickCards' | 'gemCards' | 'gear' | 'gearPacks'>;
  /** Per tour, in TOURS order: the level that unlocks it and its two multipliers. */
  tours: { level: number; mult: number; matchMult: number }[];
  /** Everything per archer, each starting from its rarity's shipped numbers (ECONOMY.md §4): unlock price, level costs, stats and steps. */
  archers: Record<ArcherId, ArcherTun>;
  /** What each bow and arrow adds to a duel (ECONOMY.md §4.6). Both referees read these (and the archers' stats) through `statsFor`. */
  stats: {
    bows: Record<BowId, { hp: number; speed: number }>;
    arrows: Record<ArrowId, { dmg: number; wind: number }>;
  };
}

/** One archer's editable numbers. The two cost lists are indexed by the level being left (index 0 = level 1 to 2). */
export interface ArcherTun {
  unlockCoins: number;
  /** Absent for archers gems cannot buy. */
  unlockGems?: number;
  /** Coins a spare card is worth once the archer is at the top level. */
  overflowCoins: number;
  /** Upgrade points (the "P" bar) one upgrade adds. */
  upgradePoints: number;
  upgradeCards: number[];
  upgradeCoins: number[];
  /** Level 1 stats and what each level adds (whole numbers, ECONOMY.md §4.2). */
  hp: number;
  body: number;
  speed: number;
  hpStep: number;
  bodyStep: number;
  speedStep: number;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The numbers the game ships with, built from data.ts so the two can never drift apart. */
export function defaultTunables(): Tunables {
  const { coinsPerMatch, coinsPerWin, xpPerMatch, xpPerWin } = MATCH_REWARDS;
  return {
    match: { coinsPerMatch, coinsPerWin, xpPerMatch, xpPerWin },
    chests: Object.fromEntries(CHEST_TIERS.map((t) => [t, { coins: CHESTS[t].coins, gems: CHESTS[t].gems, cards: CHESTS[t].cards }])) as Tunables['chests'],
    chestMinutes: Object.fromEntries(CHEST_TIERS.map((t) => [t, CHESTS[t].minutes])) as Tunables['chestMinutes'],
    shop: clone({ coinBundle: DEALS.coinBundle, coinPacks: DEALS.coinPacks, refreshGems: DEALS.refreshGems, wildCards: DEALS.wildCards, pickCards: DEALS.pickCards, gemCards: DEALS.gemCards, gear: DEALS.gear, gearPacks: DEALS.gearPacks }),
    tours: TOURS.map((t) => ({ level: t.level, mult: t.mult, matchMult: t.matchMult })),
    archers: Object.fromEntries(ARCHER_IDS.map((id) => {
      const r = ARCHERS[id].rarity;
      const b = RARITY_BASE[r];
      const t: ArcherTun = {
        unlockCoins: ARCHERS[id].unlockCoins,
        ...(ARCHERS[id].unlockGems === null ? {} : { unlockGems: ARCHERS[id].unlockGems }),
        overflowCoins: OVERFLOW_COINS[r], upgradePoints: UPGRADE_POINTS.perUpgrade[r],
        upgradeCards: [...UPGRADE_CARDS[r]], upgradeCoins: [...UPGRADE_COINS[r]],
        hp: b.hp, body: b.body, speed: b.speed, hpStep: b.hpStep, bodyStep: b.bodyStep, speedStep: b.speedStep,
      };
      return [id, t];
    })) as Tunables['archers'],
    stats: {
      bows: Object.fromEntries(BOW_IDS.map((id) => [id, { hp: BOWS[id].hp, speed: BOWS[id].speed }])) as Tunables['stats']['bows'],
      arrows: Object.fromEntries(ARROW_IDS.map((id) => [id, { dmg: ARROWS[id].dmg, wind: ARROWS[id].wind }])) as Tunables['stats']['arrows'],
    },
  };
}

// ── the generic number fields (shop, tours, archers, stats, chest minutes) ─────────────────
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Every number in `o` by dotted path (`shop.coinPacks.1.gems`); arrays count by index; null and text are skipped. */
export function flatten(o: unknown, prefix = '', out = new Map<string, number>()): Map<string, number> {
  if (typeof o === 'number') {
    if (Number.isFinite(o)) out.set(prefix, o);
  } else if (Array.isArray(o)) o.forEach((x, i) => flatten(x, prefix ? `${prefix}.${i}` : String(i), out));
  else if (isObj(o)) for (const [k, x] of Object.entries(o)) flatten(x, prefix ? `${prefix}.${k}` : k, out);
  return out;
}
const getPath = (root: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), root);
function setPath(root: object, path: string, v: number) {
  const keys = path.split('.');
  const last = keys.pop()!;
  const holder = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, root as Record<string, unknown>);
  holder[last] = v;
}
const NEW_SECTIONS = ['chestMinutes', 'shop', 'tours', 'archers', 'stats'] as const;
const inNewSection = (path: string) => (NEW_SECTIONS as readonly string[]).includes(path.split('.')[0]!);

export interface Field { path: string; def: number; lo: number; hi: number; /** Decimal places allowed (0 = whole numbers). */ dp: number }
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** What one number may be. Money and counts: a quarter to four times (whole). Duel stats are tighter, because they change how a duel plays. */
export function fieldOf(path: string, def: number): Field {
  const p = path.split('.');
  if (p[0] === 'archers') {
    const k = p[2]!;
    if (k === 'hp' || k === 'body' || k === 'speed') return { path, def, lo: Math.floor(def * 0.5), hi: Math.ceil(def * 2), dp: 0 };
    if (k === 'hpStep' || k === 'bodyStep' || k === 'speedStep') return { path, def, lo: 0, hi: Math.max(Math.ceil(def * 2), 3), dp: 0 };
    const [lo, hi] = boundsOf(def);
    return { path, def, lo: k === 'upgradeCards' ? Math.max(1, lo) : lo, hi, dp: 0 };
  }
  if (p[0] === 'stats') {
    if (p[1] === 'rarity') return { path, def, lo: Math.floor(def * 0.5), hi: Math.ceil(def * 2), dp: 0 };
    if (p[3] === 'hp') return { path, def, lo: 0, hi: Math.max(Math.ceil(def * 2), 6), dp: 0 };
    return { path, def, lo: r3(def * 0.75), hi: r3(def * 1.25), dp: 3 }; // bow speed, arrow damage and wind multipliers
  }
  if (p[0] === 'tours') {
    if (p[2] === 'level') return p[1] === '0' ? { path, def, lo: 1, hi: 1, dp: 0 } : { path, def, lo: 2, hi: 100, dp: 0 };
    return { path, def, lo: r3(def / 4), hi: r3(def * 4), dp: 3 };
  }
  const [lo, hi] = boundsOf(def);
  return { path, def, lo, hi, dp: 0 };
}
const validValue = (f: Field, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= f.lo && v <= f.hi && Math.abs(Math.round(v * 10 ** f.dp) / 10 ** f.dp - v) < 1e-9;

/** Every editable number beyond the original match and chest ones, for the admin form and the validators. */
export function tunableFields(): Field[] {
  return [...flatten(defaultTunables()).entries()].filter(([path]) => inNewSection(path)).map(([path, def]) => fieldOf(path, def));
}
let fieldIndex: Map<string, Field> | null = null;
/** Before 2026-12-21 (later) the rarity base stats were edited per rarity (`stats.rarity.<rarity>.<hp|body|speed>`). A stored doc may still hold them: they are accepted, and applied to every archer of that rarity before the per-archer numbers. */
const LEGACY = /^stats\.rarity\.(common|rare|epic|legendary)\.(hp|body|speed)$/;
const fieldBy = (path: string) => {
  const m = LEGACY.exec(path);
  if (m) return fieldOf(path, RARITY_BASE[m[1] as Rarity][m[2] as 'hp' | 'body' | 'speed']);
  return (fieldIndex ??= new Map(tunableFields().map((f) => [f.path, f]))).get(path);
};
/** Tour levels must rise, the first staying at 1, or a tour could never be reached. */
const toursAscend = (t: Tunables) => t.tours.every((x, i) => i === 0 || x.level > t.tours[i - 1]!.level);

export const MATCH_FIELDS = ['coinsPerMatch', 'coinsPerWin', 'xpPerMatch', 'xpPerWin'] as const;
export const CHEST_FIELDS = ['coins', 'gems', 'cards'] as const;

/** A number may go from a quarter to four times its default (and at least up to 10, for defaults of 0): a typo cannot wreck the economy. */
export const boundsOf = (def: number): [number, number] => [Math.floor(def * 0.25), Math.max(Math.ceil(def * 4), 10)];

/** The stored override: only the fields that differ need to be there. */
export interface EconomyOverride {
  v: 1;
  match?: Partial<Tunables['match']>;
  chests?: Partial<Record<ChestTier, Partial<Tunables['chests'][ChestTier]>>>;
  /** Everything else, by dotted path: `{ 'shop.refreshGems': 30, 'tours.2.level': 6 }` (see `tunableFields`). */
  n?: Record<string, number>;
}

/** Strict check for the admin write: names the first bad field. */
export function parseOverride(raw: unknown): { ok: true; value: EconomyOverride } | { ok: false; field: string } {
  if (!isObj(raw) || raw.v !== 1) return { ok: false, field: 'v' };
  const d = defaultTunables();
  const out: EconomyOverride = { v: 1 };
  for (const k of Object.keys(raw)) if (!['v', 'match', 'chests', 'n'].includes(k)) return { ok: false, field: k };
  const num = (v: unknown, def: number): number | null => {
    const [lo, hi] = boundsOf(def);
    return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  };
  if (raw.match !== undefined) {
    if (!isObj(raw.match)) return { ok: false, field: 'match' };
    const m: Partial<Tunables['match']> = {};
    for (const [k, v] of Object.entries(raw.match)) {
      if (!(MATCH_FIELDS as readonly string[]).includes(k)) return { ok: false, field: `match.${k}` };
      const n = num(v, d.match[k as (typeof MATCH_FIELDS)[number]]);
      if (n === null) return { ok: false, field: `match.${k}` };
      m[k as (typeof MATCH_FIELDS)[number]] = n;
    }
    out.match = m;
  }
  if (raw.chests !== undefined) {
    if (!isObj(raw.chests)) return { ok: false, field: 'chests' };
    const cs: NonNullable<EconomyOverride['chests']> = {};
    for (const [tier, row] of Object.entries(raw.chests)) {
      if (!(CHEST_TIERS as readonly string[]).includes(tier) || !isObj(row)) return { ok: false, field: `chests.${tier}` };
      const r: Partial<Tunables['chests'][ChestTier]> = {};
      for (const [k, v] of Object.entries(row)) {
        if (!(CHEST_FIELDS as readonly string[]).includes(k)) return { ok: false, field: `chests.${tier}.${k}` };
        const n = num(v, d.chests[tier as ChestTier][k as (typeof CHEST_FIELDS)[number]]);
        if (n === null) return { ok: false, field: `chests.${tier}.${k}` };
        r[k as (typeof CHEST_FIELDS)[number]] = n;
      }
      cs[tier as ChestTier] = r;
    }
    out.chests = cs;
  }
  if (raw.n !== undefined) {
    if (!isObj(raw.n)) return { ok: false, field: 'n' };
    const n: Record<string, number> = {};
    for (const [path, v] of Object.entries(raw.n)) {
      const f = fieldBy(path);
      if (!f || !validValue(f, v)) return { ok: false, field: `n.${path}` };
      n[path] = v;
    }
    out.n = n;
    if (!toursAscend(applyOverride(d, out))) return { ok: false, field: 'tours' };
  }
  return { ok: true, value: out };
}

export function applyOverride(base: Tunables, o: EconomyOverride): Tunables {
  const t: Tunables = {
    ...clone(base),
    match: { ...base.match, ...o.match },
    chests: Object.fromEntries(CHEST_TIERS.map((c) => [c, { ...base.chests[c], ...o.chests?.[c] }])) as Tunables['chests'],
  };
  const entries = Object.entries(o.n ?? {});
  for (const [path, v] of entries) {
    const m = LEGACY.exec(path);
    if (m) for (const id of ARCHER_IDS) if (ARCHERS[id].rarity === m[1]) setPath(t, `archers.${id}.${m[2]}`, v);
  }
  for (const [path, v] of entries) if (!LEGACY.test(path)) setPath(t, path, v);
  return t;
}

/** What the server reads from config/economy: anything missing or invalid means the defaults, as a whole (never half applied). */
export function readTunables(raw: unknown): Tunables {
  const p = raw === undefined || raw === null ? null : parseOverride(raw);
  return p?.ok ? applyOverride(defaultTunables(), p.value) : defaultTunables();
}

/** What a device accepts from the server: the full effective numbers, each inside its bounds, else the defaults. */
export function coerceTunables(raw: unknown): Tunables {
  const d = defaultTunables();
  if (!isObj(raw) || !isObj(raw.match) || !isObj(raw.chests)) return d;
  const o: EconomyOverride = { v: 1, match: raw.match as EconomyOverride['match'], chests: raw.chests as EconomyOverride['chests'] };
  const p = parseOverride(o);
  if (!p.ok) return d;
  const t = applyOverride(d, p.value);
  // Every field must have been present: a partial object from a broken answer is not trusted.
  const full = MATCH_FIELDS.every((k) => k in (raw.match as object)) && CHEST_TIERS.every((tier) => CHEST_FIELDS.every((k) => isObj((raw.chests as Record<string, unknown>)[tier]) && k in ((raw.chests as Record<string, Record<string, unknown>>)[tier] as object)));
  if (!full) return d;
  // The newer sections are optional (an older server does not send them): a missing number is the default, a bad one distrusts the lot.
  for (const f of tunableFields()) {
    const v = getPath(raw, f.path);
    if (v === undefined) continue;
    if (!validValue(f, v)) return d;
    setPath(t, f.path, v);
  }
  return toursAscend(t) ? t : d;
}

/** Coins a rewarded match pays at a tour's `matchMult` with these numbers (data.ts `matchCoins` is the same with the defaults). */
export const matchCoinsOf = (t: Tunables, mult: number, won: boolean) => Math.round((t.match.coinsPerMatch + (won ? t.match.coinsPerWin : 0)) * mult);

// ── the numbers this device shows ───────────────────────────────────────────────
let live: Tunables = defaultTunables();
/** What the screens draw: the defaults, or the server's numbers once a signed-in device has loaded them. */
export const liveTunables = () => live;
export const setLiveTunables = (t: Tunables) => {
  live = t;
};
export const resetLiveTunables = () => {
  live = defaultTunables();
};
/** `matchCoins` from data.ts, but with the live numbers. Shown on the tour cards. */
export const liveMatchCoins = (mult: number, won: boolean) => matchCoinsOf(live, mult, won);

/** The shop's prices and deal sizes as this device shows them (the server's, once loaded). */
export const liveShop = () => live.shop;
/** Every tour with the live unlock level and multipliers (name and arena stay from data.ts). */
export const liveTours = (): TourDef[] => TOURS.map((t, i) => ({ ...t, ...live.tours[i] }));
/** What an archer costs to unlock now; `gems` is null for archers gems cannot buy. */
export const liveArcherCost = (id: ArcherId) => ({ coins: live.archers[id]?.unlockCoins ?? ARCHERS[id].unlockCoins, gems: ARCHERS[id].unlockGems === null ? null : live.archers[id]?.unlockGems ?? ARCHERS[id].unlockGems });
