import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { Bot, skillCapFor, SKILL_SPREAD, botCollection, rebalanceSkill, spreadSkill, botCoinsEarned, botPresence, makeBot, pickBot, recordBotMatch, resolvePlan, tickRoster, weeklyArcherChange, BotDoc } from './bots';
import { botConfig, DEFAULT_BOT_CONFIG, LEGACY_BOT_CONFIG, readBotConfig, setBotConfig } from './botConfig';
import { botRequestDue } from './botFriends';
import { joinsOnDay, lapsesNow, makeGrownBot, newBotName, renamesNow } from './botGrowth';
import {
  ABANDON_SHARE, botActive, dayOpensAt, effectiveSkill, HOUR_MS, loserPoints, LOSER_POINTS_WEIGHTS, nextWindowStart, offsetMs, planHour, skillOnTheWire, slotOf, weekFactor, windowEnd, windowsBetween,
} from './botLife';
import { DAY_MS } from './economy';
import { profileOfBot } from './profileBuild';
import { weekKey } from './league';

const T = DAY_MS * 20_000 + 3_600_000;
const before = botConfig();
beforeAll(() => setBotConfig(DEFAULT_BOT_CONFIG));
afterAll(() => setBotConfig(before));

const roster = (): Bot[] => Array.from({ length: 60 }, (_, n) => {
  const b = makeBot(n, T);
  return { id: `bot${n}`, doc: { ...b.doc, lapsed: false } };
});
const rosterWith = (patch: Partial<BotDoc>) => roster().map((b) => ({ ...b, doc: { ...b.doc, ...patch } }));

describe('config/bots', () => {
  it('invisible fixes are on and new-to-players behaviour is off when nothing is set', () => {
    const c = readBotConfig(undefined);
    expect(c).toEqual(DEFAULT_BOT_CONFIG);
    expect(c.friendRequests).toBe(false);
    expect(c.rosterGrowth).toBe(false);
    expect(c.presenceMatch && c.schedule && c.drift && c.scores && c.rhythm && c.archers).toBe(true);
  });
  it('only an exact true turns a new behaviour on, and only an exact false turns a fix off', () => {
    expect(readBotConfig({ friendRequests: 'yes', rosterGrowth: 1, schedule: 'no', drift: 0 })).toEqual(DEFAULT_BOT_CONFIG);
    const c = readBotConfig({ friendRequests: true, schedule: false, paused: true });
    expect(c.friendRequests).toBe(true);
    expect(c.schedule).toBe(false);
    expect(Object.keys(c)).not.toContain('paused');
  });
});

