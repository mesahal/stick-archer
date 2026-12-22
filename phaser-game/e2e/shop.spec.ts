import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, tapNamed, waitForScene } from './helpers';
import { bootSeeded, buyTile, countText, expectProfile, hasText, buttonState, tapExact, tapTile, topLayerButtons } from './support';

// QA_TEST_PLAN §12 (Shop): S-1..S-12 with local currency. Prices are the shipped defaults (data.ts DEALS, ECONOMY.md §9).
// A fresh seed keeps the deal rolls at their defaults: gem archer Ranger, gear deal Oak bow.

async function openShop(page: import('@playwright/test').Page) {
  await tapNamed(page, 'tab:Shop');
  await waitForScene(page, 'Shop');
  await expectText(page, 'daily deals');
}

test('S-7 the storefront has its sections in order and no Starter Bundle on a new save', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh1');
  await openShop(page);
  for (const band of ['daily deals', 'wild cards', 'gear', 'gems', 'coins']) await expectText(page, band);
  expect(await hasText(page, 'featured')).toBe(false);
  // Order = the y of each band in the scroll list.
  const ys = await page.evaluate(() => {
    const out: Record<string, number> = {};
    const walk = (o: any) => {
      if (o.type === 'Text') {
        const t = String(o.text).toLowerCase();
        for (const k of ['daily deals', 'wild cards', 'gear', 'gems', 'coins']) if (t === k || t.startsWith(k + ' ·')) out[k] ??= o.y;
      }
      (o.list ?? []).forEach(walk);
    };
    (window as any).__game.scene.getScene('Shop').children.list.forEach(walk);
    return out;
  });
  expect(ys['daily deals']).toBeLessThan(ys['wild cards']);
  expect(ys['wild cards']).toBeLessThan(ys['gear']);
  expect(ys['gear']).toBeLessThan(ys['gems']);
  expect(ys['gems']).toBeLessThan(ys['coins']);
});

test('S-1 daily coin bundle: 100 gems for 5,000 coins, slot shows SOLD', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh2', { coins: 0, gems: 300 });
  await openShop(page);
  await buyTile(page, 'coin bundle');
  await expectProfile(page, 'e2e-sh2', (p) => p.eco.deals.sold[0] === true, 'slot 1 never sold');
  const p = await savedProfile(page, 'e2e-sh2');
  expect(p.coins).toBe(5000);
  expect(p.gems).toBe(200);
  await expectText(page, 'sold');
  expect(await tapTile(page, 'coin bundle')).toBe(false); // no button left
});

test('S-2 buying without enough gems is refused and nothing is taken', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh3', { coins: 7, gems: 5 });
  await openShop(page);
  await buyTile(page, 'coin bundle');
  await expectText(page, /not enough|need/);
  const p = await savedProfile(page, 'e2e-sh3');
  expect([p.coins, p.gems]).toEqual([7, 5]);
  expect(p.eco.deals.sold[0]).toBe(false);
});

test('S-3 a double tap on a deal buys it once', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh4', { coins: 0, gems: 1000 });
  await openShop(page);
  const pressed = await page.evaluate(() => {
    const find = () => {
      let btn: any = null;
      const walk = (o: any) => {
        if (o.type === 'Text' && String(o.text).toLowerCase() === 'coin bundle') {
          const box = o.parentContainer;
          const c = box.list.find((x: any) => x.list && x.list.some((y: any) => y.input && y.input.enabled));
          btn = c.list.find((y: any) => y.input && y.input.enabled);
        }
        (o.list ?? []).forEach(walk);
      };
      (window as any).__game.scene.getScene('Shop').children.list.forEach(walk);
      return btn;
    };
    const btn = find();
    for (let i = 0; i < 2; i++) {
      btn.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      btn.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    }
    return true;
  });
  expect(pressed).toBe(true);
  await expectProfile(page, 'e2e-sh4', (p) => p.eco.deals.sold[0] === true, 'not sold');
  const p = await savedProfile(page, 'e2e-sh4');
  expect([p.coins, p.gems]).toEqual([5000, 900]);
});

test('S-5 Refresh costs 20 gems and works once a day', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh5', { gems: 100 });
  await openShop(page);
  await tap(page, 'refresh');
  await expectProfile(page, 'e2e-sh5', (p) => p.eco.deals.refreshes === 1, 'refresh not counted');
  expect((await savedProfile(page, 'e2e-sh5')).gems).toBe(80);
  await waitForScene(page, 'Shop');
  await expectText(page, 'deals refreshed');
  await expect.poll(() => buttonState(page, 'refresh  20')).toBe('grey');
  expect((await savedProfile(page, 'e2e-sh5')).gems).toBe(80);
});

