import { randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import * as authV1 from 'firebase-functions/v1';
import { BotDoc, traitOf, botBoardRow, botPower, botPresence, recordBotMatch, slotOf, upgradeBotDoc } from '../../phaser-game/src/economy/bots';
import { loadPlanSlots } from './botPlan';
import { applyBotGifts, botAnswer, parseAfter } from '../../phaser-game/src/economy/botFriends';
import { ensureBots, loadBots, runBotsTick } from './botRoster';
import { botsPaused, loadBotConfig, loadRoster } from './roster';
import { runBotFriendsPing } from './botFriends';
import { BotFinished, queueBotRequests } from './botRequests';
import { answerBotInvite, enqueueBotAnswer } from './botInvite';
import { PRESENCE_STALE_MS, pushRecent } from '../../phaser-game/src/economy/profile';
import { profileOfBot, profileOfPlayer } from '../../phaser-game/src/economy/profileBuild';
import type { MatchDoc } from '../../phaser-game/src/economy/anticheat';
import { boardPhoto, LeaderRow, weekKey } from '../../phaser-game/src/economy/league';
import { LoadoutClaim, signLoadout } from '../../phaser-game/src/economy/loadout';
import { ArgError, botsNeeded, EcoRequest, FinishedMatch, isStaleDevice, matchIdsNeeded, matchKeyOf, OTHER_DEVICE, runAction, transferredState } from '../../phaser-game/src/economy/protocol';
import { readConfig } from '../../phaser-game/src/economy/guard';
import { readTunables, setLiveTunables } from '../../phaser-game/src/economy/tunables';
import { checkIntegrity } from './integrity';
import { freshSocial, Invite, newCode, respond, SocialDoc } from '../../phaser-game/src/economy/social';
import { runSocial, SOCIAL_ACTIONS, socialTarget } from '../../phaser-game/src/economy/socialServer';
import { accountHash, clawback, PurchaseDoc } from '../../phaser-game/src/economy/purchases';
import { powerOf } from '../../phaser-game/src/economy/stats';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';
import { photonAuthResult } from './photonAuth';
import { adminCall } from './admin';
import { previousDay, rollupDay, scanCatalog } from './stats';
import { matchFromStore, matchToStore } from './matchStore';
import { adsConfig, adsMode, getVerifierKeys, verifyAdSignature } from './ads';
import { emulatorPlayApi, ledgerId, PlayApi, playApiFromSecret, PurchaseRefused, verifyPurchase } from './billing';

initializeApp();
const db = getFirestore();
const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;
const TICKET_MS = 5 * 60_000;
/** ECDSA P-256 private JWK for signed loadouts. Emulator: functions/.secret.local (dev key). */
const LOADOUT_KEY = defineSecret('LOADOUT_PRIVATE_JWK');
/** Shared with the Photon dashboard (Custom Authentication key `secret`), so only Photon can ask. */
const PHOTON_SECRET = defineSecret('PHOTON_AUTH_SECRET');
/** Service-account JSON for the Play Developer API (Play Console → API access). Emulator: unset → the test fake. */
const PLAY_ACCOUNT = defineSecret('GOOGLE_PLAY_SERVICE_ACCOUNT');
const playApi = (): PlayApi | null => {
  const real = playApiFromSecret(PLAY_ACCOUNT.value() || '');
  return real ?? (process.env.FUNCTIONS_EMULATOR === 'true' ? emulatorPlayApi() : null);
};

/** The stored doc carries a Firestore `updatedAt`; clients get the plain snapshot. */
function stripTs(s: EcoSnapshot & { updatedAt?: unknown }): EcoSnapshot {
  const { updatedAt: _ts, ...rest } = s;
  return rest;
}

/** Public card on presence/{uid}: written by the server so a modified client can't fake its level. */
async function publishCard(uid: string, s: EcoSnapshot) {
  const level = s.eco.archers[s.character]?.level ?? 1;
  await db.doc(`presence/${uid}`).set({ level: s.level, archer: s.character, power: powerOf(s.character, level) }, { merge: true });
}

/** Friends, gifts and invites: one transaction over both players' social docs (socialServer.ts). */
async function socialCall(uid: string, req: EcoRequest) {
  const t = socialTarget(req);
  const roster = await loadRoster(db);
  await loadBotConfig(db);
  const plan = await loadPlanSlots(db);
  return db.runTransaction(async (tx) => {
    const ecoSnap = await tx.get(db.doc(`economy/${uid}`));
    const ecoNow = ecoSnap.exists ? (ecoSnap.data() as EcoSnapshot) : null;
    // One device per account: a replaced device can't befriend, gift or challenge either.
    if (isStaleDevice(ecoNow, req)) return { result: { ok: false, reason: OTHER_DEVICE, otherDevice: true }, state: ecoNow! };
    const mineSnap = await tx.get(db.doc(`social/${uid}`));
    const presence = await tx.get(db.doc(`presence/${uid}`));
    let otherUid: string | null = t.uid ?? null;
    let invite: Invite | null = null;
    if (t.code) {
      const c = await tx.get(db.doc(`codes/${t.code}`));
      otherUid = c.exists ? (c.get('uid') as string) : null;
    }
    if (t.inviteId) {
      const i = await tx.get(db.doc(`invites/${t.inviteId}`));
      invite = i.exists ? (i.data() as Invite) : null;
      if (invite) otherUid = invite.from === uid ? invite.to : invite.from;
    }
    const otherSnap = otherUid ? await tx.get(db.doc(`social/${otherUid}`)) : null;
    const mine = mineSnap.exists ? (mineSnap.data() as SocialDoc) : null;
    let freshCode: string | null = null;
    if (!mine?.code) {
      for (let i = 0; i < 5 && !freshCode; i++) {
        const c = newCode(rng);
        if (!(await tx.get(db.doc(`codes/${c}`))).exists) freshCode = c;
      }
    }
    // Bots I asked, befriended or am about to ask: their answers may be due and their presence needs a top-up.
    const botNow = Date.now();
    const botIds = [...new Set([...Object.keys(mine?.requestsOut ?? {}), ...Object.keys(mine?.friends ?? {}), ...(otherUid ? [otherUid] : [])])].filter((id) => roster.has(id));
    const botSnaps = botIds.length ? await tx.getAll(...botIds.map((id) => db.doc(`bots/${id}`)), ...botIds.map((id) => db.doc(`social/${id}`))) : [];
    const botDocs: Record<string, BotDoc> = {};
    const botSocial: Record<string, SocialDoc> = {};
    botIds.forEach((id, i) => {
      const b = botSnaps[i]!;
      if (b.exists) botDocs[id] = upgradeBotDoc(id, b.data() as BotDoc, botNow);
      const sc = botSnaps[botIds.length + i]!;
      botSocial[id] = sc.exists ? (sc.data() as SocialDoc) : freshSocial('');
    });
    // Answers that are due: accept/decline through the same transform a human's answer uses.
    let mineNow = mine;
    const botWrites: Record<string, BotDoc> = {};
    const socialWrites: Record<string, SocialDoc> = {};
    for (const id of botIds) {
      const d = botDocs[id];
      const p = d?.pending[uid];
      if (!d || !p || p.at > botNow || p.answer === 'ignore' || !mineNow) continue;
      const r = respond(botSocial[id]!, id, mineNow, uid, p.answer === 'accept', botNow);
      const { [uid]: _gone, ...rest } = d.pending;
      botWrites[id] = { ...d, pending: rest };
      if (r.ok) {
        botSocial[id] = r.me;
        mineNow = r.them;
        socialWrites[id] = r.me;
      }
    }
    // Gifts my bot friends have sent today.
    if (mineNow) {
      const withGifts = applyBotGifts(mineNow, uid, botDocs, botNow);
      if (withGifts !== mineNow) mineNow = withGifts;
    }
    const out = runSocial(ecoSnap.exists ? (ecoSnap.data() as EcoSnapshot) : null, uid, req, Date.now(), rng, {
      mine: mineNow,
      other: otherUid && botSocial[otherUid] ? botSocial[otherUid]! : otherSnap?.exists ? (otherSnap.data() as SocialDoc) : null,
      otherUid,
      invite,
      inviteId: t.inviteId ?? null,
      freshCode,
      myName: (presence.get('name') as string | undefined) ?? '',
    });
    const finalMine = out.social[uid] ?? mineNow;
    // A new request to a bot: decide its answer now and keep it on the bot until it is due.
    const res = out.result as { ok?: boolean; friends?: boolean };
    if (req.action === 'friendRequest' && otherUid && botDocs[otherUid] && res.ok && !res.friends) {
      const d = botWrites[otherUid] ?? botDocs[otherUid]!;
      botWrites[otherUid] = {
        ...d,
        pending: { ...d.pending, [uid]: botAnswer(traitOf(otherUid, botDocs[otherUid]!), uid, botDocs[otherUid]!, botNow, parseAfter((req.args as { after?: unknown } | undefined)?.after)) },
      };
    }
    tx.set(db.doc(`economy/${uid}`), { ...out.state, updatedAt: FieldValue.serverTimestamp() });
    for (const [id, d] of Object.entries(out.social)) tx.set(db.doc(`social/${id}`), d);
    // A lazily applied answer that runSocial's own writes did not already carry.
    for (const [id, sc] of Object.entries(socialWrites)) if (!(id in out.social)) tx.set(db.doc(`social/${id}`), sc);
    if (mineNow && mineNow !== mine && !(uid in out.social)) tx.set(db.doc(`social/${uid}`), mineNow);
    for (const [id, d] of Object.entries(botWrites)) tx.set(db.doc(`bots/${id}`), d);
    // Presence of my bot friends: online inside their window, otherwise stamped with their real last-seen time.
    for (const id of Object.keys(finalMine?.friends ?? {})) {
      const d = botDocs[id];
      if (!d) continue;
      const p = botPresence(d, botNow, slotOf(plan, id, botNow));
      tx.set(db.doc(`presence/${id}`), { name: d.name, state: p.state === 'match' ? 'match' : 'online', at: Timestamp.fromMillis(p.lastSeen), level: d.level, archer: d.character, power: botPower(d) });
    }
    // A challenge to a bot that is in its play window: played locally against the AI (room `l:…`) and answered
    // after a short delay. Outside its window nothing changes: the invite just expires, like an offline friend's.
    let botInviteId: string | null = null;
    if (out.invite && botDocs[out.invite.doc.to] && botPresence(botDocs[out.invite.doc.to]!, botNow).state === 'online') {
      botInviteId = out.invite.id;
      out.invite.doc.room = `l:${out.invite.id}`;
      (out.result as { room?: string }).room = out.invite.doc.room;
    }
    if (out.invite) tx.set(db.doc(`invites/${out.invite.id}`), out.invite.doc);
    if (out.newCode) tx.set(db.doc(`codes/${out.newCode}`), { uid });
    return { result: out.result, state: out.state, botInviteId };
  });
}

/** How many rows beat this player's coins on this week's board, plus one; null without a row. */
async function weekRankOf(uid: string, now: number): Promise<number | null> {
  const col = db.collection(`leaderboards/${weekKey(now)}/players`);
  const row = await col.doc(uid).get();
  if (!row.exists) return null;
  const ahead = await col.where('coins', '>', row.get('coins') as number).count().get();
  return ahead.data().count + 1;
}

/** Another player's profile: one function, one shape, for humans and bots alike (read-only). */
async function profileCall(uid: string, req: EcoRequest, linked: boolean) {
  const now = Date.now();
  const target = (req.args as { uid?: unknown } | undefined)?.uid;
  const mine = await db.doc(`economy/${uid}`).get();
  const state = mine.exists ? stripTs(mine.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, now, rng, linked).state;
  const notFound = { result: { ok: false, reason: 'Player not found' }, state };
  if (typeof target !== 'string' || !target || target.length > 128 || target.includes('/')) return notFound;
  const weekRank = await weekRankOf(target, now);
  if ((await loadRoster(db)).has(target)) {
    const snap = await db.doc(`bots/${target}`).get();
    if (!snap.exists) return notFound;
    await loadBotConfig(db, now);
    return { result: { ok: true, profile: profileOfBot(target, upgradeBotDoc(target, snap.data() as BotDoc, now), { now, weekRank, slot: slotOf(await loadPlanSlots(db, now), target, now) }) }, state };
  }
  const [eco, prof, presence, row, user] = await Promise.all([
    db.doc(`economy/${target}`).get(),
    db.doc(`profiles/${target}`).get(),
    db.doc(`presence/${target}`).get(),
    db.doc(`leaderboards/${weekKey(now)}/players/${target}`).get(),
    getAuth().getUser(target).catch(() => null),
  ]);
  if (!eco.exists || !user) return notFound;
  const at = (presence.get('at') as FirebaseFirestore.Timestamp | undefined)?.toMillis() ?? 0;
  const fresh = now - at < PRESENCE_STALE_MS;
  const profile = profileOfPlayer(target, stripTs(eco.data() as EcoSnapshot), {
    name: String(prof.get('displayName') || presence.get('name') || 'Archer').slice(0, 24),
    photo: boardPhoto(row.get('photo')),
    country: String(prof.get('country') ?? ''),
    joinedAt: user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : now,
    weekRank,
    presence: { state: fresh ? (presence.get('state') === 'match' ? 'match' : 'online') : 'offline', lastSeen: at },
    linked: user.providerData.some((p) => p.providerId === 'google.com'),
  });
  return { result: { ok: true, profile }, state };
}

// Same region as the Firestore database (asia-south1, Mumbai). maxInstances caps the bill if traffic
// or a bug ever spikes: extra calls queue or fail instead of scaling without limit.
export const eco = onCall({ region: 'asia-south1', maxInstances: 10, enforceAppCheck: false, secrets: [LOADOUT_KEY, PLAY_ACCOUNT] }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first');
  // An admin ban (bans/{uid}, set from the admin panel) stops every action, whatever token the app holds.
  if ((await db.doc(`bans/${uid}`).get()).exists) throw new HttpsError('permission-denied', 'This account is suspended');
  const linked = request.auth?.token.firebase?.sign_in_provider === 'google.com';
  const req = (request.data ?? {}) as EcoRequest;
  const ref = db.doc(`economy/${uid}`);
  const roster = await loadRoster(db);
  if (botsNeeded(req)) await loadBotConfig(db);

  if (req.action === 'transferOut') {
    const ticket = randomUUID();
    await db.doc(`transfers/${ticket}`).set({ from: uid, expiresAt: Date.now() + TICKET_MS });
    return { result: { ok: true, ticket }, state: null };
  }
  if (req.action === 'transferIn') {
    const ticket = typeof (req.args as { ticket?: unknown })?.ticket === 'string' ? (req.args as { ticket: string }).ticket : '';
    if (!ticket) throw new HttpsError('invalid-argument', 'bad ticket');
    return db.runTransaction(async (tx) => {
      const tRef = db.doc(`transfers/${ticket}`);
      const t = await tx.get(tRef);
      if (!t.exists || (t.get('expiresAt') as number) < Date.now()) throw new HttpsError('failed-precondition', 'Ticket expired');
      const from = t.get('from') as string;
      const src = await tx.get(db.doc(`economy/${from}`));
      const dest = await tx.get(ref);
      const into = (dest.exists ? dest.data() : null) as EcoSnapshot | null;
      const moved = src.exists && from !== uid ? transferredState(src.data() as EcoSnapshot, into) : null;
      if (moved) {
        tx.set(ref, { ...moved, updatedAt: FieldValue.serverTimestamp() });
        tx.delete(src.ref);
      }
      tx.delete(tRef);
      const state = moved ?? into ?? runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state;
      return { result: { ok: true }, state: stripTs(state) };
    });
  }

  if (req.action === 'profile') return profileCall(uid, req, linked);

  try {
    if (SOCIAL_ACTIONS.has(req.action)) {
      const { botInviteId, ...s } = await socialCall(uid, req);
      await publishCard(uid, s.state);
      if (botInviteId) await enqueueBotAnswer(botInviteId, rng);
      return s;
    }
    if (botsNeeded(req)) await ensureBots(db, Date.now());
    // The Google photo for a board row (league.ts boardPhoto): the token's picture, else the Google
    // provider entry (a guest who linked Google may have no top-level photo). Once per call.
    let photo: Promise<string | null> | null = null;
    const boardPhotoOf = () =>
      (photo ??= !linked
        ? Promise.resolve(null)
        : Promise.resolve(
            boardPhoto(request.auth?.token.picture) ??
              getAuth()
                .getUser(uid)
                .then((u) => boardPhoto(u.providerData.find((p) => p.providerId === 'google.com')?.photoURL))
                .catch(() => null),
          ));
    // Anti-cheat v2: settings, and the Play Integrity verdict for a match start (decoded outside
    // the transaction — it's a network call and must not be retried with it).
    const [acSnap, ecoCfgSnap] = await db.getAll(db.doc('config/anticheat'), db.doc('config/economy'));
    const cfg = readConfig(acSnap!.data());
    // The owner-editable numbers (admin panel); missing or invalid means the defaults the game ships with.
    const tunables = readTunables(ecoCfgSnap!.data());
    setLiveTunables(tunables); // statsFor (matchmaking Power) reads the same numbers the players are shown
    const integrityArg = (req.args ?? {}) as { integrity?: string };
    const integrity = req.action === 'startMatch' && cfg.integrity !== 'off'
      ? await checkIntegrity(integrityArg.integrity, uid, matchKeyOf(req), Date.now())
      : undefined;
    // Real-money purchase: ask Google Play first (a network call, so outside the transaction).
    let redeem: { productId: string; token: string } | null = null;
    if (req.action === 'redeemPurchase') {
      const a = (req.args ?? {}) as { productId?: unknown; token?: unknown };
      const token = typeof a.token === 'string' ? a.token : '';
      if (typeof a.productId !== 'string' || !token || token.length > 4096) throw new HttpsError('invalid-argument', 'bad purchase');
      const refuse = async (reason: string) => {
        const snap = await ref.get();
        const state = snap.exists ? stripTs(snap.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state;
        return { result: { ok: false, reason }, state };
      };
      const play = playApi();
      if (!play) return refuse('Purchases are not available yet');
      try {
        await verifyPurchase(play, a.productId, token, uid);
      } catch (e) {
        if (e instanceof PurchaseRefused) return refuse(e.message);
        throw e;
      }
      redeem = { productId: a.productId, token };
    }
    // Rewarded ads: the one-time ticket id for an ad, and the check that the ad network confirmed it.
    let ad: { ticketId?: string; earned?: boolean } | undefined;
    if (req.action === 'requestAdTicket') ad = { ticketId: randomUUID() };
    if (req.action === 'grantAdReward') {
      const id = typeof (req.args as { ticketId?: unknown } | undefined)?.ticketId === 'string' ? (req.args as { ticketId: string }).ticketId : '';
      if (!id || id.length > 64) throw new HttpsError('invalid-argument', 'bad ticket');
      const earned = await db.doc(`adEarned/${id}`).get();
      const mine = earned.exists && earned.get('accountHash') === (await accountHash(uid)) && (earned.get('expireAt') as number) > Date.now();
      if (!mine) {
        // Not confirmed yet (the app retries for a few seconds), or not this account's ticket: nothing changes.
        const snap = await ref.get();
        const state = snap.exists ? stripTs(snap.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state;
        return { result: { ok: false, pending: true, reason: 'Ad not confirmed yet' }, state };
      }
      ad = { ticketId: id, earned: true };
    }
    // Last week's league prize: the player's place on that week's closed board, read here (a count query, so
    // outside the transaction). The engine decides whether it can be paid (economy/league.ts LEAGUE_PRIZES).
    let league: { week: number; rank: number; wins: number } | undefined;
    if (req.action === 'claimLeaguePrize') {
      const week = Number((req.args as { week?: unknown } | undefined)?.week);
      if (Number.isInteger(week) && week >= 0 && week <= 1_000_000) {
        const col = db.collection(`leaderboards/w${week}/players`);
        const mine = await col.doc(uid).get();
        if (mine.exists) {
          const coins = (mine.get('coins') as number | undefined) ?? 0;
          const ahead = await col.where('coins', '>', coins).count().get();
          league = { week, rank: ahead.data().count + 1, wins: (mine.get('wins') as number | undefined) ?? 0 };
        }
      }
    }
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as EcoSnapshot) : null;
      // The owner clears a cheat flag by deleting flags/{uid}.
      const flagCleared = prev?.flag ? !(await tx.get(db.doc(`flags/${uid}`))).exists : false;
      // Anti-cheat: the matches/* docs this call needs (held wins, online registration/reports).
      const ids = matchIdsNeeded(prev, req);
      const docs = await Promise.all(ids.map((id) => tx.get(db.doc(`matches/${id}`))));
      const matches = Object.fromEntries(ids.map((id, i) => [id, docs[i]!.exists ? matchFromStore(docs[i]!.data()!) : null]));
      const bots = botsNeeded(req) ? await loadBots(db, tx) : undefined;
      // A challenge to a friend the server plays: only bots already on my friend list may be asked for by id.
      const friendBotIds = req.action === 'startMatch' && typeof (req.args as { friendBot?: unknown } | undefined)?.friendBot === 'string'
        ? Object.keys(((await tx.get(db.doc(`social/${uid}`))).get('friends') ?? {}) as object).filter((id) => roster.has(id))
        : undefined;
      const ledgerSnap = redeem ? await tx.get(db.doc(`purchases/${ledgerId(redeem.token)}`)) : null;
      const purchase = redeem ? { ledger: ledgerSnap!.exists ? (ledgerSnap!.data() as PurchaseDoc) : null } : undefined;
      const now = Date.now();
      const r = runAction(prev, uid, req, now, rng, linked, { matches, bots, friendBotIds, config: cfg, tunables, integrity, flagCleared, purchase, ad, league });
      // Weekly leaderboard: ranked by the coins verified online wins (and capped bot wins) paid (economy/league.ts). Reads before any write.
      let board: { ref: FirebaseFirestore.DocumentReference; row: LeaderRow } | null = null;
      if (r.rankedWins > 0) {
        const bRef = db.doc(`leaderboards/${weekKey(now)}/players/${uid}`);
        const [row, pres, pic] = await Promise.all([tx.get(bRef), tx.get(db.doc(`presence/${uid}`)), boardPhotoOf()]);
        const name = ((pres.get('name') as string | undefined) ?? '').slice(0, 24) || 'Archer';
        const wins = ((row.get('wins') as number | undefined) ?? 0) + r.rankedWins;
        const coins = ((row.get('coins') as number | undefined) ?? 0) + r.rankedCoins;
        board = { ref: bRef, row: { name, coins, wins, level: r.state.level, archer: r.state.character, at: now, photo: pic } };
      }
      // Server bots this call finished matches with: their records move exactly like a player's.
      const botIds = [...new Set(r.botResults.map((b) => b.botId))].filter((id) => roster.has(id));
      const botSnaps = botIds.length ? await tx.getAll(...botIds.map((id) => db.doc(`bots/${id}`))) : [];
      const botWrites: { id: string; doc: BotDoc }[] = [];
      // Names for the history rings (reads happen before any write).
      const meName = r.finished.length || r.botResults.length
        ? (((await tx.get(db.doc(`presence/${uid}`))).get('name') as string | undefined) ?? '').slice(0, 24) || 'Archer'
        : 'Archer';
      const oppUids = [...new Set(r.finished.map((f) => f.opponentUid).filter((u): u is string => !!u))];
      const oppPresence = oppUids.length ? await tx.getAll(...oppUids.map((u) => db.doc(`presence/${u}`))) : [];
      const oppNames: Record<string, string> = {};
      oppPresence.forEach((p, i) => { oppNames[oppUids[i]!] = ((p.get('name') as string | undefined) ?? '').slice(0, 24) || 'Archer'; });
      const botNames: Record<string, string> = {};
      botSnaps.forEach((s, i) => {
        if (!s.exists) return;
        let d = upgradeBotDoc(s.id, s.data() as BotDoc, now);
        botNames[botIds[i]!] = d.name;
        for (const b of r.botResults) if (b.botId === botIds[i]) d = recordBotMatch(d, b.botWon, now, { opponent: meName, scores: [b.scores[1], b.scores[0]] });
        botWrites.push({ id: botIds[i]!, doc: d });
      });
      const nameOf = (f: FinishedMatch) => (f.botId ? botNames[f.botId] : oppNames[f.opponentUid ?? '']) ?? 'Archer';
      const state = r.finished.length
        ? { ...r.state, recent: r.finished.reduce((ring, f) => pushRecent(ring, { opponent: nameOf(f), scores: f.scores, won: f.won, at: f.at }), r.state.recent) }
        : r.state;
      tx.set(ref, { ...state, updatedAt: FieldValue.serverTimestamp() });
      // The replaced device listens to this doc and leaves at once (even mid-match).
      if (req.action === 'claimDevice' && r.state.device) tx.set(db.doc(`devices/${uid}`), { device: r.state.device, at: now });
      if (board) tx.set(board.ref, board.row);
      for (const b of botWrites) {
        tx.set(db.doc(`bots/${b.id}`), b.doc);
        const row = botBoardRow(b.doc, now);
        if (row) tx.set(db.doc(`leaderboards/${weekKey(now)}/players/${b.id}`), row);
      }
      for (const [id, d] of Object.entries(r.matchWrites)) tx.set(db.doc(`matches/${id}`), matchToStore(d));
      for (const [token, d] of Object.entries(r.purchaseWrites ?? {})) tx.set(db.doc(`purchases/${ledgerId(token)}`), d);
      if (r.adEarnedConsumed) tx.delete(db.doc(`adEarned/${r.adEarnedConsumed}`));
      if (r.newFlag) tx.set(db.doc(`flags/${uid}`), { reason: r.newFlag.reason, at: now, until: r.newFlag.until });
      // For bot-sent friend requests (botRequests.ts): who the player just finished against, from the player's side.
      const botFinished: BotFinished[] = r.botResults.flatMap((b) => {
        const doc = botWrites.find((w) => w.id === b.botId)?.doc;
        return doc ? [{ botId: b.botId, doc, humanWon: !b.botWon, margin: b.scores[0] - b.scores[1] }] : [];
      });
      return { result: r.result, state, botFinished };
    });
    // Consume after the credit is committed (best-effort: a failure never undoes it; a replay retries it).
    // A consumable is consumed here; the non-consumable Starter Bundle is acknowledged by the app.
    if (redeem && (out.result as { ok?: boolean }).ok && redeem.productId !== 'starter_bundle') {
      await playApi()?.consume(redeem.productId, redeem.token).catch((e) => console.error('consume failed (non-fatal)', e));
    }
    await publishCard(uid, out.state);
    const finishedBots = (out as { botFinished?: BotFinished[] }).botFinished;
    if (finishedBots?.length) await queueBotRequests(db, uid, finishedBots, Date.now()).catch((e) => console.error('queueBotRequests failed (non-fatal)', e));
    if (integrity) {
      await db.doc(`integrity/${uid}`).set(
        { [integrity.verdict]: FieldValue.increment(1), lastReason: integrity.reason, lastAt: Date.now() },
        { merge: true },
      );
    }
    if (req.action === 'issueLoadout') {
      const { claim } = out.result as { claim: LoadoutClaim };
      const token = await signLoadout(claim, JSON.parse(LOADOUT_KEY.value()) as JsonWebKey);
      return { result: { ok: true, token }, state: out.state };
    }
    // A new ticket also tells the app whether to load live or test ads (config/ads; test unless the owner switched live on).
    if (req.action === 'requestAdTicket' && (out.result as { ok?: boolean }).ok) {
      const mode = adsMode(adsConfig((await db.doc('config/ads').get()).data()), uid);
      return { result: { ...(out.result as object), ...mode }, state: out.state };
    }
    return out;
  } catch (e) {
    if (e instanceof ArgError) throw new HttpsError('invalid-argument', e.message);
    throw e;
  }
});

