import { describe, expect, it } from 'vitest';
import { botActive, makeBot } from './bots';
import { acceptChance, AfterMatch, applyBotGifts, botAnswer, botGiftDue, challengeChance, friendliness, giftChance, parseAfter } from './botFriends';
import { DAY_MS } from './economy';
import { freshSocial, SOCIAL } from './social';

const HOUR = 3_600_000;
const T = DAY_MS * 20_000 + 12 * HOUR; // noon UTC
const d = { ...makeBot(2, T).doc, lapsed: false, activeFrom: 8, activeHours: 6 }; // awake 08–14 UTC
const ids = Array.from({ length: 60 }, (_, i) => `bot${i}`);

describe('parseAfter', () => {
  it('accepts a result and clamps the margin', () => {
    expect(parseAfter({ won: true, margin: 3 })).toEqual({ won: true, margin: 3 });
    expect(parseAfter({ won: false, margin: -99 })).toEqual({ won: false, margin: -5 });
    expect(parseAfter({ won: true, margin: 2.6 })).toEqual({ won: true, margin: 3 });
  });
  it('rejects anything else', () => {
    for (const v of [null, undefined, 5, 'x', {}, { won: 'y', margin: 1 }, { won: true, margin: NaN }, { won: true }]) {
      expect(parseAfter(v)).toBeNull();
    }
  });
});

describe('friendliness and acceptChance', () => {
  it('friendliness is stable and within 0.2–0.9', () => {
    for (const id of ids) {
      expect(friendliness(id)).toBe(friendliness(id));
      expect(friendliness(id)).toBeGreaterThanOrEqual(0.2);
      expect(friendliness(id)).toBeLessThanOrEqual(0.9);
    }
    expect(new Set(ids.map(friendliness)).size).toBeGreaterThan(50);
  });
  it('bots differ: some rarely accept, some nearly always', () => {
    const cs = ids.map((id) => acceptChance(id, null));
    expect(Math.min(...cs)).toBeLessThan(0.35);
    expect(Math.max(...cs)).toBeGreaterThan(0.75);
  });
  it('the match nudges the chance', () => {
    const f = friendliness('x');
    const narrowWin: AfterMatch = { won: true, margin: 1 };
    const narrowLoss: AfterMatch = { won: false, margin: -1 };
    const wideWin: AfterMatch = { won: true, margin: 4 };
    const wideLoss: AfterMatch = { won: false, margin: -4 };
    expect(acceptChance('x', narrowWin)).toBeCloseTo(Math.min(0.95, f + 0.18), 5);
    expect(acceptChance('x', narrowLoss)).toBeCloseTo(Math.min(0.95, f + 0.06), 5);
    expect(acceptChance('x', wideWin)).toBeCloseTo(f, 5);
    expect(acceptChance('x', wideLoss)).toBeCloseTo(f, 5);
    expect(acceptChance('x', wideWin)).toBeLessThan(acceptChance('x', narrowWin));
  });
  it('stays within 5–95%', () => {
    for (const id of ids) for (const a of [null, { won: true, margin: 1 }, { won: true, margin: 5 }, { won: false, margin: -1 }] as const) {
      const c = acceptChance(id, a);
      expect(c).toBeGreaterThanOrEqual(0.05);
      expect(c).toBeLessThanOrEqual(0.95);
    }
  });
});

