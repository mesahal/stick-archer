import type { ArcherId } from './data';
import type { EcoSnapshot } from './snapshot';

/**
 * Gem packs sold for real money through Google Play (ECONOMY.md §11.2); consumables. Cricket League's
 * gem amounts per price step (200 / 600 / 1,400 / 3,000 / 8,000 / 20,000), at Play's nearest USD prices
 * ($0.99 / 2.99 / 5.99 / 11.99 / 29.99 / 59.99). The product id carries the amount (parity slice f,
 * 2026-12-14); the Play Console products had not been created yet, so nothing live uses the old ids.
 */
export const GEM_PACKS = [
  { id: 'gems_200', gems: 200 },
  { id: 'gems_600', gems: 600 },
  { id: 'gems_1400', gems: 1400 },
  { id: 'gems_3000', gems: 3000 },
  { id: 'gems_8000', gems: 8000 },
  { id: 'gems_20000', gems: 20000 },
] as const;
export type GemPackId = (typeof GEM_PACKS)[number]['id'];

/** The one-time Starter Bundle (non-consumable): offered after the 3rd match, for 72 hours, once per account. */
export const STARTER = { id: 'starter_bundle', gems: 720, coins: 50_000, cards: 50, afterMatches: 3, windowMs: 72 * 3_600_000 } as const;

export type ProductId = GemPackId | typeof STARTER.id;
export const PRODUCT_IDS: readonly ProductId[] = [...GEM_PACKS.map((p) => p.id), STARTER.id];
export const isProductId = (x: unknown): x is ProductId => typeof x === 'string' && (PRODUCT_IDS as readonly string[]).includes(x);

export interface Grant {
  gems: number;
  coins: number;
  cards: number;
}

export function grantOf(id: ProductId): Grant {
  if (id === STARTER.id) return { gems: STARTER.gems, coins: STARTER.coins, cards: STARTER.cards };
  return { gems: GEM_PACKS.find((p) => p.id === id)!.gems, coins: 0, cards: 0 };
}

/** The ledger doc purchases/{sha256(token)}: one purchase token, one credit. */
export interface PurchaseDoc {
  uid: string;
  productId: ProductId;
  token: string;
  grant: Grant;
  /** Who got a bundle's cards; null for gem packs. */
  archerId: ArcherId | null;
  createdAt: number;
  /** Set when Google voided (refunded) the purchase and the server took it back. */
  voidedAt: number | null;
  /** What the clawback actually took (coins and cards stop at zero). */
  taken: Grant | null;
}

/**
 * The obfuscated account id sent to Google Play with each purchase and checked on the server, so a
 * purchase token can't be redeemed by someone else's account. Not the uid itself.
 */
export async function accountHash(uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(`stick-archer:${uid}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * "+n%" more gems per unit of money than the smallest pack, from the store's real prices in the
 * player's own currency; null under 5% (halal rule 4: never an invented number).
 */
export function bonusPercent(gems: number, priceMicros: number, baseGems: number, basePriceMicros: number): number | null {
  const pct = Math.round((gems / priceMicros / (baseGems / basePriceMicros) - 1) * 100);
  return pct >= 5 ? pct : null;
}

/**
 * A voided (refunded, cancelled, charged-back) purchase taken back: exactly its gems (the balance may
 * go negative, which blocks gem spending until play earns it back), and a bundle's coins and cards
 * only down to zero. Returns a new snapshot with the version moved on and the refund notice raised.
 */
export function clawback(state: EcoSnapshot, doc: PurchaseDoc, _now: number): { state: EcoSnapshot; taken: Grant } {
  const next = structuredClone(state);
  const coins = Math.min(Math.max(0, state.coins), doc.grant.coins);
  let cards = 0;
  if (doc.archerId && doc.grant.cards > 0) {
    const a = next.eco.archers[doc.archerId];
    cards = Math.min(a.cards, doc.grant.cards);
    a.cards -= cards;
  }
  next.gems -= doc.grant.gems;
  next.coins -= coins;
  next.eco.refunds = { gems: next.eco.refunds.gems + doc.grant.gems };
  next.version = state.version + 1;
  return { state: next, taken: { gems: doc.grant.gems, coins, cards } };
}