/**
 * Every hour the server bots live a little (economy/bots.ts tickRoster): in their daily play window
 * they play a few matches against each other, level up, and their weekly board rows grow.
 */
/** The delayed answer to a challenge sent to a server bot (botInvite.ts); scheduled by the invite call. */
export const botAnswerInvite = onTaskDispatched({ region: 'asia-south1', retryConfig: { maxAttempts: 2 }, rateLimits: { maxConcurrentDispatches: 20 } }, async (req) => {
  const id = (req.data as { inviteId?: unknown } | undefined)?.inviteId;
  if (typeof id === 'string' && id.length <= 64 && !(await botsPaused(db))) await answerBotInvite(db, id, Date.now(), rng);
});

export const botsTick = onSchedule({ schedule: 'every 60 minutes', region: 'asia-south1', maxInstances: 1 }, async () => {
  if (await botsPaused(db)) return console.log('botsTick: paused (a re-key is running)');
  await runBotsTick(db, Date.now(), rng);
});

/** Every 10 minutes: an online bot friend may challenge an online player (botFriends.ts). Capped at 100 players a run. */
export const botFriendsPing = onSchedule({ schedule: 'every 10 minutes', region: 'asia-south1', maxInstances: 1 }, async () => {
  if (await botsPaused(db)) return;
  await runBotFriendsPing(db, Date.now(), rng);
});

