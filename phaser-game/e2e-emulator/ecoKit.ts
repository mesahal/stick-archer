import { expect, type Page } from '@playwright/test';
import { db, uidOf } from './harness';
import { activeScenes, screenText, tap, tapNamed, waitForScene } from '../e2e/helpers';

/**
 * Helpers for the signed-in economy specs. The economy lives on the server (`economy/{uid}` written by the `eco`
 * function); the game keeps a mirror in localStorage. These read both, so a test can say "the server says X and the
 * screen says X". Nothing here asserts anything about other players (the emulator is shared).
 */

export type Eco = Record<string, any>;

export async function serverEco(uid: string): Promise<Eco> {
  // The doc is written by the first call the game makes after signing in; on a busy emulator that takes a while.
  let data: Eco | undefined;
  await expect
    .poll(async () => {
      data = (await db.doc(`economy/${uid}`).get()).data();
      return !!data;
    }, { message: `economy/${uid} was never created`, timeout: 60_000 })
    .toBe(true);
  return data!;
}

/** The newest server state satisfying `ok` (the game predicts a purchase at once; the server confirms a moment later). */
export async function serverEcoWhere(uid: string, ok: (e: Eco) => boolean, message: string): Promise<Eco> {
  let last: Eco = {};
  await expect
    .poll(async () => {
      last = await serverEco(uid);
      return ok(last);
    }, { message, timeout: 30_000 })
    .toBe(true);
  return last;
}

/**
 * Give a player coins/gems by writing the economy doc through firebase-admin. Only for setting the stage when the
 * game has no legitimate way to hand out that much (the cheapest Common archer costs 5,000 coins, a new player
 * starts with 2,000). The game must be reloaded afterwards so it reads the server's state.
 */
export async function setWallet(uid: string, w: { coins?: number; gems?: number; xp?: number; totalXp?: number }) {
  await db.doc(`economy/${uid}`).update(w);
}

/** Overwrite one chest slot on the server (a stand-in for winning one, or for time passing). */
export async function setChest(uid: string, slot: number, chest: { tier: string; startedAt: number; mult: number } | null) {
  const e = await serverEco(uid);
  const chests = [...e.eco.chests];
  chests[slot] = chest;
  await db.doc(`economy/${uid}`).update({ 'eco.chests': chests });
}

/** Reload the game and get back to a quiet HOME (the Free Rewards popup opens by itself when the hourly coins are ready). */
export async function reloadGame(page: Page) {
  await page.reload();
  await waitForScene(page, 'Menu');
  await settleHome(page);
}

/** Close the Free Rewards popup if it opens (it does so ~0.5 s after HOME appears, only when something is collectable). */
export async function settleHome(page: Page) {
  await page.waitForTimeout(1200);
  // The popup fades in and out, and a close pressed while it is moving can be lost: press again until it is gone.
  for (let i = 0; i < 8 && (await screenText(page)).includes('free rewards'); i++) {
    await page.waitForTimeout(500);
    await tapNamed(page, 'close').catch(() => {});
    await page.waitForTimeout(500);
  }
  expect((await screenText(page)).includes('free rewards'), 'the Free Rewards popup would not close').toBe(false);
}

/** The signed-in wallet in the local mirror (what the game's own save holds). */
export async function localWallet(page: Page, profile: string): Promise<{ coins: number; gems: number; xp: number; level: number }> {
  return page.evaluate((slot) => {
    const p = JSON.parse(localStorage.getItem(`stickarcher.profile.v1.${slot}`) ?? '{}');
    return { coins: p.coins, gems: p.gems, xp: p.xp, level: p.level };
  }, profile);
}

export const fmt = (n: number) => n.toLocaleString('en-US');

/** True when a Text with exactly this (case-insensitive) content is on screen. */
export async function hasExactText(page: Page, label: string) {
  return (await screenText(page)).includes(label.toLowerCase());
}

/**
 * Like `tap`, but the text must equal `label` (so "UNLOCK" does not also match "Unlock with coins"), and by default
 * the LAST match is used (the top-most one: a popup's button over the screen below it).
 */
export async function tapExact(page: Page, label: string, which: 'first' | 'last' = 'last', times = 1) {
  const ok = await page.evaluate(
    ({ label, which, times }) => {
      const want = label.toLowerCase();
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().trim() === want) hits.push({ o, parent });
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      const hit = which === 'first' ? hits[0] : hits[hits.length - 1];
      if (!hit) return false;
      const interactive = (o: any) => o.input && o.input.enabled;
      let target: any = interactive(hit.o) ? hit.o : null;
      let p = hit.parent;
      while (!target && p) {
        // Several controls can share a container (a strip of tabs): take the one nearest the label.
        const near = (p.list || []).filter(interactive).sort((a: any, b: any) => Math.hypot(a.x - hit.o.x, a.y - hit.o.y) - Math.hypot(b.x - hit.o.x, b.y - hit.o.y))[0];
        target = near ?? (interactive(p) ? p : null);
        p = p.parentContainer ?? null;
      }
      if (!target) return false;
      // `times` presses in the same tick: a double tap faster than any frame, before the popup can close.
      for (let i = 0; i < times; i++) {
        target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
        target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      }
      return true;
    },
    { label, which, times },
  );
  return ok;
}

