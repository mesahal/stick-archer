import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { accountHash } from '../../phaser-game/src/economy/purchases';

// Rewarded ads through the real `eco` callable. A signed AdMob callback cannot be produced against
// the emulator (it needs Google's keys), so the test writes the adEarned doc the way `adReward` would.
const mk = (name: string) => {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-stick-archer', appId: `demo-app-${name}`, authDomain: 'demo-stick-archer.firebaseapp.com' }, name);
  const auth = getAuth(app);
  const fns = getFunctions(app, 'asia-south1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const eco = httpsCallable(fns, 'eco');
  return { app, auth, call: async (action: string, args?: unknown) => (await eco({ action, args })).data as { result: any; state: any } };
};
const p = mk('ads-p');
const q = mk('ads-q');

const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-stick-archer/databases/(default)/documents';
/** Writes adEarned/{id} with the emulator's admin access, as the adReward function does. */
async function recordAd(id: string, hash: string, expireAt = Date.now() + 60_000) {
  const body = { fields: { accountHash: { stringValue: hash }, earnedAt: { integerValue: String(Date.now()) }, expireAt: { integerValue: String(expireAt) } } };
  const r = await fetch(`${DOCS}/adEarned/${id}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(body) });
  expect(r.ok).toBe(true);
}
const exists = async (id: string) => (await fetch(`${DOCS}/adEarned/${id}`, { headers: { Authorization: 'Bearer owner' } })).ok;

describe('rewarded ads (emulator)', () => {
  beforeAll(async () => {
    await signInAnonymously(p.auth);
    await signInAnonymously(q.auth);
  });
  afterAll(async () => {
    await deleteApp(p.app);
    await deleteApp(q.app);
  });

  it('a ticket is paid only after the callback recorded it, and only once', async () => {
    await p.call('claimTimedChest', { kind: 'hourly' });
    const t = await p.call('requestAdTicket', { placement: 'claim2x', ref: 'hourly' });
    expect(t.result).toMatchObject({ ok: true, live: false });
    const ticketId = t.result.ticketId as string;
    const before = (await p.call('load')).state.coins as number;
    // AdMob has not confirmed the ad yet: pending, nothing paid, and the state does not move.
    const early = await p.call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(early.result).toMatchObject({ ok: false, pending: true });
    expect(early.state.coins).toBe(before);
    // The callback (adReward) records the ad for this account.
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const paid = await p.call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(paid.result).toMatchObject({ ok: true, coins: 100 });
    expect(paid.state.coins).toBe(before + 100);
    // The ticket doc is consumed, so a replay pays nothing.
    expect(await exists(ticketId)).toBe(false);
    const again = await p.call('grantAdReward', { placement: 'claim2x', ticketId });
    expect(again.result).toMatchObject({ ok: false });
    expect(again.state.coins).toBe(before + 100);
  });

  it('an ad swap needs the free swap used first, then replaces the challenge once the ad is confirmed', async () => {
    const loaded = await p.call('load');
    const ids = (loaded.state.eco.daily.challenges as { id: string }[]).map((c) => c.id);
    const early = await p.call('requestAdTicket', { placement: 'swap', ref: ids[0] });
    expect(early.result).toMatchObject({ ok: false, reason: 'Use your free swap first' });
    const free = await p.call('rerollChallenge', { id: ids[0] });
    expect(free.result).toMatchObject({ ok: true });
    const second = (free.state.eco.daily.challenges as { id: string }[])[1].id;
    const t = await p.call('requestAdTicket', { placement: 'swap', ref: second });
    expect(t.result).toMatchObject({ ok: true });
    const ticketId = t.result.ticketId as string;
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const paid = await p.call('grantAdReward', { placement: 'swap', ticketId });
    expect(paid.result).toMatchObject({ ok: true });
    const now = (paid.state.eco.daily.challenges as { id: string }[]).map((c) => c.id);
    expect(now).not.toContain(second);
    expect(paid.state.eco.daily.swaps).toBe(2);
  });

  it('a ticket recorded for one account is worthless to another', async () => {
    await p.call('claimTimedChest', { kind: 'twelve' });
    const t = await p.call('requestAdTicket', { placement: 'bonusgems', ref: 'twelve' });
    expect(t.result.ok).toBe(true);
    const ticketId = t.result.ticketId as string;
    await recordAd(ticketId, await accountHash(p.auth.currentUser!.uid));
    const stolen = await q.call('grantAdReward', { placement: 'bonusgems', ticketId });
    expect(stolen.result).toMatchObject({ ok: false, pending: true });
    // ...and the owner can still collect it.
    const mine = await p.call('grantAdReward', { placement: 'bonusgems', ticketId });
    expect(mine.result).toMatchObject({ ok: true, gems: 2 });
  });

  it('a ticket request is refused when there is nothing to watch for', async () => {
    const r = await q.call('requestAdTicket', { placement: 'claim2x', ref: 'hourly' });
    expect(r.result).toMatchObject({ ok: false });
  });
});
