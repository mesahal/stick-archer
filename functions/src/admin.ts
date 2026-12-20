import type { Auth } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { DEFAULT_ANTICHEAT, readConfig } from '../../phaser-game/src/economy/guard';
import { BotDoc, botCoinsEarned, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { BOT_CONFIG_KEYS, readBotConfig } from '../../phaser-game/src/economy/botConfig';
import { effectiveSkill, windowsBetween } from '../../phaser-game/src/economy/botLife';
import { loadBotConfig, loadRoster } from './roster';
import { FEATURE_KEYS, readFeatures } from '../../phaser-game/src/economy/featureFlags';
import { profileOfBot } from '../../phaser-game/src/economy/profileBuild';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';
import { adsConfig } from './ads';
import { boundsOf, CHEST_FIELDS, defaultTunables, MATCH_FIELDS, parseOverride, readTunables, tunableFields } from '../../phaser-game/src/economy/tunables';
import { isDayKey, rollupDay, scanCatalog, type DayStats } from './stats';
import { botTells, bansList, catalogGet, leaderboardGet, matchesList, playersList, purchasesList } from './adminViews';

/**
 * Admin panel back end (site/admin.html). One callable, `admin`, dispatches by `action`; the gate is
 * enforced here, never in the page. Every write is audited in adminLog/{id} in the same commit.
 * See docs/superpowers/specs/2026-12-13-admin-panel-design.md.
 */

/** Writes need a sign-in at most this old, so a stolen idle tab can't ban or grant. */
export const FRESH_MS = 60 * 60_000;
export const MAX_GRANT = { coins: 100_000, gems: 500 } as const;
/** On top of MAX_GRANT: the most one admin can move (counting gives and takes alike) in one UTC day. */
export const DAILY_GRANT_CAP = { coins: 500_000, gems: 2_000 } as const;
export const ADS_GO_LIVE = 'GO LIVE';

/** What the callable passes in (a subset of firebase-functions' AuthData). */
export interface AdminAuth {
  uid: string;
  token: { admin?: unknown; adminRole?: unknown; auth_time?: number; email?: string; firebase?: { sign_in_provider?: string } };
}

export type AdminRole = 'owner' | 'support';

/**
 * `adminRole: 'support'` is the limited role; it wins over `admin: true` (an explicit downgrade is never
 * ignored). `admin: true` alone is the owner. Anything else has no role.
 */
export function roleOf(token: AdminAuth['token']): AdminRole | null {
  if (token.adminRole === 'support') return 'support';
  return token.admin === true ? 'owner' : null;
}

/** A Google sign-in with an admin role, enough role for the action, and (for writes) a recent sign-in. */
export function assertAdmin(auth: AdminAuth | undefined, write: boolean, now: number, need: AdminRole = 'support'): AdminAuth & { role: AdminRole } {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const role = roleOf(auth.token);
  if (!role || auth.token.firebase?.sign_in_provider !== 'google.com') {
    throw new HttpsError('permission-denied', 'Not an admin');
  }
  if (need === 'owner' && role !== 'owner') throw new HttpsError('permission-denied', 'This action needs the owner role');
  if (write && !(typeof auth.token.auth_time === 'number' && now - auth.token.auth_time * 1000 < FRESH_MS)) {
    throw new HttpsError('failed-precondition', 'Sign in again to make changes');
  }
  return { ...auth, role };
}

// ── input parsing (pure, unit-tested) ─────────────────────────────────────────
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const bad = (m: string): never => {
  throw new HttpsError('invalid-argument', m);
};

export function parseReason(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < 3 || s.length > 200) bad('A reason of 3 to 200 characters is required');
  return s;
}

export function parseUid(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > 128 || s.includes('/')) bad('bad uid');
  return s;
}

export type GrantKind = 'coins' | 'gems';
export function parseGrant(a: unknown): { uid: string; kind: GrantKind; amount: number; reason: string } {
  const r = obj(a);
  const kind = r.kind;
  if (kind !== 'coins' && kind !== 'gems') return bad('kind must be coins or gems');
  const amount = r.amount;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0) return bad('amount must be a non-zero whole number');
  if (Math.abs(amount) > MAX_GRANT[kind]) return bad(`at most ${MAX_GRANT[kind]} ${kind} per action`);
  return { uid: parseUid(r.uid), kind, amount, reason: parseReason(r.reason) };
}

