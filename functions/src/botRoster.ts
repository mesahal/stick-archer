import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Bot, BOT_COUNT, BotDoc, botBoardRow, fixDuplicateNames, makeBot, tickRoster, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { loadRoster } from './roster';
import { weekKey } from '../../phaser-game/src/economy/league';
import { freshSocial, newCode } from '../../phaser-game/src/economy/social';

/**
 * Server bot accounts (economy/bots.ts): creates any of the 60 that don't exist yet (first deploy,
 * or a roster grown later), brings stored ones to the current shape, and renames a later duplicate.
 * Ids and starting records are fixed, so this is safe to repeat.
 */
export async function ensureBots(db: Firestore, now: number) {
  const roster = await loadRoster(db, now);
  const refs = roster.ids.map((id) => db.doc(`bots/${id}`));
  const snaps = await db.getAll(...refs);
  const batch = db.batch();
  let writes = 0;
  const have: Bot[] = [];
  snaps.forEach((s, n) => {
    if (!s.exists) {
      const bot = makeBot(n, now, roster.ids[n]);
      batch.set(refs[n]!, bot.doc);
      have.push(bot);
      writes++;
      return;
    }
    const raw = s.data() as BotDoc;
    const doc = upgradeBotDoc(s.id, raw, now);
    have.push({ id: s.id, doc });
    // A stored bot from before profiles gets its past once; progress never moves.
    if (doc !== raw) {
      batch.set(refs[n]!, doc);
      writes++;
    }
  });
  // Two bots must never share a name (the first roster had two "NightShot").
  for (const fixed of fixDuplicateNames(have, roster.ids)) {
    batch.set(db.doc(`bots/${fixed.id}`), fixed.doc);
    writes++;
  }
  if (writes) await batch.commit();
}

/**
 * Gives every bot a friend code, like a player's: `social/<bot>.code` and `codes/<code>` -> { uid }. A bot that has one
 * is left alone, so the codes are stable and a second run writes nothing. Run from the hourly tick, not on every bot
 * match (it reads 60 social docs). An existing social doc (a friendship already made) keeps everything but the code.
 */
export async function ensureBotCodes(db: Firestore, rng: () => number) {
  for (const id of (await loadRoster(db)).ids) {
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`social/${id}`);
      const snap = await tx.get(ref);
      if (snap.get('code')) return;
      let code = '';
      for (let i = 0; i < 8 && !code; i++) {
        const c = newCode(rng);
        if (!(await tx.get(db.doc(`codes/${c}`))).exists) code = c;
      }
      if (!code) return; // 8 collisions in 32^8: try again next hour
      tx.set(db.doc(`codes/${code}`), { uid: id });
      if (snap.exists) tx.update(ref, { code });
      else tx.set(ref, freshSocial(code));
    });
  }
}

export async function loadBots(db: Firestore, tx: Transaction): Promise<Bot[]> {
  const now = Date.now();
  const snaps = await tx.getAll(...(await loadRoster(db)).ids.map((id) => db.doc(`bots/${id}`)));
  return snaps.filter((s) => s.exists).map((s) => ({ id: s.id, doc: upgradeBotDoc(s.id, s.data() as BotDoc, now) }));
}

/** One hour of the bots' lives (economy/bots.ts tickRoster); returns how many bots changed. */
export async function runBotsTick(db: Firestore, now: number, rng: () => number) {
  await ensureBots(db, now);
  await ensureBotCodes(db, rng);
  const snaps = await db.getAll(...(await loadRoster(db, now)).ids.map((id) => db.doc(`bots/${id}`)));
  const bots = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, doc: upgradeBotDoc(s.id, s.data() as BotDoc, now) }));
  const changed = tickRoster(bots, now, rng);
  const batch = db.batch();
  for (const b of changed) {
    batch.set(db.doc(`bots/${b.id}`), b.doc);
    const row = botBoardRow(b.doc, now);
    if (row) batch.set(db.doc(`leaderboards/${weekKey(now)}/players/${b.id}`), row);
  }
  if (changed.length) await batch.commit();
  console.log(`botsTick: ${changed.length}/${BOT_COUNT} bots played`);
  return changed.length;
}
