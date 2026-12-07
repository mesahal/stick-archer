# Free Rewards — design

**Date:** 2026-12-07. **Status:** design, not built.
**Inspired by:** Cricket League's "Free Rewards" popup (a "Collect in" timer button, four ad rows that unlock in order, a "Resets in" footer). Owner chose the full redesign.
**Scope:** the Free Coins popup (`openDailyRewards`, `src/ui/modals.ts`), the economy and server rules behind it, and the home-screen badge. Interstitial ads and the shop are out of scope.

## 1. Goals

- Rename the popup **Free Rewards**: a timer button for the free hourly coins, then an ad ladder of four fixed rewards.
- Every reward is a fixed amount shown on its row. Nothing is random or hidden (halal rules, ECONOMY.md §11.6).
- Ads stay opt-in. The server pays each reward only after AdMob confirms the ad (ECONOMY.md §11.3).

## 2. Decisions taken

| Decision | Choice | Why |
|---|---|---|
| Scope | Full redesign | Owner's choice |
| Ladder rewards | 150 coins, 250 coins, a Silver pack, 5 gems | Owner's choice; coin numbers are the new-player numbers from the Cricket League notes |
| Free 12-hour chest (600 coins + 5 gems) | Removed from this screen and from the economy | Owner's choice; the ladder replaces it |
| Old ad bonuses `claim2x` and `bonusgems` | Removed | They only existed on the two timed rows |
| Ladder order | Strictly in order, row 1 to row 4 | Matches the reference |
| Reset | 12 hours after the player's first ladder claim of the window | Matches the reference's "Resets in 11h 59m" |
| Daily cap | Ladder ads are capped by the ladder itself (4 per window) and do not count toward the 6-ad daily total | The total of 6 would otherwise cut the ladder off at row 3 or 4. **Decision for owner review:** change if you want the ladder inside the total |
| Pack | One Silver (`basic`) chest roll, paid at once, shown in the existing chest reveal, takes no slot | Same mechanism as the challenge pack (`openChallengePack`) |

## 3. Screen

Modal titled **FREE REWARDS**, top to bottom:

1. **Timer button.** Grey with a coin icon and "Collect in: 58 min 49 sec" while the hourly coins are on cooldown. Green with "100 / Collect now!" when ready. Tapping it claims the hourly coins (`claimTimedChest('hourly')`). Amount stays `ECONOMY.hourlyCoins` (100).
2. **Four ladder rows**, same layout as the reference: icon on the left (coin stack, bigger coin stack, pack, gems), amount or "Opens immediately", and a Collect button with a video icon on the right.
   - **Claimed:** the right side reads "Collected" and the amount is dimmed.
   - **Next:** the Collect button is green and tappable.
   - **Later:** the Collect button is grey and disabled.
3. **Footer.** "Resets in 11h 59m" once the first ladder row of the window is claimed. Before that: "Watch an ad to start".

Outside the Android app the next row's button still taps; `watchAd` shows its existing toast ("Rewarded ads are in the Android app", or "Ads need an account" without an account, ONLINE_AND_ACCOUNTS.md "1.y Rewarded ads"). Only the next row is enabled, and only while the server would offer it.

## 4. Rules

### 4.1 Ladder

| Row | Reward | Notes |
|---|---|---|
| 1 | 150 coins | Scales with tour like the `double` placement: `ADS.ladderCoins[row] × tour multiplier`. Row 1 and 2 base values 150 and 250 at tour 1 |
| 2 | 250 coins | |
| 3 | One Silver pack | Contents rolled by the server at grant; odds published (ECONOMY.md chest tables) |
| 4 | 5 gems | Fixed |

- `ads.ladder = { windowStart: number, step: 0..4 }`. `step` is how many rows are claimed in the current window. `windowStart` is set by the first claim.
- When `now - windowStart >= 12 h`, the window is over: `step` returns to 0 on the next read or claim and `windowStart` clears.
- A row can be claimed only when it equals `step`. Rows are never skipped or claimed twice.
- The ladder placement is `ladder` with `ref` = the row number (1 to 4). One open ticket at a time, like the other placements.

