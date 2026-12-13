import type { Auth } from 'firebase-admin/auth';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { MAX_ARCHER_LEVEL } from '../../phaser-game/src/economy/data';

/**
 * Nightly numbers for the admin Dashboard: stats/{yyyy-mm-dd} (UTC days). Counts use Firestore `count()`
 * aggregation queries, so a day costs a handful of reads, not one per document. Server only (rules).
 */
export const DAY_MS = 86_400_000;
export const AUTH_SCAN_PAGES = 50; // 50,000 accounts; past that new-account counts are flagged as truncated

export interface DayStats {
  day: string;
  at: number;
  matches: { total: number; online: number; friend: number };
  newAccounts: number;
  /** The Auth scan hit AUTH_SCAN_PAGES: newAccounts only covers the first accounts it listed. */
  newAccountsTruncated?: true;
  /** Accounts whose economy save was written that day (any `eco` call). */
  activePlayers: number;
  flagsNew: number;
  /** Flags still in force when the rollup ran. */
  flagsActive: number;
  bansNew: number;
  /** All bans when the rollup ran. */
  bansTotal: number;
  purchases: number;
  purchasesVoided: number;
  /** Coins paid to players by online matches created that day (sum of matches.payouts); there are no entry fees, so no outflow. */
  onlineCoinsPaid: number;
}

export const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const isDayKey = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ms) && dayKey(ms) === s;
};
export const dayStart = (key: string) => Date.parse(`${key}T00:00:00Z`);
/** The last complete UTC day before `now`. */
export const previousDay = (now: number) => dayKey(now - DAY_MS);

export async function rollupDay(db: Firestore, auth: Auth, key: string, now: number): Promise<DayStats> {
  const from = dayStart(key);
  const to = from + DAY_MS;
  const n = async (q: FirebaseFirestore.Query) => (await q.count().get()).data().count;
  const inDay = (col: string, field: string) => db.collection(col).where(field, '>=', from).where(field, '<', to);

  const matchesDay = inDay('matches', 'createdAt');
  const [total, online, friend, active, flagsNew, flagsActive, bansNew, bansTotal, purchases, purchasesVoided] = await Promise.all([
    n(matchesDay),
    n(matchesDay.where('mode', '==', 'online')),
    n(matchesDay.where('mode', '==', 'friend')),
    n(db.collection('economy').where('updatedAt', '>=', Timestamp.fromMillis(from)).where('updatedAt', '<', Timestamp.fromMillis(to))),
    n(inDay('flags', 'at')),
    n(db.collection('flags').where('until', '>', now)),
    n(inDay('bans', 'at')),
    n(db.collection('bans')),
    n(inDay('purchases', 'createdAt')),
    n(inDay('purchases', 'voidedAt')),
  ]);

  // Payouts sit in a per-player map, which count()/sum() cannot add up: read just that field.
  let onlineCoinsPaid = 0;
  const paid = await matchesDay.where('mode', '==', 'online').select('payouts').get();
  for (const d of paid.docs) {
    for (const p of Object.values((d.get('payouts') ?? {}) as Record<string, { coins?: number }>)) onlineCoinsPaid += Number(p.coins) || 0;
  }

  let newAccounts = 0;
  let truncated = false;
  let token: string | undefined;
  for (let page = 0; ; page++) {
    if (page === AUTH_SCAN_PAGES) {
      truncated = true;
      break;
    }
    const r = await auth.listUsers(1000, token);
    for (const u of r.users) {
      const t = Date.parse(u.metadata.creationTime);
      if (t >= from && t < to) newAccounts++;
    }
    token = r.pageToken;
    if (!token) break;
  }

  return {
    day: key,
    at: now,
    matches: { total, online, friend },
    newAccounts,
    ...(truncated ? { newAccountsTruncated: true as const } : {}),
    activePlayers: active,
    flagsNew,
    flagsActive,
    bansNew,
    bansTotal,
    purchases,
    purchasesVoided,
    onlineCoinsPaid,
  };
}

// ── catalog ownership (which archers, bows and arrows players have) ─────────────
export const CATALOG_SCAN_CAP = 20_000;
export interface CatalogCounts {
  at: number;
  scanned: number;
  /** The scan stopped at CATALOG_SCAN_CAP saves: the counts cover only those. */
  truncated: boolean;
  archers: Record<string, { owned: number; selected: number; maxed: number }>;
  bows: Record<string, { owned: number; equipped: number }>;
  arrows: Record<string, { owned: number; equipped: number }>;
}

/** Reads only the few fields it needs from every save; one pass, capped. Written to `stats/catalog`. */
export async function scanCatalog(db: Firestore, now: number): Promise<CatalogCounts> {
  const archers: CatalogCounts['archers'] = {};
  const bows: CatalogCounts['bows'] = {};
  const arrows: CatalogCounts['arrows'] = {};
  let scanned = 0;
  const q = db.collection('economy').select('character', 'eco.archers', 'eco.gear').limit(CATALOG_SCAN_CAP + 1);
  for await (const snap of q.stream() as AsyncIterable<FirebaseFirestore.QueryDocumentSnapshot>) {
    if (scanned === CATALOG_SCAN_CAP) return { at: now, scanned, truncated: true, archers, bows, arrows };
    scanned++;
    const own = (m: Record<string, { owned: number; selected: number; maxed: number }>, id: string) => (m[id] ??= { owned: 0, selected: 0, maxed: 0 });
    const a = (snap.get('eco.archers') ?? {}) as Record<string, { owned?: boolean; level?: number }>;
    for (const [id, st] of Object.entries(a)) {
      if (st?.owned) own(archers, id).owned++;
      if (st?.owned && (st.level ?? 0) >= MAX_ARCHER_LEVEL) own(archers, id).maxed++;
    }
    const ch = snap.get('character') as string | undefined;
    if (ch) own(archers, ch).selected++;
    const g = (snap.get('eco.gear') ?? {}) as { bows?: Record<string, number>; arrows?: Record<string, number>; bow?: string; arrow?: string };
    const gear = (m: CatalogCounts['bows'], owned: Record<string, number> | undefined, equipped: string | undefined) => {
      for (const id of Object.keys(owned ?? {})) (m[id] ??= { owned: 0, equipped: 0 }).owned++;
      if (equipped) (m[equipped] ??= { owned: 0, equipped: 0 }).equipped++;
    };
    gear(bows, g.bows, g.bow);
    gear(arrows, g.arrows, g.arrow);
  }
  return { at: now, scanned, truncated: false, archers, bows, arrows };
}
