import { describe, expect, it } from 'vitest';
import { makeRng } from '../util/math';
import { DAY_MS } from './economy';
import {
  answerInvite, cancelInvite, claimableGifts, claimGifts, CODE_ALPHABET, formatCode, freshSocial, friendOffer, gift, newCode,
  normalizeCode, openInvite, request, respond, SOCIAL, SocialDoc, unfriend,
} from './social';

const T = DAY_MS * 20_000 + 3_600_000;
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const friends = () => {
  const r = ok(request(freshSocial('AAAAAAAA'), 'A', freshSocial('BBBBBBBB'), 'B', T));
  const s = ok(respond(r.them, 'B', r.me, 'A', true, T));
  return { a: s.them, b: s.me };
};

describe('friend codes', () => {
  it('8 unambiguous characters; input is normalised', () => {
    const c = newCode(makeRng(1));
    expect(c).toMatch(/^[A-Z2-9]{8}$/);
    expect([...c].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
    expect(normalizeCode(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(normalizeCode('ABCD-EFG0')).toBeNull();
    expect(formatCode('ABCDEFGH')).toBe('ABCD-EFGH');
  });
});

describe('friend requests', () => {
  it('request → accept makes both sides friends', () => {
    const { a, b } = friends();
    expect(Object.keys(a.friends)).toEqual(['B']);
    expect(Object.keys(b.friends)).toEqual(['A']);
    expect(a.requestsOut).toEqual({});
    expect(b.requestsIn).toEqual({});
  });

  it('a mutual request makes friends at once', () => {
    const r1 = ok(request(freshSocial('A'), 'A', freshSocial('B'), 'B', T));
    const r2 = ok(request(r1.them, 'B', r1.me, 'A', T));
    expect(r2.friends).toBe(true);
    expect(r2.me.friends.A).toBeDefined();
  });

  it('refuses self, duplicates, existing friends and the daily limit', () => {
    expect(request(freshSocial('A'), 'A', freshSocial('A'), 'A', T).ok).toBe(false);
    const r = ok(request(freshSocial('A'), 'A', freshSocial('B'), 'B', T));
    expect(request(r.me, 'A', r.them, 'B', T).ok).toBe(false);
    const { a, b } = friends();
    expect(request(a, 'A', b, 'B', T).ok).toBe(false);
    let me: SocialDoc = { ...freshSocial('A'), requestDay: Math.floor(T / DAY_MS), requestsToday: SOCIAL.requestsPerDay };
    expect(request(me, 'A', freshSocial('C'), 'C', T)).toMatchObject({ ok: false, reason: 'Too many requests today' });
    me = { ...me, requestDay: 0 };
    expect(request(me, 'A', freshSocial('C'), 'C', T).ok).toBe(true); // a new day
  });

  it('a full friend list refuses', () => {
    const full: SocialDoc = { ...freshSocial('A'), friends: Object.fromEntries(Array.from({ length: SOCIAL.maxFriends }, (_, i) => [`f${i}`, { since: 0 }])) };
    expect(request(full, 'A', freshSocial('B'), 'B', T)).toMatchObject({ ok: false, reason: 'Friend list is full' });
  });

  it('decline and unfriend clean both sides', () => {
    const r = ok(request(freshSocial('A'), 'A', freshSocial('B'), 'B', T));
    const d = ok(respond(r.them, 'B', r.me, 'A', false, T));
    expect(d.me.requestsIn).toEqual({});
    expect(d.them.requestsOut).toEqual({});
    const { a, b } = friends();
    const u = unfriend(a, 'A', b, 'B');
    expect(u.me.friends).toEqual({});
    expect(u.them.friends).toEqual({});
    expect(respond(freshSocial('A'), 'A', freshSocial('B'), 'B', true, T).ok).toBe(false);
  });
});

describe('gifts', () => {
  it('once per friend per day, to friends only', () => {
    const { a, b } = friends();
    const g = ok(gift(a, 'A', b, 'B', T, 'g1'));
    expect(g.them.inbox).toEqual([{ id: 'g1', from: 'A', amount: SOCIAL.giftCoins, expiresAt: T + SOCIAL.giftExpiryMs }]);
    expect(gift(g.me, 'A', g.them, 'B', T, 'g2').ok).toBe(false);
    expect(gift(g.me, 'A', g.them, 'B', T + DAY_MS, 'g3').ok).toBe(true);
    expect(gift(freshSocial('A'), 'A', freshSocial('C'), 'C', T, 'g4').ok).toBe(false);
  });

  it('collecting takes at most 10 a day, oldest first, and drops expired ones', () => {
    const inbox = Array.from({ length: 13 }, (_, i) => ({ id: `g${i}`, from: 'A', amount: 20, expiresAt: T + (i + 1) * 1000 }));
    const me: SocialDoc = { ...freshSocial('B'), inbox: [{ id: 'old', from: 'A', amount: 20, expiresAt: T - 1 }, ...inbox] };
    expect(claimableGifts(me, T)).toBe(10);
    const c = claimGifts(me, T);
    expect(c).toMatchObject({ coins: 200, claimed: 10 });
    expect(c.me.inbox.map((g) => g.id)).toEqual(['g10', 'g11', 'g12']);
    expect(claimGifts(c.me, T).claimed).toBe(0);
  });
});

describe('private duel invites', () => {
  it('friends only, one open at a time, answered by the invitee before expiry', () => {
    const { a } = friends();
    expect(openInvite(freshSocial('A'), 'A', 'B', 'Ann', T, 'i0').ok).toBe(false);
    const o = ok(openInvite(a, 'A', 'B', 'Ann', T, 'i1'));
    expect(o.invite).toMatchObject({ from: 'A', fromName: 'Ann', to: 'B', room: 'i1', status: 'open', expiresAt: T + SOCIAL.inviteMs });
    expect(openInvite(o.me, 'A', 'B', 'Ann', T + 1000, 'i2').ok).toBe(false);
    expect(openInvite(o.me, 'A', 'B', 'Ann', T + SOCIAL.inviteMs, 'i3').ok).toBe(true);
    expect(answerInvite(o.invite, 'C', true, T).ok).toBe(false);
    expect(answerInvite(o.invite, 'B', true, T + SOCIAL.inviteMs).ok).toBe(false);
    expect(ok(answerInvite(o.invite, 'B', true, T)).invite.status).toBe('accepted');
    expect(cancelInvite(o.invite, 'B').ok).toBe(false);
    expect(ok(cancelInvite(o.invite, 'A')).invite.status).toBe('cancelled');
  });
});

describe('friendOffer', () => {
  it('says what the result-screen button should offer', () => {
    const me = freshSocial('AAAAAAAA');
    expect(friendOffer(me, 'x')).toBe('add');
    expect(friendOffer({ ...me, requestsOut: { x: { at: 1 } } }, 'x')).toBe('sent');
    expect(friendOffer({ ...me, requestsIn: { x: { at: 1 } } }, 'x')).toBe('accept');
    expect(friendOffer({ ...me, friends: { x: { since: 1 } } }, 'x')).toBe('friends');
  });
});
