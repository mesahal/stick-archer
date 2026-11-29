import { createHash } from 'node:crypto';
import { getApp } from 'firebase-admin/app';
import { DecodedPayload, IntegrityResult, judgeIntegrity, PACKAGE_NAME } from '../../phaser-game/src/economy/guard';

/** Lowercase hex sha256 of `uid:matchKey` — what the app put in the token's request hash. */
export const requestHashOf = (uid: string, matchKey: string) => createHash('sha256').update(`${uid}:${matchKey}`).digest('hex');

/**
 * Decodes a Standard Play Integrity token with Google (decodeIntegrityToken) and judges it
 * (guard.judgeIntegrity). Never throws: any problem is a 'missing' verdict with a reason.
 * The emulator skips the network call.
 */
export async function checkIntegrity(token: string | undefined, uid: string, matchKey: string | null, now: number): Promise<IntegrityResult> {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return { verdict: 'missing', reason: 'emulator' };
  if (!token || typeof token !== 'string' || token.length > 8000) return { verdict: 'missing', reason: 'none' };
  if (!matchKey) return { verdict: 'missing', reason: 'no-key' };
  try {
    const cred = getApp().options.credential;
    if (!cred) return { verdict: 'missing', reason: 'no-credential' };
    const { access_token } = await cred.getAccessToken();
    const res = await fetch(`https://playintegrity.googleapis.com/v1/${PACKAGE_NAME}:decodeIntegrityToken`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ integrityToken: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { verdict: 'missing', reason: `decode-${res.status}` };
    const body = (await res.json()) as { tokenPayloadExternal?: DecodedPayload };
    return judgeIntegrity(body.tokenPayloadExternal ?? null, requestHashOf(uid, matchKey), now);
  } catch {
    return { verdict: 'missing', reason: 'decode-error' };
  }
}
