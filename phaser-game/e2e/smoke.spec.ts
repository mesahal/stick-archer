import { expect, test } from '@playwright/test';
import { activeScenes, autoShoot, boot, expectText, savedProfile, screenText, tap, tapIcon, tapNamed, waitForResult, waitForScene, SLOW } from './helpers';

// The Smoke set (QA_TEST_PLAN §3, S1-S7) as automated flows.

test('S1 launch: HOME draws with no console errors', async ({ page }) => {
  const errors = await boot(page, 'e2e-s1');
  await expectText(page, 'play');
  for (const label of ['practice', 'challenges', 'archers', 'shop', 'rank', 'friends']) await expectText(page, label);
  expect(await savedProfile(page, 'e2e-s1')).toBeDefined();
  expect(errors).toEqual([]);
});

test('S2 practice match runs to the result and Continue returns HOME', async ({ page }) => {
  test.setTimeout(420_000 * SLOW); // a hand-less shooter never hits, so the match is decided by the computer: ~3-4 min
  const errors = await boot(page, 'e2e-s2');
  await tap(page, 'practice');
  await tap(page, 'easy');
  await waitForScene(page, 'Game');
  await autoShoot(page);
  await waitForResult(page, 380_000);
  await expectText(page, 'continue');
  await tap(page, 'continue');
  await waitForScene(page, 'Menu');
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('S3 PLAY on a tour falls back to a bot match', async ({ page }) => {
  test.setTimeout(120_000 * SLOW);
  await boot(page, 'e2e-s3', '&net=local');
  await tap(page, 'play');
  await waitForScene(page, 'Tours');
  await tap(page, 'play'); // Forest is the open tour
  await waitForScene(page, 'Matchmaking');
  // No second player on the local hub: the search ends in a bot match (waits 8-28 s).
  await waitForScene(page, 'Game', 60_000);
});

test('S4 every bottom tab opens and HOME comes back', async ({ page }) => {
  const errors = await boot(page, 'e2e-s4');
  for (const scene of ['Archers', 'Shop', 'Goals', 'Friends']) {
    await tapNamed(page, `tab:${scene}`);
    await waitForScene(page, scene);
    await tapNamed(page, 'tab:Menu');
    await waitForScene(page, 'Menu');
  }
  expect(errors).toEqual([]);
});

test('S5 Settings opens and closes', async ({ page }) => {
  await boot(page, 'e2e-s5');
  await tapIcon(page, 'gear');
  await expectText(page, 'settings');
  await tapNamed(page, 'back');
  await expect.poll(async () => (await screenText(page)).includes('settings')).toBe(false);
});

test('S6 Pause in a match, Resume, then Quit', async ({ page }) => {
  await boot(page, 'e2e-s6');
  await tap(page, 'practice');
  await tap(page, 'easy');
  await waitForScene(page, 'Game');
  await tapIcon(page, 'pause');
  await expectText(page, 'resume');
  await tap(page, 'resume');
  await expect.poll(async () => (await screenText(page)).includes('resume')).toBe(false);
  await tapIcon(page, 'pause');
  await tap(page, 'quit');
  await waitForScene(page, 'Menu');
});

test('S7 reload keeps coins, gems, XP and chests', async ({ page }) => {
  await boot(page, 'e2e-s7');
  const before = await savedProfile(page, 'e2e-s7');
  await page.reload();
  await waitForScene(page, 'Menu');
  const after = await savedProfile(page, 'e2e-s7');
  for (const k of ['coins', 'gems', 'xp', 'level', 'chests']) expect(after[k], k).toEqual(before[k]);
});
