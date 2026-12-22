import { expect, test } from '@playwright/test';
import { ADMIN_URL, auth, newPlayer, signInAdminPage, uidOf } from './harness';

// Proves the three paths every emulator spec relies on: several players in several browser contexts,
// each a real signed-in Firebase user; and the real admin page calling the real `admin` function.

test('two browser contexts are two signed-in players on the emulators', async ({ browser }) => {
  const c1 = await browser.newContext();
  const c2 = await browser.newContext();
  const a = await newPlayer(c1, 'fa');
  const b = await newPlayer(c2, 'fb');
  const [ua, ub] = [await uidOf(a.page), await uidOf(b.page)];
  expect(ua).not.toEqual(ub);
  expect((await auth.getUser(ua)).uid).toBe(ua); // really exists in the Auth emulator
  expect((await auth.getUser(ub)).uid).toBe(ub);
  expect(a.errors.filter((e) => /pageerror/.test(e))).toEqual([]);
});

test('the real admin page signs in an owner and lists players from the real admin function', async ({ browser }) => {
  const player = await newPlayer(await browser.newContext(), 'fp');
  await uidOf(player.page);
  const page = await (await browser.newContext()).newPage();
  const { email } = await signInAdminPage(page, 'owner');
  await expect(page.locator('#who-email')).toHaveText(email);
  await expect(page.locator('#who-role')).toHaveText('owner');
  await page.locator('#tabs button', { hasText: 'Players' }).first().click();
  await expect(page.locator('#view table tbody tr').first()).toBeVisible({ timeout: 30_000 });
  void ADMIN_URL;
});
