import { SWAY } from '../config';
import { hashStr } from '../economy/hash';
import { clamp, lerp, makeRng } from '../util/math';

/**
 * How a server-played account shoots (docs/superpowers/specs/2026-12-13-bot-play-style-design.md): it rides the
 * same sway as a human's bow and releases when the angle is close enough, so accuracy comes from timing, not from
 * perfect steering. Pure (no Phaser), so the duel simulator and the tests can run it.
 */
export interface PlayStyle {
  /** Half-width, degrees, of how far off the solved angle it aims: each shot's goal is drawn from ±tolerance. */
  tolerance: number;
  /** Chance a release is deliberately off-target (a mistimed release). */
  mistime: number;
  /** Largest extra miss, degrees, on a mistimed release. */
  mistimeDeg: number;
  /** Seconds it takes to start a draw after the last shot: centre and spread. */
  reactionCentre: number;
  reactionSpread: number;
  /** Chance it draws less than full when full power would do, and the shortest such draw (0..1). */
  habitShort: number;
  habitMin: number;
  /** The bot aims as if the wind were this many times the real wind (1 = reads it right). Fixed per bot. */
  windRead: number;
  /** Chance it sits for an arrow that is about to hit its head or body. */
  duckChance: number;
  /** Seconds before impact at which it notices an arrow (people react late, and differently). */
  duckReact: number;
  /** Chance it aims for the head (one hit kills) instead of the middle of whatever it can hit. Skilled players go for the head. */
  headAim: number;
  /** Chance it sits for an arrow that would have missed, rolled once per arrow. */
  falseDuck: number;
}

/** The calibrated middle of the range (2026-12-13): skills 0.42..0.62 map to the values in `CALIBRATION`. */
export const SKILL_MIN = 0.42;
export const SKILL_MAX = 0.62;
/** The ends of the whole range (2026-12-20): a bot at the floor is a beginner, one at the ceiling is very hard to beat. */
export const SKILL_FLOOR = 0.1;
export const SKILL_CEIL = 0.92;
/** Longest it holds a full draw waiting for the sway to line up before it lets go anyway. */
export const MAX_HOLD_S = 2.5;

/**
 * The skill → style table: `[value at SKILL_FLOOR, at SKILL_MIN, at SKILL_MAX, at SKILL_CEIL]`, linear between each pair of
 * neighbours and flat beyond the ends. The two middle values were calibrated by `scripts/calibrate-ai.ts` so a bot of
 * skill s wins about s of simulated duels against the Normal AI; the outer two stretch that line out to beginners and to
 * bots that win most duels (calibrated with `scripts/calibrate-ai.ts` too, see the note on each).
 */
export const CALIBRATION = {
  // Low knot, measured 2026-12-20 with the duel simulator (400 duels per skill): skill 0.10 won 12.8% and 0.25 won 26.5% against
  // the Normal AI (the unchanged middle still gives 43 / 52 / 62%).
  // High knot, set by hand-play 2026-12-21: the simulator counts any hit as a round win, but in the game a head hit kills
  // (DAMAGE.head 100, body 30, legs 15), so it cannot rate a bot that aims for the head. The owner (a strong player) played 10
  // practice matches against skill 0.92 with tolerance 1.5, mistime 0.01, reaction 0.8 and head aim 0.9 and won 6 of 10 matches
  // and 56% of the rounds (38 of 68): roughly an even fight for the best tester, much harder for everyone else.
  // Middle, measured 2026-12-13 with `CAL="7.9 6.9 0.09 0.072 1.45 1.4 40 10" npm run calibrate:ai` (400 duels per skill):
  // skill 0.42 won 44.3%, 0.52 won 54.0%, 0.62 won 60.0% against the Normal AI.
  tolerance: [9.3, 7.9, 6.9, 1.5] as [number, number, number, number],
  mistime: [0.15, 0.09, 0.072, 0.01] as [number, number, number, number],
  reaction: [1.62, 1.45, 1.4, 0.8] as [number, number, number, number],
};