### 4.2 Hourly timer

- Unchanged: 100 coins, 60 minutes, no ad needed (`claimTimedChest('hourly')`).
- The 10-minute "Claim 2×" ad offer after claiming is removed.

### 4.3 Removed

- `claimTimedChest('twelve')`, `ECONOMY.twelveCoins/twelveGems/twelveCooldownMs`, `last12hClaim` use, `ADS.claim2xCoins`, `ADS.bonusGems`, `ADS.claimWindowMs`, `used.hourly/twelve`, and the `claim2x` and `bonusgems` placements.
- Saved data keeps a `last12hClaim` field that nothing reads, so old saves and server snapshots load without a migration. Remove the field in a later change.

## 5. Components

| Unit | Responsibility | Depends on |
|---|---|---|
| `src/economy/ads.ts` | Placement list (`double`, `skip`, `swap`, `ladder`), `ADS.ladder*` constants, `AdsState.ladder`, migration | none |
| `src/economy/economy.ts` | `adOffer`/`adRequest`/`adGrant` for `ladder`; `ladderState()` (step, remaining ms) for the UI; pack roll at row 3 | `ads.ts`, existing chest roll |
| `functions/` (eco function) | Same placement in the action allow-list; pays only after AdMob's callback | `economy.ts` |
| `src/ui/modals.ts` (`openDailyRewards`) | Draws the popup from `ladderState()`; starts an ad with `watchAd(scene, 'ladder', row)` | `economy`, `adFlow` |
| `src/scenes/MenuScene.ts` | Free Coins badge | `economy` |

If `modals.ts` grows past a comfortable size with the new rows, move the popup to `src/ui/freeRewards.ts` and re-export `openDailyRewards`.

## 6. Home badge

The count on the Free Coins button = (hourly ready ? 1 : 0) + (next ladder row available and ads possible ? 1 : 0). Maximum 2. Today it counts hourly and 12-hour (`MenuScene.ts:34`).

## 7. Data and server

- `EcoState.ads.ladder` added with a default of `{ windowStart: 0, step: 0 }`. `migrateAds` fills it for old saves. The server `economy/{uid}.eco` migrates the same way on load.
- Per-placement cap for `ladder`: 8 a day (two windows of 4), as a safety net. Counted in `count.ladder`, not in `dailyTotal`.
- The Remote Config keys for ad caps gain `rewarded_cap_ladder` (default 8). The old `claim2x` and `bonusgems` keys are removed.
- Testers and test builds never see live ads (ECONOMY.md §11.7). Unchanged.

## 8. Testing

- **Unit (`ads.test.ts`, `economy` tests):** rows refused out of order; each row pays once; window resets after 12 h and not before; first claim sets `windowStart`; pack row pays contents once and takes no slot; ladder ads do not count toward the 6-ad total; ladder cap 8 a day; replayed ticket refused; old save migrates; `claim2x` and `bonusgems` are gone from the placement list.
- **Server (`functions/test/ads.emulator.test.ts`):** `ladder` ticket then AdMob-confirmed grant pays once; unconfirmed grant pays nothing.
- **Browser (`?profile=<name>` slot):** the popup in all four states (nothing claimed, mid-ladder, all collected, hourly ready), the timer button turning green, the badge count, at 20:9 and 4:3. A real ad cannot be checked until the first real ad is shown.
- **QA plan:** add Free Rewards cases, update the old hourly and 12-hour cases, and run the Smoke set.

## 9. Docs to update in the same change

ECONOMY.md (the timed-chest rules and §11.3: ladder, caps, removed chest), PROJECT_DOCUMENTATION.md §3 (status), ONLINE_AND_ACCOUNTS.md (`ladder` placement, removed placements), QA_TEST_PLAN.md (cases and run log), DECISIONS.md (12-hour chest removed in favour of the ad ladder; ladder outside the 6-ad total), `phaser-game/README.md` only if a file moves.

## 10. Out of scope

New art (reuse the coin stack, chest/pack and gem textures; a dedicated pack icon can come later), a 12-hour free reward in another place, interstitials, per-day ladder resets at UTC midnight.
