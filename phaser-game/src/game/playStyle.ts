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
  /** Chance it sits for an arrow that would have missed, rolled once per arrow. */
  falseDuck: number;
}

export const SKILL_MIN = 0.42;
export const SKILL_MAX = 0.62;
/** Longest it holds a full draw waiting for the sway to line up before it lets go anyway. */
export const MAX_HOLD_S = 2.5;

/**
 * The skill → style table: `[value at SKILL_MIN, value at SKILL_MAX]`, linear between. Calibrated by
 * `scripts/calibrate-ai.ts` so a bot of skill s wins about s of simulated duels against the Normal AI.
 */
export const CALIBRATION = {
  // Measured 2026-12-13 with `CAL="7.9 6.9 0.09 0.072 1.45 1.4 40 10" npm run calibrate:ai` (400 duels per skill):
  // skill 0.42 won 44.3%, 0.52 won 54.0%, 0.62 won 60.0% against the Normal AI.
  tolerance: [7.9, 6.9] as [number, number],
  mistime: [0.09, 0.072] as [number, number],
  reaction: [1.45, 1.4] as [number, number],
};

/** The bot's style from its skill (0..1; the profile's record) and its uid (fixes its habits for good). */
export function playStyleFor(skill: number, uid: string): PlayStyle {
  const t = clamp((skill - SKILL_MIN) / (SKILL_MAX - SKILL_MIN), 0, 1);
  const r = makeRng(hashStr(`play|${uid}`));
  const at = ([lo, hi]: [number, number]) => lerp(lo, hi, t);
  return {
    tolerance: at(CALIBRATION.tolerance),
    mistime: at(CALIBRATION.mistime),
    mistimeDeg: 4 + r() * 4,
    reactionCentre: at(CALIBRATION.reaction) * (0.92 + r() * 0.16),
    reactionSpread: 0.25 + r() * 0.3,
    habitShort: r() < 0.45 ? 0 : 0.15 + r() * 0.45,
    habitMin: 0.55 + r() * 0.3,
    windRead: 1 + (r() * 2 - 1) * lerp(0.3, 0.18, clamp(t, 0, 1)),
    duckChance: lerp(0.12, 0.4, clamp(t, 0, 1)) * (0.7 + r() * 0.6),
    duckReact: 0.3 + r() * 0.3,
    falseDuck: 0.02 + r() * 0.06,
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
  solve: (charge?: number) => { angle: number; charge: number; err: number };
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
  /** Shots started this match (a planner is made per match; `reset()` between rounds must not clear it). */
  private shots = 0;
  private wait: number;
  private plan: { target: number; charge: number; off: number } | null = null;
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
      const alt = ctx.solve(c);
      this.plan = { charge: c, target: clamp(alt.angle + this.plan.off, SWAY.minDeg, SWAY.maxDeg), off: this.plan.off };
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

  private decide(ctx: ShotCtx): { target: number; charge: number; off: number } {
    const s = this.style;
    let { angle, charge } = ctx.solve();
    // A habit of not always drawing all the way: re-solve for that draw, keep it only if it still lands.
    if (charge >= 1 && this.rng() < s.habitShort) {
      const c = Math.round(lerp(s.habitMin, 0.95, this.rng()) * 20) / 20;
      const alt = ctx.solve(c);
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
    return { target: clamp(angle + off, SWAY.minDeg, SWAY.maxDeg), charge, off };
  }
}