const strList = (v: unknown, what: string): string[] => {
  if (!Array.isArray(v) || v.length > 200) return bad(`${what} must be a list of at most 200 ids`);
  const out = v.map((x) => (typeof x === 'string' ? x.trim() : ''));
  if (out.some((x) => !x || x.length > 128)) bad(`${what} has an empty or too long id`);
  return [...new Set(out)];
};

export type ConfigDoc = 'ads' | 'anticheat' | 'economy' | 'features' | 'bots';
/** Strict: the panel refuses what the server's lenient readers would silently turn into a default. */
export function parseConfigValue(doc: unknown, value: unknown): { doc: ConfigDoc; value: Record<string, unknown> } {
  const v = obj(value);
  if (doc === 'ads') {
    const extra = Object.keys(v).filter((k) => !['live', 'testUids', 'testDevices'].includes(k));
    if (extra.length) bad(`unknown field ${extra[0]}`);
    if (typeof v.live !== 'boolean') bad('live must be true or false');
    return { doc, value: { live: v.live, testUids: strList(v.testUids, 'testUids'), testDevices: strList(v.testDevices, 'testDevices') } };
  }
  if (doc === 'anticheat') {
    const extra = Object.keys(v).filter((k) => !['integrity', 'detect', 'pairLimit'].includes(k));
    if (extra.length) bad(`unknown field ${extra[0]}`);
    if (v.integrity !== 'off' && v.integrity !== 'log' && v.integrity !== 'enforce') bad('integrity must be off, log or enforce');
    if (v.detect !== 'log' && v.detect !== 'enforce') bad('detect must be log or enforce');
    const pl = v.pairLimit;
    if (typeof pl !== 'number' || !Number.isInteger(pl) || pl < 1 || pl > 100) bad('pairLimit must be a whole number from 1 to 100');
    return { doc, value: { integrity: v.integrity, detect: v.detect, pairLimit: pl } };
  }
  if (doc === 'economy') {
    const p = parseOverride(value);
    if (!p.ok) return bad(p.field === 'v' ? 'economy needs "v": 1' : `economy: ${p.field} is unknown or out of range`);
    return { doc, value: p.value as unknown as Record<string, unknown> };
  }
  if (doc === 'features') {
    // Game-wide switches every player's app reads live (phaser-game/src/economy/featureFlags.ts): all eight, each true or false.
    const extra = Object.keys(v).filter((k) => !(FEATURE_KEYS as readonly string[]).includes(k));
    if (extra.length) bad(`unknown field ${extra[0]}`);
    const out: Record<string, boolean> = {};
    for (const k of FEATURE_KEYS) {
      if (typeof v[k] !== 'boolean') bad(`${k} must be true or false`);
      out[k] = v[k] as boolean;
    }
    return { doc, value: out };
  }
  if (doc === 'bots') {
    // The server-bot switches (phaser-game/src/economy/botConfig.ts): every key true or false. `paused` is the re-key's, never written here.
    const extra = Object.keys(v).filter((k) => !(BOT_CONFIG_KEYS as readonly string[]).includes(k));
    if (extra.length) bad(`unknown field ${extra[0]}`);
    const out: Record<string, boolean> = {};
    for (const k of BOT_CONFIG_KEYS) {
      if (typeof v[k] !== 'boolean') bad(`${k} must be true or false`);
      out[k] = v[k] as boolean;
    }
    return { doc, value: out };
  }
  return bad('unknown config doc');
}

/** The quota doc for one admin and day: adminQuota/{adminUid}_{yyyy-mm-dd}, holding what has been moved so far. */
export const quotaId = (adminUid: string, now: number) => `${adminUid}_${new Date(now).toISOString().slice(0, 10)}`;

/** null = fine; otherwise why the grant is refused. `used` is the absolute total already moved today. */
export function dailyCapRefusal(used: number, kind: GrantKind, amount: number): string | null {
  const cap = DAILY_GRANT_CAP[kind];
  if (used + Math.abs(amount) <= cap) return null;
  return `Daily limit: ${cap} ${kind} per admin per day (${used} already moved today, ${Math.max(0, cap - used)} left)`;
}

