import type { Firestore } from 'firebase-admin/firestore';
import { BotDoc, botActive, traitOf, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { botConfig } from '../../phaser-game/src/economy/botConfig';
import { BOT_REQUESTS_PER_PLAYER_PER_DAY, BOT_REQUESTS_WAITING_MAX, botRequestDue } from '../../phaser-game/src/economy/botFriends';
import { intoWindow } from '../../phaser-game/src/economy/botLife';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { freshSocial, friendCount, request, SOCIAL, SocialDoc } from '../../phaser-game/src/economy/social';
import { loadRoster } from './roster';

/**
 * Bot-sent friend requests (config/bots `friendRequests`, OFF by default; plan T3.1). After a player finishes a match
 * against a bot the eco function calls `queueBotRequests`; the 10-minute bot job calls `deliverBotRequests`. One doc per
 * (bot, player) pair, ever: `botRequests/{bot}__{uid}`, so a request is never repeated and a decline is remembered.
 */
export const REQUESTS_COL = 'botRequests';
export interface BotRequestDoc {
  bot: string;
  uid: string;
  due: number;
  status: 'queued' | 'sent' | 'skipped';
  at: number;
}
const refOf = (db: Firestore, bot: string, uid: string) => db.doc(`${REQUESTS_COL}/${bot}__${uid}`);

/** A finished match between `uid` and a bot, from the player's side. Best-effort: never throws. */
export interface BotFinished {
  botId: string;
  doc: BotDoc;
  humanWon: boolean;
  /** Player's score minus the bot's. */
  margin: number;
}

export async function queueBotRequests(db: Firestore, uid: string, finished: readonly BotFinished[], now: number): Promise<number> {
  if (!botConfig().friendRequests) return 0;
  let queued = 0;
  for (const f of finished) {
    const due = botRequestDue(traitOf(f.botId, f.doc), f.doc, uid, now, { won: f.humanWon, margin: f.margin });
    if (due === null) continue;
    try {
      await refOf(db, f.botId, uid).create({ bot: f.botId, uid, due, status: 'queued', at: now } satisfies BotRequestDoc);
      queued++;
    } catch {
      // Already asked (or decided not to) about this pair: once is all it ever gets.
    }
  }
  return queued;
}

/** Sends the requests that are due. Returns how many reached a player. Safe to re-run. */
export async function deliverBotRequests(db: Firestore, now: number, rng: () => number): Promise<number> {
  if (!botConfig().friendRequests) return 0;
  const roster = await loadRoster(db, now);
  const queued = await db.collection(REQUESTS_COL).where('status', '==', 'queued').limit(200).get();
  let sent = 0;
  for (const q of queued.docs) {
    const due = (q.get('due') as number) ?? 0;
    if (due > now) continue;
    const { bot, uid } = q.data() as BotRequestDoc;
    try {
      sent += await db.runTransaction(async (tx) => {
        const ref = q.ref;
        const cur = await tx.get(ref);
        if (cur.get('status') !== 'queued') return 0;
        const skip = () => (tx.update(ref, { status: 'skipped' }), 0);
        if (!roster.has(bot)) return skip();
        const [botSnap, botSocialSnap, humanSnap] = await tx.getAll(db.doc(`bots/${bot}`), db.doc(`social/${bot}`), db.doc(`social/${uid}`));
        if (!botSnap.exists || !humanSnap.exists) return skip();
        const d = upgradeBotDoc(bot, botSnap.data() as BotDoc, now);
        if (d.lapsed) return skip();
        const later = (t: number) => (tx.update(ref, { due: intoWindow(d, t, rng) }), 0);
        if (!botActive(d, now)) return later(now);
        const human = humanSnap.data() as SocialDoc;
        const day = Math.floor(now / DAY_MS);
        if (human.friends[bot] || human.requestsIn[bot]) return skip();
        if (friendCount(human) >= SOCIAL.maxFriends) return skip();
        // The caps: one bot request a day for a player, and not while a few are still unanswered.
        if ((human.botRequestDay === day && BOT_REQUESTS_PER_PLAYER_PER_DAY <= 1) || Object.keys(human.requestsIn).length >= BOT_REQUESTS_WAITING_MAX) return later((day + 1) * DAY_MS + 4 * 3_600_000);
        const mine = botSocialSnap.exists ? (botSocialSnap.data() as SocialDoc) : freshSocial('');
        const r = request(mine, bot, human, uid, now);
        if (!r.ok) return skip();
        tx.set(db.doc(`social/${bot}`), r.me);
        tx.set(db.doc(`social/${uid}`), { ...r.them, botRequestDay: day });
        tx.update(ref, { status: 'sent', sentAt: now });
        return 1;
      });
    } catch (e) {
      console.error('botRequests: one request failed', bot, uid, e);
    }
  }
  return sent;
}
