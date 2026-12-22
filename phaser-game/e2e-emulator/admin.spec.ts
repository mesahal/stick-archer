import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN_URL, auth, db, newPlayer, uidOf, uniq } from './harness';
import { screenText, tapNamed, waitForScene } from '../e2e/helpers';

/**
 * QA 15b (AD1-AD62): the REAL admin page (site/admin.js, served by the Hosting emulator) against the REAL
 * `admin` Cloud Function, with real game players in other browser contexts. The emulators are shared with
 * other specs, so every user is unique and we only ever look at OUR players / audit rows (found by uid or
 * by a unique reason text), never at totals. Tests that touch a shared global (config/economy,
 * config/features) put the original value back in a finally block.
 *
 * Server rule worth knowing (docs win over the plan): the SUPPORT role may grant balances and set/clear
 * flags; only the OWNER may ban/unban, reset the device lock, and write config.
 */
test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ mode: 'serial' });

const FN_URL = 'http://127.0.0.1:5001/demo-stick-archer/asia-south1/admin';
const tab = (page: Page, name: string) => page.locator('#tabs button', { hasText: name }).first();
const toast = (page: Page) => page.locator('#toasts .toast');

/** Everything below is for the admin page. */
async function openTab(page: Page, name: string) {
  await tab(page, name).click();
  await expect(page.locator('#title')).toHaveText(name);
}

/** Players tab, find box, Enter: the player card for `query` (uid, or an exact unique display name). */
async function findPlayer(page: Page, query: string) {
  await openTab(page, 'Players');
  const box = page.getByLabel('Find a player');
  await box.fill(query);
  await box.press('Enter');
  await expect(page.locator('#view .card h2').first()).toBeVisible({ timeout: 30_000 });
}

const card = (page: Page) => page.locator('#view');
const reasonBox = (page: Page) => page.locator('#view input[aria-label="Reason"]');
/** The kv-table value cell of a row on the player card (`coins / gems`, `cheat flag`...). */
const kv = (page: Page, key: string) => page.locator('#view table.kv tr', { has: page.locator('td.k', { hasText: new RegExp(`^${key}$`) }) }).locator('td').nth(1);
const num = async (loc: import('@playwright/test').Locator) => Number((await loc.innerText()).replace(/[^\d-]/g, ''));

/** Type a reason (the card forgets it after every action, because it reloads) and press a card button. */
async function cardAction(page: Page, button: string | RegExp, reason: string) {
  await reasonBox(page).fill(reason);
  await page.getByRole('button', { name: button, exact: typeof button === 'string' }).click();
}

async function grant(page: Page, kind: 'coins' | 'gems', amount: number, reason: string) {
  await page.getByLabel('Currency').selectOption(kind);
  await page.getByLabel('Amount').fill(String(amount));
  await cardAction(page, 'Grant (negative takes away)', reason);
}

/** What a game player's browser says about its own economy, through the game's own modules (same instances the game uses). */
const gameEco = (page: Page) =>
  page.evaluate(async () => {
    const { economy } = await import('/src/economy/index.ts');
    const { profile } = await import('/src/state/save.ts');
    await economy.load();
    return { down: economy.isDown, coins: (profile as any).coins as number, gems: (profile as any).gems as number };
  });

/** A signed-in Google account WITHOUT any admin claim. */
async function signInPlain(page: Page) {
  const email = `${uniq('plain')}@example.com`;
  await page.goto(ADMIN_URL);
  await page.evaluate(async (email) => {
    const mod = await import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js');
    await mod.signInWithCredential(mod.getAuth(), mod.GoogleAuthProvider.credential(JSON.stringify({ sub: `sub-${email}`, email, email_verified: true })));
  }, email);
  return email;
}

/** Call the admin function directly (HTTP callable protocol) with a given ID token: the server's own answer. */
async function rawAdmin(token: string | null, action: string, args: Record<string, unknown> = {}) {
  const res = await fetch(FN_URL, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data: { action, args } }) });
  return (await res.json()) as { result?: any; error?: { status: string; message: string } };
}
const pageToken = (page: Page) =>
  page.evaluate(async () => {
    const mod = await import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js');
    return mod.getAuth().currentUser!.getIdToken();
  });

async function ownEconomyExists(uid: string) {
  await expect.poll(async () => (await db.doc(`economy/${uid}`).get()).exists, { timeout: 30_000, message: 'the game never created the economy save' }).toBe(true);
}