// ── handler ───────────────────────────────────────────────────────────────────
interface Ctx {
  db: Firestore;
  auth: Auth;
  admin: AdminAuth;
  role: AdminRole;
  now: number;
  data: Record<string, unknown>;
  /** The write this call made, set by auditRow (a retried transaction just overwrites it). */
  audited?: { action: string; target: string };
}

/**
 * The line written to Cloud Logging for every admin write that went through (one JSON object per line, so
 * it becomes `jsonPayload`). A log-based alert matches `jsonPayload.event="admin_write"`; see
 * ONLINE_AND_ACCOUNTS.md §1.z. No reason text or values: those are in adminLog, not in the logs.
 */
export function adminWriteLog(admin: AdminAuth, action: string, target: string, now: number, role: AdminRole = 'owner') {
  return { severity: 'WARNING', message: `admin write: ${action} ${target}`, event: 'admin_write', action, adminUid: admin.uid, adminEmail: admin.token.email ?? '', role, target, at: now };
}

/** The allowed range of every editable economy number, for the form: `{ 'match.coinsPerWin': [7, 120], 'chests.gold.gems': [0, 12], … }`. */
export function economyBounds(): Record<string, [number, number]> {
  const d = defaultTunables();
  const out: Record<string, [number, number]> = {};
  for (const k of MATCH_FIELDS) out[`match.${k}`] = boundsOf(d.match[k]);
  for (const [tier, row] of Object.entries(d.chests)) for (const k of CHEST_FIELDS) out[`chests.${tier}.${k}`] = boundsOf(row[k]);
  for (const f of tunableFields()) out[f.path] = [f.lo, f.hi];
  return out;
}

/** The audit row for a write; callers add it to their transaction or batch. */
function auditRow(c: Ctx, action: string, target: string, reason: string, before: unknown, after: unknown) {
  c.audited = { action, target };
  return { at: c.now, adminUid: c.admin.uid, adminEmail: c.admin.token.email ?? '', role: c.role, action, target, reason, before: before ?? null, after: after ?? null };
}
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

async function findUser(c: Ctx, q: string) {
  const byEmail = q.includes('@');
  const u = await (byEmail ? c.auth.getUserByEmail(q) : c.auth.getUser(q)).catch(() => null);
  if (u) return { uid: u.uid };
  if (byEmail) return null;
  const named = await c.db.collection('profiles').where('displayName', '==', q).limit(6).get();
  if (named.size === 1) return { uid: named.docs[0]!.id };
  if (named.size > 1) return { candidates: named.docs.map((d) => ({ uid: d.id, displayName: d.get('displayName') as string })) };
  return null;
}

const trunc = (t: unknown) => (typeof t === 'string' ? `${t.slice(0, 8)}…` : '');

async function playerView(c: Ctx, uid: string) {
  const { db } = c;
  const roster = await loadRoster(db);
  const [user, eco, prof, flag, integ, ban, dev, bought, matches, social] = await Promise.all([
    c.auth.getUser(uid).catch(() => null),
    db.doc(`economy/${uid}`).get(),
    db.doc(`profiles/${uid}`).get(),
    db.doc(`flags/${uid}`).get(),
    db.doc(`integrity/${uid}`).get(),
    db.doc(`bans/${uid}`).get(),
    db.doc(`devices/${uid}`).get(),
    db.collection('purchases').where('uid', '==', uid).limit(20).get(),
    listMatches(c, uid, 30),
    db.doc(`social/${uid}`).get(),
  ]);
  const e = eco.exists ? (eco.data() as EcoSnapshot) : null;
  return {
    uid,
    bot: false,
    friendCode: (social.get('code') as string | undefined) ?? null,
    friends: Object.entries((social.get('friends') ?? {}) as Record<string, { since: number }>).map(([friend, f]) => ({ uid: friend, since: f.since, bot: roster.has(friend) })),
    auth: user && {
      email: user.email ?? null,
      displayName: user.displayName ?? null,
      providers: user.providerData.map((p) => p.providerId),
      created: user.metadata.creationTime,
      lastSignIn: user.metadata.lastSignInTime,
      disabled: user.disabled,
    },
    profile: prof.exists ? clean(prof.data()) : null,
    economy: e && {
      coins: e.coins, gems: e.gems, level: e.level, xp: e.xp, wins: e.wins, losses: e.losses, character: e.character,
      pendingWins: e.pendingWins.length, botLog: clean((e.botLog ?? []).slice(-5)), version: e.version, flag: e.flag ?? null, device: e.device ?? null,
      lastIntegrity: e.lastIntegrity ?? null,
      tour: e.eco?.tour ?? 0, archers: clean(e.eco?.archers ?? {}), gear: clean(e.eco?.gear ?? null), chests: clean(e.eco?.chests ?? []),
      totals: clean(e.eco?.totals ?? null), weekStats: clean(e.eco?.weekStats ?? null), starter: clean(e.eco?.starter ?? null), adsToday: clean(e.eco?.ads?.count ?? null),
    },
    flag: flag.exists ? clean(flag.data()) : null,
    integrity: integ.exists ? clean(integ.data()) : null,
    ban: ban.exists ? clean(ban.data()) : null,
    device: dev.exists ? clean(dev.data()) : null,
    purchases: bought.docs.map((d) => ({ id: d.id, productId: d.get('productId'), createdAt: d.get('createdAt'), voidedAt: d.get('voidedAt') ?? null, token: trunc(d.get('token')) })),
    matches,
  };
}

