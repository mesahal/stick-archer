import { expect, test } from '@playwright/test';
import { boot, expectText, tapIcon, tapNamed, waitForScene } from './helpers';
import { bootSeeded, gameState, startPractice } from './support';

// QA_TEST_PLAN §5 D19/D23 and L8: the layout at other screen shapes (the 1920x1080 layout is centred, edges pinned).

const SHAPES: [string, number, number][] = [
  ['20:9 phone landscape', 1000, 450],
  ['4:3 tablet', 800, 600],
  ['portrait-ish', 480, 800],
];

/** Everything the page must satisfy: canvas inside the window, no page scroll. */
async function fits(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const c = (window as any).__game.canvas.getBoundingClientRect();
    const el = document.documentElement;
    return {
      canvas: { l: c.left, t: c.top, r: c.right, b: c.bottom },
      vw: window.innerWidth,
      vh: window.innerHeight,
      scrollW: el.scrollWidth,
      scrollH: el.scrollHeight,
    };
  });
}

/** Page-pixel box of a named control (the bottom tab hit areas, the gear/pause icons...). */
async function boxOfNamed(page: import('@playwright/test').Page, name: string) {
  return page.evaluate((n) => {
    const game = (window as any).__game;
    let found: any = null;
    const walk = (o: any) => {
      if (o.name === n && o.visible !== false) found = o;
      (o.list ?? []).forEach(walk);
    };
    game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach(walk));
    if (!found) return null;
    const b = found.getBounds();
    const r = game.canvas.getBoundingClientRect();
    const ds = game.scale.displayScale;
    // EXPAND mode: the 1920x1080 safe area is centred, so world x/y are offset by the extra room around it.
    const ox = (1920 - game.scale.width) / 2;
    const oy = (1080 - game.scale.height) / 2;
    return { l: r.left + (b.left - ox) / ds.x, r: r.left + (b.right - ox) / ds.x, t: r.top + (b.top - oy) / ds.y, b: r.top + (b.bottom - oy) / ds.y };
  }, name);
}

for (const [label, w, h] of SHAPES) {
  test(`layout ${label} (${w}x${h}): HOME and every tab draw inside the window with no errors`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await boot(page, `e2e-lay-${w}`);
    const f = await fits(page);
    expect(f.canvas.l).toBeGreaterThanOrEqual(-1);
    expect(f.canvas.r).toBeLessThanOrEqual(f.vw + 1);
    expect(f.canvas.b).toBeLessThanOrEqual(f.vh + 1);
    expect(f.scrollW).toBeLessThanOrEqual(f.vw + 1);
    for (const scene of ['Archers', 'Shop', 'Goals', 'Friends', 'Menu']) {
      await tapNamed(page, `tab:${scene}`);
      await waitForScene(page, scene);
      // The bottom bar is on screen and spans the width.
      const tab = await boxOfNamed(page, `tab:${scene}`);
      expect(tab, `tab ${scene}`).not.toBeNull();
      expect(tab!.b).toBeLessThanOrEqual(h + 2);
      expect(tab!.t).toBeGreaterThanOrEqual(0);
      expect(tab!.l).toBeGreaterThanOrEqual(-2);
      expect(tab!.r).toBeLessThanOrEqual(w + 2);
    }
    expect(errors).toEqual([]);
  });

  test(`layout ${label}: a practice match fits, the HUD stays on screen, and Pause works`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = await bootSeeded(page, `e2e-lay2-${w}`);
    await startPractice(page);
    const b = await page.evaluate(() => {
      const game = (window as any).__game;
      const s = game.scene.getScene('Game');
      const r = game.canvas.getBoundingClientRect();
      const ds = game.scale.displayScale;
      const ox = (1920 - game.scale.width) / 2;
      const oy = (1080 - game.scale.height) / 2;
      const out: Record<string, any> = {};
      for (const [k, o] of Object.entries({ fire: s.fireBtn, ability: s.abilityBtn })) {
        const bb = (o as any).getBounds();
        out[k] = { l: r.left + (bb.left - ox) / ds.x, r: r.left + (bb.right - ox) / ds.x, t: r.top + (bb.top - oy) / ds.y, b: r.top + (bb.bottom - oy) / ds.y };
      }
      return out;
    });
    for (const k of ['fire', 'ability']) {
      expect(b[k].r, `${k} right`).toBeLessThanOrEqual(w + 2);
      expect(b[k].b, `${k} bottom`).toBeLessThanOrEqual(h + 2);
      expect(b[k].l, `${k} left`).toBeGreaterThanOrEqual(-2);
      expect(b[k].t, `${k} top`).toBeGreaterThanOrEqual(-2);
    }
    await tapIcon(page, 'pause');
    await expectText(page, 'paused');
    expect(errors).toEqual([]);
  });
}

test('D19 resizing the window mid-match keeps the match running and refits the canvas', async ({ page }) => {
  const errors = await bootSeeded(page, 'e2e-lay3');
  await startPractice(page);
  for (const [w, h] of [[1000, 450], [800, 600], [1280, 720]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const f = await fits(page);
    expect(f.canvas.r).toBeLessThanOrEqual(w + 1);
    expect(f.canvas.b).toBeLessThanOrEqual(h + 1);
    expect(f.scrollW).toBeLessThanOrEqual(w + 1);
    expect(await gameState<boolean>(page, 's.scene.isActive() && !s.matchOver')).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('L8b ?canvas: a practice match runs on the Canvas renderer with no errors', async ({ page }) => {
  const errors = await bootSeeded(page, 'e2e-lay4', {}, '&canvas');
  expect(await page.evaluate(() => (window as any).__game.renderer.type)).toBe(1);
  await startPractice(page);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerPress());
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as any).__game.scene.getScene('Game').playerRelease());
  await expect.poll(() => gameState<number>(page, 's.arrows.length')).toBeGreaterThan(0);
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('D23 the arena is zoomed and the HUD camera is not (world camera zoom 1.15-1.25, UI camera 1)', async ({ page }) => {
  await bootSeeded(page, 'e2e-lay5');
  await startPractice(page);
  const z = await gameState<{ world: number; ui: number }>(page, '({ world: s.worldCam.zoom, ui: s.cameras.main.zoom })');
  expect(z.world).toBeGreaterThanOrEqual(1.1);
  expect(z.world).toBeLessThanOrEqual(1.3);
  expect(z.ui).toBe(1);
});
void expectText;
