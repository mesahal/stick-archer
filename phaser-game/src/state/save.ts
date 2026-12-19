import { CharacterId, Difficulty, ECONOMY } from '../config';
import { NAME_ADJ, NAME_NOUN } from './names';
import { defaultEco, EcoState, MatchEvent, migrateEco, xpToAdvance } from '../economy/economy';
import { guessCountry } from './country';
import { STARTING } from '../economy/snapshot';
import { ARCHERS } from '../economy/data';
import { conform } from './conform';

/**
 * Local profile + settings, persisted to localStorage. Every access is wrapped: storage can be
 * blocked (private mode, embedded previews) and the game must still run on defaults.
 */

export interface Profile {
  coins: number;
  gems: number;
  level: number;
  /** XP into the current level (derived from totalXp). */
  xp: number;
  /** All XP ever earned. Level and xp are derived from it, so cloud saves can merge it by adding. */
  totalXp: number;
  wins: number;
  losses: number;
  character: CharacterId;
  difficulty: Difficulty;
  lastHourlyClaim: number; // epoch ms, 0 = never
  last12hClaim: number;
  /** Online match in progress; still set on next launch = the app was closed mid-match (C6). */
  activeMatchId: string | null;
  /** Recent match ids already paid out, so a result screen reload can't pay twice (P1). */
  rewardedMatchIds: string[];
  /** Stable player id until Firebase sign-in provides one. */
  localUid: string;
  displayName: string;
  /** ISO country code for "Playing for" on the Profile popup ('' = not set). Device-only for now. */
  country: string;
  /** Roster, chests, deals, challenges, achievements (src/economy). */
  eco: EcoState;
  /** Offline match reports waiting for the server (max 20). */
  pendingMatches: MatchEvent[];
  /** Last 20 online/friendly opponents, newest first (FRIENDS → REQUESTS → ADD). */
  recentOpponents: { uid: string; name: string }[];
}

export interface Settings {
  sfx: number; // 0..1
  vibration: boolean;
  muted: boolean;
  aimAssist: boolean;
  /** Pennant and leaves that show the wind's direction and rough strength (DECISIONS "Wind tells"). */
  windCues: boolean;
  /** Duck prototype in practice matches (DECISIONS "Duck prototype"). Off by default. */
  duckPrototype: boolean;
}

/**
 * `?profile=NAME` in the URL gives that tab its own save — lets two tabs on one machine play an
 * online duel against each other as different players (development/testing).
 */
const PROFILE_SLOT = (() => {
  try {
    const p = new URLSearchParams(globalThis.location?.search ?? '').get('profile');
    return p ? `.${p.replace(/[^\w-]/g, '')}` : '';
  } catch {
    return '';
  }
})();
const PROFILE_KEY = `stickarcher.profile.v1${PROFILE_SLOT}`;
const SETTINGS_KEY = 'stickarcher.settings.v1';

const DEFAULT_PROFILE: Profile = {
  coins: STARTING.coins,
  gems: STARTING.gems,
  level: 1,
  xp: 0,
  totalXp: 0,
  wins: 0,
  losses: 0,
  character: 'adventurer',
  difficulty: 'normal',
  lastHourlyClaim: 0,
  last12hClaim: 0,
  activeMatchId: null,
  rewardedMatchIds: [],
  localUid: '',
  displayName: '',
  country: '',
  eco: defaultEco(),
  pendingMatches: [],
  recentOpponents: [],
};

