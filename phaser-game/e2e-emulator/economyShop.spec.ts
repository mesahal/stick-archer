import { expect, test } from '@playwright/test';
import { screenText, tap } from '../e2e/helpers';
import { newPlayer, uidOf } from './harness';
import { hasExactText, localWallet, openTab, reloadGame, serverEco, serverEcoWhere, setWallet, tapExact, tapTile, tapUnderCaption } from './ecoKit';

test.describe.configure({ timeout: 300_000 });

// The shop through the real UI, signed in: the server takes the price and grants the goods, the screen follows it.

test.describe('shop (S-1, S-2, S-3, S-9, S-10, S-11, S-14)', () => {
  test('S-2 a deal you cannot afford is refused: wallet and SOLD marks unchanged', async ({ browser }) => {
    const { page, profile } = await newPlayer(await browser.newContext(), 'sshort');
    const uid = await uidOf(page);
    await serverEco(uid);
    await openTab(page, 'Shop');
    // 20 gems < 100 (coin bundle), 2,000 coins < 6,000 (gear deal).
    expect(await tapTile(page, 'coin bundle')).toBe(true);
    await page.waitForTimeout(800);
    expect(await tapTile(page, 'bag of coins')).toBe(true);
    await page.waitForTimeout(1500);
    const e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([2000, 20]);
    expect(e.eco.deals.sold).toEqual([false, false, false, false]);
    const w = await localWallet(page, profile);
    expect([w.coins, w.gems]).toEqual([2000, 20]);
  });

  test('S-1/S-3/S-9/S-10/S-11/S-14 buy a coin bundle (double tap once), coin packs, a wild card (once a day) and the gear deal; server = screen after reload', async ({ browser }) => {
    const { page, profile } = await newPlayer(await browser.newContext(), 'sbuy');
    const uid = await uidOf(page);
    await setWallet(uid, { coins: 30_000, gems: 500 });
    await reloadGame(page);
    await expect.poll(async () => (await localWallet(page, profile)).gems).toBe(500);
    await openTab(page, 'Shop');

    // S-3: the daily coin bundle (100 gems -> 5,000 coins), two presses in the same instant: bought once, slot SOLD.
    expect(await tapTile(page, 'coin bundle', 2)).toBe(true);
    await serverEcoWhere(uid, (e) => e.eco.deals.sold[0] === true, 'the coin bundle was never sold on the server');
    await page.waitForTimeout(1500);
    let e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([35_000, 400]);
    // Pressing it again after it is SOLD changes nothing.
    await tapTile(page, 'coin bundle');
    await page.waitForTimeout(1500);
    e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([35_000, 400]);

    // S-10: the 5,000-coin pack twice: -100 gems and +5,000 coins each time, no SOLD mark.
    for (const n of [1, 2]) {
      await openTab(page, 'Shop');
      expect(await tapTile(page, 'bag of coins')).toBe(true);
      await serverEcoWhere(uid, (x) => x.gems === 400 - 100 * n, `coin pack #${n} never reached the server`);
    }
    e = await serverEco(uid);
    expect([e.coins, e.gems]).toEqual([45_000, 200]);

    // S-9: a Common wild card (100 gems, +5 cards, the archer you pick) once; the second is refused.
    await openTab(page, 'Shop');
    expect(await tapTile(page, 'common wild card')).toBe(true);
    await page.waitForTimeout(600);
    expect(await tapUnderCaption(page, 'soldier')).toBe(true);
    e = await serverEcoWhere(uid, (x) => x.eco.archers.soldier.cards === 5, 'the wild card cards never arrived');
    expect(e.gems).toBe(100);
    expect(e.eco.deals.wild[0]).toBe(true);
    await openTab(page, 'Shop');
    await tapTile(page, 'common wild card');
    await page.waitForTimeout(1500);
    e = await serverEco(uid);
    expect([e.gems, e.eco.archers.soldier.cards]).toEqual([100, 5]);

    // S-11: today's gear deal (coins).
    const deal = e.eco.deals.gear as { kind: 'bow' | 'arrow'; id: string };
    await openTab(page, 'Shop');
    expect(await tapTile(page, deal.kind === 'bow' ? 'bow pack' : 'arrow pack')).toBe(true);
    const gear = await serverEcoWhere(uid, (x) => (deal.kind === 'bow' ? x.eco.gear.bows : x.eco.gear.arrows)[deal.id] > 0, 'the gear pack never arrived');
    expect(gear.coins).toBeLessThan(45_000);
    expect(gear.eco.deals.sold[3]).toBe(true);

    // S-14: after a reload the screen shows exactly the server's wallet.
    await page.waitForTimeout(1500);
    const final = await serverEco(uid);
    await reloadGame(page);
    const w = await localWallet(page, profile);
    expect([w.coins, w.gems]).toEqual([final.coins, final.gems]);
    expect(await hasExactText(page, final.coins.toLocaleString('en-US'))).toBe(true);

    // E-1: equip it from the Archers screen (BOWS / ARROWS tab) and the server follows.
    await openTab(page, 'Archers');
    expect(await tapExact(page, deal.kind === 'bow' ? 'bows' : 'arrows', 'first')).toBe(true);
    await expect.poll(async () => (await screenText(page)).some((t) => t.includes(deal.id)), { message: `${deal.id} is not on the ${deal.kind} tab` }).toBe(true);
    await tap(page, deal.id);
    await page.waitForTimeout(500);
    expect(await tapExact(page, 'equip')).toBe(true);
    await serverEcoWhere(uid, (x) => x.eco.gear[deal.kind] === deal.id, 'the equipped item never reached the server');
  });
});
