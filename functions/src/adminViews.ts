import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { BotDoc, botActive, botCoinsEarned, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { BOT_BOARD_ALERT_SHARE, botConfig } from '../../phaser-game/src/economy/botConfig';
import { HOUR_MS, slotOf } from '../../phaser-game/src/economy/botLife';
import { loadBotConfig, loadRoster } from './roster';
import { loadPlanSlots } from './botPlan';
import {
  ARCHER_IDS, ARCHERS, ARROW_IDS, ARROWS, BOW_IDS, BOWS, CHESTS, DEALS, MATCH_REWARDS, OVERFLOW_COINS, RARITY_BASE, TOURS, UNLOCK_CARDS, UPGRADE_CARDS, UPGRADE_COINS,
} from '../../phaser-game/src/economy/data';
import { ADS } from '../../phaser-game/src/economy/ads';
import { weekKey } from '../../phaser-game/src/economy/league';
import { GEM_PACKS, STARTER } from '../../phaser-game/src/economy/purchases';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';
import { defaultTunables, readTunables, tunableFields } from '../../phaser-game/src/economy/tunables';

/**
 * Read-only lists for the admin panel (players, games, purchases, leaderboard, catalog). Called from
 * admin.ts after the gate; nothing here writes. Cursors are plain ids or timestamps so a page can ask for the next one.
 */
export interface ViewCtx {
  db: Firestore;
  data: Record<string, unknown>;
  now: number;
  /** Firebase Auth, for profile photos in the players list (absent in unit tests). */
  auth?: Auth;
}

const bad = (m: string): never => {
  throw new HttpsError('invalid-argument', m);
};
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;
const limitOf = (v: unknown, def: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.floor(v), 1), max) : def);
const idOf = (v: unknown, what: string): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > 128 || v.includes('/')) return bad(`bad ${what}`);
  return v;
};

/** uid → display name, one batched read (a deleted account has none). A server bot's id gives its own name (bots/{id}). */
export async function namesOf(db: Firestore, uids: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(uids.filter((u) => u && u !== 'deleted'))].slice(0, 300);
  if (!ids.length) return {};
  const roster = await loadRoster(db);
  const bots = ids.filter((u) => roster.has(u));
  const people = ids.filter((u) => !roster.has(u));
  const [docs, botDocs] = await Promise.all([people.length ? db.getAll(...people.map((u) => db.doc(`profiles/${u}`))) : [], bots.length ? db.getAll(...bots.map((u) => db.doc(`bots/${u}`))) : []]);
  const out: Record<string, string> = {};
  for (const d of docs) if (d.exists && d.get('displayName')) out[d.id] = String(d.get('displayName'));
  for (const d of botDocs) if (d.exists && d.get('name')) out[d.id] = String(d.get('name'));
  return out;
}

export const PLAYER_SORTS = { recent: 'updatedAt', coins: 'coins', gems: 'gems', level: 'level', wins: 'wins', flagged: 'flag.until' } as const;

/** The server-played accounts as list rows (admin only: the BOT tag exists nowhere else). */
async function botRows(c: ViewCtx) {
  const snaps = await c.db.getAll(...(await loadRoster(c.db)).ids.map((id) => c.db.doc(`bots/${id}`)));
  return snaps
    .filter((s) => s.exists)
    .map((s) => ({ id: s.id, d: upgradeBotDoc(s.id, s.data() as BotDoc, c.now) }))
    .sort((a, b) => b.d.level - a.d.level)
    .map(({ id, d }) => ({
      uid: id, bot: true, name: d.name, coins: null, earned: botCoinsEarned(d), gems: null, level: d.level, wins: d.wins, losses: d.losses, character: d.character,
      tour: 0, archersOwned: 0, updatedAt: d.lastSeen, flagged: false, banned: false, device: false,
    }));
}

/** What each sort orders by, for a server bot (which has no economy doc and no wallet: its coins and gems are null, listed as 0 here so bots sit below every player). */
const botKey = (sort: keyof typeof PLAYER_SORTS, r: { coins: number | null; gems: number | null; level: number; wins: number; updatedAt: number | null }) =>
  sort === 'coins' ? r.coins ?? 0 : sort === 'gems' ? r.gems ?? 0 : sort === 'level' ? r.level : sort === 'wins' ? r.wins : (r.updatedAt ?? 0);

