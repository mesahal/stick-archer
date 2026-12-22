import { expect, test } from '@playwright/test';
import { screenText, tap, tapNamed, waitForScene } from '../e2e/helpers';
import { newPlayer, uidOf } from './harness';
import { hasExactText, openTab, reloadGame, reloadHome, serverEco, serverEcoWhere, setChest, tapExact } from './ecoKit';

test.describe.configure({ timeout: 300_000 });

const cards = (e: Record<string, any>) => Object.values(e.eco.archers as Record<string, { cards: number }>).reduce((n, a) => n + a.cards, 0);
const closePopup = async (page: import('@playwright/test').Page) => {
  await page.waitForTimeout(400);
  await tapNamed(page, 'close');
  await page.waitForTimeout(500);
};

// Chests. Winning one is covered in economyMatch.spec.ts (R1); here the slots are filled on the server (the stand-in for
// winning them) so the unlock -> wait -> open flow can be driven. Time cannot be moved on the server, so "3 hours later" is
// made by moving the chest's startedAt back in the economy doc.
test('C-2/C-3/C-12/C-6/C-7 unlock one chest at a time, the countdown survives a reload, a ready chest opens once and pays what the server says', async ({ browser }) => {
  const { page, errors } = await newPlayer(await browser.newContext(), 'chest');
  const uid = await uidOf(page);
  await serverEco(uid);
  await setChest(uid, 0, { tier: 'basic', startedAt: 0, mult: 1 });
  await setChest(uid, 1, { tier: 'silver', startedAt: 0, mult: 1 });
  // HOME draws from the stale local save before the server's chests arrive and does not redraw (see the test.fail below).
  await reloadHome(page);
  await expect.poll(() => hasExactText(page, 'silver'), { message: 'the seeded chest never showed' }).toBe(true);
  expect(await hasExactText(page, 'gold')).toBe(true); // the 'silver' tier is shown as GOLD

  // C-2: tap the waiting Silver chest -> UNLOCK; the server starts its timer.
  expect(await tapExact(page, 'silver', 'first')).toBe(true);
  await page.waitForTimeout(600);
  expect((await screenText(page)).some((t) => t.startsWith('unlocking takes'))).toBe(true);
  expect(await tapExact(page, 'unlock')).toBe(true);
  const started = await serverEcoWhere(uid, (e) => e.eco.chests[0].startedAt > 0, 'the chest never started on the server');
  expect(started.eco.chests[1].startedAt).toBe(0);
  await page.waitForTimeout(1200);

  // C-3: a second chest cannot start while one unlocks: no UNLOCK, a disabled/limited ad button, the waiting note.
  expect(await tapExact(page, 'gold', 'first')).toBe(true);
  await page.waitForTimeout(600);
  const t = await screenText(page);
  expect(t.some((x) => x.includes('another chest is unlocking'))).toBe(true);
  expect(t).not.toContain('unlock');
  await tapExact(page, 'unlock'); // nothing to press; and even forced, the server must not start it
  await closePopup(page);
  await page.waitForTimeout(1200);
  expect((await serverEco(uid)).eco.chests[1].startedAt).toBe(0);

  // C-12: reload mid-unlock; the countdown continues from the server's start time (about 3 h, not reset, not ready).
  await reloadHome(page);
  expect(await tapExact(page, 'silver', 'first')).toBe(true);
  await page.waitForTimeout(800);
  const opens = (await screenText(page)).find((x) => x.startsWith('opens in'));
  expect(opens, 'no countdown on the unlocking chest').toBeDefined();
  expect(opens).toMatch(/^opens in (2h 5\d|3h|2h 4\d)/);
  await closePopup(page);

  // C-6: 3 h pass (the server's clock is moved by editing startedAt) -> Ready! / Open!
  const before = await serverEco(uid);
  await setChest(uid, 0, { ...before.eco.chests[0], startedAt: Date.now() - 181 * 60_000 });
  await reloadHome(page);
  expect(await hasExactText(page, 'open!')).toBe(true);

  // C-7: open it: the slot empties and the server pays the Silver chest's 100 coins and 3 cards, once.
  const wallet = await serverEco(uid);
  expect(await tapExact(page, 'silver', 'first')).toBe(true);
  const opened = await serverEcoWhere(uid, (e) => e.eco.chests[0] === null, 'the chest never opened on the server');
  expect(opened.coins).toBe(wallet.coins + 100);
  expect(opened.gems).toBe(wallet.gems); // a Silver chest holds no gems
  expect(cards(opened)).toBe(cards(wallet) + 3);
  // C-8: closing/reloading the reveal early loses nothing and pays nothing more.
  await page.waitForTimeout(2500);
  await reloadHome(page);
  const after = await serverEco(uid);
  expect([after.coins, after.gems, cards(after)]).toEqual([opened.coins, opened.gems, cards(opened)]);
  expect(after.eco.chests[0]).toBeNull();
  expect(after.eco.chests[1]).not.toBeNull();
  expect(errors.filter((m) => /pageerror/.test(m))).toEqual([]);
});