const KNOTS = [SKILL_FLOOR, SKILL_MIN, SKILL_MAX, SKILL_CEIL] as const;
/** Piecewise-linear through the four knots, flat outside them. */
function along(skill: number, v: readonly [number, number, number, number]): number {
  if (skill <= KNOTS[0]) return v[0];
  for (let i = 1; i < 4; i++) {
    if (skill <= KNOTS[i]!) return lerp(v[i - 1]!, v[i]!, (skill - KNOTS[i - 1]!) / (KNOTS[i]! - KNOTS[i - 1]!));
  }
  return v[3];
}

/** The bot's style from its skill (0..1; the profile's record) and its uid (fixes its habits for good). */
export function playStyleFor(skill: number, uid: string): PlayStyle {
  const r = makeRng(hashStr(`play|${uid}`));
  return {
    tolerance: along(skill, CALIBRATION.tolerance),
    mistime: along(skill, CALIBRATION.mistime),
    mistimeDeg: 4 + r() * 4,
    reactionCentre: along(skill, CALIBRATION.reaction) * (0.92 + r() * 0.16),
    reactionSpread: 0.25 + r() * 0.3,
    habitShort: r() < 0.45 ? 0 : 0.15 + r() * 0.45,
    habitMin: 0.55 + r() * 0.3,
    windRead: 1 + (r() * 2 - 1) * along(skill, [0.4, 0.3, 0.18, 0.06]),
    duckChance: along(skill, [0.04, 0.12, 0.4, 0.6]) * (0.7 + r() * 0.6),
    duckReact: 0.3 + r() * 0.3,
    falseDuck: 0.02 + r() * 0.06,
    // Not part of the 2026-12-13 calibration (the duel simulator counts any hit): in the real game a head hit kills (DAMAGE.head 100, body 30, legs 15).
    headAim: along(skill, [0, 0.05, 0.2, 0.9]),
  };
}

/** A bounded random walk: a bot has hot (>0) and cold (<0) stretches that drift, never jump. */
export function nextForm(form: number, rng: () => number): number {
  return clamp(form * 0.8 + (rng() - 0.5) * 0.9, -1, 1);
}

export interface ShotCtx {
  /** The bow's current angle (the sway). */
  aimDeg: number;
  charging: boolean;
  chargeTime: number;
  drawTime: number;
  /** The noise-free solution: with no argument the best shot; with a charge, the best angle for that charge. */
  /** `head`: aim at the head only (err > 0 when the sway cannot reach it). */
  solve: (charge?: number, head?: boolean) => { angle: number; charge: number; err: number };
}
export type PlannerAction = 'wait' | 'begin' | 'release';

/** Decides each frame whether to wait, begin a draw, or let go. The scene performs the action. */
/** A standard-normal draw (Box–Muller) from a uniform source. */
export function gaussian(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-9);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Seconds before a bot starts its next draw. Log-normal, like human reaction times: usually near the centre,
 * sometimes a lot slower. `centre` is the mean (the old uniform draw had the same mean, so the calibration holds);
 * `spread` sets the width. Never below 0.35 s or above 4 s.
 */
export function reactionSeconds(centre: number, spread: number, rng: () => number): number {
  // 0.58 = the std of the old uniform `±spread` draw per unit of spread, so the variability (and the calibration) is kept.
  const sigma = clamp((0.58 * spread) / centre, 0.08, 0.5);
  const median = centre * Math.exp((-sigma * sigma) / 2);
  return clamp(median * Math.exp(sigma * gaussian(rng)), 0.35, 4);
}

/** How far off the solved angle a shot may be aimed: widened for the first shots of a match, narrowed when in form. */
export function shotTolerance(base: number, form: number, shotsTaken: number): number {
  const warm = 1 + 0.2 * Math.max(0, 1 - shotsTaken / 4);
  return base * (1 - 0.25 * form) * warm;
}

export class ShotPlanner {
  form = 0;
  /** Arrows in a row that missed (reset by a hit): a bot that keeps missing the head settles for the body. */
  private misses = 0;
  /** Shots started this match (a planner is made per match; `reset()` between rounds must not clear it). */
  private shots = 0;
  private wait: number;
  private plan: { target: number; charge: number; off: number; head: boolean } | null = null;
  private holding = 0;
  private lastAim: number | null = null;

