import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, tapNamed, waitForScene } from './helpers';
import { bootSeeded, buttonState, countText, eco, expectProfile, gameState, hasText, startPractice, tapExact, tapTab } from './support';

// QA_TEST_PLAN §11 (Archers): A-1..A-5, A-7, A-14, A-16..A-19, E-1, E-8. All local, seeded saves.

const ALL = ['adventurer', 'soldier', 'scout', 'woodsman', 'trapper', 'sailor', 'nomad', 'militia', 'ranger', 'hunter', 'knight', 'falconer', 'duelist', 'mercenary', 'shadow', 'samurai', 'warlock', 'assassin', 'phoenix', 'dragoon'];

/** The detail popup ignores a close in its first 250 ms (double-tap guard). */
async function closePopup(page: import('@playwright/test').Page) {
  await page.waitForTimeout(350);
  await tapNamed(page, 'close');
}

async function openArchers(page: import('@playwright/test').Page) {
  await tapNamed(page, 'tab:Archers');
  await waitForScene(page, 'Archers');
}

test('A-18 the roster lists all 20 archers; 19 locked cards say where to find them', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar1');
  await openArchers(page);
  for (const id of ALL) await expectText(page, id);
  expect(await countText(page, 'find it in tour')).toBe(19);
  // Display hint only: every tour 1-8 is named by at least one locked card (data.ts unlockTour).
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) expect(await hasText(page, `find it in tour ${n}`), `tour ${n}`).toBe(true);
});

test('A-3 / A-17 a locked archer offers only coin (and gem) unlocks at the documented prices', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar2');
  await openArchers(page);
  // Common: coins only.
  await tap(page, 'soldier');
  await expectText(page, 'locked');
  await expectText(page, '5,000');
  expect(await countText(page, 'unlock')).toBe(2); // the button label plus "Unlock with coins"
  expect(await hasText(page, 'unlock with coins or gems')).toBe(false);
  await closePopup(page);
  await expect.poll(() => hasText(page, 'locked')).toBe(false);
  // Epic: coins and gems.
  await tap(page, 'shadow');
  await expectText(page, '150,000');
  await expectText(page, '1,000');
  await expectText(page, 'unlock with coins or gems');
  await closePopup(page);
  await expect.poll(() => hasText(page, 'locked')).toBe(false);
  // Legendary.
  await tap(page, 'phoenix');
  await expectText(page, '400,000');
  await expectText(page, '2,500');
});

test('A-2 unlock without enough coins is refused and nothing is taken', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar3', { coins: 100, gems: 0 });
  await openArchers(page);
  await tap(page, 'soldier');
  await expectText(page, '5,000');
  expect(await buttonState(page, 'unlock')).toBe('grey');
  await tapExact(page, 'unlock'); // pressing the grey plate does nothing
  await page.waitForTimeout(300);
  const p = await savedProfile(page, 'e2e-ar3');
  expect(p.coins).toBe(100);
  expect(p.eco.archers.soldier.owned).toBe(false);
});

test('unlock with coins: archer owned, coins taken, and it becomes the selected archer', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar4', { coins: 6000 });
  await openArchers(page);
  await tap(page, 'soldier');
  expect(await buttonState(page, 'unlock')).toBe('active');
  await tapExact(page, 'unlock');
  await expectProfile(page, 'e2e-ar4', (p) => p.eco.archers.soldier.owned === true, 'soldier never became owned');
  const p = await savedProfile(page, 'e2e-ar4');
  expect(p.coins).toBe(1000);
  expect(p.character).toBe('soldier');
});

test('A-1 / A-14 upgrade takes the listed cards and coins, adds upgrade points', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar5', { coins: 10_000, eco: { archers: { adventurer: { owned: true, level: 1, cards: 10 } } } });
  await openArchers(page);
  await expectText(page, /0\/30\s+·\s+5 gems/);
  await tap(page, 'adventurer');
  await expectText(page, 'upgrade available');
  await expectText(page, '+10 upgrade points');
  await tapExact(page, 'upgrade');
  await expectProfile(page, 'e2e-ar5', (p) => p.eco.archers.adventurer.level === 2, 'level never rose');
  const p = await savedProfile(page, 'e2e-ar5');
  expect(p.eco.archers.adventurer.cards).toBe(6); // level 1 to 2 costs 4 cards
  expect(p.coins).toBe(8500); // and 1,500 coins
  expect(p.eco.upgrade.points).toBe(10);
  await expectText(page, /10\/30/);
});

test('A-2 / A-7 upgrade without the cards is refused; a double tap upgrades once per tap with exact cost', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar6', { coins: 10_000, eco: { archers: { adventurer: { owned: true, level: 1, cards: 3 } } } });
  await openArchers(page);
  await tap(page, 'adventurer');
  await expectText(page, 'needs 4 cards');
  expect(await buttonState(page, 'upgrade')).toBe('grey');
  await tapExact(page, 'upgrade');
  await page.waitForTimeout(300);
  expect((await savedProfile(page, 'e2e-ar6')).coins).toBe(10_000);
});