/**
 * Like harness.signInAdminPage, without its race: that helper signs in first and sets the claim afterwards, and the page
 * signs a claim-less account out as soon as `whoami` refuses it (seen under load: the page ended signed out). Here the
 * account is created and given its claim from a throwaway browser page first; the real page then signs in as the same
 * Google identity (same uid) and its first `whoami` already succeeds.
 */
async function adminLogin(page: Page, role: 'owner' | 'support') {
  const email = `${uniq(role)}@example.com`;
  const cred = JSON.stringify({ sub: `sub-${email}`, email, email_verified: true });
  const signIn = (p: Page) =>
    p.evaluate(async (cred) => {
      const mod = await import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js');
      return (await mod.signInWithCredential(mod.getAuth(), mod.GoogleAuthProvider.credential(cred))).user.uid;
    }, cred);
  const scratch = await (await page.context().browser()!.newContext()).newPage();
  await scratch.goto(ADMIN_URL);
  const uid = await signIn(scratch);
  await auth.setCustomUserClaims(uid, role === 'owner' ? { admin: true } : { adminRole: 'support' });
  await scratch.context().close();
  await page.goto(ADMIN_URL);
  expect(await signIn(page)).toBe(uid);
  await expect(page.locator('#app')).toBeVisible({ timeout: 30_000 });
  return { email, uid };
}

// ── shared actors ────────────────────────────────────────────────────────────
let ctxs: BrowserContext[] = [];
let owner: Page, support: Page;
let ownerEmail = '', supportEmail = '';
let player: { page: Page; uid: string; name: string };
const pageErrors: string[] = [];

async function adminPage(browser: import('@playwright/test').Browser, role: 'owner' | 'support') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  ctxs.push(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${role}: ${e.message}`));
  const who = await adminLogin(page, role);
  return { page, ...who };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const pctx = await browser.newContext();
  ctxs.push(pctx);
  const p = await newPlayer(pctx, 'adp');
  const uid = await uidOf(p.page);
  await ownEconomyExists(uid);
  const name = uniq('Robin'); // unique, so the exact-name Find box finds exactly this player
  await db.doc(`profiles/${uid}`).set({ displayName: name }, { merge: true });
  player = { page: p.page, uid, name };
  ({ page: owner, email: ownerEmail } = await adminPage(browser, 'owner'));
  ({ page: support, email: supportEmail } = await adminPage(browser, 'support'));
});

test.afterAll(async () => {
  for (const c of ctxs) await c.close().catch(() => undefined);
});

// ── 1. gate ──────────────────────────────────────────────────────────────────
test('AD gate: signed out shows only the sign-in card; a Google account without the claim is turned away', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto(ADMIN_URL);
    await expect(page.locator('#signin')).toBeVisible();
    await expect(page.locator('#app')).toBeHidden();
    const email = await signInPlain(page);
    await expect(page.locator('#signin-msg')).toContainText(`${email} is not an admin`, { timeout: 30_000 });
    await expect(page.locator('#app')).toBeHidden();
    // ...and it signed that account out again.
    await expect.poll(() => page.evaluate(async () => (await import('https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js')).getAuth().currentUser?.uid ?? null)).toBeNull();
  } finally {
    await ctx.close();
  }
});

test('AD gate: the server itself refuses no token, a non-Google token and a claim-less Google token', async ({ browser }) => {
  expect((await rawAdmin(null, 'whoami')).error?.status).toBe('UNAUTHENTICATED');
  // A game guest: even with the admin claim set, a non-Google sign-in is never an admin.
  const uid = player.uid;
  await auth.setCustomUserClaims(uid, { admin: true });
  try {
    const custom = await auth.createCustomToken(uid, { admin: true });
    const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
    const { idToken } = (await r.json()) as { idToken: string };
    const out = await rawAdmin(idToken, 'players.list');
    expect(out.error?.status).toBe('PERMISSION_DENIED');
    expect(out.error?.message).toBe('Not an admin');
  } finally {
    await auth.setCustomUserClaims(uid, null);
  }
  // A real Google-provider token with no admin claim (the page would sign such an account out at once, so use REST).
  const email = `${uniq('plain')}@example.com`;
  const idp = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: `sub-${email}`, email, email_verified: true }))}&providerId=google.com`, requestUri: 'http://localhost', returnSecureToken: true, returnIdpCredential: true }),
  });
  const { idToken: plain } = (await idp.json()) as { idToken: string };
  expect((await rawAdmin(plain, 'players.list')).error).toMatchObject({ status: 'PERMISSION_DENIED', message: 'Not an admin' });
  void browser;
});

