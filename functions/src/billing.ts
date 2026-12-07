import { createHash } from 'node:crypto';
import { GoogleAuth } from 'google-auth-library';
import { accountHash } from '../../phaser-game/src/economy/purchases';

export const PACKAGE_NAME = 'com.mdsahal.stickarcher';

export interface PlayPurchase {
  /** Play `purchaseState`: 0 = purchased, 1 = cancelled, 2 = pending. */
  purchaseState: number;
  /** The obfuscated account id the client sent when buying. */
  obfuscatedExternalAccountId?: string;
}
export interface VoidedItem {
  purchaseToken: string;
  voidedTimeMillis: number;
}
export interface PlayApi {
  getPurchase(productId: string, token: string): Promise<PlayPurchase>;
  consume(productId: string, token: string): Promise<void>;
  /** Voided purchases (refunds, cancellations, chargebacks) since a time; Google keeps about 30 days. */
  listVoided(sinceMs: number): Promise<VoidedItem[]>;
}

/** A purchase the server will not credit; the message is safe to show the player. */
export class PurchaseRefused extends Error {}

/** purchases/{id}: the token's SHA-256, so any token is a valid document id. */
export const ledgerId = (token: string) => createHash('sha256').update(token).digest('hex');

/** The Play Developer API through the `GOOGLE_PLAY_SERVICE_ACCOUNT` secret; null when it is not set. */
export function playApiFromSecret(serviceAccountJson: string): PlayApi | null {
  let credentials: { client_email: string; private_key: string };
  try {
    credentials = JSON.parse(serviceAccountJson);
    if (!credentials.client_email || !credentials.private_key) return null;
  } catch {
    return null;
  }
  const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/androidpublisher'] });
  const root = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}/purchases`;
  const call = async (url: string, method: 'GET' | 'POST') => {
    const token = await auth.getAccessToken();
    const resp = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) throw new Error(`Play API ${method} ${resp.status}: ${await resp.text()}`);
    return resp;
  };
  return {
    async getPurchase(productId, token) {
      const j = (await (await call(`${root}/products/${productId}/tokens/${token}`, 'GET')).json()) as PlayPurchase;
      return { purchaseState: j.purchaseState, obfuscatedExternalAccountId: j.obfuscatedExternalAccountId };
    },
    async consume(productId, token) {
      await call(`${root}/products/${productId}/tokens/${token}:consume`, 'POST');
    },
    async listVoided(sinceMs) {
      const out: VoidedItem[] = [];
      let page = '';
      do {
        const q = `startTime=${sinceMs}&maxResults=1000&type=0${page ? `&token=${encodeURIComponent(page)}` : ''}`;
        const j = (await (await call(`${root}/voidedpurchases?${q}`, 'GET')).json()) as {
          voidedPurchases?: { purchaseToken: string; voidedTimeMillis: string }[];
          tokenPagination?: { nextPageToken?: string };
        };
        for (const v of j.voidedPurchases ?? []) out.push({ purchaseToken: v.purchaseToken, voidedTimeMillis: Number(v.voidedTimeMillis) });
        page = j.tokenPagination?.nextPageToken ?? '';
      } while (page);
      return out;
    },
  };
}

/**
 * Emulator only (FUNCTIONS_EMULATOR is never set in production): a token `test-<accountHash>-<n>` is a
 * valid purchase for that account, so the whole redeem path can be tested without Google.
 */
export function emulatorPlayApi(): PlayApi {
  return {
    async getPurchase(_p, token) {
      const m = /^test-([0-9a-f]{32})-/.exec(token);
      if (!m) throw new Error('not a test token');
      return { purchaseState: 0, obfuscatedExternalAccountId: m[1] };
    },
    async consume() {},
    async listVoided() {
      return [];
    },
  };
}

/** Checks a purchase with Google Play: purchased, and bought by this account. Throws PurchaseRefused. */
export async function verifyPurchase(play: PlayApi, productId: string, token: string, uid: string): Promise<void> {
  let p: PlayPurchase;
  try {
    p = await play.getPurchase(productId, token);
  } catch (e) {
    console.error('verifyPurchase failed', e);
    throw new PurchaseRefused('Could not verify the purchase with Google Play. If you were charged, reopen the app and it will be delivered.');
  }
  if (p.purchaseState !== 0) throw new PurchaseRefused('Purchase is not completed');
  if (p.obfuscatedExternalAccountId !== (await accountHash(uid))) throw new PurchaseRefused('Purchase belongs to another account');
}
