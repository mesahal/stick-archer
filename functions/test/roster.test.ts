import { describe, expect, it } from 'vitest';
import { LEGACY_BOT_IDS } from '../../phaser-game/src/economy/botIds';
import { loadRoster, newBotId, resetRosterCache, rosterOf } from '../src/roster';

function fakeDb(stored: string[] | undefined) {
  const state = { ids: stored, creates: 0 };
  const db = {
    doc: () => ({
      get: async () => ({ get: () => state.ids }),
      create: async (d: { ids: string[] }) => { state.creates++; if (state.ids) throw new Error('exists'); state.ids = d.ids; },
    }),
  };
  return { db: db as never, state };
}

describe('bot roster', () => {
  it('an empty database is seeded with the original ids exactly once', async () => {
    resetRosterCache();
    const { db, state } = fakeDb(undefined);
    const r = await loadRoster(db, 1);
    expect(r.ids).toEqual(LEGACY_BOT_IDS);
    expect(state.creates).toBe(1);
    await loadRoster(db, 2); // cached
    expect(state.creates).toBe(1);
  });

  it('a stored roster wins over the built-in ids, and the cache expires after a minute', async () => {
    resetRosterCache();
    const first = fakeDb(['a'.repeat(28)]);
    expect((await loadRoster(first.db, 0)).has('a'.repeat(28))).toBe(true);
    expect((await loadRoster(first.db, 0)).has(LEGACY_BOT_IDS[0])).toBe(false);
    first.state.ids = ['b'.repeat(28)];
    expect((await loadRoster(first.db, 30_000)).has('b'.repeat(28))).toBe(false); // still cached
    expect((await loadRoster(first.db, 61_000)).has('b'.repeat(28))).toBe(true);
  });

  it('has() answers false for anything that is not a listed id', () => {
    const r = rosterOf(['x']);
    expect([r.has('x'), r.has('y'), r.has(undefined), r.has(5)]).toEqual([true, false, false, false]);
  });

  it('new ids look like uids and do not repeat', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newBotId()));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{28}$/);
    for (const id of LEGACY_BOT_IDS) expect(ids.has(id)).toBe(false);
  });
});