export async function openTab(page: Page, scene: 'Archers' | 'Shop' | 'Goals' | 'Friends' | 'Menu') {
  // A tap during a scene restart (a popup closing) can be lost: press again until the scene is up.
  for (let i = 0; i < 6; i++) {
    await tapNamed(page, `tab:${scene}`);
    try {
      await waitForScene(page, scene, 5_000);
      break;
    } catch (e) {
      if (i === 5) throw e;
    }
  }
  await page.waitForTimeout(600);
}

/**
 * HOME → PLAY → tour picker → PLAY → matchmaking (a server bot takes the seat after 8-28 s) → the duel. Then, once the
 * duel has run for `lastMs`, the scene is told the match ended with `outcome` (a real match is 5 rounds of aiming;
 * the server's rule is only that it must have lasted >= 20 s since the ticket was issued). Waits for the Result screen.
 */
export async function playBotMatch(page: Page, outcome: 'win' | 'loss', lastMs = 22_000) {
  await tap(page, 'play');
  await waitForScene(page, 'Tours');
  await tap(page, 'play');
  await waitForScene(page, 'Game', 90_000);
  await page.waitForTimeout(lastMs);
  await finishGame(page, outcome);
}

export async function finishGame(page: Page, outcome: 'win' | 'loss') {
  await page.evaluate((won) => {
    const s = (window as any).__game.scene.getScene('Game');
    const seat = s.mySeat as 0 | 1;
    const sc: [number, number] = [0, 0];
    sc[seat] = won ? 5 : 1;
    sc[(1 - seat) as 0 | 1] = won ? 2 : 5;
    s.finishMatch({ won, draw: false, reason: 'score', seatScores: sc });
  }, outcome === 'win');
  await waitForScene(page, 'Result', 30_000);
  await page.waitForTimeout(3500); // the reward counters tick up
}

export { activeScenes, uidOf };

/**
 * Press the buy button of a shop tile: find the tile by its title text, then the LAST interactive object inside the
 * tile's container (the price button is added after the tile art). Returns false when it is not on screen.
 */
export async function tapTile(page: Page, title: string, times = 1): Promise<boolean> {
  return page.evaluate(
    ({ title, times }) => {
      const want = title.toLowerCase();
      let found: any = null;
      const walk = (o: any, parent: any) => {
        if (!found && o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().trim() === want) found = parent;
        if (o.list) o.list.forEach((c: any) => walk(c, o));
      };
      (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
      if (!found) return false;
      const inter: any[] = [];
      const collect = (o: any) => {
        if (o.input && o.input.enabled) inter.push(o);
        if (o.list) o.list.forEach(collect);
      };
      collect(found);
      const target = inter[inter.length - 1];
      if (!target) return false;
      for (let i = 0; i < times; i++) {
        target.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
        target.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
      }
      return true;
    },
    { title, times },
  );
}

/**
 * In a picker (wild card, card deal) every archer has a caption text and a button under it at the same x.
 * Press the button under the caption that starts with `caption` (e.g. "adventurer").
 */
export async function tapUnderCaption(page: Page, caption: string): Promise<boolean> {
  return page.evaluate((caption) => {
    const want = caption.toLowerCase();
    let hit: any = null;
    const walk = (o: any, parent: any) => {
      if (!hit && o.type === 'Text' && o.visible !== false && String(o.text).toLowerCase().startsWith(want)) hit = { o, parent };
      if (o.list) o.list.forEach((c: any) => walk(c, o));
    };
    (window as any).__game.scene.getScenes(true).forEach((s: any) => s.children.list.forEach((c: any) => walk(c, null)));
    if (!hit) return false;
    const cands = (hit.parent.list as any[]).filter((c) => c !== hit.o && Math.abs(c.x - hit.o.x) < 5 && c.y > hit.o.y && ((c.input && c.input.enabled) || (c.list && c.list.some((k: any) => k.input?.enabled))));
    const target = cands[0];
    if (!target) return false;
    const t = target.input?.enabled ? target : target.list.find((k: any) => k.input?.enabled);
    t.emit('pointerdown', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    t.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    return true;
  }, caption);
}

/**
 * Reload, then leave HOME and come back so it is drawn from the server's state (HOME is drawn once from the local save
 * on a cold start and does not redraw when the server's state arrives: see the test.fail in economyChestSpin.spec.ts).
 */
export async function reloadHome(page: Page) {
  await reloadGame(page);
  await page.waitForTimeout(2500); // let the server's state arrive
  await openTab(page, 'Archers');
  await openTab(page, 'Menu');
}
