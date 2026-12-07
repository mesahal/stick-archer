# Play Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sell the six gem packs and the one-time Starter Bundle through Google Play Billing, credited only by the server, with refunds clawed back.

**Architecture:** A store plugin wrapper (`src/native/billing.ts`) starts purchases and reports approved ones. The client sends `redeemPurchase` to the `eco` callable; `eco` verifies the token with the Play Developer API (outside the transaction), then in one Firestore transaction writes a ledger doc `purchases/{sha256(token)}` and credits `economy/{uid}` via the shared engine. A scheduled `voidedPurchasesSweep` claws back voided purchases. Spec: `docs/superpowers/specs/2026-12-07-play-billing-design.md`.

**Tech Stack:** TypeScript, Phaser 3.90, Capacitor 8, `cordova-plugin-purchase`, Firebase Functions v2 (Node 22), `google-auth-library`, Vitest, Firebase emulators.

## Implementation notes (added after execution, 2026-12-07)

- The Capacitor build of the plugin is the package **`capacitor-plugin-cdv-purchase`** (Billing 8.3, Capacitor 6-8), imported as `import { store, ProductType, Platform } from 'capacitor-plugin-cdv-purchase'`; the wrapper in Task 4 uses that typed import, not `window.CdvPurchase`.
- The plugin hashes the account id by default; the wrapper sets `store.obfuscator = 'disabled'` so Google receives our own `accountHash`.
- `account.ts` loads the wrapper lazily (`import('../native/billing')`) because the plugin touches `window` at import.
- `EconomyFacade.starterOffer()` was added (Task 5) so the scene can read the offer.
- The emulator needs Java 21: `JAVA_HOME=$(/usr/libexec/java_home -v 21)`.

## Global Constraints

- Real money buys gems only; the Starter Bundle (300 gems + 5,000 coins + 50 cards for a Rare archer) is the one approved exception (ECONOMY.md §11.2).
- Products: consumables `gems_80`, `gems_250`, `gems_500`, `gems_1200`, `gems_2500`, `gems_6500` (80 / 250 / 500 / 1,200 / 2,500 / 6,500 gems); non-consumable `starter_bundle`.
- Starter Bundle: offered after the player's 3rd match, for 72 hours, once per account, enforced on the server.
- Nothing is credited on the device. The server credits and the ledger write happen in one transaction; consume only after the commit.
- A refunded/voided purchase subtracts exactly its gems (balance may go negative); a bundle's coins and cards are taken back only down to zero. Negative gems block every gem spend (the engine's existing `gems < price` checks).
- Prices come from Google Play (localized); no hard-coded currency anywhere in the shop UI. `+n%` ribbons are computed from `priceAmountMicros`.
- Halal rules (ECONOMY.md §11.6): every product lists exact contents; nothing random is sold; "Save/bonus n%" is computed from real prices.
- Package name: `com.mdsahal.stickarcher`. Server region: `asia-south1`.
- No real Play call or real purchase can be tested from this machine; the first end-to-end check is the owner's.
- Definition of done (CLAUDE.md §2): `npm run typecheck` and `npm test` pass in `phaser-game/`, `npm run typecheck` in `functions/`, the emulator test passes, behaviour checked in the browser, docs updated in the same change, status reported honestly (🟡 until a real purchase is verified).
- Commits end with: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit only the files a task lists (`git commit -- <paths>`) so other uncommitted work is not swept in.

## File Structure

| File | Responsibility |
|---|---|
| `phaser-game/src/economy/purchases.ts` (new) | Catalogue (`GEM_PACKS`, `STARTER`), `grantOf`, `PurchaseDoc`, `accountHash`, `bonusPercent`, `clawback` |
| `phaser-game/src/economy/economy.ts` | `EcoState.starter` + `refunds`, `starterOffer`, `grantPurchase`, `ackRefund` |
| `phaser-game/src/economy/protocol.ts` | Actions `redeemPurchase`, `ackRefund`; `ActionContext.purchase`; `RunOutput.purchaseWrites` |
| `phaser-game/src/economy/remote.ts` | Facade: `redeemPurchase`, `ackRefund` |
| `functions/src/billing.ts` (new) | `PlayApi`, secret-backed impl, emulator fake, `verifyPurchase`, `ledgerId`, `sweepVoided` |
| `functions/src/index.ts` | Secret, `redeemPurchase` wiring in `eco`, `voidedPurchasesSweep` |
| `phaser-game/src/native/billing.ts` (new) | Only importer of the store plugin; no-op on web |
| `phaser-game/src/scenes/ShopScene.ts` | Real Gems + Starter Bundle tiles, Restore, spinner |
| `phaser-game/src/ui/shell.ts` | One-time refund notice |

---

### Task 1: Catalogue and engine state

**Files:**
- Create: `phaser-game/src/economy/purchases.ts`
- Create: `phaser-game/src/economy/purchases.test.ts`
- Modify: `phaser-game/src/economy/economy.ts` (EcoState ~L84-100, `defaultEco` ~L186, `migrateEco` ~L205, `tally` ~L538, new methods after `buyGearPack`, import block ~L24-52)
- Test: `phaser-game/src/economy/economy.test.ts`

**Interfaces:**
- Produces (`purchases.ts`): `GEM_PACKS`, `STARTER`, `ProductId`, `PRODUCT_IDS`, `isProductId(x): x is ProductId`, `Grant {gems, coins, cards}`, `grantOf(id): Grant`, `PurchaseDoc`, `accountHash(uid): Promise<string>`, `bonusPercent(gems, priceMicros, baseGems, basePriceMicros): number | null`.
- Produces (`Economy`): `starterOffer(): { open: boolean; bought: boolean; endsAt: number | null }`, `grantPurchase(id: ProductId, archerId?: ArcherId | null): Result<{ grant: Grant; archerId: ArcherId | null }>`, `ackRefund(): Result`; `EcoState.starter: { offeredAt: number | null; bought: boolean }`, `EcoState.refunds: { gems: number }`.

- [ ] **Step 1: Write the failing tests**

Create `phaser-game/src/economy/purchases.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { accountHash, bonusPercent, GEM_PACKS, grantOf, isProductId, PRODUCT_IDS, STARTER } from './purchases';

describe('purchase catalogue (ECONOMY.md §11.2)', () => {
  it('lists six gem packs and the Starter Bundle', () => {
    expect(GEM_PACKS.map((p) => p.gems)).toEqual([80, 250, 500, 1200, 2500, 6500]);
    expect(PRODUCT_IDS).toHaveLength(7);
    expect(isProductId('gems_500')).toBe(true);
    expect(isProductId('starter_bundle')).toBe(true);
    expect(isProductId('remove_ads')).toBe(false);
    expect(isProductId(7)).toBe(false);
  });
  it('grants what the product says', () => {
    expect(grantOf('gems_250')).toEqual({ gems: 250, coins: 0, cards: 0 });
    expect(grantOf('starter_bundle')).toEqual({ gems: 300, coins: 5000, cards: 50 });
    expect(STARTER.windowMs).toBe(72 * 3_600_000);
  });
  it('hashes the account id deterministically and without the uid in it', async () => {
    const a = await accountHash('uid-1');
    expect(a).toBe(await accountHash('uid-1'));
    expect(a).not.toBe(await accountHash('uid-2'));
    expect(a).toHaveLength(32);
    expect(a).not.toContain('uid-1');
  });
  it('computes the bonus ribbon from real prices, hidden under 5%', () => {
    // 80 gems at 0.99 is the base; 500 gems at 4.99 is +24%; 250 at 2.99 is only +3%.
    expect(bonusPercent(500, 4_990_000, 80, 990_000)).toBe(24);
    expect(bonusPercent(250, 2_990_000, 80, 990_000)).toBeNull();
    // The same ratio in another currency gives the same answer.
    expect(bonusPercent(500, 600_000_000, 80, 119_000_000)).toBe(bonusPercent(500, 6_000, 80, 1_190));
  });
});
```

