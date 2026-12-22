import { expect, test, type Page } from '@playwright/test';
import { boot, SLOW, tap, waitForScene } from './helpers';

// Two players on the in-browser local hub (SharedWorker): ?net=local&autoplay=1 lets the computer
// play each side. Both tabs share one browser context, which is what shares the hub.

test('O1-O3 two tabs pair, play the same match and finish on the same score', async ({ context }) => {
  test.setTimeout(480_000 * SLOW);
  const a = await context.newPage();
  const b = await context.newPage();
  const errA = await boot(a, 'e2e-qa-a', '&net=local&autoplay=1');
  const errB = await boot(b, 'e2e-qa-b', '&net=local&autoplay=1');

  for (const p of [a, b]) {
    await tap(p, 'play');
    await waitForScene(p, 'Tours');
    await tap(p, 'play');
  }
  // Two real searchers on one hub pair up; neither falls back to a bot.
  await waitForScene(a, 'Game', 45_000);
  await waitForScene(b, 'Game', 45_000);

  // The match ends on both tabs; the final score is mirrored and exactly one side won (O3).
  await waitForScene(a, 'Result', 360_000);
  await waitForScene(b, 'Result', 60_000);
  const result = (p: Page) => p.evaluate(() => { const d = (window as any).__game.scene.getScene('Result').sys.settings.data; return { scores: d.scores as [number, number], won: !!d.won, draw: !!d.draw }; });
  const [ra, rb] = [await result(a), await result(b)];
  expect(ra.scores).toEqual([rb.scores[1], rb.scores[0]]);
  expect(ra.draw).toBe(false);
  expect(ra.won).toBe(!rb.won);
  expect(errA.filter((e) => /pageerror/.test(e))).toEqual([]);
  expect(errB.filter((e) => /pageerror/.test(e))).toEqual([]);
});
