import { expect, test } from '@playwright/test';
import { db } from './harness';
import { expectText, screenText, tap, waitForScene } from '../e2e/helpers';
import { addByCode, befriendSeed, befriendViaUi, codeOf, ecoDoc, openFriends, player, socialCall, socialDoc, tapExact } from './socialHelpers';

// Friends (QA FR1-FR2) and gifts (FR3-FR4) with two real signed-in players on the emulators. The two
// tabs share one browser context (each ?profile= slot is its own Firebase user).

const noPageErrors = (...errs: string[][]) => errs.forEach((e) => expect(e.filter((m) => /pageerror/.test(m))).toEqual([]));

test('FR1 A adds B by code; B sees the badge and the request, accepts; both lists show each other', async ({ context }) => {
  test.setTimeout(150_000);
  const a = await player(context, 'fa');
  const b = await player(context, 'fb');
  await openFriends(a.page, 'REQUESTS');
  await addByCode(a.page, await codeOf(b.uid));
  await expectText(a.page, 'request sent');
  // Server side: B has the request in, A has it out; nobody is a friend yet.
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).requestsIn ?? {})).toEqual([a.uid]);
  expect(Object.keys((await socialDoc(a.uid)).requestsOut)).toEqual([b.uid]);
  expect(Object.keys((await socialDoc(a.uid)).friends)).toEqual([]);

  // B was on HOME the whole time: the FRIENDS tab badge is live (pendingCount = incoming requests + collectable gifts).
  await expect.poll(() => socialCall<number>(b.page, 'pendingCount'), { timeout: 20_000 }).toBe(1);
  await openFriends(b.page, 'REQUESTS');
  await expectText(b.page, 'requests (1)');
  await tap(b.page, 'accept');
  await expectText(b.page, "you're now friends");

  await expect.poll(async () => Object.keys((await socialDoc(a.uid)).friends)).toEqual([b.uid]);
  expect(Object.keys((await socialDoc(b.uid)).friends)).toEqual([a.uid]);
  expect(Object.keys((await socialDoc(b.uid)).requestsIn)).toEqual([]);
  expect(Object.keys((await socialDoc(a.uid)).requestsOut)).toEqual([]);

  // Both FRIENDS lists name the other (presence name), and the badge is gone.
  const nameA = (await db.doc(`presence/${a.uid}`).get()).data()?.name as string;
  const nameB = (await db.doc(`presence/${b.uid}`).get()).data()?.name as string;
  expect(nameA && nameB).toBeTruthy();
  await openFriends(b.page);
  await expectText(b.page, nameA.toLowerCase());
  await openFriends(a.page);
  await expectText(a.page, nameB.toLowerCase());
  expect(await socialCall<number>(b.page, 'pendingCount')).toBe(0);
  // A learns about it live: its "accepted your request" toast only shows on menu screens, the list is the proof.
  noPageErrors(a.errors, b.errors);
});

test('FR1 decline: B declines, nothing is created, A may ask again', async ({ context }) => {
  test.setTimeout(150_000);
  const a = await player(context, 'da');
  const b = await player(context, 'db');
  await openFriends(a.page, 'REQUESTS');
  await addByCode(a.page, await codeOf(b.uid));
  await expectText(a.page, 'request sent');
  await expect.poll(() => socialCall<number>(b.page, 'pendingCount'), { timeout: 20_000 }).toBe(1);
  await openFriends(b.page, 'REQUESTS');
  await tap(b.page, 'decline');
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).requestsIn)).toEqual([]);
  expect(Object.keys((await socialDoc(a.uid)).requestsOut)).toEqual([]);
  expect(Object.keys((await socialDoc(a.uid)).friends)).toEqual([]);
  expect(Object.keys((await socialDoc(b.uid)).friends)).toEqual([]);
  await expectText(b.page, 'no requests');
  // After a decline the pair is clean: A can send again and B sees a new request.
  await addByCode(a.page, await codeOf(b.uid));
  await expect.poll(async () => Object.keys((await socialDoc(b.uid)).requestsIn), { timeout: 20_000 }).toEqual([a.uid]);
  noPageErrors(a.errors, b.errors);
});

test('FR2 own code, unknown code, bad format, duplicate request and mutual request are handled', async ({ context }) => {
  test.setTimeout(150_000);
  const a = await player(context, 'ea');
  const b = await player(context, 'eb');
  const codeA = await codeOf(a.uid);
  const codeB = await codeOf(b.uid);
  await openFriends(a.page, 'REQUESTS');

  await addByCode(a.page, codeA);
  await expectText(a.page, "that's your own code");
  await addByCode(a.page, 'ZZZZZZZZ');
  await expectText(a.page, 'no player with that code');
  await addByCode(a.page, 'ab'); // not a friend code at all
  await expectText(a.page, "that isn't a friend code");
  expect(Object.keys((await socialDoc(a.uid)).requestsOut)).toEqual([]);

  await addByCode(a.page, codeB);
  await expectText(a.page, 'request sent');
  // A second request to the same player is refused and does not stack up.
  await addByCode(a.page, codeB);
  await expect.poll(async () => (await screenText(a.page)).some((t) => t.includes('already sent'))).toBe(true);
  expect(Object.keys((await socialDoc(b.uid)).requestsIn)).toEqual([a.uid]);
  expect((await socialDoc(a.uid)).requestsToday).toBe(1);

  // B asks A back while A's request is pending: they become friends at once, no second step.
  await openFriends(b.page, 'REQUESTS');
  await addByCode(b.page, codeA);
  await expectText(b.page, "you're now friends");
  await expect.poll(async () => Object.keys((await socialDoc(a.uid)).friends)).toEqual([b.uid]);
  // Asking someone who is already a friend is refused.
  const dup = await socialCall<{ ok: boolean; reason?: string }>(b.page, 'request', { code: codeA.replace('-', '') });
  expect(dup).toMatchObject({ ok: false, reason: 'Already friends' });
  await addByCode(b.page, codeA);
  await expectText(b.page, 'already friends');
  noPageErrors(a.errors, b.errors);
});

