import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, tapNamed, waitForScene } from './helpers';
import { bootSeeded, expectProfile, hasText, tapExact } from './support';

// QA_TEST_PLAN §11/§12: Spin & Win (SP-1..SP-4) and Target Smash (TS-1, TS-2). Offline build: the economy decides locally.

test('SP-4 Spin & Win opens from HOME; the centre button says SPIN / FREE, never a price', async ({ page }) => {
  await bootSeeded(page, 'e2e-d1');
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await expectText(page, 'spin & win');
  await expectText(page, 'free');
  await expectText(page, 'win better prizes');
  expect(await hasText(page, /gems? \d|\$|price/)).toBe(false);
});

test('SP-3 the odds bar shows the prize table and the free-only rule', async ({ page }) => {
  await bootSeeded(page, 'e2e-d2');
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await tap(page, 'win better prizes');
  await expectText(page, 'spin odds');
  await expectText(page, 'free once a day. spins are never sold.');
  const weights = await page.evaluate(() => {
    const out: string[] = [];
    const walk = (o: any) => {
      if (o.type === 'Text' && /^\d+%$/.test(String(o.text))) out.push(String(o.text));
      (o.list ?? []).forEach(walk);
    };
    (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach(walk));
    return out;
  });
  expect(weights.length).toBe(10);
  expect(weights.reduce((a, w) => a + parseInt(w), 0)).toBe(100);
});

test('SP-1 / SP-2 a spin pays once, the button turns to DONE with a countdown, and it survives a reload', async ({ page }) => {
  test.setTimeout(120_000);
  await bootSeeded(page, 'e2e-d3', { coins: 0, gems: 0, eco: { chests: [null, null, null, null] } });
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await tap(page, 'free');
  await expectProfile(page, 'e2e-d3', (p) => p.eco.daily.spun === true, 'the spin was never recorded');
  const after = await savedProfile(page, 'e2e-d3');
  // The prize is paid at once: coins, gems or (a pack) a chest in a slot.
  const paid = after.coins > 0 || after.gems > 0 || after.eco.chests.some((c: any) => c);
  expect(paid, JSON.stringify({ coins: after.coins, gems: after.gems, chests: after.eco.chests })).toBe(true);
  // The wheel runs ~5.6 s, then the prize popup.
  await expectText(page, 'you won');
  // A second press is refused: nothing more paid.
  await page.reload();
  await waitForScene(page, 'Menu');
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await expectText(page, 'done');
  await expectText(page, /\d+h \d+m/);
  await tap(page, 'done');
  const again = await savedProfile(page, 'e2e-d3');
  expect([again.coins, again.gems]).toEqual([after.coins, after.gems]);
});

test('SP-2 a save that already spun today shows DONE and a countdown to 00:00 UTC', async ({ page }) => {
  await bootSeeded(page, 'e2e-d4', { eco: { daily: { spun: true } } });
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await expectText(page, 'done');
  await expectText(page, /^\d+h \d+m$/);
});

test('TS-1 Target Smash: the welcome card lists the rules; closing it goes HOME and uses nothing', async ({ page }) => {
  await bootSeeded(page, 'e2e-d5');
  await tap(page, 'target smash');
  await waitForScene(page, 'Smash');
  await expectText(page, 'shoot the birds to win rewards');
  await expectText(page, 'crosses');
  await expectText(page, 'play');
  expect((await savedProfile(page, 'e2e-d5')).eco.daily.smash).toBeNull();
  await page.waitForTimeout(500);
  await tapNamed(page, 'close');
  await waitForScene(page, 'Menu');
  expect((await savedProfile(page, 'e2e-d5')).eco.daily.smash).toBeNull();
});

test('TS-1 / TS-2 PLAY starts the run; EXIT with nothing won ends the day; the next visit is refused', async ({ page }) => {
  await bootSeeded(page, 'e2e-d6');
  await tap(page, 'target smash');
  await waitForScene(page, 'Smash');
  await expectText(page, 'shoot the birds to win rewards');
  await page.waitForTimeout(500);
  await tapExact(page, 'play');
  await expect.poll(async () => page.evaluate(() => (window as any).__game.scene.getScene('Smash').live)).toBe(true);
  expect((await savedProfile(page, 'e2e-d6')).eco.daily.smash).not.toBeNull();
  await expectText(page, 'rewards'); // the tray
  // EXIT asks first.
  await tapExact(page, 'exit');
  await expectText(page, 'exit?');
  await expectText(page, 'you have no rewards yet');
  await tapExact(page, 'continue');
  await expect.poll(() => hasText(page, 'exit?')).toBe(false);
  await page.waitForTimeout(300);
  await tapExact(page, 'exit');
  await expectText(page, 'exit?');
  await tapExact(page, 'exit', 'last');
  await expectProfile(page, 'e2e-d6', (p) => p.eco.daily.smash?.claimed === true, 'the run was not closed');
  await expectText(page, 'no prizes');
  await page.waitForTimeout(400);
  await tapExact(page, 'ok');
  await waitForScene(page, 'Menu', 30_000);
  // Same day again: refused.
  await tap(page, 'target smash');
  await waitForScene(page, 'Smash');
  await expectText(page, 'come back tomorrow');
});
