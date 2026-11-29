/**
 * Anti-cheat v2 rules, pure (docs/superpowers/specs/2026-11-29-anti-cheat-v2-design.md):
 * Play Integrity verdicts, cheat detection over the bot-match log, and the per-opponent limit.
 * The `eco` function (via protocol.ts) is the only caller that decides payouts with them.
 */

export type IntegrityMode = 'off' | 'log' | 'enforce';
export interface AntiCheatConfig { integrity: IntegrityMode; detect: 'log' | 'enforce'; pairLimit: number }
export const DEFAULT_ANTICHEAT: AntiCheatConfig = { integrity: 'log', detect: 'enforce', pairLimit: 3 };

/** config/anticheat as edited in the Firebase console; anything missing or invalid = the default. */
export function readConfig(raw: unknown): AntiCheatConfig {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_ANTICHEAT;
  return {
    integrity: r.integrity === 'off' || r.integrity === 'log' || r.integrity === 'enforce' ? r.integrity : d.integrity,
    detect: r.detect === 'log' || r.detect === 'enforce' ? r.detect : d.detect,
    pairLimit: typeof r.pairLimit === 'number' && Number.isInteger(r.pairLimit) && r.pairLimit >= 1 ? r.pairLimit : d.pairLimit,
  };
}

// ── Play Integrity ──────────────────────────────────────────────────────────
export type IntegrityVerdict = 'ok' | 'fail' | 'missing';
export interface IntegrityResult { verdict: IntegrityVerdict; reason: string }
export interface DecodedPayload {
  requestDetails?: { requestPackageName?: string; requestHash?: string; timestampMillis?: string | number };
  appIntegrity?: { appRecognitionVerdict?: string };
  deviceIntegrity?: { deviceRecognitionVerdict?: string[] };
}
export const PACKAGE_NAME = 'com.mdsahal.stickarcher';
export const TOKEN_MAX_AGE_MS = 5 * 60_000;

/** The five checks, in order; the first one that fails is the reason. null payload = 'missing'. */
export function judgeIntegrity(p: DecodedPayload | null, expectedHash: string, now: number): IntegrityResult {
  if (!p) return { verdict: 'missing', reason: 'none' };
  const rd = p.requestDetails ?? {};
  if (rd.requestPackageName !== PACKAGE_NAME) return { verdict: 'fail', reason: 'package' };
  if (rd.requestHash !== expectedHash) return { verdict: 'fail', reason: 'hash' };
  const at = Number(rd.timestampMillis);
  if (!Number.isFinite(at) || now - at > TOKEN_MAX_AGE_MS) return { verdict: 'fail', reason: 'stale' };
  if (p.appIntegrity?.appRecognitionVerdict !== 'PLAY_RECOGNIZED') return { verdict: 'fail', reason: 'app' };
  if (!(p.deviceIntegrity?.deviceRecognitionVerdict ?? []).includes('MEETS_DEVICE_INTEGRITY')) return { verdict: 'fail', reason: 'device' };
  return { verdict: 'ok', reason: 'ok' };
}

// ── Per-opponent limit ──────────────────────────────────────────────────────
/** Paid matches per opponent (player uid or server-bot id) on one UTC day. */
export interface Pairs { day: number; n: Record<string, number> }
export const pairsToday = (p: Pairs | undefined, day: number): Pairs => (p && p.day === day ? p : { day, n: {} });
export const pairCapped = (p: Pairs, opp: string, limit: number) => (p.n[opp] ?? 0) >= limit;
export const countPair = (p: Pairs, opp: string): Pairs => ({ day: p.day, n: { ...p.n, [opp]: (p.n[opp] ?? 0) + 1 } });

// ── Cheat detection over paid bot matches ───────────────────────────────────
export interface BotLogEntry { at: number; won: boolean; scores: [number, number]; ms: number; headshots: number }
/** 31 so "more than 30 in an hour" is visible. */
export const BOT_LOG_MAX = 31;
export const RATE_WINDOW_MS = 3_600_000;
export const RATE_MAX = 30;
export const PERFECT_RUN = 20;
export const PERFECT_MAX_MS = 40_000;

export const logBotMatch = (log: BotLogEntry[] | undefined, e: BotLogEntry): BotLogEntry[] => [...(log ?? []), e].slice(-BOT_LOG_MAX);

/** 'rate' | 'perfect' when no human could have played like this; null otherwise. `log` includes the match just reported. */
export function detectCheat(log: BotLogEntry[], now: number): string | null {
  if (log.filter((e) => e.at > now - RATE_WINDOW_MS).length > RATE_MAX) return 'rate';
  const last = log.slice(-PERFECT_RUN);
  if (last.length === PERFECT_RUN && last.every((e) => e.won && e.scores[0] === 5 && e.scores[1] === 0 && e.ms < PERFECT_MAX_MS)) return 'perfect';
  return null;
}

export interface Flag { until: number; reason: string }
export const FLAG_MS = 7 * 86_400_000;
export const activeFlag = (flag: Flag | undefined, now: number): Flag | null => (flag && flag.until > now ? flag : null);

/** Why a paid match was cut to XP only. */
export type Limit = 'pair' | 'flag' | 'integrity';
