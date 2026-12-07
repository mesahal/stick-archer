import { Capacitor } from '@capacitor/core';
import { FirebaseAnalytics } from '@capacitor-firebase/analytics';
import { Platform, ProductType, store } from 'capacitor-plugin-cdv-purchase';
import type { Transaction } from 'capacitor-plugin-cdv-purchase';
import { economy } from '../economy';
import type { ArcherId } from '../economy/data';
import { accountHash, GEM_PACKS, PRODUCT_IDS, ProductId, STARTER } from '../economy/purchases';
import { pendingArcher, starterArcherKey } from './billingChoice';

/**
 * Google Play Billing through `capacitor-plugin-cdv-purchase` — the only file that touches the plugin.
 * Nothing here changes a balance: an approved purchase is sent to the server (redeemPurchase) and
 * only a server "ok" lets the plugin finish it. A no-op on the web build.
 */
export interface StorePrice {
  text: string;
  micros: number;
  currency: string;
}
export interface PurchaseResult {
  ok: boolean;
  productId: ProductId;
  reason?: string;
}

const listeners = new Set<() => void>();
const resultListeners = new Set<(r: PurchaseResult) => void>();
let started = false;
let ready = false;
let busy: ProductId | null = null;
const changed = () => listeners.forEach((f) => f());

const phaseOf = (id: ProductId) => store.get(id, Platform.GOOGLE_PLAY)?.offers?.[0]?.pricingPhases?.[0];

export const billing = {
  /** True on the Android app once the store answered with products. */
  available: () => ready,
  pending: () => busy,
  onChange(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  onResult(fn: (r: PurchaseResult) => void) {
    resultListeners.add(fn);
    return () => void resultListeners.delete(fn);
  },

  async init(uid: string): Promise<void> {
    if (started || Capacitor.getPlatform() !== 'android') return;
    started = true;
    // Google gets our own account hash as the obfuscated account id (the server checks it), so the
    // plugin must not hash it again.
    store.obfuscator = 'disabled';
    store.applicationUsername = await accountHash(uid);
    store.register(
      PRODUCT_IDS.map((id) => ({
        id,
        type: id === STARTER.id ? ProductType.NON_CONSUMABLE : ProductType.CONSUMABLE,
        platform: Platform.GOOGLE_PLAY,
      })),
    );
    store.when().approved(async (tx: Transaction) => {
      const id = tx.products?.[0]?.id as ProductId | undefined;
      const token = (tx as unknown as { nativePurchase?: { purchaseToken?: string } }).nativePurchase?.purchaseToken;
      if (!id || !token) return;
      busy = id;
      changed();
      const r = await economy.redeemPurchase(id, token, id === STARTER.id ? pendingArcher(localStorage) : null);
      busy = null;
      if (r.ok) {
        // Consumables were consumed by the server; the Starter Bundle is acknowledged here.
        try {
          await tx.finish();
        } catch {
          /* already consumed or acknowledged: nothing to do */
        }
        const phase = phaseOf(id);
        void FirebaseAnalytics.logEvent({ name: 'purchase', params: { currency: String(phase?.currency ?? ''), value: Number(phase?.priceMicros ?? 0) / 1e6, item: id } }).catch(() => undefined);
      }
      resultListeners.forEach((f) => f({ ok: r.ok, productId: id, reason: r.reason }));
      changed();
    });
    store.error((e) => {
      busy = null;
      changed();
      console.warn('store error', e?.message);
    });
    await store.initialize([Platform.GOOGLE_PLAY]);
    ready = GEM_PACKS.some((p) => !!store.get(p.id, Platform.GOOGLE_PLAY));
    changed();
  },

  /** The store's localized price for a product, or null when the store has not answered. */
  price(id: ProductId): StorePrice | null {
    if (!started) return null;
    const phase = phaseOf(id);
    return phase ? { text: phase.price, micros: phase.priceMicros, currency: phase.currency ?? '' } : null;
  },

  /** Starts the Google Play purchase sheet. For the Starter Bundle, the chosen archer is remembered first. */
  async buy(id: ProductId, archerId?: ArcherId): Promise<void> {
    if (!started || busy) return;
    if (id === STARTER.id && archerId) localStorage.setItem(starterArcherKey, archerId);
    busy = id;
    changed();
    const err = await store.get(id, Platform.GOOGLE_PLAY)?.getOffer()?.order();
    if (err) {
      busy = null;
      changed();
    }
  },

  /** Re-checks purchases the store still owns (a purchase that was paid but not delivered). */
  async restore(): Promise<void> {
    if (!started) return;
    await store.restorePurchases();
  },
};
