import { describe, expect, it } from 'vitest';
import { DEFAULT_FEATURES, featureOn, features, readFeatures, setFeatures } from './features';

describe('game-wide features', () => {
  it('are off unless the doc says exactly true', () => {
    expect(DEFAULT_FEATURES.sit).toBe(false);
    for (const raw of [null, undefined, 'x', {}, { sit: 'true' }, { sit: 1 }]) expect(readFeatures(raw)).toEqual({ sit: false });
    expect(readFeatures({ sit: true, other: 1 })).toEqual({ sit: true });
  });

  it('take the server value, and a dev build can override it from the URL', () => {
    setFeatures({ sit: true });
    expect(features.sit).toBe(true);
    expect(featureOn('sit', '', false)).toBe(true);
    expect(featureOn('sit', '?sit=0', false)).toBe(true); // release builds ignore the URL
    expect(featureOn('sit', '?sit=0', true)).toBe(false);
    setFeatures({ sit: false });
    expect(featureOn('sit', '?sit=1', true)).toBe(true);
    expect(featureOn('sit', '?profile=a', true)).toBe(false);
  });
});