test('FR3 gift: A gifts B once, B collects +100 once, a second gift/collect is refused', async ({ context }) => {
  test.setTimeout(150_000);
  const a = await player(context, 'ga');
  const b = await player(context, 'gb');
  await befriendSeed(a, b);
  await openFriends(a.page);
  await expect.poll(async () => (await screenText(a.page)).some((t) => t === 'gift'), { timeout: 20_000 }).toBe(true);
  await tapExact(a.page, 'gift');
  await expectText(a.page, 'gift sent to');
  await expect.poll(async () => ((await socialDoc(b.uid)).inbox ?? []).length).toBe(1);
  const g = (await socialDoc(b.uid)).inbox[0];
  expect(g.from).toBe(a.uid);
  expect(g.amount).toBe(100);
  // The button flips to SENT; the server refuses the same friend twice a day.
  await expectText(a.page, 'sent');
  const again = await socialCall<{ ok: boolean; reason?: string }>(a.page, 'gift', b.uid);
  expect(again).toMatchObject({ ok: false, reason: 'Already sent today' });
  expect(((await socialDoc(b.uid)).inbox ?? []).length).toBe(1);

  // B: the gift shows in the inbox and on the badge; COLLECT ALL pays 100 coins, once.
  await expect.poll(() => socialCall<number>(b.page, 'pendingCount'), { timeout: 20_000 }).toBe(1);
  const before = (await ecoDoc(b.uid)).coins as number;
  expect(before).toBeGreaterThan(0);
  await openFriends(b.page, 'GIFTS');
  await expectText(b.page, 'sent you 100 coins');
  await expectText(b.page, '0 / 10 collected today');
  await tapExact(b.page, 'collect all (1)');
  await expectText(b.page, '+100 coins');
  await expect.poll(async () => (await ecoDoc(b.uid)).coins).toBe(before + 100);
  expect((await socialDoc(b.uid)).inbox).toEqual([]);
  expect((await socialDoc(b.uid)).claimedToday).toBe(1);

  // A second claim pays nothing (UI says there is nothing; the server confirms).
  await expect.poll(async () => (await screenText(b.page)).some((t) => t.includes('no gifts yet'))).toBe(true);
  const second = await socialCall<{ ok: boolean; coins?: number; claimed?: number }>(b.page, 'claim');
  expect(second.coins ?? 0).toBe(0);
  expect((await ecoDoc(b.uid)).coins).toBe(before + 100);
  noPageErrors(a.errors, b.errors);
});

test('FR4 a day holds at most 10 collectable gifts (11 waiting -> 10 paid, 1 stays)', async ({ context }) => {
  test.setTimeout(150_000);
  const a = await player(context, 'ca');
  const b = await player(context, 'cb');
  await befriendSeed(a, b);
  const before = (await ecoDoc(b.uid)).coins as number;
  // Eleven waiting gifts, written into B's inbox as the server would (a player can give one gift per friend a day).
  const inbox = Array.from({ length: 11 }, (_, i) => ({ id: `seed${i}`, from: a.uid, amount: 100, expiresAt: Date.now() + 6 * 86_400_000 + i }));
  await db.doc(`social/${b.uid}`).set({ inbox }, { merge: true });
  await expect.poll(() => socialCall<number>(b.page, 'pendingCount'), { timeout: 20_000 }).toBe(10);
  await openFriends(b.page, 'GIFTS');
  await expectText(b.page, '0 / 10 collected today');
  await tapExact(b.page, 'collect all (10)');
  await expectText(b.page, '+1000 coins');
  await expect.poll(async () => (await ecoDoc(b.uid)).coins).toBe(before + 1000);
  const doc = await socialDoc(b.uid);
  expect(doc.claimedToday).toBe(10);
  expect(doc.inbox).toHaveLength(1);
  // The eleventh waits for tomorrow: the UI says so and a direct claim pays nothing.
  await expectText(b.page, '10 / 10 collected today');
  await tapExact(b.page, 'collect all');
  await expectText(b.page, 'come back tomorrow');
  const extra = await socialCall<{ coins?: number }>(b.page, 'claim');
  expect(extra.coins ?? 0).toBe(0);
  expect((await ecoDoc(b.uid)).coins).toBe(before + 1000);
  noPageErrors(a.errors, b.errors);
  void waitForScene;
});
