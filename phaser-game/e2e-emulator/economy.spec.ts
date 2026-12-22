import { expect, test } from '@playwright/test';
import { clickReal, expectText, screenText, tap, tapNamed, waitForScene } from '../e2e/helpers';
import { newPlayer, uidOf } from './harness';
import { fmt, hasExactText, localWallet, openTab, reloadGame, serverEco, serverEcoWhere, setWallet, settleHome, tapExact, tapTile, tapUnderCaption } from './ecoKit';

// Signed-in guest players on the Firebase emulators: the `eco` function owns every balance, the game predicts and
// then adopts the server's answer. Each test makes its own player, so none depends on the emulator's other users.
// The emulators are shared and often busy, so a test is allowed a long time; each wait inside it is a poll, not a sleep.
test.describe.configure({ timeout: 300_000 });

test.describe('cloud save and the hourly reward (L2, L3, F1, F2, F5)', () => {
  test('L3 tampered local coins are replaced by the server state on reload', async ({ browser }) => {
    const { page, profile, errors } = await newPlayer(await browser.newContext(), 'l3');
    const uid = await uidOf(page);
    await expect.poll(async () => (await serverEco(uid)).coins).toBe(2000);
    const key = `stickarcher.profile.v1.${profile}`;
    // Edit the save while the game is NOT running (a running game would write its own state back over the edit).
    await page.goto('/package.json');
    const readBack = await page.evaluate((key) => {
      const p = JSON.parse(localStorage.getItem(key)!);
      p.coins = 9_999_999;
      p.gems = 8_888;
      p.eco.archers.phoenix = { owned: true, level: 10, cards: 500 };
      localStorage.setItem(key, JSON.stringify(p));
      return JSON.parse(localStorage.getItem(key)!).coins;
    }, key);
    expect(readBack).toBe(9_999_999); // the edit really is in storage
    await page.goto(`/?profile=${profile}`);
    await waitForScene(page, 'Menu');
    await settleHome(page);
    await expect.poll(async () => (await localWallet(page, profile)).coins, { message: 'the game kept the tampered coins' }).toBe(2000);
    const w = await localWallet(page, profile);
    expect(w.gems).toBe(20);
    const mirrored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).eco.archers.phoenix, key);
    expect(mirrored.owned).toBe(false);
    expect(await hasExactText(page, '9,999,999')).toBe(false);
    expect(await hasExactText(page, '2,000')).toBe(true);
    const e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([2000, 20]);
    expect(e.eco.archers.phoenix.owned).toBe(false);
    expect(errors.filter((m) => /pageerror/.test(m))).toEqual([]);
  });

  test('F1/F2/F5/L2 the hourly Collect pays once on the server, repeat clicks do not pay, and it survives a reload', async ({ browser }) => {
    const { page, profile } = await newPlayer(await browser.newContext(), 'hourly', '&keepdaily');
    const uid = await uidOf(page);
    await expectText(page, 'collect now');
    await page.waitForTimeout(600); // the popup is still fading in
    expect((await serverEco(uid)).lastHourlyClaim).toBe(0);
    await clickReal(page, 'collect now');
    const paid = await serverEcoWhere(uid, (e) => e.coins === 2100, 'the server never paid the hourly 100 coins');
    expect(paid.lastHourlyClaim).toBeGreaterThan(0);
    expect((await localWallet(page, profile)).coins).toBe(2100);
    // F2/F5: the button is spent now; hammering what is left must not pay again, here or on the server.
    for (let i = 0; i < 6; i++) await clickReal(page, 'collect now').catch(() => {});
    await page.waitForTimeout(1200);
    expect((await serverEco(uid)).coins).toBe(2100);
    expect((await localWallet(page, profile)).coins).toBe(2100);
    // The grey button is a countdown.
    expect((await screenText(page)).some((t) => /collect in/.test(t))).toBe(true);
    // L2/cloud save: reload; the same balance, and the server still refuses a second claim.
    await tapNamed(page, 'close').catch(() => {});
    await reloadGame(page);
    expect((await localWallet(page, profile)).coins).toBe(2100);
    expect(await hasExactText(page, '2,100')).toBe(true);
    const after = await serverEco(uid);
    expect(after.coins).toBe(2100);
    expect(after.lastHourlyClaim).toBe(paid.lastHourlyClaim);
  });
});

