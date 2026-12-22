import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { auth, db, uniq } from './harness';
import { activeScenes, expectText, screenText, tap, tapIcon, waitForScene } from '../e2e/helpers';
import { accountUid, befriendSeed, codeOf, player, socialDoc, tapExact } from './socialHelpers';

// Accounts (QA AC1, AC4, AC5, AC6) on the Auth emulator. The Google sign-in popup is the emulator's own
// "IDP login widget", driven like a user would (Playwright catches the popup window).

const noPageErrors = (...errs: string[][]) => errs.forEach((e) => expect(e.filter((m) => /pageerror/.test(m))).toEqual([]));

async function openSettings(page: Page) {
  await tapIcon(page, 'gear');
  await expectText(page, 'sign in with google').catch(() => undefined);
  await page.waitForTimeout(500);
}

/** Press SIGN IN WITH GOOGLE and finish the emulator's popup with this email (new account, or an existing one from the list). */
async function googleSignIn(page: Page, email: string) {
  const popup = page.waitForEvent('popup', { timeout: 30_000 });
  await tap(page, 'sign in with google');
  const w = await popup;
  await w.waitForLoadState('domcontentloaded');
  const existing = w.locator('.js-reuse-account', { hasText: email });
  await w.locator('#add-account-button, .js-reuse-account').first().waitFor({ timeout: 20_000 });
  if (await existing.count()) await existing.first().click();
  else {
    // The widget's script may not be wired yet when the button first shows: press again until the form is up.
    await expect
      .poll(async () => {
        if (await w.locator('#email-input').isVisible()) return true;
        await w.locator('#add-account-button').click({ timeout: 2_000 }).catch(() => undefined);
        return false;
      }, { timeout: 30_000, message: 'the emulator sign-in form never opened' })
      .toBe(true);
    await w.locator('#email-input').fill(email);
    await w.locator('#display-name-input').fill('E2E Tester').catch(() => undefined);
    await w.locator('#sign-in').click();
  }
  await w.waitForEvent('close', { timeout: 20_000 }).catch(() => undefined);
}

const accountState = (page: Page) => page.evaluate(async () => { const { account } = await import('/src/account/account.ts'); const s = account.state; return { status: s.status, uid: s.uid, email: s.email }; });

test('AC1 a fresh launch is a guest: Settings offers Google sign-in, shows the player id, no email', async ({ context }) => {
  test.setTimeout(120_000);
  const a = await player(context, 'ag');
  const st = await accountState(a.page);
  expect(st).toMatchObject({ status: 'guest', uid: a.uid, email: null });
  expect((await auth.getUser(a.uid)).providerData).toHaveLength(0); // anonymous in the Auth emulator
  await openSettings(a.page);
  await expectText(a.page, 'sign in with google');
  await expectText(a.page, 'delete');
  // "Use Delete account": a signed-in (even guest) player cannot just reset on the device (AC8).
  await expectText(a.page, 'use delete account');
  expect(await screenText(a.page)).not.toContain('saved on this device'); // that wording is for builds without accounts
  noPageErrors(a.errors);
});

test('AC4 link Google (emulator popup): email shown, same uid; SIGN OUT starts a fresh guest', async ({ context }) => {
  test.setTimeout(180_000);
  const a = await player(context, 'al');
  const email = `${uniq('al')}@example.com`;
  await openSettings(a.page);
  await googleSignIn(a.page, email);
  await expect.poll(() => accountState(a.page), { timeout: 30_000 }).toMatchObject({ status: 'google', uid: a.uid, email });
  const rec = await auth.getUser(a.uid);
  expect(rec.email).toBe(email);
  expect(rec.providerData.map((p) => p.providerId)).toContain('google.com');
  await expectText(a.page, 'sign out');
  await expectText(a.page, email.split('@')[0]!.slice(0, 6));

  await tap(a.page, 'sign out');
  await expectText(a.page, 'sign out?'); // the confirm popup
  await tapExact(a.page, 'sign out', 1).catch(() => tapExact(a.page, 'sign out', 0));
  await expect.poll(() => accountState(a.page), { timeout: 30_000 }).toMatchObject({ status: 'guest', email: null });
  const fresh = await accountState(a.page);
  expect(fresh.uid).not.toBe(a.uid);
  await expectText(a.page, 'sign in with google');
  // The Google account (and its server progress) is untouched by signing out.
  expect((await auth.getUser(a.uid)).email).toBe(email);
  noPageErrors(a.errors);
});

test('AC5 delete account: auth user, economy, social and the friend\'s list entry are gone; a fresh guest remains', async ({ context }) => {
  test.setTimeout(180_000);
  const a = await player(context, 'xa');
  const b = await player(context, 'xb');
  await befriendSeed(a, b);
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).friends ?? {})).toEqual([a.uid]);
  await openSettings(a.page);
  await tapExact(a.page, 'delete', 0); // the row's DELETE button
  await expectText(a.page, 'delete account?');
  await tapExact(a.page, 'delete', 1); // the confirm popup's red DELETE (drawn after the row's)
  await expect.poll(async () => (await accountState(a.page)).uid, { timeout: 45_000 }).not.toBe(a.uid);
  await expect(auth.getUser(a.uid)).rejects.toMatchObject({ code: 'auth/user-not-found' });
  // The client deletes its profile/economy docs itself; the server's account-deleted cleanup (social doc, friend links) follows.
  await expect.poll(async () => (await db.doc(`economy/${a.uid}`).get()).exists, { timeout: 30_000 }).toBe(false);
  expect((await db.doc(`profiles/${a.uid}`).get()).exists).toBe(false);
  await expect.poll(async () => (await db.doc(`social/${a.uid}`).get()).exists, { timeout: 45_000, message: 'social/{uid} survived Delete account' }).toBe(false);
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).friends ?? {}), { timeout: 20_000 }).toEqual([]);
  expect((await accountState(a.page)).status).toBe('guest');
  noPageErrors(a.errors);
  void codeOf;
});

test('AC6 the same Google account on a second device: the first device is kicked; PLAY HERE takes it back', async ({ browser }) => {
  test.setTimeout(240_000);
  const c1: BrowserContext = await browser.newContext();
  const c2: BrowserContext = await browser.newContext();
  const d1 = await player(c1, 'k1');
  const email = `${uniq('k')}@example.com`;
  await openSettings(d1.page);
  await googleSignIn(d1.page, email);
  await expect.poll(() => accountState(d1.page), { timeout: 30_000 }).toMatchObject({ status: 'google', uid: d1.uid });

  // Device 2: another install (own save slot), a fresh guest that signs into the same Google account.
  const d2 = await player(c2, 'k2');
  expect(d2.uid).not.toBe(d1.uid);
  await openSettings(d2.page);
  await googleSignIn(d2.page, email);
  // "ALREADY USED": keep the account's progress.
  await expectText(d2.page, 'already used');
  await tap(d2.page, "account's");
  await expect.poll(() => accountState(d2.page), { timeout: 30_000 }).toMatchObject({ status: 'google', uid: d1.uid });

  // Newest wins: device 1 is sent to the Kicked screen.
  await waitForScene(d1.page, 'Kicked', 45_000);
  await expectText(d1.page, 'playing on another device');
  expect(await activeScenes(d2.page)).not.toContain('Kicked');

  // PLAY HERE takes it back and kicks device 2.
  await tap(d1.page, 'play here');
  await waitForScene(d1.page, 'Menu', 30_000);
  await waitForScene(d2.page, 'Kicked', 45_000);
  noPageErrors(d1.errors, d2.errors);
});
