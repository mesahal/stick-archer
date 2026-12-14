import { describe, expect, it } from 'vitest';
import { ARCHERS, ARCHER_IDS, archerOrUnknown, archersOf, ARROWS, ARROW_IDS, BOWS, BOW_IDS, gearOfRarity, isArcherId, RARITIES, TOURS, UNKNOWN_ARCHER } from './data';
import { defaultEco, migrateEco } from './economy';
import { statsFor } from './stats';
import { generateLoadoutKeys, signLoadout, verifyLoadout } from './loadout';

describe('roster, gear and tours after phase A', () => {
  it('has 20 archers, 7 bows, 8 arrows and 8 tours', () => {
    expect(ARCHER_IDS).toHaveLength(20);
    expect(BOW_IDS).toHaveLength(7);
    expect(ARROW_IDS).toHaveLength(8);
    expect(TOURS).toHaveLength(8);
  });

  it('splits the archers Common 8 / Rare 6 / Epic 4 / Legendary 2', () => {
    expect(RARITIES.map((r) => archersOf(r).length)).toEqual([8, 6, 4, 2]);
  });

  it('keeps ids unique and each archer pointing at its own art', () => {
    expect(new Set(ARCHER_IDS).size).toBe(20);
    for (const id of ARCHER_IDS) {
      expect(ARCHERS[id].id).toBe(id);
      expect(ARCHERS[id].art).toBe(id);
      expect(ARCHERS[id].tint).toBeNull();
      expect(['avatar_p1', 'avatar_p2']).toContain(ARCHERS[id].avatar);
    }
    expect(new Set(Object.values(ARCHERS).map((a) => a.name)).size).toBe(20);
  });

  it('shows "Find it in Tour N" for 1 to 8, and N never restricts a draw', () => {
    for (const id of ARCHER_IDS) {
      expect(Number.isInteger(ARCHERS[id].unlockTour)).toBe(true);
      expect(ARCHERS[id].unlockTour).toBeGreaterThanOrEqual(1);
      expect(ARCHERS[id].unlockTour).toBeLessThanOrEqual(8);
    }
    // Owner decision 2026-12-15 (option A): the draw pool of a rarity is every archer of it, whatever the tour.
    expect(archersOf('epic')).toEqual(expect.arrayContaining(['shadow', 'samurai', 'warlock', 'assassin']));
    expect(archersOf('legendary')).toEqual(['phoenix', 'dragoon']);
  });

  it('prices every new archer like the rarity before it', () => {
    const like = { common: ARCHERS.soldier, rare: ARCHERS.ranger, epic: ARCHERS.shadow, legendary: ARCHERS.phoenix };
    for (const id of ARCHER_IDS) {
      if (id === 'adventurer') continue;
      expect([ARCHERS[id].unlockCoins, ARCHERS[id].unlockGems]).toEqual([like[ARCHERS[id].rarity].unlockCoins, like[ARCHERS[id].rarity].unlockGems]);
    }
  });

  it('keeps duel stats a function of rarity only, so new archers do not move the balance', () => {
    expect(statsFor('scout', 3)).toEqual(statsFor('soldier', 3));
    expect(statsFor('samurai', 5)).toEqual(statsFor('shadow', 5));
    expect(statsFor('dragoon', 10)).toEqual(statsFor('phoenix', 10));
  });

  it('adds the planned gear with stats inside the rarity bands', () => {
    expect(BOWS.ashwood).toMatchObject({ rarity: 'common', hp: 2, speed: 1.01 });
    expect(BOWS.gale).toMatchObject({ rarity: 'epic', hp: 8, speed: 1.055 });
    expect(ARROWS.flint).toMatchObject({ rarity: 'common', dmg: 1.02, wind: 0.95 });
    expect(ARROWS.bronze).toMatchObject({ rarity: 'rare', dmg: 1.06, wind: 0.85 });
    expect(ARROWS.thunder).toMatchObject({ rarity: 'epic', dmg: 1.1, wind: 0.75 });
    const s = statsFor('adventurer', 1, { bow: 'gale', arrow: 'thunder' });
    const base = statsFor('adventurer', 1);
    expect(s.maxHp).toBe(base.maxHp + 8);
    expect(s.dmg).toBeGreaterThan(base.dmg);
    expect(s.windMul).toBeLessThan(base.windMul);
  });

  it('draws every bow and arrow of a rarity, not just the first', () => {
    const bows = new Set<string>();
    const arrows = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      for (const rarity of ['common', 'epic'] as const) {
        const g = gearOfRarity(rarity, i / 1000);
        (g.kind === 'bow' ? bows : arrows).add(g.id);
      }
    }
    expect([...bows].sort()).toEqual(['ashwood', 'gale', 'oak', 'storm']);
    expect([...arrows].sort()).toEqual(['flint', 'iron', 'obsidian', 'thunder']);
    // Rare and Legendary keep their single bow and arrow.
    expect(gearOfRarity('rare', 0.2)).toEqual({ kind: 'bow', id: 'falcon' });
    expect(gearOfRarity('rare', 0.7)).toEqual({ kind: 'arrow', id: 'steel' });
    expect(gearOfRarity('legendary', 0.999)).toEqual({ kind: 'arrow', id: 'starfire' });
  });

  it('starts an old save with the new archers locked, and keeps what it had', () => {
    const old = defaultEco();
    for (const id of ARCHER_IDS) if (id !== 'adventurer') delete (old.archers as Record<string, unknown>)[id];
    (old.archers as Record<string, unknown>).ranger = { owned: true, level: 4, cards: 7 };
    const eco = migrateEco(old, false);
    expect(Object.keys(eco.archers)).toHaveLength(20);
    expect(eco.archers.ranger).toEqual({ owned: true, level: 4, cards: 7 });
    expect(eco.archers.dragoon).toEqual({ owned: false, level: 1, cards: 0 });
    expect(eco.archers.adventurer.owned).toBe(true);
  });

  it('falls back to an existing archer for an id this build does not know', () => {
    expect(isArcherId('scout')).toBe(true);
    expect(isArcherId('wizard')).toBe(false);
    expect(isArcherId('toString')).toBe(false);
    expect(archerOrUnknown('wizard')).toBe(UNKNOWN_ARCHER);
    expect(archerOrUnknown(undefined)).toBe(UNKNOWN_ARCHER);
    expect(ARCHERS[UNKNOWN_ARCHER]).toBeTruthy();
    expect(archerOrUnknown('assassin')).toBe('assassin');
  });

  it('signs and verifies a loadout with a new archer and new gear', async () => {
    const { privateJwk, publicJwk } = await generateLoadoutKeys();
    const claim = { uid: 'u1', archer: 'samurai' as const, level: 3, bow: 'gale' as const, arrow: 'thunder' as const, exp: 10_000 };
    const token = await signLoadout(claim, privateJwk);
    await expect(verifyLoadout(token, publicJwk, { uid: 'u1', archer: 'samurai' }, 1)).resolves.toMatchObject({ archer: 'samurai', bow: 'gale', arrow: 'thunder' });
    const forged = await signLoadout({ ...claim, archer: 'wizard' as never }, privateJwk);
    await expect(verifyLoadout(forged, publicJwk, { uid: 'u1', archer: 'wizard' }, 1)).resolves.toBeNull();
  });
});