/** The account photo (Google sign-in) per uid, https only; a player without one has none and the panel shows the archer. */
async function photosOf(auth: Auth | undefined, uids: string[]): Promise<Record<string, string>> {
  if (!auth || !uids.length) return {};
  const out: Record<string, string> = {};
  try {
    const r = await auth.getUsers(uids.slice(0, 100).map((uid) => ({ uid })));
    for (const u of r.users) {
      // A guest that linked Google may have an empty top-level photo; the Google provider entry has it (same as the app).
      const url = u.photoURL || u.providerData.find((x) => x.providerId === 'google.com')?.photoURL;
      if (url && /^https:\/\//.test(url) && url.length < 512) out[u.uid] = url;
    }
  } catch {
    /* a photo is decoration: the list still loads without it */
  }
  return out;
}

export async function playersList(c: ViewCtx) {
  // `kind`: 'humans' (default, real players only), 'bots' (the server-played accounts, tagged) or 'all' (both in one list).
  const kind = c.data.kind === 'bots' ? 'bots' : c.data.kind === 'all' ? 'all' : 'humans';
  const withArt = <T extends { character: string }>(r: T) => ({ ...r, art: ARCHERS[r.character as keyof typeof ARCHERS]?.art ?? 'adventurer' });
  if (kind === 'bots') {
    const rows = (await botRows(c)).map(withArt);
    return { ok: true, rows, total: rows.length, next: null, sort: 'level' };
  }
  const sort = typeof c.data.sort === 'string' && Object.hasOwn(PLAYER_SORTS, c.data.sort) ? (c.data.sort as keyof typeof PLAYER_SORTS) : 'recent';
  const n = limitOf(c.data.limit, 25, 50);
  const after = idOf(c.data.after, 'cursor');
  let q: FirebaseFirestore.Query = c.db.collection('economy');
  if (sort === 'flagged') q = q.where('flag.until', '>', c.now);
  q = q.orderBy(PLAYER_SORTS[sort], 'desc');
  // The sort value of a human row, to place bots between pages (below).
  const keyOf = (e: Record<string, unknown>): number => {
    const v = e[PLAYER_SORTS[sort]] as unknown;
    if (typeof v === 'number') return v;
    const t = (v as { toMillis?: () => number } | undefined)?.toMillis?.();
    return typeof t === 'number' ? t : 0;
  };
  let prevKey = Infinity; // the sort value of the last row on the previous page
  if (after) {
    const snap = await c.db.doc(`economy/${after}`).get();
    if (snap.exists) {
      q = q.startAfter(snap);
      prevKey = keyOf(snap.data() as Record<string, unknown>);
    }
  }
  const [page, total] = await Promise.all([q.limit(n).get(), c.db.collection('economy').count().get()]);
  const uids = page.docs.map((d) => d.id);
  const [names, bans, photos] = await Promise.all([namesOf(c.db, uids), uids.length ? c.db.getAll(...uids.map((u) => c.db.doc(`bans/${u}`))) : [], photosOf(c.auth, uids)]);
  const banned = new Set(bans.filter((b) => b.exists).map((b) => b.id));
  const humans = page.docs.map((d) => {
    const e = d.data() as EcoSnapshot & { updatedAt?: FirebaseFirestore.Timestamp };
    return withArt({
      uid: d.id,
      name: names[d.id] ?? null,
      photo: photos[d.id] ?? null,
      coins: e.coins, gems: e.gems, level: e.level, wins: e.wins, losses: e.losses, character: e.character,
      tour: e.eco?.tour ?? 0,
      archersOwned: Object.values(e.eco?.archers ?? {}).filter((a) => a?.owned).length,
      updatedAt: e.updatedAt?.toMillis?.() ?? null,
      flagged: !!e.flag && e.flag.until > c.now,
      banned: banned.has(d.id),
      device: !!e.device,
      bot: false,
    });
  });
  const next = page.size === n ? uids[uids.length - 1]! : null;
  let rows: Array<Record<string, unknown>> = humans;
  let count = total.data().count;
  // Bots (never cheat-flagged) join the same list. They have no economy doc to page by, so each one sits on the page whose last row
  // is the first to sort below it: page i holds the bots with a sort value in (last row of page i, last row of page i-1]. Every
  // bot lands on exactly one page, and equal values put the bot after the humans that share it.
  if (kind === 'all' && sort !== 'flagged') {
    const lastKey = next ? keyOf(page.docs[page.docs.length - 1]!.data() as Record<string, unknown>) : -Infinity;
    const roster = await botRows(c);
    const bots = roster.filter((b) => {
      const k = botKey(sort, b);
      return k <= prevKey && k > lastKey;
    });
    count += roster.length;
    rows = [...humans, ...bots.map(withArt)];
    rows.sort((a, b) => botKey(sort, b as never) - botKey(sort, a as never) || Number(!!a.bot) - Number(!!b.bot));
  }
  return { ok: true, rows, total: count, next, sort };
}

export async function bansList(c: ViewCtx) {
  const s = await c.db.collection('bans').orderBy('at', 'desc').limit(limitOf(c.data.limit, 50, 100)).get();
  const names = await namesOf(c.db, s.docs.map((d) => d.id));
  return { ok: true, rows: s.docs.map((d) => ({ uid: d.id, name: names[d.id] ?? null, ...clean(d.data()) })) };
}

type Stored = { players: string[]; joined?: Record<string, number>; reports?: Record<string, unknown>; mode?: string; createdAt?: number; endedAt?: number; winner?: string | null; reason?: string; payouts?: Record<string, unknown> };

/** One row for the games table; `when` falls back to the last join time for records from before createdAt. */
export function gameRow(id: string, m: Stored) {
  const joined = m.joined ?? {};
  return {
    id, players: m.players, mode: m.mode ?? null, when: m.createdAt ?? Math.max(0, ...Object.values(joined)), endedAt: m.endedAt ?? null,
    winner: m.winner === undefined ? null : m.winner, decided: m.winner !== undefined, reason: m.reason ?? null, payouts: m.payouts ?? {}, reports: m.reports ?? {},
  };
}

export async function matchesList(c: ViewCtx) {
  const n = limitOf(c.data.limit, 50, 100);
  const mode = c.data.mode === 'online' || c.data.mode === 'friend' || c.data.mode === 'bot' ? c.data.mode : undefined;
  const reason = c.data.reason === 'score' || c.data.reason === 'forfeit' || c.data.reason === 'abandon' ? c.data.reason : undefined;
  let before = typeof c.data.before === 'number' && Number.isFinite(c.data.before) ? c.data.before : undefined;
  // `reason` is filtered after the read (a query on it would need another index per combination): scan up to 4 pages for a full one.
  const rows: ReturnType<typeof gameRow>[] = [];
  let more = false;
  for (let i = 0; i < 4 && rows.length < n; i++) {
    let q: FirebaseFirestore.Query = c.db.collection('matches');
    if (mode) q = q.where('mode', '==', mode);
    if (before !== undefined) q = q.where('createdAt', '<', before);
    const s = await q.orderBy('createdAt', 'desc').limit(n).get();
    for (const d of s.docs) {
      const r = gameRow(d.id, d.data() as Stored);
      if (!reason || r.reason === reason) rows.push(r);
    }
    more = s.size === n;
    if (!more) break;
    before = (s.docs[s.size - 1]!.get('createdAt') as number | undefined) ?? before;
  }
  const page = rows.slice(0, n);
  const names = await namesOf(c.db, page.flatMap((r) => r.players));
  // Which of the players are server bots (the panel tags them BOT; a record against a bot is shown like any duel).
  const roster = await loadRoster(c.db);
  const bots = [...new Set(page.flatMap((r) => r.players).filter((p) => roster.has(p)))];
  return { ok: true, rows: page, names, bots, next: more && page.length ? page[page.length - 1]!.when : null };
}

export async function purchasesList(c: ViewCtx) {
  const n = limitOf(c.data.limit, 50, 100);
  let q: FirebaseFirestore.Query = c.db.collection('purchases').orderBy('createdAt', 'desc');
  if (typeof c.data.before === 'number' && Number.isFinite(c.data.before)) q = q.where('createdAt', '<', c.data.before);
  const s = await q.limit(n).get();
  const names = await namesOf(c.db, s.docs.map((d) => String(d.get('uid') ?? '')));
  const rows = s.docs.map((d) => ({
    id: d.id, uid: d.get('uid') as string, productId: d.get('productId') as string, createdAt: d.get('createdAt') as number, voidedAt: (d.get('voidedAt') as number | null) ?? null,
    grant: clean(d.get('grant')), archerId: (d.get('archerId') as string | null) ?? null,
  }));
  return { ok: true, rows, names, next: s.size === n ? rows[rows.length - 1]!.createdAt : null };
}

/** `w2968` etc.: the weekly boards, newest first, and one board's rows. */
export async function leaderboardGet(c: ViewCtx) {
  const ids = (await c.db.collection('leaderboards').listDocuments()).map((d) => d.id).filter((id) => /^w\d+$/.test(id));
  ids.sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));
  const current = weekKey(c.now);
  const week = typeof c.data.week === 'string' && /^w\d+$/.test(c.data.week) ? c.data.week : current;
  const s = await c.db.collection(`leaderboards/${week}/players`).orderBy('coins', 'desc').limit(100).get();
  const roster = await loadRoster(c.db);
  const rows = s.docs.map((d, i) => ({ rank: i + 1, id: d.id, bot: roster.has(d.id), ...clean(d.data()) }));
  return { ok: true, week, current, weeks: ids.slice(0, 12), rows };
}

