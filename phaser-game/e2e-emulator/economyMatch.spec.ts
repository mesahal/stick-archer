import { expect, test } from '@playwright/test';
import { screenText, tap, waitForScene } from '../e2e/helpers';
import { db, newPlayer, uidOf } from './harness';
import { finishGame, localWallet, openTab, playBotMatch, reloadGame, serverEco, serverEcoWhere, setWallet, tapExact } from './ecoKit';

// A rewarded match as a signed-in player: PLAY -> a server bot takes the seat -> the duel -> the Result screen.
// The duel itself is not aimed: after it has run for the server's 20 s minimum the scene is told how it ended (`finishGame`).
// What is under test is the economy: the reward the server pays, once, and what the screen shows.
test.describe.configure({ timeout: 360_000 });

const noChest = (e: Record<string, any>) => e.eco.chests.every((c: unknown) => c === null);

/** The weekly-board row of a player (leaderboards/{week}/players/{uid}), whichever week is open. */
async function boardRow(uid: string) {
  for (const week of await db.collection('leaderboards').listDocuments()) {
    const row = await week.collection('players').doc(uid).get();
    if (row.exists) return row.data()!;
  }
  return null;
}

test('R1/R6/C-1/G-5/G-6 a bot-match win pays 50 coins + 100 XP + a chest once, survives reloads, lands on the board, and an achievement claims once', async ({ browser }) => {
  const { page, profile, errors } = await newPlayer(await browser.newContext(), 'r1');
  const uid = await uidOf(page);
  await serverEco(uid);
  await playBotMatch(page, 'win');

  const text = await screenText(page);
  expect(text).toContain('winner');
  expect(text).toContain('+50');
  expect(text).toContain('+100 xp');
  const e = await serverEcoWhere(uid, (x) => x.wins === 1, 'the win was never recorded on the server');
  expect([e.coins, e.gems, e.xp, e.totalXp, e.wins, e.losses]).toEqual([2050, 20, 100, 100, 1, 0]);
  // C-1: a chest of a random tier (Silver 55%, Gold 30%, Platinum 13%, Epic 2%), waiting.
  expect(['basic', 'silver', 'gold', 'epic']).toContain(e.eco.chests[0].tier);
  expect(e.eco.chests[0].startedAt).toBe(0);
  expect(e.eco.chests.slice(1)).toEqual([null, null, null]);
  expect((await localWallet(page, profile)).coins).toBe(2050);

  // R6: leave and come back, reload twice; nothing is paid again.
  await tapExact(page, 'continue');
  await waitForScene(page, 'Menu');
  for (let i = 0; i < 2; i++) {
    await reloadGame(page);
    const again = await serverEco(uid);
    expect([again.coins, again.xp, again.wins]).toEqual([2050, 100, 1]);
    expect((await localWallet(page, profile)).coins).toBe(2050);
  }

  // G-6: the verified bot win put this player on the weekly board with the coins it paid.
  const row = await boardRow(uid);
  expect(row, 'no weekly board row for the winner').not.toBeNull();
  expect(row!.coins).toBe(50);
  await openTab(page, 'Goals');
  const name = (await page.evaluate((s) => JSON.parse(localStorage.getItem(`stickarcher.profile.v1.${s}`)!).displayName, profile)) as string;
  await expect.poll(async () => (await screenText(page)).some((t) => t.includes(name.toLowerCase())), { message: 'my own row is not on the RANK board' }).toBe(true);
  await expect.poll(async () => (await screenText(page)).some((t) => t.includes('50 coins'))).toBe(true);

  // G-5: the first-win achievement pays once.
  await tapExact(page, 'achievements', 'first');
  await page.waitForTimeout(800);
  const claims = async () => (await screenText(page)).filter((t) => t === 'claim').length;
  const before = await claims();
  expect(before, 'no achievement to claim after a win').toBeGreaterThan(0);
  const wallet0 = await serverEco(uid);
  expect(await tapExact(page, 'claim', 'first')).toBe(true);
  await serverEcoWhere(uid, (x) => x.coins + x.gems > wallet0.coins + wallet0.gems, 'the achievement reward never arrived');
  await page.waitForTimeout(1500);
  const wallet1 = await serverEco(uid);
  expect(await claims()).toBe(before - 1);
  await reloadGame(page);
  await openTab(page, 'Goals');
  await tapExact(page, 'achievements', 'first');
  await page.waitForTimeout(800);
  expect(await claims()).toBe(before - 1);
  const wallet2 = await serverEco(uid);
  expect([wallet2.coins, wallet2.gems]).toEqual([wallet1.coins, wallet1.gems]);
  expect(errors.filter((m) => /pageerror/.test(m))).toEqual([]);
});

