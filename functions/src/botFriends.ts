import { loadBotConfig, loadRoster } from './roster';
import { loadPlanSlots } from './botPlan';
import { deliverBotRequests } from './botRequests';
import { type Firestore, Timestamp } from 'firebase-admin/firestore';
import { BotDoc, botPresence, slotOf, traitOf, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { challengeChance, friendliness } from '../../phaser-game/src/economy/botFriends';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { Invite, SOCIAL, SocialDoc } from '../../phaser-game/src/economy/social';

/** Players looked at per run; a run that finds more simply catches the rest next time. */
export const PING_MAX_PLAYERS = 100;
const ONLINE_WITHIN_MS = 150_000;

/**
 * Every 10 minutes: an online player with a bot friend that is playing right now may get a friendly-duel invite from
 * that bot (room `l:<id>`, played locally against the bot; ONLINE_AND_ACCOUNTS.md). At most one a UTC day per player, never
 * while the player is in a match, never while one invite is still open. Safe to re-run. Returns the invites created.
 */
export async function runBotFriendsPing(db: Firestore, now: number, rng: () => number): Promise<number> {
  const roster = await loadRoster(db, now);
  await loadBotConfig(db, now);
  const plan = await loadPlanSlots(db, now);
  // Friend requests that bots decided to send after a match (OFF unless config/bots.friendRequests is on).
  await deliverBotRequests(db, now, rng).catch((e) => console.error('deliverBotRequests failed (non-fatal)', e));
  const online = await db
    .collection('presence')
    .where('state', '==', 'online')
    .where('at', '>', Timestamp.fromMillis(now - ONLINE_WITHIN_MS))
    .limit(PING_MAX_PLAYERS)
    .get();
  let sent = 0;
  for (const p of online.docs) {
    if (roster.has(p.id)) continue;
    try {
      sent += await db.runTransaction(async (tx) => {
        const socialRef = db.doc(`social/${p.id}`);
        const social = await tx.get(socialRef);
        if (!social.exists) return 0;
        const s = social.data() as SocialDoc;
        const day = Math.floor(now / DAY_MS);
        if (s.botChallengeDay === day) return 0;
        if (s.openInvite && s.openInvite.expiresAt > now) return 0; // their own "Waiting for…" modal is up
        const ids = Object.keys(s.friends).filter((id) => roster.has(id));
        if (!ids.length) return 0;
        const open = await tx.get(db.collection('invites').where('to', '==', p.id).where('status', '==', 'open'));
        if (open.docs.some((i) => (i.get('expiresAt') as number) > now)) return 0;
        const botSnaps = await tx.getAll(...ids.map((id) => db.doc(`bots/${id}`)));
        for (let i = 0; i < ids.length; i++) {
          const snap = botSnaps[i]!;
          if (!snap.exists) continue;
          const d: BotDoc = upgradeBotDoc(ids[i]!, snap.data() as BotDoc, now);
          if (d.lapsed || botPresence(d, now, slotOf(plan, ids[i]!, now)).state !== 'online') continue;
          if (rng() >= challengeChance(friendliness(traitOf(ids[i]!, d)))) continue;
          const id = `b${now.toString(36)}${Math.floor(rng() * 2 ** 32).toString(36)}`;
          const invite: Invite = { from: ids[i]!, fromName: d.name, to: p.id, room: `l:${id}`, expiresAt: now + SOCIAL.inviteMs, status: 'open' };
          tx.set(db.doc(`invites/${id}`), invite);
          tx.update(socialRef, { botChallengeDay: day });
          return 1;
        }
        return 0;
      });
    } catch (e) {
      console.error('botFriendsPing failed for one player', p.id, e);
    }
  }
  return sent;
}
