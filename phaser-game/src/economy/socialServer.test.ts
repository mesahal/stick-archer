import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import { ArgError, EcoRequest, runAction } from './protocol';
import { EcoSnapshot } from './snapshot';
import { Invite, SocialDoc } from './social';
import { runSocial, socialTarget } from './socialServer';

const T = DAY_MS * 20_000 + 3_600_000;

/** An in-memory stand-in for the eco function's social transaction. */
function server() {
  const econ = new Map<string, EcoSnapshot>();
  const social = new Map<string, SocialDoc>();
  const codes = new Map<string, string>();
  const invites = new Map<string, Invite>();
  let seq = 0;
  const call = (uid: string, action: string, args?: unknown, now = T) => {
    const req = { action, args } as EcoRequest;
    if (!econ.has(uid)) econ.set(uid, runAction(null, uid, { action: 'load' }, now, makeRng(1), false).state);
    const t = socialTarget(req);
    const invite = t.inviteId ? invites.get(t.inviteId) ?? null : null;
    const otherUid = t.code ? codes.get(t.code) ?? null : invite ? (invite.from === uid ? invite.to : invite.from) : t.uid ?? null;
    const mine = social.get(uid) ?? null;
    const freshCode = mine?.code ? null : `KEYS${String(++seq).padStart(4, '2')}`.replace(/[01]/g, '2');
    const out = runSocial(econ.get(uid)!, uid, req, now, makeRng(seq + 7), {
      mine, other: otherUid ? social.get(otherUid) ?? null : null, otherUid, invite, inviteId: t.inviteId ?? null, freshCode, myName: uid.toUpperCase(),
    });
    econ.set(uid, out.state);
    Object.entries(out.social).forEach(([id, d]) => social.set(id, d));
    if (out.invite) invites.set(out.invite.id, out.invite.doc);
    if (out.newCode) codes.set(out.newCode, uid);
    return out;
  };
  return { call, econ, social, invites };
}

describe('social server', () => {
  it('a code is assigned on the first call', () => {
    const s = server();
    const r = s.call('a', 'social');
    expect(r.result.social).toMatchObject({ code: expect.stringMatching(/^[A-Z2-9]{8}$/) });
    expect(r.newCode).toBe((r.result.social as SocialDoc).code);
    expect(s.call('a', 'social').newCode).toBeNull();
  });

  it('request by code, accept: both friends, friend counts in the economy', () => {
    const s = server();
    const code = (s.call('a', 'social').result.social as SocialDoc).code;
    expect(s.call('b', 'friendRequest', { code }).result).toMatchObject({ ok: true, friends: false });
    expect(s.call('a', 'respondFriend', { uid: 'b', accept: true }).result).toMatchObject({ ok: true, friends: true });
    expect(Object.keys(s.social.get('a')!.friends)).toEqual(['b']);
    expect(Object.keys(s.social.get('b')!.friends)).toEqual(['a']);
    expect(s.econ.get('a')!.eco.totals.friends).toBe(1);
    s.call('b', 'social'); // b's own count updates on b's next call
    expect(s.econ.get('b')!.eco.totals.friends).toBe(1);
  });

  it('an unknown code is refused', () => {
    const s = server();
    expect(s.call('a', 'friendRequest', { code: 'ZZZZ-ZZZZ' }).result).toMatchObject({ ok: false, reason: 'No player with that code' });
  });

  it('a gift reaches the friend, who collects 200 coins; the sender progresses "Send 3 gifts"', () => {
    const s = server();
    s.call('a', 'friendRequest', { uid: 'b' });
    s.call('b', 'respondFriend', { uid: 'a', accept: true });
    expect(s.call('a', 'sendGift', { uid: 'b' }).result).toMatchObject({ ok: true });
    expect(s.call('a', 'sendGift', { uid: 'b' }).result).toMatchObject({ ok: false, reason: 'Already sent today' });
    const before = s.econ.get('b')!.coins;
    expect(s.call('b', 'claimGifts').result).toMatchObject({ ok: true, coins: 200, claimed: 1 });
    expect(s.econ.get('b')!.coins).toBe(before + 200);
    const daily = s.econ.get('a')!.eco.daily.challenges.find((c) => c.id === 'gift3');
    if (daily) expect(daily.progress).toBe(1);
  });

  it('invite → accept; the sender can challenge again at once', () => {
    const s = server();
    s.call('a', 'friendRequest', { uid: 'b' });
    s.call('b', 'respondFriend', { uid: 'a', accept: true });
    const inv = s.call('a', 'invite', { uid: 'b' }).result as { ok: boolean; id: string; room: string };
    expect(inv).toMatchObject({ ok: true });
    expect(s.invites.get(inv.id)).toMatchObject({ from: 'a', fromName: 'A', to: 'b', status: 'open' });
    expect(s.call('a', 'invite', { uid: 'b' }).result).toMatchObject({ ok: false });
    expect(s.call('b', 'respondInvite', { id: inv.id, accept: true }).result).toMatchObject({ ok: true, room: inv.room, status: 'accepted' });
    expect(s.social.get('a')!.openInvite).toBeNull();
    expect(s.call('a', 'invite', { uid: 'b' }).result).toMatchObject({ ok: true });
  });

  it('a stranger cannot be challenged, and bad arguments throw', () => {
    const s = server();
    expect(s.call('a', 'invite', { uid: 'c' }).result).toMatchObject({ ok: false, reason: 'Not friends' });
    expect(() => s.call('a', 'friendRequest', { code: '0000-0000' })).toThrow(ArgError);
    expect(() => s.call('a', 'sendGift', { uid: 'x/y' })).toThrow(ArgError);
  });
});