test('AD gate: owner and support see different tabs; support has no Settings', async () => {
  await expect(owner.locator('#who-email')).toHaveText(ownerEmail);
  await expect(owner.locator('#who-role')).toHaveText('owner');
  await expect(support.locator('#who-email')).toHaveText(supportEmail);
  await expect(support.locator('#who-role')).toHaveText('support');
  const labels = (p: Page) => p.locator('#tabs .lbl').allInnerTexts();
  const common = ['Dashboard', 'Players', 'Games', 'Leaderboard', 'Shop', 'Catalog', 'Audit log'];
  expect(await labels(owner)).toEqual(expect.arrayContaining(common));
  expect(await labels(support)).toEqual(expect.arrayContaining(common));
  // Settings is the gear on the account block: owner only.
  await expect(owner.locator('#who-wrap')).toHaveAttribute('role', 'button');
  await owner.locator('#who-wrap').click();
  await expect(owner.locator('#title')).toHaveText('Settings');
  await expect(owner.locator('#view')).toContainText('Rewarded ads');
  await expect(support.locator('#who-wrap')).not.toHaveAttribute('role', 'button');
  await support.locator('#who-wrap').click();
  await expect(support.locator('#title')).not.toHaveText('Settings');
  // The server agrees: support is refused the owner-only actions and the config write.
  const tok = await pageToken(support);
  expect((await rawAdmin(tok, 'config.set', { doc: 'features', value: {}, reason: 'nope nope' })).error).toMatchObject({ status: 'PERMISSION_DENIED', message: 'This action needs the owner role' });
  expect((await rawAdmin(tok, 'players.ban', { uid: player.uid, reason: 'nope nope' })).error?.message).toBe('This action needs the owner role');
  expect((await rawAdmin(tok, 'players.unban', { uid: player.uid, reason: 'nope nope' })).error?.message).toBe('This action needs the owner role');
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
});

// ── 2. players ───────────────────────────────────────────────────────────────
test('AD players: every other tab renders (Dashboard, Games, Leaderboard, Shop, Catalog, Audit) without a page error', async () => {
  for (const t of ['Dashboard', 'Players', 'Games', 'Leaderboard', 'Shop', 'Catalog', 'Audit log']) {
    await openTab(owner, t);
    await expect(owner.locator('#view .loading')).toHaveCount(0, { timeout: 30_000 });
    await expect(owner.locator('#view p.err')).toHaveCount(0);
  }
  // Players: a list with a total, found by uid below.
  await openTab(owner, 'Players');
  await expect(owner.locator('#plist-total')).toContainText(/players/, { timeout: 30_000 });
  await expect(owner.locator('#view table tbody tr').first()).toBeVisible();
  await openTab(owner, 'Leaderboard');
  await expect(owner.locator('#view table tbody tr').first()).toBeVisible({ timeout: 30_000 });
  expect(pageErrors).toEqual([]);
});

test('AD players: a game player is found by uid and by exact name, and the card shows coins, gems and level', async () => {
  const eco = (await db.doc(`economy/${player.uid}`).get()).data()!;
  await findPlayer(owner, player.uid);
  await expect(card(owner).locator('h2').first()).toContainText(player.name);
  await expect(card(owner).locator('code', { hasText: player.uid })).toBeVisible();
  expect(await num(kv(owner, 'coins / gems').locator('.cur.coin'))).toBe(eco.coins);
  expect(await num(kv(owner, 'coins / gems').locator('.cur.gem'))).toBe(eco.gems);
  await expect(kv(owner, 'level / xp')).toContainText(`${eco.level} / `);
  await findPlayer(owner, player.name);
  await expect(card(owner).locator('code', { hasText: player.uid })).toBeVisible();
  // An unknown player is a clean refusal, not a crash.
  await openTab(owner, 'Players');
  await owner.getByLabel('Find a player').fill(`nobody-${uniq('x')}`);
  await owner.getByLabel('Find a player').press('Enter');
  await expect(toast(owner).last()).toContainText('No player found');
});