test('R2 a bot-match loss pays no coins and no chest, only 50 XP', async ({ browser }) => {
  const { page } = await newPlayer(await browser.newContext(), 'r2');
  const uid = await uidOf(page);
  await serverEco(uid);
  await playBotMatch(page, 'loss');
  const e = await serverEcoWhere(uid, (x) => x.losses === 1, 'the loss was never recorded on the server');
  expect([e.coins, e.gems, e.xp, e.wins]).toEqual([2000, 20, 50, 0]);
  expect(noChest(e)).toBe(true);
  expect(await boardRow(uid)).toBeNull(); // a loss never reaches the board
});

test('R4/G-2 a practice win pays nothing and is not in the win record', async ({ browser }) => {
  const { page } = await newPlayer(await browser.newContext(), 'r4');
  const uid = await uidOf(page);
  await serverEco(uid);
  await tap(page, 'practice');
  await page.waitForTimeout(600);
  await tapExact(page, 'easy');
  await waitForScene(page, 'Game', 60_000);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('Game').mode)).toBe('cpu');
  // (a practice that ends before the server's 20 s minimum is still put in the win record by the server: see the report)
  await page.waitForTimeout(22_000);
  await finishGame(page, 'win');
  expect(await screenText(page)).not.toContain('+100 xp');
  await page.waitForTimeout(2000);
  const e = await serverEco(uid);
  expect([e.coins, e.gems, e.xp, e.wins, e.losses]).toEqual([2000, 20, 0, 0, 0]);
  expect(noChest(e)).toBe(true);
});

test('R7 a bot match that ends within seconds of its ticket is not paid coins', async ({ browser }) => {
  const { page } = await newPlayer(await browser.newContext(), 'r7');
  const uid = await uidOf(page);
  await serverEco(uid);
  await tap(page, 'play');
  await waitForScene(page, 'Tours');
  await tap(page, 'play');
  await waitForScene(page, 'Game', 90_000);
  await page.waitForTimeout(1500);
  await finishGame(page, 'win');
  await page.waitForTimeout(3000);
  const e = await serverEco(uid);
  expect(e.coins, 'a match under 20 s was paid coins').toBe(2000);
  expect(noChest(e)).toBe(true);
});

test('R9 a win that crosses the XP bar levels up: level 2 pays 20 gems and no level coins', async ({ browser }) => {
  const { page, profile } = await newPlayer(await browser.newContext(), 'r9');
  const uid = await uidOf(page);
  await serverEco(uid);
  await setWallet(uid, { xp: 100, totalXp: 100 });
  await reloadGame(page);
  await expect.poll(async () => (await localWallet(page, profile)).xp).toBe(100);
  await playBotMatch(page, 'win');
  const e = await serverEcoWhere(uid, (x) => x.wins === 1, 'the win was never recorded');
  expect(e.level).toBe(2);
  expect(e.gems).toBe(40); // 20 + 20 for reaching level 2
  expect(e.coins).toBe(2050); // the win's 50 only: no coins for level 2
  expect(e.xp).toBe(64); // 100 + 100 - 136
});
