import { AI_TUNING, Difficulty, SWAY } from '../config';
import { rand } from '../util/math';
import type { Archer } from './archer';
import { Env, envForArrow, HitZones, shotError, speedForCharge, velocityFor } from './ballistics';
import type { Rect, Vec } from '../util/math';
import { PlayStyle, ShotPlanner, type ShotCtx } from './playStyle';

/**
 * Computer opponent — port of Unity AIController:
 * brute-force the launch angle by simulating the real arrow under this round's gravity and wind;
 * full power first, weaker charges only if full power can't land within 0.6 of the target
 * (low-gravity rounds otherwise stall — DECISIONS.md). Difficulty adds reaction delay and noise.
 */
export class AIController {
  private wait: number;
  private plan: { angle: number; charge: number } | null = null;
  enabled = true;
  private readonly planner: ShotPlanner | null;

  constructor(
    private readonly me: Archer,
    private readonly foe: Archer,
    private readonly difficulty: Difficulty,
    private readonly getEnv: () => Env,
    private readonly getSolids: () => Rect[],
    /** A server-played account's style: its bow rides the sway like a human's. Absent = the old steering AI. */
    style?: PlayStyle,
  ) {
    this.wait = this.reaction() + 0.8;
    this.planner = style ? new ShotPlanner(style, Math.random) : null;
  }

  private reaction() {
    const [lo, hi] = AI_TUNING[this.difficulty].delay;
    return rand(lo, hi);
  }

  /** A round just ended: tell the planner whether this bot scored. No effect for the old tiered AI. */
  noteRound(botScored: boolean) {
    this.planner?.noteRound(botScored);
  }

  /** One of this bot's arrows ended: it hit the opponent (true) or missed. No effect for the old tiered AI. */
  noteShot(hit: boolean) {
    this.planner?.noteShot(hit);
  }

  reset() {
    this.planner?.reset();
    this.plan = null;
    this.me.aimOverride = null;
    this.wait = this.reaction() + 0.6;
  }

  update(dt: number) {
    if (!this.enabled || this.me.dead || this.foe.dead) {
      if (this.me.charging) this.me.cancelCharge();
      this.me.aimOverride = null;
      this.plan = null;
      this.planner?.reset();
      return;
    }
    if (this.planner) return this.updateHuman(dt);
    if (!this.plan) {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.plan = this.solve();
      this.me.aimOverride = this.plan.angle;
      this.me.beginCharge();
      return;
    }
    // Charge was cancelled (round reset, pause): drop the plan and think again.
    if (!this.me.charging) {
      this.plan = null;
      this.wait = this.reaction();
      return;
    }
    // Release once the bow has reached the planned power.
    if (this.me.charging && this.me.chargeTime >= this.plan.charge * this.me.drawTime - 1e-3) {
      this.me.aimDeg = this.plan.angle; // short charges can release before the bow finishes turning
      this.fire?.();
      this.plan = null;
      this.wait = this.reaction();
    }
  }

  /** Set by the game scene: performs the release (spawns the arrow). */
  fire?: () => void;

  /** A person's way: the bow keeps swaying; start a draw, then let go when the angle is close enough. */
  private updateHuman(dt: number) {
    this.me.aimOverride = null;
    const range: [number, number] = [SWAY.minDeg, SWAY.maxDeg];
    const origin = this.me.bowPoint();
    const target = this.foe.center();
    const zones = this.foe.zones();
    const trueEnv = envForArrow(this.getEnv(), this.me.shotWindMul);
    // It aims for the wind it *thinks* there is; the arrow still flies in the real one.
    const env = { ...trueEnv, wind: trueEnv.wind * this.planner!.style.windRead };
    const solids = this.getSolids();
    const speed = this.me.stats.speedMul;
    // Only the head counts when it is aimed for: the body and legs are moved out of the way (a zero-size box far off).
    const away = { x: 1e6, y: 1e6, w: 0, h: 0 };
    const headOnly = { head: zones.head, body: away, legs: away };
    const solve: ShotCtx['solve'] = (charge, head) => {
      const z = head ? headOnly : zones;
      return charge === undefined
        ? solveShot(origin, this.me.facing, target, z, env, solids, speed, range)
        : { ...solveAt(origin, this.me.facing, target, z, env, solids, charge, speed, range), charge };
    };
    const act = this.planner!.step(dt, { aimDeg: this.me.aimDeg, charging: this.me.charging, chargeTime: this.me.chargeTime, drawTime: this.me.drawTime, solve });
    if (act === 'begin') this.me.beginCharge();
    else if (act === 'release') this.fire?.();
  }