Append to `phaser-game/src/economy/economy.test.ts` (extend the first import line with `STARTER` and add `import { STARTER } from './purchases';` as a new import line):

```ts
describe('purchases credited by the engine (ECONOMY.md §11.2)', () => {
  const play = (eco: Economy, n: number) => {
    for (let i = 0; i < n; i++) eco.recordResult(`starter-${i}`, i % 2 === 0);
  };

  it('a gem pack adds its gems', () => {
    const { prof, eco } = setup();
    expect(eco.grantPurchase('gems_500')).toMatchObject({ ok: true, grant: { gems: 500, coins: 0, cards: 0 }, archerId: null });
    expect(prof.gems).toBe(500);
  });

  it('the Starter Bundle opens after the 3rd match and not before', () => {
    const { prof, eco } = setup();
    expect(eco.starterOffer()).toEqual({ open: false, bought: false, endsAt: null });
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
    play(eco, 2);
    expect(eco.starterOffer().open).toBe(false);
    play(eco, 1);
    const o = eco.starterOffer();
    expect(o.open).toBe(true);
    expect(o.endsAt).toBe(prof.eco.starter.offeredAt! + STARTER.windowMs);
  });

  it('the Starter Bundle is sold once, to the chosen Rare archer, inside its 72 hours', () => {
    const { prof, eco, advance } = setup();
    play(eco, 3);
    const gems = prof.gems;
    const coins = prof.coins;
    expect(eco.grantPurchase('starter_bundle', 'hunter')).toMatchObject({ ok: true, archerId: 'hunter', grant: { gems: 300, coins: 5000, cards: 50 } });
    expect(prof.gems).toBe(gems + 300);
    expect(prof.coins).toBe(coins + 5000);
    expect(prof.eco.archers.hunter.cards).toBe(50);
    expect(eco.starterOffer()).toEqual({ open: false, bought: true, endsAt: null });
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
    advance(1);
  });

  it('a non-Rare or missing archer choice falls back to the first Rare archer not owned', () => {
    const { prof, eco } = setup();
    play(eco, 3);
    expect(eco.grantPurchase('starter_bundle', 'phoenix')).toMatchObject({ ok: true, archerId: 'ranger' });
    expect(prof.eco.archers.ranger.cards).toBe(50);
  });

  it('the Starter Bundle expires 72 hours after the 3rd match', () => {
    const { eco, advance } = setup();
    play(eco, 3);
    advance(STARTER.windowMs - 1);
    expect(eco.starterOffer().open).toBe(true);
    advance(2);
    expect(eco.starterOffer().open).toBe(false);
    expect(eco.grantPurchase('starter_bundle').ok).toBe(false);
  });

  it('an unknown product is refused', () => {
    const { eco } = setup();
    expect(eco.grantPurchase('remove_ads' as never).ok).toBe(false);
  });

  it('a refund notice is cleared by ackRefund; old saves start with none', () => {
    const { prof, eco } = setup();
    prof.eco.refunds.gems = 80;
    expect(eco.ackRefund().ok).toBe(true);
    expect(prof.eco.refunds.gems).toBe(0);
    const old = { ...defaultEco() } as unknown as Parameters<typeof migrateEco>[0];
    delete (old as { starter?: unknown }).starter;
    delete (old as { refunds?: unknown }).refunds;
    const e = migrateEco(old, false);
    expect(e.starter).toEqual({ offeredAt: null, bought: false });
    expect(e.refunds).toEqual({ gems: 0 });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/purchases.test.ts src/economy/economy.test.ts -t "purchase"`
Expected: FAIL — cannot find module `./purchases`; `grantPurchase is not a function`.

- [ ] **Step 3: Write `purchases.ts`**

Create `phaser-game/src/economy/purchases.ts`:

```ts
import type { ArcherId } from './data';

/** Gem packs sold for real money through Google Play (ECONOMY.md §11.2); consumables. */
export const GEM_PACKS = [
  { id: 'gems_80', gems: 80 },
  { id: 'gems_250', gems: 250 },
  { id: 'gems_500', gems: 500 },
  { id: 'gems_1200', gems: 1200 },
  { id: 'gems_2500', gems: 2500 },
  { id: 'gems_6500', gems: 6500 },
] as const;
export type GemPackId = (typeof GEM_PACKS)[number]['id'];

/** The one-time Starter Bundle (non-consumable): offered after the 3rd match, for 72 hours, once per account. */
export const STARTER = { id: 'starter_bundle', gems: 300, coins: 5000, cards: 50, afterMatches: 3, windowMs: 72 * 3_600_000 } as const;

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
```

- [ ] **Step 4: Add the engine state and methods**

In `phaser-game/src/economy/economy.ts`:

Add to the existing `./data` import nothing new; add a new import after it:

```ts
import { Grant, grantOf, isProductId, ProductId, STARTER } from './purchases';
```

In `EcoState` (after `deals: {...};`):

```ts
  /** The Starter Bundle's window (ECONOMY.md §11.2): set at the player's 3rd match. */
  starter: { offeredAt: number | null; bought: boolean };
  /** Gems taken back by refunds since the player last saw the notice. */
  refunds: { gems: number };
```

In `defaultEco()` (after the `deals:` line):

```ts
    starter: { offeredAt: null, bought: false },
    refunds: { gems: 0 },
```

In `migrateEco` (after the `e.deals.wild = ...` line):

```ts
  e.starter = { offeredAt: typeof raw?.starter?.offeredAt === 'number' ? raw.starter.offeredAt : null, bought: !!raw?.starter?.bought };
  e.refunds = { gems: Math.max(0, Math.floor(Number(raw?.refunds?.gems) || 0)) };
```

In `tally(won)` right after `else p.losses++;`:

```ts
    if (this.e.starter.offeredAt === null && p.wins + p.losses >= STARTER.afterMatches) this.e.starter.offeredAt = this.now();
```

Add these methods after `buyGearPack`:

```ts
  /** The Starter Bundle's state: open for 72 h after the 3rd match, until bought. */
  starterOffer(): { open: boolean; bought: boolean; endsAt: number | null } {
    const s = this.e.starter;
    if (s.bought) return { open: false, bought: true, endsAt: null };
    if (s.offeredAt === null) return { open: false, bought: false, endsAt: null };
    const endsAt = s.offeredAt + STARTER.windowMs;
    return { open: this.now() < endsAt, bought: false, endsAt };
  }

  /**
   * Credits a verified purchase (the server calls this after checking Google Play). A gem pack adds
   * its gems; the Starter Bundle adds gems, coins and cards for a Rare archer, once, inside its window.
   */
  grantPurchase(id: ProductId, archerId?: ArcherId | null): Result<{ grant: Grant; archerId: ArcherId | null }> {
    if (!isProductId(id)) return { ok: false, reason: 'Unknown product' };
    const grant = grantOf(id);
    if (id !== STARTER.id) {
      this.prof.gems += grant.gems;
      this.commit();
      return { ok: true, grant, archerId: null };
    }
    const offer = this.starterOffer();
    if (offer.bought) return { ok: false, reason: 'Starter Bundle already bought' };
    if (!offer.open) return { ok: false, reason: 'Starter Bundle is not available' };
    const target = archerId && ARCHERS[archerId]?.rarity === 'rare' ? archerId : this.firstUnownedRare();
    this.prof.gems += grant.gems;
    this.prof.coins += grant.coins;
    this.addCards(target, grant.cards);
    this.e.starter.bought = true;
    this.commit();
    return { ok: true, grant, archerId: target };
  }

  private firstUnownedRare(): ArcherId {
    const rares = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
    return rares.find((id) => !this.e.archers[id].owned) ?? rares[0];
  }

  /** The player has seen the "a purchase was refunded" notice. */
  ackRefund(): Result {
    this.e.refunds.gems = 0;
    this.commit();
    return { ok: true };
  }
```

