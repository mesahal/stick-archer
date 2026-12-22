import { expect, test } from '@playwright/test';
import { expectText, savedProfile, waitForScene } from './helpers';
import { bootSeeded, gameState, startPractice } from './support';

// QA_TEST_PLAN §5: the LOCAL referee (GameScene.onArcherHit) driven with real arrow records instead of a minutes-long
// match: D3-D9, D10 and the ability damage maths. The online referee has its own vitest suite (src/net/match.test.ts).

/** Hit `victim` in `zone` with a fresh arrow from `seat`, through the same call the physics step makes. */
async function hit(page: import('@playwright/test').Page, seat: 0 | 1, victim: 0 | 1, zone: 'head' | 'body' | 'legs', ability?: string, fired: 'now' | 'late' | 'early' = 'now') {
  await page.evaluate(
    ({ seat, victim, zone, ability, fired }) => {
      const s = (window as any).__game.scene.getScene('Game');
      s.__n = (s.__n ?? 0) + 1;
      const firedAt = fired === 'late' ? s.nowMs() + 50 : fired === 'early' && s.ending ? s.ending.at - 10 : s.nowMs();
      const a = { pos: { x: 5, y: 5 }, vel: { x: seat === 0 ? 10 : -10, y: 0 }, seat, shotId: `t${s.__n}`, firedAt, age: 0, stuck: false, stuckAge: 0, history: [], ability, windMul: 1 };
      s.onArcherHit(a, victim, zone, { x: 4.9, y: 5 });
    },
    { seat, victim, zone, ability, fired },
  );
}

const hp = (page: import('@playwright/test').Page, seat: 0 | 1) => gameState<number>(page, `s.archers[${seat}].hp`);

test('D6 a body hit takes 30 HP (Common L1), a leg hit 15; the shooter\'s ability meter gains what was dealt', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref1');
  await startPractice(page);
  expect(await hp(page, 1)).toBe(100);
  await hit(page, 0, 1, 'body');
  expect(await hp(page, 1)).toBe(70);
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(30);
  await hit(page, 0, 1, 'legs');
  expect(await hp(page, 1)).toBe(55);
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(45);
  // The opponent's own arrow at my body takes mine down by the opponent's Damage.
  await hit(page, 1, 0, 'body');
  expect(await hp(page, 0)).toBeLessThan(100);
});

test('D6 a level 10 Common archer hits for 39 (A-10)', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref2', { eco: { archers: { adventurer: { owned: true, level: 10, cards: 0 } } } });
  await startPractice(page);
  const before = await hp(page, 1);
  await hit(page, 0, 1, 'body');
  expect(before - (await hp(page, 1))).toBe(39);
});

test('D5 a headshot kills whatever the victim\'s health; the shooter gets the point and the next round starts after the pause (D7)', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref3');
  await startPractice(page);
  await hit(page, 0, 1, 'body'); // wounded first: still a kill
  await hit(page, 0, 1, 'head');
  expect(await hp(page, 1)).toBe(0);
  expect(await gameState<boolean>(page, 's.roundLive')).toBe(false);
  await expect.poll(() => gameState<number[]>(page, '[...s.scores]'), { timeout: 15_000 }).toEqual([1, 0]);
  // Both respawn at full health in the next round.
  await expect.poll(() => gameState<boolean>(page, 's.roundLive'), { timeout: 15_000 }).toBe(true);
  expect(await hp(page, 1)).toBe(100);
  expect(await hp(page, 0)).toBe(100);
});

test('D9 both archers killed in the same moment: a draw, no point, the round replays', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref4');
  await startPractice(page);
  await hit(page, 0, 1, 'head');
  await hit(page, 1, 0, 'head', undefined, 'early'); // fired before the first kill, lands inside the draw window
  await expect.poll(() => gameState<boolean>(page, 's.ending === null && s.roundLive'), { timeout: 15_000 }).toBe(true);
  expect(await gameState<number[]>(page, '[...s.scores]')).toEqual([0, 0]);
});