/**
 * Photon Custom Authentication: Photon calls this for every connect with the player's Firebase ID
 * token; only verified players get in, under their Firebase uid (src/photonAuth.ts).
 */
/**
 * Every 6 hours: purchases Google voided (refunds, cancellations, chargebacks) are taken back
 * (purchases.ts clawback). Idempotent: a ledger row with voidedAt is skipped; each run re-reads a 2-day
 * overlap, and Google keeps about 30 days of history.
 */
export const voidedPurchasesSweep = onSchedule({ schedule: 'every 6 hours', region: 'asia-south1', maxInstances: 1, secrets: [PLAY_ACCOUNT] }, async () => {
  const play = playApi();
  if (!play) return;
  const now = Date.now();
  const cfgRef = db.doc('config/billing');
  const last = ((await cfgRef.get()).get('lastSweepAt') as number | undefined) ?? now - 30 * 86_400_000;
  const items = await play.listVoided(Math.max(now - 30 * 86_400_000, last - 2 * 86_400_000));
  for (const v of items) {
    const lRef = db.doc(`purchases/${ledgerId(v.purchaseToken)}`);
    await db.runTransaction(async (tx) => {
      const l = await tx.get(lRef);
      if (!l.exists) return;
      const doc = l.data() as PurchaseDoc;
      if (doc.voidedAt) return;
      const eRef = db.doc(`economy/${doc.uid}`);
      const e = await tx.get(eRef);
      if (!e.exists) return;
      const { state, taken } = clawback(stripTs(e.data() as EcoSnapshot), doc, now);
      tx.set(eRef, { ...state, updatedAt: FieldValue.serverTimestamp() });
      tx.set(lRef, { ...doc, voidedAt: now, taken });
    });
  }
  await cfgRef.set({ lastSweepAt: now }, { merge: true });
});

