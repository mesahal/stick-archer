import type { Auth } from 'firebase-admin/auth';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';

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
