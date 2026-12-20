import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { makeRng } from '../util/math';
import { MAX_HOLD_S, nextForm, playStyleFor, reactionSeconds, ShotPlanner, shotTolerance, SKILL_CEIL, SKILL_FLOOR, SKILL_MAX, SKILL_MIN, type ShotCtx } from './playStyle';

describe('playStyleFor', () => {
  it('is the same for the same bot and different for different bots', () => {
    expect(playStyleFor(0.5, 'abc')).toEqual(playStyleFor(0.5, 'abc'));
    expect(playStyleFor(0.5, 'abc')).not.toEqual(playStyleFor(0.5, 'abd'));
  });

  it('the whole range is monotone: beginners are the loosest and the slowest, the best are the tightest and the quickest', () => {
    const at = (skill: number) => playStyleFor(skill, 'mono');
    const ladder = [SKILL_FLOOR, 0.25, SKILL_MIN, 0.52, SKILL_MAX, 0.77, SKILL_CEIL];
    for (const k of ['tolerance', 'mistime'] as const) for (let i = 1; i < ladder.length; i++) expect(at(ladder[i]!)[k]).toBeLessThan(at(ladder[i - 1]!)[k]);
    for (let i = 1; i < ladder.length; i++) expect(at(ladder[i]!).reactionCentre).toBeLessThan(at(ladder[i - 1]!).reactionCentre * 1.2);
    expect(at(0).tolerance).toBeCloseTo(at(SKILL_FLOOR).tolerance, 9); // flat beyond the ends
    expect(at(1).tolerance).toBeCloseTo(at(SKILL_CEIL).tolerance, 9);
  });

  it('a more skilful bot is tighter, steadier and quicker (on average over many bots)', () => {
    const avg = (skill: number, k: 'tolerance' | 'mistime' | 'reactionCentre') => {
      let s = 0;
      for (let i = 0; i < 200; i++) s += playStyleFor(skill, `bot${i}`)[k];
      return s / 200;
    };
    for (const k of ['tolerance', 'mistime', 'reactionCentre'] as const) {
      expect(avg(SKILL_MAX, k)).toBeLessThan(avg((SKILL_MIN + SKILL_MAX) / 2, k));
      expect(avg((SKILL_MIN + SKILL_MAX) / 2, k)).toBeLessThan(avg(SKILL_MIN, k));
    }
  });

  it('stays inside sane ranges for any skill, even out of range', () => {
    for (const skill of [0, 0.3, 0.42, 0.52, 0.62, 0.9, 1]) {
      const s = playStyleFor(skill, 'x');
      expect(s.tolerance).toBeGreaterThan(1);
      expect(s.tolerance).toBeLessThanOrEqual(30);
      expect(s.mistime).toBeGreaterThanOrEqual(0);
      expect(s.mistime).toBeLessThan(0.6);
      expect(s.reactionCentre).toBeGreaterThan(0.5);
      expect(s.habitMin).toBeGreaterThan(0.4);
      expect(s.habitMin).toBeLessThanOrEqual(0.95);
    }
  });
});

