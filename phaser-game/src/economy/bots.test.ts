import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { MIN_MATCH_MS } from './anticheat';
import { BOT_BOARD_DAILY_CAP, BOT_COUNT, BOT_IDS, Bot, botActive, botBoardRow, botPower, isBotId, makeBot, pickBot, recordBotMatch, tickBot } from './bots';
import { DAY_MS, xpToAdvance } from './economy';
import { weekKey } from './league';
import { runAction } from './protocol';
import { freshSnapshot } from './snapshot';
import { powerOf } from './stats';

const T = DAY_MS * 20_000 + 3_600_000;
const roster = (now = T): Bot[] => Array.from({ length: BOT_COUNT }, (_, n) => makeBot(n, now));

describe('server bot roster', () => {
  it('has 60 stable, unique ids shaped like Firebase uids', () => {
    expect(BOT_IDS).toHaveLength(BOT_COUNT);
    expect(new Set(BOT_IDS).size).toBe(BOT_COUNT);
    for (const id of BOT_IDS) expect(id).toMatch(/^[A-Za-z0-9]{28}$/);
    expect(makeBot(7, T).id).toBe(BOT_IDS[7]);
    expect(isBotId(BOT_IDS[3]!)).toBe(true);
    expect(isBotId('uid-1')).toBe(false);
  });

  it('builds the same plausible bots every time', () => {
    expect(makeBot(12, T).doc).toEqual(makeBot(12, T).doc);
    for (const { doc: d } of roster()) {
      expect(d.level).toBeGreaterThanOrEqual(1);
      expect(d.xp).toBeLessThan(xpToAdvance(d.level));
      expect(d.wins + d.losses).toBeGreaterThan(0);
      expect(d.skill).toBeGreaterThan(0.4);
      expect(d.skill).toBeLessThan(0.65);
      expect(d.name.length).toBeGreaterThan(3);
    }
    const styles = roster().map((b) => b.doc.style);
    expect(styles.filter((s) => s === 'grinder').length).toBeGreaterThan(0);
    expect(styles.filter((s) => s === 'casual').length).toBeGreaterThan(0);
  });
});

describe('pickBot', () => {
  it('picks among the bots nearest the player Power, never a recent one', () => {
    const bots = roster();
    const power = powerOf('adventurer', 3);
    const sorted = bots.filter((b) => !b.doc.lapsed).sort((a, b) => Math.abs(botPower(a.doc) - power) - Math.abs(botPower(b.doc) - power));
    const recent = [sorted[0]!.id];
    for (let i = 0; i < 20; i++) {
      const b = pickBot(bots, power, recent, makeRng(i))!;
      expect(b.id).not.toBe(sorted[0]!.id);
      expect(sorted.slice(1, 7).map((x) => x.id)).toContain(b.id);
    }
  });

  it('returns null with no bots', () => {
    expect(pickBot([], 100, [], Math.random)).toBeNull();
  });
});

describe('a bot record', () => {
  it('moves like a real player: wins, losses, XP, levels and the weekly board', () => {
    const d0 = { ...makeBot(0, T).doc, level: 1, xp: 0, wins: 0, losses: 0, weekWins: 0, week: 'old' };
    const won = recordBotMatch(d0, true, T);
    expect(won).toMatchObject({ wins: 1, losses: 0, xp: 0, level: 2, weekWins: 1, week: weekKey(T), lastWinAt: T, lastSeen: T });
    const lost = recordBotMatch(won, false, T + 1);
    expect(lost).toMatchObject({ wins: 1, losses: 1, weekWins: 1, xp: 25 });
    expect(botBoardRow(lost, T + 1)).toMatchObject({ name: d0.name, wins: 1, level: 2, archer: d0.character });
    expect(botBoardRow(lost, T + 8 * DAY_MS)).toBeNull(); // next week: no row until it wins again
  });

  it('plays only in its daily window, a few matches an hour', () => {
    const d = { ...makeBot(1, T).doc, activeFrom: 10, activeHours: 4 };
    const at = (h: number) => Math.floor(T / DAY_MS) * DAY_MS + h * 3_600_000;
    expect(botActive(d, at(11))).toBe(true);
    expect(botActive(d, at(15))).toBe(false);
    expect(tickBot(d, at(15), makeRng(1))).toBeNull();
    const grinder = { ...d, style: 'grinder' as const };
    const after = tickBot(grinder, at(11), makeRng(2))!;
    expect(after.wins + after.losses - (d.wins + d.losses)).toBeGreaterThanOrEqual(1);
    expect(after.wins + after.losses - (d.wins + d.losses)).toBeLessThanOrEqual(2);
  });

  it('a week of ticks gives grinders a reachable, not impossible, win count', () => {
    let week = roster(T).map((b) => ({ ...b.doc, week: weekKey(T), weekWins: 0 }));
    const r = makeRng(9);
    const start = Math.floor(T / (7 * DAY_MS)) * 7 * DAY_MS; // tick through one board week
    for (let h = 0; h < 7 * 24; h++) week = week.map((d) => tickBot(d, start + DAY_MS * 4 + h * 3_600_000, r) ?? d);
    const best = Math.max(...week.map((d) => d.weekWins));
    expect(best).toBeGreaterThan(15);
    expect(best).toBeLessThan(80);
  });
});

