import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Bot, BotDoc, botBoardRow, fixDuplicateNames, makeBot, rebalanceSkill, resolvePlan, tickRoster, upgradeBotDoc, weeklyArcherChange } from '../../phaser-game/src/economy/bots';
import { HOUR_MS, planHour } from '../../phaser-game/src/economy/botLife';
import { joinHour, joinsOnDay, lapsesNow, makeGrownBot, newBotName, renamesNow, ROSTER_CAP } from '../../phaser-game/src/economy/botGrowth';
import { hashStr, mulberry32 } from '../../phaser-game/src/economy/hash';
import { DAY_MS } from '../../phaser-game/src/economy/economy';
import { BOT_BOARD_ALERT_SHARE } from '../../phaser-game/src/economy/botConfig';
import { PLAN_DOC, PlanDoc, readPlan } from './botPlan';
import { loadBotConfig, loadRoster, newBotId, resetRosterCache, ROSTER_DOC } from './roster';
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

/**
 * One hour of the bots' lives; returns how many bots changed.
 *  1. The matches planned for the previous hour are recorded on both bots (`bots/_plan`), then this hour's are planned.
 *     With `presenceMatch` off, the older rule plays them straight away instead.
 *  2. Once a week a bot may swap its main archer.
 *  3. With `rosterGrowth` on: a new account may join, a bot may stop playing for good, one may rename once.
 */
export async function runBotsTick(db: Firestore, now: number, rng: () => number) {
  const cfg = await loadBotConfig(db, now);
  await ensureBots(db, now);
  await ensureBotCodes(db, rng);
  const roster = await loadRoster(db, now);
  const snaps = await db.getAll(...roster.ids.map((id) => db.doc(`bots/${id}`)));
  let bots: Bot[] = snaps.filter((s) => s.exists).map((s) => ({ id: s.id, doc: upgradeBotDoc(s.id, s.data() as BotDoc, now) }));
  const docs = new Map(bots.map((b) => [b.id, b.doc]));
  const changed = new Set<string>();
  const apply = (list: Bot[]) => list.forEach((b) => (docs.set(b.id, b.doc), changed.add(b.id)));
  // Once per bot: its place on the whole skill scale, with a record that agrees (bots.ts rebalanceSkill).
  for (const [id, doc] of docs) {
    const next = rebalanceSkill(doc);
    if (next !== doc) apply([{ id, doc: next }]);
  }
  bots = [...docs].map(([id, doc]) => ({ id, doc }));
  const hour = Math.floor(now / HOUR_MS) * HOUR_MS;

  let plan: PlanDoc | null = null;
  let writePlan: PlanDoc | null = null;
  if (cfg.presenceMatch) {
    plan = await readPlan(db);
    if (plan?.hour === hour) writePlan = null; // this hour already ran
    else {
      if (plan && plan.hour === hour - HOUR_MS && !plan.resolved) apply(resolvePlan(bots, plan.slots));
      // The hour's matches are decided from the bots as they are after the last hour's were recorded.
      bots = [...docs].map(([id, doc]) => ({ id, doc }));
      writePlan = { hour, slots: planHour(bots, hour), resolved: false };
    }
  } else apply(tickRoster(bots, now, rng));

  for (const [id, doc] of docs) {
    const next = weeklyArcherChange(doc, now);
    if (next !== doc) apply([{ id, doc: next }]);
  }

  const created: { id: string; doc: BotDoc }[] = [];
  if (cfg.rosterGrowth) {
    for (const [id, doc] of docs) {
      if (lapsesNow(doc, now)) apply([{ id, doc: { ...doc, lapsed: true, lastSeen: now - Math.floor(rng() * 3) * HOUR_MS } }]);
      else if (renamesNow(doc, now)) {
        const taken = new Set([...docs.values()].map((d) => d.name));
        const name = newBotName(mulberry32(hashStr(`${id}|rename`)), taken);
        apply([{ id, doc: { ...doc, name, renamedAt: now, seedKey: doc.seedKey ?? `${doc.name}|${doc.country}` } }]);
      }
    }
    const joined = await maybeJoin(db, now, rng, docs, hour);
    if (joined) created.push(joined);
  }

  const batch = db.batch();
  for (const id of changed) {
    const doc = docs.get(id)!;
    batch.set(db.doc(`bots/${id}`), doc);
    const row = botBoardRow(doc, now);
    if (row) batch.set(db.doc(`leaderboards/${weekKey(now)}/players/${id}`), row);
  }
  if (writePlan) batch.set(db.doc(PLAN_DOC), writePlan);
  if (changed.size || writePlan) await batch.commit();
  // A board that is mostly bots looks like one: leave a structured warning a log-based alert can match.
  try {
    const top = await db.collection(`leaderboards/${weekKey(now)}/players`).orderBy('coins', 'desc').limit(20).get();
    const mine = top.docs.filter((d) => docs.has(d.id)).length;
    if (top.size >= 10 && mine / top.size > BOT_BOARD_ALERT_SHARE) console.warn(JSON.stringify({ severity: 'WARNING', event: 'bot_board_share', message: `bots hold ${mine} of the top ${top.size}`, week: weekKey(now), bots: mine, top: top.size }));
  } catch (e) {
    console.error('bot board share check failed (non-fatal)', e);
  }
  console.log(`botsTick: ${changed.size}/${docs.size} bots changed, ${writePlan?.slots.length ?? 0} matches planned${created.length ? `, ${created.length} joined` : ''}`);
  return changed.size;
}

/** A new account on the days the dice say so, at its hour, while the roster is under its cap. Returns it when one joined. */
async function maybeJoin(db: Firestore, now: number, rng: () => number, docs: Map<string, BotDoc>, hour: number): Promise<{ id: string; doc: BotDoc } | null> {
  const day = Math.floor(now / DAY_MS);
  if (!joinsOnDay(day) || new Date(hour).getUTCHours() !== joinHour(day) || docs.size >= ROSTER_CAP) return null;
  const rosterRef = db.doc(ROSTER_DOC);
  const id = newBotId();
  const names = [...docs.values()].map((d) => d.name);
  const doc = makeGrownBot(now, rng, new Set(names), names);
  const ok = await db.runTransaction(async (tx) => {
    const cur = await tx.get(rosterRef);
    const ids = (cur.get('ids') as string[]) ?? [];
    if (cur.get('lastJoinDay') === day || ids.length >= ROSTER_CAP) return false; // a re-run of the hour, or another instance, got there first
    tx.set(db.doc(`bots/${id}`), doc);
    tx.update(rosterRef, { ids: [...ids, id], lastJoinDay: day, v: 1 });
    return true;
  });
  if (!ok) return null;
  resetRosterCache();
  docs.set(id, doc);
  return { id, doc };
}
