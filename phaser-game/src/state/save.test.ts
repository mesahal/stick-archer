import { beforeEach, describe, expect, it } from 'vitest';
import { profile, xpToAdvance } from './save';

describe('economy (Unity ProfileManager rules)', () => {
  beforeEach(() => {
    Object.assign(profile, { coins: 0, gems: 0, level: 1, xp: 0, wins: 0, losses: 0, lastHourlyClaim: 0, last12hClaim: 0 });
  });

  it('xp curve is 136 + (L-1)*117: 136 at level 1, about 10,000 at level 85', () => {
    expect(xpToAdvance(1)).toBe(136);
    expect(xpToAdvance(3)).toBe(370);
    expect(xpToAdvance(85)).toBeGreaterThan(9900);
    expect(xpToAdvance(85)).toBeLessThan(10_100);
  });

});
