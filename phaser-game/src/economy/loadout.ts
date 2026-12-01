import { ArcherId, ARCHER_IDS, ArrowId, BowId, isArrowId, isBowId, MAX_ARCHER_LEVEL, STARTER_ARROW, STARTER_BOW } from './data';

/**
 * Server-signed archer loadouts for online duels (docs/superpowers/specs/2026-11-28-anti-cheat-design.md §4).
 * Pure Web Crypto (ECDSA P-256 / SHA-256): the same code runs in the Cloud Function and the browser.
 */
export interface LoadoutClaim {
  uid: string;
  archer: ArcherId;
  level: number;
  /** Equipped bow and arrow (ECONOMY.md §4.6). Tokens from before bows existed carry neither: Starter. */
  bow?: BowId;
  arrow?: ArrowId;
  /** Epoch ms after which the token is refused. */
  exp: number;
}

export const LOADOUT_TTL_MS = 10 * 60_000;

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function generateLoadoutKeys(): Promise<{ privateJwk: JsonWebKey; publicJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  return {
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey),
  };
}

export async function signLoadout(claim: LoadoutClaim, privateJwk: JsonWebKey): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['sign']);
  const body = b64url(enc.encode(JSON.stringify(claim)));
  const sig = new Uint8Array(await crypto.subtle.sign(SIG, key, enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** The claim if the token is genuine, for this player and archer, and not expired; else null. */
export async function verifyLoadout(
  token: unknown,
  publicJwk: JsonWebKey,
  expect: { uid: string; archer: string },
  now: number,
): Promise<LoadoutClaim | null> {
  if (typeof token !== 'string' || token.length > 1000) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const key = await crypto.subtle.importKey('jwk', publicJwk, ALG, false, ['verify']);
    if (!(await crypto.subtle.verify(SIG, key, unb64url(parts[1]), enc.encode(parts[0])))) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64url(parts[0]))) as LoadoutClaim;
    const sane = ARCHER_IDS.includes(c.archer) && Number.isInteger(c.level) && c.level >= 1 && c.level <= MAX_ARCHER_LEVEL;
    if (!sane || c.uid !== expect.uid || c.archer !== expect.archer || !(c.exp > now)) return null;
    if (c.bow !== undefined && !isBowId(c.bow)) return null;
    if (c.arrow !== undefined && !isArrowId(c.arrow)) return null;
    return { ...c, bow: c.bow ?? STARTER_BOW, arrow: c.arrow ?? STARTER_ARROW };
  } catch {
    return null;
  }
}