describe('botAnswer', () => {
  it('is deterministic per bot, requester and week', () => {
    expect(botAnswer('b', 'u1', d, T)).toEqual(botAnswer('b', 'u1', d, T));
  });
  it('asking again on another day of the same week cannot re-roll the answer', () => {
    // the answer (accept / decline / ignore) is seeded per week, so a re-ask at +2 days says the same thing
    expect(Math.floor((T + 2 * DAY_MS) / (7 * DAY_MS))).toBe(Math.floor(T / (7 * DAY_MS)));
    for (let i = 0; i < 200; i++) {
      expect(botAnswer('b', `u${i}`, d, T + 2 * DAY_MS).answer).toBe(botAnswer('b', `u${i}`, d, T).answer);
    }
  });
  it('accepts about 50–62% across bots, and the rest is mostly silence', () => {
    const n = { accept: 0, decline: 0, ignore: 0 };
    let total = 0;
    for (const id of ids) for (let i = 0; i < 50; i++, total++) n[botAnswer(id, `u${i}`, d, T).answer]++;
    expect(n.accept / total).toBeGreaterThan(0.5);
    expect(n.accept / total).toBeLessThan(0.62);
    expect(n.decline).toBeGreaterThan(0);
    expect(n.ignore).toBeGreaterThan(n.decline);
  });
  it('a lapsed bot never answers', () => {
    for (let i = 0; i < 30; i++) expect(botAnswer('b', `u${i}`, { ...d, lapsed: true }, T).answer).toBe('ignore');
  });
  it('an awake bot: about 12% within 2.5 min, the rest inside the window, about 20% a day later', () => {
    let quick = 0;
    let later = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) {
      const a = botAnswer('b', `u${i}`, d, T);
      const wait = a.at - T;
      expect(wait).toBeGreaterThanOrEqual(20_000);
      if (wait <= 150_000) quick++;
      else if (wait >= 19 * HOUR) later++;
      else {
        expect(wait).toBeGreaterThanOrEqual(180_000);
        expect(wait).toBeLessThanOrEqual(2 * HOUR); // the window closes at 14:00, two hours after noon
      }
      expect(botActive(d, a.at)).toBe(true);
    }
    expect(quick / N).toBeGreaterThan(0.09);
    expect(quick / N).toBeLessThan(0.15);
    expect(later / N).toBeGreaterThan(0.15);
    expect(later / N).toBeLessThan(0.25);
  });
  it('a sleeping bot answers only once its window has opened', () => {
    const night = DAY_MS * 20_000 + 2 * HOUR; // six hours before 08:00
    for (let i = 0; i < 200; i++) {
      const a = botAnswer('b', `u${i}`, d, night);
      expect(a.at - night).toBeGreaterThanOrEqual(6 * HOUR);
      expect(botActive(d, a.at)).toBe(true);
    }
  });
  it('an awake bot near the end of its window never answers in the gap after it closes', () => {
    const late = DAY_MS * 20_000 + 13 * HOUR + 58 * 60_000; // 13:58, window 08–14
    const nextOpen = DAY_MS * 20_001 + 8 * HOUR;
    for (let i = 0; i < 500; i++) {
      const a = botAnswer('b', `u${i}`, d, late);
      expect(botActive(d, a.at) || a.at >= nextOpen).toBe(true);
    }
  });
  it('handles a window that wraps past midnight UTC', () => {
    const w = { ...d, activeFrom: 22, activeHours: 6 };
    const day = DAY_MS * 20_000;
    for (const t of [day + 23 * HOUR + 30 * 60_000, day + HOUR + 30 * 60_000]) {
      expect(botActive(w, t)).toBe(true);
      for (let i = 0; i < 300; i++) expect(botActive(w, botAnswer('b', `u${i}`, w, t).at)).toBe(true);
    }
    const noon = day + 12 * HOUR;
    for (let i = 0; i < 300; i++) {
      const a = botAnswer('b', `u${i}`, w, noon);
      expect(botActive(w, a.at)).toBe(true);
      expect(a.at).toBeGreaterThanOrEqual(day + 22 * HOUR);
    }
  });
});

describe('bot gifts', () => {
  const noon = DAY_MS * 20_000 + 12 * HOUR; // inside d's 08–14 window
  const early = DAY_MS * 20_000 + 3 * HOUR; // before it opens
  it('giftChance runs from one day in five to most days', () => {
    expect(giftChance(0.2)).toBeCloseTo(0.2, 5);
    expect(giftChance(0.9)).toBeCloseTo(0.8, 5);
  });
  it('never before the bot’s window opens that day, never from a lapsed bot', () => {
    for (let i = 0; i < 100; i++) {
      expect(botGiftDue(d, `b${i}`, 'u', early, false)).toBe(false);
      expect(botGiftDue({ ...d, lapsed: true }, `b${i}`, 'u', noon, false)).toBe(false);
    }
  });
  it('is deterministic per bot, player and day, and a gift back raises the odds', () => {
    expect(botGiftDue(d, 'b', 'u', noon, false)).toBe(botGiftDue(d, 'b', 'u', noon, false));
    let plain = 0;
    let back = 0;
    for (let i = 0; i < 2000; i++) {
      if (botGiftDue(d, `b${i % 60}`, `u${i}`, noon, false)) plain++;
      if (botGiftDue(d, `b${i % 60}`, `u${i}`, noon, true)) back++;
    }
    expect(plain / 2000).toBeGreaterThan(0.4);
    expect(plain / 2000).toBeLessThan(0.6);
    expect(back).toBeGreaterThan(plain);
  });
  it('adds one gift per bot friend per day, with a stable id, and is idempotent', () => {
    let me = { ...freshSocial('AAAAAAAA'), friends: Object.fromEntries(ids.map((id) => [id, { since: 0 }])) };
    me = applyBotGifts(me, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon);
    expect(me.inbox.length).toBeGreaterThan(0);
    expect(me.inbox.length).toBeLessThanOrEqual(SOCIAL.inboxMax);
    for (const g of me.inbox) {
      expect(g.amount).toBe(SOCIAL.giftCoins);
      expect(g.expiresAt).toBe(noon + SOCIAL.giftExpiryMs);
      expect(g.id).toBe(`${g.from}-${Math.floor(noon / DAY_MS)}`);
    }
    const again = applyBotGifts(me, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon + 5 * 60_000);
    expect(again).toBe(me); // nothing new, same object
    // a collected gift must not come back the same day
    const collected = { ...me, inbox: [] };
    expect(applyBotGifts(collected, 'u', Object.fromEntries(ids.map((id) => [id, d])), noon + 60_000)).toBe(collected);
  });
  it('a human friend or an unknown id never produces a gift', () => {
    const me = { ...freshSocial('AAAAAAAA'), friends: { human1: { since: 0 } } };
    expect(applyBotGifts(me, 'u', {}, noon)).toBe(me);
  });
});

describe('challengeChance', () => {
  it('is small per 10-minute run and higher for friendlier bots', () => {
    expect(challengeChance(0.2)).toBeCloseTo(0.02, 5);
    expect(challengeChance(0.9)).toBeCloseTo(0.06, 5);
  });
});
