import { expect, test, type Page } from '@playwright/test';
import { db } from './harness';
import { activeScenes, expectText, screenText, tap, tapNamed, waitForScene, SLOW } from '../e2e/helpers';
import { befriendSeed, ecoDoc, openFriends, player, recordTexts, seenText, tapExact, type Player } from './socialHelpers';

// Private (friend) duels, QA FR5-FR8 and FR10, between two real signed-in players on the local hub.
// ?net=local puts both tabs on the shared in-browser hub (one SharedWorker per browser context);
// ?autoplay=1 lets the computer play each side so the match finishes without a human.

const noPageErrors = (...errs: string[][]) => errs.forEach((e) => expect(e.filter((m) => /pageerror/.test(m))).toEqual([]));
const Q = '&net=local&autoplay=1';

async function pair(context: Parameters<typeof player>[0], tag: string, query = Q) {
  const a = await player(context, `${tag}a`, query);
  const b = await player(context, `${tag}b`, query);
  await befriendSeed(a, b);
  return { a, b };
}

/** A's FRIENDS list shows B online with an enabled CHALLENGE; press it. */
async function challenge(a: Player, b: Player) {
  await openFriends(a.page);
  await recordTexts(a.page, 'Friends'); // toasts live ~1.7 s: remember what the scene draws
  // presence arrives asynchronously after the list is drawn; the button is dimmed until B counts as online
  await expect.poll(async () => (await screenText(a.page)).some((t) => t.includes('online')), { timeout: 30_000, message: 'B never showed as Online' }).toBe(true);
  // The list redraws when presence arrives (a tap in that window is lost with the old buttons): press until the popup is up.
  await expect
    .poll(async () => {
      if ((await screenText(a.page)).some((t) => t.includes('waiting for'))) return true;
      await a.page.waitForTimeout(700);
      await tapExact(a.page, 'challenge').catch(() => undefined);
      return false;
    }, { timeout: 40_000, intervals: [1_500], message: 'the CHALLENGE popup never opened' })
    .toBe(true);
  await expect.poll(async () => (await db.collection('invites').where('from', '==', a.uid).get()).size, { timeout: 15_000 }).toBe(1);
  void b;
}

const inviteOf = async (a: Player) => (await db.collection('invites').where('from', '==', a.uid).get()).docs[0]!;
const result = (p: Page) => p.evaluate(() => { const d = (window as any).__game.scene.getScene('Result').sys.settings.data; return { scores: d.scores as [number, number], won: !!d.won, draw: !!d.draw, friendly: !!d.friendly, mode: d.mode as string }; });