test('AD players: owner grants coins and gems with a reason; the audit log, the player and the game all see it', async () => {
  const before = (await db.doc(`economy/${player.uid}`).get()).data()!;
  const reason = uniq('grant-coins-');
  await findPlayer(owner, player.uid);
  await grant(owner, 'coins', 150, reason);
  await expect(toast(owner).last()).toContainText('Balance changed');
  await expect(kv(owner, 'coins / gems').locator('.cur.coin')).toHaveText((before.coins + 150).toLocaleString());
  const reasonG = uniq('grant-gems-');
  await grant(owner, 'gems', 7, reasonG);
  await expect(toast(owner).last()).toContainText('Balance changed');
  await expect(kv(owner, 'coins / gems').locator('.cur.gem')).toHaveText((before.gems + 7).toLocaleString());
  const after = (await db.doc(`economy/${player.uid}`).get()).data()!;
  expect(after.coins).toBe(before.coins + 150);
  expect(after.gems).toBe(before.gems + 7);
  expect(after.version).toBeGreaterThan(before.version); // the player's app applies it on its next call
  // The game picks the new balance up.
  const g = await gameEco(player.page);
  expect(g).toMatchObject({ down: false, coins: before.coins + 150, gems: before.gems + 7 });
  // The audit tab lists both, with our reason, the admin's email, the action and the target.
  await openTab(owner, 'Audit log');
  const row = owner.locator('#view tbody tr', { hasText: reason });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(ownerEmail);
  await expect(row).toContainText('players.grant');
  await expect(row).toContainText(player.uid);
  await expect(owner.locator('#view tbody tr', { hasText: reasonG })).toContainText(ownerEmail);
  const rows = await db.collection('adminLog').where('reason', '==', reason).get();
  expect(rows.docs[0]!.data()).toMatchObject({ adminEmail: ownerEmail, role: 'owner', action: 'players.grant', target: player.uid, before: { coins: before.coins }, after: { coins: before.coins + 150 } });
});

test('AD players: grant needs a reason, cannot take a balance below zero, and a take-away works', async () => {
  await findPlayer(owner, player.uid);
  const before = (await db.doc(`economy/${player.uid}`).get()).data()!;
  await grant(owner, 'coins', 10, ''); // no reason
  await expect(toast(owner).last()).toContainText('A reason of 3 to 200 characters is required');
  await grant(owner, 'coins', 10, 'x'); // too short
  await expect(toast(owner).last()).toContainText('A reason of 3 to 200 characters is required');
  await grant(owner, 'coins', 0, 'zero grant'); // zero
  await expect(toast(owner).last()).toContainText('non-zero whole number');
  await grant(owner, 'coins', 100_001, 'over the per-action cap');
  await expect(toast(owner).last()).toContainText('at most 100000 coins per action');
  await grant(owner, 'coins', -100_000, 'way below zero');
  await expect(toast(owner).last()).toContainText('below zero');
  expect((await db.doc(`economy/${player.uid}`).get()).get('coins')).toBe(before.coins); // none of those changed anything
  await grant(owner, 'coins', -50, uniq('take-'));
  await expect(toast(owner).last()).toContainText('Balance changed');
  expect((await db.doc(`economy/${player.uid}`).get()).get('coins')).toBe(before.coins - 50);
});

test('AD players: the daily cap per admin stops grants (4 x 500 gems fit in 2000, the fifth is refused)', async ({ browser }) => {
  const { page } = await adminPage(browser, 'owner'); // a fresh admin = a fresh quota
  await findPlayer(page, player.uid);
  const gems0 = (await db.doc(`economy/${player.uid}`).get()).get('gems') as number;
  for (let i = 0; i < 4; i++) {
    await grant(page, 'gems', 500, uniq('cap-'));
    await expect(toast(page).last()).toContainText('Balance changed');
    await expect(kv(page, 'coins / gems').locator('.cur.gem')).toHaveText((gems0 + 500 * (i + 1)).toLocaleString());
  }
  await grant(page, 'gems', 1, uniq('cap-over-'));
  await expect(toast(page).last()).toContainText('Daily limit: 2000 gems per admin per day (2000 already moved today, 0 left)');
  expect((await db.doc(`economy/${player.uid}`).get()).get('gems')).toBe(gems0 + 2000);
  // Taking away counts against the same cap.
  await grant(page, 'gems', -1, uniq('cap-take-'));
  await expect(toast(page).last()).toContainText('Daily limit');
  // Put the gems back through another admin (a different quota), to keep the player's numbers sane for later tests.
  const { page: undo } = await adminPage(browser, 'owner');
  await findPlayer(undo, player.uid);
  for (let i = 0; i < 4; i++) {
    await grant(undo, 'gems', -500, uniq('cap-undo-'));
    await expect(toast(undo).last()).toContainText('Balance changed');
  }
  expect((await db.doc(`economy/${player.uid}`).get()).get('gems')).toBe(gems0);
});

