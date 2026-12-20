import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { adminWriteLog, roleOf, ADS_GO_LIVE, AdminAuth, adminCall, assertAdmin, DAILY_GRANT_CAP, dailyCapRefusal, FRESH_MS, MAX_GRANT, quotaId, parseConfigValue, parseGrant, parseReason } from '../src/admin';
import { photonAuthResult } from '../src/photonAuth';
import { Timestamp } from 'firebase-admin/firestore';
import { gameRow, PLAYER_SORTS } from '../src/adminViews';
import { dayKey, dayStart, isDayKey, previousDay } from '../src/stats';
import { matchFromStore, matchToStore } from '../src/matchStore';

const NOW = 1_800_000_000_000;
const sec = (ms: number) => Math.floor(ms / 1000);
const admin = (over: Partial<AdminAuth['token']> = {}): AdminAuth => ({
  uid: 'a1',
  token: { admin: true, auth_time: sec(NOW - 60_000), email: 'o@example.com', firebase: { sign_in_provider: 'google.com' }, ...over },
});
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return 'none';
};

describe('admin gate', () => {
  it('lets a fresh Google admin through for reads and writes', () => {
    expect(assertAdmin(admin(), false, NOW).uid).toBe('a1');
    expect(assertAdmin(admin(), true, NOW).uid).toBe('a1');
  });

  it('refuses anonymous callers, non-admins, claim values other than true, and non-Google sign-ins', () => {
    expect(code(() => assertAdmin(undefined, false, NOW))).toBe('unauthenticated');
    expect(code(() => assertAdmin(admin({ admin: undefined }), false, NOW))).toBe('permission-denied');
    expect(code(() => assertAdmin(admin({ admin: 'true' }), false, NOW))).toBe('permission-denied');
    expect(code(() => assertAdmin(admin({ firebase: { sign_in_provider: 'anonymous' } }), false, NOW))).toBe('permission-denied');
  });

  it('needs a recent sign-in for writes only', () => {
    const old = admin({ auth_time: sec(NOW - FRESH_MS - 5_000) });
    expect(assertAdmin(old, false, NOW).uid).toBe('a1');
    expect(code(() => assertAdmin(old, true, NOW))).toBe('failed-precondition');
    expect(code(() => assertAdmin(admin({ auth_time: undefined }), true, NOW))).toBe('failed-precondition');
  });

  it('checks who is asking before it says whether an action exists', async () => {
    const dead = {} as never;
    await expect(adminCall({ auth: undefined, data: { action: 'nope' } }, dead, dead, NOW)).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(adminCall({ auth: admin({ admin: false }), data: { action: 'nope' } }, dead, dead, NOW)).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(adminCall({ auth: admin(), data: { action: 'nope' } }, dead, dead, NOW)).rejects.toMatchObject({ code: 'invalid-argument' });
    // Inherited object keys are not actions.
    await expect(adminCall({ auth: admin(), data: { action: 'constructor' } }, dead, dead, NOW)).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});

describe('admin input parsing', () => {
  it('a reason is required', () => {
    expect(parseReason('  support ticket 12 ')).toBe('support ticket 12');
    for (const r of [undefined, '', 'no', '   ', 'x'.repeat(201), 5]) expect(code(() => parseReason(r))).toBe('invalid-argument');
  });

  it('grants are whole, non-zero, capped per action', () => {
    expect(parseGrant({ uid: 'u', kind: 'coins', amount: 500, reason: 'lost save' })).toMatchObject({ kind: 'coins', amount: 500 });
    expect(parseGrant({ uid: 'u', kind: 'gems', amount: -3, reason: 'refund abuse' }).amount).toBe(-3);
    const ok = { uid: 'u', kind: 'coins', reason: 'because' };
    for (const amount of [0, 1.5, MAX_GRANT.coins + 1, -MAX_GRANT.coins - 1, '10', NaN]) {
      expect(code(() => parseGrant({ ...ok, amount }))).toBe('invalid-argument');
    }
    expect(code(() => parseGrant({ uid: 'u', kind: 'gems', amount: MAX_GRANT.gems + 1, reason: 'because' }))).toBe('invalid-argument');
    expect(code(() => parseGrant({ ...ok, kind: 'xp', amount: 5 }))).toBe('invalid-argument');
    expect(code(() => parseGrant({ ...ok, uid: 'a/b', amount: 5 }))).toBe('invalid-argument');
  });

  it('ads config is strict: right types, known fields, deduplicated tester lists', () => {
    const v = parseConfigValue('ads', { live: false, testUids: ['a', 'a', ' b '], testDevices: [] });
    expect(v).toEqual({ doc: 'ads', value: { live: false, testUids: ['a', 'b'], testDevices: [] } });
    expect(code(() => parseConfigValue('ads', { live: 'true', testUids: [], testDevices: [] }))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('ads', { live: true, testUids: [''], testDevices: [] }))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('ads', { live: true, testUids: [], testDevices: [], extra: 1 }))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('ads', { live: true, testUids: Array(201).fill('x'), testDevices: [] }))).toBe('invalid-argument');
  });

  it('features config is eight strict on/off switches', () => {
    const all = { sitPractice: true, sitBot: false, sitOnline: true, sitFriend: false, spinWin: true, targetSmash: false, challenges: true, online: false };
    expect(parseConfigValue('features', all)).toEqual({ doc: 'features', value: all });
    expect(code(() => parseConfigValue('features', { ...all, sitBot: 'yes' }))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('features', { ...all, online: 1 }))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('features', { sit: true }))).toBe('invalid-argument'); // the old single switch is no longer accepted
    expect(code(() => parseConfigValue('features', {}))).toBe('invalid-argument');
    expect(code(() => parseConfigValue('features', { ...all, duck: true }))).toBe('invalid-argument');
    const { spinWin: _gone, ...missing } = all;
    expect(code(() => parseConfigValue('features', missing))).toBe('invalid-argument');
  });

  it('anticheat config is strict, and only known docs can be set', () => {
    expect(parseConfigValue('anticheat', { integrity: 'enforce', detect: 'log', pairLimit: 5 }).value).toEqual({ integrity: 'enforce', detect: 'log', pairLimit: 5 });
    for (const value of [
      { integrity: 'on', detect: 'log', pairLimit: 3 },
      { integrity: 'off', detect: 'off', pairLimit: 3 },
      { integrity: 'off', detect: 'log', pairLimit: 0 },
      { integrity: 'off', detect: 'log', pairLimit: 2.5 },
      { integrity: 'off', detect: 'log' },
    ]) {
      expect(code(() => parseConfigValue('anticheat', value))).toBe('invalid-argument');
    }
    for (const doc of ['billing', 'economy', '../x', undefined]) expect(code(() => parseConfigValue(doc, {}))).toBe('invalid-argument');
    expect(ADS_GO_LIVE).toBe('GO LIVE');
  });
});