  constructor(
    readonly style: PlayStyle,
    private readonly rng: () => number,
  ) {
    this.wait = this.reaction() + 0.8;
  }

  private reaction() {
    return reactionSeconds(this.style.reactionCentre, this.style.reactionSpread, this.rng);
  }

  reset() {
    this.plan = null;
    this.holding = 0;
    this.wait = this.reaction() + 0.6;
  }

  /** The scene says how one of this bot's arrows ended: it hit the opponent or not. */
  noteShot(hit: boolean) {
    this.misses = hit ? 0 : this.misses + 1;
  }

  /** The scene says how a round ended for this bot: a point builds confidence, a conceded one tilts it. */
  noteRound(botScored: boolean) {
    this.form = clamp(this.form + (botScored ? 0.15 : -0.15), -1, 1);
  }

  step(dt: number, ctx: ShotCtx): PlannerAction {
    if (!this.plan) {
      this.wait -= dt;
      if (this.wait > 0) return 'wait';
      this.plan = this.decide(ctx);
      this.holding = 0;
      this.lastAim = null;
      return 'begin';
    }
    // The draw was cancelled (round reset, pause): drop the plan and think again.
    if (!ctx.charging) {
      this.plan = null;
      this.wait = this.reaction();
      return 'wait';
    }
    if (ctx.chargeTime < this.plan.charge * ctx.drawTime - 1e-3) return 'wait';
    // The draw keeps rising while it waits for the sway to line up (as a person's does): aim for the power it has now.
    const cur = Math.min(1, ctx.chargeTime / ctx.drawTime);
    if (this.plan.charge < 1 && cur > this.plan.charge + 0.04) {
      const c = Math.min(1, Math.round(cur * 20) / 20);
      const alt = ctx.solve(c, this.plan.head);
      this.plan = { charge: c, target: clamp(alt.angle + this.plan.off, SWAY.minDeg, SWAY.maxDeg), off: this.plan.off, head: this.plan.head };
    }
    this.holding += dt;
    // It lets go as the sway passes its goal (a person times the swing; the sweep never "enters a band" and stops).
    const goal = this.plan.target;
    const crossed = this.lastAim !== null && (this.lastAim - goal) * (ctx.aimDeg - goal) <= 0;
    this.lastAim = ctx.aimDeg;
    if (crossed || Math.abs(ctx.aimDeg - goal) <= 1 || this.holding > MAX_HOLD_S) {
      this.form = nextForm(this.form, this.rng);
      this.plan = null;
      this.lastAim = null;
      this.wait = this.reaction();
      return 'release';
    }
    return 'wait';
  }

  private decide(ctx: ShotCtx): { target: number; charge: number; off: number; head: boolean } {
    const s = this.style;
    // Going for the head when the sway can reach it; otherwise the middle of whatever it can hit, as before.
    // After two misses in a row it stops going for the small target and aims at the body until something lands.
    let head = this.rng() < s.headAim * (this.misses >= 2 ? 0.25 : 1);
    let first = head ? ctx.solve(undefined, true) : ctx.solve();
    if (head && first.err > 0) {
      head = false;
      first = ctx.solve();
    }
    let { angle, charge } = first;
    // A habit of not always drawing all the way: re-solve for that draw, keep it only if it still lands.
    if (charge >= 1 && this.rng() < s.habitShort) {
      const c = Math.round(lerp(s.habitMin, 0.95, this.rng()) * 20) / 20;
      const alt = ctx.solve(c, head);
      if (alt.err <= 0.6) {
        charge = c;
        angle = alt.angle;
      }
    }
    // A mistimed release: it lets go a few degrees early or late.
    const mistime = clamp(s.mistime * (1 - 0.5 * this.form), 0, 1);
    const tolerance = shotTolerance(s.tolerance, this.form, this.shots++);
    let off = (this.rng() * 2 - 1) * tolerance; // where inside its normal spread this shot is aimed
    if (this.rng() < mistime) off += (this.rng() < 0.5 ? -1 : 1) * (tolerance + this.rng() * s.mistimeDeg);
    return { target: clamp(angle + off, SWAY.minDeg, SWAY.maxDeg), charge, off, head };
  }
}