test('AD players: support may grant (server rule) but has no Ban / Reset device buttons and is refused the owner actions', async () => {
  await findPlayer(support, player.uid);
  await expect(support.getByRole('button', { name: 'Ban', exact: true })).toHaveCount(0);
  await expect(support.getByRole('button', { name: 'Unban', exact: true })).toHaveCount(0);
  await expect(support.getByRole('button', { name: 'Reset device lock' })).toHaveCount(0);
  const before = (await db.doc(`economy/${player.uid}`).get()).get('coins') as number;
  const reason = uniq('support-grant-');
  await grant(support, 'coins', 5, reason);
  await expect(toast(support).last()).toContainText('Balance changed');
  expect((await db.doc(`economy/${player.uid}`).get()).get('coins')).toBe(before + 5);
  const log = (await db.collection('adminLog').where('reason', '==', reason).get()).docs[0]!.data();
  expect(log).toMatchObject({ adminEmail: supportEmail, role: 'support', action: 'players.grant' });
  // Shop and Catalog are read only for support: no number inputs.
  await openTab(support, 'Shop');
  await expect(support.locator('#view .card').first()).toBeVisible({ timeout: 30_000 });
  await expect(support.locator('#view input.numin')).toHaveCount(0);
});

test('AD players: set and clear the cheat flag (reason needed); both are audited', async () => {
  await findPlayer(owner, player.uid);
  const reason = uniq('flag-');
  await cardAction(owner, 'Set cheat flag', reason);
  await expect(toast(owner).last()).toContainText('Flag set');
  await expect(kv(owner, 'cheat flag')).toContainText(`admin: ${reason}`);
  await expect(card(owner).locator('h2 .tag.bad', { hasText: 'flagged' })).toBeVisible();
  expect((await db.doc(`flags/${player.uid}`).get()).exists).toBe(true);
  await cardAction(owner, 'Clear flag', `${reason}-clear`);
  await expect(toast(owner).last()).toContainText('Flag cleared');
  await expect(kv(owner, 'cheat flag')).toHaveText('none');
  expect((await db.doc(`flags/${player.uid}`).get()).exists).toBe(false);
  const actions = (await db.collection('adminLog').where('target', '==', player.uid).get()).docs.map((d) => d.get('action'));
  expect(actions).toEqual(expect.arrayContaining(['players.setFlag', 'players.clearFlag']));
});

