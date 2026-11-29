import { describe, expect, it } from 'vitest';
import { defaultEco, migrateEco } from '../economy/economy';
import { conform } from './conform';

const DEFAULTS = {
  coins: 250,
  name: '',
  activeMatchId: null as string | null,
  pendingMatches: [] as { matchId: string }[],
  eco: defaultEco(),
};

describe('conform (QA B4: a save with the wrong types)', () => {
  it('keeps values of the right type and keys the defaults do not know', () => {
    const out = conform({ coins: 900, name: 'Ann', activeMatchId: 'm1', extra: 7 }, DEFAULTS);
    expect(out.coins).toBe(900);
    expect(out.name).toBe('Ann');
    expect(out.activeMatchId).toBe('m1');
    expect((out as unknown as { extra: number }).extra).toBe(7);
  });

  it('repairs the save that broke HOME in QA run 1', () => {
    const bad = { coins: 'lots', eco: { chests: 'oops', archers: null }, pendingMatches: null, recentOpponents: 5 };
    const out = conform(bad, DEFAULTS);
    expect(out.coins).toBe(250);
    expect(out.pendingMatches).toEqual([]);
    expect(out.eco.chests).toEqual([null, null, null, null]);
    expect(out.eco.archers.adventurer).toEqual({ owned: true, level: 1, cards: 0 });
    // and the migration after it still works on the repaired value
    expect(migrateEco(out.eco, false).chests).toHaveLength(4);
  });

  it('keeps chest objects, replaces junk slots, and fixes numbers that are not finite', () => {
    const chest = { tier: 'gold', startedAt: 0, mult: 1 };
    const eco = { ...defaultEco(), chests: [chest, 'x', null, 3] };
    const out = conform({ coins: Infinity, eco }, DEFAULTS);
    expect(out.coins).toBe(250);
    expect(out.eco.chests).toEqual([chest, null, null, null]);
  });

  it('drops null entries from lists and never shares arrays with the defaults', () => {
    const out = conform({ pendingMatches: [null, { matchId: 'a' }] }, DEFAULTS);
    expect(out.pendingMatches).toEqual([{ matchId: 'a' }]);
    const fresh = conform(undefined, DEFAULTS);
    fresh.eco.chests[0] = { tier: 'basic', startedAt: 0, mult: 1 } as never;
    expect(DEFAULTS.eco.chests[0]).toBeNull();
  });
});
