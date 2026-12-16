// src/game/abilities.test.ts
import { describe, expect, it } from 'vitest';
import { ARCHER_IDS, ARCHERS } from '../economy/data';
import { ABILITIES, ABILITY_IDS, abilityOf, AI_ARMS, HEAVY, isAbilityId, limbDamage, METER, meterAfterHit, shotsFor, shotWindMul, SPLIT } from './abilities';

describe('which archer has which ability', () => {
  it('follows rarity', () => {
    expect(abilityOf('adventurer')).toBe('steady'); // common
    expect(abilityOf('ranger')).toBe('hawkeye'); // rare
    expect(abilityOf('shadow')).toBe('heavy'); // epic
    expect(abilityOf('phoenix')).toBe('split'); // legendary
  });
  it('every archer has one with a name and a line of text', () => {
    for (const id of ARCHER_IDS) {
      const a = ABILITIES[abilityOf(id)];
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.blurb.length).toBeGreaterThan(0);
    }
    expect(ARCHERS.phoenix.rarity).toBe('legendary');
  });
  it('isAbilityId accepts only the four ids', () => {
    for (const id of ABILITY_IDS) expect(isAbilityId(id)).toBe(true);
    expect(isAbilityId('nuke')).toBe(false);
    expect(isAbilityId(undefined)).toBe(false);
  });
});

describe('meter', () => {
  it('fills with damage dealt, capped at full', () => {
    expect(meterAfterHit([0, 0], 0, 1, 30, false)).toEqual([30, 0]);
    expect(meterAfterHit([90, 0], 0, 1, 30, false)).toEqual([METER.full, 0]);
  });
  it('a death gives the victim a comeback bonus', () => {
    expect(meterAfterHit([0, 10], 0, 1, 40, true)).toEqual([40, 10 + METER.onDeath]);
  });
  it('hitting yourself fills nothing', () => {
    expect(meterAfterHit([0, 0], 0, 0, 30, false)).toEqual([0, 0]);
  });
  it('does not change its input', () => {
    const m: [number, number] = [5, 5];
    meterAfterHit(m, 0, 1, 30, true);
    expect(m).toEqual([5, 5]);
  });
});

describe('effects', () => {
  it('Heavy Arrow ignores wind and hits harder; others change nothing', () => {
    expect(shotWindMul(0.8, 'heavy')).toBe(0);
    expect(shotWindMul(0.8, 'split')).toBe(0.8);
    expect(shotWindMul(0.8)).toBe(0.8);
    expect(limbDamage(30, 'heavy')).toBe(Math.round(30 * HEAVY.dmgMul));
    expect(limbDamage(30, 'split')).toBe(30);
    expect(limbDamage(30)).toBe(30);
  });

  it('Split Shot makes three arrows: the base id plus b and c, fanned by the spread, same speed', () => {
    const vel = { x: 12, y: 3 };
    const shots = shotsFor('1-2-3', vel, 'split');
    expect(shots.map((s) => s.shotId)).toEqual(['1-2-3', '1-2-3b', '1-2-3c']);
    const ang = (v: { x: number; y: number }) => (Math.atan2(v.y, v.x) * 180) / Math.PI;
    expect(ang(shots[0].vel)).toBeCloseTo(ang(vel));
    expect(ang(shots[1].vel) - ang(vel)).toBeCloseTo(SPLIT.spreadDeg);
    expect(ang(shots[2].vel) - ang(vel)).toBeCloseTo(-SPLIT.spreadDeg);
    for (const s of shots) expect(Math.hypot(s.vel.x, s.vel.y)).toBeCloseTo(Math.hypot(vel.x, vel.y));
  });

  it('every other shot is one arrow with the same id', () => {
    expect(shotsFor('0-1-1', { x: 1, y: 1 })).toEqual([{ shotId: '0-1-1', vel: { x: 1, y: 1 } }]);
    expect(shotsFor('0-1-1', { x: 1, y: 1 }, 'heavy')).toHaveLength(1);
  });

  it('the computer arms only Heavy and Split', () => expect(AI_ARMS).toEqual(['heavy', 'split']));
});
