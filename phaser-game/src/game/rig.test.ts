// src/game/rig.test.ts
import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIM_MID, RigDef, solveRig } from './rig';
import { rigFor, RIGS } from './rigData';

const def: RigDef = {
  waist: { x: 190, y: 290 },
  neck: { x: 200, y: 140 },
  frontShoulder: { x: 215, y: 160 },
  backShoulder: { x: 185, y: 165 },
  cheek: { x: -44, y: -2 },
  restArmDeg: 0,
  frontUpperLen: 55,
  frontForeLen: 60,
  backUpperLen: 55,
  backForeLen: 55,
  frontHandLen: 17,
  backHandLen: 17,
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('solveRig', () => {
  it('keeps the front arm two bones long at every aim', () => {
    for (const aimDeg of [SWAY.minDeg, AIM_MID, SWAY.maxDeg]) {
      const p = solveRig(def, { aimDeg, pose: 'charge', charge01: 1 });
      expect(dist(p.frontShoulder, p.frontElbow)).toBeCloseTo(def.frontUpperLen, 3);
      expect(dist(p.frontElbow, p.grip)).toBeCloseTo(def.frontForeLen, 3);
    }
  });
  it('leans the torso back and tilts the bow back when aiming up, forward and forward when aiming down', () => {
    const up = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    const down = solveRig(def, { aimDeg: SWAY.minDeg, pose: 'charge', charge01: 1 });
    expect(up.torsoDeg).toBeLessThan(0);
    expect(down.torsoDeg).toBeGreaterThan(0);
    expect(up.bowTiltDeg).toBeLessThan(down.bowTiltDeg);
  });
  it('raises the fist when aiming up', () => {
    const up = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    const down = solveRig(def, { aimDeg: SWAY.minDeg, pose: 'charge', charge01: 1 });
    expect(up.grip.y).toBeLessThan(down.grip.y);
  });
  it('pulls the string hand from the bow to the cheek as the draw grows', () => {
    const none = solveRig(def, { aimDeg: AIM_MID, pose: 'charge', charge01: 0 });
    const full = solveRig(def, { aimDeg: AIM_MID, pose: 'charge', charge01: 1 });
    expect(dist(none.draw, none.grip)).toBeLessThan(dist(full.draw, full.grip));
    expect(dist(full.draw, { x: full.neck.x + def.cheek.x, y: full.neck.y + def.cheek.y })).toBeLessThan(40);
  });
  it('keeps the back arm two bones long even when the hand is out of reach', () => {
    const p = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 1 });
    expect(dist(p.backShoulder, p.backElbow)).toBeCloseTo(def.backUpperLen, 3);
    expect(dist(p.backElbow, p.draw)).toBeCloseTo(def.backForeLen, 3);
  });
  it('idle is the ready stance: the same arm as the drawn pose with the string at the bow', () => {
    const idle = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'idle', charge01: 0 });
    const charge = solveRig(def, { aimDeg: SWAY.maxDeg, pose: 'charge', charge01: 0 });
    expect(idle.grip).toEqual(charge.grip);
    expect(idle.draw).toEqual(charge.draw);
  });
});


describe('rig data', () => {
  it('every rigged archer has all seven parts with unique draw orders and sane bone lengths', () => {
    for (const [art, r] of Object.entries(RIGS)) {
      expect(r.parts.map((p) => p.name).sort(), art).toEqual(['backFore', 'backUpper', 'frontFore', 'frontUpper', 'head', 'legs', 'torso']);
      expect(new Set(r.parts.map((p) => p.z)).size, art).toBe(7);
      for (const len of [r.def.frontUpperLen, r.def.frontForeLen, r.def.backUpperLen, r.def.backForeLen]) {
        expect(len, art).toBeGreaterThan(20);
        expect(len, art).toBeLessThan(120);
      }
    }
  });
  it('rigFor finds the Adventurer and nobody else yet', () => {
    expect(rigFor('adventurer')).toBeDefined();
    expect(rigFor('nobody')).toBeUndefined();
  });
});

describe('Adventurer rig', () => {
  it('draws the string hand to the cheek at full draw and keeps both arms whole', () => {
    const r = rigFor('adventurer')!;
    const p = solveRig(r.def, { aimDeg: AIM_MID, pose: 'charge', charge01: 1 });
    const cheek = { x: p.neck.x + r.def.cheek.x, y: p.neck.y + r.def.cheek.y };
    expect(dist(p.draw, cheek)).toBeLessThan(25);
    expect(dist(p.backShoulder, p.backElbow)).toBeCloseTo(r.def.backUpperLen, 3);
    expect(dist(p.frontShoulder, p.frontElbow)).toBeCloseTo(r.def.frontUpperLen, 3);
  });
});