describe('bot matches on the server (runAction)', () => {
  const bots = roster();
  const start = (prev: ReturnType<typeof freshSnapshot> | null, now = T) =>
    runAction(prev, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, now, makeRng(4), false, { bots });
  const report = (prev: ReturnType<typeof freshSnapshot>, matchId: string, won: boolean, now: number, abandon = false) =>
    runAction(prev, 'uid-1', { action: 'reportMatch', args: { mode: 'bot', won, matchId, scores: won ? [5, 2] : [2, 5], headshots: 0, birds: 0, ...(abandon ? { abandon: true } : {}) } }, now, makeRng(5), false);

  it('hands out a server bot and remembers it on the ticket', () => {
    const s = start(null);
    const res = s.result as { ok: boolean; matchId: string; bot: { name: string; level: number } };
    expect(res.ok).toBe(true);
    expect(bots.map((b) => b.doc.name)).toContain(res.bot.name);
    const t = s.state.tickets.find((x) => x.id === res.matchId)!;
    expect(BOT_IDS).toContain(t.botId);
    expect(s.state.recentBots).toEqual([t.botId]);
  });

  it('a rematch is against the same bot (it used to pick a new one behind the same name)', () => {
    const s = start(null);
    const first = s.state.tickets[0]!.botId!;
    const firstName = (s.result as { bot: { name: string } }).bot.name;
    const again = runAction(s.state, 'uid-1', { action: 'startMatch', args: { mode: 'bot', rematch: true } }, T + 60_000, makeRng(9), false, { bots });
    const res = again.result as { matchId: string; bot: { name: string } };
    expect(again.state.tickets.find((t) => t.id === res.matchId)!.botId).toBe(first);
    expect(res.bot.name).toBe(firstName);
    // Without a previous bot (or one no longer on the roster) a rematch gets no bot, never a different one.
    const none = runAction(null, 'uid-1', { action: 'startMatch', args: { mode: 'bot', rematch: true } }, T, makeRng(4), false, { bots });
    expect(none.state.tickets[0]!.botId).toBeUndefined();
    expect((none.result as { bot?: unknown }).bot).toBeUndefined();
  });

  it('without server bots it is a plain ticket (the device makes up an opponent)', () => {
    const s = runAction(null, 'uid-1', { action: 'startMatch', args: { mode: 'bot' } }, T, makeRng(4), false);
    expect((s.result as { bot?: unknown }).bot).toBeUndefined();
    expect(s.state.tickets[0]!.botId).toBeUndefined();
  });

  it("a player's win is the bot's loss and counts on the weekly board", () => {
    const s = start(null);
    const { matchId } = s.result as { matchId: string };
    const botId = s.state.tickets[0]!.botId!;
    const r = report(s.state, matchId, true, T + MIN_MATCH_MS);
    expect(r.botResults).toEqual([{ botId, botWon: false }]);
    expect(r.rankedWins).toBe(1);
    expect(r.rankedCoins).toBeGreaterThan(0);
    expect(r.rankedCoins).toBe((r.result as { coins: number }).coins); // the board's score is what the win paid
    expect(r.state.boardBot).toMatchObject({ n: 1 });
  });

  it("a player's loss, or leaving, is the bot's win and doesn't rank", () => {
    const s = start(null);
    const { matchId } = s.result as { matchId: string };
    expect(report(s.state, matchId, false, T + MIN_MATCH_MS).botResults[0]!.botWon).toBe(true);
    const left = report(s.state, matchId, false, T + 5_000, true);
    expect(left.botResults[0]!.botWon).toBe(true);
    expect(left.rankedWins).toBe(0);
  });

  it(`counts at most ${BOT_BOARD_DAILY_CAP} bot wins a day on the board, then again the next day`, () => {
    let state = freshSnapshot();
    let now = T;
    let ranked = 0;
    for (let i = 0; i < BOT_BOARD_DAILY_CAP + 3; i++) {
      const s = start(state, now);
      const r = report(s.state, (s.result as { matchId: string }).matchId, true, now + MIN_MATCH_MS);
      ranked += r.rankedWins;
      expect(r.botResults).toHaveLength(1); // the bot's record always moves
      state = r.state;
      now += MIN_MATCH_MS + 1000;
    }
    expect(ranked).toBe(BOT_BOARD_DAILY_CAP);
    const s = start(state, now + DAY_MS);
    expect(report(s.state, (s.result as { matchId: string }).matchId, true, now + DAY_MS + MIN_MATCH_MS).rankedWins).toBe(1);
  });

  it('practice never touches bots or the board', () => {
    const s = runAction(null, 'uid-1', { action: 'startMatch', args: { mode: 'cpu' } }, T, makeRng(4), false, { bots });
    const id = (s.result as { matchId: string }).matchId;
    const r = runAction(s.state, 'uid-1', { action: 'reportMatch', args: { mode: 'cpu', won: true, matchId: id, scores: [5, 0], headshots: 0, birds: 0 } }, T + MIN_MATCH_MS, makeRng(5), false);
    expect(r.botResults).toEqual([]);
    expect(r.rankedWins).toBe(0);
  });
});

