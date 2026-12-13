import { describe, expect, it } from 'vitest';
import { SWAY } from '../config';
import { AIController } from './ai';
import { generateArena } from './arena';
import { envFor } from './ballistics';
import { bowPointFor, centerFor, zonesFor } from './geometry';
import { playStyleFor } from './playStyle';
import type { Archer } from './archer';

/** A structural stand-in for the Phaser archer: only what the controller reads. */
function fakeArcher(feet: { x: number; y: number }, facing: 1 | -1) {
  let phase = Math.random() * 6;
  const a = {
    dead: false, charging: false, chargeTime: 0, drawTime: 1.5, aimDeg: 0, aimOverride: null as number | null, facing,
    stats: { windMul: 1, speedMul: 1 },
    bowPoint: () => bowPointFor(feet, facing),
    center: () => centerFor(feet),
    zones: () => zonesFor(feet, facing === 1 ? -1 : 1),
    beginCharge() { a.charging = true; a.chargeTime = 0; return true; },
    cancelCharge() { a.charging = false; },
    tick(dt: number) {
      phase += dt * SWAY.hz * Math.PI * 2;
      a.aimDeg = SWAY.minDeg + (SWAY.maxDeg - SWAY.minDeg) * ((Math.sin(phase) + 1) / 2);
      if (a.charging) a.chargeTime = Math.min(a.drawTime, a.chargeTime + dt);
    },
  };
  return a;
}

function setup(style?: ReturnType<typeof playStyleFor>, difficulty: 'normal' | 'hard' = 'normal') {
  const L = generateArena(5);
  const env = envFor(L);
  const me = fakeArcher({ x: L.platforms[1].x, y: L.surfaces[1] }, -1);
  const foe = fakeArcher({ x: L.platforms[0].x, y: L.surfaces[0] }, 1);
  const ai = new AIController(me as unknown as Archer, foe as unknown as Archer, difficulty, () => env, () => L.solids, style);
  return { me, foe, ai };
}

describe('AIController with a play style', () => {
  it('never takes the bow off the sway, and fires within the angle range a human can reach', () => {
    const { me, ai } = setup(playStyleFor(0.55, 'bot'));
    const angles: number[] = [];
    ai.fire = () => {
      angles.push(me.aimDeg);
      me.charging = false;
    };
    for (let i = 0; i < 60 * 40; i++) {
      me.tick(1 / 60);
      ai.update(1 / 60);
      expect(me.aimOverride).toBeNull();
    }
    expect(angles.length).toBeGreaterThan(3);
    for (const a of angles) {
      expect(a).toBeGreaterThanOrEqual(SWAY.minDeg - 1e-6);
      expect(a).toBeLessThanOrEqual(SWAY.maxDeg + 1e-6);
    }
  });

  it('without a style it steers to the solved angle exactly as before', () => {
    const { me, ai } = setup(undefined, 'hard');
    let sawOverride = false;
    ai.fire = () => { me.charging = false; };
    for (let i = 0; i < 60 * 10; i++) {
      me.tick(1 / 60);
      ai.update(1 / 60);
      if (me.aimOverride !== null) sawOverride = true;
    }
    expect(sawOverride).toBe(true);
  });

  it('stops and lets go of a draw when the round ends (a dead foe)', () => {
    const { me, foe, ai } = setup(playStyleFor(0.55, 'bot'));
    ai.fire = () => { me.charging = false; };
    // Run until it is mid-draw, then end the round.
    for (let i = 0; i < 60 * 12 && !me.charging; i++) { me.tick(1 / 60); ai.update(1 / 60); }
    expect(me.charging).toBe(true);
    foe.dead = true;
    ai.update(1 / 60);
    expect(me.charging).toBe(false);
  });
});