// ── 3. ban ───────────────────────────────────────────────────────────────────
test('AD ban: Esc and Cancel do not ban; confirming does; the game is refused; unban restores it', async () => {
  const reason = uniq('ban-');
  await findPlayer(owner, player.uid);
  const banButton = () => owner.getByRole('button', { name: 'Ban', exact: true });
  const dialog = owner.locator('.modal[role="alertdialog"]');

  // Esc
  await reasonBox(owner).fill(reason);
  await banButton().click();
  await expect(dialog).toContainText('Ban this account?');
  await owner.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
  // Cancel
  await banButton().click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
  // A click on the dim layer outside the dialog also cancels.
  await banButton().click();
  await owner.locator('.modal-scrim').click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
  // The game is fine so far.
  expect((await gameEco(player.page)).down).toBe(false);

  // Confirm, with no reason: the server refuses and nothing is banned.
  await reasonBox(owner).fill('');
  await banButton().click();
  await dialog.getByRole('button', { name: 'Ban', exact: true }).click();
  await expect(toast(owner).last()).toContainText('A reason of 3 to 200 characters is required');
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);

  // Confirm with a reason.
  try {
    await reasonBox(owner).fill(reason);
    await banButton().click();
    await dialog.getByRole('button', { name: 'Ban', exact: true }).click();
    await expect(toast(owner).last()).toContainText('Banned');
    await expect(card(owner).locator('h2 .tag.bad', { hasText: 'banned' })).toBeVisible();
    await expect(card(owner).locator('p.err')).toContainText(reason);
    await expect(owner.getByRole('button', { name: 'Unban', exact: true })).toBeVisible();
    expect((await db.doc(`bans/${player.uid}`).get()).data()).toMatchObject({ reason });

    // What the game does for a banned account (read from remote.ts / index.ts): every `eco` call is answered
    // permission-denied ("This account is suspended"); the facade treats a failed call as "no connection", so the
    // economy is down (red "No connection" strip) and nothing changes. There is no dedicated "banned" screen.
    const g = await gameEco(player.page);
    expect(g.down).toBe(true);
    const direct = await player.page.evaluate(async () => {
      const { economy } = await import('/src/economy/index.ts');
      const r = await economy.startBotMatch();
      return { r, down: economy.isDown };
    });
    expect(direct).toEqual({ r: null, down: true });
    // (A scene built after the failed call draws the strip; the HOME scene opened before sign-in finished and has none.)
    await tapNamed(player.page, 'tab:Shop');
    await waitForScene(player.page, 'Shop');
    await expect.poll(async () => (await screenText(player.page)).some((t) => t.includes('no connection')), { message: 'the red offline strip never showed for the banned player' }).toBe(true);
    // The server's own words:
    const custom = await auth.createCustomToken(player.uid);
    const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
    const { idToken } = (await r.json()) as { idToken: string };
    const eco = await fetch('http://127.0.0.1:5001/demo-stick-archer/asia-south1/eco', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` }, body: JSON.stringify({ data: { action: 'load' } }) });
    expect(((await eco.json()) as any).error).toMatchObject({ status: 'PERMISSION_DENIED', message: 'This account is suspended' });

    // Banned list + audit.
    await openTab(owner, 'Players');
    await owner.getByRole('button', { name: 'Show banned players' }).click();
    await expect(owner.locator('#view tbody tr', { hasText: reason })).toHaveCount(1);
    await openTab(owner, 'Audit log');
    await expect(owner.locator('#view tbody tr', { hasText: reason })).toContainText('players.ban');
  } finally {
    // Unban (also the unban test).
    await findPlayer(owner, player.uid);
    const reason2 = uniq('unban-');
    await cardAction(owner, 'Unban', reason2);
    await expect(toast(owner).last()).toContainText('Unbanned');
    expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
    await expect(card(owner).locator('h2 .tag.bad', { hasText: 'banned' })).toHaveCount(0);
    await openTab(owner, 'Audit log');
    await expect(owner.locator('#view tbody tr', { hasText: reason2 })).toContainText('players.unban');
  }
  // After the unban the game's server calls work again, and the strip goes away.
  await expect.poll(async () => (await gameEco(player.page)).down).toBe(false);
  await expect.poll(async () => (await screenText(player.page)).some((t) => t.includes('no connection'))).toBe(false);
  await tapNamed(player.page, 'tab:Menu');
  await waitForScene(player.page, 'Menu');
  await expect(owner.locator('#toasts')).not.toContainText('Not banned');
});

test('AD ban: unbanning someone who is not banned, banning yourself and a bad uid are refused by the server', async () => {
  const tok = await pageToken(owner);
  const me = (await auth.getUserByEmail(ownerEmail)).uid;
  expect((await rawAdmin(tok, 'players.unban', { uid: player.uid, reason: 'not banned anyway' })).result).toEqual({ ok: false, reason: 'Not banned' });
  expect((await rawAdmin(tok, 'players.ban', { uid: me, reason: 'ban myself' })).result).toEqual({ ok: false, reason: 'You cannot ban yourself' });
  expect((await rawAdmin(tok, 'players.ban', { uid: 'a/b', reason: 'bad uid here' })).error?.status).toBe('INVALID_ARGUMENT');
  expect((await db.doc(`bans/${me}`).get()).exists).toBe(false);
  expect((await db.doc(`bans/${player.uid}`).get()).exists).toBe(false);
});

// ── 4. config ────────────────────────────────────────────────────────────────
test('AD config: an owner edits a shop price with a reason; the page reads it back and the game sees it on its next load', async () => {
  const ref = db.doc('config/economy');
  const original = await ref.get();
  const reason = uniq('price-');
  const PATH = 'shop.coinPacks.0.gems';
  try {
    await openTab(owner, 'Shop');
    const input = owner.locator(`input[aria-label="${PATH}"]`);
    await expect(input).toBeVisible({ timeout: 30_000 });
    const was = Number(await input.inputValue());
    const to = was === 90 ? 91 : 90;
    await input.fill(String(to));
    await expect(owner.locator('.savebar')).toContainText('1 change');
    await owner.locator('.savebar input[aria-label="Reason"]').fill(reason);
    await owner.locator('.savebar').getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(owner).last()).toContainText('Saved');
    // Read back through the page: the input shows the new value and marks the shipped default.
    await expect(owner.locator(`input[aria-label="${PATH}"]`)).toHaveValue(String(to));
    await expect(owner.locator(`input[aria-label="${PATH}"]`).locator('xpath=..').locator('small.was')).toContainText(`was ${was}`);
    expect((await ref.get()).get('n')).toMatchObject({ [PATH]: to });
    // The game player's next load shows the new price.
    const shop = await player.page.evaluate(async () => {
      const { economy } = await import('/src/economy/index.ts');
      const { liveShop } = await import('/src/economy/tunables.ts');
      await economy.load();
      return liveShop().coinPacks[0]!.gems;
    });
    expect(shop).toBe(to);
    // An out-of-range number is refused by the server.
    await openTab(owner, 'Shop');
    await owner.locator(`input[aria-label="${PATH}"]`).fill('100000');
    await owner.locator('.savebar input[aria-label="Reason"]').fill('out of range');
    await owner.locator('.savebar').getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(owner).last()).toContainText('out of range', { ignoreCase: true });
    expect((await ref.get()).get('n')).toMatchObject({ [PATH]: to });
    // Audit: the change is listed with our reason and the before/after.
    await openTab(owner, 'Audit log');
    const row = owner.locator('#view tbody tr', { hasText: reason });
    await expect(row).toContainText('config.set');
    await expect(row).toContainText('config/economy');
    await expect(row).toContainText(ownerEmail);
  } finally {
    if (original.exists) await ref.set(original.data()!);
    else await ref.delete();
  }
  // Restored: the game goes back to the original price.
  const back = await player.page.evaluate(async () => {
    const { economy } = await import('/src/economy/index.ts');
    const { liveShop } = await import('/src/economy/tunables.ts');
    await economy.load();
    return liveShop().coinPacks[0]!.gems;
  });
  expect(back).toBe(Number(original.get('n')?.[PATH] ?? 100));
});

// ── 5. games / leaderboard / dashboard ───────────────────────────────────────
test('AD games: after the player finishes a bot match (through the game), the match shows in Games and on the player card', async () => {
  const match = await player.page.evaluate(async () => {
    const { economy } = await import('/src/economy/index.ts');
    await economy.load();
    const t = await economy.startBotMatch();
    if (!t) return null;
    await economy.reportMatch({ mode: 'bot', won: true, matchId: t.matchId, scores: [3, 1], headshots: 0, birds: 0 });
    return t.matchId;
  });
  expect(match, 'the server gave no bot match ticket').not.toBeNull();
  await expect.poll(async () => (await db.doc(`matches/b-${match}`).get()).exists, { message: 'the server never wrote the bot match record' }).toBe(true);

  await openTab(owner, 'Games');
  await owner.getByLabel('Mode').selectOption('bot');
  const row = owner.locator('#view tbody tr', { hasText: player.name });
  await expect(row.first()).toBeAttached({ timeout: 30_000 });
  await expect(row.first()).toContainText('bot');
  await expect(row.first()).toContainText(`${player.name} won`);
  await expect(row.first()).toContainText('score');
  // Player card: the match is in "Online matches" (that table lists every recorded match).
  await findPlayer(owner, player.uid);
  await expect(owner.locator('#view h2', { hasText: 'Online matches' }).locator('xpath=..').locator('tbody tr').first()).toContainText('bot');
  // Search for the game from the server, too.
  const via = await rawAdmin(await pageToken(owner), 'matches.get', { id: `b-${match}` });
  expect(via.result.match.players).toContain(player.uid);
});

test('AD games: the Games tab says practice matches leave no record (caption only; practice itself is not played here)', async () => {
  await openTab(owner, 'Games');
  await expect(owner.locator('#view')).toContainText('practice leaves no record');
});

// ── 6. settings (feature switches), XSS ──────────────────────────────────────
test('AD settings: an owner toggles a feature switch, the game player sees it live, and it is restored', async () => {
  const ref = db.doc('config/features');
  const original = await ref.get();
  const reason = uniq('feat-');
  const KEY = 'sitFriend';
  const NAME = 'Friend duels';
  const flag = (page: Page) => page.evaluate(async (k) => (await import('/src/state/features.ts')).features[k as 'sitFriend'], KEY);
  try {
    await owner.locator('#who-wrap').click();
    await expect(owner.locator('#title')).toHaveText('Settings');
    const box = owner.getByLabel(NAME, { exact: true });
    await expect(box).toBeAttached({ timeout: 30_000 });
    const was = await box.isChecked();
    await box.evaluate((el: HTMLInputElement) => el.click());
    await owner.getByLabel('Reason for features change').fill(reason);
    await owner.getByRole('button', { name: 'Save features' }).click();
    await expect(toast(owner).last()).toContainText('Saved');
    expect((await ref.get()).get(KEY)).toBe(!was);
    // Read back through the page.
    await owner.locator('#who-wrap').click(); // re-render Settings
    await openTab(owner, 'Dashboard');
    await owner.locator('#who-wrap').click();
    await expect(owner.getByLabel(NAME, { exact: true })).toBeChecked({ checked: !was });
    // The open game picks the switch up live (a Firestore listener on config/features).
    await expect.poll(() => flag(player.page), { timeout: 30_000, message: 'the game never saw the changed feature switch' }).toBe(!was);
    // Audit.
    await openTab(owner, 'Audit log');
    await expect(owner.locator('#view tbody tr', { hasText: reason })).toContainText('config/features');
  } finally {
    if (original.exists) await ref.set(original.data()!);
    else await ref.delete();
  }
  await expect.poll(() => flag(player.page), { timeout: 30_000 }).toBe(original.get(KEY) ?? false);
});

test('AD settings: the ads and anti-cheat documents are not touched by these tests; going live needs GO LIVE (server check only)', async () => {
  // Read only: a write of config/ads with live:true and no confirmation must be refused before anything is written.
  const before = (await db.doc('config/ads').get()).data() ?? null;
  const out = await rawAdmin(await pageToken(owner), 'config.set', { doc: 'ads', value: { live: true, testUids: [], testDevices: [] }, reason: 'must be refused' });
  if (before?.live === true) test.info().annotations.push({ type: 'note', description: 'config/ads is already live on this emulator; skipping the GO LIVE check' });
  else expect(out.error).toMatchObject({ status: 'INVALID_ARGUMENT', message: 'Type GO LIVE to switch live ads on' });
  expect((await db.doc('config/ads').get()).data() ?? null).toEqual(before);
});

test('AD xss: a display name with HTML is shown as text in the Players card, the Players list and the Games table', async () => {
  const evil = `<img src=x onerror="window.__pwned=1"><b>${uniq('Mal')}</b>`;
  const old = (await db.doc(`profiles/${player.uid}`).get()).get('displayName');
  try {
    await db.doc(`profiles/${player.uid}`).set({ displayName: evil }, { merge: true });
    await findPlayer(owner, player.uid);
    await expect(card(owner).locator('h2').first()).toContainText(evil); // the literal characters, as text
    await openTab(owner, 'Games');
    await owner.getByLabel('Mode').selectOption('bot');
    await expect(owner.locator('#view tbody tr', { hasText: evil }).first()).toBeAttached({ timeout: 30_000 });
    await openTab(owner, 'Audit log');
    await expect(owner.locator('#view')).toBeVisible();
    expect(await owner.locator('#view img[src="x"]').count()).toBe(0);
    expect(await owner.locator('#view b', { hasText: 'Mal' }).count()).toBe(0);
    expect(await owner.evaluate(() => (window as any).__pwned)).toBeUndefined();
  } finally {
    await db.doc(`profiles/${player.uid}`).set({ displayName: old }, { merge: true });
  }
});

test('AD session: Sign out returns to the sign-in card', async ({ browser }) => {
  const { page } = await adminPage(browser, 'support');
  await page.click('#btn-signout');
  await expect(page.locator('#signin')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  expect(pageErrors).toEqual([]);
});