import { ARCHERS, MAX_ARCHER_LEVEL } from './data';
import { archerLevelFor, botCollection, hashStr, upgradeBotDoc, type BotDocV1 } from './bots';
import { RECENT_MAX } from './profile';

describe('bot document v2', () => {
  it('every new bot has a past that adds up', () => {
    for (const { doc: d } of roster()) {
      expect(d.joinedAt).toBeLessThan(T);
      expect(d.recent.length).toBe(Math.min(RECENT_MAX, d.wins + d.losses));
      const times = d.recent.map((e) => e.at);
      expect([...times].sort((a, b) => b - a)).toEqual(times); // newest first
      if (times.length) expect(d.joinedAt).toBeLessThan(times[times.length - 1]!);
      for (const e of d.recent) {
        expect(e.won ? e.scores[0] : e.scores[1]).toBe(5);
        expect(e.won ? e.scores[1] : e.scores[0]).toBeLessThan(5);
      }
      expect(d.headshots).toBeGreaterThanOrEqual(d.wins);
      expect(d.flawless).toBeLessThanOrEqual(d.wins);
    }
  });

  it('about one bot in ten is lapsed and was last seen days ago', () => {
    const lapsed = roster().filter((b) => b.doc.lapsed);
    expect(lapsed.length).toBeGreaterThan(2);
    expect(lapsed.length).toBeLessThan(12);
    for (const b of lapsed) expect(T - b.doc.lastSeen).toBeGreaterThanOrEqual(4 * DAY_MS);
  });

  it('backfills an old document without moving level, record or archer', () => {
    const { id, doc } = makeBot(5, T);
    const { joinedAt: _j, recent: _r, headshots: _h, flawless: _f, lapsed: _l, pending: _p, ...v1 } = doc;
    const up = upgradeBotDoc(id, v1 as BotDocV1, T);
    for (const k of ['name', 'level', 'xp', 'wins', 'losses', 'character', 'archerLevel', 'skill'] as const) expect(up[k]).toEqual(doc[k]);
    expect(upgradeBotDoc(id, up, T)).toEqual(up); // idempotent
  });

  it('archer level follows the real card costs', () => {
    expect(archerLevelFor('common', 0)).toBe(1);
    expect(archerLevelFor('common', 4)).toBe(2); // 2 cards
    expect(archerLevelFor('common', 1_000_000)).toBe(MAX_ARCHER_LEVEL);
    expect(archerLevelFor('legendary', 100)).toBeGreaterThan(1);
  });

  it('collection obeys the unlock rules and grows with level', () => {
    const order = ['common', 'rare', 'epic', 'legendary'];
    for (const { doc: d } of roster()) {
      const c = botCollection(d);
      expect(c.archers.find((a) => a.id === d.character)?.level).toBe(d.archerLevel);
      const allowed = d.level >= 20 ? 4 : d.level >= 10 ? 3 : d.level >= 4 ? 2 : 1;
      for (const a of c.archers) expect(order.indexOf(ARCHERS[a.id].rarity)).toBeLessThan(Math.max(allowed, order.indexOf(ARCHERS[d.character].rarity) + 1));
      for (const a of c.archers) expect(a.level).toBeLessThanOrEqual(MAX_ARCHER_LEVEL);
      expect(new Set(c.archers.map((a) => a.id)).size).toBe(c.archers.length);
      if (d.wins >= 1) expect(c.achievements).toContain('win1');
      const up = botCollection({ ...d, level: Math.min(60, d.level + 6) });
      for (const a of c.archers) expect(up.archers.map((x) => x.id)).toContain(a.id);
    }
  });

  it('matchmaking never hands out a lapsed bot', () => {
    const bots = roster();
    const picked = new Set<string>();
    for (let i = 0; i < 200; i++) picked.add(pickBot(bots, 120, [], makeRng(i))!.id);
    for (const id of picked) expect(bots.find((b) => b.id === id)!.doc.lapsed).toBe(false);
  });

  it('hashStr is stable', () => {
    expect(hashStr('abc')).toBe(hashStr('abc'));
    expect(hashStr('abc')).not.toBe(hashStr('abd'));
  });
});