describe('photonAuth with bans', () => {
  const verify = async () => ({ uid: 'u1' });
  it('refuses a banned account, and refuses when the ban lookup fails', async () => {
    expect(await photonAuthResult({ token: 't', secret: 's' }, 's', verify, async (u) => u === 'u1')).toMatchObject({ ResultCode: 2 });
    expect(
      await photonAuthResult({ token: 't', secret: 's' }, 's', verify, async () => {
        throw new Error('firestore down');
      }),
    ).toMatchObject({ ResultCode: 2 });
  });
  it('admits an account that is not banned', async () => {
    expect(await photonAuthResult({ token: 't', secret: 's' }, 's', verify, async () => false)).toEqual({ ResultCode: 1, UserId: 'u1' });
  });
});

describe('match records at the Firestore boundary', () => {
  it('expireAt is a Timestamp in storage (so a TTL policy can delete it) and plain ms in the referee', () => {
    const doc = { players: ['A', 'B'] as [string, string], joined: { A: 1 }, reports: {}, createdAt: 1, expireAt: 90_000 };
    const stored = matchToStore(doc);
    expect(stored.expireAt).toBeInstanceOf(Timestamp);
    expect(matchFromStore(stored)).toEqual(doc);
  });

  it('old records without expireAt pass through unchanged', () => {
    const old = { players: ['A', 'B'], joined: { A: 1 }, reports: {} };
    expect(matchFromStore(old)).toEqual(old);
    expect(matchToStore(old as never)).toEqual(old);
  });
});

