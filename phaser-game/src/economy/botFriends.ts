import { MATCH } from '../config';
import { botActive, BotDoc, hashStr, mulberry32, PendingAnswer, traitOf } from './bots';
import { dayOpensAt, intoWindow, nextWindowStart, windowEnd } from './botLife';
import { DAY_MS } from './economy';
import { Gift, SOCIAL, SocialDoc } from './social';

/**
 * How a server bot behaves as someone's friend (docs/superpowers/specs/2026-12-20-friend-after-match-design.md).
 * Pure: every number is derived from the bot id, the player and the time, so nothing new is stored on a bot
 * and repeat calls agree.
 */
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
const WEEK_MS = 7 * DAY_MS;

/** The match the request follows, from the requester's side: `margin = my score − their score`. */
export interface AfterMatch {
  won: boolean;
  margin: number;
}

/** Client-supplied, so shape-checked and clamped. Faking it only changes the odds with one bot. */
export function parseAfter(v: unknown): AfterMatch | null {
  if (!v || typeof v !== 'object') return null;
  const a = v as Record<string, unknown>;
  if (typeof a.won !== 'boolean' || typeof a.margin !== 'number' || !Number.isFinite(a.margin)) return null;
  const max = MATCH.scoreToWin;
  return { won: a.won, margin: Math.max(-max, Math.min(max, Math.round(a.margin))) };
}

/** 0.2–0.9: the base chance this bot accepts a request. */
export const friendliness = (botId: string): number => 0.2 + 0.7 * mulberry32(hashStr(`${botId}|friendly`))();

/** Friendliness, nudged by the match: a bot that lost to you or had a close game is warmer; a blow-out cools it. */
export function acceptChance(botId: string, after: AfterMatch | null): number {
  let p = friendliness(botId);
  if (after) {
    const gap = Math.abs(after.margin);
    if (after.won) p += 0.12;
    if (gap <= 1) p += 0.06;
    if (after.won && gap >= Math.ceil(MATCH.scoreToWin / 2)) p -= 0.12;
  }
  return Math.min(0.95, Math.max(0.05, p));
}

/**
 * How a bot answers a friend request, decided when it arrives. Seeded per (bot, requester, week): asking again
 * the next day cannot re-roll it. Always lands inside the bot's own play hours.
 */
export function botAnswer(botId: string, requester: string, d: BotDoc, now: number, after: AfterMatch | null = null): PendingAnswer {
  const r = mulberry32(hashStr(`${botId}|${requester}|w${Math.floor(now / WEEK_MS)}`));
  const answer: PendingAnswer['answer'] = d.lapsed ? 'ignore' : r() < acceptChance(botId, after) ? 'accept' : r() < 0.4 ? 'decline' : 'ignore';
  const awake = !d.lapsed && botActive(d, now);
  const t = r();
  let at: number;
  if (awake && t < 0.12 && windowEnd(d, now) - now > 150_000) {
    at = now + 20_000 + Math.floor(r() * 130_000); // while the player is still in the menus
  } else if (t < 0.8) {
    // 3 min – 3 h, from now when awake (never past the window's end), otherwise from the next window start.
    const left = awake ? windowEnd(d, now) - now : 0;
    if (awake && left > 4 * MIN_MS) at = now + 3 * MIN_MS + Math.floor(r() * Math.min(177 * MIN_MS, left - 4 * MIN_MS));
    else at = nextWindowStart(d, awake ? windowEnd(d, now) : now) + 3 * MIN_MS + Math.floor(r() * Math.min(177 * MIN_MS, Math.max(MIN_MS, d.activeHours * HOUR_MS - 3 * MIN_MS)));
  } else {
    at = intoWindow(d, now + (20 + r() * 10) * HOUR_MS, r); // a day later
  }
  return { answer, at };
}

/** Chance a friendly bot sends today's gift: one day in five at the least friendly, four in five at the most. */
export const giftChance = (f: number): number => 0.2 + (f - 0.2) * (0.6 / 0.7);