/**
 * AdMob's server-side verification callback (GET). It never touches balances: it only records that
 * the ad behind a ticket was watched, for `eco`'s grantAdReward to find. A ticket is recorded once.
 */
export const adReward = onRequest({ region: 'asia-south1', maxInstances: 10 }, async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).send('GET only');
    return;
  }
  const raw = req.url.split('?')[1] ?? '';
  try {
    let r = verifyAdSignature(raw, await getVerifierKeys(), Date.now());
    if (!r.ok && r.reason === 'unknown key') r = verifyAdSignature(raw, await getVerifierKeys(true), Date.now());
    if (!r.ok) {
      console.warn('adReward refused:', r.reason);
      res.status(403).send(r.reason);
      return;
    }
    const ticketId = r.params.get('custom_data') ?? '';
    const user = r.params.get('user_id') ?? '';
    if (!ticketId || ticketId.length > 64 || !user) {
      res.status(400).send('missing ids');
      return;
    }
    const now = Date.now();
    await db
      .doc(`adEarned/${ticketId}`)
      .create({ accountHash: user, earnedAt: now, expireAt: now + 30 * 60_000 })
      .catch((e: { code?: number }) => {
        if (e?.code !== 6) throw e; // 6 = ALREADY_EXISTS: AdMob retried; the ticket is already recorded
      });
    res.status(200).send('ok');
  } catch (e) {
    console.error('adReward failed', e);
    res.status(500).send('error');
  }
});