describe('nextForm', () => {
  it('is a bounded random walk that is not constant', () => {
    const r = makeRng(1);
    let f = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      f = nextForm(f, r);
      expect(f).toBeGreaterThanOrEqual(-1);
      expect(f).toBeLessThanOrEqual(1);
      seen.add(Math.round(f * 20));
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});

/** A fake bow: the sway runs on its own clock; the planner decides when to draw and release. */
function playOne(planner: ShotPlanner, solve: ShotCtx['solve'], seed: number, dt = 1 / 60) {
  const r = makeRng(seed);
  let phase = r() * Math.PI * 2;
  let charging = false;
  let chargeTime = 0;
  const drawTime = 1.5;
  for (let t = 0; t < 30; t += dt) {
    phase += dt * SWAY.hz * Math.PI * 2;
    const aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
    const act = planner.step(dt, { aimDeg, charging, chargeTime, drawTime, solve });
    if (charging) chargeTime = Math.min(drawTime, chargeTime + dt);
    if (act === 'begin') {
      charging = true;
      chargeTime = 0;
    }
    if (act === 'release') return { t, aimDeg, charge: chargeTime / drawTime };
  }
  throw new Error('never released');
}

describe('ShotPlanner', () => {
  const full = { angle: 30, charge: 1, err: 0 };
  /** A planner past the four-shot warm-up (the first shots of a match are deliberately looser) and back at neutral form. */
  const warmedUp = (style: ShotPlanner['style'], seed: number) => {
    const p = new ShotPlanner(style, makeRng(seed));
    for (let i = 0; i < 4; i++) playOne(p, () => full, seed + 1000 + i);
    p.form = 0;
    return p;
  };

  it('releases as the sway passes a goal within its spread of the solved angle, on both sides of it', () => {
    const style = { ...playStyleFor(0.52, 'x'), mistime: 0, habitShort: 0 };
    let above = 0;
    let below = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const shot = playOne(warmedUp(style, seed), () => full, seed);
      expect(Math.abs(shot.aimDeg - 30)).toBeLessThanOrEqual(style.tolerance + 2.5);
      expect(shot.charge).toBeCloseTo(1, 1);
      if (shot.aimDeg > 30) above++;
      else below++;
    }
    // Not always the same side of the target: a systematic lean would be a tell.
    expect(above).toBeGreaterThan(15);
    expect(below).toBeGreaterThan(15);
  });

  it('waits for its reaction time before drawing', () => {
    const style = { ...playStyleFor(0.62, 'y'), mistime: 0, habitShort: 0 };
    const shot = playOne(new ShotPlanner(style, makeRng(3)), () => full, 3);
    expect(shot.t).toBeGreaterThan(0.8 + 1.5 - 0.05); // first-shot wait plus the full draw
  });

  it('a habit of short draws gives varied charges and re-solves for them', () => {
    const style = { ...playStyleFor(0.5, 'z'), mistime: 0, habitShort: 1, habitMin: 0.6 };
    const charges = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const solve: ShotCtx['solve'] = (c) => (c === undefined ? full : { angle: 25 + c * 5, charge: c, err: 0 });
      const shot = playOne(new ShotPlanner(style, makeRng(seed)), solve, seed);
      expect(shot.charge).toBeGreaterThanOrEqual(0.6 - 0.05);
      // It aimed for the power it really had when it let go (the draw rises while it waits for the sway).
      expect(Math.abs(shot.aimDeg - (25 + Math.round(shot.charge * 20) / 20 * 5))).toBeLessThanOrEqual(style.tolerance + 3);
      charges.add(Math.round(shot.charge * 20));
    }
    expect(charges.size).toBeGreaterThan(3);
  });

  it('a shot the bow can never aim (out of the sway range) still gets fired, late', () => {
    const style = { ...playStyleFor(0.5, 'w'), mistime: 0, habitShort: 0 };
    const shot = playOne(new ShotPlanner(style, makeRng(2)), () => ({ angle: 75, charge: 1, err: 0 }), 2);
    expect(shot.t).toBeLessThan(0.8 + 2 + 1.5 + MAX_HOLD_S + 1);
  });

  it('forgets its plan when the draw is cancelled and thinks again', () => {
    const style = { ...playStyleFor(0.5, 'v'), mistime: 0, habitShort: 0 };
    const p = new ShotPlanner(style, makeRng(4));
    let acts = 0;
    for (let i = 0; i < 600 && acts === 0; i++) if (p.step(1 / 60, { aimDeg: 0, charging: false, chargeTime: 0, drawTime: 1.5, solve: () => full }) === 'begin') acts++;
    expect(acts).toBe(1);
    // The scene cancelled the draw: charging is false again, so no release; it re-plans.
    expect(p.step(1 / 60, { aimDeg: 0, charging: false, chargeTime: 0, drawTime: 1.5, solve: () => full })).toBe('wait');
  });
});

