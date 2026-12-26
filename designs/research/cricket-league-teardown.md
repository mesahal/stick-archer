# Cricket League 1.38.0: static teardown

Date: 2026-12-26. Source: `Cricket League_1.38.0.xapk` (Miniclip, `com.miniclip.cricketleague`).
Tooling: [SimoneAvogadro/android-reverse-engineering-skill](https://github.com/SimoneAvogadro/android-reverse-engineering-skill) v1.9.1 (jadx and apktool), plus string analysis of the IL2CPP metadata.
Static analysis only: nothing was run, patched or repackaged. This is design reference, not code or assets to reuse.

## 1. Build

| | |
|---|---|
| Engine | Unity **6000.3.28f1** (Unity 6), **IL2CPP**, arm64-v8a only, URP, Burst, Entities |
| XAPK | `base.apk` (78 MB: Java code, Unity data, asset bundles), `split_0` (native libs: `libil2cpp.so` 102 MB), `split_1/2/3` (config, extra dex, `libgpdeku.so`) |
| Game code | C# compiled into `libil2cpp.so`. `global-metadata.dat` (v39, 15.8 MB) is **not encrypted**, so all type, method and field names can be read |
| Java layer | 26k classes, almost all of them SDKs. Miniclip's own code is a thin shell (`CricketActivity`, ANR supervisor, HTTP and socket bridge) |
| Protection | `com.pairip.application.Application`: Google Play **PairIP** automatic integrity protection, plus Play Integrity (`IntegrityCheckRequest`, `IntegrityTokenWarmUp`), an `AntiCheat` config and `AntiTimeCheatService`. This explains the rooted/emulator wall seen earlier |
| Networking | Protobuf messages over Miniclip's own socket stack (`Miniclip.NetworkCommunication`, Java `JavaSocket`). **The server runs matches**: `MatchmakerEnterGameQueueRequest`, `BatterShotMessage`, `OnNetworkShotPrepared` |
| Hosts seen | `services.miniclippt.com/receiptValidation` (IAP), `m-ads-configs.miniclip.com/configs/`, `cm.antares.miniclip.com/client_metrics`. Game server hosts are not hard-coded, so they are probably fetched from remote config at runtime |

## 2. Gameplay model (from identifiers)

- **Timing bars.** Batting and bowling are both bar and timing-window minigames: `BatterBarConfigData`, `BatterWindowsConfig(Data)`, `BowlerBarsConfigData`, `BowlerBarSizeConfigData`, `TimingLevels`, `TimingTierModifier`, `AccuracyLevels`, `OnBowlerLaunchNormValueAndPrecision`.
- **Deliveries.** `DeliveryConfigData`, `SelectedDelivery`, `LevelDeliveryPerLevel`, `TraitForDeliveryPerLevels`, `SameDeliverySideBonus` (a bonus for repeating a side). Bowler launch types: `BowlerLaunchTypeConfig`.
- **Shots.** `BatterShotConfig`, `BatterResultToHitType`, `ShotData`. Fielding: `FielderCatchConfigData`, `IsOutOfBowlerCatchZone`. Wicket types include LBW.
- **Players as cards.** `PlayerBatterConfigData`, `PlayerBowlerConfigData`, `TraitLevels`, `CardsToNextLevel`, `PlayerUpgrade`, line-ups (`OnCardAddedToCurrentLineUp`). Bats are consumable items (`ConsumableBatConfigData`, `BatConsumed`).
- **Format.** Short matches (`TwoOverEventConfigData`).
- **AI bots.** Behaviour-tree nodes (`AIBatterChargeNode`, `AIBowlerSetDelivery`, `AIBatterWaitBowlerLaunch`), `BotMatchesPlayed`, `DisableBot`. Bots stand in for missing opponents.

## 3. Meta and economy (from `Cricket.*` namespaces and the protocol)

598 protobuf request/response types. The groups show the live-ops surface:

| System | Evidence |
|---|---|
| Two currencies | Coins (soft) and Gems (hard); `OutOfCoinsPopup`, `FreeCoinsBonus`, `SoftUpgradeRewardHardCurrencyAmount` |
| Timed boxes | `StartTimedBoxResult`, `OpenTimedBoxWithCurrency`, `FreeChestBonus`, box rarities (`GetBoxNumberByRarity`) |
| Trophy Road | `TrophyRoadStatus/Claim` |
| Leagues and tiers | `UILeagueTierItemServerData`, `CricketSeasonServerData` |
| Season missions and pass | `SeasonMissions*`, `SeasonPassPointsPlacementConfiguration`, `SeasonLuckyPack*` |
| Daily | `DailyMissions*` (claim, replace, score), `DailyRewards`, `DailyDealsShop`, `TimedDeals` |
| Minigames | **Fortune Shot** (start, shoot outcome, end), **Score Smash**, **Spin & Win** |
| Piggy Bank | `SendClaimPiggyBank`, `ReceivePiggyBankProgressionUpdate`, `PiggyMaxLevel` |
| Clubs | About 60 messages: create, search, invite, roles, ban, chat, gifts, club league and world boards |
| Tickets | `PurchaseQualificationsTicket` (paid entry to qualification events) |
| Ads | Rewarded video tied to economy hooks (`OnVideoAdsEndMessageOutOfCoins`, `ExtraGemsInShop`, `ExtraCard`). Mediation: AppLovin MAX with Facebook AN, Fyber/DT, InMobi, Unity Ads, AdSurge |
| Cosmetics | Asset bundles: bats, balls, gloves, legpads, shirts, trousers, shoes, headgear, hairs, beards, wristbands, skins, boxes |
| Other | Achievements, Google Play Games, `RestrictedFeatures`, A/B config (`ConfigAbTest`), `WildCards`, `CustomBackground` |

## 4. What maps onto Stick Archer

- Their bar and timing-window model, with per-level tiers and accuracy levels, is the same kind of input as our charge and aim. The `TimingTierModifier` idea (difficulty widens or narrows windows as players level up) is worth a look.
- Bots fill matchmaking gaps behind a normal-looking opponent (`BotMatchesPlayed` is tracked).
- The server runs every online event, minigames included (Fortune Shot has a start, outcome and end on the server). This matches our `src/net/match.ts` approach.
- The meta stack is: trophy road, leagues, season pass, daily missions, timed boxes, piggy bank, clubs. Our ECONOMY.md covers part of it.

## 5. Bundled default config (the numbers)

`sharedassets0.assets` (rejoin its `.splitN` parts first) holds a 469 KB TextAsset `{"gameConfig": …}` with about 110 tables. It is the **shipped default**. The server can replace values at runtime, so check anything important against live play. Examples:

- `upgradeTemplates`: Common cards needed 4/10/20/40/90/190/340/540/790; coin cost 500 → 220,000 over 10 levels. Higher rarities go up to 6,000,000.
- `timedBoxes`: Common 3 h, Rare 8 h, Epic 12 h, with piggy-bank points 2/4/6.
- `leaguesList`: 10 leagues, coin multipliers 1.0–1.4, promote top 50% → 10%, demote bottom 20%.
- `batsmanWindows` and `batsmanBars`: timing windows (perfect ±0.054, very good 0.19, good 0.29) that tighten for stronger shots.
- `tiers`: per-city entry fee (100, 250, 1,000…), AI skill modifiers, and timed box IDs.
- Also: `xpProgression` (350 rows), `trophyRoadMilestones` (90), `prizeBoxes` (170), `purchases_v2` (202 IAP rows), `dailyMissions` (102), and `generalConfig` (180 physics and turn-time constants).

## 6. Possible deeper steps (not done)

- Run Il2CppDumper or Cpp2IL on `libil2cpp.so` with `global-metadata.dat` to get full class, field and method signatures, for example the exact fields of `BatterWindowsConfigData`. This means downloading another third-party tool.
- Use AssetRipper or UnityPy to list the TextAssets and ScriptableObjects in `sharedassets*.assets`. Tuning tables may be stored there.
- Not in scope and not done: getting around PairIP or root detection, or modifying or repackaging the APK.
