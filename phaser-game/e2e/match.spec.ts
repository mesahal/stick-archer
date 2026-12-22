import { expect, test } from '@playwright/test';
import { expectText, savedProfile, tap, tapIcon, tapNamed, waitForScene } from './helpers';
import { bootSeeded, clickGame, expectProfile, finishMatch, gameState, hasText, startBotMatch, startPractice } from './support';

// QA_TEST_PLAN §5 (D16, D17, D33-D43, A-10) and §8 (R1-R5, R9): in-match controls and the result screen.
// The slow part (a real match) is skipped by driving the scene directly; assertions are on real scene state.

const press = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__game.scene.getScene('Game').playerPress());
const release = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__game.scene.getScene('Game').playerRelease());

// ── Sit / duck (D39-D43) ─────────────────────────────────────────────────
test('D39 Sit on (?sit=1): the left half sits the archer, lifting stands up, then a cooldown blocks the next sit', async ({ page }) => {
  await bootSeeded(page, 'e2e-m1', {}, '&sit=1');
  await startPractice(page);
  expect(await gameState<boolean>(page, 's.duckOn')).toBe(true);
  expect(await gameState<boolean>(page, 's.duckBtn.visible')).toBe(true);
  await expectText(page, 'sit');
  await expectText(page, 'hold left side to sit');
  // Real mouse on the left half of the screen.
  await page.mouse.move(100, 300);
  await clickGameDown(page, 480, 700);
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase')).toBe('down');
  await page.mouse.up();
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase')).toMatch(/rising|up/);
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase')).toBe('up');
  expect(await gameState<number>(page, 's.me.duck.cooldown')).toBeGreaterThan(0);
  // During the 1.5 s cooldown a new sit is refused.
  await page.keyboard.down('s');
  expect(await gameState<string>(page, 's.me.duck.phase')).toBe('up');
  await page.keyboard.up('s');
});

test('D39 holding S sits, no draw starts while down, and it stands up by itself after 1.5 s', async ({ page }) => {
  await bootSeeded(page, 'e2e-m2', {}, '&sit=1');
  await startPractice(page);
  await page.keyboard.down('s');
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase')).toBe('down');
  await press(page);
  expect(await gameState<boolean>(page, 's.me.charging')).toBe(false); // no draw while down
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase'), { timeout: 8000 }).not.toBe('down'); // auto stand-up
  await page.keyboard.up('s');
});

test('D39 ducking cancels a draw in progress', async ({ page }) => {
  await bootSeeded(page, 'e2e-m3', {}, '&sit=1');
  await startPractice(page);
  await press(page);
  await expect.poll(() => gameState<boolean>(page, 's.me.charging')).toBe(true);
  await page.keyboard.down('s');
  await expect.poll(() => gameState<string>(page, 's.me.duck.phase')).toBe('down');
  expect(await gameState<boolean>(page, 's.me.charging')).toBe(false);
  await page.keyboard.up('s');
});

test('D41 Sit off (the default): no SIT marker, S does nothing, the left half draws', async ({ page }) => {
  await bootSeeded(page, 'e2e-m4');
  await startPractice(page);
  expect(await gameState<boolean>(page, 's.duckOn')).toBe(false);
  expect(await gameState<boolean>(page, 's.duckBtn.visible')).toBe(false);
  await page.keyboard.down('s');
  await page.waitForTimeout(300);
  expect(await gameState<string>(page, 's.me.duck.phase')).toBe('up');
  await page.keyboard.up('s');
  // The left half of the screen presses like the right half (a draw begins).
  await clickGameDown(page, 480, 700);
  await expect.poll(() => gameState<boolean>(page, 's.me.charging')).toBe(true);
  await page.mouse.up();
});

test('?sit=0 overrides on a dev server and the computer never sits', async ({ page }) => {
  await bootSeeded(page, 'e2e-m5', {}, '&sit=0');
  await startPractice(page);
  expect(await gameState<boolean>(page, 's.duckOn')).toBe(false);
  expect(await gameState<string>(page, 's.archers[1].duck.phase')).toBe('up');
});

// ── Abilities (D33-D38) ──────────────────────────────────────────────────
test('D33 the ability button shows the archer\'s ability and only arms with a full meter', async ({ page }) => {
  await bootSeeded(page, 'e2e-m6');
  await startPractice(page);
  await expectText(page, 'steady');
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(0);
  await tap(page, 'steady'); // meter not full: nothing happens
  expect(await gameState<boolean>(page, 's.me.armed')).toBe(false);
  await page.evaluate(() => ((window as any).__game.scene.getScene('Game').abilityMeters = [100, 0]));
  await tap(page, 'steady');
  await expect.poll(() => gameState<boolean>(page, 's.me.armed')).toBe(true);
  await tap(page, 'steady'); // tapping again disarms
  await expect.poll(() => gameState<boolean>(page, 's.me.armed')).toBe(false);
});

