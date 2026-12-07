import { createVerify } from 'node:crypto';

/** config/ads, owned by the owner: the live switch (off until production) and who always gets test ads. */
export interface AdsConfig {
  live: boolean;
  testUids: string[];
  testDevices: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []);

/** Anything missing or malformed means test ads (ECONOMY.md §11.7 rule 1). */
export const adsConfig = (raw: unknown): AdsConfig => {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { live: r.live === true, testUids: strings(r.testUids), testDevices: strings(r.testDevices) };
};

/** What the client is told: live only when the switch is on and this account is not a tester. */
export const adsMode = (c: AdsConfig, uid: string) => ({ live: c.live && !c.testUids.includes(uid), testDevices: c.testDevices });

export interface VerifierKey {
  keyId: number;
  pem: string;
}
export const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
/** A callback older than this is refused (it is sent right after the ad). */
export const SSV_MAX_AGE_MS = 15 * 60_000;

export type SsvResult = { ok: true; params: URLSearchParams } | { ok: false; reason: string };

/** Checks an AdMob server-side-verification callback against Google's public keys. */
export function verifyAdSignature(rawQuery: string, keys: VerifierKey[], now: number): SsvResult {
  const q = rawQuery.replace(/^\?/, '');
  const at = q.indexOf('&signature=');
  if (at < 0) return { ok: false, reason: 'no signature' };
  const content = q.slice(0, at);
  const tail = new URLSearchParams(q.slice(at + 1));
  const sig = tail.get('signature');
  const keyId = Number(tail.get('key_id'));
  const key = keys.find((k) => k.keyId === keyId);
  if (!sig || !key) return { ok: false, reason: key ? 'no signature' : 'unknown key' };
  let valid = false;
  try {
    valid = createVerify('SHA256').update(content).verify(key.pem, Buffer.from(sig, 'base64url'));
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: 'bad signature' };
  const params = new URLSearchParams(content);
  const ts = Number(params.get('timestamp'));
  if (!Number.isFinite(ts) || Math.abs(now - ts) > SSV_MAX_AGE_MS) return { ok: false, reason: 'stale' };
  return { ok: true, params };
}

let cache: { keys: VerifierKey[]; at: number } | null = null;
/** Google's verifier keys, cached a day; `force` refetches (an unknown key id means they rotated). */
export async function getVerifierKeys(force = false, fetcher: typeof fetch = fetch): Promise<VerifierKey[]> {
  if (!force && cache && Date.now() - cache.at < 24 * 3600_000) return cache.keys;
  const resp = await fetcher(VERIFIER_KEYS_URL);
  if (!resp.ok) throw new Error(`verifier keys ${resp.status}`);
  const j = (await resp.json()) as { keys?: { keyId: number; pem: string }[] };
  cache = { keys: (j.keys ?? []).map((k) => ({ keyId: Number(k.keyId), pem: k.pem })), at: Date.now() };
  return cache.keys;
}
