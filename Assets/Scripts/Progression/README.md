# Progression / Economy (Phase 2 — core)

Player profile, both currencies, XP/levels, timed login chests, and pluggable persistence.
Same provider-agnostic shape as the Analytics layer: gameplay talks only to
`ProfileManager`; the storage backend is swappable behind `IProfileStore`.

**Economy rules:** [`Documentation/FEATURES_COINS_GEMS_LEVEL.md`](../../../Documentation/FEATURES_COINS_GEMS_LEVEL.md) ·
**Status:** [`PROJECT_DOCUMENTATION.md` §3](../../../Documentation/PROJECT_DOCUMENTATION.md#3-implementation-status-matrix)

## Architecture

```
Game code ──> ProfileManager (singleton, self-bootstrapping) ──> IProfileStore ──┬─> LocalProfileStore  (JSON on disk, default)
                                                                                 └─> CloudProfileStore  (#if CLOUD_SAVE_ENABLED)
            holds PlayerProfile (coins, gems, xp, level, claim timestamps, stats, ownedCharacters)
```

- **`ProfileManager`** self-bootstraps via `[RuntimeInitializeOnLoadMethod]` — no scene
  wiring. All currency/XP mutations funnel through it (nothing edits the profile
  directly), which keeps the economy auditable and ready for later server validation.
- **`LocalProfileStore`** writes `profile.json` to `Application.persistentDataPath`
  atomically (temp-file + move) so a crash mid-save can't corrupt the existing file.
  It is **plaintext and client-trusted** — an accepted risk recorded in
  [`DECISIONS.md`](../../../Documentation/DECISIONS.md), which must close before IAP ships.
- **`CloudProfileStore`** is a documented seam (PlayFab / Firebase / UGS Cloud Save),
  compiled only behind `CLOUD_SAVE_ENABLED`.

## What's wired

- **Match rewards** — `GrantMatchRewards(won, mode)` from both `GameManager` (online) and
  `PracticeGameManager` (practice / bot fallback). Amounts come from **RemoteConfig**
  (`coins_per_match` 10, `coins_per_win` 25, `xp_per_match` 20, `xp_per_win` 50).
- **Leveling** — `AddXp` rolls over multiple levels; curve
  `XpToAdvance(level) = 100 + (level-1)*50`. Profiles start at **level 1** and there is
  currently **no hard max account level**.
- **Level-up coin bonus** — `50 × level`, granted inside `AddXp`.
- **Gems** — `AddGems` / `TrySpendGems` mirror the coin methods. **Nothing spends them yet.**
- **Timed login chests** — `ClaimHourly` (100 coins / 60 min) and `Claim12h`
  (600 coins + 5 gems / 12 h). Cooldowns are wall-clock from the last claim, stored as UTC
  ticks; a never-claimed reward is available immediately. **No calendar reset, no streak** —
  see `DECISIONS.md`.
- **Lifetime stats** — `matchesPlayed`, `matchesWon`, `totalKills` (local player's kills
  only, tallied in `RecordKill`).
- **Analytics** — economy moves emit `currency_earned` / `currency_spent` / `level_up`, and
  `level`/`coins` are set as user properties.

### Known defects

- **Level-up coins bypass `AddCoins`.** `AddXp` writes `Profile.coins += reward` directly, so
  **no `currency_earned` event fires** for a faucet worth 50–2,500 coins per level. Everything
  else honours the "all mutations through the API" rule.
- **`schemaVersion` is stale.** It still reads `1` although `gems`, `lastHourlyClaimTicks` and
  `last12hClaimTicks` were added afterwards. `JsonUtility` defaults them to `0`, so nothing
  breaks — but the v2 migration can't tell a true v1 save from a v1-labelled one.
- **Several economy values are `const`, not RemoteConfig** — the two chest payouts, the
  level-up bonus, and the Soldier unlock cost/level. Live-ops can't tune the largest coin
  faucet in the game without a rebuild.

## Public API

```csharp
var p = ProfileManager.Instance.Profile;                   // coins, gems, level, xp, stats
ProfileManager.Instance.XpForNextLevel();                  // for a progress bar
ProfileManager.Instance.TrySpendCoins(100, "buy_skin");    // false if unaffordable
ProfileManager.Instance.TrySpendGems(50, "daily_deal");    // false if unaffordable
ProfileManager.Instance.UnlockCharacter(1);
ProfileManager.Instance.CanClaimHourly();                  // + HourlyRemaining() for countdowns
ProfileManager.Instance.HasClaimableReward();              // drives the menu "FREE COINS" chip
ProfileManager.Instance.OnProfileChanged += p => RefreshHud(p);
ProfileManager.Instance.OnLevelUp += lvl => PlayLevelUpFx(lvl);
```

Every spend takes a `reason` string — it is the analytics attribution key, not decoration.

## UI (done)
- **Result-screen rewards strip** — coins + XP, shown on **victory and defeat** (defeat muted
  to 0.7 alpha). `UIManager.BuildPrefabResultPanel`, reading `ProfileManager.LastReward*`.
- **Persistent profile badge** — `★ level · gems · coins`, live-refreshing via
  `OnProfileChanged`. Self-building `ProfileBadge`, mounted by
  `MainMenuController.EnsureProfileBadge`. The XP track is deliberately hidden (`DECISIONS.md`).
- **Level-up modal** — `UI/LevelUpModal.cs`, self-bootstrapping, shows the new level and coin bonus.
- **Login rewards screen** — `UI/DailyRewardsScreen.cs` + `Screen_LoginRewards` prefab, entered
  from the Main-Menu "FREE COINS" chip.

## Still TODO in Phase 2+
- **Spend side** — the roster, tours, chests and shop that give coins and gems a purpose.
  This is the critical path: the game earns ~2,250 coins/day against one 500-coin sink.
- **FTUE tutorial** — guided first match teaching charge / aim / wind.
- **Enable cloud save** — implement `CloudProfileStore` against a backend, define
  `CLOUD_SAVE_ENABLED`.

## Verifying (in Unity)
Play a Practice match to completion. Console shows `[Analytics] currency_earned { amount=… }`
and, on enough XP, `level_up`. Claim the hourly chest, relaunch the game: coins, gems and the
claim cooldown all persist (`profile.json` in the persistent data path).
