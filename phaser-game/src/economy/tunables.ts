import { CHEST_TIERS, ChestTier, CHESTS, MATCH_REWARDS } from './data';

/**
 * The economy numbers the owner can change from the admin panel (config/economy), as the engine uses them:
 * what a rewarded match pays and what a chest holds. Everything else stays a constant in data.ts.
 * Pure; docs/superpowers/specs/2026-12-13-economy-overrides-design.md.
 */
export interface Tunables {
  match: { coinsPerMatch: number; coinsPerWin: number; xpPerMatch: number; xpPerWin: number };
  chests: Record<ChestTier, { coins: number; gems: number; cards: number }>;
}

/** The numbers the game ships with, built from data.ts so the two can never drift apart. */
export function defaultTunables(): Tunables {
  const { coinsPerMatch, coinsPerWin, xpPerMatch, xpPerWin } = MATCH_REWARDS;
  return {
    match: { coinsPerMatch, coinsPerWin, xpPerMatch, xpPerWin },
    chests: Object.fromEntries(CHEST_TIERS.map((t) => [t, { coins: CHESTS[t].coins, gems: CHESTS[t].gems, cards: CHESTS[t].cards }])) as Tunables['chests'],
  };
}

export const MATCH_FIELDS = ['coinsPerMatch', 'coinsPerWin', 'xpPerMatch', 'xpPerWin'] as const;
export const CHEST_FIELDS = ['coins', 'gems', 'cards'] as const;

/** A number may go from a quarter to four times its default (and at least up to 10, for defaults of 0): a typo cannot wreck the economy. */
export const boundsOf = (def: number): [number, number] => [Math.floor(def * 0.25), Math.max(Math.ceil(def * 4), 10)];

/** The stored override: only the fields that differ need to be there. */
export interface EconomyOverride {
  v: 1;
  match?: Partial<Tunables['match']>;
  chests?: Partial<Record<ChestTier, Partial<Tunables['chests'][ChestTier]>>>;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Strict check for the admin write: names the first bad field. */
export function parseOverride(raw: unknown): { ok: true; value: EconomyOverride } | { ok: false; field: string } {
  if (!isObj(raw) || raw.v !== 1) return { ok: false, field: 'v' };
  const d = defaultTunables();
  const out: EconomyOverride = { v: 1 };
  for (const k of Object.keys(raw)) if (!['v', 'match', 'chests'].includes(k)) return { ok: false, field: k };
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
  return { ok: true, value: out };
}

export function applyOverride(base: Tunables, o: EconomyOverride): Tunables {
  return {
    match: { ...base.match, ...o.match },
    chests: Object.fromEntries(CHEST_TIERS.map((t) => [t, { ...base.chests[t], ...o.chests?.[t] }])) as Tunables['chests'],
  };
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
  return full ? t : d;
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
