import { expect, test } from '@playwright/test';
import { boot, expectText, savedProfile, screenText, tap, tapIcon, tapNamed, waitForScene } from './helpers';
import { bootSeeded, gameState, hasText, savedSettings, startPractice } from './support';

// QA_TEST_PLAN §5 D14 / D31, §4: Settings rows persist in localStorage `stickarcher.settings.v1` and change the match.

async function openSettings(page: import('@playwright/test').Page) {
  await tapIcon(page, 'gear');
  await expectText(page, 'settings');
}

async function closeSettings(page: import('@playwright/test').Page) {
  await tapNamed(page, 'back');
  await expect.poll(() => hasText(page, 'settings')).toBe(false);
}

test('Settings lists the real rows: aim assist, wind cues, sound effects, vibration, mute all', async ({ page }) => {
  await bootSeeded(page, 'e2e-st1');
  await openSettings(page);
  for (const row of ['aim assist', 'wind cues', 'sound effects', 'vibration', 'mute all', 'version', 'player id']) await expectText(page, row);
});

test('D14 Aim assist off is saved, survives a reload, and a toggle back restores it', async ({ page }) => {
  await bootSeeded(page, 'e2e-st2');
  expect((await savedSettings(page)).aimAssist ?? true).toBe(true);
  await openSettings(page);
  await tap(page, 'aim assist');
  await expect.poll(async () => (await savedSettings(page)).aimAssist).toBe(false);
  await page.reload();
  await waitForScene(page, 'Menu');
  expect((await savedSettings(page)).aimAssist).toBe(false);
  await openSettings(page);
  await tap(page, 'aim assist'); // the toggle loaded as off, so one press turns it on
  await expect.poll(async () => (await savedSettings(page)).aimAssist).toBe(true);
});

test('Mute all and Vibration persist across a reload', async ({ page }) => {
  await bootSeeded(page, 'e2e-st3');
  await openSettings(page);
  await tap(page, 'vibration'); // Mute all greys the volume and vibration rows, so vibration first
  await expect.poll(async () => (await savedSettings(page)).vibration).toBe(false);
  await tap(page, 'mute all');
  await expect.poll(async () => (await savedSettings(page)).muted).toBe(true);
  await page.reload();
  await waitForScene(page, 'Menu');
  const s = await savedSettings(page);
  expect([s.muted, s.vibration]).toEqual([true, false]);
});

test('Sound effects slider: a click at the quarter mark saves about 25% and the row shows it', async ({ page }) => {
  await bootSeeded(page, 'e2e-st4');
  await openSettings(page);
  const pos = await page.evaluate(() => {
    const game = (window as any).__game;
    let hit: any = null;
    let row: any = null;
    const find = (o: any) => {
      if (o.type === 'Text' && String(o.text).toLowerCase() === 'sound effects') row = o.parentContainer;
      (o.list ?? []).forEach(find);
    };
    game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach(find));
    const walk = (o: any) => {
      if (row && o.type === 'Rectangle' && o.input && o.parentContainer?.parentContainer === row) hit = o;
      (o.list ?? []).forEach(walk);
    };
    if (row) row.list.forEach(walk);
    if (!hit) return null;
    const m = hit.getWorldTransformMatrix();
    const r = game.canvas.getBoundingClientRect();
    const ds = game.scale.displayScale;
    const inner = 300 - 44;
    return { x: r.left + (m.tx - inner / 4 - (1920 - game.scale.width) / 2) / ds.x, y: r.top + (m.ty - (1080 - game.scale.height) / 2) / ds.y };
  });
  expect(pos, 'slider not found').not.toBeNull();
  await page.mouse.click(pos!.x, pos!.y);
  await expect.poll(async () => Math.round(((await savedSettings(page)).sfx ?? 1) * 100)).toBeGreaterThan(15);
  const sfx = (await savedSettings(page)).sfx;
  expect(sfx).toBeGreaterThan(0.15);
  expect(sfx).toBeLessThan(0.35);
  await expectText(page, new RegExp(`^${Math.round(sfx * 100)}%$`));
});

test('D31 Wind cues off: no pennant is drawn in a match; on: it is', async ({ page }) => {
  await bootSeeded(page, 'e2e-st5');
  await startPractice(page);
  await expect.poll(() => gameState<number>(page, 's.flagG.commandBuffer.length')).toBeGreaterThan(0);
  await tapIcon(page, 'pause');
  await tap(page, 'quit');
  await waitForScene(page, 'Menu');
  await openSettings(page);
  await tap(page, 'wind cues');
  await expect.poll(async () => (await savedSettings(page)).windCues).toBe(false);
  await closeSettings(page);
  await startPractice(page);
  await page.waitForTimeout(400);
  expect(await gameState<number>(page, 's.flagG.commandBuffer.length')).toBe(0);
});

test('D14 aim assist: a dotted arc is drawn while charging when on, never when off', async ({ page }) => {
  await bootSeeded(page, 'e2e-st6', {}, '', { sfx: 1, vibration: true, muted: false, aimAssist: false, windCues: true });
  await startPractice(page);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerPress());
  await page.waitForTimeout(500);
  expect(await gameState<boolean>(page, 's.me.charging')).toBe(true);
  expect(await gameState<number>(page, 's.preview.commandBuffer.length')).toBe(0);
});

test('D14 aim assist on (default): the arc shows while drawing and clears after release', async ({ page }) => {
  await bootSeeded(page, 'e2e-st7');
  await startPractice(page);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerPress());
  await expect.poll(() => gameState<number>(page, 's.preview.commandBuffer.length')).toBeGreaterThan(0);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerRelease());
  await expect.poll(() => gameState<number>(page, 's.preview.commandBuffer.length')).toBe(0);
});

test('L4b a wrong-typed settings blob is repaired to the defaults', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('e2e-s')) {
      localStorage.setItem('stickarcher.settings.v1', JSON.stringify({ sfx: 'loud', aimAssist: 'yes', muted: 1 }));
      localStorage.setItem('e2e-s', '1');
    }
  });
  const errors = await boot(page, 'e2e-st8');
  await openSettings(page);
  await tap(page, 'mute all'); // default false -> one press turns it on
  await expect.poll(async () => (await savedSettings(page)).muted).toBe(true);
  const s = await savedSettings(page);
  expect(s.sfx).toBe(1);
  expect(s.aimAssist).toBe(true);
  expect(errors.filter((e) => /pageerror/.test(e))).toEqual([]);
});