describe('playStyleFor keeps the original traits (never change a live bot)', () => {
  // Captured 2026-12-19 before the human-like work. New traits may be appended to PlayStyle, but these
  // seven values must stay exactly as they are for these inputs, or live bots would play differently.
  const OLD_KEYS = ['tolerance', 'mistime', 'mistimeDeg', 'reactionCentre', 'reactionSpread', 'habitShort', 'habitMin'] as const;
  // Rounded to 9 places: the knots are floats now, and 7.899999999999999 is the same bot as 7.9.
  const r9 = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 1e9) / 1e9]));
  const pick = (s: Record<string, number>) => r9(Object.fromEntries(OLD_KEYS.map((k) => [k, s[k]!])));
  it('is unchanged for three fixed bots', () => {
    expect(pick(playStyleFor(0.5, 'abc') as never)).toEqual(r9({
      tolerance: 7.5, mistime: 0.0828, mistimeDeg: 5.204366414807737, reactionCentre: 1.473595874742046,
      reactionSpread: 0.2680985609302297, habitShort: 0.16964335857192053, habitMin: 0.704119122447446,
    }));
    expect(pick(playStyleFor(0.42, 'bot-a') as never)).toEqual(r9({
      tolerance: 7.9, mistime: 0.09, mistimeDeg: 7.369028923101723, reactionCentre: 1.5357748339436947,
      reactionSpread: 0.38245667100418357, habitShort: 0.529356392507907, habitMin: 0.621129693929106,
    }));
    expect(pick(playStyleFor(0.62, 'bot-b') as never)).toEqual(r9({
      tolerance: 6.9, mistime: 0.072, mistimeDeg: 7.867355266585946, reactionCentre: 1.4867769343852997,
      reactionSpread: 0.3639325832715258, habitShort: 0, habitMin: 0.7744960554642604,
    }));
  });
});

describe('aiming for the head', () => {
  it('the chance grows with skill: none for beginners, most of the time for the very best', () => {
    const h = (skill: number) => playStyleFor(skill, 'h').headAim;
    expect(h(SKILL_FLOOR)).toBe(0);
    expect(h(SKILL_FLOOR + 0.1)).toBeLessThan(h(SKILL_MIN));
    expect(h(SKILL_MIN)).toBeLessThan(h(SKILL_MAX));
    expect(h(SKILL_MAX)).toBeLessThan(h(SKILL_CEIL));
    expect(h(SKILL_CEIL)).toBeGreaterThan(0.7);
    expect(h(SKILL_CEIL)).toBeLessThanOrEqual(1);
  });

  const centre = { angle: 20, charge: 1, err: 0 };
  const headShot = { angle: 40, charge: 1, err: 0 };
  const aimOf = (style: ReturnType<typeof playStyleFor>, solve: ShotCtx['solve'], seed: number) => playOne(new ShotPlanner({ ...style, mistime: 0, habitShort: 0, tolerance: 0.2 }, makeRng(seed)), solve, seed).aimDeg;

  it('with headAim 1 it goes for the head when the sway can reach it', () => {
    const style = { ...playStyleFor(0.9, 'k'), headAim: 1 };
    const solve: ShotCtx['solve'] = (_c, head) => (head ? headShot : centre);
    for (let seed = 1; seed <= 10; seed++) expect(Math.abs(aimOf(style, solve, seed) - 40)).toBeLessThan(3);
  });

  it('falls back to the middle of the target when the head is out of reach', () => {
    const style = { ...playStyleFor(0.9, 'k'), headAim: 1 };
    const solve: ShotCtx['solve'] = (_c, head) => (head ? { angle: 40, charge: 1, err: 4 } : centre);
    for (let seed = 1; seed <= 10; seed++) expect(Math.abs(aimOf(style, solve, seed) - 20)).toBeLessThan(3);
  });

  it('after two misses in a row it mostly stops asking for the head, and a hit brings it back', () => {
    const style = { ...playStyleFor(0.9, 'k'), headAim: 1 };
    const asks = (misses: number, then?: boolean) => {
      let asked = 0;
      for (let seed = 1; seed <= 120; seed++) {
        const planner = new ShotPlanner({ ...style, mistime: 0, habitShort: 0 }, makeRng(seed));
        for (let i = 0; i < misses; i++) planner.noteShot(false);
        if (then !== undefined) planner.noteShot(then);
        const solve: ShotCtx['solve'] = (_c, head) => {
          if (head) asked++;
          return centre;
        };
        playOne(planner, solve, seed);
      }
      return asked;
    };
    expect(asks(0)).toBeGreaterThan(100); // with no misses it nearly always asks (some asks come from re-solves)
    expect(asks(2)).toBeLessThan(asks(0) * 0.5);
    expect(asks(3, true)).toBeGreaterThan(100); // a hit resets the streak
  });

  it('with headAim 0 it never asks for the head (the old behaviour)', () => {
    const style = { ...playStyleFor(0.3, 'k'), headAim: 0 };
    let asked = 0;
    const solve: ShotCtx['solve'] = (_c, head) => {
      if (head) asked++;
      return centre;
    };
    for (let seed = 1; seed <= 10; seed++) aimOf(style, solve, seed);
    expect(asked).toBe(0);
  });
});

