# Rewarded ads — design

**Date:** 2026-12-07. **Status:** implemented in code 2026-12-07 (plan: `docs/superpowers/plans/2026-12-07-rewarded-ads.md`); no real ad shown or callback received.
**Scope:** piece #3 of the full-store plan (the storefront, chest cleanup and Play Billing are built).
Interstitial ads (ECONOMY.md §11.4) are out of scope.

## 1. Goals

- Four opt-in rewarded-ad placements from ECONOMY.md §11.3, every reward fixed and shown on its button.
- The server owns every reward, and a reward is only paid for an ad AdMob confirms was watched.
- Testers and test builds never see live ads (ECONOMY.md §11.7, all six rules).
- Halal rules hold: rewards are known, nothing is random, ads are category-filtered (§11.6).

## 2. Decisions taken

| Decision | Choice | Why |
|---|---|---|
| Placements | All four from §11.3 | User's choice |
| Shop Watch-ad button | Removed (the disabled one) | §11.3 has no shop placement; a fifth placement can come later |
| Verification | AdMob server-side verification (SSV) with a one-time ticket | A modified client cannot fake an ad; matches ECONOMY.md `grantAdReward` |
| SDK | `@capacitor-community/admob` behind one wrapper file | Capacitor plugin with SSV options; Capacitor 8 support must be confirmed before installing |
| Live/test switch | Server doc `config/ads`, returned by `eco`; client defaults to test | §11.7 rules 1–3 |

## 3. Rewards and caps

| Placement | Where | Reward | Per day |
|---|---|---|---|
| `double` | Result screen after a match that paid coins | +35 × tour coins | 5 |
| `skip` | The unlocking chest ("Speed up!" bubble, chest popup) | Finishes that chest's timer | 1 |
| `claim2x` | After claiming the hourly chest | +100 coins | 3 |
| `bonusgems` | After claiming the 12-hour chest | +2 gems | 1 |

- At most **6 ads a day in total**. The per-placement caps add up to 10, so the total binds.
- Counters reset at UTC midnight (like the daily deals). A **grant** counts; a ticket request does not.
  One open ticket per placement.
- `double` needs a `matchId` that paid coins, is refused after the 40-match cap, and works once per
  `matchId`.
- Every reward is a fixed amount shown on its button. No spin, no random reward (halal rule 2).

## 4. Ad flow

1. `src/native/ads.ts` is the only file that imports the plugin. A no-op on web.
2. **Mode.** `eco` returns `ads: { live, testDevices }` from `config/ads`. The client loads Google's
   test ad units unless the server says `live: true`. Test mode is forced for debug builds,
   `?profile=` sessions, a missing config, a failed call, and uids in `config/ads.testUids`.
3. Watch an ad:
   - the app calls `requestAdTicket { placement, ref? }`; the server checks the caps and returns a
     one-time ticket id;
   - the app shows the ad with the ticket id as SSV custom data and `accountHash(uid)` as the user id;
   - when the ad finishes, AdMob calls the HTTPS function `adReward`, which verifies Google's
     signature and marks the ticket earned (it never touches balances);
   - the app calls `grantAdReward { ticketId }`; the server checks the ticket is earned, unused,
     unexpired and the caller's, then pays and counts it in one transaction.
4. **Waiting.** If the callback has not arrived the button shows "Checking…" and retries for about
   10 s, then "Couldn't confirm the ad, try again". The ticket stays valid, so nothing is lost.

## 5. Components

| Unit | Responsibility |
|---|---|
| `src/native/ads.ts` (new) | Plugin init, test/live units, `show(ticketId, accountHash)`, test-device ids |
| `functions/src/ads.ts` (new) | Ticket issue and checks, caps, `verifyAdSignature` against a cached AdMob key source |
| `functions/src/index.ts` | `adReward` HTTPS function; `eco` returns the ads mode |
| `src/economy/economy.ts`, `protocol.ts`, `remote.ts` | `requestAdTicket`, `grantAdReward`, `EcoState.ads {day, count, perPlacement}`; local and server rules match |
| Firestore | `adTickets/{id}` (`uid`, `placement`, `ref`, `earnedAt`, `grantedAt`, TTL), `config/ads` (`live`, `testUids`, `testDevices`) |
| `src/ui/chests.ts`, `ShopScene.ts`, result scene | Live "Speed up!", popup button, after-claim buttons, "Double your coins"; the disabled shop Watch-ad button is removed |

## 6. UI rules

- Each button names its exact reward. When no ads are left today it says so and is disabled.
- Failure states: "Checking…", "Couldn't confirm the ad". Offline or no ad loaded: "No ad available now".
- Ads are never forced; every placement is a button the player presses.

## 7. Tests

- Unit (fake key source): valid callback accepted; bad signature, replayed ticket, another account's
  ticket and expired ticket refused; per-placement cap, the 6-a-day total and the UTC reset; `double`
  refused for an unpaid or already-doubled match and after the 40-match cap; `skip` needs an unlocking
  chest.
- Emulator: `requestAdTicket` → simulated `adReward` call → `grantAdReward` through the real `eco`,
  checking the ticket doc and the balances change in one transaction.
- Browser: a fake ad wrapper drives each placement's states. No real ad loads in the browser pane.
- `npm run typecheck`, `npm test`, the QA Smoke set and new ad cases in QA_TEST_PLAN.md.

**Cannot be tested from here:** a real ad load and a real SSV callback from Google (needs the AdMob
account and a device). PROJECT_DOCUMENTATION §3 stays 🟡 until the owner checks that.

## 8. Owner steps (go in PLAY_STORE_RELEASE.md)

1. Create the AdMob app and one rewarded ad unit; enable SSV pointing at the deployed `adReward` URL.
2. Block the sensitive categories in §11.6 rule 5; register every tester phone as an AdMob test device.
3. Deploy `eco` and `adReward`; create `config/ads` with `live: false`.
4. On a tester device confirm the "Test Ad" label and no live impressions in the AdMob dashboard.
5. Turn `live` on only at the production rollout.

## 9. Docs to update in the same change

ECONOMY.md (§8 and §9 button text, §11.3, §11.7 built note), ONLINE_AND_ACCOUNTS.md (ticket flow,
`adReward`), DECISIONS.md (SSV ticket design, shop button dropped), PLAY_STORE_RELEASE.md,
QA_TEST_PLAN.md, PROJECT_DOCUMENTATION.md §3.

## 10. Open items

- Confirm `@capacitor-community/admob` supports Capacitor 8 and SSV custom data before installing;
  fall back to another maintained AdMob plugin if not.
- The AdMob SSV key URL and signature scheme to be re-checked against Google's docs when implementing.
- A fifth placement (free coins in the shop) is a possible follow-up.
