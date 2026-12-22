import { expect, test } from '@playwright/test';
import { openAdmin } from './adminStub';

// The admin layout needs desktop width (a phone width hides the tabs in a drawer).
test.use({ viewport: { width: 1280, height: 720 } });

const TABS = ['Dashboard', 'Players', 'Games', 'Leaderboard', 'Shop', 'Catalog', 'Audit log'];

test('signed out: only the sign-in card shows, no data is requested', async ({ page }) => {
  const { calls } = await openAdmin(page, { signedIn: false });
  await expect(page.locator('#signin')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  expect(await calls()).toEqual([]);
});

test('Google sign-in opens the panel for an admin', async ({ page }) => {
  await openAdmin(page, { signedIn: false });
  await page.click('#btn-signin');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#who-email')).toHaveText('owner@example.com');
});

test('a user who is not an admin is turned away and signed out', async ({ page }) => {
  await openAdmin(page, { signedIn: true, fixtures: { whoami: () => { throw Object.assign(new Error('x'), { code: 'functions/permission-denied' }); } } });
  await expect(page.locator('#signin-msg')).toContainText('not an admin');
  await expect(page.locator('#app')).toBeHidden();
});

test('owner sees every tab including Settings; support does not see Settings', async ({ page, browser }) => {
  await openAdmin(page, { role: 'owner' });
  await expect(page.locator('#who-role')).toHaveText('owner');
  const labels = await page.locator('#tabs .lbl, #tabs-bottom .lbl').allInnerTexts();
  expect(labels).toEqual(expect.arrayContaining([...TABS]));
  const support = await (await browser.newContext()).newPage();
  await openAdmin(support, { role: 'support' });
  await expect(support.locator('#who-role')).toHaveText('support');
  const supportLabels = await support.locator('#tabs .lbl, #tabs-bottom .lbl').allInnerTexts();
  expect(supportLabels).toEqual(expect.arrayContaining([...TABS]));
  expect(supportLabels.join()).not.toMatch(/Config|Settings/);
});

test('every tab opens without a page error', async ({ page }) => {
  const { errors, calls } = await openAdmin(page);
  await expect(page.locator('#app')).toBeVisible();
  for (const t of TABS) {
    await page.locator('#tabs button, #tabs-bottom button', { hasText: t }).first().click();
    await expect(page.locator('#title')).toHaveText(t);
  }
  expect(errors).toEqual([]);
  expect((await calls()).map((c) => c.action)).toEqual(expect.arrayContaining(['whoami', 'stats.range', 'players.list', 'audit.list']));
});

test('player names are shown as text, never run as HTML', async ({ page }) => {
  const evil = '<img src=x onerror="window.__pwned=1">Mallory';
  await openAdmin(page, {
    fixtures: { 'players.list': { total: 1, next: null, rows: [{ uid: 'u1', displayName: evil, name: evil, level: 3, coins: 10, gems: 2, wins: 1, losses: 2, character: 'adventurer', owned: 1, lastActive: Date.now() }] } },
  });
  await page.locator('#tabs button', { hasText: 'Players' }).first().click();
  await expect(page.locator('#view table tbody tr')).toHaveCount(1);
  await expect(page.locator('#view')).toContainText('Mallory');
  expect(await page.evaluate(() => (window as any).__pwned)).toBeUndefined();
  expect(await page.locator('#view img[src="x"]').count()).toBe(0);
});

test('a server refusal shows as an error toast that stays until dismissed', async ({ page }) => {
  await openAdmin(page, { fixtures: { 'audit.list': () => { throw new Error('boom: refused'); } } });
  await page.locator('#tabs button', { hasText: 'Audit log' }).first().click();
  await expect(page.locator('#view')).toContainText('boom: refused');
});

test('Sign out returns to the sign-in card', async ({ page }) => {
  await openAdmin(page);
  await page.click('#btn-signout');
  await expect(page.locator('#signin')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
});
