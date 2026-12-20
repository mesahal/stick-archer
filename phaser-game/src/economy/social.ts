import { DAY_MS } from './economy';

/** Friends, gifts and private-duel invites (ECONOMY.md §10). Pure two-party doc transforms. */
export const SOCIAL = {
  maxFriends: 100,
  requestsPerDay: 20,
  giftCoins: 100,
  giftExpiryMs: 7 * DAY_MS,
  claimsPerDay: 10,
  inboxMax: 50,
  inviteMs: 60_000,
} as const;

/** No 0/O, 1/I/L. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface Gift {
  id: string;
  from: string;
  amount: number;
  expiresAt: number;
}

/** `social/{uid}` — written by the eco function, readable by its owner. */
export interface SocialDoc {
  /** '' until the player's first social call. */
  code: string;
  friends: Record<string, { since: number }>;
  requestsIn: Record<string, { at: number }>;
  requestsOut: Record<string, { at: number }>;
  requestDay: number;
  requestsToday: number;
  giftDay: number;
  giftedToday: string[];
  inbox: Gift[];
  claimDay: number;
  claimedToday: number;
  /** This player's one open challenge. */
  openInvite: { id: string; expiresAt: number } | null;
  /** Bots that sent me their daily gift: botId → UTC day of the last one (absent on older docs). */
  botGifts?: Record<string, number>;
  /** UTC day a bot last challenged me (at most one a day; absent on older docs). */
  botChallengeDay?: number;
  /** UTC day a bot last sent me a friend request (at most one a day from all bots together). */
  botRequestDay?: number;
}

/** `invites/{id}` — readable by its two players. */
export interface Invite {
  from: string;
  fromName: string;
  to: string;
  room: string;
  expiresAt: number;
  status: 'open' | 'accepted' | 'declined' | 'cancelled';
}

export type Fail = { ok: false; reason: string };
const fail = (reason: string): Fail => ({ ok: false, reason });
const dayOf = (now: number) => Math.floor(now / DAY_MS);
const without = <V>(o: Record<string, V>, k: string) => {
  const { [k]: _gone, ...rest } = o;
  return rest;
};

export function newCode(rng: () => number): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[\s-]/g, '');
  return c.length === 8 && [...c].every((ch) => CODE_ALPHABET.includes(ch)) ? c : null;
}

export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export function freshSocial(code: string): SocialDoc {
  return {
    code, friends: {}, requestsIn: {}, requestsOut: {}, requestDay: 0, requestsToday: 0,
    giftDay: 0, giftedToday: [], inbox: [], claimDay: 0, claimedToday: 0, openInvite: null,
  };
}

export const friendCount = (d: SocialDoc) => Object.keys(d.friends).length;

function befriend(a: SocialDoc, aUid: string, b: SocialDoc, bUid: string, now: number): [SocialDoc, SocialDoc] {
  return [
    { ...a, friends: { ...a.friends, [bUid]: { since: now } }, requestsIn: without(a.requestsIn, bUid), requestsOut: without(a.requestsOut, bUid) },
    { ...b, friends: { ...b.friends, [aUid]: { since: now } }, requestsIn: without(b.requestsIn, aUid), requestsOut: without(b.requestsOut, aUid) },
  ];
}

type Pair = { ok: true; me: SocialDoc; them: SocialDoc; friends: boolean };

export function request(me: SocialDoc, meUid: string, them: SocialDoc, themUid: string, now: number): Pair | Fail {
  if (meUid === themUid) return fail("That's your own code");
  if (me.friends[themUid]) return fail('Already friends');
  if (them.requestsIn[meUid]) return fail('Request already sent');
  if (friendCount(me) >= SOCIAL.maxFriends || friendCount(them) >= SOCIAL.maxFriends) return fail('Friend list is full');
  const day = dayOf(now);
  const today = me.requestDay === day ? me.requestsToday : 0;
  if (today >= SOCIAL.requestsPerDay) return fail('Too many requests today');
  if (me.requestsIn[themUid]) {
    const [a, b] = befriend(me, meUid, them, themUid, now);
    return { ok: true, me: a, them: b, friends: true };
  }
  return {
    ok: true,
    friends: false,
    me: { ...me, requestDay: day, requestsToday: today + 1, requestsOut: { ...me.requestsOut, [themUid]: { at: now } } },
    them: { ...them, requestsIn: { ...them.requestsIn, [meUid]: { at: now } } },
  };
}