/** The tables the game runs on (read from the code, so they are what is deployed), and who owns what. */
export async function catalogGet(c: ViewCtx) {
  const [countsSnap, ecoCfg] = await Promise.all([c.db.doc('stats/catalog').get(), c.db.doc('config/economy').get()]);
  const counts = countsSnap.data() ?? null;
  const tun = readTunables(ecoCfg.data()); // what the server pays today (the code's numbers unless the owner changed them)
  return {
    ok: true,
    counts: clean(counts),
    archers: ARCHER_IDS.map((id) => ({ ...ARCHERS[id], base: RARITY_BASE[ARCHERS[id].rarity], unlockCards: UNLOCK_CARDS[ARCHERS[id].rarity], upgradeCoins: UPGRADE_COINS[ARCHERS[id].rarity], upgradeCards: UPGRADE_CARDS[ARCHERS[id].rarity], overflowCoins: OVERFLOW_COINS[ARCHERS[id].rarity] })),
    bows: BOW_IDS.map((id) => BOWS[id]),
    arrows: ARROW_IDS.map((id) => ARROWS[id]),
    chests: Object.entries(CHESTS).map(([tier, v]) => ({ tier, label: v.label, minutes: v.minutes, ...tun.chests[tier as keyof typeof tun.chests], defaults: { coins: v.coins, gems: v.gems, cards: v.cards } })),
    tours: TOURS.map(({ bg: _bg, ...t }) => t),
    matchRewards: { ...MATCH_REWARDS, ...tun.match },
    matchRewardDefaults: MATCH_REWARDS,
    /** What the server uses now, the shipped numbers, and every editable number's range (for the admin forms). */
    economy: { effective: tun, defaults: defaultTunables(), fields: tunableFields(), override: clean((ecoCfg.data() as { n?: unknown } | undefined)?.n ?? {}) },
    deals: DEALS,
    gemPacks: [...GEM_PACKS, STARTER],
    ads: ADS,
  };
}

