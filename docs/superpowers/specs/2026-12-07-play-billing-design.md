# Play Billing for gem packs and the Starter Bundle — design

**Date:** 2026-12-07. **Status:** implemented in code 2026-12-07 (plan: `docs/superpowers/plans/2026-12-07-play-billing.md`); real purchase not verified. Plugin used: `capacitor-plugin-cdv-purchase` (the Capacitor build of cordova-plugin-purchase), with `store.obfuscator = 'disabled'`.
**Scope:** piece #2 of the full-store plan (the storefront and chest cleanup, piece #1 and #4, are
built; rewarded ads, piece #3, get their own spec).

## 1. Goals

- Sell the six gem packs and the one-time Starter Bundle through Google Play Billing.
- The server owns every credit: no purchase changes a balance on the device.
- A refunded or voided purchase is clawed back, and a negative gem balance blocks gem spending.
- Prices come from Google Play (localized); nothing about prices is hard-coded in the app.

Real money buys **gems only** (DECISIONS "Real money buys gems and nothing else"); the Starter
Bundle is the one fixed exception already approved in ECONOMY.md §11.2. Every product lists its exact
contents (halal rule 1); nothing sold is random (rule 2).

## 2. What already exists, and the reference

No billing code exists in this repo. The sibling project Word Detective
(`~/projects/my/word-guess`) ships the same pattern and is the reference:

- the official store plugin with consumables bought with `autoConsume: false`;
- a callable `validateIap` (`functions/src/actions/iap.ts`) that checks the purchase token with the Play
  Developer API, writes a ledger doc keyed by the token with a race-safe `create()`, refuses a token
  used by another account, and consumes **after** the ledger row exists;
- the lesson recorded there as EC-03: auto-consuming before validation strands purchases that can no
  longer be restored.

Word Detective does **not** handle refunds. This design adds that.

## 3. Decisions taken

| Decision | Choice | Why |
|---|---|---|
| Integration | Direct plugin + our own verification in `eco` | Server authority (DECISIONS: must land before IAP); no new data processor, so Data safety stays valid |
| Plugin | `cordova-plugin-purchase` behind one wrapper file | Works with Capacitor, maintained, supports consumables and restore. Billing library version and Capacitor 8 support must be confirmed before adding it (Google blocks new uploads on Billing 7). Alternatives: `@capgo/native-purchases`, Capawesome |
| Credit | Server credits in the same transaction as the ledger write | Our server owns balances, so Word Detective's device-delivery + ack step is not needed |
| Refunds | Claw back, allow a negative gem balance, block spending until it recovers | Stops refund-then-spend; the engine's existing `gems < price` checks already block |
| Starter Bundle | After the 3rd match, 72 h window, once per account, server-enforced | ECONOMY.md §11.2 |
| Archer's Cache / rotating Limited offer | **Deferred** (its Featured tile is removed in this piece) | Needs several extra products and a computed "Save n%" valuation |
| Remove-ads SKU | Not added (unchanged) | DECISIONS |

## 4. Products

Created and activated in Play Console (ids fixed in code; prices set by Play regional pricing):

| Product id | Type | Contents |
|---|---|---|
| `gems_80`, `gems_250`, `gems_500`, `gems_1200`, `gems_2500`, `gems_6500` | consumable | that many gems (ECONOMY.md §11.2) |
| `starter_bundle` | non-consumable | 300 gems + 5,000 coins + 50 cards for a Rare archer the player picks |

Each product's Play Console title and description lists its exact contents.

## 5. Purchase flow

1. On launch the app registers the products and reads the **localized price strings** from Google
   Play. If the store is unreachable (offline, web build, products not loaded) tiles show a dash and
   tapping explains why. The web build says "Available in the Android app".
2. Buy: the plugin starts the purchase with an obfuscated account id (a hash of the uid).
   **Nothing is consumed or credited on the device.** The tile shows a spinner and ignores taps.
3. When the plugin reports the purchase approved, the app calls the new `eco` action
   `redeemPurchase { productId, purchaseToken, archerId? }`.
4. Server: asks the Play Developer API for the purchase and requires `purchaseState` purchased and a
   matching obfuscated account id. It then, in **one Firestore transaction**:
   - creates `purchases/{token}` (`uid`, `productId`, `gems`, `coins`, `cards`, `createdAt`,
     `voidedAt: null`). A token already used by **another** uid is refused; the same uid replaying it
     returns `alreadyProcessed`;
   - adds the gems (and for the bundle coins and cards) to `economy/{uid}`.
   After the commit it consumes the purchase through the API (best-effort; a consume failure never
   undoes the credit).
5. Recovery: any purchase the store still reports as owned and unconsumed is re-sent on the next
   launch and on **Restore purchases**; the ledger makes the replay safe and retries the consume.
   Google auto-refunds an unacknowledged purchase after 3 days, so a stuck purchase cannot keep the
   money without delivering.
6. Client analytics: a `purchase` event with value and currency through the existing Firebase
   analytics wrapper.

## 6. Starter Bundle

- Offered in Featured once the player has played 3 matches, for 72 hours from then. The server
  records `eco.starter = { offeredAt, bought }` in the economy snapshot (so reinstalling does not reset
  it) and refuses a purchase outside the window, before the 3rd match, or twice.
- The tile shows a **real** countdown (halal rule 4).
- The player picks the Rare archer first. The pick is saved with the pending purchase so a recovered
  purchase still delivers to that archer. If the pick was lost, the server uses the first Rare
  archer the player does not own.