export const photonAuth = onRequest({ region: 'asia-south1', maxInstances: 10, secrets: [PHOTON_SECRET] }, async (req, res) => {
  const q = { ...(req.query as Record<string, unknown>), ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}) };
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  res.json(
    await photonAuthResult({ token: str(q.token), secret: str(q.secret) }, PHOTON_SECRET.value(), (t) => getAuth().verifyIdToken(t), async (uid) => (await db.doc(`bans/${uid}`).get()).exists),
  );
});

/**
 * The admin panel's single entry point (site/admin.html). Gate: custom claim `admin` + Google sign-in,
 * checked in admin.ts. Set the claim with functions/scripts/grant-admin.mjs.
 */
export const admin = onCall({ region: 'asia-south1', maxInstances: 3, enforceAppCheck: false }, (request) => adminCall(request, db, getAuth()));

/**
 * Nightly rollup for the admin Dashboard: yesterday's (UTC) counts into stats/{yyyy-mm-dd}, one write.
 * Re-running a day overwrites it with the same numbers (flags and bans totals are as of the run).
 */
export const statsRollup = onSchedule({ schedule: '20 0 * * *', timeZone: 'UTC', region: 'asia-south1', maxInstances: 1 }, async () => {
  const now = Date.now();
  const key = previousDay(now);
  const stats = await rollupDay(db, getAuth(), key, now);
  await db.doc(`stats/${key}`).set(stats);
  await db.doc('stats/catalog').set(await scanCatalog(db, now));
});