/**
 * A player's matches, newest first. The ordered query needs the composite index in firestore.indexes.json
 * and skips records written before createdAt existed, so those come from a plain query and are merged in.
 */
export async function listMatches(c: Ctx, uid: string, limit: number, before?: number) {
  const base = c.db.collection('matches').where('players', 'array-contains', uid);
  const ordered = (before === undefined ? base : base.where('createdAt', '<', before)).orderBy('createdAt', 'desc').limit(limit);
  const [fresh, old] = await Promise.all([ordered.get(), before === undefined ? base.limit(limit).get() : Promise.resolve(null)]);
  const seen = new Set<string>();
  return matchRows([...fresh.docs, ...(old?.docs ?? [])].filter((d) => !seen.has(d.id) && !!seen.add(d.id)), uid).slice(0, limit);
}

type StoredMatch = {
  players: string[];
  joined?: Record<string, number>;
  reports?: Record<string, { won?: boolean; scores?: unknown; conceded?: boolean; at?: number }>;
  mode?: string;
  createdAt?: number;
  endedAt?: number;
  winner?: string | null;
  reason?: string;
  payouts?: Record<string, { verdict: string; coins: number; xp: number }>;
};

export function matchRows(docs: FirebaseFirestore.QueryDocumentSnapshot[], uid?: string) {
  return docs
    .map((d) => {
      const m = d.data() as StoredMatch;
      const joined = m.joined ?? {};
      return {
        id: d.id,
        players: m.players,
        joined,
        reports: m.reports ?? {},
        mode: m.mode ?? null,
        // Records from before createdAt existed fall back to when the last player joined.
        when: m.createdAt ?? Math.max(0, ...Object.values(joined)),
        endedAt: m.endedAt ?? null,
        winner: m.winner === undefined ? null : m.winner,
        decided: m.winner !== undefined,
        reason: m.reason ?? null,
        payouts: m.payouts ?? {},
        me: uid,
      };
    })
    .sort((a, b) => b.when - a.when);
}