/** Does this bot send `uid` a gift today? Seeded per (bot, player, UTC day); only once its window has opened. */
export function botGiftDue(d: BotDoc, botId: string, uid: string, now: number, giftedYesterday: boolean): boolean {
  if (d.lapsed) return false;
  const day = Math.floor(now / DAY_MS);
  if (now < dayOpensAt(d, day)) return false;
  const p = Math.min(0.95, giftChance(friendliness(botId)) + (giftedYesterday ? 0.2 : 0));
  return mulberry32(hashStr(`${botId}|${uid}|gift|${day}`))() < p;
}

/** At most this many bot gifts per player per UTC day, however many bot friends they have (keeps free coins bounded). */
export const BOT_GIFTS_PER_DAY = 2;

/**
 * The gifts my bot friends have sent today, at most `BOT_GIFTS_PER_DAY` a day. Applied on any social call; `botGifts`
 * remembers the day of the last one so a gift that was collected cannot come back. When more bots are due than the
 * allowance, the ones with the lowest seeded order win (deterministic, so repeat calls agree). A bot that became a
 * friend today waits for tomorrow. Returns `me` itself when nothing was added.
 */
export function applyBotGifts(me: SocialDoc, uid: string, bots: Record<string, BotDoc>, now: number): SocialDoc {
  const day = Math.floor(now / DAY_MS);
  const botGifts = { ...(me.botGifts ?? {}) };
  const room = BOT_GIFTS_PER_DAY - Object.values(botGifts).filter((v) => v === day).length;
  if (room <= 0) return me;
  const due: { id: string; order: number }[] = [];
  for (const id of Object.keys(me.friends)) {
    const d = bots[id];
    if (!d || (botGifts[id] ?? -1) >= day || me.friends[id]!.since >= day * DAY_MS) continue;
    const giftedYesterday = me.giftDay === day - 1 && me.giftedToday.includes(id);
    if (!botGiftDue(d, traitOf(id, d), uid, now, giftedYesterday)) continue;
    due.push({ id, order: mulberry32(hashStr(`${traitOf(id, d)}|${uid}|order|${day}`))() });
  }
  if (!due.length) return me;
  const fresh: Gift[] = due
    .sort((x, y) => x.order - y.order || (x.id < y.id ? -1 : 1))
    .slice(0, room)
    .map(({ id }) => {
      botGifts[id] = day;
      return { id: `${id}-${day}`, from: id, amount: SOCIAL.giftCoins, expiresAt: now + SOCIAL.giftExpiryMs };
    });
  return { ...me, botGifts, inbox: [...me.inbox.filter((g) => g.expiresAt > now), ...fresh].slice(-SOCIAL.inboxMax) };
}

/** Chance, per 10-minute run, that an online bot friend challenges an online player: 2% up to 6%. */
export const challengeChance = (f: number): number => 0.02 + (f - 0.2) * (0.04 / 0.7);

/** Share of a bot's friendliness that becomes a friend request after a match (so the friendliest bot asks about one match in four). */
export const REQUEST_SHARE = 0.28;
/** A player gets at most this many bot friend requests a day, from all bots together, and at most this many waiting unanswered. */
export const BOT_REQUESTS_PER_PLAYER_PER_DAY = 1;
export const BOT_REQUESTS_WAITING_MAX = 5;

/**
 * Does this bot ask `uid` to be friends after their match, and when? Null = no. Seeded per (bot, player), so a bot that
 * decided not to once decides the same way for every later match (and the server only ever keeps one request per pair).
 * The request goes out 5 minutes to about a day later, inside the bot's own play window. `after` is from the player's side.
 */
export function botRequestDue(botId: string, d: BotDoc, uid: string, now: number, after: AfterMatch | null): number | null {
  if (d.lapsed) return null;
  const r = mulberry32(hashStr(`${botId}|${uid}|asks`));
  const p = Math.min(0.6, friendliness(botId) * REQUEST_SHARE + (after && (Math.abs(after.margin) <= 1 || after.won) ? 0.04 : 0));
  if (r() >= p) return null;
  return intoWindow(d, now + 5 * MIN_MS + Math.floor(r() * 20 * HOUR_MS), r);
}