## 7. Refunds and voided purchases

- A scheduled function `voidedPurchasesSweep` runs every 6 hours in `asia-south1` (beside
  `botsTick`) and lists `purchases.voidedpurchases` (refunds, cancellations, chargebacks). Google keeps
  about 30 days of history, and the quota (30 queries per 30 s) is far above what a 6-hour sweep needs.
  A cursor timestamp is kept in a config doc and each run re-reads a 2-day overlap.
- Each voided order is matched to `purchases/{token}`. A row with `voidedAt` set is skipped (the sweep
  is idempotent); unknown tokens are ignored.
- Clawback: subtract exactly the gems the purchase granted (the balance **may go negative**); take
  back a bundle's coins and cards only down to zero; set `voidedAt`, the amounts taken and a reason.
- Spending: every gem spend already checks `gems < price`, so a negative balance blocks all gem
  spending with no new code, and it recovers as the player earns gems. Coins are unaffected. Balances are
  not required to be non-negative by the snapshot code or the Firestore rules.
- The player sees a one-time notice on the next launch ("A purchase was refunded; N gems were
  removed.") and the wallet shows the negative amount in red until it clears.
- Out of scope: banning refund abusers (the anti-cheat flags could take repeated refunds as a signal
  later).

## 8. Shop UI changes

- The Gems section buys for real and the "Play Store version" wording is removed.
- A **Restore purchases** button sits under the Gems section.
- The `+n%` ribbons are computed from the store's real `priceAmountMicros` against the smallest
  pack (today they use hard-coded dollar amounts), so they are true in every currency.
- Featured shows the Starter Bundle only (while its window is open). The Archer's Cache tile is
  removed.

## 9. Components

| Unit | Responsibility |
|---|---|
| `src/native/billing.ts` (new) | The only file that imports the store plugin: init, products and prices, `buy`, `restore`, purchase events. A no-op on web |
| `src/economy/protocol.ts` | New action `redeemPurchase` (argument validation); calls the server-side redeem |
| `functions/src/billing.ts` (new) | `PlayApi` interface (`getPurchase`, `consume`, `listVoided`), the secret-backed implementation, `redeemPurchase`, `applyVoided` |
| `functions/src/index.ts` | Routes `redeemPurchase` inside `eco`; exports `voidedPurchasesSweep` |
| `src/economy/economy.ts` | `eco.starter` state + migration; `grantPurchase` / `clawback` engine methods so local and server rules match |
| `src/scenes/ShopScene.ts` | Real Gems and Starter Bundle tiles, Restore, spinner, refund notice |

The ledger and the credit are pure functions over a `PlayApi` interface, so tests use a fake and the
real implementation is only the thin HTTP layer.

## 10. Tests

- Unit (fake `PlayApi`): valid purchase credits once; replay is a no-op; another account's token is
  refused; non-purchased state refused; wrong obfuscated account id refused; unknown product refused;
  Starter Bundle first purchase grants, second refused, refused outside the window and before the 3rd
  match; cards go to the chosen Rare archer with the fallback when none was saved.
- Refund sweep (fake voided list): gems subtracted and may go negative; coins and cards stop at zero;
  re-run is idempotent; gem spending is refused while negative; earning recovers it.
- Emulator: `redeemPurchase` through the real `eco` callable with the fake `PlayApi`, checking the
  `purchases/{token}` doc and the economy snapshot change in one transaction.
- Browser: tiles show a dash when the store is unavailable; Restore, the Starter Bundle window and
  the negative-balance wallet render correctly.
- `npm run typecheck`, `npm test`, the QA Smoke set, and new shop cases in QA_TEST_PLAN.md.

**Cannot be tested from here:** a real purchase (needs a signed build from a Play testing track, a
phone and a license tester) and the real Play Developer API (needs the service-account key). The first
end-to-end check is the owner's, and PROJECT_DOCUMENTATION §3 stays 🟡 until it is done.

## 11. Owner steps

1. Google Cloud: enable the **Google Play Android Developer API** for `stick-archer-ea654`.
2. Play Console → Setup → API access: link a service account with "View financial data" and
   "Manage orders and subscriptions". Do not reuse the Word Detective key.
3. Store the key as the `GOOGLE_PLAY_SERVICE_ACCOUNT` secret; deploy `eco` and `voidedPurchasesSweep`.
4. Create and activate the seven products with titles and descriptions listing their contents.
5. Add yourself as a license tester, upload the bundle to a testing track, run one purchase of each
   kind and one refund.
6. Add a line about refunds to `site/privacy.html` (draft text is in the implementation plan). The
   Data safety "Purchase history" answer is already saved (PLAY_STORE_RELEASE.md §3).

## 12. Docs to update in the same change

ECONOMY.md (§11.2 and a new billing section), ONLINE_AND_ACCOUNTS.md (ledger, `redeemPurchase`,
refund sweep), DECISIONS.md (plugin choice, clawback rule, Archer's Cache deferred),
PLAY_STORE_RELEASE.md (owner steps), QA_TEST_PLAN.md, PROJECT_DOCUMENTATION.md §3.

## 13. Open items

- Confirm the plugin's Billing library version and Capacitor 8 compatibility before installing it.
- Whether a voided **consumed** pack needs any Play-side action beyond revoking the entitlement
  (our side only revokes; check the Play developer guidance when implementing the sweep).
- The Limited offer rotation and its "Save n%" valuation (follow-up).
