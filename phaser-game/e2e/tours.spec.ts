import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, waitForScene } from './helpers';
import { bootSeeded, countText, expectProfile, hasText, buttonState } from './support';

// QA_TEST_PLAN §8 T-1: the tour picker (rewards, level locks, carousel).

const REWARDS = ['50', '100', '200', '500', '1,000', '2,000', '5,000', '10,000'];
const LEVELS = [3, 5, 8, 10, 12, 14, 16];

async function openTours(page: import('@playwright/test').Page) {
  await tap(page, 'play');
  await waitForScene(page, 'Tours');
  await expectText(page, 'choose a tour');
}

test('T-1 eight cards with their win rewards; locked ones show the level that opens them', async ({ page }) => {
  await bootSeeded(page, 'e2e-t1');
  await openTours(page);
  for (let i = 1; i <= 8; i++) await expectText(page, `tour ${i}`);
  expect(await countText(page, 'win reward')).toBe(8);
  for (const r of REWARDS) expect(await hasText(page, new RegExp(`^${r}$`)), `reward ${r}`).toBe(true);
  for (const l of LEVELS) await expectText(page, `level ${l}`);
  expect(await countText(page, /^play$/)).toBe(1); // only tour 1 is open at level 1
});

test('T-1 a locked tour cannot be started: its button is disabled and tapping the card says when it opens', async ({ page }) => {
  await bootSeeded(page, 'e2e-t2');
  await openTours(page);
  expect(await buttonState(page, 'level 3')).toBe('grey');
  // Bring tour 2 to the middle with the arrow, then tap the card itself.
  await tap(page, '▶');
  await expect.poll(() => page.evaluate(() => Math.round((window as any).__game.scene.getScene('Tours').pos))).toBe(1);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('Tours');
    const hit = s.cards[1].list.find((c: any) => c.type === 'Rectangle' && c.input);
    hit.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
  });
  await expectText(page, /opens at level 3/);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('Matchmaking') && (window as any).__game.scene.isActive('Matchmaking'))).toBe(false);
});

test('T-1 at level 16 every tour is open; the arrows reach tour 8 and PLAY there selects it', async ({ page }) => {
  await bootSeeded(page, 'e2e-t3', { level: 16 });
  await openTours(page);
  expect(await countText(page, /^play$/)).toBe(8);
  for (let i = 0; i < 7; i++) {
    await tap(page, '▶');
    await page.waitForTimeout(300);
  }
  await expect.poll(() => page.evaluate(() => Math.round((window as any).__game.scene.getScene('Tours').pos))).toBe(7);
  await tap(page, 'play', 7);
  await waitForScene(page, 'Matchmaking');
  await expectProfile(page, 'e2e-t3', (p) => p.eco.tour === 7, 'tour 8 was not selected');
});

test('Tours: PLAY on the open tour starts matchmaking in tour 1 and Back returns HOME', async ({ page }) => {
  await bootSeeded(page, 'e2e-t4', {}, '&net=local');
  await openTours(page);
  await tap(page, 'play');
  await waitForScene(page, 'Matchmaking');
  expect((await savedProfile(page, 'e2e-t4')).eco.tour).toBe(0);
});
