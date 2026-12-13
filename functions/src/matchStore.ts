import { Timestamp } from 'firebase-admin/firestore';
import type { MatchDoc } from '../../phaser-game/src/economy/anticheat';

/**
 * matches/{id} keeps `expireAt` as a Firestore Timestamp so a TTL policy on that field deletes old
 * records; the pure referee works in plain ms numbers. These two convert at the Firestore boundary.
 */
export function matchFromStore(data: FirebaseFirestore.DocumentData): MatchDoc {
  const { expireAt, ...rest } = data;
  const ms = typeof expireAt?.toMillis === 'function' ? (expireAt as Timestamp).toMillis() : typeof expireAt === 'number' ? expireAt : undefined;
  return { ...(rest as MatchDoc), ...(ms !== undefined ? { expireAt: ms } : {}) };
}

export function matchToStore(doc: MatchDoc): FirebaseFirestore.DocumentData {
  const { expireAt, ...rest } = doc;
  return { ...rest, ...(expireAt !== undefined ? { expireAt: Timestamp.fromMillis(expireAt) } : {}) };
}