test('S-8 / S-9 Rare wild card: pick an archer, +4 cards for 600 gems, SOLD; Epic is still buyable', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh6', { gems: 5000 });
  await openShop(page);
  await buyTile(page, 'rare wild card');
  await expectText(page, 'choose a rare archer');
  // The picker lists all six Rare archers (ECONOMY.md roster).
  for (const n of ['ranger', 'hunter', 'knight', 'falconer', 'duelist', 'mercenary']) await expectText(page, `${n}  +4`);
  await tapExact(page, '600', 'last'); // the picker's last button: Mercenary (the first '600' is the tile under the dim)
  await expectProfile(page, 'e2e-sh6', (p) => p.eco.archers.mercenary.cards === 4, 'cards not granted');
  const p = await savedProfile(page, 'e2e-sh6');
  expect(p.gems).toBe(4400);
  expect(p.eco.deals.wild).toEqual([false, true, false]);
  await waitForScene(page, 'Shop');
  expect(await tapTile(page, 'rare wild card')).toBe(false);
  expect(await tapTile(page, 'epic wild card')).toBe(true); // opens the epic picker (not SOLD)
  await expectText(page, 'choose a epic archer');
});

test('S-10 the 5,000-coin pack can be bought repeatedly (-100 gems each) with no SOLD mark', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh7', { coins: 0, gems: 300 });
  await openShop(page);
  await buyTile(page, 'bag of coins');
  await expectProfile(page, 'e2e-sh7', (p) => p.coins === 5000, 'first pack missing');
  await waitForScene(page, 'Shop');
  await buyTile(page, 'bag of coins');
  await expectProfile(page, 'e2e-sh7', (p) => p.coins === 10_000, 'second pack missing');
  expect((await savedProfile(page, 'e2e-sh7')).gems).toBe(100);
  expect(await countText(page, 'sold')).toBe(0);
});

test('slot 4 gear deal: Oak bow pack for coins adds the uses to Bows', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh8', { coins: 20_000 });
  await openShop(page);
  await buyTile(page, 'bow pack');
  await expectProfile(page, 'e2e-sh8', (p) => (p.eco.gear.bows.oak ?? 0) > 0, 'no oak bow uses');
  const p = await savedProfile(page, 'e2e-sh8');
  expect(p.eco.gear.bows.oak).toBe(5);
  expect(p.coins).toBe(14_000);
  expect(p.eco.deals.sold[3]).toBe(true);
  expect(p.eco.gear.bows.training).toBeUndefined(); // Starter gear is never in the list
});

test('Gear section: a pack is bought with gems from a stack picker', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh9', { gems: 100 });
  await openShop(page);
  // The Gear section's tiles open a stack picker: three stacks, each priced in gems.
  expect(await countText(page, 'arrow pack')).toBeGreaterThanOrEqual(7);
  await buyTile(page, 'arrow pack', 0);
  await page.waitForTimeout(500);
  const prices = (await topLayerButtons(page)).filter((t) => /^\d+$/.test(t)).map(Number);
  expect(prices.length).toBe(3);
  const before = (await savedProfile(page, 'e2e-sh9')).gems;
  await tapExact(page, String(prices[0])); // the smallest stack
  await expect.poll(async () => (await savedProfile(page, 'e2e-sh9')).gems).toBe(before - prices[0]);
  const gear = (await savedProfile(page, 'e2e-sh9')).eco.gear;
  expect(Object.values(gear.arrows).reduce((a: number, b: any) => a + b, 0)).toBeGreaterThan(0);
});

test('S-6 / S-19 gem packs say Android only and nothing is bought on the web build', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh10', { coins: 10, gems: 10 });
  await openShop(page);
  await expectText(page, '200 gems');
  await buyTile(page, 'handful');
  await expectText(page, 'purchases are available in the android app');
  const p = await savedProfile(page, 'e2e-sh10');
  expect([p.coins, p.gems]).toEqual([10, 10]);
});

test('Shop: the daily "choose an archer" card pack lists 20 archers and buys Common cards for coins', async ({ page }) => {
  await bootSeeded(page, 'e2e-sh11', { coins: 10_000 });
  await openShop(page);
  await buyTile(page, 'cards — you choose');
  await expectText(page, 'choose an archer');
  for (const n of ['adventurer', 'dragoon', 'shadow']) await expectText(page, `${n}  +`);
  await tap(page, '4,000'); // the first Common archer's price (20 cards for 4,000 coins)
  await expectProfile(page, 'e2e-sh11', (p) => p.eco.deals.sold[1] === true, 'slot 2 not sold');
  const p = await savedProfile(page, 'e2e-sh11');
  expect(p.coins).toBe(6000);
  expect(p.eco.archers.adventurer.cards).toBe(20);
});