test.describe('archers (A-1, A-2, A-7, S-3)', () => {
  test('A-2 a locked archer you cannot afford is refused and nothing is taken', async ({ browser }) => {
    const { page, profile } = await newPlayer(await browser.newContext(), 'noafford');
    const uid = await uidOf(page);
    await openTab(page, 'Archers');
    await tap(page, 'soldier');
    await expectText(page, 'unlock with coins');
    // 2,000 coins < 5,000: the button is disabled; a press (even a forced one) must not buy.
    await tapExact(page, 'unlock');
    await page.waitForTimeout(1500);
    const e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([2000, 20]);
    expect(e.eco.archers.soldier.owned).toBe(false);
    expect((await localWallet(page, profile)).coins).toBe(2000);
  });

  test('A-1/A-7/S-3 unlock with coins, double tap charges once; wild card cards then upgrade, double tap charges once; select', async ({ browser }) => {
    const { page, profile } = await newPlayer(await browser.newContext(), 'archers');
    const uid = await uidOf(page);
    // Stage: the game has no quick way to 5,000+ coins, so give the wallet coins and gems on the server.
    await setWallet(uid, { coins: 20_000, gems: 200 });
    await reloadGame(page);
    await expect.poll(async () => (await localWallet(page, profile)).coins, { message: 'the game never adopted the server wallet' }).toBe(20_000);

    // Unlock SOLDIER (Common, 5,000 coins) with two presses in the same instant.
    await openTab(page, 'Archers');
    await tap(page, 'soldier');
    await expectText(page, 'unlock with coins');
    expect(await tapExact(page, 'unlock', 'last', 2)).toBe(true);
    const unlocked = await serverEcoWhere(uid, (e) => e.eco.archers.soldier.owned === true, 'soldier never unlocked on the server');
    await page.waitForTimeout(1500);
    const afterUnlock = await serverEco(uid);
    expect(afterUnlock.coins).toBe(20_000 - 5_000); // charged once
    expect(afterUnlock.eco.archers.soldier.cards).toBe(1); // "each unlock also grants 1 card"
    expect(unlocked.gems).toBe(200);
    expect((await localWallet(page, profile)).coins).toBe(15_000);

    // Select the new archer, then ADVENTURER again, each confirmed on the server. (The unlock screen selects the new archer
    // by itself, but after a same-instant double press the server ends on the old one; see the report. So select explicitly.)
    await page.waitForTimeout(800);
    await openTab(page, 'Archers');
    await tap(page, 'soldier');
    if (await tapExact(page, 'use this archer')) await serverEcoWhere(uid, (e) => e.character === 'soldier', 'selecting SOLDIER never reached the server');
    await page.waitForTimeout(800);
    await openTab(page, 'Archers');
    await tap(page, 'adventurer');
    expect(await tapExact(page, 'use this archer')).toBe(true);
    await serverEcoWhere(uid, (e) => e.character === 'adventurer', 'selecting the archer never reached the server');

    // 5 Common wild cards for 100 gems -> ADVENTURER has 5 cards (an upgrade needs 4 + 1,500 coins).
    await openTab(page, 'Shop');
    expect(await tapTile(page, 'common wild card')).toBe(true);
    await page.waitForTimeout(600);
    expect(await tapUnderCaption(page, 'adventurer')).toBe(true);
    const bought = await serverEcoWhere(uid, (e) => e.eco.archers.adventurer.cards === 5, 'the wild card cards never arrived');
    expect(bought.gems).toBe(100);

    await openTab(page, 'Archers');
    await tap(page, 'adventurer');
    await expectText(page, 'upgrade available');
    expect(await tapExact(page, 'upgrade', 'last', 2)).toBe(true); // the second press has only 1 card left to spend: refused
    await serverEcoWhere(uid, (e) => e.eco.archers.adventurer.level === 2, 'the upgrade never reached the server');
    await page.waitForTimeout(1500);
    const up = await serverEco(uid);
    expect(up.eco.archers.adventurer.level).toBe(2);
    expect(up.eco.archers.adventurer.cards).toBe(1); // 5 - 4
    expect(up.coins).toBe(15_000 - 1_500);
    // The screen agrees with the server after a reload (cloud save).
    await reloadGame(page);
    const w = await localWallet(page, profile);
    expect([w.coins, w.gems]).toEqual([up.coins, up.gems]);
    await openTab(page, 'Archers');
    expect((await screenText(page)).some((t) => t === 'lv 2')).toBe(true);
  });
});
