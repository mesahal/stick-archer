import { expect, type Page } from '@playwright/test';

/**
 * The game is one <canvas>, so the tests drive it through the Phaser scene graph (`window.__game`):
 * find a button by its label and fire the same pointer events a finger would. The labels are what a
 * player reads, so a renamed or lost button fails here.
 */

/** Open the game in its own throwaway save slot and wait for the HOME screen. */
export async function boot(page: Page, profile: string, query = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(`/?profile=${profile}${query}`);
  await waitForScene(page, 'Menu');
  // A fresh save has a free chest to claim, so HOME opens the Free Rewards popup shortly after it appears
  // (a slow machine takes longer: wait for it rather than for a fixed time), then close it.
  if (!query.includes('keepdaily')) {
    await expect.poll(async () => (await screenText(page)).includes('free rewards'), { timeout: 20_000, message: 'the Free Rewards popup never opened' }).toBe(true);
    await page.waitForTimeout(400); // the popup ignores a close in its first 250 ms
    await tapNamed(page, 'close');
    await expect.poll(async () => (await screenText(page)).includes('free rewards')).toBe(false);
  }
  return errors;
}

export async function activeScenes(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key));
}

/** CI runners draw WebGL in software, so everything is slower there. */
export const SLOW = process.env.CI ? 3 : 1;

export async function waitForScene(page: Page, key: string, timeout = 30_000) {
  await expect.poll(() => activeScenes(page), { timeout: timeout * SLOW, message: `scene ${key} never became active` }).toContain(key);
}

/** All visible text in the active scenes (lower-cased, one entry per Text object). */
export async function screenText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = (o: any) => {
      if (o.type === 'Text' && o.visible !== false && o.text) out.push(String(o.text).toLowerCase());
      if (o.list) o.list.forEach(walk);
    };
    (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach(walk));
    return out;
  });
}

export async function expectText(page: Page, text: string | RegExp) {
  await expect
    .poll(async () => (await screenText(page)).some((t) => (typeof text === 'string' ? t.includes(text.toLowerCase()) : text.test(t))), { message: `no "${text}" on screen` })
    .toBe(true);
}

/**
 * Press the button/label whose text contains `label` (case-insensitive). The pointer events go to
 * the interactive object next to the text (a button plate) or the text itself.
 */
export async function tap(page: Page, label: string, nth = 0) {
  const ok = await page.evaluate(
    ({ label, nth }) => {
      const want = label.toLowerCase();
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().includes(want)) hits.push({ o, parent });
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      const scenes = (window as any).__game.scene.getScenes(true);
      // Top-most scene first, so a modal's button wins over the screen under it.
      [...scenes].reverse().forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const hit = hits[nth];
      if (!hit) return false;
      const interactive = (o: any) => o.input && o.input.enabled;
      let target: any = interactive(hit.o) ? hit.o : null;
      let p = hit.parent;
      while (!target && p) {
        target = (p.list || []).find(interactive) ?? (interactive(p) ? p : null);
        p = p.parentContainer ?? null;
      }
      if (!target) return false;
      target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      return true;
    },
    { label, nth },
  );
  expect(ok, `no pressable "${label}" on screen`).toBe(true);
}

/** Read a number/string off the saved profile (coins, gems, xp...). */
export async function savedProfile(page: Page, profile: string): Promise<Record<string, any>> {
  return page.evaluate((slot) => JSON.parse(localStorage.getItem(`stickarcher.profile.v1.${slot}`) ?? localStorage.getItem(`stickarcher.profile.v1${slot}`) ?? '{}'), profile);
}

/** Press an icon-only control (gear, pause, close...) by the texture it draws. */
export async function tapIcon(page: Page, texture: string, nth = 0) {
  const ok = await page.evaluate(
    ({ texture, nth }) => {
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Image' && o.visible !== false && o.texture?.key === texture) hits.push({ o, parent });
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      const scenes = (window as any).__game.scene.getScenes(true);
      [...scenes].reverse().forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const hit = hits[nth];
      if (!hit) return false;
      const interactive = (o: any) => o.input && o.input.enabled;
      let target: any = interactive(hit.o) ? hit.o : null;
      let p = hit.parent;
      while (!target && p) {
        target = (p.list || []).find(interactive) ?? (interactive(p) ? p : null);
        p = p.parentContainer ?? null;
      }
      if (!target) return false;
      target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      return true;
    },
    { texture, nth },
  );
  expect(ok, `no pressable icon "${texture}" on screen`).toBe(true);
}

/**
 * Let the player's side shoot by itself (press, hold ~1 s, release, repeat) so a practice match
 * runs to its end without a human. Stops when the Game scene is gone.
 */
export async function autoShoot(page: Page) {
  await page.evaluate(() => {
    const game = (window as any).__game;
    const tick = () => {
      const s = game.scene.getScene('Game');
      if (!game.scene.isActive('Game')) return setTimeout(tick, 400);
      if (s.canAct?.() && !s.me.charging) {
        s.playerPress();
        setTimeout(() => s.playerRelease(), 1100);
      }
      setTimeout(tick, 400);
    };
    tick();
  });
}

/** Wait until a match has ended and the Result screen is up. */
export async function waitForResult(page: Page, timeout = 150_000) {
  await waitForScene(page, 'Result', timeout);
}

/** Press a control that has no text or texture of its own, by its `name` (close, back, tab:Archers...). */
export async function tapNamed(page: Page, name: string, nth = 0) {
  const ok = await page.evaluate(
    ({ name, nth }) => {
      const hits: any[] = [];
      const walk = (o: any) => {
        if (o.name === name && o.visible !== false) hits.push(o);
        if (o.list) o.list.forEach(walk);
      };
      const scenes = (window as any).__game.scene.getScenes(true);
      [...scenes].reverse().forEach((s: any) => s.children.list.forEach(walk));
      const hit = hits[nth];
      if (!hit) return false;
      const interactive = (o: any) => o.input && o.input.enabled;
      const target = interactive(hit) ? hit : (hit.list || []).find(interactive);
      if (!target) return false;
      target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      // The modal's close ignores a lift in its first 250 ms (double-tap guard); wait that out in the caller.
      target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      return true;
    },
    { name, nth },
  );
  expect(ok, `no pressable "${name}" on screen`).toBe(true);
}

/**
 * Click with the real mouse at the centre of a button (found by its label), so Phaser's own hit
 * test runs: a popup's dim layer blocks the tap exactly as it would for a finger. `tap` skips that.
 */
export async function clickReal(page: Page, label: string, nth = 0, times = 1, delayMs = 0) {
  const pos = await page.evaluate(
    ({ label, nth }) => {
      const want = label.toLowerCase();
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().includes(want)) hits.push({ o, parent });
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      const game = (window as any).__game;
      [...game.scene.getScenes(true)].reverse().forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const hit = hits[nth];
      if (!hit) return null;
      const m = hit.o.getWorldTransformMatrix();
      const r = game.canvas.getBoundingClientRect();
      const ds = game.scale.displayScale;
      return { x: r.left + m.tx / ds.x, y: r.top + m.ty / ds.y };
    },
    { label, nth },
  );
  expect(pos, `no "${label}" on screen to click`).not.toBeNull();
  for (let i = 0; i < times; i++) {
    await page.mouse.click(pos!.x, pos!.y);
    if (delayMs) await page.waitForTimeout(delayMs);
  }
}