describe('stats days', () => {
  it('days are UTC yyyy-mm-dd, and the rollup covers the last complete one', () => {
    expect(dayKey(Date.parse('2026-12-13T23:59:59Z'))).toBe('2026-12-13');
    expect(previousDay(Date.parse('2026-12-13T00:20:00Z'))).toBe('2026-12-12');
    expect(previousDay(Date.parse('2027-01-01T00:20:00Z'))).toBe('2026-12-31');
    expect(dayStart('2026-12-13')).toBe(Date.parse('2026-12-13T00:00:00Z'));
  });
  it('only real calendar days are accepted', () => {
    for (const ok of ['2026-12-13', '2024-02-29']) expect(isDayKey(ok)).toBe(true);
    for (const bad of ['2026-13-01', '2026-02-30', '2026-1-1', '', '../x', 20261213, undefined]) expect(isDayKey(bad)).toBe(false);
  });
});

describe('daily grant cap', () => {
  it('counts gives and takes alike and refuses what would pass the cap, naming what is left', () => {
    expect(dailyCapRefusal(0, 'coins', MAX_GRANT.coins)).toBeNull();
    expect(dailyCapRefusal(DAILY_GRANT_CAP.coins - 10, 'coins', 10)).toBeNull();
    expect(dailyCapRefusal(DAILY_GRANT_CAP.coins - 10, 'coins', -11)).toMatch(/Daily limit.*10 left/);
    expect(dailyCapRefusal(DAILY_GRANT_CAP.gems, 'gems', 1)).toMatch(/0 left/);
    // Coins and gems have their own caps.
    expect(dailyCapRefusal(0, 'gems', DAILY_GRANT_CAP.gems)).toBeNull();
    expect(dailyCapRefusal(0, 'gems', DAILY_GRANT_CAP.gems + 1)).not.toBeNull();
  });
  it('the cap is bigger than one action and the quota is per admin per UTC day', () => {
    expect(DAILY_GRANT_CAP.coins).toBeGreaterThan(MAX_GRANT.coins);
    expect(DAILY_GRANT_CAP.gems).toBeGreaterThan(MAX_GRANT.gems);
    expect(quotaId('a1', Date.parse('2026-12-13T23:59:00Z'))).toBe('a1_2026-12-13');
    expect(quotaId('a1', Date.parse('2026-12-14T00:00:00Z'))).not.toBe(quotaId('a1', Date.parse('2026-12-13T23:59:00Z')));
    expect(quotaId('a2', 0)).not.toBe(quotaId('a1', 0));
  });
});

describe('admin write alerts', () => {
  const batch = () => ({ set() {}, delete() {}, commit: async () => undefined });
  const fakeDb = (banned: boolean) =>
    ({
      doc: () => ({ get: async () => ({ exists: banned, data: () => ({ reason: 'r', at: 1, by: 'x' }), get: () => undefined }), create: async () => undefined }),
      collection: () => ({ doc: () => ({}) }),
      batch,
    }) as never;
  const fakeAuth = { revokeRefreshTokens: async () => undefined } as never;

  it('every applied write logs one structured line with the action, admin and target, and no reason text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await adminCall({ auth: admin(), data: { action: 'players.ban', args: { uid: 'victim', reason: 'secret reason text' } } }, fakeDb(false), fakeAuth, NOW);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = JSON.parse(warn.mock.calls[0]![0] as string);
    expect(line).toMatchObject({ event: 'admin_write', severity: 'WARNING', action: 'players.ban', adminUid: 'a1', adminEmail: 'o@example.com', target: 'victim', at: NOW });
    expect(JSON.stringify(line)).not.toContain('secret reason');
    warn.mockRestore();
  });

  it('reads and refused writes log nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await adminCall({ auth: admin(), data: { action: 'whoami' } }, fakeDb(false), fakeAuth, NOW);
    // unban of someone who is not banned: refused, nothing changed
    const r = await adminCall({ auth: admin(), data: { action: 'players.unban', args: { uid: 'v', reason: 'oops' } } }, fakeDb(false), fakeAuth, NOW);
    expect(r).toMatchObject({ ok: false });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('the line shape is stable (the log-based alert filters on event)', () => {
    expect(adminWriteLog(admin(), 'config.set', 'config/ads', NOW).event).toBe('admin_write');
  });
});

