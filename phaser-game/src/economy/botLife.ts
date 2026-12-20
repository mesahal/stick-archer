/**
 * How a server bot lives over time, as pure functions of (the bot, the clock): play windows in the bot's own country
 * evenings, quiet and busy weeks, skill that moves a little, human-shaped scores and match lengths, and the match
 * slots that make a bot show `match` while it plays (docs/superpowers/plans/2026-12-20-bot-realism-plan.md, Phase 2).
 *
 * Nothing here is stored: every number comes from a hash of fields that never change (`lifeSeed`) and the date, so the
 * same question always gets the same answer. Runtime-only import of `./bots` is avoided on purpose (bots.ts imports this).
 */
import type { Bot, BotDoc } from './bots';
import { botConfig } from './botConfig';
import { DAY_MS } from './economy';
import { hashStr, mulberry32 } from './hash';
import { weekKey } from './league';

export const HOUR_MS = 3_600_000;
export const MIN_MS = 60_000;

/** A seed from fields that never change for a bot (not its name or country, which a rename or a move may change). */
export const lifeSeed = (d: Pick<BotDoc, 'joinedAt' | 'activeFrom' | 'activeHours'>): number => hashStr(`${d.joinedAt}|${d.activeFrom}|${d.activeHours}|life`);
const unit = (...parts: (string | number)[]): number => mulberry32(hashStr(parts.join('|')))();

// ---------------------------------------------------------------------------------------------------- schedules

/** Hours ahead of UTC (a fixed offset: daylight saving moves a window by an hour twice a year, which no one can tell). */
const UTC_OFFSET_H: Record<string, number> = { BD: 6, IN: 5.5, PK: 5, NP: 5.75, LK: 5.5, AE: 4, SA: 3, MY: 8, ID: 7, EG: 2, TR: 3, GB: 0, US: -5 };
/** Fri/Sat weekends (the rest: Sat/Sun). */
const FRI_SAT = new Set(['BD', 'PK', 'AE', 'SA', 'EG']);
/** Local hour a style's evening usually starts. */
const LOCAL_START: Record<BotDoc['style'], number> = { casual: 19, regular: 17.5, grinder: 15 };
/** Share of days a bot does not play at all. */
const SKIP: Record<BotDoc['style'], number> = { casual: 0.35, regular: 0.2, grinder: 0.08 };

export const offsetMs = (country: string): number => (UTC_OFFSET_H[country] ?? 0) * HOUR_MS;

/** [start, end) in ms. */
export type Window = readonly [number, number];

/** The window that belongs to local day `L` (days since the epoch in the bot's own time), or null when the bot skips it. */
function windowOfLocalDay(d: BotDoc, L: number): Window | null {
  const cfg = botConfig();
  if (!cfg.schedule) {
    // The legacy rule: one window per UTC day, always the same hours.
    const start = L * DAY_MS + d.activeFrom * HOUR_MS;
    return [start, start + d.activeHours * HOUR_MS];
  }
  const seed = lifeSeed(d);
  const off = offsetMs(d.country);
  const dow = (((L + 4) % 7) + 7) % 7; // 0 = Sunday (1970-01-01 was a Thursday)
  const weekend = FRI_SAT.has(d.country) ? dow === 5 || dow === 6 : dow === 0 || dow === 6;
  const r = mulberry32(seed ^ Math.imul(L, 0x9e3779b1));
  if (r() < SKIP[d.style] * (weekend ? 0.5 : 1)) return null;
  const base = (seed % 4) - 1; // this bot's habit: an hour or two earlier or later than the style's usual
  const drift = (unit(seed, 'sched', Math.floor(L / 21)) < 0.5 ? 0 : 1) - 0.5; // the habit moves by an hour every few weeks
  const startLocal = LOCAL_START[d.style] + base + drift + (r() - 0.5) * 4 + (weekend ? -1.5 : 0);
  const hours = Math.max(1, Math.min(10, d.activeHours + (r() - 0.5) * 2 + (weekend ? 1 : 0)));
  const start = L * DAY_MS - off + Math.round(startLocal * 4) * 15 * MIN_MS;
  return [start, start + Math.round(hours * 4) * 15 * MIN_MS];
}

