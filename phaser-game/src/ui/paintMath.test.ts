import { describe, expect, it } from 'vitest';
import { bustCrop, panelKey, statFractions, type PanelStyle } from './paintMath';

const S: PanelStyle = { top: '#2a63c4', bottom: '#1d4aa0', radius: 24, border: 3, borderColor: '#ffffff' };

describe('panelKey', () => {
  it('is stable for the same size and style', () => {
    expect(panelKey(300, 200, S)).toBe(panelKey(300, 200, { ...S }));
  });
  it('rounds sizes so fractional layouts share a texture', () => {
    expect(panelKey(300.4, 199.6, S)).toBe(panelKey(300, 200, S));
  });
  it('differs when any style field differs', () => {
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, top: '#000000' }));
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, gloss: true }));
    expect(panelKey(300, 200, S)).not.toBe(panelKey(300, 200, { ...S, shadow: false }));
  });
});

describe('bustCrop', () => {
  it('takes a centred square from the top 45% of a sprite', () => {
    expect(bustCrop(360, 480)).toEqual({ sx: 72, sy: 0, sw: 216, sh: 216 });
  });
  it('never crops wider than the sprite', () => {
    expect(bustCrop(100, 480)).toEqual({ sx: 0, sy: 0, sw: 100, sh: 100 });
  });
});

describe('statFractions', () => {
  const top = { maxHp: 200, dmg: 2, drawTime: 1 };
  it('is 1 for the strongest archer', () => {
    expect(statFractions(top, top)).toEqual({ health: 1, damage: 1, speed: 1 });
  });
  it('scales health and damage linearly and speed by inverse draw time', () => {
    expect(statFractions({ maxHp: 100, dmg: 1, drawTime: 2 }, top)).toEqual({ health: 0.5, damage: 0.5, speed: 0.5 });
  });
  it('clamps to 0..1', () => {
    expect(statFractions({ maxHp: 400, dmg: 4, drawTime: 0.5 }, top)).toEqual({ health: 1, damage: 1, speed: 1 });
  });
});