type Handler = (c: Ctx) => Promise<unknown>;
/** `owner: true` = the support role is refused. Everything else a support admin may do (grants stay inside the same caps). */
const ACTIONS: Record<string, { write: boolean; owner?: true; run: Handler }> = {
  whoami: { write: false, run: async (c) => ({ ok: true, uid: c.admin.uid, email: c.admin.token.email ?? '', role: c.role }) },

  'players.find': {
    write: false,
    run: async (c) => {
      const q = typeof c.data.query === 'string' ? c.data.query.trim() : '';
      if (!q || q.length > 128) return bad('Type an email, uid or exact display name');
      // A server-played account, looked up by id or exact name: read-only, with the settings players never see.
      const botSnap = (await loadRoster(c.db)).has(q) ? await c.db.doc(`bots/${q}`).get() : (await c.db.collection('bots').where('name', '==', q).limit(1).get()).docs[0];
      if (botSnap?.exists) {
        await loadBotConfig(c.db, c.now);
        const social = await c.db.doc(`social/${botSnap.id}`).get();
        const d = upgradeBotDoc(botSnap.id, botSnap.data() as BotDoc, c.now);
        return {
          ok: true,
          player: {
            uid: botSnap.id, bot: true,
            friendCode: (social.get('code') as string | undefined) ?? null,
            settings: { skill: d.skill, skillNow: effectiveSkill(d, c.now), earned: botCoinsEarned(d), nextWindows: windowsBetween(d, c.now, c.now + 3 * 86_400_000).map(([a, b]) => [a, b]), style: d.style, activeFrom: d.activeFrom, activeHours: d.activeHours, lapsed: d.lapsed, pending: clean(d.pending), joinedAt: d.joinedAt },
            profile: profileOfBot(botSnap.id, d, { now: c.now, weekRank: null }),
          },
        };
      }
      const found = await findUser(c, q);
      if (!found) return { ok: false, reason: 'No player found' };
      if ('candidates' in found) return { ok: true, candidates: found.candidates };
      return { ok: true, player: await playerView(c, found.uid) };
    },
  },

  'bots.tells': { write: false, run: (c) => botTells(c) },

  'matches.get': {
    write: false,
    run: async (c) => {
      const id = typeof c.data.id === 'string' ? c.data.id : '';
      if (!id || id.length > 128 || id.includes('/')) return bad('bad match id');
      const s = await c.db.doc(`matches/${id}`).get();
      return s.exists ? { ok: true, match: { id, ...clean(s.data()) } } : { ok: false, reason: 'No such match' };
    },
  },

  'players.list': { write: false, run: (c) => playersList(c) },
  'bans.list': { write: false, run: (c) => bansList(c) },
  'matches.list': { write: false, run: (c) => matchesList(c) },
  'purchases.list': { write: false, run: (c) => purchasesList(c) },
  'leaderboard.get': { write: false, run: (c) => leaderboardGet(c) },
  'catalog.get': { write: false, run: (c) => catalogGet(c) },

  // Counts who owns which archer, bow and arrow (a capped scan of every save); the nightly job does it too.
  'catalog.rescan': {
    write: true,
    owner: true,
    run: async (c) => {
      const reason = parseReason(c.data.reason);
      const counts = await scanCatalog(c.db, c.now);
      const batch = c.db.batch();
      batch.set(c.db.doc('stats/catalog'), counts);
      batch.set(c.db.collection('adminLog').doc(), auditRow(c, 'catalog.rescan', 'stats/catalog', reason, null, { scanned: counts.scanned, truncated: counts.truncated }));
      await batch.commit();
      return { ok: true, counts };
    },
  },

  'matches.listByPlayer': {
    write: false,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const n = typeof c.data.limit === 'number' ? Math.min(Math.max(Math.floor(c.data.limit), 1), 100) : 30;
      const before = typeof c.data.before === 'number' && Number.isFinite(c.data.before) ? c.data.before : undefined;
      return { ok: true, matches: await listMatches(c, uid, n, before) };
    },
  },

  'players.grant': {
    write: true,
    run: async (c) => {
      const g = parseGrant(c.data);
      const ref = c.db.doc(`economy/${g.uid}`);
      const quota = c.db.doc(`adminQuota/${quotaId(c.admin.uid, c.now)}`);
      return c.db.runTransaction(async (tx) => {
        // Reads first: the save and this admin's total for today (two grants at once cannot both pass the cap).
        const [s, q] = await Promise.all([tx.get(ref), tx.get(quota)]);
        if (!s.exists) return { ok: false, reason: 'This player has no economy save yet' };
        const prev = s.data() as EcoSnapshot;
        const used = (q.get(g.kind) as number | undefined) ?? 0;
        const over = dailyCapRefusal(used, g.kind, g.amount);
        if (over) return { ok: false, reason: over };
        const next = prev[g.kind] + g.amount;
        if (next < 0 && g.amount < 0) return { ok: false, reason: `Would take ${g.kind} below zero (has ${prev[g.kind]})` };
        tx.set(quota, { adminUid: c.admin.uid, [g.kind]: used + Math.abs(g.amount), at: c.now }, { merge: true });
        // The version moves like any eco write, so the player's app applies the new balance on its next call.
        tx.update(ref, { [g.kind]: next, version: prev.version + 1, updatedAt: FieldValue.serverTimestamp() });
        tx.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.grant', g.uid, g.reason, { [g.kind]: prev[g.kind] }, { [g.kind]: next }));
        return { ok: true, [g.kind]: next };
      });
    },
  },

  'players.setFlag': {
    write: true,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const reason = parseReason(c.data.reason);
      const days = c.data.days;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 90) return bad('days must be 1 to 90');
      const flag = { until: c.now + days * 86_400_000, reason: `admin: ${reason}`.slice(0, 200) };
      const ref = c.db.doc(`economy/${uid}`);
      return c.db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) return { ok: false, reason: 'This player has no economy save yet' };
        const prev = s.data() as EcoSnapshot;
        tx.update(ref, { flag, version: prev.version + 1, updatedAt: FieldValue.serverTimestamp() });
        tx.set(c.db.doc(`flags/${uid}`), { ...flag, at: c.now });
        tx.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.setFlag', uid, reason, prev.flag ?? null, flag));
        return { ok: true, flag };
      });
    },
  },

  'players.clearFlag': {
    write: true,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const reason = parseReason(c.data.reason);
      const ref = c.db.doc(`economy/${uid}`);
      return c.db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        const prev = s.exists ? (s.data() as EcoSnapshot) : null;
        if (prev) tx.update(ref, { flag: FieldValue.delete(), version: prev.version + 1, updatedAt: FieldValue.serverTimestamp() });
        tx.delete(c.db.doc(`flags/${uid}`));
        tx.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.clearFlag', uid, reason, prev?.flag ?? null, null));
        return { ok: true };
      });
    },
  },

  // Releases the one-device lock (see ONLINE_AND_ACCOUNTS.md §1.z): no device counts as replaced until the
  // next claimDevice. It does not kick the device that holds the account.
  'players.resetDevice': {
    write: true,
    owner: true,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const reason = parseReason(c.data.reason);
      const ref = c.db.doc(`economy/${uid}`);
      const devRef = c.db.doc(`devices/${uid}`);
      return c.db.runTransaction(async (tx) => {
        const [s, d] = await Promise.all([tx.get(ref), tx.get(devRef)]);
        const prev = s.exists ? (s.data() as EcoSnapshot) : null;
        if (!prev?.device && !d.exists) return { ok: false, reason: 'No device is registered for this player' };
        if (prev?.device) tx.update(ref, { device: FieldValue.delete(), version: prev.version + 1, updatedAt: FieldValue.serverTimestamp() });
        tx.delete(devRef);
        tx.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.resetDevice', uid, reason, { device: prev?.device ?? null, devicesDoc: clean(d.data() ?? null) }, null));
        return { ok: true };
      });
    },
  },

  'players.ban': {
    write: true,
    owner: true,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const reason = parseReason(c.data.reason);
      if (uid === c.admin.uid) return { ok: false, reason: 'You cannot ban yourself' };
      const ban = { reason, at: c.now, by: c.admin.uid };
      const batch = c.db.batch();
      batch.set(c.db.doc(`bans/${uid}`), ban);
      batch.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.ban', uid, reason, null, ban));
      await batch.commit();
      // Their current ID token stays valid up to an hour; revoking the refresh token ends the session at the next refresh.
      await c.auth.revokeRefreshTokens(uid).catch(() => undefined);
      return { ok: true, ban };
    },
  },

  'players.unban': {
    write: true,
    owner: true,
    run: async (c) => {
      const uid = parseUid(c.data.uid);
      const reason = parseReason(c.data.reason);
      const ref = c.db.doc(`bans/${uid}`);
      const prev = await ref.get();
      if (!prev.exists) return { ok: false, reason: 'Not banned' };
      const batch = c.db.batch();
      batch.delete(ref);
      batch.set(c.db.collection('adminLog').doc(), auditRow(c, 'players.unban', uid, reason, clean(prev.data()), null));
      await batch.commit();
      return { ok: true };
    },
  },

  'config.get': {
    write: false,
    run: async (c) => {
      const out: Record<string, unknown> = {};
      for (const doc of ['ads', 'anticheat', 'economy', 'features', 'bots', 'billing']) out[doc] = clean((await c.db.doc(`config/${doc}`).get()).data() ?? null);
      // What the server actually uses (missing or malformed values fall back to these).
      return { ok: true, raw: out, effective: { ads: adsConfig(out.ads), anticheat: readConfig(out.anticheat), economy: readTunables(out.economy), features: readFeatures(out.features), bots: readBotConfig(out.bots) }, defaults: { anticheat: DEFAULT_ANTICHEAT, economy: defaultTunables() }, economyBounds: economyBounds() };
    },
  },

  'config.set': {
    write: true,
    owner: true,
    run: async (c) => {
      const { doc, value } = parseConfigValue(c.data.doc, c.data.value);
      const reason = parseReason(c.data.reason);
      const ref = c.db.doc(`config/${doc}`);
      const prev = clean((await ref.get()).data() ?? null);
      // Going live shows real ads to every account that is not a tester: it needs a typed confirmation.
      if (doc === 'ads' && value.live === true && !adsConfig(prev).live && c.data.confirm !== ADS_GO_LIVE) {
        return bad(`Type ${ADS_GO_LIVE} to switch live ads on`);
      }
      const batch = c.db.batch();
      // `config/bots` also holds the re-key's `paused` flag: a save of the switches must not erase it.
      batch.set(ref, value, { merge: doc === 'bots' });
      batch.set(c.db.collection('adminLog').doc(), auditRow(c, 'config.set', `config/${doc}`, reason, prev, value));
      await batch.commit();
      return { ok: true, value };
    },
  },

  'stats.range': {
    write: false,
    run: async (c) => {
      const n = typeof c.data.days === 'number' ? Math.min(Math.max(Math.floor(c.data.days), 1), 90) : 30;
      const s = await c.db.collection('stats').orderBy('day', 'desc').limit(n).get();
      // Oldest first, so a table reads left to right and a sparkline needs no reversing.
      return { ok: true, days: s.docs.map((d) => clean(d.data()) as DayStats).reverse() };
    },
  },

  // Fills in one past day by hand (the nightly job only does yesterday); audited like every write.
  'stats.rollup': {
    write: true,
    owner: true,
    run: async (c) => {
      const day = c.data.day;
      if (!isDayKey(day) || Date.parse(`${day}T00:00:00Z`) >= c.now) return bad('day must be a past date, yyyy-mm-dd');
      const reason = parseReason(c.data.reason);
      const ref = c.db.doc(`stats/${day}`);
      const prev = clean((await ref.get()).data() ?? null);
      const stats = await rollupDay(c.db, c.auth, day, c.now);
      const batch = c.db.batch();
      batch.set(ref, stats);
      batch.set(c.db.collection('adminLog').doc(), auditRow(c, 'stats.rollup', `stats/${day}`, reason, prev, stats));
      await batch.commit();
      return { ok: true, stats };
    },
  },

  'audit.list': {
    write: false,
    run: async (c) => {
      const n = typeof c.data.limit === 'number' ? Math.min(Math.max(Math.floor(c.data.limit), 1), 100) : 50;
      const s = await c.db.collection('adminLog').orderBy('at', 'desc').limit(n).get();
      return { ok: true, rows: s.docs.map((d) => ({ id: d.id, ...clean(d.data()) })) };
    },
  },
};

export async function adminCall(request: { auth?: AdminAuth; data?: unknown }, db: Firestore, auth: Auth, now = Date.now()) {
  const data = obj(request.data);
  const name = typeof data.action === 'string' ? data.action : '';
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!action) {
    // Check who is asking before saying whether an action exists.
    assertAdmin(request.auth, false, now);
    throw new HttpsError('invalid-argument', 'unknown action');
  }
  const admin = assertAdmin(request.auth, action.write, now, action.owner ? 'owner' : 'support');
  const ctx: Ctx = { db, auth, admin, role: admin.role, now, data: obj(data.args) };
  // Server-played accounts have nothing to change from here (no economy, no ban, no device).
  if (action.write && typeof ctx.data.uid === 'string' && (await loadRoster(db)).has(ctx.data.uid)) {
    throw new HttpsError('failed-precondition', 'Bots have no account to change');
  }
  const out = await action.run(ctx);
  // Only a write that was applied: a refusal (`ok: false`) changed nothing.
  if (action.write && ctx.audited && (out as { ok?: boolean } | null)?.ok !== false) {
    console.warn(JSON.stringify(adminWriteLog(admin, ctx.audited.action, ctx.audited.target, now, ctx.role)));
  }
  return out;
}