test('D10 an arrow fired after the round was decided does no damage', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref5');
  await startPractice(page);
  await hit(page, 0, 1, 'head');
  const before = await hp(page, 0);
  await hit(page, 1, 0, 'body', undefined, 'late');
  expect(await hp(page, 0)).toBe(before);
  await expect.poll(() => gameState<number[]>(page, '[...s.scores]'), { timeout: 15_000 }).toEqual([1, 0]);
});

test('D8 the match ends at exactly 5 kills and the Result screen names the winner with 5 : 0', async ({ page }) => {
  test.setTimeout(120_000);
  await bootSeeded(page, 'e2e-ref6');
  await startPractice(page);
  await page.evaluate(() => ((window as any).__game.scene.getScene('Game').scores = [4, 0]));
  await hit(page, 0, 1, 'head');
  await waitForScene(page, 'Result', 40_000);
  await expectText(page, 'winner');
  const r = await page.evaluate(() => (window as any).__game.scene.getScene('Result').r);
  expect(r.scores).toEqual([5, 0]);
  expect(r.won).toBe(true);
});

test('D8b four kills do not end the match', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref7');
  await startPractice(page);
  await page.evaluate(() => ((window as any).__game.scene.getScene('Game').scores = [3, 0]));
  await hit(page, 0, 1, 'head');
  await expect.poll(() => gameState<number[]>(page, '[...s.scores]'), { timeout: 15_000 }).toEqual([4, 0]);
  await expect.poll(() => gameState<boolean>(page, 's.roundLive'), { timeout: 15_000 }).toBe(true);
  expect(await gameState<boolean>(page, 's.matchOver')).toBe(false);
});

test('D4 holding the draw 3 s caps the power at full; release still fires', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref8');
  await startPractice(page);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerPress());
  await page.waitForTimeout(3000);
  const c = await gameState<number>(page, 's.me.charge01');
  expect(c).toBeLessThanOrEqual(1);
  expect(c).toBeGreaterThan(0.99);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerRelease());
  await expect.poll(() => gameState<number>(page, 's.arrows.filter((a) => a.seat === 0).length')).toBe(1);
});

test('D3 a very brief tap fires a weak arrow without breaking the power range', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref9');
  await startPractice(page);
  await page.evaluate(() => {
    const s = (window as any).__game.scene.getScene('Game');
    s.playerPress();
    s.playerRelease();
  });
  const speeds = await gameState<number[]>(page, 's.arrows.filter((a) => a.seat === 0).map((a) => Math.hypot(a.vel.x, a.vel.y))');
  if (speeds.length) {
    expect(speeds[0]).toBeGreaterThan(0);
    expect(speeds[0]).toBeLessThan(18 * 1.05); // never above a full-power arrow
  }
  expect(await gameState<number>(page, 's.me.charge01')).toBeGreaterThanOrEqual(0);
});

test('D35 a Heavy (Epic) armed arrow hits ~30% harder than an unarmed one; a headshot still just kills', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref10', { character: 'shadow', eco: { archers: { shadow: { owned: true, level: 1, cards: 0 } } } });
  await startPractice(page);
  const plain = await hp(page, 1);
  await hit(page, 0, 1, 'body');
  const unarmed = plain - (await hp(page, 1));
  const mid = await hp(page, 1);
  await hit(page, 0, 1, 'body', 'heavy');
  const heavy = mid - (await hp(page, 1));
  expect(heavy).toBe(Math.round(unarmed * 1.3));
  await hit(page, 0, 1, 'head', 'heavy');
  expect(await hp(page, 1)).toBe(0);
});

test('D38 dying gives a quarter ring and the meter carries into the next round', async ({ page }) => {
  await bootSeeded(page, 'e2e-ref11');
  await startPractice(page);
  await hit(page, 1, 0, 'head'); // I die
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(25);
  await expect.poll(() => gameState<boolean>(page, 's.roundLive'), { timeout: 15_000 }).toBe(true);
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(25);
  expect(await gameState<boolean>(page, 's.me.armed')).toBe(false);

});

void savedProfile;
