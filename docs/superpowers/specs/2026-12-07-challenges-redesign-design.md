# Challenges redesign — design

**Date:** 2026-12-07. **Status:** built 2026-12-07 on branch `challenges-redesign` (what was verified: PROJECT_DOCUMENTATION §3).
**Inspired by:** Cricket League's "Daily Challenges" screen (points bar with a pack, card per challenge, ↻ swap with a confirm popup). Owner chose scope "B" (look, swap flow and points bar).

## 1. Goals

- Restyle CHALLENGES (`src/scenes/ChallengesScene.ts`) to the card layout: icon, ribbon title, description box, reward box, progress bar, a ↻ icon in the card corner.
- Swap flow with a confirm popup. 1 free swap a day, then up to 2 more, each paid by one rewarded ad.
- A persistent **points bar** at the top: each completed challenge adds points, a full bar gives an instant pack.
- Halal rules hold (ECONOMY.md §11.6): the swap costs no gems (no gem-for-chance), the pack is earned by play only, its odds are published, ads stay opt-in.

## 2. Decisions taken

| Decision | Choice | Why |
|---|---|---|
| Scope | Look + swap + points bar | Owner: "B" |
| Extra swaps | Rewarded ad, not gems | Owner. Gems stay out of re-rolls |
| Ad swaps a day | 2 (3 swaps in all) | Owner: "A". Leaves room in the shared 6-a-day cap (§11.3) |
| Bar | Persistent, 300 points, overflow carries | Matches Cricket League (130/500 carried across days) |
| Points | 15 per daily challenge, 40 for the weekly | About one pack per ~6 days for someone who finishes everything |
| Bar reward | Instant pack, Gold odds table, opens in the chest reveal, no slot | Owner: "A". A slot reward would hit "all 4 slots full" |
| Weekly challenge | Not swappable (as today) | Unchanged |

## 3. Rules

- **Points.** `ChallengeDef.points` (daily 15, weekly 40). Claiming a challenge adds its points to `eco.points`. When `points >= 300`, subtract 300 and add 1 to `eco.packsReady`. Loop for overflow.
- **Pack.** `packsReady` shows as an OPEN button on the bar. Opening rolls one Gold-table chest's contents and shows it in the existing reveal (`src/ui/chestReveal.ts`). Odds are on the bar's `?` button (same table as §8). Nothing is lost if the player leaves before opening.
- **Swaps.** `daily.rerolled: boolean` becomes `daily.swaps: number` (0–3). Swap 1 is free, swaps 2–3 need an ad. Swapping gives an unfinished, unclaimed daily challenge a new one not already in today's set, progress 0. Points already earned from claimed challenges stay. A finished-but-unclaimed challenge can't be swapped (claim it first).
- **Popups.** Free: "Are you sure you want to replace this challenge? You can only replace 1 challenge per day for free" — Maybe Later / Yes. Ad: "Watch an ad to replace this challenge (N left today)" — Maybe Later / Watch ad. Used up: ↻ disabled with "No swaps left today". Guests (no account): free swap only; the ad popup reads "Sign in to swap more".
- **Ads.** A new placement `swap` in the ad-ticket flow (`requestAdTicket` / `grantAdReward`, ONLINE_AND_ACCOUNTS.md "1.y"). Cap 2 a day, counts toward the 6 total. The swap itself runs on the server after AdMob's callback confirms the ad; the new challenge is not chosen by the client.
- **Server.** `eco` owns points, `packsReady`, the pack roll and the swap counter. Actions: `claimChallenge` (adds points), `rerollChallenge` (free swap, or paid when it carries a verified ad ticket), new `openChallengePack`.

## 4. Screen (1920×1080 world)

Panel as in the references: title "CHALLENGES" with "New in …", the points bar (pack art, `130/300`, OPEN when ready, `?`), then 3 daily cards and the weekly card. Card: left icon (existing art; `gem`/`star`/`coin` fall-backs), ribbon title, description box (new `desc` text per challenge def), reward box (coins/gems/cards + points chip), progress pill, CLAIM button when done, DONE when claimed, ↻ top-right when swappable. Use the royal-blue panel helpers (`addPanel`, `progressPill`, `makeButton`).

## 5. Data and migration

- `EcoState`: add `points: number`, `packsReady: number` (default 0); `daily.rerolled` → `daily.swaps` (`rerolled === true` migrates to 1). Server `economy/{uid}.eco` migrated the same way on load.
- `ChallengeDef`: add `points` and `desc`.
- Remote Config keys: `challenge_points_daily` 15, `challenge_points_weekly` 40, `challenge_pack_points` 300, `challenge_swaps_per_day` 3 (1 free), `rewarded_cap_swap` 2.

## 6. Testing

- Unit: points add on claim; overflow and multiple packs; pack open pays once and decrements; swaps 1/2/3 and refusal on the 4th; ad swap refused without a ticket; weekly not swappable; migration of `rerolled`.
- Emulator: `eco` ad-swap flow with a ticket, same style as the existing ad tests.
- Browser: card layout at 20:9 and 4:3, swap popup states, bar fill and pack open on a `?profile=` slot. Real ad: not verifiable until the first real ad is shown.

## 7. Docs to update when built

ECONOMY.md §9.3 and §11.3 (new placement, caps), PROJECT_DOCUMENTATION.md §3 (status), ONLINE_AND_ACCOUNTS.md (`swap` placement, `openChallengePack`), QA_TEST_PLAN.md (challenge cases), DECISIONS.md (ad-paid swap instead of gems).

## 8. Out of scope

Replacing the weekly challenge, a gem price for swaps, the Cricket League "Superstar" pack art (reuse an existing pack/chest asset), new challenge types.