export function respond(me: SocialDoc, meUid: string, them: SocialDoc, themUid: string, accept: boolean, now: number): Pair | Fail {
  if (!me.requestsIn[themUid]) return fail('No such request');
  if (!accept) {
    return { ok: true, friends: false, me: { ...me, requestsIn: without(me.requestsIn, themUid) }, them: { ...them, requestsOut: without(them.requestsOut, meUid) } };
  }
  if (friendCount(me) >= SOCIAL.maxFriends || friendCount(them) >= SOCIAL.maxFriends) return fail('Friend list is full');
  const [a, b] = befriend(me, meUid, them, themUid, now);
  return { ok: true, me: a, them: b, friends: true };
}

export function unfriend(me: SocialDoc, meUid: string, them: SocialDoc, themUid: string) {
  return { ok: true as const, me: { ...me, friends: without(me.friends, themUid) }, them: { ...them, friends: without(them.friends, meUid) } };
}

export function gift(me: SocialDoc, meUid: string, them: SocialDoc, themUid: string, now: number, id: string): { ok: true; me: SocialDoc; them: SocialDoc } | Fail {
  if (!me.friends[themUid]) return fail('Not friends');
  const day = dayOf(now);
  const sent = me.giftDay === day ? me.giftedToday : [];
  if (sent.includes(themUid)) return fail('Already sent today');
  const inbox = [...them.inbox.filter((g) => g.expiresAt > now), { id, from: meUid, amount: SOCIAL.giftCoins, expiresAt: now + SOCIAL.giftExpiryMs }].slice(-SOCIAL.inboxMax);
  return { ok: true, me: { ...me, giftDay: day, giftedToday: [...sent, themUid] }, them: { ...them, inbox } };
}

const live = (me: SocialDoc, now: number) => me.inbox.filter((g) => g.expiresAt > now).sort((a, b) => a.expiresAt - b.expiresAt);
const leftToday = (me: SocialDoc, now: number) => SOCIAL.claimsPerDay - (me.claimDay === dayOf(now) ? me.claimedToday : 0);

export const claimableGifts = (me: SocialDoc, now: number) => Math.min(live(me, now).length, Math.max(0, leftToday(me, now)));

export function claimGifts(me: SocialDoc, now: number): { me: SocialDoc; coins: number; claimed: number } {
  const gifts = live(me, now);
  const take = gifts.slice(0, Math.max(0, leftToday(me, now)));
  const day = dayOf(now);
  const before = me.claimDay === day ? me.claimedToday : 0;
  return {
    me: { ...me, inbox: gifts.slice(take.length), claimDay: day, claimedToday: before + take.length },
    coins: take.reduce((s, g) => s + g.amount, 0),
    claimed: take.length,
  };
}

export function openInvite(me: SocialDoc, meUid: string, toUid: string, fromName: string, now: number, id: string): { ok: true; me: SocialDoc; invite: Invite } | Fail {
  if (!me.friends[toUid]) return fail('Not friends');
  if (me.openInvite && me.openInvite.expiresAt > now) return fail('You already have an open challenge');
  const invite: Invite = { from: meUid, fromName, to: toUid, room: id, expiresAt: now + SOCIAL.inviteMs, status: 'open' };
  return { ok: true, me: { ...me, openInvite: { id, expiresAt: invite.expiresAt } }, invite };
}

export function answerInvite(inv: Invite, uid: string, accept: boolean, now: number): { ok: true; invite: Invite } | Fail {
  if (inv.to !== uid) return fail('Not your challenge');
  if (inv.status !== 'open' || inv.expiresAt <= now) return fail('This challenge has expired');
  return { ok: true, invite: { ...inv, status: accept ? 'accepted' : 'declined' } };
}

export function cancelInvite(inv: Invite, uid: string): { ok: true; invite: Invite } | Fail {
  if (inv.from !== uid) return fail('Not your challenge');
  if (inv.status !== 'open') return fail('Already answered');
  return { ok: true, invite: { ...inv, status: 'cancelled' } };
}

/** What the "add friend" button on the result screen offers for this opponent. */
export type FriendOffer = 'add' | 'sent' | 'accept' | 'friends';
export function friendOffer(me: SocialDoc, themUid: string): FriendOffer {
  if (me.friends[themUid]) return 'friends';
  if (me.requestsOut[themUid]) return 'sent';
  if (me.requestsIn[themUid]) return 'accept';
  return 'add';
}
