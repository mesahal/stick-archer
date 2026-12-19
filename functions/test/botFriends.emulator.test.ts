import { beforeAll, describe, expect, it } from 'vitest';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { BOT_IDS, BotDoc, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { applyBotGifts, botGiftDue } from '../../phaser-game/src/economy/botFriends';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { freshSocial } from '../../phaser-game/src/economy/social';
import { ensureBots } from '../src/botRoster';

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
  await ensureBots(db, Date.now());
});

describe('bot gifts', () => {
  it('stored bots produce a gift for a friendly player, once a day', async () => {
    const bots = await loadBots();
    const now = Math.floor(Date.now() / DAY_MS) * DAY_MS + 23 * HOUR; // late in the day: every window has opened
    const friends = Object.fromEntries(BOT_IDS.map((id) => [id, { since: 0 }]));
    const me = applyBotGifts({ ...freshSocial('AAAAAAAA'), friends }, 'player-1', bots, now);
    const expected = BOT_IDS.filter((id) => botGiftDue(bots[id]!, id, 'player-1', now, false));
    expect(me.inbox.map((g) => g.from).sort()).toEqual(expected.slice(-50).sort());
    expect(applyBotGifts(me, 'player-1', bots, now + 60_000)).toBe(me);
  });
});
