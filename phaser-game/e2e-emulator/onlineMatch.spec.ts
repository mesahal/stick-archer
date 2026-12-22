import { expect, test, type Page } from '@playwright/test';
import { db } from './harness';
import { tap, waitForScene, SLOW } from '../e2e/helpers';
import { ecoDoc, player } from './socialHelpers';

// Online duel through the real matchmaking with the SERVER economy (QA O1-O3, R-series): two signed-in
// players press PLAY on the same tour, are paired on the local hub (?net=local; two tabs of one context share it)
// and play to the end with ?autoplay=1. The server pays exactly once per player.

const noPageErrors = (...errs: string[][]) => errs.forEach((e) => expect(e.filter((m) => /pageerror/.test(m))).toEqual([]));
const result = (p: Page) => p.evaluate(() => { const d = (window as any).__game.scene.getScene('Result').sys.settings.data; return { scores: d.scores as [number, number], won: !!d.won, draw: !!d.draw, mode: d.mode as string, friendly: !!d.friendly }; });

test('two signed-in players press PLAY, are paired, finish with mirrored scores, and the server pays once', async ({ context }) => {
  test.setTimeout(600_000 * SLOW);
  const a = await player(context, 'oa', '&net=local&autoplay=1');
  const b = await player(context, 'ob', '&net=local&autoplay=1');
  // The server economy doc is created by the first call after sign-in: wait for it so "before" is a real baseline.
  for (const p of [a, b]) await expect.poll(async () => (await ecoDoc(p.uid)).coins, { timeout: 45_000 }).toBeDefined();
  const [ecoA0, ecoB0] = [await ecoDoc(a.uid), await ecoDoc(b.uid)];
  for (const p of [a, b]) {
    await tap(p.page, 'play');
    await waitForScene(p.page, 'Tours');
    await tap(p.page, 'play');
  }
  await waitForScene(a.page, 'Game', 60_000);
  await waitForScene(b.page, 'Game', 60_000);
  await waitForScene(a.page, 'Result', 420_000 * SLOW);
  await waitForScene(b.page, 'Result', 90_000);
  const [ra, rb] = [await result(a.page), await result(b.page)];
  expect(ra.mode).toBe('online');
  expect(rb.mode).toBe('online');
  expect(ra.friendly || rb.friendly).toBe(false);
  expect(ra.scores).toEqual([rb.scores[1], rb.scores[0]]);
  expect(ra.draw).toBe(false);
  expect(ra.won).toBe(!rb.won);
  const [win, lose, ecoW0, ecoL0] = ra.won ? [a, b, ecoA0, ecoB0] : [b, a, ecoB0, ecoA0];

  // The server recorded the match once, between exactly these two players.
  await expect.poll(async () => (await db.collection('matches').where('players', 'array-contains', a.uid).get()).size, { timeout: 60_000 }).toBeGreaterThan(0);
  const docs = (await db.collection('matches').where('players', 'array-contains', a.uid).get()).docs;
  expect(docs).toHaveLength(1);
  console.log('match doc', JSON.stringify(docs[0]!.data()));
  expect([...docs[0]!.data().players].sort()).toEqual([a.uid, b.uid].sort());
  const mb = (await db.collection('matches').where('players', 'array-contains', b.uid).get()).docs;
  expect(mb.map((d) => d.id)).toEqual([docs[0]!.id]);

  // Both sides are paid by the server, once: the match doc holds one payout per player.
  // (a win first shows as "pending" until the server has both reports)
  await expect
    .poll(async () => Object.values((await docs[0]!.ref.get()).data()!.payouts ?? {}).filter((p: any) => p.verdict !== 'pending').length, { timeout: 90_000, message: 'the server never paid both players' })
    .toBe(2);
  const m = (await docs[0]!.ref.get()).data()!;
  console.log('payouts', JSON.stringify(m.payouts), 'winner', m.winner);
  expect(m.winner).toBe(win.uid);
  expect(m.payouts[lose.uid]).toMatchObject({ verdict: 'payLoss', coins: 0, xp: 50 });
  // Tour 1 (FOREST, matchMult 0.5 in src/economy/data.ts): a win pays 50 coins. (ECONOMY.md's slice-(b) banner says 100: out of date vs the code.)
  expect(m.payouts[win.uid]).toMatchObject({ verdict: 'payWin', coins: 50 });
  expect(m.payouts[win.uid].xp).toBe(100);

  // ...and the wallets moved by exactly that (a level-up may add its own bonus).
  const [w1, l1] = [await ecoDoc(win.uid), await ecoDoc(lose.uid)];
  console.log('winner', { coins: w1.coins - ecoW0.coins, xp: w1.xp - ecoW0.xp, lvl: w1.level - ecoW0.level }, 'loser', { coins: l1.coins - ecoL0.coins, xp: l1.xp - ecoL0.xp, lvl: l1.level - ecoL0.level });
  expect(w1.coins - ecoW0.coins).toBeGreaterThanOrEqual(m.payouts[win.uid].coins);
  if (l1.level === ecoL0.level) expect(l1.coins).toBe(ecoL0.coins);
  // The records agree: winner +1 win, loser +1 loss, the match id counted once for each player's paid list.
  expect(w1.wins - ecoW0.wins).toBe(1);
  expect(w1.losses - ecoW0.losses).toBe(0);
  expect(l1.losses - ecoL0.losses).toBe(1);
  expect(l1.wins - ecoL0.wins).toBe(0);
  expect((w1.rewardedMatchIds as string[]).filter((id) => id === docs[0]!.id)).toHaveLength(1);
  expect((l1.rewardedMatchIds as string[]).filter((id) => id === docs[0]!.id)).toHaveLength(1);

  // Nothing more is paid later (no second reward for the same match).
  const coinsW = w1.coins, coinsL = l1.coins;
  await win.page.waitForTimeout(5_000);
  expect((await ecoDoc(win.uid)).coins).toBe(coinsW);
  expect((await ecoDoc(lose.uid)).coins).toBe(coinsL);
  noPageErrors(a.errors, b.errors);
});
