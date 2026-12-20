/**
 * The bot roster over time (config/bots `rosterGrowth`, OFF by default; plan T3.2): new accounts join every few days,
 * a few stop playing for good, a very few rename once. Pure: the dice are hashes of (bot, day), so a re-run of an hour
 * decides the same thing. The functions that store the results are in functions/src/botGrowth.ts.
 */
import { BotDoc, BotStyle, rebalanceSkill } from './bots';
import { lifeSeed } from './botLife';
import { DAY_MS } from './economy';
import { hashStr, mulberry32 } from './hash';
import { NAME_ADJ, NAME_NOUN } from '../state/names';
import { MatchEntry } from './profile';

/** The roster never grows past this. */
export const ROSTER_CAP = 150;
/** One new account on about one day in four (every 3–5 days), at most one a day. */
export const JOIN_DAY_CHANCE = 0.25;
/** Per bot per day: stops playing for good (about one bot a month out of 60), renames once (one in a few months). */
export const LAPSE_DAY_CHANCE = 0.0006;
export const RENAME_DAY_CHANCE = 0.0004;
/** A bot must be this old before it can lapse or rename. */
export const MIN_AGE_DAYS = 21;

const FIRST = ['Rafi', 'Tanvir', 'Sami', 'Imran', 'Lina', 'Nadia', 'Rizwan', 'Faisal', 'Mehedi', 'Ariyan', 'Kabir', 'Nayeem', 'Arif', 'Sadia', 'Hasib', 'Rohan', 'Tasin', 'Shuvo', 'Mim', 'Tuhin', 'Joy', 'Anika', 'Rumi', 'Sajid', 'Tamim', 'Raisa', 'Fahim', 'Nabil', 'Zaid', 'Mahi', 'Sifat', 'Ayman'];
const COUNTRIES = ['BD', 'BD', 'BD', 'BD', 'IN', 'IN', 'IN', 'PK', 'PK', 'NP', 'LK', 'AE', 'SA', 'MY', 'ID', 'EG', 'TR', 'GB', 'US'];

const unit = (...parts: (string | number)[]): number => mulberry32(hashStr(parts.join('|')))();

/** A new handle that no other bot has: a mix of the shapes real players pick. */
export function newBotName(r: () => number, taken: ReadonlySet<string>): string {
  for (let i = 0; i < 50; i++) {
    const k = r();
    const first = FIRST[Math.floor(r() * FIRST.length)]!;
    const n = 1 + Math.floor(r() * 99);
    const name = k < 0.4
      ? `${NAME_ADJ[Math.floor(r() * NAME_ADJ.length)]}${NAME_NOUN[Math.floor(r() * NAME_NOUN.length)]}${10 + Math.floor(r() * 890)}`
      : k < 0.6 ? `${first}_${String(n).padStart(2, '0')}` : k < 0.75 ? `${first}${n}` : k < 0.88 ? `${first}.${['bd', 'x', 'k', 'r'][Math.floor(r() * 4)]}` : `${first.toLowerCase()}${n}`;
    if (!taken.has(name)) return name;
  }
  return `Archer${Math.floor(r() * 1e6)}`;
}

/** Does a new account join on this UTC day? (The caller also checks the cap and that none has joined today.) */
export const joinsOnDay = (day: number): boolean => unit('bot-join', day) < JOIN_DAY_CHANCE;

/** The hour (UTC) a new account is made on a day it joins. */
export const joinHour = (day: number): number => Math.floor(unit('bot-join-hour', day) * 24);

/**
 * A brand-new account: level 1–3, a handful of matches, joined just now. It then levels up by playing like the others.
 * (The plan said level 1–6; an account created minutes ago at level 6 is a tell, so new ones start low.)
 */
export function makeGrownBot(now: number, r: () => number, taken: ReadonlySet<string>, opponents: readonly string[]): BotDoc {
  const style: BotStyle = r() < 0.55 ? 'casual' : r() < 0.8 ? 'regular' : 'grinder';
  const level = r() < 0.6 ? 1 : r() < 0.75 ? 2 : 3;
  const matches = level === 1 ? Math.floor(r() * 4) : level === 2 ? 4 + Math.floor(r() * 6) : 10 + Math.floor(r() * 8);
  const skill = Math.round((0.42 + r() * 0.2) * 100) / 100;
  const wins = Math.round(matches * skill);
  const recent: MatchEntry[] = [];
  let at = now - 20 * 60_000;
  for (let i = 0; i < Math.min(matches, 10); i++) {
    const won = i < wins || r() < skill;
    const lose = Math.floor(r() * 5);
    recent.push({ opponent: opponents.length ? opponents[Math.floor(r() * opponents.length)]! : 'Archer', scores: won ? [5, lose] : [lose, 5], won, at });
    at -= Math.floor((6 + r() * 25) * 60_000);
  }
  const doc: BotDoc = {
    name: newBotName(r, taken),
    country: COUNTRIES[Math.floor(r() * COUNTRIES.length)]!,
    level,
    xp: Math.floor(r() * 30),
    character: 'adventurer',
    archerLevel: 1,
    wins,
    losses: matches - wins,
    style,
    skill,
    activeFrom: Math.floor(r() * 24),
    activeHours: style === 'grinder' ? 6 + Math.floor(r() * 4) : style === 'regular' ? 3 + Math.floor(r() * 4) : 2 + Math.floor(r() * 3),
    lastSeen: now,
    week: '',
    weekWins: 0,
    weekCoins: 0,
    lastWinAt: 0,
    joinedAt: now,
    recent,
    headshots: Math.round(wins * (1.5 + r() * 1.5)),
    flawless: 0,
    lapsed: false,
    pending: {},
    coinsEarned: 0,
  };
  // A new account is anywhere on the scale too: some start out strong, some weak.
  return rebalanceSkill(doc);
}

const ageDays = (d: BotDoc, now: number) => (now - d.joinedAt) / DAY_MS;
/** The one hour of its day this bot is "decided" in, so a day's dice are rolled once, not 24 times. */
const decisionHour = (d: BotDoc) => lifeSeed(d) % 24;

/** Does this bot stop playing for good today? Evaluated only in the bot's decision hour. */
export function lapsesNow(d: BotDoc, now: number): boolean {
  if (d.lapsed || ageDays(d, now) < MIN_AGE_DAYS || new Date(now).getUTCHours() !== decisionHour(d)) return false;
  return unit(lifeSeed(d), 'lapse', Math.floor(now / DAY_MS)) < LAPSE_DAY_CHANCE;
}

/** Does this bot rename itself today? Once only. */
export function renamesNow(d: BotDoc, now: number): boolean {
  if (d.lapsed || d.renamedAt || ageDays(d, now) < MIN_AGE_DAYS || new Date(now).getUTCHours() !== (decisionHour(d) + 1) % 24) return false;
  return unit(lifeSeed(d), 'rename', Math.floor(now / DAY_MS)) < RENAME_DAY_CHANCE;
}
