import { ArgError, EcoRequest, engineFor } from './protocol';
import { EcoSnapshot, snapshotOf } from './snapshot';
import {
  answerInvite, cancelInvite, claimGifts, Fail, freshSocial, friendCount, gift, Invite, normalizeCode, openInvite,
  request, respond, SocialDoc, unfriend,
} from './social';

/**
 * The server side of friends, gifts and private-duel invites (docs/superpowers/specs/2026-11-28-friends-design.md).
 * Pure: the eco function reads the docs named by socialTarget(), calls runSocial(), writes the result.
 */
export const SOCIAL_ACTIONS: ReadonlySet<string> = new Set([
  'social', 'friendRequest', 'respondFriend', 'removeFriend', 'sendGift', 'claimGifts', 'invite', 'respondInvite', 'cancelInvite',
]);

/** Which other player / code / invite a social action is about. */
export interface SocialTarget {
  code?: string;
  uid?: string;
  inviteId?: string;
}

export interface SocialContext {
  mine: SocialDoc | null;
  /** The other player's social doc (null = they have none yet). */
  other: SocialDoc | null;
  /** null = no other player (or an unknown code). */
  otherUid: string | null;
  invite: Invite | null;
  inviteId: string | null;
  /** An unused code, for a caller who has none yet. */
  freshCode: string | null;
  /** The caller's display name (from their presence doc), for invites. */
  myName: string;
}

export interface SocialOutput {
  /** Always includes `social`: the caller's doc after the action. */
  result: Record<string, unknown>;
  state: EcoSnapshot;
  /** social/{uid} docs to write. */
  social: Record<string, SocialDoc>;
  invite: { id: string; doc: Invite } | null;
  /** Write codes/{newCode} = { uid }. */
  newCode: string | null;
}

const rec = (a: unknown) => (a && typeof a === 'object' ? (a as Record<string, unknown>) : {});
const idArg = (v: unknown, name: string) => {
  if (typeof v !== 'string' || !v || v.length > 128 || v.includes('/')) throw new ArgError(`bad ${name}`);
  return v;
};

export function socialTarget(req: EcoRequest): SocialTarget {
  const a = rec(req.args);
  switch (req.action) {
    case 'social':
    case 'claimGifts':
      return {};
    case 'friendRequest': {
      if (typeof a.code === 'string') {
        const code = normalizeCode(a.code);
        if (!code) throw new ArgError('bad code');
        return { code };
      }
      return { uid: idArg(a.uid, 'uid') };
    }
    case 'respondFriend':
    case 'removeFriend':
    case 'sendGift':
    case 'invite':
      return { uid: idArg(a.uid, 'uid') };
    case 'respondInvite':
    case 'cancelInvite':
      return { inviteId: idArg(a.id, 'invite') };
    default:
      throw new ArgError(`not a social action: ${String(req.action)}`);
  }
}

export function runSocial(prev: EcoSnapshot | null, uid: string, req: EcoRequest, now: number, rng: () => number, ctx: SocialContext): SocialOutput {
  const { base, prof, eco } = engineFor(prev, uid, now, rng);
  const target = socialTarget(req);
  const a = rec(req.args);
  const newId = (prefix: string) => `${prefix}${now.toString(36)}${Math.floor(rng() * 2 ** 32).toString(36)}`;

  let me = ctx.mine ?? freshSocial('');
  let newCode: string | null = null;
  if (!me.code && ctx.freshCode) {
    me = { ...me, code: ctx.freshCode };
    newCode = ctx.freshCode;
  }
  const otherUid = ctx.otherUid;
  let them: SocialDoc | null = otherUid ? ctx.other ?? freshSocial('') : null;
  const writes: Record<string, SocialDoc> = {};
  let invite: SocialOutput['invite'] = null;
  const missing: Fail = { ok: false, reason: target.code ? 'No player with that code' : 'Player not found' };

  let result: Record<string, unknown>;
  switch (req.action) {
    case 'social':
      result = { ok: true };
      break;
    case 'friendRequest':
    case 'respondFriend':
    case 'removeFriend': {
      if (!them || !otherUid) {
        result = missing;
        break;
      }
      const r =
        req.action === 'friendRequest'
          ? request(me, uid, them, otherUid, now)
          : req.action === 'respondFriend'
            ? respond(me, uid, them, otherUid, a.accept === true, now)
            : { ...unfriend(me, uid, them, otherUid), friends: false };
      if (!r.ok) {
        result = r;
        break;
      }
      me = r.me;
      them = r.them;
      writes[otherUid] = them;
      result = { ok: true, friends: r.friends };
      break;
    }
    case 'sendGift': {
      if (!them || !otherUid) {
        result = missing;
        break;
      }
      const r = gift(me, uid, them, otherUid, now, newId('g'));
      if (!r.ok) {
        result = r;
        break;
      }
      me = r.me;
      writes[otherUid] = r.them;
      result = { ok: true, completed: eco.recordGiftSent() };
      break;
    }
    case 'claimGifts': {
      const c = claimGifts(me, now);
      me = c.me;
      if (c.coins) eco.receiveGifts(c.coins);
      result = { ok: true, coins: c.coins, claimed: c.claimed };
      break;
    }
    case 'invite': {
      if (!otherUid) {
        result = missing;
        break;
      }
      const r = openInvite(me, uid, otherUid, ctx.myName || 'Archer', now, newId('i'));
      if (!r.ok) {
        result = r;
        break;
      }
      me = r.me;
      invite = { id: r.invite.room, doc: r.invite };
      result = { ok: true, id: r.invite.room, room: r.invite.room };
      break;
    }
    case 'respondInvite':
    case 'cancelInvite': {
      const id = target.inviteId!;
      if (!ctx.invite) {
        result = { ok: false, reason: 'This challenge has expired' };
        break;
      }
      const r = req.action === 'respondInvite' ? answerInvite(ctx.invite, uid, a.accept === true, now) : cancelInvite(ctx.invite, uid);
      if (!r.ok) {
        result = r;
        break;
      }
      invite = { id, doc: r.invite };
      // The sender may challenge again at once.
      if (req.action === 'cancelInvite') {
        if (me.openInvite?.id === id) me = { ...me, openInvite: null };
      } else if (them && otherUid && them.openInvite?.id === id) {
        writes[otherUid] = { ...them, openInvite: null };
      }
      result = { ok: true, room: r.invite.room, status: r.invite.status };
      break;
    }
    default:
      throw new ArgError(`not a social action: ${String(req.action)}`);
  }

  // Keeps "Add 5 friends" current, also for players who were added by someone else.
  eco.setFriendCount(friendCount(me));
  writes[uid] = me;
  return {
    result: { ...result, social: me },
    // carry every server-only field over (dropping `device` here would unlock the account to any device)
    state: snapshotOf(prof, base.version + 1, {
      tickets: base.tickets ?? [], pendingWins: base.pendingWins ?? [], device: base.device, recentBots: base.recentBots, boardBot: base.boardBot,
    }),
    social: writes,
    invite,
    newCode,
  };
}