- [ ] **Step 5: Run tests and typecheck**

Run: `cd phaser-game && npx vitest run src/economy && npm run typecheck`
Expected: PASS. If `ARCHER_IDS` / `ARCHERS` are not in scope in `economy.ts`, they are already imported there (`ARCHERS` is used by `buyWildCard`); add `ARCHER_IDS` to the `./data` import if `tsc` asks.

- [ ] **Step 6: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git add phaser-game/src/economy/purchases.ts phaser-game/src/economy/purchases.test.ts phaser-game/src/economy/economy.ts phaser-game/src/economy/economy.test.ts
git commit -m "Add the purchase catalogue and engine state for gem packs and the Starter Bundle

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- phaser-game/src/economy/purchases.ts phaser-game/src/economy/purchases.test.ts phaser-game/src/economy/economy.ts phaser-game/src/economy/economy.test.ts
```

---

### Task 2: Clawback and the protocol actions

**Files:**
- Modify: `phaser-game/src/economy/purchases.ts` (add `clawback`)
- Modify: `phaser-game/src/economy/purchases.test.ts`
- Modify: `phaser-game/src/economy/protocol.ts` (action union ~L12, `ActionContext` ~L50, `RunOutput` ~L73, `runAction` locals ~L180 and switch, return ~L398)
- Modify: `phaser-game/src/economy/remote.ts`
- Modify: `phaser-game/src/native/events.ts`
- Test: `phaser-game/src/economy/protocol.test.ts`

**Interfaces:**
- Consumes: Task 1 (`PurchaseDoc`, `Economy.grantPurchase`, `Economy.ackRefund`).
- Produces: `clawback(state: EcoSnapshot, doc: PurchaseDoc, now: number): { state: EcoSnapshot; taken: Grant }`; `ActionContext.purchase?: { ledger: PurchaseDoc | null }`; `RunOutput.purchaseWrites?: Record<string, PurchaseDoc>` (keyed by purchase token); actions `'redeemPurchase'` (args `{ productId, token, archerId? }`) and `'ackRefund'`; facade `redeemPurchase(productId, token, archerId?)` and `ackRefund()`.

- [ ] **Step 1: Write the failing tests**

Append to `phaser-game/src/economy/purchases.test.ts` (add `clawback, PurchaseDoc` to the import and `import { freshSnapshot } from './snapshot';`):

```ts
describe('clawback of a voided purchase', () => {
  const doc = (over: Partial<PurchaseDoc> = {}): PurchaseDoc => ({
    uid: 'u1', productId: 'gems_500', token: 't1', grant: { gems: 500, coins: 0, cards: 0 }, archerId: null, createdAt: 1, voidedAt: null, taken: null, ...over,
  });

  it('subtracts the gems and may leave the balance negative', () => {
    const s = freshSnapshot();
    s.gems = 120;
    const { state, taken } = clawback(s, doc(), 99);
    expect(state.gems).toBe(-380);
    expect(taken).toEqual({ gems: 500, coins: 0, cards: 0 });
    expect(state.eco.refunds.gems).toBe(500);
    expect(state.version).toBe(s.version + 1);
    expect(s.gems).toBe(120); // the input is not mutated
  });

  it('takes a bundle’s coins and cards back only down to zero', () => {
    const s = freshSnapshot();
    s.coins = 1200;
    s.eco.archers.hunter.cards = 20;
    const d = doc({ productId: 'starter_bundle', grant: { gems: 300, coins: 5000, cards: 50 }, archerId: 'hunter' });
    const { state, taken } = clawback(s, d, 99);
    expect(state.coins).toBe(0);
    expect(state.eco.archers.hunter.cards).toBe(0);
    expect(taken).toEqual({ gems: 300, coins: 1200, cards: 20 });
  });
});
```

Append to `phaser-game/src/economy/protocol.test.ts` inside the main `describe`:

```ts
  it('redeemPurchase credits once, replays are no-ops, and another account is refused', () => {
    const s = run(null, 'load').state;
    const args = { productId: 'gems_500', token: 'tok-1' };
    const ok = runAction(s, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: null } });
    expect(ok.result).toMatchObject({ ok: true, grant: { gems: 500 } });
    expect(ok.state.gems).toBe(s.gems + 500);
    const doc = ok.purchaseWrites!['tok-1']!;
    expect(doc).toMatchObject({ uid: 'uid-1', productId: 'gems_500', createdAt: T, voidedAt: null });

    const again = runAction(ok.state, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: doc } });
    expect(again.result).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(again.state.gems).toBe(ok.state.gems);
    expect(again.purchaseWrites).toBeUndefined();

    const other = runAction(ok.state, 'uid-2', { action: 'redeemPurchase', args }, T, rng(), false, { purchase: { ledger: doc } });
    expect((other.result as { ok: boolean }).ok).toBe(false);
  });

  it('redeemPurchase refuses bad arguments and an unverified call', () => {
    const s = run(null, 'load').state;
    const call = (args: unknown, ctx = { purchase: { ledger: null } }) => runAction(s, 'uid-1', { action: 'redeemPurchase', args }, T, rng(), false, ctx);
    expect(() => call({ productId: 'remove_ads', token: 'x' })).toThrow(ArgError);
    expect(() => call({ productId: 'gems_80', token: '' })).toThrow(ArgError);
    expect(() => runAction(s, 'uid-1', { action: 'redeemPurchase', args: { productId: 'gems_80', token: 'x' } }, T, rng(), false)).toThrow(ArgError);
  });

  it('ackRefund clears the refund notice', () => {
    const s = run(null, 'load').state;
    s.eco.refunds.gems = 80;
    expect(run(s, 'ackRefund').state.eco.refunds.gems).toBe(0);
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd phaser-game && npx vitest run src/economy/purchases.test.ts src/economy/protocol.test.ts`
Expected: FAIL — `clawback` is not exported; `unknown action redeemPurchase`.

- [ ] **Step 3: Add `clawback`**

Append to `phaser-game/src/economy/purchases.ts` (add `import type { EcoSnapshot } from './snapshot';` at the top):

```ts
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
```

- [ ] **Step 4: Wire the protocol**

In `phaser-game/src/economy/protocol.ts`:

Add imports: `import { isProductId, PurchaseDoc } from './purchases';`

In the `EcoAction` union add, after the `buyWildCard | buyCoinPack | buyGearPack` line:

```ts
  /** Real-money purchases (docs/superpowers/specs/2026-12-07-play-billing-design.md). */
  | 'redeemPurchase' | 'ackRefund'
```

In `ActionContext` add:

```ts
  /** For redeemPurchase: the purchase was verified with Google Play by the function; the ledger doc if the token was redeemed before. */
  purchase?: { ledger: PurchaseDoc | null };
```

In `RunOutput` add:

```ts
  /** purchases/{sha256(token)} ledger docs to write in the same transaction, keyed by purchase token. */
  purchaseWrites?: Record<string, PurchaseDoc>;
```

In `runAction`, next to `const matchWrites ...` add `const purchaseWrites: Record<string, PurchaseDoc> = {};`

Add switch cases after `case 'buyGearPack': {...}`:

```ts
    case 'redeemPurchase': {
      if (!isProductId(a.productId)) throw new ArgError('bad product');
      const token = str(a.token, 4096, 'token');
      const archerId = a.archerId == null ? null : archer(a.archerId);
      const p = ctx.purchase;
      if (!p) throw new ArgError('purchase not verified');
      if (p.ledger) {
        result = p.ledger.uid === uid ? { ok: true, alreadyProcessed: true, grant: p.ledger.grant } : { ok: false, reason: 'Purchase token already used' };
        break;
      }
      const g = eco.grantPurchase(a.productId, archerId);
      result = g;
      if (g.ok) purchaseWrites[token] = { uid, productId: a.productId, token, grant: g.grant, archerId: g.archerId, createdAt: now, voidedAt: null, taken: null };
      break;
    }
    case 'ackRefund': result = eco.ackRefund(); break;
```

In the final `return {...}` add: `...(Object.keys(purchaseWrites).length ? { purchaseWrites } : {}),`

`phaser-game/src/economy/remote.ts`, after `buyGearPack`:

```ts
  /** Server-only: the purchase was verified by the function, so nothing is predicted on the device. */
  async redeemPurchase(productId: ProductId, token: string, archerId: ArcherId | null): Promise<{ ok: boolean; reason?: string; alreadyProcessed?: boolean }> {
    if (!this.remote) return { ok: false, reason: 'Purchases need an account' };
    const r = (await this.send({ action: 'redeemPurchase', args: { productId, token, archerId } })) as { ok: boolean; reason?: string; alreadyProcessed?: boolean } | null;
    return r ?? { ok: false, reason: OFFLINE };
  }
  ackRefund() { return this.det(() => this.engine.ackRefund(), { action: 'ackRefund' }); }
```

and add `import type { ProductId } from './purchases';` to its imports.

`phaser-game/src/native/events.ts`: add before `case 'claimChallenge':`

```ts
    case 'redeemPurchase':
      return [{ name: 'purchase_redeemed', params: { product: String(a.productId) } }];
```

- [ ] **Step 5: Run tests and typecheck**

Run: `cd phaser-game && npx vitest run src/economy && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git add phaser-game/src/economy/purchases.ts phaser-game/src/economy/purchases.test.ts phaser-game/src/economy/protocol.ts phaser-game/src/economy/protocol.test.ts phaser-game/src/economy/remote.ts phaser-game/src/native/events.ts
git commit -m "Add redeemPurchase and ackRefund actions and the refund clawback

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- phaser-game/src/economy/purchases.ts phaser-game/src/economy/purchases.test.ts phaser-game/src/economy/protocol.ts phaser-game/src/economy/protocol.test.ts phaser-game/src/economy/remote.ts phaser-game/src/native/events.ts
```

---

### Task 3: Server — Play verification, ledger, refund sweep

**Files:**
- Create: `functions/src/billing.ts`
- Create: `functions/test/billing.test.ts`
- Modify: `functions/src/index.ts`
- Modify: `functions/package.json` (add `google-auth-library`)
- Modify: `functions/test/eco.emulator.test.ts`
- Modify: `functions/.secret.local` (local only; not committed)

**Interfaces:**
- Consumes: `accountHash`, `PurchaseDoc`, `clawback`, `isProductId` (Task 1/2); `runAction(..., ctx.purchase)`; `RunOutput.purchaseWrites`.
- Produces (`billing.ts`): `PACKAGE_NAME`, `interface PlayApi { getPurchase(productId, token): Promise<PlayPurchase>; consume(productId, token): Promise<void>; listVoided(sinceMs: number): Promise<VoidedItem[]> }`, `playApiFromSecret(json: string): PlayApi | null`, `emulatorPlayApi(): PlayApi`, `class PurchaseRefused extends Error`, `verifyPurchase(play, productId, token, uid): Promise<void>`, `ledgerId(token): string`, `planClawbacks(items, ledger lookup)` helper described below.

- [ ] **Step 1: Write the failing test (pure parts)**

Create `functions/test/billing.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { accountHash } from '../../phaser-game/src/economy/purchases';
import { ledgerId, PlayApi, PurchaseRefused, verifyPurchase } from '../src/billing';

const fake = (over: Partial<Awaited<ReturnType<PlayApi['getPurchase']>>> = {}): PlayApi => ({
  getPurchase: async () => ({ purchaseState: 0, ...over }),
  consume: async () => {},
  listVoided: async () => [],
});

describe('verifyPurchase', () => {
  it('accepts a purchased token bound to this account', async () => {
    const play = fake({ obfuscatedExternalAccountId: await accountHash('uid-1') });
    await expect(verifyPurchase(play, 'gems_500', 'tok', 'uid-1')).resolves.toBeUndefined();
  });
  it('refuses a token bought by another account', async () => {
    const play = fake({ obfuscatedExternalAccountId: await accountHash('uid-2') });
    await expect(verifyPurchase(play, 'gems_500', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('refuses a purchase with no account binding', async () => {
    await expect(verifyPurchase(fake(), 'gems_500', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('refuses a token that is not in the purchased state (pending or cancelled)', async () => {
    const play = fake({ purchaseState: 1, obfuscatedExternalAccountId: await accountHash('uid-1') });
    await expect(verifyPurchase(play, 'gems_500', 'tok', 'uid-1')).rejects.toBeInstanceOf(PurchaseRefused);
  });
  it('turns a Play API failure into a retryable refusal', async () => {
    const play: PlayApi = { getPurchase: async () => { throw new Error('boom'); }, consume: async () => {}, listVoided: async () => [] };
    await expect(verifyPurchase(play, 'gems_500', 'tok', 'uid-1')).rejects.toThrow(/Could not verify/);
  });
  it('keys the ledger by a hash of the token, safe as a document id', () => {
    expect(ledgerId('a/b.c-d')).toMatch(/^[0-9a-f]{64}$/);
    expect(ledgerId('a')).not.toBe(ledgerId('b'));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd functions && npx vitest run test/billing.test.ts`
Expected: FAIL — cannot find module `../src/billing`.

- [ ] **Step 3: Implement `billing.ts`**

Run first: `cd functions && npm install google-auth-library@^10` (it is already installed transitively by `firebase-admin`; this adds it to `dependencies`). Then create `functions/src/billing.ts`:

```ts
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
```

- [ ] **Step 4: Run the unit test**

Run: `cd functions && npx vitest run test/billing.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Wire `eco` and the sweep in `index.ts`**

In `functions/src/index.ts`:

Imports (add):

```ts
import { clawback, PurchaseDoc } from '../../phaser-game/src/economy/purchases';
import { emulatorPlayApi, ledgerId, PlayApi, playApiFromSecret, PurchaseRefused, verifyPurchase } from './billing';
```

After the `PHOTON_SECRET` line add:

```ts
/** Service-account JSON for the Play Developer API (Play Console → API access). Emulator: unset → the test fake. */
const PLAY_ACCOUNT = defineSecret('GOOGLE_PLAY_SERVICE_ACCOUNT');
const playApi = (): PlayApi | null => {
  const real = playApiFromSecret(PLAY_ACCOUNT.value() || '');
  return real ?? (process.env.FUNCTIONS_EMULATOR === 'true' ? emulatorPlayApi() : null);
};
```

Change the `eco` options to `secrets: [LOADOUT_KEY, PLAY_ACCOUNT]`.

In the `eco` handler, inside `try {`, right before `const out = await db.runTransaction(async (tx) => {` add:

```ts
    // Real-money purchase: ask Google Play first (a network call, so outside the transaction).
    let redeem: { productId: string; token: string } | null = null;
    if (req.action === 'redeemPurchase') {
      const a = (req.args ?? {}) as { productId?: unknown; token?: unknown };
      const token = typeof a.token === 'string' ? a.token : '';
      if (typeof a.productId !== 'string' || !token || token.length > 4096) throw new HttpsError('invalid-argument', 'bad purchase');
      const play = playApi();
      const refuse = async (reason: string) => {
        const snap = await ref.get();
        const state = snap.exists ? stripTs(snap.data() as EcoSnapshot) : runAction(null, uid, { action: 'load' }, Date.now(), rng, linked).state;
        return { result: { ok: false, reason }, state };
      };
      if (!play) return refuse('Purchases are not available yet');
      try {
        await verifyPurchase(play, a.productId, token, uid);
      } catch (e) {
        if (e instanceof PurchaseRefused) return refuse(e.message);
        throw e;
      }
      redeem = { productId: a.productId, token };
    }
```

Inside the transaction, with the other reads (before `runAction`), add:

```ts
      const ledgerSnap = redeem ? await tx.get(db.doc(`purchases/${ledgerId(redeem.token)}`)) : null;
      const purchase = redeem ? { ledger: ledgerSnap!.exists ? (ledgerSnap!.data() as PurchaseDoc) : null } : undefined;
```

pass `purchase` in the `runAction` context object (`{ matches, bots, config: cfg, integrity, flagCleared, purchase }`), and with the other writes (after `tx.set(ref, ...)`):

```ts
      for (const [token, d] of Object.entries(r.purchaseWrites ?? {})) tx.set(db.doc(`purchases/${ledgerId(token)}`), d);
```

After the transaction (`const out = ...;`) and before `await publishCard(...)` add:

```ts
    // Consume after the credit is committed (best-effort: a failure never undoes it; a replay retries it).
    // A consumable is consumed here; the non-consumable Starter Bundle is acknowledged by the app.
    if (redeem && (out.result as { ok?: boolean }).ok && redeem.productId !== 'starter_bundle') {
      await playApi()?.consume(redeem.productId, redeem.token).catch((e) => console.error('consume failed (non-fatal)', e));
    }
```

Add the sweep after `botsTick`:

```ts
/**
 * Every 6 hours: purchases Google voided (refunds, cancellations, chargebacks) are taken back
 * (purchases.ts clawback). Idempotent: a ledger row with voidedAt is skipped; each run re-reads a 2-day
 * overlap, and Google keeps about 30 days of history.
 */
export const voidedPurchasesSweep = onSchedule({ schedule: 'every 6 hours', region: 'asia-south1', maxInstances: 1, secrets: [PLAY_ACCOUNT] }, async () => {
  const play = playApi();
  if (!play) return;
  const now = Date.now();
  const cfgRef = db.doc('config/billing');
  const last = ((await cfgRef.get()).get('lastSweepAt') as number | undefined) ?? now - 30 * 86_400_000;
  const items = await play.listVoided(Math.max(now - 30 * 86_400_000, last - 2 * 86_400_000));
  for (const v of items) {
    const lRef = db.doc(`purchases/${ledgerId(v.purchaseToken)}`);
    await db.runTransaction(async (tx) => {
      const l = await tx.get(lRef);
      if (!l.exists) return;
      const doc = l.data() as PurchaseDoc;
      if (doc.voidedAt) return;
      const eRef = db.doc(`economy/${doc.uid}`);
      const e = await tx.get(eRef);
      if (!e.exists) return;
      const { state, taken } = clawback(stripTs(e.data() as EcoSnapshot), doc, now);
      tx.set(eRef, { ...state, updatedAt: FieldValue.serverTimestamp() });
      tx.set(lRef, { ...doc, voidedAt: now, taken });
    });
  }
  await cfgRef.set({ lastSweepAt: now }, { merge: true });
});
```

- [ ] **Step 6: Add the emulator test**

Append inside the `describe` in `functions/test/eco.emulator.test.ts` (import `accountHash` from `'../../phaser-game/src/economy/purchases'` at the top):

```ts
  it('redeemPurchase credits gems once, in the ledger and the economy together (emulator Play fake)', async () => {
    const uid = auth.currentUser!.uid;
    const token = `test-${await accountHash(uid)}-1`;
    const before = (await call('load')).state.gems;
    const a = await call('redeemPurchase', { productId: 'gems_500', token });
    expect(a.result).toMatchObject({ ok: true, grant: { gems: 500 } });
    expect(a.state.gems).toBe(before + 500);
    const b = await call('redeemPurchase', { productId: 'gems_500', token });
    expect(b.result).toMatchObject({ ok: true, alreadyProcessed: true });
    expect(b.state.gems).toBe(before + 500);
    // A token bound to a different account is refused and changes nothing.
    const other = await call('redeemPurchase', { productId: 'gems_500', token: `test-${'0'.repeat(32)}-2` });
    expect(other.result).toMatchObject({ ok: false });
    expect(other.state.gems).toBe(before + 500);
    // The ledger is server-only: clients cannot read it.
    await expect(getDoc(doc(db, 'purchases', 'anything'))).rejects.toMatchObject({ code: 'permission-denied' });
  });
```

Add `GOOGLE_PLAY_SERVICE_ACCOUNT=` as an empty line to `functions/.secret.local` (so the emulator can load the secret definition; the file is not committed).

- [ ] **Step 6b: Keep `google-auth-library` out of the bundle, and anonymise purchases on account deletion**

In `functions/build.mjs` change the `external` line to:

```js
  external: ['firebase-admin', 'firebase-functions', 'google-auth-library'],
```

(esbuild builds an ES module here, and bundling this CommonJS library would fail at run time with "Dynamic require is not supported"; as an external it is installed from `functions/package.json` at deploy.)

In `purgeUser` in `functions/src/index.ts`, just before `await batch.commit();`, add (the ledger row stays so a token can never be redeemed again, but it no longer names the deleted player):

```ts
  const bought = await db.collection('purchases').where('uid', '==', uid).get();
  for (const d of bought.docs) batch.update(d.ref, { uid: 'deleted' });
```

- [ ] **Step 7: Confirm the Firestore rules already deny the new collections**

Run: `cd phaser-game && grep -n "match /" firestore.rules | head -30`
Expected: no rule allows reads/writes for `purchases/**` or `config/**` (the default is deny). If a catch-all allows them, add `match /purchases/{id} { allow read, write: if false; }`.

- [ ] **Step 8: Run everything**

Run: `cd functions && npm run typecheck && npx vitest run test/billing.test.ts && npm run test:emulator`
Expected: PASS (the emulator run starts Auth/Firestore/Functions via `firebase emulators:exec`; it needs Java 21 as in `.claude/launch.json`).

- [ ] **Step 9: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git add functions/src/billing.ts functions/src/index.ts functions/build.mjs functions/test/billing.test.ts functions/test/eco.emulator.test.ts functions/package.json functions/package-lock.json
git commit -m "Verify Play purchases on the server and claw back voided ones

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- functions/src/billing.ts functions/src/index.ts functions/build.mjs functions/test/billing.test.ts functions/test/eco.emulator.test.ts functions/package.json functions/package-lock.json
```

---

### Task 4: Client store wrapper

**Files:**
- Modify: `phaser-game/package.json` (dependency)
- Create: `phaser-game/src/native/billingChoice.ts` (pure, so its test never imports the store, the economy facade or `localStorage`)
- Create: `phaser-game/src/native/billing.ts`
- Create: `phaser-game/src/native/billing.test.ts`
- Modify: `phaser-game/src/account/account.ts` (~L207)

**Interfaces:**
- Consumes: `accountHash`, `ProductId`, `GEM_PACKS`, `STARTER`, `PRODUCT_IDS` (Task 1); `economy.redeemPurchase` (Task 2).
- Produces: `billing.available(): boolean`; `billing.init(uid: string): Promise<void>`; `billing.price(id: ProductId): { text: string; micros: number; currency: string } | null`; `billing.buy(id: ProductId, archerId?: ArcherId): Promise<void>`; `billing.restore(): Promise<void>`; `billing.onChange(fn: () => void): () => void`; `billing.pending(): ProductId | null`; `billing.onResult(fn: (r: { ok: boolean; productId: ProductId; reason?: string }) => void): () => void`.

- [ ] **Step 1: Confirm the plugin before installing it**

Run: `cd phaser-game && npm view cordova-plugin-purchase version dist-tags --json && npm view cordova-plugin-purchase description`
Expected: a recent 13.x version. Then check three facts in the plugin's README (`npm view cordova-plugin-purchase readme`, or after installing, `node_modules/cordova-plugin-purchase/README.md`): (a) it supports Capacitor 8, (b) its Google Play Billing library version is **8 or newer** (Google blocks new uploads built on Billing 7), (c) the `store.applicationUsername` / obfuscated account id option for Google Play. **If any of (a)–(c) fails, STOP and ask the owner**: the alternatives are `@capgo/native-purchases` and Capawesome's plugin, and only `src/native/billing.ts` changes.

- [ ] **Step 2: Install and sync**

Run: `cd phaser-game && npm install cordova-plugin-purchase && npx cap sync android`
Expected: the plugin is listed in `package.json`; `cap sync` finishes without errors. Then read the plugin's type declarations (`ls node_modules/cordova-plugin-purchase/www/` and open `store.d.ts`) and note the exact names this plan uses below (`CdvPurchase.store`, `ProductType`, `Platform`, `store.register`, `store.initialize`, `store.when().approved`, `store.get`, `offer.order`, `store.restorePurchases`, `transaction.finish`, `transaction.nativePurchase.purchaseToken`, `store.applicationUsername`). If a name differs in the installed version, use the installed name; keep the wrapper's public API unchanged.

- [ ] **Step 3: Write the failing test (the pure price helper)**

Create `phaser-game/src/native/billing.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { starterArcherKey, pendingArcher } from './billingChoice';

describe('pending Starter Bundle archer choice', () => {
  it('is remembered per product and read back once', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    expect(pendingArcher(store)).toBeNull();
    store.setItem(starterArcherKey, 'hunter');
    expect(pendingArcher(store)).toBe('hunter');
    expect(pendingArcher(store)).toBeNull();
  });
  it('ignores a value that is not an archer', () => {
    const store = { getItem: () => 'dragon', setItem: () => {}, removeItem: () => {} };
    expect(pendingArcher(store)).toBeNull();
  });
});
```

- [ ] **Step 4: Run to verify it fails**

Run: `cd phaser-game && npx vitest run src/native/billing.test.ts`
Expected: FAIL — cannot find module `./billingChoice`.

- [ ] **Step 5: Implement the pure helper, then the wrapper**

Create `phaser-game/src/native/billingChoice.ts`:

```ts
import { ARCHER_IDS, ArcherId } from '../economy/data';

export const starterArcherKey = 'stickarcher.starterArcher';

type Mem = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** The Rare archer chosen for the Starter Bundle before paying, read back once (so a recovered purchase still delivers to them). */
export function pendingArcher(store: Mem): ArcherId | null {
  const v = store.getItem(starterArcherKey);
  store.removeItem(starterArcherKey);
  return ARCHER_IDS.includes(v as ArcherId) ? (v as ArcherId) : null;
}
```

Create `phaser-game/src/native/billing.ts`:

```ts
import { Capacitor } from '@capacitor/core';
import { FirebaseAnalytics } from '@capacitor-firebase/analytics';
import { economy } from '../economy';
import type { ArcherId } from '../economy/data';
import { accountHash, GEM_PACKS, PRODUCT_IDS, ProductId, STARTER } from '../economy/purchases';
import { pendingArcher, starterArcherKey } from './billingChoice';

/**
 * Google Play Billing through `cordova-plugin-purchase` — the only file that touches the plugin.
 * Nothing here changes a balance: an approved purchase is sent to the server (redeemPurchase) and
 * only a server "ok" lets the plugin finish it. No-op on the web build.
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
let ready = false;
let busy: ProductId | null = null;
const changed = () => listeners.forEach((f) => f());

// The plugin's global; typed loosely on purpose so the rest of the app never sees it.
const cdv = () => (window as unknown as { CdvPurchase?: any }).CdvPurchase;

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
    if (ready || Capacitor.getPlatform() !== 'android') return;
    const C = cdv();
    if (!C) return;
    const { store, ProductType, Platform } = C;
    store.applicationUsername = await accountHash(uid); // sent to Google as the obfuscated account id
    store.register(
      PRODUCT_IDS.map((id) => ({
        id,
        type: id === STARTER.id ? ProductType.NON_CONSUMABLE : ProductType.CONSUMABLE,
        platform: Platform.GOOGLE_PLAY,
      })),
    );
    store.when().approved(async (tx: any) => {
      const id = tx.products?.[0]?.id as ProductId | undefined;
      const token = tx.nativePurchase?.purchaseToken as string | undefined;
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
        const phase = store.get(id)?.offers?.[0]?.pricingPhases?.[0];
        void FirebaseAnalytics.logEvent({ name: 'purchase', params: { currency: String(phase?.currency ?? ''), value: Number(phase?.priceMicros ?? 0) / 1e6, item: id } }).catch(() => undefined);
      }
      resultListeners.forEach((f) => f({ ok: r.ok, productId: id, reason: r.reason }));
      changed();
    });
    store.error?.((e: { message?: string }) => {
      busy = null;
      changed();
      console.warn('store error', e?.message);
    });
    await store.initialize([Platform.GOOGLE_PLAY]);
    ready = GEM_PACKS.some((p) => !!store.get(p.id));
    store.update?.(); // the plugin re-checks owned purchases, so an unconsumed one is delivered again
    changed();
  },

  /** The store's localized price for a product, or null when the store has not answered. */
  price(id: ProductId): StorePrice | null {
    const phase = cdv()?.store?.get(id)?.offers?.[0]?.pricingPhases?.[0];
    return phase ? { text: String(phase.price), micros: Number(phase.priceMicros), currency: String(phase.currency) } : null;
  },

  /** Starts the Google Play purchase sheet. For the Starter Bundle, the chosen archer is remembered first. */
  async buy(id: ProductId, archerId?: ArcherId): Promise<void> {
    const C = cdv();
    if (!C || busy) return;
    if (id === STARTER.id && archerId) localStorage.setItem(starterArcherKey, archerId);
    busy = id;
    changed();
    const offer = C.store.get(id)?.getOffer?.();
    const err = await offer?.order?.();
    if (err) {
      busy = null;
      changed();
    }
  },

  /** Re-checks purchases the store still owns (a purchase that was paid but not delivered). */
  async restore(): Promise<void> {
    const C = cdv();
    if (!C) return;
    await C.store.restorePurchases?.();
  },
};
```

- [ ] **Step 6: Initialise after sign-in**

In `phaser-game/src/account/account.ts`, line ~207 reads `economy.setRemote(this.backend!.ecoTransport(), u.uid);`. Directly after it add:

```ts
      void billing.init(u.uid);
```

and add `import { billing } from '../native/billing';` to the file's imports.

- [ ] **Step 7: Run tests and typecheck**

Run: `cd phaser-game && npx vitest run src/native/billing.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git add phaser-game/package.json phaser-game/package-lock.json phaser-game/src/native/billing.ts phaser-game/src/native/billingChoice.ts phaser-game/src/native/billing.test.ts phaser-game/android phaser-game/src/account/account.ts
git commit -m "Add the Google Play Billing wrapper

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- phaser-game/package.json phaser-game/package-lock.json phaser-game/src/native/billing.ts phaser-game/src/native/billingChoice.ts phaser-game/src/native/billing.test.ts phaser-game/android phaser-game/src/account/account.ts
```

(Run `git status` first; add only files this task changed. `phaser-game/android` appears only if `cap sync` changed tracked files.)

---

### Task 5: Shop UI — real Gems, Starter Bundle, Restore, refund notice

**Files:**
- Modify: `phaser-game/src/scenes/ShopScene.ts`
- Modify: `phaser-game/src/ui/shell.ts`
- Modify: `phaser-game/src/ui/widgets.ts` (wallet colour when negative, if `currencyBar` can't already show a negative number in red)

**Interfaces:**
- Consumes: `billing` (Task 4), `bonusPercent`, `GEM_PACKS`, `STARTER` (Task 1), `economy.starterOffer`, `economy.ackRefund` (Task 1/2).

- [ ] **Step 1: Replace the gem placeholders in `ShopScene.ts`**

Remove the `GEM_PACKS` constant, `gemBonus`, and the `SOON` constant's use in the Gems section. Add imports:

```ts
import { billing } from '../native/billing';
import { bonusPercent, GEM_PACKS, STARTER } from '../economy/purchases';
```

Add a field and subscribe in `create()` (before building sections):

```ts
  private offChange: (() => void) | null = null;
```

```ts
    // The store answers after the scene opens (prices, a purchase finishing): redraw, keeping the scroll.
    this.offChange = billing.onChange(() => this.scene.restart({ scroll: this.list.offset() }));
    // queueToast, not toast: the scene restarts right after, and the queued toast shows on the new one.
    const offResult = billing.onResult((r) => queueToast(this, r.ok ? 'Purchase complete' : r.reason ?? 'Purchase failed', r.ok ? CSS.gold : CSS.danger));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offChange?.();
      offResult();
    });
```

Replace the `gems(y)` method with:

```ts
  // ── 5. Gems: real purchases through Google Play (prices are the store's own) ──
  private gems(y: number): number {
    y = this.band(y, 'GEMS');
    const base = billing.price(GEM_PACKS[0].id);
    GEM_PACKS.forEach(({ id, gems }, i) => {
      const cy = y + 170 + Math.floor(i / 3) * 330;
      const price = billing.price(id);
      const pct = price && base ? bonusPercent(gems, price.micros, GEM_PACKS[0].gems, base.micros) : null;
      this.put(storeTile(this, X3[i % 3], cy, 480, 300, {
        title: ['HANDFUL', 'POUCH', 'BAG', 'CHEST', 'CRATE', 'VAULT'][i],
        contents: `${formatNumber(gems)} gems`,
        art: (c) => c.add(this.add.image(0, 10, 'gem').fitSize(70 + i * 10)),
        price: price?.text ?? '—',
        onBuy: () => this.buyProduct(id),
        bonus: pct ? `+${pct}%` : undefined,
        sold: false,
      }));
    });
    const restore = makeButton(this, GAME_W / 2, y + 2 * 330 + 20, 460, 76, 'RESTORE PURCHASES', () => {
      if (!billing.available()) return toast(this, 'Purchases are available in the Android app', CSS.danger);
      void billing.restore().then(() => toast(this, 'Checked your purchases'));
    }, { skin: 'primary', size: 28 });
    this.put(restore);
    return y + 2 * 330 + 80;
  }

  /** Starts a Google Play purchase, or says why it can't. */
  private buyProduct(id: ProductId, archerId?: ArcherId) {
    if (!billing.available()) return toast(this, 'Purchases are available in the Android app', CSS.danger);
    if (billing.pending()) return;
    void billing.buy(id, archerId);
  }
```

(add `import type { ProductId } from '../economy/purchases'`, `ArcherId` to the existing `../economy/data` import, `nowMs` to the existing `../state/save` import, and `queueToast` to the existing `../ui/widgets` import; the Featured method below also uses `STARTER`, which is imported above.)

- [ ] **Step 2: Replace the Featured section**

Replace the `featured(y)` method with a Starter Bundle that only shows while its window is open:

```ts
  // ── 1. Featured: the one-time Starter Bundle, only while its 72 hours are open ──
  private featured(y: number): number {
    const offer = economy.starterOffer();
    if (!offer.open) return y;
    y = this.band(y, 'FEATURED');
    const cy = y + 190;
    const price = billing.price(STARTER.id);
    const left = Math.max(0, offer.endsAt! - nowMs());
    const hours = Math.floor(left / 3_600_000);
    this.put(storeTile(this, GAME_W / 2, cy, 640, 340, {
      title: 'STARTER BUNDLE',
      contents: `${STARTER.gems} gems · ${formatNumber(STARTER.coins)} coins · ${STARTER.cards} cards for a Rare archer`,
      art: (c) => {
        c.add(this.add.image(0, 10, 'gem').fitSize(110));
        c.add(this.add.text(0, 100, `Ends in ${hours}h`, bodyText(22, CSS.secondary, 800)).setOrigin(0.5));
      },
      price: price?.text ?? '—',
      onBuy: () => this.pickStarterArcher(),
    }));
    return cy + 190;
  }

  /** Starter Bundle: choose the Rare archer who gets the 50 cards, then pay. */
  private pickStarterArcher() {
    const ids = ARCHER_IDS.filter((id) => ARCHERS[id].rarity === 'rare');
    const m = makeModal(this, 1500, 560, 'WHO GETS THE 50 CARDS?');
    const rs = RARITY_STYLE.rare;
    ids.forEach((id, i) => {
      const x = (i - (ids.length - 1) / 2) * 400;
      m.content.add(this.add.circle(x, -60, 70, rs.color));
      m.content.add(archerAvatar(this, x, -60, id, 120));
      m.content.add(this.add.text(x, 40, `${ARCHERS[id].name}  +${STARTER.cards}`, gameLabel(28, rs.css)).setOrigin(0.5));
      m.content.add(makeButton(this, x, 120, 260, 76, 'CHOOSE', () => {
        m.close();
        this.buyProduct(STARTER.id, id);
      }, { skin: 'lime', size: 28 }));
    });
  }
```

- [ ] **Step 3: Refund notice and a red negative wallet**

In `phaser-game/src/ui/shell.ts` `buildShell`, after `offlineBanner(scene);` add:

```ts
  // A purchase Google refunded was taken back (server clawback): say so once.
  const refunded = profile.eco.refunds.gems;
  if (refunded > 0) {
    toast(scene, `A purchase was refunded; ${refunded} gems were removed`, CSS.danger);
    economy.ackRefund();
  }
```

(import `profile` from `../state/save` if it is not already imported there.)

In `currencyBar` (`widgets.ts`), where the gem count text is drawn, set its colour to `CSS.danger` when the balance is below zero and make sure `formatNumber` prints a leading minus (check with `formatNumber(-380)`; if it drops the sign, handle negatives in the wallet text only).

- [ ] **Step 4: Typecheck, tests, browser**

Run: `cd phaser-game && npm run typecheck && npm test`
Expected: PASS.

Then check in the browser on the local-only server (`preview_start` name `phaser-game-local`, `?profile=billing`), stepping frames by hand as in `Documentation/QA_TEST_PLAN.md` Run 9:
1. Gems tiles show "—" for the price (no store in the browser) and tapping one says "Purchases are available in the Android app"; Restore says the same.
2. With `profile.eco.starter.offeredAt = Date.now()` set through the `state/save` module, Featured shows the Starter Bundle with "Ends in 71h"/"72h", and tapping it opens the Rare archer picker; Choose says the same Android-app message.
3. With `offeredAt` older than 72 h or `bought: true`, Featured is gone.
4. With `profile.gems = -380` the wallet shows −380 in red; with `profile.eco.refunds.gems = 80` and a reload, the red toast appears once and the value is cleared.
Note exactly what you saw; the real purchase flow cannot be run here.

- [ ] **Step 5: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git add phaser-game/src/scenes/ShopScene.ts phaser-game/src/ui/shell.ts phaser-game/src/ui/widgets.ts
git commit -m "Shop: real gem packs, Starter Bundle, Restore, refund notice

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- phaser-game/src/scenes/ShopScene.ts phaser-game/src/ui/shell.ts phaser-game/src/ui/widgets.ts
```

---

### Task 6: Docs, privacy line and owner checklist

**Files:**
- Modify: `phaser-game/docs/ECONOMY.md` (§11.2 note, §9.8 table rows for Featured/Gems, §13.2 actions, §13.3 refunds)
- Modify: `phaser-game/docs/ONLINE_AND_ACCOUNTS.md`
- Modify: `Documentation/DECISIONS.md`
- Modify: `Documentation/PLAY_STORE_RELEASE.md`
- Modify: `Documentation/QA_TEST_PLAN.md`
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3
- Modify: `site/privacy.html`
- Modify: `docs/superpowers/specs/2026-12-07-play-billing-design.md` (status line)

- [ ] **Step 1: ECONOMY.md**

- §9.8: change the Featured row to "Starter Bundle only, while its 72 hours are open (after the 3rd match, once per account); Archer's Cache is deferred" and the Gems row to "real purchases through Google Play, prices from the store"; remove "placeholders until Play Billing".
- §11.2: add a paragraph "Built 2026-12-07: …" with the product ids, the server flow (verify → ledger + credit in one transaction → consume), and that bonus ribbons are computed from the store's `priceAmountMicros`.
- §13.2: add `redeemPurchase`, `ackRefund` to the action list and `voidedPurchasesSweep` as a scheduled function.
- §13.3: replace "handled via voided purchases" with the rule: every 6 hours, voided purchases are clawed back; gems may go negative and block gem spending; coins and cards stop at zero.

- [ ] **Step 2: ONLINE_AND_ACCOUNTS.md**

Add a "Purchases" section: the `purchases/{sha256(token)}` ledger (fields of `PurchaseDoc`, server-only), the obfuscated account id (`accountHash`), `redeemPurchase`, the secret `GOOGLE_PLAY_SERVICE_ACCOUNT`, the emulator fake (`test-<accountHash>-<n>` tokens), `config/billing.lastSweepAt`, and that deleting an account sets `uid: 'deleted'` on that player's `purchases` rows (done in `purgeUser`, Task 3 step 6b) while keeping the rows so a token can never be redeemed again.

- [ ] **Step 3: DECISIONS.md**

Append a record "Play Billing: direct plugin, server credit, refund clawback" (date 2026-12-07): plugin choice and why (no new data processor, server authority); credit before consume; the negative-balance rule and why (stops refund-then-spend; the engine's `gems < price` checks need no new code); Archer's Cache deferred; **Deploy note:** `eco` now declares the secret `GOOGLE_PLAY_SERVICE_ACCOUNT`, so the secret must exist before `eco` is deployed.

- [ ] **Step 4: PLAY_STORE_RELEASE.md**

Add the owner steps from the spec §11 as a numbered checklist (enable the Android Developer API; link a service account with "View financial data" and "Manage orders and subscriptions"; `firebase functions:secrets:set GOOGLE_PLAY_SERVICE_ACCOUNT`; deploy `eco` and `voidedPurchasesSweep`; create and activate the seven products with contents in the title/description; license tester; one purchase of each kind and one refund on a testing-track build). Mark all of them as **not done**.

- [ ] **Step 5: Privacy policy**

In `site/privacy.html`, in the purchases paragraph, add: "If Google refunds or cancels a purchase, we remove the items that purchase gave you (gems may go below zero until you earn them back)." Do not deploy the site; say in the final report that it needs a hosting deploy.

- [ ] **Step 6: QA_TEST_PLAN.md and PROJECT_DOCUMENTATION.md**

- QA §12: add cases — **S-15** (P0, E, Android + license tester): buy `gems_500`, gems +500 once, replay on relaunch does nothing; **S-16** (P0, E): buy `starter_bundle` after the 3rd match, 300 gems + 5,000 coins + 50 cards to the chosen Rare archer, tile disappears, second purchase impossible; **S-17** (P0, E): Restore after a failed delivery delivers it once; **S-18** (P0, E): refund a test purchase in Play Console, within 6 hours gems drop, may go negative, gem spending is refused, notice shown once; **S-19** (P1, B): tiles show "—" and the Android-app message on the web build. Run the Smoke set and the browser checks from Task 5; log **Run 10** in §18 with exactly what was and was not run (real purchase: not run).
- PROJECT_DOCUMENTATION §3: Economy row — add "Play Billing code built 2026-12-07 (gem packs, Starter Bundle, server ledger, refund sweep); unit and emulator tests pass; **no real purchase or real Play API call has been made**, `eco` not deployed, products not created". Keep 🟡.
- Spec: change **Status** to "implemented in code 2026-12-07; real purchase not verified".

- [ ] **Step 7: Final verification**

Run: `cd phaser-game && npm run typecheck && npm test && cd ../functions && npm run typecheck && npx vitest run test/billing.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
cd /Users/bs01100/projects/my/stick-archer
git status --short   # add only the doc files this task touched
git add phaser-game/docs/ECONOMY.md phaser-game/docs/ONLINE_AND_ACCOUNTS.md Documentation/DECISIONS.md Documentation/PLAY_STORE_RELEASE.md Documentation/QA_TEST_PLAN.md Documentation/PROJECT_DOCUMENTATION.md site/privacy.html docs/superpowers/specs/2026-12-07-play-billing-design.md
git commit -m "Document Play Billing, the refund rule and the owner steps

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -- phaser-game/docs/ECONOMY.md phaser-game/docs/ONLINE_AND_ACCOUNTS.md Documentation/DECISIONS.md Documentation/PLAY_STORE_RELEASE.md Documentation/QA_TEST_PLAN.md Documentation/PROJECT_DOCUMENTATION.md site/privacy.html docs/superpowers/specs/2026-12-07-play-billing-design.md
```