test('FR5/FR8 A challenges B, B accepts, both play the same private match to a mirrored Result (XP only), then PLAY is a normal search', async ({ context }) => {
  test.setTimeout(600_000 * SLOW);
  const { a, b } = await pair(context, 'du');
  const [ecoA0, ecoB0] = [await ecoDoc(a.uid), await ecoDoc(b.uid)];
  await challenge(a, b);

  // B's CHALLENGE! popup, on whatever menu screen B is on.
  await expectText(b.page, 'challenges you');
  await expectText(b.page, 'friendly duel');
  const inv = await inviteOf(a);
  expect(inv.data()).toMatchObject({ from: a.uid, to: b.uid, status: 'open' });
  await tap(b.page, 'accept');
  await expect.poll(async () => (await inv.ref.get()).data()?.status).toBe('accepted');

  // Both land in the private room and then the same match.
  for (const p of [a, b]) await waitForScene(p.page, 'Matchmaking', 20_000);
  await expectText(a.page, 'friendly duel');
  for (const p of [a, b]) await waitForScene(p.page, 'Game', 60_000);
  await waitForScene(a.page, 'Result', 420_000 * SLOW);
  await waitForScene(b.page, 'Result', 60_000);
  const [ra, rb] = [await result(a.page), await result(b.page)];
  expect(ra.friendly && rb.friendly).toBe(true);
  expect(ra.scores).toEqual([rb.scores[1], rb.scores[0]]);
  expect(ra.draw).toBe(false);
  expect(ra.won).toBe(!rb.won);
  const [win, lose] = ra.won ? [a, b] : [b, a];

  // The server paid XP only: the winner earned more XP than the loser (100 vs 50) and, with no
  // chest, no coins beyond a level-up bonus. Wait for both players' result to be recorded.
  const was = { [a.uid]: ecoA0, [b.uid]: ecoB0 };
  await expect.poll(async () => (await ecoDoc(a.uid)).xp !== ecoA0.xp || (await ecoDoc(a.uid)).level !== ecoA0.level, { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => (await ecoDoc(b.uid)).xp !== ecoB0.xp || (await ecoDoc(b.uid)).level !== ecoB0.level, { timeout: 30_000 }).toBe(true);
  const gain = async (p: Player) => {
    const now = await ecoDoc(p.uid);
    return { xp: now.xp - was[p.uid]!.xp, level: now.level - was[p.uid]!.level, coins: now.coins - was[p.uid]!.coins, chests: JSON.stringify(now.chests ?? null) === JSON.stringify(was[p.uid]!.chests ?? null) };
  };
  const [gw, gl] = [await gain(win), await gain(lose)];
  console.log('friend duel gains', { winner: gw, loser: gl });
  expect(gl.level).toBe(0);
  if (gw.level === 0) expect(gw.xp).toBe(100);
  expect(gl.xp).toBe(50); // a loss pays 50 XP since slice (h); the QA plan's 25 is out of date
  expect(gl.coins).toBe(0);
  expect(gw.chests && gl.chests).toBe(true);
  if (gw.level === 0) expect(gw.coins).toBe(0);
  // No ADD-FRIEND offer after a friendly duel (they are friends already / FR17).
  await expect.poll(async () => (await screenText(win.page)).some((t) => t.includes('add friend'))).toBe(false);

  // FR8: CONTINUE then PLAY -> the tour search, not the old private room.
  await tap(a.page, 'continue');
  await waitForScene(a.page, 'Menu');
  await tap(a.page, 'play');
  await waitForScene(a.page, 'Tours');
  await tap(a.page, 'play');
  await waitForScene(a.page, 'Matchmaking');
  const data = await a.page.evaluate(() => { const s = (window as any).__game.scene.getScene('Matchmaking'); return { room: s.privateRoom, friend: s.friendUid }; });
  expect(data).toEqual({ room: null, friend: null });
  await expect.poll(async () => (await screenText(a.page)).some((t) => t.includes('friendly duel'))).toBe(false);
  noPageErrors(a.errors, b.errors);
});

test('FR5 decline: B declines the challenge, A is told and stays on FRIENDS, the invite is declined', async ({ context }) => {
  test.setTimeout(150_000);
  const { a, b } = await pair(context, 'dc', '&net=local');
  await challenge(a, b);
  await expectText(b.page, 'challenges you');
  await tap(b.page, 'decline');
  const inv = await inviteOf(a);
  await expect.poll(async () => (await inv.ref.get()).data()?.status).toBe('declined');
  await expect.poll(async () => (await seenText(a.page)).some((t) => t.includes("can't play right now")), { timeout: 20_000 }).toBe(true);
  expect(await activeScenes(a.page)).toContain('Friends');
  expect(await activeScenes(a.page)).not.toContain('Matchmaking');
  // The challenger's open challenge is not stuck: a new one can be sent at once.
  await tapExact(a.page, 'challenge');
  await expect.poll(async () => (await db.collection('invites').where('from', '==', a.uid).get()).size, { timeout: 15_000 }).toBe(2);
  noPageErrors(a.errors, b.errors);
});

test('FR7 a friend in a match shows "In a match" and cannot be challenged; an invite that still arrives is declined at once', async ({ context }) => {
  test.setTimeout(180_000);
  const { a, b } = await pair(context, 'bz', '&net=local');
  await expect.poll(async () => (await screenText(b.page)).some((t) => t === 'practice')).toBe(true);
  // B starts a practice match (the Game scene is a "busy" screen for incoming challenges).
  await tap(b.page, 'practice');
  await tap(b.page, 'easy');
  await waitForScene(b.page, 'Game', 30_000);
  await expect.poll(async () => (await db.doc(`presence/${b.uid}`).get()).data()?.state, { timeout: 30_000 }).toBe('match');

  // The challenger's list says so and the CHALLENGE button refuses (no invite is written).
  await openFriends(a.page);
  await recordTexts(a.page, 'Friends');
  await expect.poll(async () => (await screenText(a.page)).some((t) => t.includes('in a match')), { timeout: 30_000 }).toBe(true);
  await a.page.waitForTimeout(500);
  await tapExact(a.page, 'challenge');
  await expect.poll(async () => (await seenText(a.page)).some((t) => t.includes("isn't available")), { timeout: 10_000 }).toBe(true);
  expect((await db.collection('invites').where('from', '==', a.uid).get()).size).toBe(0);

  // An invite that gets through anyway (sent while the friend still looked free) is declined by B's game at once.
  const sent = await a.page.evaluate(async (uid) => (await import('/src/social/index.ts')).social.invite(uid), b.uid);
  expect(sent).toMatchObject({ ok: true });
  const inv = await inviteOf(a);
  await expect.poll(async () => (await inv.ref.get()).data()?.status, { timeout: 15_000 }).toBe('declined');
  expect(await screenText(b.page)).not.toContain('challenges you');
  expect(await activeScenes(b.page)).toContain('Game');
  noPageErrors(a.errors, b.errors);
});

test('FR6 a challenge nobody answers expires after 60 s on both sides', async ({ context }) => {
  test.setTimeout(240_000);
  const { a, b } = await pair(context, 'ex', '&net=local');
  await openFriends(a.page);
  await recordTexts(a.page, 'Friends');
  await challenge(a, b);
  await expectText(b.page, 'challenges you');
  const inv = await inviteOf(a);
  // Nobody presses anything: both popups end by themselves and A is told.
  await expect.poll(async () => (await seenText(a.page)).some((t) => t.includes("didn't answer")), { timeout: 100_000, message: 'A was never told the challenge expired' }).toBe(true);
  await expect.poll(async () => (await screenText(b.page)).some((t) => t.includes('challenges you')), { timeout: 30_000 }).toBe(false);
  const d = (await inv.ref.get()).data()!;
  expect(d.expiresAt).toBeLessThanOrEqual(Date.now() + 1_000);
  // Answering the expired invite is refused by the server.
  const late = await b.page.evaluate(async (id) => (await (await import('/src/social/index.ts')).social.respondInvite(id, true)), inv.id);
  expect(late).toMatchObject({ ok: false });
  expect(await activeScenes(a.page)).not.toContain('Matchmaking');
  noPageErrors(a.errors, b.errors);
  void tapNamed;
});
