import { expect, test } from '@playwright/test';
import { boot, clickReal, expectText, savedProfile, screenText, tap, tapNamed, waitForScene } from './helpers';

test('L4 a corrupt save still boots', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('e2e-corrupted')) {
      localStorage.setItem('stickarcher.profile.v1.e2e-l4', '{not json');
      localStorage.setItem('stickarcher.settings.v1', '[[[');
      localStorage.setItem('e2e-corrupted', '1');
    }
  });
  const errors = await boot(page, 'e2e-l4');
  await expectText(page, 'play');
  expect(errors.filter((e) => /pageerror/.test(e))).toEqual([]);
});

test('L8 ?canvas draws HOME and the tabs in Canvas mode', async ({ page }) => {
  const errors = await boot(page, 'e2e-l8', '&canvas');
  expect(await page.evaluate(() => (window as any).__game.renderer.type)).toBe(1); // Phaser.CANVAS
  for (const scene of ['Archers', 'Shop', 'Goals', 'Friends']) {
    await tapNamed(page, `tab:${scene}`);
    await waitForScene(page, scene);
  }
  expect(errors).toEqual([]);
});

test('the Free Rewards popup opens once on a fresh save and a claim pays out and survives a reload', async ({ page }) => {
  await boot(page, 'e2e-free', '&keepdaily');
  await expectText(page, 'free rewards');
  const before = await savedProfile(page, 'e2e-free');
  await tap(page, 'collect now').catch(() => tap(page, 'collect'));
  await expect.poll(async () => (await savedProfile(page, 'e2e-free')).coins + (await savedProfile(page, 'e2e-free')).gems).toBeGreaterThan(before.coins + before.gems);
  const after = await savedProfile(page, 'e2e-free');
  await page.reload();
  await waitForScene(page, 'Menu');
  const reloaded = await savedProfile(page, 'e2e-free');
  expect(reloaded.coins).toBe(after.coins);
  expect(reloaded.gems).toBe(after.gems);
});

test('Shop and Archers list their goods', async ({ page }) => {
  await boot(page, 'e2e-shop');
  await tapNamed(page, 'tab:Shop');
  await waitForScene(page, 'Shop');
  await expect.poll(async () => (await screenText(page)).length).toBeGreaterThan(8);
  await tapNamed(page, 'tab:Archers');
  await waitForScene(page, 'Archers');
  await expectText(page, 'adventurer');
});

test('Rank (Goals) and Friends screens open without a sign-in wall crash', async ({ page }) => {
  const errors = await boot(page, 'e2e-social');
  await tapNamed(page, 'tab:Goals');
  await waitForScene(page, 'Goals');
  await tapNamed(page, 'tab:Friends');
  await waitForScene(page, 'Friends');
  expect(errors).toEqual([]);
});

// N10 / B16: hammering a button must not stack popups or pay twice.
test('N10 spam-clicking Practice opens one popup, not a stack', async ({ page }) => {
  await boot(page, 'e2e-n10a');
  const stacked: number[] = [];
  for (let i = 0; i < 8; i++) {
    await clickReal(page, 'practice', 0, 1).catch(() => {});
    stacked.push((await screenText(page)).filter((t) => t.startsWith('vs the computer')).length);
  }
  await page.waitForTimeout(600);
  stacked.push((await screenText(page)).filter((t) => t.startsWith('vs the computer')).length);
  // Under load a late tap can land on the dim and close the popup (fine); two at once is the bug (B16).
  expect(Math.max(...stacked)).toBeLessThanOrEqual(1);
  expect(stacked.some((n) => n === 1)).toBe(true);
});

test('F5 spam-clicking Collect now pays the hourly reward once', async ({ page }) => {
  await boot(page, 'e2e-f5', '&keepdaily');
  await expectText(page, 'collect now');
  const wallet = async () => { const p = await savedProfile(page, 'e2e-f5'); return p.coins + p.gems; };
  const before = await wallet();
  await page.waitForTimeout(500); // the popup is still fading in
  await clickReal(page, 'collect now');
  await expect.poll(wallet).toBeGreaterThan(before);
  const once = await wallet();
  // After the first claim the button is spent or gone; hammering whatever is left must not pay again.
  for (let i = 0; i < 8; i++) await clickReal(page, 'collect now').catch(() => {});
  await page.waitForTimeout(600);
  expect(await wallet()).toBe(once);
});
