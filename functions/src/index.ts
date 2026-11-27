import { randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { ArgError, EcoRequest, runAction, transferredState } from '../../phaser-game/src/economy/protocol';
import type { EcoSnapshot } from '../../phaser-game/src/economy/snapshot';

initializeApp();
const db = getFirestore();
const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;
const TICKET_MS = 5 * 60_000;

/** The stored doc carries a Firestore `updatedAt`; clients get the plain snapshot. */
function stripTs(s: EcoSnapshot & { updatedAt?: unknown }): EcoSnapshot {
  const { updatedAt: _ts, ...rest } = s;
  return rest;
}

export const eco = onCall({ region: 'us-central1', enforceAppCheck: false }, async (request) => {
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
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? (snap.data() as EcoSnapshot) : null;
      const out = runAction(prev, uid, req, Date.now(), rng, linked);
      tx.set(ref, { ...out.state, updatedAt: FieldValue.serverTimestamp() });
      return out;
    });
  } catch (e) {
    if (e instanceof ArgError) throw new HttpsError('invalid-argument', e.message);
    throw e;
  }
});