describe('local-time schedules', () => {
  const regular = (country: string) => ({ ...roster().find((b) => b.doc.style === 'regular')!.doc, country });

  it('plays in the evening of its own country, on any day, for 8 weeks', () => {
    for (const country of ['BD', 'IN', 'GB', 'US', 'MY']) {
      const d = regular(country);
      const ws = windowsBetween(d, T, T + 56 * DAY_MS);
      expect(ws.length).toBeGreaterThan(30);
      for (const [s] of ws) {
        const local = new Date(s + offsetMs(country));
        const h = local.getUTCHours() + local.getUTCMinutes() / 60;
        expect(h).toBeGreaterThanOrEqual(12.5);
        expect(h).toBeLessThanOrEqual(24);
      }
    }
  });
  it('windows differ from day to day (start and length)', () => {
    const ws = windowsBetween(regular('BD'), T, T + 56 * DAY_MS);
    expect(new Set(ws.map(([s]) => (s % DAY_MS) / 60_000)).size).toBeGreaterThan(15);
    expect(new Set(ws.map(([s, e]) => e - s)).size).toBeGreaterThan(4);
  });
  it('skips days at about the style rate', () => {
    const rate = (style: 'casual' | 'regular' | 'grinder') => {
      let days = 0;
      let played = 0;
      for (const b of roster().filter((x) => x.doc.style === style)) {
        const ws = windowsBetween(b.doc, T, T + 112 * DAY_MS);
        days += 112;
        played += ws.length;
      }
      return 1 - played / days;
    };
    expect(rate('casual')).toBeGreaterThan(0.2);
    expect(rate('casual')).toBeLessThan(0.45);
    expect(rate('regular')).toBeGreaterThan(0.1);
    expect(rate('regular')).toBeLessThan(0.3);
    expect(rate('grinder')).toBeLessThan(0.2);
  });
  it('is the same answer every time it is asked', () => {
    const d = regular('BD');
    expect(windowsBetween(d, T, T + 7 * DAY_MS)).toEqual(windowsBetween(d, T, T + 7 * DAY_MS));
  });
  it('botActive, windowEnd and nextWindowStart agree with the windows', () => {
    const d = regular('BD');
    const [w1] = windowsBetween(d, T, T + 5 * DAY_MS);
    const mid = Math.floor((w1![0] + w1![1]) / 2);
    expect(botActive(d, mid)).toBe(true);
    expect(windowEnd(d, mid)).toBe(w1![1]);
    expect(botActive(d, w1![1])).toBe(false);
    expect(nextWindowStart(d, w1![1])).toBeGreaterThan(w1![1]);
    expect(botActive(d, nextWindowStart(d, w1![1]))).toBe(true);
  });
  it('a gift can open at some point on every day', () => {
    const d = regular('BD');
    for (let k = 0; k < 30; k++) {
      const day = Math.floor(T / DAY_MS) + k;
      expect(dayOpensAt(d, day)).toBeGreaterThanOrEqual(day * DAY_MS);
      expect(dayOpensAt(d, day)).toBeLessThan((day + 1) * DAY_MS + 1);
    }
  });
  it('with the switch off it is the one fixed UTC window of before', () => {
    setBotConfig(LEGACY_BOT_CONFIG);
    try {
      const d = { ...regular('BD'), activeFrom: 8, activeHours: 6 };
      const at = (h: number) => Math.floor(T / DAY_MS) * DAY_MS + h * HOUR_MS;
      expect(botActive(d, at(8))).toBe(true);
      expect(botActive(d, at(13))).toBe(true);
      expect(botActive(d, at(14))).toBe(false);
      expect(botActive(d, at(7))).toBe(false);
    } finally {
      setBotConfig(DEFAULT_BOT_CONFIG);
    }
  });
});

