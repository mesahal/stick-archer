import { timingSafeEqual } from 'node:crypto';

/**
 * Photon Custom Authentication (docs/superpowers/specs/2026-11-28-photon-and-android-google-design.md).
 * Photon calls the photonAuth URL with the client's `token` (a Firebase ID token) and the
 * dashboard's `secret`. Answer 1 + the Firebase uid to admit the player under that id; 2 to refuse.
 */
export type PhotonAuthReply = { ResultCode: 1; UserId: string } | { ResultCode: 2; Message: string };

export async function photonAuthResult(
  q: { token?: string; secret?: string },
  expectedSecret: string,
  verify: (token: string) => Promise<{ uid: string }>,
): Promise<PhotonAuthReply> {
  if (!expectedSecret || !sameSecret(q.secret ?? '', expectedSecret)) return { ResultCode: 2, Message: 'Not allowed' };
  if (!q.token) return { ResultCode: 2, Message: 'Sign in first' };
  try {
    const { uid } = await verify(q.token);
    return { ResultCode: 1, UserId: uid };
  } catch {
    return { ResultCode: 2, Message: 'Sign-in not valid' };
  }
}

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