describe('reactionSeconds', () => {
  const draw = (centre: number, spread: number, n = 20000) => {
    const r = makeRng(7);
    return Array.from({ length: n }, () => reactionSeconds(centre, spread, r)).sort((a, b) => a - b);
  };
  it('keeps the mean at the centre (so the calibration still holds)', () => {
    const xs = draw(1.4, 0.4);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(Math.abs(mean - 1.4)).toBeLessThan(0.04);
  });
  it('is right-skewed: a slow tail well above the median, and never outside 0.35 to 4 s', () => {
    const xs = draw(1.4, 0.55);
    const median = xs[Math.floor(xs.length / 2)]!;
    const p95 = xs[Math.floor(xs.length * 0.95)]!;
    expect(p95 / median).toBeGreaterThan(1.4);
    expect(xs[0]!).toBeGreaterThanOrEqual(0.35);
    expect(xs[xs.length - 1]!).toBeLessThanOrEqual(4);
  });
});

describe('windRead', () => {
  it('is fixed per bot, stays within about ±30% of 1, and differs between bots', () => {
    const a = playStyleFor(0.5, 'abc');
    expect(playStyleFor(0.5, 'abc').windRead).toBe(a.windRead);
    expect(a.windRead).toBeGreaterThan(0.7);
    expect(a.windRead).toBeLessThan(1.3);
    const buckets = new Set(Array.from({ length: 50 }, (_, i) => Math.round(playStyleFor(0.5, `b${i}`).windRead * 20)));
    expect(buckets.size).toBeGreaterThan(5);
  });
});

describe('shotTolerance', () => {
  it('is looser for the first shots of a match and then settles', () => {
    expect(shotTolerance(7, 0, 0)).toBeCloseTo(8.4, 5); // +20% on the very first shot
    expect(shotTolerance(7, 0, 2)).toBeCloseTo(7.7, 5);
    expect(shotTolerance(7, 0, 4)).toBeCloseTo(7, 5);
    expect(shotTolerance(7, 0, 40)).toBeCloseTo(7, 5);
  });
  it('is tighter when in form and looser when out of form', () => {
    expect(shotTolerance(7, 1, 10)).toBeCloseTo(5.25, 5);
    expect(shotTolerance(7, -1, 10)).toBeCloseTo(8.75, 5);
  });
});

describe('ShotPlanner.noteRound', () => {
  it('lifts form on a point, drops it on a conceded point, and stays within ±1', () => {
    const p = new ShotPlanner(playStyleFor(0.5, 'm'), makeRng(1));
    p.noteRound(true);
    expect(p.form).toBeCloseTo(0.15, 5);
    p.noteRound(false);
    expect(p.form).toBeCloseTo(0, 5);
    for (let i = 0; i < 20; i++) p.noteRound(false);
    expect(p.form).toBe(-1);
    for (let i = 0; i < 20; i++) p.noteRound(true);
    expect(p.form).toBe(1);
  });
});

describe('Sit traits', () => {
  it('are fixed per bot and inside sane ranges for every skill', () => {
    for (const skill of [0.3, 0.42, 0.52, 0.62, 0.75]) {
      for (let i = 0; i < 30; i++) {
        const s = playStyleFor(skill, `duck${i}`);
        expect(playStyleFor(skill, `duck${i}`).duckChance).toBe(s.duckChance);
        expect(s.duckChance).toBeGreaterThan(0.02);
        expect(s.duckChance).toBeLessThan(0.85);
        expect(s.duckReact).toBeGreaterThanOrEqual(0.3);
        expect(s.duckReact).toBeLessThanOrEqual(0.6);
        expect(s.falseDuck).toBeGreaterThanOrEqual(0.02);
        expect(s.falseDuck).toBeLessThanOrEqual(0.08);
      }
    }
  });
  it('a more skilful bot ducks more often on average', () => {
    const avg = (skill: number) => Array.from({ length: 200 }, (_, i) => playStyleFor(skill, `d${i}`).duckChance).reduce((a, b) => a + b, 0) / 200;
    expect(avg(SKILL_MAX)).toBeGreaterThan(avg(SKILL_MIN));
  });
});
