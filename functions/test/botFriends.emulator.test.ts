import { beforeAll, describe, expect, it } from 'vitest';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb, Timestamp } from 'firebase-admin/firestore';
import { BotDoc, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { LEGACY_BOT_IDS as BOT_IDS } from '../../phaser-game/src/economy/botIds';
import { applyBotGifts, BOT_GIFTS_PER_DAY, botGiftDue } from '../../phaser-game/src/economy/botFriends';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { freshSocial, Invite } from '../../phaser-game/src/economy/social';
import { LEGACY_BOT_CONFIG, setBotConfig } from '../../phaser-game/src/economy/botConfig';
import { resetBotConfigCache } from '../src/roster';
import { ensureBots } from '../src/botRoster';
import { runBotFriendsPing } from '../src/botFriends';

// Friend-after-match bot behaviour against the emulators.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const db = adminDb(initAdmin({ projectId: 'demo-stick-archer' }, 'botfriends-test'));
const HOUR = 3_600_000;

const loadBots = async () => {
  const out: Record<string, BotDoc> = {};
  for (const id of BOT_IDS) out[id] = upgradeBotDoc(id, (await db.doc(`bots/${id}`).get()).data() as BotDoc, Date.now());
  return out;
};

beforeAll(async () => {
  // These cases pin the original rules (one fixed UTC window per bot); botRealism.emulator.test.ts covers the new ones.
  await db.doc('config/bots').set({ ...LEGACY_BOT_CONFIG });
  resetBotConfigCache();
  setBotConfig(LEGACY_BOT_CONFIG);
  await ensureBots(db, Date.now());
});

describe('bot gifts', () => {
  it('stored bots produce a gift for a friendly player, once a day', async () => {
    const bots = await loadBots();
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS + 23 * HOUR; // late in the day: every window has opened
    const friends = Object.fromEntries(BOT_IDS.map((id) => [id, { since: 0 }]));
    const me = applyBotGifts({ ...freshSocial('AAAAAAAA'), friends }, 'player-1', bots, now);
    const due = BOT_IDS.filter((id) => botGiftDue(bots[id]!, id, 'player-1', now, false));
    expect(due.length).toBeGreaterThan(BOT_GIFTS_PER_DAY);
    expect(me.inbox.length).toBe(BOT_GIFTS_PER_DAY); // capped per day
    for (const g of me.inbox) expect(due).toContain(g.from);
    expect(applyBotGifts(me, 'player-1', bots, now + 60_000)).toBe(me);
  });
});

describe('botFriendsPing', () => {
  const playerAt = async (uid: string, botId: string, now: number, state: 'online' | 'match' = 'online') => {
    await db.doc(`social/${uid}`).set({ ...freshSocial('ZZZZZZZZ'), friends: { [botId]: { since: 0 } } });
    await db.doc(`presence/${uid}`).set({ name: 'Tester', state, at: Timestamp.fromMillis(now - 1000) });
  };
  const awakeBot = async () => {
    const bots = await loadBots();
    const id = BOT_IDS.find((b) => !bots[b]!.lapsed)!;
    const d = bots[id]!;
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS + (d.activeFrom * HOUR) + 30 * 60_000 + 40 * DAY_MS; // inside its window
    return { id, d, now };
  };

  it('sends one challenge from an online bot friend to an online player, and only one a day', async () => {
    const { id, now } = await awakeBot();
    await playerAt('pinger-1', id, now);
    expect(await runBotFriendsPing(db, now, () => 0)).toBeGreaterThanOrEqual(1);
    const invites = await db.collection('invites').where('to', '==', 'pinger-1').get();
    expect(invites.size).toBe(1);
    const inv = invites.docs[0]!.data() as Invite;
    expect(inv.from).toBe(id);
    expect(inv.status).toBe('open');
    expect(inv.room).toBe(`l:${invites.docs[0]!.id}`);
    expect(inv.expiresAt).toBe(now + 60_000);
    // re-running changes nothing: one open invite, and one bot challenge per day
    await runBotFriendsPing(db, now + 2 * 60_000, () => 0);
    await runBotFriendsPing(db, now + 70_000, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-1').get()).size).toBe(1);
  });

  it('never challenges a player who is in a match, or whose bot friend is asleep', async () => {
    const { id, d, now } = await awakeBot();
    await playerAt('pinger-2', id, now, 'match');
    await runBotFriendsPing(db, now, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-2').get()).size).toBe(0);
    await playerAt('pinger-3', id, now);
    const asleep = now + ((d.activeHours + 2) * HOUR);
    await db.doc('presence/pinger-3').set({ name: 'Tester', state: 'online', at: Timestamp.fromMillis(asleep - 1000) });
    await runBotFriendsPing(db, asleep, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-3').get()).size).toBe(0);
  });

  it('does not challenge a player who has their own invite open', async () => {
    const { id, now } = await awakeBot();
    await playerAt('pinger-5', id, now);
    await db.doc('social/pinger-5').update({ openInvite: { id: 'own1', expiresAt: now + 30_000 } });
    await runBotFriendsPing(db, now, () => 0);
    expect((await db.collection('invites').where('to', '==', 'pinger-5').get()).size).toBe(0);
    await db.doc('social/pinger-5').update({ openInvite: { id: 'own1', expiresAt: now - 1 } }); // expired: no longer blocks
    expect(await runBotFriendsPing(db, now, () => 0)).toBeGreaterThanOrEqual(1);
    expect((await db.collection('invites').where('to', '==', 'pinger-5').get()).size).toBe(1);
  });

  it('does nothing when the roll fails', async () => {
    const { id, now } = await awakeBot();
    await playerAt('pinger-4', id, now);
    await runBotFriendsPing(db, now, () => 0.999);
    expect((await db.collection('invites').where('to', '==', 'pinger-4').get()).size).toBe(0);
  });
});
