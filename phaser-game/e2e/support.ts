import { expect, type Page } from '@playwright/test';
import { boot, savedProfile, screenText, tap, waitForScene } from './helpers';

/**
 * Extra helpers for the breadth specs (archers, shop, goals, daily, settings, layout...). They sit on
 * top of helpers.ts: seed a save, read it back, press a button by the tile it sits in, drive the Game scene.
 */

export interface SeedPatch {
  /** Top-level profile fields (coins, gems, level, character...). */
  [key: string]: any;
}

/**
 * Plant a save in this tab's slot before the game loads (once: a reload keeps what the game wrote since).
 * `patch.eco` is merged into the economy state, arrays replace. The economy's `day`/`week` are set to
 * today so the daily deals, challenges and spin are NOT re-rolled, and the hourly chest is marked collected
 * so HOME opens no Free Rewards popup (boot with `keepdaily`).
 */
export async function seed(page: Page, slot: string, patch: SeedPatch = {}, settings?: Record<string, any>) {
  await page.addInitScript(
    ({ slot, patch, settings }) => {
      const marker = `e2e-seeded.${slot}`;
      if (localStorage.getItem(marker)) return;
      localStorage.setItem(marker, '1');
      const merge = (a: any, b: any): any => {
        if (b === null || typeof b !== 'object' || Array.isArray(b)) return b;
        const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
        for (const k of Object.keys(b)) out[k] = merge(out[k], b[k]);
        return out;
      };
      const DAY = 86_400_000;
      const day = Math.floor(Date.now() / DAY);
      const base = { lastHourlyClaim: Date.now(), eco: { day, week: Math.floor((day - 4) / 7) } };
      localStorage.setItem(`stickarcher.profile.v1.${slot}`, JSON.stringify(merge(base, patch)));
      if (settings) localStorage.setItem('stickarcher.settings.v1', JSON.stringify(settings));
    },
    { slot, patch, settings: settings ?? null },
  );
}

/** Seed a save and open HOME with no Free Rewards popup in the way. Returns the page's error log. */
export async function bootSeeded(page: Page, slot: string, patch: SeedPatch = {}, query = '', settings?: Record<string, any>) {
  await seed(page, slot, patch, settings);
  return boot(page, slot, `${query}&keepdaily`);
}

export async function eco(page: Page, slot: string): Promise<any> {
  return (await savedProfile(page, slot)).eco;
}

export async function savedSettings(page: Page): Promise<Record<string, any>> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('stickarcher.settings.v1') ?? '{}'));
}

/** Wait until the saved profile satisfies `pred` (the game writes it on every change). */
export async function expectProfile(page: Page, slot: string, pred: (p: any) => boolean, message: string) {
  await expect.poll(async () => pred(await savedProfile(page, slot)), { message }).toBe(true);
}

/** True when some visible text contains `needle` (lower-case). */
export async function hasText(page: Page, needle: string | RegExp): Promise<boolean> {
  return (await screenText(page)).some((t) => (typeof needle === 'string' ? t.includes(needle.toLowerCase()) : needle.test(t)));
}

export async function countText(page: Page, needle: string | RegExp): Promise<number> {
  return (await screenText(page)).filter((t) => (typeof needle === 'string' ? t.includes(needle.toLowerCase()) : needle.test(t))).length;
}

/**
 * Press the buy button of the tile (shop tile, card...) whose title contains `title`: the button is the
 * pressable sibling in the same container. Returns false when that tile has no pressable button (e.g. it is SOLD).
 */
export async function tapTile(page: Page, title: string, nth = 0): Promise<boolean> {
  return page.evaluate(
    ({ title, nth }) => {
      const want = title.toLowerCase();
      const hits: any[] = [];
      const walk = (o: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().includes(want)) hits.push(o);
        if (o.list) o.list.forEach(walk);
      };
      const scenes = (window as any).__game.scene.getScenes(true);
      [...scenes].reverse().forEach((s: any) => s.children.list.forEach(walk));
      const hit = hits[nth];
      if (!hit) return false;
      const box = hit.parentContainer;
      const interactive = (o: any) => o.input && o.input.enabled;
      const btn = (box?.list ?? []).find((c: any) => c.list && c.list.some(interactive));
      const target = btn ? btn.list.find(interactive) : null;
      if (!target) return false;
      target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      return true;
    },
    { title, nth },
  );
}