/** Every window that could touch [from, to] (windows of the local days around it, in order). */
export function windowsBetween(d: BotDoc, from: number, to: number): Window[] {
  const off = botConfig().schedule ? offsetMs(d.country) : 0;
  const out: Window[] = [];
  for (let L = Math.floor((from + off) / DAY_MS) - 2; L <= Math.floor((to + off) / DAY_MS) + 1; L++) {
    const w = windowOfLocalDay(d, L);
    if (w && w[1] > from && w[0] < to) out.push(w);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Is the bot in a play window at `now`? (A lapsed bot is handled by the callers.) */
export const botActive = (d: BotDoc, now: number): boolean => windowsBetween(d, now, now + 1).some(([s, e]) => s <= now && now < e);

/** When the window the bot is in at `t` closes. Only meaningful while `botActive(d, t)`. */
export function windowEnd(d: BotDoc, t: number): number {
  return Math.max(t, ...windowsBetween(d, t, t + 1).filter(([s, e]) => s <= t && t < e).map(([, e]) => e));
}

/** The start (ms) of the bot's next play window after `t`. */
export function nextWindowStart(d: BotDoc, t: number): number {
  const next = windowsBetween(d, t + 1, t + 14 * DAY_MS).find(([s]) => s > t);
  return next ? next[0] : t + DAY_MS;
}

/** The first moment of the UTC day `day` the bot is around: when its gift to a friend may arrive. */
export function dayOpensAt(d: BotDoc, day: number): number {
  const from = day * DAY_MS;
  const w = windowsBetween(d, from, from + DAY_MS).find(([, e]) => e > from);
  return w ? Math.max(from, w[0]) : from + 12 * HOUR_MS;
}

/** `t` if the bot is playing then, otherwise a random moment in its next window. */
export function intoWindow(d: BotDoc, t: number, r: () => number): number {
  if (botActive(d, t)) return t;
  const start = nextWindowStart(d, t);
  const w = windowsBetween(d, start, start + 1)[0];
  return start + Math.floor(r() * Math.max(HOUR_MS, w ? w[1] - w[0] : d.activeHours * HOUR_MS));
}

// ---------------------------------------------------------------------------------------------------- weeks

/** 1 on an ordinary week; 0.3–1.7 otherwise, with about one week in twelve nearly empty. */
export function weekFactor(d: BotDoc, now: number): number {
  if (!botConfig().rhythm) return 1;
  const r = mulberry32(hashStr(`${lifeSeed(d)}|rhythm|${weekKey(now)}`));
  if (r() < 0.08) return 0.05 + r() * 0.1;
  return 0.3 + r() * 1.4;
}

/** Where a bot's win chance can end up after form and drift (the style table in game/playStyle.ts runs from 0.10 to 0.92). */
export const SKILL_LOW = 0.06;
export const SKILL_HIGH = 0.95;
const MAX_DRIFT = 0.04;
/** A bounded walk, one step a week, replayed from 12 weeks back so any week's value needs no stored state. */
function driftOf(d: BotDoc, now: number): number {
  const wk = Math.floor((Math.floor(now / DAY_MS) + 3) / 7);
  const seed = lifeSeed(d);
  let x = 0;
  for (let w = wk - 12; w <= wk; w++) x = Math.max(-MAX_DRIFT, Math.min(MAX_DRIFT, x + (unit(seed, 'drift', w) - 0.5) * 0.03));
  return x;
}

/** How many of the bot's most recent matches in a row were lost. */
const lossStreak = (d: BotDoc): number => {
  let n = 0;
  for (const m of d.recent ?? []) {
    if (m.won) break;
    n++;
  }
  return n;
};

/** The chance this bot wins a match right now: its stored skill, moved by the week's drift, a fresh level-up and a losing streak. */
export function effectiveSkill(d: BotDoc, now: number): number {
  if (!botConfig().drift) return d.skill;
  let s = d.skill + driftOf(d, now);
  if (d.levelUpAt && now - d.levelUpAt < 3 * DAY_MS) s += 0.02;
  const streak = lossStreak(d);
  if (streak >= 3) s -= streak >= 5 ? 0.03 : 0.015;
  return Math.max(SKILL_LOW, Math.min(SKILL_HIGH, s));
}

/** The skill number put on the wire for a live bot match: the real value, blurred, so it is not the roster's number. */
export function skillOnTheWire(d: BotDoc, now: number, rng: () => number): number {
  return Math.round(Math.max(SKILL_LOW, Math.min(SKILL_HIGH, effectiveSkill(d, now) + (rng() - 0.5) * 0.03)) * 100) / 100;
}

// ---------------------------------------------------------------------------------------------------- matches

/**
 * What a finished match looks like. Distribution of the loser's points in a first-to-5 duel: close games are the most
 * common and a shutout is rare. These are modelled numbers, not measured ones: the game had no real players when this
 * was written (docs/superpowers/plans/2026-12-20-bot-realism-plan.md T0.3); `functions/test/fixtures/human-stats.json`
 * is where measured numbers go once there are some.
 */
export const LOSER_POINTS_WEIGHTS = [0.08, 0.17, 0.25, 0.28, 0.22] as const;
/** Share of matches one side leaves early (short, but recorded as a normal win for the other side). */
export const ABANDON_SHARE = 0.04;

export function loserPoints(rng: () => number): number {
  if (!botConfig().scores) return Math.floor(rng() * 5);
  let r = rng();
  for (let i = 0; i < LOSER_POINTS_WEIGHTS.length; i++) {
    r -= LOSER_POINTS_WEIGHTS[i]!;
    if (r < 0) return i;
  }
  return 4;
}

/** Minutes a background match takes: usually 3–7, sometimes long, an abandoned one short. */
export function matchMinutes(rng: () => number, scoreGap: number): number {
  if (!botConfig().scores) return 5;
  if (rng() < ABANDON_SHARE) return 1 + rng() * 1.5;
  const base = 3 + rng() * 3.5 + (scoreGap <= 1 ? 1.5 : 0) + (rng() < 0.08 ? 4 + rng() * 5 : 0);
  return Math.round(base * 10) / 10;
}

/** `matches a bot starts in an hour`, before the week's rhythm. */
export function baseMatchesPerHour(d: BotDoc, rng: () => number): number {
  return d.style === 'grinder' ? 1 + (rng() < 0.4 ? 1 : 0) : d.style === 'regular' ? (rng() < 0.6 ? 1 : 0) + (rng() < 0.15 ? 1 : 0) : rng() < 0.3 ? 1 : 0;
}

/** A planned background match: bot `a` against bot `b`, from `start` to `end`; `sa`/`sb` are their final scores. */
export interface Slot {
  a: string;
  b: string;
  start: number;
  end: number;
  sa: number;
  sb: number;
}

const overlaps = (s: Slot, id: string, start: number, end: number) => (s.a === id || s.b === id) && s.start < end && start < s.end;

/**
 * The background matches of one hour, decided up front from the hour alone, so a profile can say "in a match" during a
 * slot and the hourly job can later record exactly that match. `bots` must be in roster order. A bot is never in two
 * slots at once.
 */
export function planHour(bots: readonly Bot[], hourStart: number): Slot[] {
  const rng = mulberry32(hashStr(`plan|${hourStart}`));
  const hourEnd = hourStart + HOUR_MS;
  const windows = new Map<string, Window | null>();
  for (const b of bots) {
    if (b.doc.lapsed) { windows.set(b.id, null); continue; }
    const ws = windowsBetween(b.doc, hourStart, hourEnd);
    windows.set(b.id, ws.length ? [Math.max(hourStart, ws[0]![0]), Math.min(hourEnd, ws[ws.length - 1]![1])] : null);
  }
  const awake = bots.filter((b) => windows.get(b.id));
  const slots: Slot[] = [];
  for (const me of awake) {
    // A match involves two bots, so each one starts about half of its hourly share.
    const n = Math.floor((baseMatchesPerHour(me.doc, rng) * weekFactor(me.doc, hourStart)) / 2 + rng());
    for (let i = 0; i < n; i++) {
      const w = windows.get(me.id)!;
      const others = awake.filter((o) => o.id !== me.id);
      if (!others.length) break;
      const other = others[Math.floor(rng() * others.length)]!;
      const ow = windows.get(other.id)!;
      const lo = Math.max(w[0], ow[0]);
      const hi = Math.min(w[1], ow[1]);
      const aWins = rng() < effectiveSkill(me.doc, hourStart) / (effectiveSkill(me.doc, hourStart) + effectiveSkill(other.doc, hourStart));
      const lose = loserPoints(rng);
      const minutes = matchMinutes(rng, 5 - lose);
      const len = Math.round(minutes * MIN_MS);
      if (hi - lo < len) continue;
      const start = lo + Math.floor(rng() * Math.max(1, hi - lo - len));
      const end = start + len;
      if (slots.some((s) => overlaps(s, me.id, start, end) || overlaps(s, other.id, start, end))) continue;
      slots.push({ a: me.id, b: other.id, start, end, sa: aWins ? 5 : lose, sb: aWins ? lose : 5 });
    }
  }
  return slots.sort((x, y) => x.start - y.start);
}

/** The slot a bot is playing at `now`, from a plan. */
export const slotOf = (plan: readonly Slot[] | undefined, id: string, now: number): Slot | null =>
  plan?.find((s) => (s.a === id || s.b === id) && s.start <= now && now < s.end) ?? null;