/**
 * "Do the bots still look like players?" (plan T5.1): what a reader of the game's data could notice. Read-only.
 * Counts only: no player ids.
 */
export async function botTells(c: ViewCtx) {
  await loadBotConfig(c.db, c.now);
  const roster = await loadRoster(c.db, c.now);
  const [snaps, plan, requests, board] = await Promise.all([
    c.db.getAll(...roster.ids.map((id) => c.db.doc(`bots/${id}`))),
    loadPlanSlots(c.db, c.now),
    c.db.collection('botRequests').limit(500).get(),
    c.db.collection(`leaderboards/${weekKey(c.now)}/players`).orderBy('coins', 'desc').limit(100).get(),
  ]);
  const bots = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, d: upgradeBotDoc(s.id, s.data() as BotDoc, c.now) }));
  const live = bots.filter((b) => !b.d.lapsed);
  const top = board.docs.slice(0, 20).filter((d) => roster.has(d.id)).length;
  const topN = Math.min(20, board.size);
  const hours = Array.from({ length: 24 }, (_, h) => ({
    hourUtc: new Date(c.now + h * HOUR_MS).getUTCHours(),
    playing: live.filter((b) => botActive(b.d, c.now + h * HOUR_MS)).length,
  }));
  const byStatus = (st: string) => requests.docs.filter((d) => d.get('status') === st).length;
  return {
    ok: true,
    switches: botConfig(),
    roster: { total: bots.length, lapsed: bots.length - live.length, renamed: bots.filter((b) => b.d.renamedAt).length, joinedLast30Days: bots.filter((b) => c.now - b.d.joinedAt < 30 * 24 * HOUR_MS).length },
    now: { playing: live.filter((b) => botActive(b.d, c.now)).length, inMatch: live.filter((b) => slotOf(plan, b.id, c.now)).length },
    hours,
    board: { week: weekKey(c.now), topN, botsInTop: top, share: topN ? top / topN : 0, alert: topN >= 10 && top / topN > BOT_BOARD_ALERT_SHARE, botWinsShare: board.docs.reduce((a, d) => a + ((d.get('wins') as number) ?? 0) * (roster.has(d.id) ? 1 : 0), 0) / Math.max(1, board.docs.reduce((a, d) => a + ((d.get('wins') as number) ?? 0), 0)) },
    requests: { queued: byStatus('queued'), sent: byStatus('sent'), skipped: byStatus('skipped') },
    earned: { total: bots.reduce((a, b) => a + botCoinsEarned(b.d), 0) },
  };
}