/** Same, but fails the test when the tile has no pressable button. */
export async function buyTile(page: Page, title: string, nth = 0) {
  expect(await tapTile(page, title, nth), `no pressable button on the "${title}" tile`).toBe(true);
}

/** Is a button (found by its label) on screen and pressable? */
export async function isPressable(page: Page, label: string, nth = 0): Promise<boolean> {
  return page.evaluate(
    ({ label, nth }) => {
      const want = label.toLowerCase();
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().includes(want)) hits.push({ o, parent });
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      const scenes = (window as any).__game.scene.getScenes(true);
      [...scenes].reverse().forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const hit = hits[nth];
      if (!hit) return false;
      const interactive = (o: any) => o.input && o.input.enabled;
      if (interactive(hit.o)) return true;
      const p = hit.parent;
      return !!p && ((p.list || []).some(interactive) || interactive(p));
    },
    { label, nth },
  );
}

/** Read something off the live Game scene (private fields are plain properties at run time). */
export async function gameState<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate((src) => {
    const s = (window as any).__game.scene.getScene('Game');
    return new Function('s', `return (${src})`)(s);
  }, fn);
}

/** Start a practice match against the computer straight from HOME (the real buttons). */
export async function startPractice(page: Page, difficulty: 'easy' | 'normal' | 'hard' = 'easy') {
  await tap(page, 'practice');
  await tap(page, difficulty);
  await waitForScene(page, 'Game');
  await expect.poll(() => gameState<boolean>(page, 's.roundLive === true'), { message: 'the first round never went live', timeout: 30_000 }).toBe(true);
}

/** Start a bot match directly (what Matchmaking does after its search), skipping the 8-28 s wait. */
export async function startBotMatch(page: Page, opts: { difficulty?: string; opponentCharacter?: string; opponentLevel?: number } = {}) {
  await page.evaluate((o) => {
    const game = (window as any).__game;
    const active = game.scene.getScenes(true)[0];
    const prof = JSON.parse(
      localStorage.getItem(`stickarcher.profile.v1.${new URLSearchParams(location.search).get('profile')}`) ?? '{}',
    );
    active.scene.start('Game', {
      mode: 'bot',
      difficulty: o.difficulty ?? 'easy',
      character: prof.character ?? 'adventurer',
      opponent: { name: 'TestBot', level: o.opponentLevel ?? 1, character: o.opponentCharacter ?? 'soldier', archerLevel: 1 },
      tour: prof.eco?.tour ?? 0,
    });
  }, opts);
  await waitForScene(page, 'Game');
}

/** End the running match as a result of the referee would (the same call a final kill makes). */
export async function finishMatch(page: Page, won: boolean, scores: [number, number] = won ? [5, 2] : [2, 5]) {
  await page.evaluate(
    ({ won, scores }) => {
      const s = (window as any).__game.scene.getScene('Game');
      s.finishMatch({ won, draw: false, reason: 'score', seatScores: scores });
    },
    { won, scores },
  );
  await waitForScene(page, 'Result', 30_000);
}

/** Click the real mouse on a canvas point given in game coordinates (1920x1080 layout, no edge pinning). */
export async function clickGame(page: Page, gx: number, gy: number) {
  const pos = await page.evaluate(
    ({ gx, gy }) => {
      const game = (window as any).__game;
      const r = game.canvas.getBoundingClientRect();
      const ds = game.scale.displayScale;
      return { x: r.left + (gx - (1920 - game.scale.width) / 2) / ds.x, y: r.top + (gy - (1080 - game.scale.height) / 2) / ds.y };
    },
    { gx, gy },
  );
  await page.mouse.click(pos.x, pos.y);
}