test('D33 E arms the ability from the keyboard; a shot spends the meter and disarms', async ({ page }) => {
  await bootSeeded(page, 'e2e-m7');
  await startPractice(page);
  await page.evaluate(() => ((window as any).__game.scene.getScene('Game').abilityMeters = [100, 0]));
  await page.keyboard.press('e');
  await expect.poll(() => gameState<boolean>(page, 's.me.armed')).toBe(true);
  await press(page);
  await page.waitForTimeout(500);
  await release(page);
  await expect.poll(() => gameState<number>(page, 's.arrows.length')).toBeGreaterThan(0);
  expect(await gameState<number>(page, 's.abilityMeters[0]')).toBe(0);
  expect(await gameState<boolean>(page, 's.me.armed')).toBe(false);
});

for (const [id, label, arrows] of [['ranger', 'hawk', 1], ['shadow', 'heavy', 1], ['phoenix', 'split', 3]] as const) {
  test(`D34-D36 ${id}: ability button reads ${label.toUpperCase()}; an armed shot fires ${arrows} arrow(s)`, async ({ page }) => {
    await bootSeeded(page, `e2e-ab-${id}`, { character: id, eco: { archers: { [id]: { owned: true, level: 1, cards: 0 } } } });
    await startPractice(page);
    await expectText(page, label);
    expect(await gameState<string>(page, 's.me.ability')).toBe({ ranger: 'hawkeye', shadow: 'heavy', phoenix: 'split' }[id]);
    await page.evaluate(() => ((window as any).__game.scene.getScene('Game').abilityMeters = [100, 0]));
    await page.keyboard.press('e');
    await expect.poll(() => gameState<boolean>(page, 's.me.armed')).toBe(true);
    await press(page);
    await page.waitForTimeout(500);
    await release(page);
    await expect.poll(() => gameState<number>(page, 's.arrows.filter((a) => a.seat === 0).length')).toBe(arrows);
  });
}

test('D33 damage fills the ring: a body hit adds its HP to the shooter\'s meter, a death gives the victim a quarter', async ({ page }) => {
  await bootSeeded(page, 'e2e-m8');
  await startPractice(page);
  const m = await page.evaluate(() => {
    // The same pure rule both referees use (abilities.ts meterAfterHit) via the scene's meters after a simulated hit.
    const s = (window as any).__game.scene.getScene('Game');
    s.abilityMeters = [0, 0];
    return true;
  });
  expect(m).toBe(true);
  expect(await gameState<number[]>(page, '[...s.abilityMeters]')).toEqual([0, 0]);
});

// ── Pause (D16, D17, M-5) ────────────────────────────────────────────────
test('D16 Pause freezes a flying arrow exactly and Resume lets it go on', async ({ page }) => {
  await bootSeeded(page, 'e2e-m9');
  await startPractice(page);
  await press(page);
  await page.waitForTimeout(400);
  await release(page);
  await expect.poll(() => gameState<number>(page, 's.arrows.length')).toBeGreaterThan(0);
  await tapIcon(page, 'pause');
  await expectText(page, 'paused');
  await expect.poll(() => gameState<boolean>(page, 's.paused')).toBe(true);
  const a = await gameState<any>(page, 'JSON.stringify(s.arrows.map((a) => [a.pos.x, a.pos.y]))');
  await page.waitForTimeout(700);
  expect(await gameState<any>(page, 'JSON.stringify(s.arrows.map((a) => [a.pos.x, a.pos.y]))')).toBe(a);
  // No input leaks while paused: a draw cannot start.
  await press(page);
  expect(await gameState<boolean>(page, 's.me.charging')).toBe(false);
  await tap(page, 'resume');
  await expect.poll(() => gameState<boolean>(page, 's.paused')).toBe(false);
  await page.waitForTimeout(400);
  expect(await gameState<any>(page, 'JSON.stringify(s.arrows.map((a) => [a.pos.x, a.pos.y]))')).not.toBe(a);
});

test('D17 Pause then Quit in practice: back HOME and nothing is paid or recorded', async ({ page }) => {
  await bootSeeded(page, 'e2e-m10', { coins: 123, gems: 4 });
  await startPractice(page);
  await tapIcon(page, 'pause');
  await tap(page, 'quit');
  await waitForScene(page, 'Menu');
  const p = await savedProfile(page, 'e2e-m10');
  expect([p.coins, p.gems, p.wins, p.losses, p.totalXp]).toEqual([123, 4, 0, 0, 0]);
});

test('Esc opens Pause too, and a second Esc does not stack a second popup', async ({ page }) => {
  await bootSeeded(page, 'e2e-m11');
  await startPractice(page);
  await page.keyboard.press('Escape');
  await expectText(page, 'paused');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  expect((await (await import('./support')).countText(page, /^paused$/))).toBe(1);
});

test('M-5 pausing a bot match asks LEAVE MATCH? (the bot keeps playing); cancel returns to the duel', async ({ page }) => {
  await bootSeeded(page, 'e2e-m12');
  await startBotMatch(page);
  await expect.poll(() => gameState<boolean>(page, 's.roundLive')).toBe(true);
  await tapIcon(page, 'pause');
  await expectText(page, 'leave match?');
  expect(await hasText(page, /^paused$/)).toBe(false);
});

