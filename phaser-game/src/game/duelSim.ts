import { SWAY } from '../config';
import { lerp, makeRng } from '../util/math';
import { solveAt, solveShot } from './ai';
import { generateArena } from './arena';
import { envFor, shotError, speedForCharge, velocityFor } from './ballistics';
import { bowPointFor, centerFor, zonesFor } from './geometry';
import { PlayStyle, playStyleFor, ShotPlanner, type ShotCtx } from './playStyle';

/**
 * A headless duel for calibration (not the game): arenas come from the real generator, hits from the real
 * integrator; a round goes to whoever lands a hit first, a miss means that shooter reacts and shoots again.
 * Both shooters have the same Power, so only the shooting differs. First to 5 rounds wins.
 */
export type SimShooter = { kind: 'normal' } | { kind: 'style'; style: PlayStyle };

const DRAW_S = 1.5;
const feet = (L: ReturnType<typeof generateArena>, i: 0 | 1) => ({ x: L.platforms[i].x, y: L.surfaces[i] });

interface Shot {
  /** Seconds from this shot's start to its release. */
  dt: number;
  angle: number;
  charge: number;
}

/** What the old Normal AI does: reaction, a full draw, the solved angle plus uniform noise (config AI_TUNING.normal). */
function normalShot(solved: { angle: number; charge: number }, first: boolean, rng: () => number): Shot {
  const reaction = lerp(1.1, 2.0, rng()) + (first ? 0.8 : 0);
  const angle = Math.max(-25, Math.min(85, solved.angle + lerp(-7, 7, rng())));
  let charge = solved.charge;
  if (charge < 1) charge = Math.min(1, Math.max(0.05, charge + lerp(-0.05, 0.03, rng())));
  return { dt: reaction + 0.3 + charge * DRAW_S, angle, charge };
}

/** One shot of a style bot, played through the planner against a virtual sway. */
function styleShot(planner: ShotPlanner, solve: ShotCtx['solve'], rng: () => number): Shot {
  const dt = 1 / 60;
  let phase = rng() * Math.PI * 2;
  let charging = false;
  let chargeTime = 0;
  for (let t = 0; t < 40; t += dt) {
    phase += dt * SWAY.hz * Math.PI * 2;
    const aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
    const act = planner.step(dt, { aimDeg, charging, chargeTime, drawTime: DRAW_S, solve });
    if (charging) chargeTime = Math.min(DRAW_S, chargeTime + dt);
    if (act === 'begin') {
      charging = true;
      chargeTime = 0;
    }
    if (act === 'release') return { dt: t, angle: aimDeg, charge: chargeTime / DRAW_S };
  }
  return { dt: 40, angle: 0, charge: 1 };
}

/** Who lands the first hit in one round, 0 or 1 (or null if both miss six times). */
function round(seed: number, shooters: [SimShooter, SimShooter], planners: [ShotPlanner | null, ShotPlanner | null], rng: () => number): 0 | 1 | null {
  const L = generateArena(seed);
  const env = envFor(L);
  const hitTime: (number | null)[] = [null, null];
  for (const me of [0, 1] as const) {
    const foe = me === 0 ? 1 : 0;
    const facing = me === 0 ? 1 : -1;
    const origin = bowPointFor(feet(L, me), facing);
    const target = centerFor(feet(L, foe));
    const zones = zonesFor(feet(L, foe), foe === 0 ? 1 : -1);
    const sh = shooters[me];
    // A style bot solves for the wind it believes in; every arrow still flies in the real `env`.
    const believed = sh.kind === 'style' ? { ...env, wind: env.wind * sh.style.windRead } : env;
    const cache = new Map<string, { angle: number; charge: number; err: number }>();
    const solveFree = () => solveShot(origin, facing, target, zones, env, L.solids);
    const solveSway: ShotCtx['solve'] = (charge) => {
      const key = String(charge ?? 'best');
      let r = cache.get(key);
      if (!r) {
        r = charge === undefined
          ? solveShot(origin, facing, target, zones, believed, L.solids, 1, [SWAY.minDeg, SWAY.maxDeg])
          : { ...solveAt(origin, facing, target, zones, believed, L.solids, charge, 1, [SWAY.minDeg, SWAY.maxDeg]), charge };
        cache.set(key, r);
      }
      return r;
    };
    let t = 0;
    const planner = planners[me];
    if (planner) planner.reset();
    let solvedFree: { angle: number; charge: number } | null = null;
    for (let n = 0; n < 6 && hitTime[me] === null; n++) {
      const shooter = shooters[me];
      let shot: Shot;
      if (shooter.kind === 'normal') {
        solvedFree ??= solveFree();
        shot = normalShot(solvedFree, n === 0, rng);
      } else {
        shot = styleShot(planner!, solveSway, rng);
      }
      t += shot.dt;
      const err = shotError(origin, velocityFor(shot.angle, facing, speedForCharge(shot.charge)), env, L.solids, target, zones);
      if (err === 0) hitTime[me] = t;
    }
  }
  const [a, b] = hitTime;
  if (a === null && b === null) return null;
  if (a === null) return 1;
  if (b === null) return 0;
  return a <= b ? 0 : 1;
}

/** First to 5 rounds. Deterministic for a seed. */
export function simulateDuel(a: SimShooter, b: SimShooter, seed: number): 0 | 1 {
  const rng = makeRng(seed * 7919 + 13);
  const shooters: [SimShooter, SimShooter] = [a, b];
  const planners: [ShotPlanner | null, ShotPlanner | null] = [
    a.kind === 'style' ? new ShotPlanner(a.style, makeRng(seed + 101)) : null,
    b.kind === 'style' ? new ShotPlanner(b.style, makeRng(seed + 202)) : null,
  ];
  const score = [0, 0];
  for (let r = 0; score[0] < 5 && score[1] < 5 && r < 60; r++) {
    const w = round(seed * 1000 + r + 1, shooters, planners, rng);
    if (w !== null) score[w]++;
    if (w !== null) {
      planners[0]?.noteRound(w === 0);
      planners[1]?.noteRound(w === 1);
    }
  }
  return score[0] === score[1] ? (rng() < 0.5 ? 0 : 1) : score[0] > score[1] ? 0 : 1;
}

/** Share of duels a style bot of this skill wins against the Normal AI (half from each seat). */
export function winRateVsNormal(skill: number, uids: string[], matchesPerUid: number, seed: number): number {
  let wins = 0;
  let total = 0;
  for (const uid of uids) {
    const style = playStyleFor(skill, uid);
    for (let m = 0; m < matchesPerUid; m++) {
      const s = seed * 100_003 + total;
      const bot = { kind: 'style' as const, style };
      const ref = { kind: 'normal' as const };
      const botFirst = m % 2 === 0;
      const winner = botFirst ? simulateDuel(bot, ref, s) : simulateDuel(ref, bot, s);
      if ((winner === 0) === botFirst) wins++;
      total++;
    }
  }
  return wins / total;
}
