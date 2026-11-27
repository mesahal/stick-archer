import { CharacterId, Difficulty, ECONOMY } from '../config';

/**
 * Local profile + settings, persisted to localStorage. Every access is wrapped: storage can be
 * blocked (private mode, embedded previews) and the game must still run on defaults.
 */

export interface Profile {
  coins: number;
  gems: number;
  level: number;
  xp: number;
  wins: number;
  losses: number;
  character: CharacterId;
  difficulty: Difficulty;
  lastHourlyClaim: number; // epoch ms, 0 = never
  last12hClaim: number;
}

export interface Settings {
  sfx: number; // 0..1
  music: number;
  vibration: boolean;
  muted: boolean;
  aimAssist: boolean;
}

const PROFILE_KEY = 'stickarcher.profile.v1';
const SETTINGS_KEY = 'stickarcher.settings.v1';

const DEFAULT_PROFILE: Profile = {
  coins: 250,
  gems: 5,
  level: 1,
  xp: 0,
  wins: 0,
  losses: 0,
  character: 'adventurer',
  difficulty: 'normal',
  lastHourlyClaim: 0,
  last12hClaim: 0,
};

const DEFAULT_SETTINGS: Settings = { sfx: 1, music: 0.4, vibration: true, muted: false, aimAssist: true };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...fallback };
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return { ...fallback };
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
export const settings: Settings = load(SETTINGS_KEY, DEFAULT_SETTINGS);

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

/** XP needed to go from level L to L+1 — Unity ProfileManager curve. */
export const xpToAdvance = (level: number) => 100 + (level - 1) * 50;

export interface MatchRewards {
  coins: number;
  xp: number;
  levelsGained: number;
  levelUpCoins: number;
}

export function grantMatchRewards(won: boolean): MatchRewards {
  const coins = ECONOMY.coinsPerMatch + (won ? ECONOMY.coinsPerWin : 0);
  const xp = ECONOMY.xpPerMatch + (won ? ECONOMY.xpPerWin : 0);
  profile.coins += coins;
  if (won) profile.wins++;
  else profile.losses++;

  let levelsGained = 0;
  let levelUpCoins = 0;
  profile.xp += xp;
  while (profile.xp >= xpToAdvance(profile.level)) {
    profile.xp -= xpToAdvance(profile.level);
    profile.level++;
    levelsGained++;
    const bonus = 50 * profile.level;
    levelUpCoins += bonus;
    profile.coins += bonus;
  }
  commitProfile();
  return { coins, xp, levelsGained, levelUpCoins };
}

export type ChestKind = 'hourly' | 'twelve';

export function chestRemainingMs(kind: ChestKind, now = Date.now()): number {
  const last = kind === 'hourly' ? profile.lastHourlyClaim : profile.last12hClaim;
  const cd = kind === 'hourly' ? ECONOMY.hourlyCooldownMs : ECONOMY.twelveCooldownMs;
  return Math.max(0, last + cd - now);
}

export const canClaim = (kind: ChestKind) => chestRemainingMs(kind) === 0;
export const hasClaimableChest = () => canClaim('hourly') || canClaim('twelve');

export function claimChest(kind: ChestKind): boolean {
  if (!canClaim(kind)) return false;
  if (kind === 'hourly') {
    profile.coins += ECONOMY.hourlyCoins;
    profile.lastHourlyClaim = Date.now();
  } else {
    profile.coins += ECONOMY.twelveCoins;
    profile.gems += ECONOMY.twelveGems;
    profile.last12hClaim = Date.now();
  }
  commitProfile();
  return true;
}

export function resetProgress() {
  Object.assign(profile, DEFAULT_PROFILE, { character: profile.character, difficulty: profile.difficulty });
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