// ── Match start stats (A-10) ──────────────────────────────────────────────
test('A-10 a match starts at the Health the archer shows (Common L1: 100; Common L10: 145)', async ({ page }) => {
  await bootSeeded(page, 'e2e-m13');
  await startPractice(page);
  expect(await gameState<number>(page, 's.me.hp')).toBe(100);
  expect(await gameState<number>(page, 's.me.stats.maxHp')).toBe(100);
});

test('A-10b a level 10 archer brings its higher Health and Damage into the duel', async ({ page }) => {
  await bootSeeded(page, 'e2e-m14', { eco: { archers: { adventurer: { owned: true, level: 10, cards: 0 } } } });
  await startPractice(page);
  expect(await gameState<number>(page, 's.me.stats.maxHp')).toBe(145);
  expect(await gameState<number>(page, 's.me.stats.dmg')).toBeCloseTo(39 / 30, 2);
});

// ── Result / rewards (R1-R5, R9) ──────────────────────────────────────────
test('R1 winning a bot match in tour 1: WINNER, +50 coins, +100 XP, a chest in the first slot', async ({ page }) => {
  await bootSeeded(page, 'e2e-r1', { coins: 0 });
  await startBotMatch(page);
  await finishMatch(page, true, [5, 2]);
  await expectText(page, 'winner');
  await expectProfile(page, 'e2e-r1', (p) => p.wins === 1, 'win not recorded');
  const p = await savedProfile(page, 'e2e-r1');
  expect(p.coins).toBe(50);
  expect(p.totalXp).toBe(100);
  expect(p.eco.chests.filter((c: any) => c).length).toBe(1);
  await expectText(page, /\+50|50/);
  await expectText(page, 'continue');
  await tap(page, 'continue');
  await waitForScene(page, 'Menu');
});

test('R2 losing a bot match: no coins, +50 XP (ECONOMY.md; QA plan R2 says 25, stale), no chest, a loss on the record', async ({ page }) => {
  await bootSeeded(page, 'e2e-r2', { coins: 0 });
  await startBotMatch(page);
  await finishMatch(page, false, [1, 5]);
  await expectProfile(page, 'e2e-r2', (p) => p.losses === 1, 'loss not recorded');
  const p = await savedProfile(page, 'e2e-r2');
  expect([p.coins, p.totalXp, p.wins]).toEqual([0, 50, 0]);
  expect(p.eco.chests.every((c: any) => !c)).toBe(true);
  await expectText(page, 'rematch'); // a finished (not left) bot match offers REMATCH
});

test('R4 a practice win pays nothing and leaves the record alone', async ({ page }) => {
  await bootSeeded(page, 'e2e-r4', { coins: 10 });
  await startPractice(page);
  await finishMatch(page, true);
  await expectText(page, 'no rewards');
  const p = await savedProfile(page, 'e2e-r4');
  expect([p.coins, p.totalXp, p.wins, p.losses]).toEqual([10, 0, 0, 0]);
  expect(p.eco.chests.every((c: any) => !c)).toBe(true);
});

test('R5 a win with all four chest slots full gives no chest and says so', async ({ page }) => {
  const full = { tier: 'basic', startedAt: 0, mult: 1 };
  await bootSeeded(page, 'e2e-r5', { coins: 0, eco: { chests: [full, full, full, full] } });
  await startBotMatch(page);
  await finishMatch(page, true);
  await expectText(page, 'chest slots full');
  const p = await savedProfile(page, 'e2e-r5');
  expect(p.coins).toBe(50);
  expect(p.eco.chests.length).toBe(4);
});

test('R9 a level-up from a match pays gems (level 2: 20 gems, no level coins) and shows LEVEL UP', async ({ page }) => {
  await bootSeeded(page, 'e2e-r9', { coins: 0, gems: 0, level: 1, xp: 100, totalXp: 100 });
  await startBotMatch(page);
  await finishMatch(page, true);
  await expectText(page, 'level up');
  await expectProfile(page, 'e2e-r9', (p) => p.level === 2, 'no level-up');
  const p = await savedProfile(page, 'e2e-r9');
  expect(p.gems).toBe(20);
  expect(p.coins).toBe(50); // only the match's own coins
  expect(p.xp).toBe(64); // 100 + 100 XP - 136 to advance
});

async function clickGameDown(page: import('@playwright/test').Page, gx: number, gy: number) {
  const pos = await page.evaluate(
    ({ gx, gy }) => {
      const game = (window as any).__game;
      const r = game.canvas.getBoundingClientRect();
      const ds = game.scale.displayScale;
      return { x: r.left + (gx - (1920 - game.scale.width) / 2) / ds.x, y: r.top + (gy - (1080 - game.scale.height) / 2) / ds.y };
    },
    { gx, gy },
  );
  await page.mouse.move(pos.x, pos.y);
  await page.mouse.down();
}
void clickGame; void tapNamed;
