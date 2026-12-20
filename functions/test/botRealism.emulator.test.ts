import { beforeAll, describe, expect, it } from 'vitest';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { BotDoc, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { DEFAULT_BOT_CONFIG, LEGACY_BOT_CONFIG } from '../../phaser-game/src/economy/botConfig';
import { botRequestDue } from '../../phaser-game/src/economy/botFriends';
import { joinHour, joinsOnDay } from '../../phaser-game/src/economy/botGrowth';
import { botActive, HOUR_MS, Slot } from '../../phaser-game/src/economy/botLife';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { weekKey } from '../../phaser-game/src/economy/league';
import { mulberry32 } from '../../phaser-game/src/economy/hash';
import { freshSocial } from '../../phaser-game/src/economy/social';
import { botTells } from '../src/adminViews';
import { ensureBotCodes, ensureBots, runBotsTick } from '../src/botRoster';
import { PLAN_DOC, PlanDoc, resetPlanCache } from '../src/botPlan';
import { deliverBotRequests, queueBotRequests } from '../src/botRequests';
import { loadBotConfig, loadRoster, resetBotConfigCache, resetRosterCache, ROSTER_DOC } from '../src/roster';

// The bot realism work against the emulators (docs/superpowers/plans/2026-12-20-bot-realism-plan.md): the hourly plan and its
// resolution, the config/bots switches, roster growth and bot-sent friend requests. A database of its own, because these
// tests flip the switches and the roster, which the other files running in parallel must not see.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const db = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'realism-test'), 'realism-test-db');

const setConfig = async (c: Record<string, boolean>) => {
  await db.doc('config/bots').set(c);
  resetBotConfigCache();
  await loadBotConfig(db); // hands the switches to the pure bot code in this process, as the server does at the start of a request
};
const readBots = async (): Promise<Record<string, BotDoc>> => {
  const ids = (await loadRoster(db, 0)).ids;
  return Object.fromEntries((await db.getAll(...ids.map((id) => db.doc(`bots/${id}`)))).map((s) => [s.id, upgradeBotDoc(s.id, s.data() as BotDoc, Date.now())]));
};
const plan = async () => (await db.doc(PLAN_DOC).get()).data() as PlanDoc;
const wipe = async () => {
  for (const col of ['bots', 'social', 'codes', 'botRequests', 'config']) for (const d of await db.collection(col).listDocuments()) await d.delete();
  resetRosterCache();
  resetBotConfigCache();
  resetPlanCache();
};

/** The start of the UTC hour (on a fresh day) in which most of the roster is in a play window. */
async function busyHour(): Promise<number> {
  const bots = Object.values(await readBots());
  let best = 0;
  let bestN = -1;
  const day0 = Math.floor(Date.UTC(2027, 2, 8) / DAY_MS) * DAY_MS;
  for (let h = 0; h < 24 * 3; h++) {
    const t = day0 + h * HOUR_MS;
    const n = bots.filter((d) => !d.lapsed && botActive(d, t + 30 * 60_000)).length;
    if (n > bestN) [best, bestN] = [t, n];
  }
  return best;
}

beforeAll(async () => {
  await wipe();
  await setConfig(DEFAULT_BOT_CONFIG as unknown as Record<string, boolean>);
  await ensureBots(db, Date.UTC(2027, 2, 1));
  await ensureBotCodes(db, mulberry32(3));
});

describe('the hourly job keeps a plan and records it an hour later', () => {
  it('writes the hour\'s plan, records nothing yet, and does not repeat itself', async () => {
    const H = await busyHour();
    const before = await readBots();
    await runBotsTick(db, H + 5 * 60_000, mulberry32(1));
    const p = await plan();
    expect(p.hour).toBe(H);
    expect(p.resolved).toBe(false);
    expect(p.slots.length).toBeGreaterThan(0);
    const mid = await readBots();
    const games = (b: Record<string, BotDoc>) => Object.values(b).reduce((a, d) => a + d.wins + d.losses, 0);
    expect(games(mid)).toBe(games(before)); // nothing is recorded until the matches are over
    await runBotsTick(db, H + 20 * 60_000, mulberry32(2)); // a re-run of the same hour
    expect((await plan()).slots).toEqual(p.slots);
  });

  it('the next hour records exactly the planned matches on both bots, once', async () => {
    const H = await busyHour();
    const p = await plan();
    const before = await readBots();
    await runBotsTick(db, H + HOUR_MS + 3 * 60_000, mulberry32(3));
    const after = await readBots();
    const gain = (k: 'wins' | 'losses') => Object.keys(after).reduce((a, id) => a + after[id]![k] - before[id]![k], 0);
    expect(gain('wins')).toBe(p.slots.length);
    expect(gain('losses')).toBe(p.slots.length);
    for (const s of p.slots as Slot[]) {
      const rec = after[s.a]!.recent.find((m) => m.at === s.end && m.opponent === after[s.b]!.name);
      expect(rec?.scores).toEqual([s.sa, s.sb]);
    }
    expect((await plan()).hour).toBe(H + HOUR_MS);
    // Running that hour again must not record the matches a second time.
    await runBotsTick(db, H + HOUR_MS + 30 * 60_000, mulberry32(4));
    const again = await readBots();
    expect(Object.values(again).reduce((a, d) => a + d.wins, 0)).toBe(Object.values(after).reduce((a, d) => a + d.wins, 0));
  });

  it('a week of ticks never puts a bot in two matches at once or shows a bot outside its window', async () => {
    const H = await busyHour();
    for (let k = 2; k < 30; k++) {
      await runBotsTick(db, H + k * HOUR_MS + 2 * 60_000, mulberry32(10 + k));
      const p = await plan();
      const bots = await readBots();
      for (const s of p.slots) {
        expect(botActive(bots[s.a]!, s.start)).toBe(true);
        expect(botActive(bots[s.b]!, s.start)).toBe(true);
      }
    }
    const bots = await readBots();
    for (const d of Object.values(bots).filter((x) => !x.lapsed)) expect(d.archerWeek).toBe(weekKey(H + 29 * HOUR_MS));
  });

  it('with presenceMatch off the job plays at once like before and keeps no plan', async () => {
    await setConfig({ ...LEGACY_BOT_CONFIG });
    await db.doc(PLAN_DOC).delete();
    const H = await busyHour();
    const before = await readBots();
    await runBotsTick(db, H + 40 * HOUR_MS + 5 * 60_000, mulberry32(77));
    expect((await db.doc(PLAN_DOC).get()).exists).toBe(false);
    const after = await readBots();
    const gain = (k: 'wins' | 'losses') => Object.keys(after).reduce((a, id) => a + after[id]![k] - before[id]![k], 0);
    expect(gain('wins')).toBe(gain('losses'));
    await setConfig(DEFAULT_BOT_CONFIG as unknown as Record<string, boolean>);
  });
});

describe('skill across the whole scale', () => {
  it('the first tick gives every bot its place on the scale once, keeping matches played; a second tick leaves it alone', async () => {
    const all = Object.values(await readBots());
    expect(all.every((d) => d.skillV === 2)).toBe(true); // the ticks above already ran it
    const skills = all.map((d) => d.skill);
    expect(Math.min(...skills)).toBeLessThan(0.3);
    expect(Math.max(...skills)).toBeGreaterThan(0.7);
    const H = await busyHour();
    const before = await readBots();
    await runBotsTick(db, H + 300 * HOUR_MS, mulberry32(42));
    const after = await readBots();
    for (const id of Object.keys(before)) expect(after[id]!.skill).toBe(before[id]!.skill);
  });
});

describe('roster growth (config/bots rosterGrowth)', () => {
  const joinTime = () => {
    for (let d = Math.floor(Date.UTC(2027, 3, 1) / DAY_MS); ; d++) if (joinsOnDay(d)) return d * DAY_MS + joinHour(d) * HOUR_MS + 10 * 60_000;
  };

  it('is off by default: no account joins however long it runs', async () => {
    const n = (await loadRoster(db, 0)).ids.length;
    for (let d = 0; d < 12; d++) await runBotsTick(db, Date.UTC(2027, 4, 1) + d * DAY_MS + 7 * HOUR_MS, mulberry32(d));
    resetRosterCache();
    expect((await loadRoster(db, 0)).ids.length).toBe(n);
  });

  it('when on, one new account joins on its day: a bot doc, a roster entry, a code next hour, and never two in a day', async () => {
    await setConfig({ ...DEFAULT_BOT_CONFIG, rosterGrowth: true });
    const t = joinTime();
    const n = (await loadRoster(db, 0)).ids.length;
    await runBotsTick(db, t, mulberry32(5));
    resetRosterCache();
    const ids = (await loadRoster(db, 0)).ids;
    expect(ids.length).toBe(n + 1);
    const id = ids[ids.length - 1]!;
    expect(id).toMatch(/^[A-Za-z0-9]{28}$/);
    const doc = (await db.doc(`bots/${id}`).get()).data() as BotDoc;
    expect(doc.joinedAt).toBe(t);
    expect(doc.level).toBeLessThanOrEqual(3);
    expect(new Set(Object.values(await readBots()).map((d) => d.name)).size).toBe(ids.length);
    await runBotsTick(db, t + 20 * 60_000, mulberry32(6)); // the same hour again
    resetRosterCache();
    expect((await loadRoster(db, 0)).ids.length).toBe(n + 1);
    await runBotsTick(db, t + HOUR_MS, mulberry32(7)); // the next hour gives it a friend code
    const code = (await db.doc(`social/${id}`).get()).get('code') as string;
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect((await db.doc(`codes/${code}`).get()).get('uid')).toBe(id);
    expect((await db.doc(ROSTER_DOC).get()).get('lastJoinDay')).toBe(Math.floor(t / DAY_MS));
    await setConfig(DEFAULT_BOT_CONFIG as unknown as Record<string, boolean>);
  });
});

describe('bot friend requests (config/bots friendRequests)', () => {
  const NOW = Date.UTC(2027, 5, 1, 12);
  let uid = '';
  let pick: { botId: string; doc: BotDoc; due: number }[] = [];

  beforeAll(async () => {
    const bots = await readBots();
    uid = 'rq-human-1';
    await db.doc(`social/${uid}`).set(freshSocial('RQHUMAN1'));
    // Bots that would ask this player, and when.
    pick = Object.entries(bots).flatMap(([botId, doc]) => {
      const due = botRequestDue(doc.traitSeed ?? botId, doc, uid, NOW, { won: true, margin: 2 });
      return due === null ? [] : [{ botId, doc, due }];
    });
  });

  it('nothing is queued while the switch is off', async () => {
    expect(pick.length).toBeGreaterThan(1);
    await setConfig({ ...DEFAULT_BOT_CONFIG, friendRequests: false });
    const { botId, doc } = pick[0]!;
    expect(await queueBotRequests(db, uid, [{ botId, doc, humanWon: true, margin: 2 }], NOW)).toBe(0);
    expect((await db.collection('botRequests').get()).size).toBe(0);
    expect(await deliverBotRequests(db, NOW + 3 * DAY_MS, mulberry32(1))).toBe(0);
  });

  it('queues one request per bot and player, ever, and sends it inside the bot\'s window as a normal friend request', async () => {
    await setConfig({ ...DEFAULT_BOT_CONFIG, friendRequests: true });
    const a = pick[0]!;
    expect(await queueBotRequests(db, uid, [{ botId: a.botId, doc: a.doc, humanWon: true, margin: 2 }], NOW)).toBe(1);
    expect(await queueBotRequests(db, uid, [{ botId: a.botId, doc: a.doc, humanWon: true, margin: 2 }], NOW + 1000)).toBe(0);
    const q = (await db.doc(`botRequests/${a.botId}__${uid}`).get()).data()!;
    expect(q).toMatchObject({ bot: a.botId, uid, status: 'queued' });
    expect(q.due).toBe(a.due);
    expect(await deliverBotRequests(db, NOW + 60_000, mulberry32(1))).toBe(0); // not due yet
    expect(await deliverBotRequests(db, a.due, mulberry32(1))).toBe(1);
    const human = (await db.doc(`social/${uid}`).get()).data()!;
    expect(human.requestsIn[a.botId]).toBeDefined();
    expect(human.botRequestDay).toBe(Math.floor(a.due / DAY_MS));
    expect(((await db.doc(`social/${a.botId}`).get()).get('requestsOut') ?? {})[uid]).toBeDefined();
    expect((await db.doc(`botRequests/${a.botId}__${uid}`).get()).get('status')).toBe('sent');
    expect(await deliverBotRequests(db, a.due + 1000, mulberry32(1))).toBe(0); // never twice
  });

  it('a second bot cannot ask the same player the same day; it waits for the next one', async () => {
    const b = pick.find((x) => x.botId !== pick[0]!.botId)!;
    await queueBotRequests(db, uid, [{ botId: b.botId, doc: b.doc, humanWon: true, margin: 2 }], NOW);
    const day = Math.floor(pick[0]!.due / DAY_MS);
    // Deliver while the first bot's day is still on (the bot's own window need not be on; it is first put into one).
    const at = Math.max(b.due, day * DAY_MS + 1000);
    const sentBefore = Object.keys((await db.doc(`social/${uid}`).get()).get('requestsIn')).length;
    await deliverBotRequests(db, at, mulberry32(2));
    const after = (await db.doc(`social/${uid}`).get()).data()!;
    if (Math.floor(at / DAY_MS) === day) {
      expect(Object.keys(after.requestsIn).length).toBe(sentBefore);
      const q = (await db.doc(`botRequests/${b.botId}__${uid}`).get()).data()!;
      expect(q.status).toBe('queued');
      expect(q.due).toBeGreaterThanOrEqual((day + 1) * DAY_MS);
    }
  });

  it('a declined request is never repeated', async () => {
    const a = pick[0]!;
    await db.doc(`social/${uid}`).update({ requestsIn: {}, botRequestDay: 0 }); // the player declined
    expect(await queueBotRequests(db, uid, [{ botId: a.botId, doc: a.doc, humanWon: true, margin: 2 }], NOW + 10 * DAY_MS)).toBe(0);
    expect(await deliverBotRequests(db, NOW + 11 * DAY_MS, mulberry32(3))).toBeLessThanOrEqual(1); // another bot's, if any; never this one
    expect(((await db.doc(`social/${uid}`).get()).get('requestsIn') ?? {})[a.botId]).toBeUndefined();
    await setConfig(DEFAULT_BOT_CONFIG as unknown as Record<string, boolean>);
  });
});

describe('what the admin sees', () => {
  it('the bot figures come back as counts for the whole roster', async () => {
    const H = await busyHour();
    await runBotsTick(db, H + 100 * HOUR_MS, mulberry32(9));
    const t = await botTells({ db, data: {}, now: H + 100 * HOUR_MS + 5 * 60_000 });
    expect(t.ok).toBe(true);
    expect(t.roster.total).toBeGreaterThanOrEqual(60);
    expect(t.hours).toHaveLength(24);
    expect(t.hours.some((x) => x.playing > 0)).toBe(true);
    expect(Math.max(...t.hours.map((x) => x.playing))).toBeLessThanOrEqual(t.roster.total);
    expect(t.switches.friendRequests).toBe(false);
    // This database has no players: its board is all bots, which is exactly what the alert is for.
    expect(t.board.alert).toBe(t.board.topN >= 10);
    expect(t.earned.total).toBeGreaterThan(0);
    expect(JSON.stringify(t)).not.toMatch(/rq-human/); // counts only: no player ids
  });
});