export const DEFAULT_SETTINGS: Settings = { sfx: 1, vibration: true, muted: false, aimAssist: true, windCues: true, duckPrototype: false };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return conform(undefined, fallback);
    // Valid JSON can still hold the wrong types (QA B4): fit it to the defaults' shape.
    return conform(JSON.parse(raw), fallback);
  } catch {
    return conform(undefined, fallback);
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — keep playing on in-memory state */
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();

export const profile: Profile = load(PROFILE_KEY, DEFAULT_PROFILE);
if (!(profile.character in ARCHERS)) profile.character = 'adventurer';
// Saves from before the roster: owning whichever character was selected, plus the new fields.
profile.eco = migrateEco(profile.eco, profile.character === 'soldier');
// Saves from before totalXp existed: rebuild it from level + xp.
if (!profile.totalXp && (profile.level > 1 || profile.xp > 0)) profile.totalXp = totalXpFor(profile.level, profile.xp);
export const settings: Settings = load(SETTINGS_KEY, DEFAULT_SETTINGS);
// First guess at the player's country from the browser language ("en-BD"); they can change it.
if (!profile.country && typeof navigator !== 'undefined') profile.country = guessCountry(navigator.languages ?? [navigator.language]);

export function onProfileChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function commitProfile() {
  save(PROFILE_KEY, profile);
  listeners.forEach((fn) => fn());
}

export function commitSettings() {
  save(SETTINGS_KEY, settings);
}

/** XP needed to go from level L to L+1: one curve for the device and the server (economy.ts). */
export { xpToAdvance };

/** Level and in-level XP for a lifetime XP total. */
export function levelFromTotalXp(total: number): { level: number; xp: number } {
  let level = 1;
  let xp = Math.max(0, Math.floor(total));
  while (xp >= xpToAdvance(level)) {
    xp -= xpToAdvance(level);
    level++;
  }
  return { level, xp };
}

export function totalXpFor(level: number, xp: number) {
  let total = xp;
  for (let l = 1; l < level; l++) total += xpToAdvance(l);
  return total;
}

/**
 * Server clock correction (set by cloud sync), so chest cooldowns can't be skipped by changing
 * the phone's date.
 */
let clockOffsetMs = 0;
export function setClockOffset(ms: number) {
  clockOffsetMs = ms;
}
export const nowMs = () => Date.now() + clockOffsetMs;

export function chestRemainingMs(now = nowMs()): number {
  return Math.max(0, profile.lastHourlyClaim + ECONOMY.hourlyCooldownMs - now);
}

export const canClaim = () => chestRemainingMs() === 0;
export const hasClaimableChest = () => canClaim();

export function resetProgress() {
  Object.assign(profile, DEFAULT_PROFILE, {
    eco: defaultEco(),
    pendingMatches: [],
    character: 'adventurer',
    difficulty: profile.difficulty,
    localUid: profile.localUid,
    displayName: profile.displayName,
  });
  commitProfile();
}

/** Back to a brand-new player (sign out / account deleted): new id and name too (A2, A5). */
export function resetToFreshGuest() {
  Object.assign(profile, DEFAULT_PROFILE, { rewardedMatchIds: [], eco: defaultEco(), pendingMatches: [] });
  ensureIdentity();
  commitProfile();
}

export function formatCountdown(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m ${sec}s`;
}

export const formatNumber = (n: number) => n.toLocaleString('en-US');

/** Remember an online opponent for "Add a recent opponent" (ECONOMY.md §10). */
export function rememberOpponent(uid: string, name: string) {
  if (!uid) return;
  profile.recentOpponents = [{ uid, name }, ...(profile.recentOpponents ?? []).filter((o) => o.uid !== uid)].slice(0, 20);
  commitProfile();
}

/** Mark an online match as running (cleared when its result is recorded). */
export function markActiveMatch(matchId: string) {
  profile.activeMatchId = matchId;
  commitProfile();
}

/**
 * The match's result has been handed over (sent to the server, or queued for it). Signed in, the
 * local engine never sees the report, so this is what clears the marker — without it a win the
 * server was still holding turned into an abandoned loss on the next launch (QA B8).
 */
export function clearActiveMatch(matchId: string | undefined) {
  if (!matchId || profile.activeMatchId !== matchId) return;
  profile.activeMatchId = null;
  commitProfile();
}

/** Leaving or losing the connection: a loss, no coins or XP (C4, C6). Idempotent per match. */
export function recordAbandon(matchId: string) {
  if (profile.rewardedMatchIds.includes(matchId)) return;
  profile.rewardedMatchIds = [...profile.rewardedMatchIds, matchId].slice(-30);
  profile.losses++;
  if (profile.activeMatchId === matchId) profile.activeMatchId = null;
  commitProfile();
}

/**
 * On launch: an online match still marked active means the app was closed mid-match (C6).
 * Records the loss locally and returns its id (the caller queues it for the server), else null.
 */
export function settleAbandonedMatch(): string | null {
  const id = profile.activeMatchId;
  if (!id) return null;
  recordAbandon(id);
  return id;
}

const ADJ = NAME_ADJ;
const NOUN = NAME_NOUN;

/** A stable id and display name for this install (replaced by the Firebase account later). */
export function ensureIdentity() {
  if (profile.localUid && profile.displayName) return;
  const rnd = () => Math.random().toString(36).slice(2, 10);
  profile.localUid ||= `local-${rnd()}${rnd()}`;
  profile.displayName ||= `${ADJ[Math.floor(Math.random() * ADJ.length)]}${NOUN[Math.floor(Math.random() * NOUN.length)]}${Math.floor(Math.random() * 90 + 10)}`;
  commitProfile();
}

export function randomPlayerName() {
  return `${ADJ[Math.floor(Math.random() * ADJ.length)]}${NOUN[Math.floor(Math.random() * NOUN.length)]}${Math.floor(Math.random() * 900 + 100)}`;
}
