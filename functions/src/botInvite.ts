import { getFunctions } from 'firebase-admin/functions';
import type { Firestore } from 'firebase-admin/firestore';
import type { Invite } from '../../phaser-game/src/economy/social';

/** Seconds a bot takes to answer a challenge (3–12), and the share it accepts. */
export const BOT_INVITE_DELAY_S = (rng: () => number) => 3 + Math.floor(rng() * 10);
export const BOT_INVITE_ACCEPT = 0.85;

/** The delayed answer to a challenge sent to a bot, applied only to an open, unexpired invite. */
export async function answerBotInvite(db: Firestore, inviteId: string, now: number, rng: () => number): Promise<'accepted' | 'declined' | 'skipped'> {
  return db.runTransaction(async (tx) => {
    const ref = db.doc(`invites/${inviteId}`);
    const s = await tx.get(ref);
    if (!s.exists) return 'skipped';
    const inv = s.data() as Invite;
    if (inv.status !== 'open' || inv.expiresAt <= now) return 'skipped';
    const status = rng() < BOT_INVITE_ACCEPT ? 'accepted' : 'declined';
    tx.update(ref, { status });
    return status;
  });
}

/** Schedules the answer. Never throws: a queue problem just leaves the invite to expire like an unanswered one. */
export async function enqueueBotAnswer(inviteId: string, rng: () => number): Promise<void> {
  try {
    await getFunctions().taskQueue('locations/asia-south1/functions/botAnswerInvite').enqueue({ inviteId }, { scheduleDelaySeconds: BOT_INVITE_DELAY_S(rng) });
  } catch (e) {
    console.error('botAnswerInvite enqueue failed', e);
  }
}
