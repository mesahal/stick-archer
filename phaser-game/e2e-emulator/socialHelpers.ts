import { expect, type BrowserContext, type Page } from '@playwright/test';
import { db, newPlayer } from './harness';
import { activeScenes, expectText, screenText, tap, tapNamed, waitForScene } from '../e2e/helpers';

/**
 * Helpers for the friends / duel / account specs. Two players that must find each other on the local
 * hub (`?net=local`) share ONE browser context (a SharedWorker is per browser profile); each `?profile=` slot
 * is its own Firebase app, so two tabs of one context are still two different signed-in players.
 */
export interface Player {
  page: Page;
  errors: string[];
  profile: string;
  uid: string;
}

/** The uid the game's account facade is signed in as (the page's own module instance, not the IndexedDB). */
export async function accountUid(page: Page): Promise<string> {
  await expect
    .poll(() => page.evaluate(async () => (await import('/src/account/account.ts')).account.state.uid), { timeout: 45_000, message: 'never signed in' })
    .not.toBeNull();
  return page.evaluate(async () => (await import('/src/account/account.ts')).account.state.uid as string);
}

export async function player(context: BrowserContext, name: string, query = ''): Promise<Player> {
  const p = await newPlayer(context, name, query);
  return { ...p, uid: await accountUid(p.page) };
}

/** Press tab `i` of the Friends tab strip (the strip's panels sit at 2*i in its container, each followed by its label). */
async function pickTab(page: Page, i: number) {
  const ok = await page.evaluate((i) => {
    const scene = (window as any).__game.scene.getScene('Friends');
    const strip = scene.children.list.find((c: any) => c.list && c.list.some((t: any) => t.type === 'Text' && t.text === 'GIFTS') && c.list.some((t: any) => t.type === 'Text' && t.text === 'REQUESTS'));
    const panel = strip?.list[2 * i];
    if (!panel?.input?.enabled) return false;
    panel.emit('pointerup', { x: 0, y: 0 }, 0, 0, { stopPropagation() {} });
    return true;
  }, i);
  expect(ok, `tab ${i} is not pressable (already active?)`).toBe(true);
}

/** Open the FRIENDS screen (from wherever the player is) on the given tab. */
export async function openFriends(page: Page, tab: 'FRIENDS' | 'REQUESTS' | 'GIFTS' = 'FRIENDS') {
  if (!(await activeScenes(page)).includes('Friends')) {
    await tapNamed(page, 'tab:Friends');
    await waitForScene(page, 'Friends');
  }
  await expect.poll(async () => (await screenText(page)).some((t) => t === 'requests'), { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(500);
  const want = ['FRIENDS', 'REQUESTS', 'GIFTS'].indexOf(tab);
  const active = await page.evaluate(() => {
    const scene = (window as any).__game.scene.getScene('Friends');
    const strip = scene.children.list.find((c: any) => c.list && c.list.some((t: any) => t.type === 'Text' && t.text === 'GIFTS'));
    return [0, 1, 2].find((i) => !strip.list[2 * i].input?.enabled) ?? 0;
  });
  if (active !== want) await pickTab(page, want);
  await page.waitForTimeout(600);
}

/** The friend code the server gave this player (server doc `social/{uid}.code`). */
export async function codeOf(uid: string): Promise<string> {
  let code = '';
  await expect
    .poll(async () => {
      code = ((await db.doc(`social/${uid}`).get()).data()?.code as string) ?? '';
      return code;
    }, { timeout: 30_000, message: 'no social doc / code for ' + uid })
    .not.toBe('');
  return code;
}

export const socialDoc = async (uid: string) => ((await db.doc(`social/${uid}`).get()).data() ?? {}) as Record<string, any>;

/** REQUESTS tab → ADD BY CODE → type the code → SEND. */
export async function addByCode(page: Page, code: string) {
  // Every friends answer redraws the screen ~300 ms later (FriendsScene social.onChange), which would destroy a popup
  // opened in that window: let a redraw from the previous action finish first.
  await page.waitForTimeout(1200);
  await tap(page, 'add by code');
  const input = page.locator('input[placeholder="XXXX-XXXX"]');
  await input.waitFor({ timeout: 10_000 });
  await input.fill(code);
  await input.press('Enter');
}

export const sceneNow = async (page: Page) => (await activeScenes(page)).filter((s) => s !== 'UI');

/** Make A and B friends through the real UI (A adds B by code, B accepts). */
export async function befriendViaUi(a: Player, b: Player) {
  await openFriends(a.page, 'REQUESTS');
  await addByCode(a.page, await codeOf(b.uid));
  await expectText(a.page, 'request sent');
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).requestsIn ?? {}), { timeout: 20_000 }).toContain(a.uid);
  await openFriends(b.page, 'REQUESTS');
  await expectText(b.page, 'accept');
  await tap(b.page, 'accept');
  await expect.poll(async () => Object.keys((await socialDoc(a.uid)).friends ?? {}), { timeout: 20_000 }).toContain(b.uid);
}

/** Press the button whose text is exactly `label` (case-insensitive): "GIFT" must not hit the "GIFTS" tab. */
export async function tapExact(page: Page, label: string, nth = 0) {
  const ok = await page.evaluate(
    ({ label, nth }) => {
      const hits: any[] = [];
      const walk = (o: any, parent: any) => {
        if (o.type === 'Text' && o.visible !== false && String(o.text).trim().toLowerCase() === label) hits.push({ o, parent });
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
    { label: label.toLowerCase(), nth },
  );
  expect(ok, `no pressable exact "${label}" on screen`).toBe(true);
}

/** Skip the request dance: write the friendship into both social docs (the docs the server itself writes). */
export async function befriendSeed(a: Player, b: Player) {
  const since = Date.now();
  await codeOf(a.uid);
  await codeOf(b.uid);
  await db.doc(`social/${a.uid}`).set({ friends: { [b.uid]: { since } } }, { merge: true });
  await db.doc(`social/${b.uid}`).set({ friends: { [a.uid]: { since } } }, { merge: true });
}

export const ecoDoc = async (uid: string) => ((await db.doc(`economy/${uid}`).get()).data() ?? {}) as Record<string, any>;

/** The game's own social client, in the page (module instance shared with the running game). */
export const socialCall = <T>(page: Page, fn: string, ...args: unknown[]): Promise<T> =>
  page.evaluate(async ({ fn, args }) => (await (await import('/src/social/index.ts')).social as any)[fn](...args), { fn, args }) as Promise<T>;

/**
 * Remember every text a scene draws from now on (a toast lives ~1.7 s and a scene restart can wipe it, so polling the
 * screen can miss it). `seenText(page)` returns them lower-cased.
 */
export async function recordTexts(page: Page, sceneKey: string) {
  await page.evaluate((key) => {
    const w = window as any;
    w.__seen = w.__seen ?? [];
    const add = w.__game.scene.getScene(key).add;
    if (add.__wrapped) return;
    const orig = add.text.bind(add);
    add.text = (...args: any[]) => {
      w.__seen.push(String(args[2]).toLowerCase());
      return orig(...args);
    };
    add.__wrapped = true;
  }, sceneKey);
}
export const seenText = (page: Page) => page.evaluate(() => ((window as any).__seen ?? []) as string[]);
