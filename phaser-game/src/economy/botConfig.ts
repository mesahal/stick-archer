/**
 * The switches in Firestore `config/bots` (admin panel → Settings → Server bots). One pure module shared by the bot code
 * and the admin function, so the two cannot disagree about the keys.
 *
 * Two kinds (docs/superpowers/plans/2026-12-20-bot-realism-plan.md, principle 3):
 *  - Invisible realism fixes are ON unless the doc says exactly false: a missing doc or key must never switch them off.
 *  - Behaviour a player can see in a new way (`friendRequests`, `rosterGrowth`) is OFF unless the doc says exactly true.
 * `paused` is not a switch: the re-key sets and clears it (functions/src/rekey.ts) and the admin panel never writes it.
 */
export interface BotConfig {
  /** A bot shows `match` on its profile while it plays a background match. */
  presenceMatch: boolean;
  /** Play windows follow the bot's country evenings and vary by day, instead of one fixed UTC window for life. */
  schedule: boolean;
  /** Skill moves a little from week to week (and after level-ups and losing streaks). */
  drift: boolean;
  /** Background scores, abandons and match lengths follow human-like shapes. */
  scores: boolean;
  /** Some weeks a bot plays a lot, some barely at all. */
  rhythm: boolean;
  /** A bot sometimes switches its main archer between weeks. */
  archers: boolean;
  /** Bots may send friend requests to players they played. OFF by default. */
  friendRequests: boolean;
  /** New bots join over time, a few stop playing, a few rename. OFF by default. */
  rosterGrowth: boolean;
}

export const BOT_CONFIG_KEYS = ['presenceMatch', 'schedule', 'drift', 'scores', 'rhythm', 'archers', 'friendRequests', 'rosterGrowth'] as const satisfies readonly (keyof BotConfig)[];
/** Off by default: reaches players in a way they have not seen before. */
export const BOT_CONFIG_OFF_BY_DEFAULT = ['friendRequests', 'rosterGrowth'] as const;

export const DEFAULT_BOT_CONFIG: BotConfig = {
  presenceMatch: true, schedule: true, drift: true, scores: true, rhythm: true, archers: true,
  friendRequests: false, rosterGrowth: false,
};

/** Every behaviour as it was before the realism work (tests of the old rules use this). */
export const LEGACY_BOT_CONFIG: BotConfig = {
  presenceMatch: false, schedule: false, drift: false, scores: false, rhythm: false, archers: false,
  friendRequests: false, rosterGrowth: false,
};

export function readBotConfig(raw: unknown): BotConfig {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_BOT_CONFIG };
  for (const k of BOT_CONFIG_KEYS) {
    const off = (BOT_CONFIG_OFF_BY_DEFAULT as readonly string[]).includes(k);
    out[k] = off ? o[k] === true : o[k] !== false;
  }
  return out;
}

let active: BotConfig = DEFAULT_BOT_CONFIG;
/**
 * The config the pure bot functions read. The server sets it at the start of every request and job (botConfig in
 * functions/src/roster.ts), so a switch in the admin panel takes effect within a minute; tests set it directly.
 */
export const botConfig = (): BotConfig => active;
export function setBotConfig(c: BotConfig) {
  active = c;
}

/** The share of the weekly board's top 20 that bots hold above which the admin panel and the hourly job say so. */
export const BOT_BOARD_ALERT_SHARE = 0.6;
