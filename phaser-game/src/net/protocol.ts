import type { CharacterId } from '../config';
import type { Vec } from '../util/math';
import type { ZoneName } from '../game/ballistics';
import type { ArrowId, BowId } from '../economy/data';
import type { AbilityId } from '../game/abilities';

/**
 * Online duel wire protocol (docs/ONLINE_AND_ACCOUNTS.md §2). Bump PROTOCOL_VERSION on any
 * incompatible change — players on different versions are never matched (edge case M4).
 */
// sa-2 (2026-11-28): archers 20% bigger (geometry.ts FIGURE_UNITS) — hit zones differ from sa-1.
// sa-3 (2026-11-30): bows and arrows (ECONOMY.md §4.6) change damage, draw, arrow speed and wind.
// sa-4 (2026-12-16): archer abilities — fire carries `ability`, hit carries `meters`, new `meter` message.
// sa-5 (2026-12-19): Sit — new `sit` message, roundStart carries `sit` (the host's game-wide switch).
export const PROTOCOL_VERSION = 'sa-5';

/** Seconds a dropped player has to come back before forfeiting (C1–C5). */
export const PLAYER_TTL_MS = 15_000;
/**
 * Searching alone this long starts the (disguised) bot match (M1). Drawn fresh for every search, skewed toward the
 * short end with a tail of longer searches, like a real queue: it must never be the same wait twice.
 */
export const BOT_FALLBACK_MIN_MS = 8_000;
export const BOT_FALLBACK_MAX_MS = 28_000;
export function botFallbackMs(rand: () => number = Math.random) {
  return Math.round(BOT_FALLBACK_MIN_MS + (BOT_FALLBACK_MAX_MS - BOT_FALLBACK_MIN_MS) * rand() ** 2.5);
}
/** Lead time between ROUND_START and the round going live, so both phones start together. */
export const ROUND_LEAD_MS = 1_600;
/** After the first kill, arrows already in flight may still land; a second kill in this window is a draw (G1). */
export const DRAW_WINDOW_MS = 1_500;
/** Rematch offers expire after this (P3). */
export const REMATCH_TIMEOUT_MS = 15_000;
/** Shots faster than this or closer together than this are rejected by the host (G5). */
export const MAX_SHOT_SPEED = 18.05;
export const MIN_SHOT_INTERVAL_MS = 250;

export interface PeerProfile {
  uid: string;
  name: string;
  level: number;
  character: CharacterId;
  /** The archer's upgrade level — sets its health and damage (ECONOMY.md §4). As claimed by the
   *  player; replaced by the verified level once their signed loadout is checked. */
  archerLevel?: number;
  /** Equipped bow and arrow (ECONOMY.md §4.6), as claimed; replaced by the verified ones like archerLevel. */
  bow?: BowId;
  arrow?: ArrowId;
  /** Server-signed {uid, archer, level} (anti-cheat spec §4); absent without accounts. */
  loadout?: string;
}

/** Seat 0 is the left platform in canonical (host) coordinates; seat 1 the right. */
export type Seat = 0 | 1;

export type NetMsg =
  | { t: 'hello'; profile: PeerProfile; proto: string }
  /** `sit`: whether Sit is on this round (the host's admin switch, so both phones agree). */
  | { t: 'roundStart'; round: number; seed: number; startAt: number; scores: [number, number]; sit?: boolean }
  | { t: 'charge'; seat: Seat; on: boolean; round: number }
  /** A player sat down (`down`) or let go. The host checks it against the Sit rules (game/duck.ts). */
  | { t: 'sit'; seat: Seat; down: boolean; round: number }
  | { t: 'fire'; seat: Seat; shotId: string; origin: Vec; vel: Vec; firedAt: number; round: number; ability?: AbilityId }
  | { t: 'hit'; shotId: string; victim: Seat; zone: ZoneName; dmg: number; hp: [number, number]; killed: boolean; round: number; meters: [number, number] }
  /** Host: an ability was spent (or meters otherwise changed outside a hit). */
  | { t: 'meter'; meters: [number, number]; round: number }
  | { t: 'roundEnd'; round: number; scores: [number, number]; draw: boolean; nextAt: number }
  | { t: 'matchEnd'; winner: Seat | null; reason: MatchEndReason; scores: [number, number]; matchId: string }
  | { t: 'rematch'; seat: Seat; action: 'request' | 'accept' | 'decline' }
  /** The sender left on purpose (LEAVE): the other side wins now instead of waiting out the rejoin window. */
  | { t: 'matchEndAck'; matchId: string }
  | { t: 'bye'; seat: Seat };

export type MatchEndReason = 'score' | 'forfeit' | 'abandon';

/** Authoritative match state kept in room properties so a rejoining player can resync (C3, C7). */
export interface RoomMatchState {
  matchId: string;
  phase: 'waiting' | 'countdown' | 'live' | 'ending' | 'over';
  round: number;
  seed: number;
  startAt: number;
  scores: [number, number];
  hp: [number, number];
  /** Ability meters per seat (0–100); carry across rounds, reset on rematch. */
  meters: [number, number];
  winner: Seat | null;
  reason: MatchEndReason | null;
  /** uid per seat — a rejoiner finds its seat by uid. */
  seats: [string, string];
  /** Sit is on in this match (set by the host each round). */
  sit?: boolean;
}

/** Host-side sanity check on a FIRE message (G5). Returns a reason string when rejected. */
export function validateFire(
  msg: Extract<NetMsg, { t: 'fire' }>,
  bow: Vec,
  lastShotAt: number | undefined,
  round: number,
  /** The shooter's bow speed factor (ECONOMY.md §4.6): a faster bow may shoot faster. */
  speedMul = 1,
): string | null {
  if (msg.round !== round) return 'stale round';
  const speed = Math.hypot(msg.vel.x, msg.vel.y);
  if (!Number.isFinite(speed) || speed > MAX_SHOT_SPEED * speedMul) return 'too fast';
  if (Math.hypot(msg.origin.x - bow.x, msg.origin.y - bow.y) > 0.6) return 'origin not at bow';
  if (lastShotAt !== undefined && msg.firedAt - lastShotAt < MIN_SHOT_INTERVAL_MS) return 'too frequent';
  return null;
}
