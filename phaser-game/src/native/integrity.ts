import { Capacitor, registerPlugin } from '@capacitor/core';

/** The Android plugin (IntegrityPlugin.java): a Standard Play Integrity token for a request hash. */
interface IntegrityNative {
  token(opts: { hash: string }): Promise<{ token: string }>;
}
const Native = registerPlugin<IntegrityNative>('Integrity');

type Provider = (uid: string, matchKey: string) => Promise<string | null>;
let override: Provider | null = null;
/** Tests replace the token source; null restores the real one. */
export function setIntegrityProvider(fn: Provider | null) {
  override = fn;
}

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A Play Integrity token whose request hash is sha256(uid:matchKey) (anti-cheat v2 spec), or null
 * on the web, in builds not installed from Play, on error, or after 3 s — a match never waits longer.
 */
export async function integrityToken(uid: string, matchKey: string): Promise<string | null> {
  if (override) return override(uid, matchKey);
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const hash = await sha256Hex(`${uid}:${matchKey}`);
    const timeout = new Promise<null>((res) => setTimeout(() => res(null), 3000));
    const r = await Promise.race([Native.token({ hash }).then((x) => x.token), timeout]);
    return r || null;
  } catch {
    return null;
  }
}