/** Press the pressable button whose label is exactly `label`; `which` picks among several (e.g. a HUD EXIT and a popup EXIT). */
export async function tapExact(page: Page, label: string, which: 'first' | 'last' = 'first') {
  const ok = await page.evaluate(
    ({ label, which }) => {
      const hits: any[] = [];
      const interactive = (o: any) => o.input && o.input.enabled;
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase() === label.toLowerCase()) {
          const target = interactive(o) ? o : (parent?.list ?? []).find(interactive) ?? (parent && interactive(parent) ? parent : null);
          if (target) hits.push({ target, depth: topDepth(o) });
        }
        (o.list ?? []).forEach((c: any) => walk(c, o));
      };
      // A popup sits on a higher-depth layer: only the top-most layer's buttons count.
      const topDepth = (o: any) => {
        let t = o;
        while (t.parentContainer) t = t.parentContainer;
        return t.depth ?? 0;
      };
      (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const top = Math.max(...hits.map((h) => h.depth), -Infinity);
      const layer = hits.filter((h) => h.depth === top);
      const picked = which === 'last' ? layer[layer.length - 1] : layer[0];
      const target = picked?.target;
      if (!target) return false;
      target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      return true;
    },
    { label, which },
  );
  expect(ok, `no pressable "${label}" on screen`).toBe(true);
}

/**
 * The look of a button found by its exact label: 'grey' = the "can't use" plate (setEnabled(false): the plate is
 * still pressable but does nothing), 'active' = a coloured plate, 'none' = no such button on screen.
 */
export async function buttonState(page: Page, label: string, which: 'first' | 'last' = 'first'): Promise<'grey' | 'active' | 'none'> {
  return page.evaluate(
    ({ label, which }) => {
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase() === label.toLowerCase() && parent) hits.push(parent);
        (o.list ?? []).forEach((c: any) => walk(c, o));
      };
      (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const box = which === 'last' ? hits[hits.length - 1] : hits[0];
      if (!box) return 'none';
      const plate = (box.list ?? []).find((c: any) => c.type === 'Image' && String(c.texture?.key).startsWith('btnv_'));
      if (!plate) return 'none';
      return String(plate.texture.key).endsWith('#a6acb7') ? 'grey' : 'active';
    },
    { label, which },
  );
}

/** Press a tab of a tab strip (ARCHERS / BOWS / ARROWS, LEADERBOARD / ACHIEVEMENTS) by its label: the panel drawn just before its text. */
export async function tapTab(page: Page, label: string) {
  const ok = await page.evaluate((label) => {
    let target: any = null;
    const walk = (o: any) => {
      if (o.type === 'Text' && String(o.text).toLowerCase() === label.toLowerCase() && o.parentContainer) {
        const list = o.parentContainer.list;
        const panel = list[list.indexOf(o) - 1];
        if (panel?.input?.enabled) target = panel;
      }
      (o.list ?? []).forEach(walk);
    };
    (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach(walk));
    if (!target) return false;
    target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    return true;
  }, label);
  expect(ok, `no inactive tab "${label}"`).toBe(true);
}

/** Labels of the buttons on the top-most layer (a popup when one is open), in display order. */
export async function topLayerButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hits: { label: string; depth: number }[] = [];
    const topDepth = (o: any) => {
      let t = o;
      while (t.parentContainer) t = t.parentContainer;
      return t.depth ?? 0;
    };
    const walk = (o: any, parent: any) => {
      if (o.type === 'Text' && o.visible !== false && parent && (parent.list ?? []).some((c: any) => c.type === 'Image' && String(c.texture?.key).startsWith('btnv_'))) {
        hits.push({ label: String(o.text).toLowerCase(), depth: topDepth(o) });
      }
      (o.list ?? []).forEach((c: any) => walk(c, o));
    };
    (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
    const top = Math.max(...hits.map((h) => h.depth), -Infinity);
    return hits.filter((h) => h.depth === top).map((h) => h.label);
  });
}