/**
 * Account deletion cleanup. Runs whenever a Firebase Auth user is deleted — from the in-app
 * Delete account, or by the owner for a web deletion request (privacy policy, `site/delete-account`).
 * Removes everything that names or links to the player; anonymous match records (two uids and
 * scores, for fair-play checks) are left. The client already deletes profile/economy/devices and
 * this week's board row first; deleting them again here is harmless.
 */
export async function purgeUser(uid: string) {
  const social = await db.doc(`social/${uid}`).get();
  const s = social.exists ? (social.data() as Partial<SocialDoc>) : {};
  const linked = new Set([...Object.keys(s.friends ?? {}), ...Object.keys(s.requestsIn ?? {}), ...Object.keys(s.requestsOut ?? {})]);
  // Drop this player from every friend list, request list and gift inbox that mentions them.
  await Promise.all(
    [...linked].map((other) =>
      db.runTransaction(async (tx) => {
        const ref = db.doc(`social/${other}`);
        const o = await tx.get(ref);
        if (!o.exists) return;
        const d = o.data() as Partial<SocialDoc>;
        const omit = <T>(m: Record<string, T> | undefined) => Object.fromEntries(Object.entries(m ?? {}).filter(([k]) => k !== uid));
        tx.update(ref, {
          friends: omit(d.friends),
          requestsIn: omit(d.requestsIn),
          requestsOut: omit(d.requestsOut),
          inbox: (d.inbox ?? []).filter((g) => g.from !== uid),
        });
      }),
    ),
  );
  const batch = db.batch();
  for (const path of [`social/${uid}`, `presence/${uid}`, `profiles/${uid}`, `economy/${uid}`, `devices/${uid}`]) batch.delete(db.doc(path));
  if (s.code) batch.delete(db.doc(`codes/${s.code}`));
  // The purchase ledger keeps its rows (a token can never be redeemed again) but stops naming the player.
  const bought = await db.collection('purchases').where('uid', '==', uid).get();
  for (const d of bought.docs) batch.update(d.ref, { uid: 'deleted' });
  const [from, to, weeks] = await Promise.all([
    db.collection('invites').where('from', '==', uid).get(),
    db.collection('invites').where('to', '==', uid).get(),
    db.collection('leaderboards').listDocuments(),
  ]);
  for (const d of [...from.docs, ...to.docs]) batch.delete(d.ref);
  for (const w of weeks) batch.delete(w.collection('players').doc(uid));
  await batch.commit();
}

export const onAccountDeleted = authV1
  .region('asia-south1')
  .auth.user()
  .onDelete(async (user) => {
    await purgeUser(user.uid);
  });
