import { describe, expect, it } from 'vitest';
import { playStyleFor } from './playStyle';
import { simulateDuel, winRateVsNormal } from './duelSim';

describe('duel simulation', () => {
  it('is deterministic for a seed and always names one winner', () => {
    const a = { kind: 'style' as const, style: playStyleFor(0.52, 'a') };
    const b = { kind: 'normal' as const };
    expect(simulateDuel(a, b, 7)).toBe(simulateDuel(a, b, 7));
    expect([0, 1]).toContain(simulateDuel(a, b, 8));
  });

  it('a more skilful bot wins more often than a weaker one against the Normal AI (small sample, seeded)', () => {
    const uids = Array.from({ length: 8 }, (_, i) => `u${i}`);
    const weak = winRateVsNormal(0.42, uids, 4, 11);
    const strong = winRateVsNormal(0.62, uids, 4, 11);
    expect(strong).toBeGreaterThan(weak);
  }, 60_000);

  // The full pin takes about a minute, so it runs on demand: CALIBRATE=1 npx vitest run src/game/duelSim.test.ts
  // (`npm run calibrate:ai` prints the same numbers with a bigger sample).
  it.skipIf(!process.env.CALIBRATE)('the calibrated table keeps each skill within 8 points of its win rate', () => {
    const uids = Array.from({ length: 20 }, (_, i) => `cal${i}`);
    for (const skill of [0.42, 0.52, 0.62]) {
      const rate = winRateVsNormal(skill, uids, 10, 21);
      expect(Math.abs(rate - skill), `skill ${skill} won ${rate}`).toBeLessThanOrEqual(0.08);
    }
  }, 180_000);
});