describe('admin roles', () => {
  const support = (over: Partial<AdminAuth['token']> = {}) => admin({ admin: undefined, adminRole: 'support', ...over });

  it('roleOf: admin:true alone is the owner, adminRole support is support and wins, nothing else is a role', () => {
    expect(roleOf(admin().token)).toBe('owner');
    expect(roleOf(support().token)).toBe('support');
    expect(roleOf(admin({ adminRole: 'support' }).token)).toBe('support'); // an explicit downgrade is never ignored
    expect(roleOf(admin({ adminRole: 'owner' }).token)).toBe('owner'); // only admin:true makes an owner
    expect(roleOf(admin({ admin: undefined }).token)).toBeNull();
    expect(roleOf(admin({ admin: 'true' }).token)).toBeNull();
    expect(roleOf(admin({ admin: undefined, adminRole: 'root' }).token)).toBeNull();
  });

  it('support passes the gate (Google, fresh for writes) but not an owner-only check', () => {
    expect(assertAdmin(support(), true, NOW).role).toBe('support');
    expect(assertAdmin(admin(), true, NOW, 'owner').role).toBe('owner');
    expect(code(() => assertAdmin(support(), true, NOW, 'owner'))).toBe('permission-denied');
    expect(code(() => assertAdmin(support({ firebase: { sign_in_provider: 'anonymous' } }), false, NOW))).toBe('permission-denied');
    expect(code(() => assertAdmin(support({ auth_time: undefined }), true, NOW))).toBe('failed-precondition');
  });

  it('the server refuses support the owner actions before touching any data', async () => {
    const dead = {} as never; // any database access would throw a TypeError, not permission-denied
    for (const action of ['players.ban', 'players.unban', 'config.set', 'players.resetDevice', 'stats.rollup', 'catalog.rescan']) {
      await expect(adminCall({ auth: support(), data: { action, args: { uid: 'v', reason: 'try it', doc: 'ads', value: {} } } }, dead, dead, NOW)).rejects.toMatchObject({ code: 'permission-denied' });
    }
    // The same call from the owner gets past the gate (and then fails on the dead stub).
    await expect(adminCall({ auth: admin(), data: { action: 'players.ban', args: { uid: 'v', reason: 'try it' } } }, dead, dead, NOW)).rejects.not.toMatchObject({ code: 'permission-denied' });
  });

  it('support keeps read, grant and flag actions; whoami says which role', async () => {
    const dead = {} as never;
    await expect(adminCall({ auth: support(), data: { action: 'whoami' } }, dead, dead, NOW)).resolves.toMatchObject({ ok: true, role: 'support' });
    await expect(adminCall({ auth: admin(), data: { action: 'whoami' } }, dead, dead, NOW)).resolves.toMatchObject({ role: 'owner' });
    for (const action of ['players.grant', 'players.setFlag', 'players.clearFlag', 'players.find', 'config.get', 'audit.list', 'stats.range', 'players.list', 'bans.list', 'matches.list', 'purchases.list', 'leaderboard.get', 'catalog.get']) {
      // Not refused for role: it reaches the handler, which fails on the dead stub or on its own validation.
      await expect(adminCall({ auth: support(), data: { action, args: {} } }, dead, dead, NOW)).rejects.not.toMatchObject({ code: 'permission-denied' });
    }
  });
});

describe('admin list views', () => {
  it('a game row falls back to the last join time and tells decided from unrecorded', () => {
    const old = gameRow('m1', { players: ['A', 'B'], joined: { A: 5, B: 9 } });
    expect(old).toMatchObject({ when: 9, mode: null, decided: false, winner: null, reason: null, endedAt: null });
    const done = gameRow('m2', { players: ['A', 'B'], joined: {}, createdAt: 7, endedAt: 8, winner: 'A', reason: 'score', mode: 'online' });
    expect(done).toMatchObject({ when: 7, decided: true, winner: 'A' });
    // A disputed result is decided, with no winner.
    expect(gameRow('m3', { players: ['A', 'B'], winner: null })).toMatchObject({ decided: true, winner: null });
  });

  it('only known fields can be sorted on', () => {
    expect(Object.values(PLAYER_SORTS)).toEqual(['updatedAt', 'coins', 'gems', 'level', 'wins', 'flag.until']);
    expect(Object.hasOwn(PLAYER_SORTS, 'password')).toBe(false);
  });
});
