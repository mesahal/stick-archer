import { randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import type { MatchDoc } from '../../phaser-game/src/economy/anticheat';
import { LeaderRow, weekKey } from '../../phaser-game/src/economy/league';
import { LoadoutClaim, signLoadout } from '../../phaser-game/src/economy/loadout';
import { ArgError, EcoRequest, matchIdsNeeded, runAction, transferredState } from '../../phaser-game/src/economy/protocol';
import { Invite, newCode, SocialDoc } from '../../phaser-game/src/economy/social';
import { runSocial, SOCIAL_ACTIONS, socialTarget } from '../../phaser-game/src/economy/socialServer';
import { powerOf } from '../../phaser-game/src/economy/stats';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';
import { photonAuthResult } from './photonAuth';

initializeApp();
const db = getFirestore();
const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;
const TICKET_MS = 5 * 60_000;
/** ECDSA P-256 private JWK for signed loadouts. Emulator: functions/.secret.local (dev key). */
const LOADOUT_KEY = defineSecret('LOADOUT_PRIVATE_JWK');
/** Shared with the Photon dashboard (Custom Authentication key `secret`), so only Photon can ask. */
const PHOTON_SECRET = defineSecret('PHOTON_AUTH_SECRET');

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
  return db.runTransaction(async (tx) => {
    const ecoSnap = await tx.get(db.doc(`economy/${uid}`));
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
    const out = runSocial(ecoSnap.exists ? (ecoSnap.data() as EcoSnapshot) : null, uid, req, Date.now(), rng, {
      mine,
      other: otherSnap?.exists ? (otherSnap.data() as SocialDoc) : null,
      otherUid,
      invite,
      inviteId: t.inviteId ?? null,
      freshCode,
      myName: (presence.get('name') as string | undefined) ?? '',
    });
    tx.set(db.doc(`economy/${uid}`), { ...out.state, updatedAt: FieldValue.serverTimestamp() });
    for (const [id, d] of Object.entries(out.social)) tx.set(db.doc(`social/${id}`), d);
    if (out.invite) tx.set(db.doc(`invites/${out.invite.id}`), out.invite.doc);
    if (out.newCode) tx.set(db.doc(`codes/${out.newCode}`), { uid });
    return { result: out.result, state: out.state };
  });
}

// Same region as the Firestore database (asia-south1, Mumbai). maxInstances caps the bill if traffic
// or a bug ever spikes: extra calls queue or fail instead of scaling without limit.
export const eco = onCall({ region: 'asia-south1', maxInstances: 10, enforceAppCheck: false, secrets: [LOADOUT_KEY] }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first');
  const linked = request.auth?.token.firebase?.sign_in_provider === 'google.com';
  const req = (request.data ?? {}) as EcoRequest;
  const ref = db.doc(`economy/${uid}`);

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

  try {
    if (SOCIAL_ACTIONS.has(req.action)) {
      const s = await socialCall(uid, req);
      await publishCard(uid, s.state);
      return s;
    }
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as EcoSnapshot) : null;
      // Anti-cheat: the matches/* docs this call needs (held wins, online registration/reports).
      const ids = matchIdsNeeded(prev, req);
      const docs = await Promise.all(ids.map((id) => tx.get(db.doc(`matches/${id}`))));
      const matches = Object.fromEntries(ids.map((id, i) => [id, docs[i]!.exists ? (docs[i]!.data() as MatchDoc) : null]));
      const now = Date.now();
      const r = runAction(prev, uid, req, now, rng, linked, { matches });
      // Weekly leaderboard: verified online wins only (economy/league.ts). Reads before any write.
      let board: { ref: FirebaseFirestore.DocumentReference; row: LeaderRow } | null = null;
      if (r.rankedWins > 0) {
        const bRef = db.doc(`leaderboards/${weekKey(now)}/players/${uid}`);
        const [row, pres] = await Promise.all([tx.get(bRef), tx.get(db.doc(`presence/${uid}`))]);
        const name = ((pres.get('name') as string | undefined) ?? '').slice(0, 24) || 'Archer';
        const wins = ((row.get('wins') as number | undefined) ?? 0) + r.rankedWins;
        board = { ref: bRef, row: { name, wins, level: r.state.level, archer: r.state.character, at: now } };
      }
      tx.set(ref, { ...r.state, updatedAt: FieldValue.serverTimestamp() });
      if (board) tx.set(board.ref, board.row);
      for (const [id, d] of Object.entries(r.matchWrites)) tx.set(db.doc(`matches/${id}`), d);
      return { result: r.result, state: r.state };
    });
    await publishCard(uid, out.state);
    if (req.action === 'issueLoadout') {
      const { claim } = out.result as { claim: LoadoutClaim };
      const token = await signLoadout(claim, JSON.parse(LOADOUT_KEY.value()) as JsonWebKey);
      return { result: { ok: true, token }, state: out.state };
    }
    return out;
  } catch (e) {
    if (e instanceof ArgError) throw new HttpsError('invalid-argument', e.message);
    throw e;
  }
});

/**
 * Photon Custom Authentication: Photon calls this for every connect with the player's Firebase ID
 * token; only verified players get in, under their Firebase uid (src/photonAuth.ts).
 */
export const photonAuth = onRequest({ region: 'asia-south1', maxInstances: 10, secrets: [PHOTON_SECRET] }, async (req, res) => {
  const q = { ...(req.query as Record<string, unknown>), ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}) };
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  res.json(await photonAuthResult({ token: str(q.token), secret: str(q.secret) }, PHOTON_SECRET.value(), (t) => getAuth().verifyIdToken(t)));
});