describe('weeks and form', () => {
  it('weekly volume is 0.3–1.7 and about one week in twelve is nearly empty', () => {
    const d = roster()[7]!.doc;
    const all = Array.from({ length: 400 }, (_, w) => weekFactor(d, T + w * 7 * DAY_MS));
    expect(Math.max(...all)).toBeLessThanOrEqual(1.7);
    const quiet = all.filter((x) => x < 0.2).length / all.length;
    expect(quiet).toBeGreaterThan(0.03);
    expect(quiet).toBeLessThan(0.15);
    expect(all.filter((x) => x >= 0.2).every((x) => x >= 0.3)).toBe(true);
    expect(weekFactor(d, T)).toBe(weekFactor(d, T + HOUR_MS)); // same week -> same factor
  });
  it('different weeks differ, and it is 1 with the switch off', () => {
    const d = roster()[7]!.doc;
    expect(new Set(Array.from({ length: 20 }, (_, w) => weekFactor(d, T + w * 7 * DAY_MS))).size).toBeGreaterThan(10);
    setBotConfig({ ...DEFAULT_BOT_CONFIG, rhythm: false });
    expect(weekFactor(d, T)).toBe(1);
    setBotConfig(DEFAULT_BOT_CONFIG);
  });
  it('skill stays within 0.04 of its base except for a fresh level-up (+0.02) or a losing streak (−0.03)', () => {
    for (const b of roster()) {
      for (let w = 0; w < 30; w++) {
        const s = effectiveSkill({ ...b.doc, recent: [] }, T + w * 7 * DAY_MS);
        expect(Math.abs(s - b.doc.skill)).toBeLessThanOrEqual(0.04 + 1e-9);
        expect(Math.abs(effectiveSkill(b.doc, T + w * 7 * DAY_MS) - b.doc.skill)).toBeLessThanOrEqual(0.07 + 1e-9);
      }
    }
  });
  it('drifts: the same bot is not the same strength every week', () => {
    const d = roster()[3]!.doc;
    expect(new Set(Array.from({ length: 30 }, (_, w) => effectiveSkill(d, T + w * 7 * DAY_MS).toFixed(3))).size).toBeGreaterThan(8);
  });
  it('a recent level-up gives a short run of form; a losing streak a dip', () => {
    const d = roster()[3]!.doc;
    const base = effectiveSkill(d, T);
    expect(effectiveSkill({ ...d, levelUpAt: T - DAY_MS }, T)).toBeCloseTo(base + 0.02, 5);
    expect(effectiveSkill({ ...d, levelUpAt: T - 5 * DAY_MS }, T)).toBeCloseTo(base, 5);
    const lost = { ...d, recent: Array.from({ length: 5 }, (_, i) => ({ opponent: 'x', scores: [1, 5] as [number, number], won: false, at: T - i })) };
    expect(effectiveSkill(lost, T)).toBeCloseTo(base - 0.03, 5);
  });
  it('is exactly the stored skill with the switch off', () => {
    setBotConfig({ ...DEFAULT_BOT_CONFIG, drift: false });
    expect(effectiveSkill(roster()[3]!.doc, T)).toBe(roster()[3]!.doc.skill);
    setBotConfig(DEFAULT_BOT_CONFIG);
  });
  it('the skill on the wire is blurred, near the real one, and in range', () => {
    const rng = makeRng(5);
    const d = roster()[3]!.doc;
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const s = skillOnTheWire(d, T, rng);
      seen.add(s);
      expect(Math.abs(s - effectiveSkill(d, T))).toBeLessThanOrEqual(0.0201);
      expect(s).toBeGreaterThanOrEqual(0.06);
      expect(s).toBeLessThanOrEqual(0.95);
    }
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('scores', () => {
  it('the loser takes 0–4 points with the modelled shape', () => {
    const rng = makeRng(11);
    const n = 20_000;
    const count = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) count[loserPoints(rng)]!++;
    LOSER_POINTS_WEIGHTS.forEach((w, k) => expect(Math.abs(count[k]! / n - w)).toBeLessThan(0.02));
    expect(LOSER_POINTS_WEIGHTS.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(ABANDON_SHARE).toBeLessThan(0.1);
  });
});

describe('planned matches and presence', () => {
  const hour = Math.floor(T / DAY_MS) * DAY_MS + 15 * HOUR_MS;
  const busy = () => rosterWith({ style: 'grinder', activeFrom: 0, activeHours: 24 }).map((b) => ({ ...b, doc: { ...b.doc, country: 'GB' } }));

  it('is decided by the hour alone and is repeatable', () => {
    const bots = roster();
    expect(planHour(bots, hour)).toEqual(planHour(bots, hour));
  });
  it('slots lie inside the hour, last a few minutes, and no bot is in two at once', () => {
    let any = 0;
    for (let k = 0; k < 24; k++) {
      const h = hour + k * HOUR_MS;
      const plan = planHour(busy(), h);
      any += plan.length;
      for (const s of plan) {
        expect(s.start).toBeGreaterThanOrEqual(h);
        expect(s.end).toBeLessThanOrEqual(h + HOUR_MS);
        expect(s.end - s.start).toBeGreaterThanOrEqual(60_000);
        expect(s.a).not.toBe(s.b);
        expect(Math.max(s.sa, s.sb)).toBe(5);
        expect(Math.min(s.sa, s.sb)).toBeLessThan(5);
      }
      for (const id of new Set(plan.flatMap((s) => [s.a, s.b]))) {
        const mine = plan.filter((s) => s.a === id || s.b === id).sort((x, y) => x.start - y.start);
        mine.forEach((s, i) => i && expect(s.start).toBeGreaterThanOrEqual(mine[i - 1]!.end));
      }
    }
    expect(any).toBeGreaterThan(20);
  });
  it('a bot in a slot shows "match", and so does its opponent; outside it, online or offline', () => {
    const bots = busy();
    const plan = planHour(bots, hour);
    const s = plan[0]!;
    const mid = Math.floor((s.start + s.end) / 2);
    const a = bots.find((b) => b.id === s.a)!.doc;
    const b = bots.find((x) => x.id === s.b)!.doc;
    expect(botPresence(a, mid, slotOf(plan, s.a, mid)).state).toBe('match');
    expect(botPresence(b, mid, slotOf(plan, s.b, mid)).state).toBe('match');
    expect(botPresence(a, s.end, slotOf(plan, s.a, s.end)).state).not.toBe('match');
    expect(botPresence(a, s.start - 1, slotOf(plan, s.a, s.start - 1)).state).not.toBe('match');
  });
  it('never shows match with the switch off, or for a lapsed bot', () => {
    const bots = busy();
    const s = planHour(bots, hour)[0]!;
    const mid = Math.floor((s.start + s.end) / 2);
    const a = bots.find((b) => b.id === s.a)!.doc;
    expect(botPresence({ ...a, lapsed: true }, mid, s).state).toBe('offline');
    setBotConfig({ ...DEFAULT_BOT_CONFIG, presenceMatch: false });
    expect(botPresence(a, mid, s).state).toBe('online');
    setBotConfig(DEFAULT_BOT_CONFIG);
  });
  it('resolving the plan records exactly the planned matches on both bots', () => {
    const bots = busy();
    const plan = planHour(bots, hour);
    const out = resolvePlan(bots, plan);
    const byId = new Map(out.map((b) => [b.id, b.doc]));
    const orig = new Map(bots.map((b) => [b.id, b.doc]));
    let wins = 0;
    let losses = 0;
    for (const [id, d] of byId) {
      wins += d.wins - orig.get(id)!.wins;
      losses += d.losses - orig.get(id)!.losses;
    }
    expect(wins).toBe(plan.length);
    expect(losses).toBe(plan.length);
    for (const s of plan) {
      const d = byId.get(s.a)!;
      const m = d.recent.find((r) => r.at === s.end && r.opponent === orig.get(s.b)!.name);
      expect(m?.scores).toEqual([s.sa, s.sb]);
      expect(m?.won).toBe(s.sa > s.sb);
    }
  });
  it('only plays bots that are in their windows and not lapsed', () => {
    const bots = roster().map((b, i) => ({ ...b, doc: { ...b.doc, lapsed: i % 2 === 0 } }));
    for (let k = 0; k < 24; k++) {
      const h = hour + k * HOUR_MS;
      for (const s of planHour(bots, h)) {
        for (const id of [s.a, s.b]) {
          const d = bots.find((b) => b.id === id)!.doc;
          expect(d.lapsed).toBe(false);
          expect(botActive(d, s.start) && botActive(d, s.end - 1)).toBe(true);
        }
      }
    }
  });
  it('a quiet week plays much less than a busy one', () => {
    const d = roster()[7]!.doc;
    const weeks = Array.from({ length: 300 }, (_, w) => ({ w, f: weekFactor(d, T + w * 7 * DAY_MS) }));
    const quiet = weeks.find((x) => x.f < 0.2)!;
    const busyW = weeks.find((x) => x.f > 1.5)!;
    const count = (w: number) => {
      let n = 0;
      const day0 = Math.floor((T + w * 7 * DAY_MS) / DAY_MS) * DAY_MS;
      for (let k = 0; k < 7 * 24; k++) n += planHour(busy(), day0 + k * HOUR_MS).length;
      return n;
    };
    // The factor belongs to a bot, so compare the same bot's own slots, not the roster's.
    const own = (w: number) => {
      const day0 = Math.floor((T + w * 7 * DAY_MS) / DAY_MS) * DAY_MS;
      const b = busy();
      let n = 0;
      for (let k = 0; k < 7 * 24; k++) n += planHour(b, day0 + k * HOUR_MS).filter((s) => s.a === 'bot7' || s.b === 'bot7').length;
      return n;
    };
    expect(count(quiet.w)).toBeGreaterThanOrEqual(0);
    expect(own(quiet.w)).toBeLessThan(own(busyW.w));
  });
  it('the tick without a plan still keeps both records in step (presence switch off)', () => {
    setBotConfig({ ...DEFAULT_BOT_CONFIG, presenceMatch: false });
    const bots = busy();
    const out = tickRoster(bots, hour, makeRng(3));
    const orig = new Map(bots.map((b) => [b.id, b.doc]));
    const w = out.reduce((a, b) => a + b.doc.wins - orig.get(b.id)!.wins, 0);
    const l = out.reduce((a, b) => a + b.doc.losses - orig.get(b.id)!.losses, 0);
    expect(w).toBe(l);
    expect(w).toBeGreaterThan(0);
    setBotConfig(DEFAULT_BOT_CONFIG);
  });
});

describe('matchmaking', () => {
  it('hands out a bot that is in its play window while one exists', () => {
    const bots = roster();
    const now = T + 5 * HOUR_MS;
    const inWin = bots.filter((b) => botActive(b.doc, now));
    expect(inWin.length).toBeGreaterThan(0);
    expect(inWin.length).toBeLessThan(bots.length);
    for (let i = 0; i < 100; i++) {
      const got = pickBot(bots, 300, [], makeRng(i), now)!;
      expect(botActive(got.doc, now)).toBe(true);
    }
  });
  it('falls back to any bot that is not lapsed when none is in its window', () => {
    const bots = roster().map((b) => ({ ...b, doc: { ...b.doc, activeFrom: 0, activeHours: 1 } }));
    setBotConfig(LEGACY_BOT_CONFIG);
    try {
      const now = Math.floor(T / DAY_MS) * DAY_MS + 12 * HOUR_MS; // nobody plays at noon
      expect(bots.some((b) => botActive(b.doc, now))).toBe(false);
      expect(pickBot(bots, 300, [], makeRng(1), now)).not.toBeNull();
    } finally {
      setBotConfig(DEFAULT_BOT_CONFIG);
    }
  });
  it('without a clock it behaves as before', () => {
    expect(pickBot(roster(), 300, [], makeRng(1))).not.toBeNull();
  });
});

describe('what a bot earned', () => {
  it('an estimate before it has moved, then exact increments with every win', () => {
    const d = roster()[4]!.doc;
    expect(d.coinsEarned).toBeUndefined();
    const est = botCoinsEarned(d);
    expect(est).toBeGreaterThan(0);
    const won = recordBotMatch(d, true, T, { opponent: 'x', scores: [5, 2] });
    expect(won.coinsEarned).toBeGreaterThan(est);
    const lost = recordBotMatch(won, false, T, { opponent: 'x', scores: [1, 5] });
    expect(lost.coinsEarned).toBe(won.coinsEarned);
    expect(botCoinsEarned(lost)).toBe(won.coinsEarned);
  });
  it('level-ups are stamped for the form bump', () => {
    const d = { ...roster()[4]!.doc, xp: 1e9 };
    expect(recordBotMatch(d, true, T).levelUpAt).toBe(T);
  });
});

describe('weekly archer changes', () => {
  const owned = (d: BotDoc) => botCollection(d).archers.map((a) => a.id);
  it('changes at most once a week, to an archer it owns within one rarity step, and never loses one', () => {
    let switched = 0;
    for (const b of roster()) {
      let d: BotDoc = { ...b.doc, level: 25 };
      for (let w = 0; w < 40; w++) {
        const now = T + w * 7 * DAY_MS;
        const beforeOwned = new Set(owned(d));
        const next = weeklyArcherChange(d, now);
        expect(weeklyArcherChange(next, now)).toBe(next); // twice in a week: nothing
        if (next.character !== d.character) {
          switched++;
          expect(beforeOwned.has(next.character)).toBe(true);
        }
        for (const id of beforeOwned) expect(owned(next)).toContain(id);
        d = next;
      }
    }
    expect(switched).toBeGreaterThan(5);
    expect(switched).toBeLessThan(60 * 40 * 0.2);
  });
  it('does nothing with the switch off or for a lapsed bot', () => {
    const d = roster()[2]!.doc;
    setBotConfig({ ...DEFAULT_BOT_CONFIG, archers: false });
    expect(weeklyArcherChange(d, T)).toBe(d);
    setBotConfig(DEFAULT_BOT_CONFIG);
    const l = { ...d, lapsed: true };
    expect(weeklyArcherChange(l, T)).toBe(l);
  });
});

describe('roster growth and churn', () => {
  it('a new account is level 1–3, joined now, unique, and looks like a player', () => {
    const taken = new Set(roster().map((b) => b.doc.name));
    for (let i = 0; i < 60; i++) {
      const rng = makeRng(i + 1);
      const d = makeGrownBot(T, rng, taken, [...taken]);
      expect(d.level).toBeLessThanOrEqual(3);
      expect(d.joinedAt).toBe(T);
      expect(taken.has(d.name)).toBe(false);
      taken.add(d.name);
      expect(d.recent.length).toBeLessThanOrEqual(10);
      expect(d.wins + d.losses).toBeGreaterThanOrEqual(d.recent.length);
      expect(profileOfBot('x'.repeat(28), d, { now: T, weekRank: null }).collection.archers.length).toBeGreaterThan(0);
    }
  });
  it('names come in several shapes and avoid taken ones', () => {
    const rng = makeRng(2);
    const taken = new Set<string>();
    const names = Array.from({ length: 200 }, () => {
      const n = newBotName(rng, taken);
      taken.add(n);
      return n;
    });
    expect(new Set(names).size).toBe(200);
    expect(names.some((n) => n.includes('_'))).toBe(true);
    expect(names.some((n) => /^[A-Z][a-z]+[A-Z][a-z]+\d+$/.test(n))).toBe(true);
  });
  it('one day in about four brings a new account', () => {
    const n = Array.from({ length: 4000 }, (_, d) => joinsOnDay(d)).filter(Boolean).length / 4000;
    expect(n).toBeGreaterThan(0.2);
    expect(n).toBeLessThan(0.3);
  });
  it('lapses and renames are rare and only in a bot\'s own hour', () => {
    let lapses = 0;
    let renames = 0;
    for (const b of roster()) {
      for (let h = 0; h < 24 * 365; h++) {
        const now = T + h * HOUR_MS;
        const old = { ...b.doc, joinedAt: now - 100 * DAY_MS };
        if (lapsesNow(old, now)) lapses++;
        if (renamesNow(old, now)) renames++;
      }
    }
    // 60 bots a year: about 13 lapses and 9 renames in expectation.
    expect(lapses).toBeGreaterThan(3);
    expect(lapses).toBeLessThan(40);
    expect(renames).toBeLessThan(30);
    expect(lapsesNow({ ...roster()[0]!.doc, joinedAt: T - 2 * DAY_MS }, T)).toBe(false);
  });
});

describe('bot friend requests', () => {
  it('are decided per (bot, player): the same answer every time, and never from a lapsed bot', () => {
    const d = roster()[5]!.doc;
    const a = botRequestDue('b1', d, 'u1', T, { won: true, margin: 1 });
    expect(botRequestDue('b1', d, 'u1', T, { won: true, margin: 1 })).toBe(a);
    expect(botRequestDue('b1', { ...d, lapsed: true }, 'u1', T, null)).toBeNull();
  });
  it('about one match in four from a friendly bot, later and inside its window', () => {
    const d = roster()[5]!.doc;
    let asked = 0;
    for (let i = 0; i < 2000; i++) {
      const due = botRequestDue(`bot-${i % 60}`, d, `user-${i}`, T, null);
      if (due === null) continue;
      asked++;
      expect(due).toBeGreaterThanOrEqual(T + 5 * 60_000);
      expect(botActive(d, due)).toBe(true);
    }
    expect(asked / 2000).toBeGreaterThan(0.08);
    expect(asked / 2000).toBeLessThan(0.35);
  });
});

describe('the weekly key used by the rhythm', () => {
  it('changes once a week', () => {
    expect(weekKey(T)).toBe(weekKey(T + HOUR_MS));
    expect(weekKey(T)).not.toBe(weekKey(T + 8 * DAY_MS));
  });
});

describe('skill across the whole scale (2026-12-20)', () => {
  const many = () => Array.from({ length: 600 }, (_, i) => {
    const b = makeBot(i % 60, T + i * 1000, `id${i}`).doc;
    return { ...b, joinedAt: b.joinedAt - i * 7_919_000, activeFrom: (b.activeFrom + i) % 24, level: 1 + (i % 36) };
  });

  it('spreads bots from beginners to very hard ones, most in the middle, with a middling average', () => {
    const skills = many().map(spreadSkill);
    expect(Math.min(...skills)).toBeLessThan(0.25);
    expect(Math.max(...skills)).toBeGreaterThan(0.75);
    expect(Math.min(...skills)).toBeGreaterThanOrEqual(SKILL_SPREAD[0]);
    expect(Math.max(...skills)).toBeLessThanOrEqual(SKILL_SPREAD[1]);
    const mean = skills.reduce((a, b) => a + b, 0) / skills.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.58);
    const share = (lo: number, hi: number) => skills.filter((s) => s >= lo && s < hi).length / skills.length;
    expect(share(0.1, 0.3)).toBeGreaterThan(0.05); // there are easy ones
    expect(share(0.7, 0.91)).toBeGreaterThan(0.05); // and hard ones
    expect(share(0.3, 0.7)).toBeGreaterThan(0.5); // most are in between
  });

  it('stronger accounts tend to be higher level, but level does not decide it', () => {
    const d = many();
    const lo = d.filter((x) => x.level <= 8).map(spreadSkill);
    const hi = d.filter((x) => x.level >= 28).map(spreadSkill);
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(hi)).toBeGreaterThan(avg(lo) + 0.1);
    expect(Math.min(...hi)).toBeLessThan(0.5); // some high-level accounts are only average
    expect(Math.max(...lo)).toBeGreaterThan(0.6); // and some low-level ones are good
  });

  it('a rebalance gives the record, history and totals that agree with the new skill, keeps matches played, and runs once', () => {
    for (const d of many().slice(0, 120)) {
      const r = rebalanceSkill(d);
      expect(r.skill).toBe(spreadSkill(d));
      expect(r.skillV).toBe(2);
      expect(r.wins + r.losses).toBe(d.wins + d.losses);
      expect(Math.abs(r.wins - r.skill * (r.wins + r.losses))).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(r.recent.map((m) => [m.opponent, m.at])).toEqual(d.recent.map((m) => [m.opponent, m.at]));
      for (const m of r.recent) expect(m.won ? m.scores[0] === 5 && m.scores[1] < 5 : m.scores[1] === 5 && m.scores[0] < 5).toBe(true);
      expect(rebalanceSkill(r)).toBe(r);
      expect(r.level).toBe(d.level);
      expect(r.style).toBe(d.style);
    }
  });

  it('very strong bots have mostly won their recent matches and weak ones mostly lost', () => {
    const rs = many().map(rebalanceSkill);
    const strong = rs.filter((r) => r.skill >= 0.75).flatMap((r) => r.recent);
    const weak = rs.filter((r) => r.skill <= 0.25).flatMap((r) => r.recent);
    expect(strong.filter((m) => m.won).length / strong.length).toBeGreaterThan(0.65);
    expect(weak.filter((m) => m.won).length / weak.length).toBeLessThan(0.35);
  });
});

describe('new players meet beginner bots', () => {
  it('the cap lifts as a player plays, and a strong start is not held back', () => {
    expect(skillCapFor(0, 0)).toBe(0.4);
    expect(skillCapFor(2, 3)).toBe(0.4);
    expect(skillCapFor(4, 4)).toBe(0.55);
    expect(skillCapFor(10, 10)).toBe(0.7);
    expect(skillCapFor(20, 20)).toBeUndefined();
    expect(skillCapFor(9, 3)).toBeUndefined(); // 12 played at 75%: clearly strong already
    expect(skillCapFor(7, 3)).toBe(0.55); // 10 played at 70%: not enough games yet to lift it
  });

  const spread = (): Bot[] => Array.from({ length: 60 }, (_, i) => {
    const b = makeBot(i, T, `id${i}`).doc;
    return { id: `id${i}`, doc: rebalanceSkill({ ...b, lapsed: false, level: 1 + (i % 36) }) };
  });

  it('never hands a capped player a bot above the cap while enough weaker bots exist', () => {
    const bots = spread();
    const now = T + 5 * HOUR_MS;
    for (let i = 0; i < 300; i++) {
      const got = pickBot(bots, 100 + (i % 7) * 40, [], makeRng(i), now, 0.4)!;
      expect(effectiveSkill(got.doc, now)).toBeLessThanOrEqual(0.4 + 1e-9);
    }
  });

  it('with the cap off it still hands out strong bots', () => {
    const bots = spread();
    const skills = Array.from({ length: 300 }, (_, i) => {
      const at = T + (i % 24) * HOUR_MS;
      return effectiveSkill(pickBot(bots, 100 + (i % 9) * 60, [], makeRng(i), at)!.doc, at);
    });
    expect(Math.max(...skills)).toBeGreaterThan(0.7);
  });

  it('when almost no bot is weak enough it falls back to the weakest few', () => {
    const bots = spread().map((b) => ({ ...b, doc: { ...b.doc, skill: 0.8 } }));
    const now = T + 5 * HOUR_MS;
    expect(pickBot(bots, 300, [], makeRng(1), now, 0.4)).not.toBeNull();
  });
});