  private solve(): { angle: number; charge: number } {
    const best = solveShot(this.me.bowPoint(), this.me.facing, this.foe.center(), this.foe.zones(), envForArrow(this.getEnv(), this.me.shotWindMul), this.getSolids(), this.me.stats.speedMul);
    const tune = AI_TUNING[this.difficulty];
    let angle = best.angle + rand(-tune.aimNoise, tune.aimNoise);
    let charge = best.charge;
    if (charge < 1) charge = Math.min(1, Math.max(0.05, charge + rand(tune.chargeNoise[0], tune.chargeNoise[1])));
    angle = Math.max(-25, Math.min(85, angle));
    return { angle, charge };
  }
}

/** Best angle (deg) for one charge, sweeping `range` in 0.5° steps; err 0 = lands on a hit zone. */
export function solveAt(
  origin: Vec,
  facing: 1 | -1,
  target: Vec,
  zones: HitZones,
  env: Env,
  solids: Rect[],
  charge: number,
  speedMul = 1,
  range: [number, number] = [-20, 80],
): { angle: number; err: number } {
  // Where a run of angles all land on the opponent, aim at the middle of the longest run: the first
  // hitting angle only grazes the feet (15 dmg), and the middle keeps hitting under the difficulty's aim noise.
  let best = { angle: Math.max(range[0], Math.min(range[1], 30)), err: Infinity };
  let run: number[] = [];
  let bestRun: number[] = [];
  for (let a = range[0]; a <= range[1]; a += 0.5) {
    const v = velocityFor(a, facing, speedForCharge(charge, speedMul));
    const err = shotError(origin, v, env, solids, target, zones);
    if (err < best.err) best = { angle: a, err };
    if (err === 0) {
      run.push(a);
      if (run.length > bestRun.length) bestRun = run;
    } else {
      run = [];
    }
  }
  if (bestRun.length) best = { angle: bestRun[Math.floor(bestRun.length / 2)]!, err: 0 };
  return best;
}

/**
 * Noise-free best shot: angle (deg) and charge (0..1) with its miss distance (0 = lands on a
 * hit zone). Full power first; weaker charges only when full power misses by more than 0.6.
 * `range` limits the angles considered (a human's bow only sways through SWAY.minDeg…maxDeg).
 */
export function solveShot(
  origin: Vec,
  facing: 1 | -1,
  target: Vec,
  zones: HitZones,
  /** Already scaled by the shooter's arrow wind factor (envForArrow). */
  env: Env,
  solids: Rect[],
  /** The shooter's bow speed factor (ECONOMY.md §4.6). */
  speedMul = 1,
  range: [number, number] = [-20, 80],
): { angle: number; charge: number; err: number } {
  let best = { ...solveAt(origin, facing, target, zones, env, solids, 1, speedMul, range), charge: 1 };
  if (best.err > 0.6) {
    for (let c = 0.9; c >= 0.1 - 1e-9; c -= 0.1) {
      const s = solveAt(origin, facing, target, zones, env, solids, c, speedMul, range);
      if (s.err < best.err) best = { ...s, charge: c };
      if (best.err === 0) break;
    }
  }
  return best;
}
