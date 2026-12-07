import { describe, expect, it } from 'vitest';
import { chooseAd, TEST_REWARDED_UNIT } from './adsMode';

describe('chooseAd (ECONOMY.md §11.7: test ads unless the server says live)', () => {
  const env = { debug: false, liveUnit: 'ca-app-pub-1/2' };
  it('uses the test unit by default and when the answer is missing or odd', () => {
    for (const mode of [undefined, null, {}, { live: false }, { live: 'true' }]) {
      expect(chooseAd(mode as never, env)).toEqual({ isTesting: true, adId: TEST_REWARDED_UNIT });
    }
  });
  it('uses the live unit only when the server says live', () => {
    expect(chooseAd({ live: true }, env)).toEqual({ isTesting: false, adId: 'ca-app-pub-1/2' });
  });
  it('never goes live in a debug build or with no live unit configured', () => {
    expect(chooseAd({ live: true }, { ...env, debug: true }).isTesting).toBe(true);
    expect(chooseAd({ live: true }, { ...env, liveUnit: '' }).isTesting).toBe(true);
  });
});
