import { describe, expect, it } from 'vitest';
import { DEFAULT_FEATURES, FEATURE_KEYS, featureOn, features, readFeatures, setFeatures, sitKey } from './features';

describe('game-wide features', () => {
  it('Sit is off and the game parts are on unless the doc says otherwise', () => {
    expect(DEFAULT_FEATURES).toEqual({ sitPractice: false, sitBot: false, sitOnline: false, sitFriend: false, spinWin: true, targetSmash: true, challenges: true, online: true });
    for (const raw of [null, undefined, 'x', 7, {}, { sitBot: 'true' }, { sitBot: 1 }, { spinWin: 0 }, { online: null }]) expect(readFeatures(raw)).toEqual(DEFAULT_FEATURES);
  });

  it('a game part goes off only for exactly false, and Sit on only for exactly true', () => {
    const f = readFeatures({ spinWin: false, targetSmash: false, challenges: false, online: false, sitBot: true, sitFriend: true });
    expect(f).toEqual({ sitPractice: false, sitBot: true, sitOnline: false, sitFriend: true, spinWin: false, targetSmash: false, challenges: false, online: false });
  });

  it('the first doc had one `sit`: it decides every Sit switch that is not set by name, and never the game parts', () => {
    expect(readFeatures({ sit: true })).toEqual({ ...DEFAULT_FEATURES, sitPractice: true, sitBot: true, sitOnline: true, sitFriend: true });
    expect(readFeatures({ sit: true, sitOnline: false })).toMatchObject({ sitPractice: true, sitOnline: false });
    expect(readFeatures({ sit: false })).toEqual(DEFAULT_FEATURES);
    expect(Object.keys(DEFAULT_FEATURES).sort()).toEqual([...FEATURE_KEYS].sort());
  });

  it('picks the Sit switch of the match type', () => {
    expect(sitKey('cpu', undefined)).toBe('sitPractice');
    expect(sitKey('bot', false)).toBe('sitBot');
    expect(sitKey('online', false)).toBe('sitOnline');
    expect(sitKey('online', true)).toBe('sitFriend');
    expect(sitKey('bot', true)).toBe('sitFriend'); // a friend duel against a server bot
  });

  it('take the server value, and a dev build can override it from the URL', () => {
    setFeatures(readFeatures({ sitPractice: true }));
    expect(features.sitPractice).toBe(true);
    expect(featureOn('sitPractice', '', false)).toBe(true);
    expect(featureOn('sitPractice', '?sit=0', false)).toBe(true); // release builds ignore the URL
    expect(featureOn('sitPractice', '?sit=0', true)).toBe(false);
    expect(featureOn('sitBot', '?sit=1', true)).toBe(true); // ?sit covers all four
    expect(featureOn('sitBot', '?sit=1&sitBot=0', true)).toBe(false); // a named key wins
    expect(featureOn('online', '?online=0', true)).toBe(false);
    expect(featureOn('spinWin', '?sit=1', true)).toBe(true); // ?sit never touches the game parts
    setFeatures({ ...DEFAULT_FEATURES });
    expect(featureOn('sitPractice', '?profile=a', true)).toBe(false);
  });
});
