// Rewarded ads (ECONOMY.md §11.3): the shared rules. Pure data, so the device and the eco function agree.
export const AD_PLACEMENTS = ['double', 'skip', 'claim2x', 'bonusgems', 'swap', 'ladder'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const isAdPlacement = (v: unknown): v is AdPlacement => AD_PLACEMENTS.includes(v as AdPlacement);

/** Placements that do not count toward `ADS.dailyTotal`: the Free Rewards ladder has its own cap. */
export const TOTAL_EXEMPT: readonly AdPlacement[] = ['ladder'];

export const ADS = {
  /** Rewarded ads a day, all placements together except `TOTAL_EXEMPT` ones. */
  dailyTotal: 6,
  perDay: { double: 5, skip: 1, claim2x: 3, bonusgems: 1, swap: 2, ladder: 8 } as Record<AdPlacement, number>,
  /** `double`: coins × the tour multiplier of the match it follows. */
  doubleCoins: 35,
  claim2xCoins: 100,
  bonusGems: 2,
  /** Free Rewards ladder: rows 1 and 2 are coins (x tour), row 3 is a Silver pack, row 4 is gems. */
  ladderCoins: [150, 250] as const,
  ladderGems: 5,
  ladderRows: 4,
  /** The ladder starts again this long after its first claim of a window. */
  ladderWindowMs: 12 * 60 * 60_000,
  /** A ticket must be granted within this long of being requested. */
  ticketTtlMs: 10 * 60_000,
  /** claim2x / bonusgems are offered this long after the chest was claimed. */
  claimWindowMs: 10 * 60_000,
} as const;

export interface AdsState {
  /** UTC day the counters belong to. */
  day: number;
  count: Record<AdPlacement, number>;
  /** The one open ticket per placement: its id, what it is for (match id / chest slot / chest kind), when asked. */
  open: Partial<Record<AdPlacement, { id: string; ref: string; at: number }>>;
  /** The last match that paid coins, for `double`. */
  lastMatch: { id: string; coins: number; used: boolean } | null;
  /** The chest claim (its timestamp) an ad bonus was already taken for. */
  used: { hourly: number; twelve: number };
  /** Free Rewards ladder: when the current window began (0 = none) and how many rows are claimed in it. */
  ladder: { windowStart: number; step: number };
}

export const zeroCounts = (): Record<AdPlacement, number> => ({ double: 0, skip: 0, claim2x: 0, bonusgems: 0, swap: 0, ladder: 0 });

export const defaultAds = (): AdsState => ({ day: -1, count: zeroCounts(), open: {}, lastMatch: null, used: { hourly: 0, twelve: 0 }, ladder: { windowStart: 0, step: 0 } });

export function migrateAds(raw: Partial<AdsState> | undefined): AdsState {
  const d = defaultAds();
  if (!raw || typeof raw !== 'object') return d;
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
  const lm = raw.lastMatch;
  return {
    day: typeof raw.day === 'number' ? raw.day : -1,
    count: Object.fromEntries(AD_PLACEMENTS.map((p) => [p, n(raw.count?.[p])])) as Record<AdPlacement, number>,
    open: raw.open && typeof raw.open === 'object' ? { ...raw.open } : {},
    lastMatch: lm && typeof lm.id === 'string' ? { id: lm.id, coins: n(lm.coins), used: !!lm.used } : null,
    used: { hourly: n(raw.used?.hourly), twelve: n(raw.used?.twelve) },
    ladder: { windowStart: n(raw.ladder?.windowStart), step: Math.min(ADS.ladderRows, n(raw.ladder?.step)) },
  };
}