// REAL GAME BUG (found by this spec): on a cold start the game opens HOME from the local save and signs in without blocking
// (BootScene: "account.init() never blocks"). When the server's economy differs from the local mirror (a new device, cleared
// site data, a win on another device) the chest slots on HOME keep showing the old state until the player leaves HOME and
// comes back. The wallet text updates; the chest cards are drawn once. Expected: HOME shows the server's chests by itself.
test.fail('L3/C-1 HOME shows the chests the server holds without leaving the screen (known bug: stale until you navigate)', async ({ browser }) => {
  const { page } = await newPlayer(await browser.newContext(), 'stale');
  const uid = await uidOf(page);
  await serverEco(uid);
  await setChest(uid, 0, { tier: 'basic', startedAt: 0, mult: 1 });
  await reloadGame(page);
  await expect.poll(() => hasExactText(page, 'silver'), { timeout: 15_000, message: 'HOME still shows a free slot' }).toBe(true);
});

test('SP-1/SP-2 the daily spin pays once; a second spin the same day is refused, also after a reload', async ({ browser }) => {
  const { page } = await newPlayer(await browser.newContext(), 'spin');
  const uid = await uidOf(page);
  const start = await serverEco(uid);
  expect(start.eco.daily.spun).toBeFalsy();
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await page.waitForTimeout(1500);
  expect(await tapExact(page, 'spin', 'last')).toBe(true);
  const spun = await serverEcoWhere(uid, (e) => e.eco.daily.spun === true, 'the spin never reached the server');
  const gotSomething = spun.coins !== start.coins || spun.gems !== start.gems || spun.eco.chests.some((c: unknown) => c !== null) || cards(spun) !== cards(start) || JSON.stringify(spun.eco.gear) !== JSON.stringify(start.eco.gear);
  expect(gotSomething, 'the spin paid nothing').toBe(true);
  await page.waitForTimeout(8_000); // the wheel turns and the prize shows
  // The centre button now reads DONE and does nothing.
  await expect.poll(() => hasExactText(page, 'done'), { timeout: 30_000 }).toBe(true);
  const snapshot = JSON.stringify([spun.coins, spun.gems, spun.eco.chests, spun.eco.gear]);
  await tapExact(page, 'spin', 'last');
  await reloadGame(page);
  await tap(page, 'spin & win');
  await waitForScene(page, 'Spin');
  await page.waitForTimeout(1500);
  expect(await hasExactText(page, 'done')).toBe(true);
  expect(await tapExact(page, 'spin', 'last')).toBe(false);
  await page.waitForTimeout(1500);
  const end = await serverEco(uid);
  expect(JSON.stringify([end.coins, end.gems, end.eco.chests, end.eco.gear])).toBe(snapshot);
});