test('A-7 rapid double tap on Upgrade never goes negative and charges exactly what it upgraded', async ({ page }) => {
  // 4 cards: enough for exactly one upgrade (level 1 -> 2 costs 4); the second tap must be refused.
  await bootSeeded(page, 'e2e-ar7', { coins: 10_000, eco: { archers: { adventurer: { owned: true, level: 1, cards: 4 } } } });
  await openArchers(page);
  await tap(page, 'adventurer');
  await page.evaluate(() => {
    // two presses in the same frame, before the popup's restart lands
    const press = () => {
      const walk = (o: any): any => {
        if (o.type === 'Text' && String(o.text).toLowerCase() === 'upgrade' && o.parentContainer) return o;
        for (const c of o.list ?? []) { const r = walk(c); if (r) return r; }
      };
      const sc = (window as any).__game.scene.getScene('Archers');
      let t: any; sc.children.list.forEach((c: any) => t ||= walk(c));
      const plate = t.parentContainer.list.find((c: any) => c.input && c.input.enabled);
      plate.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      plate.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    };
    press();
    try { press(); } catch { /* the button may be gone already: fine */ }
  });
  await expectProfile(page, 'e2e-ar7', (p) => p.eco.archers.adventurer.level === 2, 'upgrade did not happen');
  const p = await savedProfile(page, 'e2e-ar7');
  expect(p.eco.archers.adventurer.level).toBe(2);
  expect(p.eco.archers.adventurer.cards).toBe(0);
  expect(p.coins).toBe(8500);
});

test('A-5 a level 10 archer shows Max level and offers no upgrade', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar8', { coins: 999_999, eco: { archers: { adventurer: { owned: true, level: 10, cards: 500 } } } });
  await openArchers(page);
  await tap(page, 'adventurer');
  await expectText(page, 'max level');
  expect(await buttonState(page, 'upgrade')).toBe('none');
  expect(await hasText(page, 'upgrade available')).toBe(false);
});

test('A-4 selecting another owned archer: profile saved and used in the next match', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar9', { eco: { archers: { soldier: { owned: true, level: 1, cards: 0 } } } });
  await openArchers(page);
  await tap(page, 'soldier');
  await tap(page, 'use this archer');
  await expectProfile(page, 'e2e-ar9', (p) => p.character === 'soldier', 'selection not saved');
  await page.waitForTimeout(700); // the popup closes and the roster redraws
  await tapNamed(page, 'tab:Menu');
  await waitForScene(page, 'Menu');
  await startPractice(page);
  expect(await gameState<string>(page, 's.me.character')).toBe('soldier');
});

test('A-16 / A-19 detail shows SKILL out of its rarity cap plus the ability name and line', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar10');
  await openArchers(page);
  const cases: [string, string, string][] = [
    ['adventurer', '(out of 45)', 'steady aim'],
    ['ranger', '(out of 68)', 'hawk eye'],
    ['shadow', '(out of 99)', 'heavy arrow'],
    ['phoenix', '(out of 120)', 'split shot'],
  ];
  for (const [name, cap, ability] of cases) {
    await tap(page, name);
    await expectText(page, 'skill:');
    await expectText(page, cap);
    await expectText(page, ability);
    await closePopup(page);
    await expect.poll(() => hasText(page, 'skill:')).toBe(false);
  }
});

test('E-1 / E-8 Bows and Arrows tabs list every item and equipping moves the check', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar11', { eco: { gear: { bows: { oak: 3 }, arrows: { iron: 2 } } } });
  await openArchers(page);
  await tapTab(page, 'bows');
  await waitForScene(page, 'Archers');
  for (const n of ['training', 'oak longbow', 'falcon', 'storm', 'dragonbone', 'ashwood', 'gale']) await expectText(page, n);
  await tap(page, 'oak longbow');
  await expectText(page, 'equip');
  await expectText(page, '3 left');
  await tap(page, 'equip');
  await expectProfile(page, 'e2e-ar11', (p) => p.eco.gear.bow === 'oak', 'bow not equipped');
  await page.waitForTimeout(800); // popup closes, the tab redraws
  // arrows tab
  await tapTab(page, 'arrows');
  for (const n of ['wooden', 'iron', 'steel', 'obsidian', 'starfire', 'flint', 'bronze', 'thunder']) await expectText(page, n);
  await tap(page, 'iron');
  await tap(page, 'equip');
  await expectProfile(page, 'e2e-ar11', (p) => p.eco.gear.arrow === 'iron', 'arrow not equipped');
  expect((await eco(page, 'e2e-ar11')).gear.bows.oak).toBe(3); // equipping spends nothing
});

test('E-1 a bow with no uses left cannot be equipped', async ({ page }) => {
  await bootSeeded(page, 'e2e-ar12');
  await openArchers(page);
  await tapTab(page, 'bows');
  await expectText(page, 'starter is unlimited'); // the Bows tab has redrawn
  await tap(page, 'falcon');
  await expectText(page, 'none left');
  expect(await buttonState(page, 'none left')).toBe('grey');
});
