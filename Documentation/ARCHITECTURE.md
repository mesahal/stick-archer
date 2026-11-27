# Stick Archer — Architecture

> Code structure, design patterns, and extension points for future features.
> Last updated: 2026-07-19 (added RPC surface table and testing strategy).

---

## 1. High-level overview

Stick Archer is a **1v1 physics archery duel** with two parallel execution paths behind a
**single Play** CTA (see `Documentation/DECISIONS.md` — Unified Play):

| Path | When | Character | Arrow | Scoring |
|------|------|-----------|-------|---------|
| **Online** | Play → human within 10s | `Archer` + `PhotonView` | `Arrow` (RPC sync) | `GameManager` |
| **Bot fallback / Practice** | Play → timeout or Photon fail (or editor direct) | `ArcherLocal` | `ArrowLocal` | `PracticeGameManager` |

Both paths share the same **gameplay rules**, **UI**, **VFX**, **wind/gravity**, and **arena generation**. Bot-fallback matches set `MatchSession` so HUD labels show a fake human name. The split exists because Photon networking adds RPC/ownership constraints that would complicate a single class.

```
MainMenu.unity
    │
    └─ PLAY ──► Matchmaking lobby (avatar shuffle)
                  ├─ human ≤ 10s ──► Photon room ──► GameArena.unity
                  │                                     ├─ NetworkManager.SpawnLocalPlayer()
                  │                                     └─ GameManager (master-authoritative)
                  └─ timeout / fail ──► GameArena.unity (Practice + Normal AI, disguised)
                                           ├─ ArenaGenerator / ArenaBackground
                                           ├─ Spawn ArcherLocal × 2
                                           └─ PracticeGameManager
```

---

## 2. Scenes

| Scene | Build index | Entry | Key objects |
|-------|-------------|-------|-------------|
| `MainMenu` | 0 | App launch | `MainMenuController` (prefab presenter), `Screen_MainMenu` prefab, `ProfileBadge` |
| `GameArena` | 1 | Match start | `GameArenaBootstrap`, optional legacy `ArenaManager` (no-op) |

**Important:** Most gameplay UI and arena geometry are **built at runtime**, not hand-placed in the scene. Main Menu UI is now **prefab-driven**: `MainMenuController` binds the menu by node name and self-instantiates the `Screen_MainMenu` prefab (from `UIPrefabCatalog`) when the scene has no baked UI. The controller is pipeline-agnostic, so it still works against a legacy editor-baked scene until `Tools/Design Sync/5 – Migrate MainMenu to Prefab` is run to reduce the scene to a bootstrap. `VisualOverhaul_v12.cs` is deprecated for MainMenu — kept only for reference (see `Documentation/DECISIONS.md`).

---

## 3. Bootstrap & lifecycle

### `GameArenaBootstrap` — arena scene entry point

Runs on `Start()` in this order:

1. Force Practice mode if editor-play without Photon
2. Load `ArcherLocal` / `ArrowLocal` from `Resources/` if unassigned
3. `SetupVisualEffects()` — ensures `VisualEffectsManager`, wind, etc.
4. `GenerateArenaImmediate()` — destroys legacy buildings, creates `ArenaBackground` + `ArenaGenerator`
5. `Analytics.MatchStarted(...)`
6. Branch:
   - **Practice:** spawn two `ArcherLocal`, attach `PracticeGameManager`, show HUD
   - **Online:** `NetworkManager.SpawnLocalPlayer()`, show HUD
7. Ensure `TouchControls` exists on Canvas

### Singleton managers

| Manager | Lifetime | Boot |
|---------|----------|------|
| `AnalyticsManager` | DontDestroyOnLoad | `[RuntimeInitializeOnLoadMethod(BeforeSceneLoad)]` |
| `ProfileManager` | DontDestroyOnLoad | same |
| `AudioManager` | DontDestroyOnLoad | scene or auto-create |
| `NetworkManager` | DontDestroyOnLoad | MainMenu |
| `UIManager` | per scene | auto-create if missing |
| `WindSystem` | per scene | bootstrap |
| `GameManager` / `PracticeGameManager` | per scene | bootstrap / network |

**Pattern:** Static `Instance` field + `Awake()` assignment. Most managers self-heal if missing.

---

## 4. Dual-class pattern (online vs local)

When adding gameplay features, **implement twice or extract shared logic**:

| Concern | Online | Local |
|---------|--------|-------|
| Character | `Archer.cs` | `ArcherLocal.cs` |
| Projectile | `Arrow.cs` | `ArrowLocal.cs` |
| Hit detection | RPC from `Arrow` | Direct in `ArrowLocal` |
| Scoring | `GameManager.RecordKill` RPC | `PracticeGameManager.RecordKill` |
| Spawn | `PhotonNetwork.Instantiate` | `Instantiate` |

**Shared components** (attach to both prefabs): `BowSwayController`, `ArcherSpriteController`, `ArcherAutoSetup`, `HitZone` children, `Ragdoll2D`, `HitFlash`.

---

## 5. Folder structure

```
Assets/
├── Art/                    # Source art (Backgrounds, Platforms, Sprites, UI)
├── Editor/                 # Menu tools (VisualOverhaul_v12, build helpers)
├── Photon/                 # PUN2 SDK (do not modify)
├── Resources/              # Runtime-loaded prefabs & UI sprites
│   ├── Archer.prefab, ArcherLocal.prefab
│   ├── Arrow.prefab, ArrowLocal.prefab
│   ├── Characters/         # Per-player sprite sheets
│   ├── Backgrounds/, Platforms/, UI/
├── Scenes/                 # MainMenu, GameArena only
└── Scripts/
    ├── Analytics/          # Event facade + backends
    ├── Progression/        # Profile, XP, coins, persistence
    ├── UI/                 # Design system, art provider, screen components
    └── *.cs                # Gameplay, managers, VFX
```

### Art vs Resources

- **`Assets/Art/`** — authoring source; editor tools import from here.
- **`Assets/Resources/`** — runtime `Resources.Load()` paths; mirrors key art for builds.

When adding sprites, follow existing mirror pattern (copy or sync via editor tool).

---

## 6. UI architecture

Two build strategies coexist:

| Strategy | Screens | Builder |
|----------|---------|---------|
| **Prefab kit** | Main Menu, Character Select, Lobby, Settings, Login Rewards, Level Up, Result, Error modal | `UIPrefabKitBuilder.cs` → `UIPrefabCatalog`, instantiated by thin presenters (`MainMenuController`, `RuntimeCharacterSelect`, `DailyRewardsScreen`, …) |
| **Runtime-built** | Game HUD, Pause, some Result panels | `UIManager.cs`, `GameUISetup.cs` |
| **Editor-baked (deprecated)** | Legacy Main Menu | `VisualOverhaul_v12.cs` — superseded by the prefab kit |

### Design system (`Assets/Scripts/UI/`)

| Class | Role |
|-------|------|
| `UIDesignSystem` | Color tokens, health/charge gradients |
| `UIArtProvider` | Sprite loading from `Resources/UI/` |
| `UIFontProvider` | Inter TMP fonts |
| `UITween`, `ButtonAnimator` | Motion / juice |

**Rule for new screens:** Add SVG to `designs/`, spec to `designs/specs/`, implement via runtime builder or editor tool following [SCREEN_FIX_GUIDE.md](SCREEN_FIX_GUIDE.md).

### HUD elements that feed gameplay input

`HudFireButton` (bottom-left `FireBtn`) is the only HUD widget that drives the archer. It does not
call `Archer`/`ArcherLocal` — it calls `TouchControls.SetHoldFromButton`, which owns hold state and
resolves the local archer for online vs practice. Keep that direction: `TouchControls.HandleTouches`
deliberately ignores touches that begin on a UI graphic, so any future on-screen control has to hand
its press to `TouchControls` rather than reach past it.

---

## 7. Networking (Photon PUN2)

```
NetworkManager.ConnectAndPlay()
  → ShowLobby (avatar shuffle) + 10s bot-fallback timer
  → ConnectUsingSettings
  → JoinRandomRoom (or CreateRoom)
  → human in room: SettleMatchmaking → LoadLevel("GameArena") → SpawnLocalPlayer
  → timeout / disconnect before match: MatchSession.BeginBot → Practice GameArena
```

- **Cancel** calls `CancelMatchmaking()` (leave queue without arena / without bot start).
- **Master client** owns arena seed broadcast and score RPCs.
- `MatchmakingTimer` syncs via `IPunObservable` (in-match clock — not the search timer).
- Prefabs **must** live under `Resources/` for `PhotonNetwork.Instantiate`.

### RPC surface

Every `[PunRPC]` method in the project — the full networked external surface:

| RPC | Defining class | Caller | Fires when |
|-----|-----------------|--------|-------------|
| `RPC_LoadArena(int index)` | `ArenaManager.cs` (legacy no-op stub, see §10) | — | Not called in current flow |
| `RPC_AddScore(int shooterActorNumber)` | `GameManager.cs` | Master client, on confirmed hit | A kill is registered; updates score for all clients |
| `RPC_RebuildArena(int type, int seed)` | `GameManager.cs` | Master client, on round end | New round starts; syncs deterministic arena layout to all clients |
| `RPC_SyncLaunch(Vector2 force, int shooterActorNumber)` | `Arrow.cs` | Arrow owner, on fire | Broadcasts launch force so all clients simulate the same trajectory |
| `RPC_OnHit(int archerViewID, int shooterActorNumber, Vector3 impactForce, Vector3 hitPoint, float damage)` | `Arrow.cs` | Arrow owner, on collision | Applies damage/ragdoll force to the hit archer on all clients |

Adding a new networked action = add a row here (see docs-update contract in `AGENTS.md` §3).

---

## 8. Progression & analytics (provider-agnostic)

```
Game code
  → AnalyticsManager → IAnalyticsBackend (Debug default, Firebase optional)
  → ProfileManager   → IProfileStore (LocalProfileStore default, Cloud optional)
  → RemoteConfig     → tunable defaults (score_to_win, coin rates, etc.)
```

Feature flags: `FIREBASE_ENABLED`, `CLOUD_SAVE_ENABLED` (compile-time).

---

## 9. Extension points for planned features

| Feature area | Where to extend | Notes |
|--------------|-----------------|-------|
| **New game mode** | `GameMode.cs`, `MainMenuController`, bootstrap branch | Add enum + menu entry |
| **Shop / meta UI** | New scene or modal; `ProfileManager.TrySpendCoins` API exists | Design in `designs/` first |
| **New character** | `Resources/Characters/PlayerN/`, `CharacterSelectUI`, sprite controller | Mirror Player1/Player2 pattern |
| **New arena layout** | `ArenaGenerator.cs` layout array | Keep deterministic seed for online |
| **New HUD element** | `UIManager.Build*` or `GameUISetup` | Follow Fix 04 spec |
| **Server config** | `RemoteConfig.cs` keys | Already wired for score/rewards |
| **Ads / IAP** | New `Monetization/` folder suggested | Not started (P3) |

---

## 10. Editor tools

Access via **Tools → Design Sync** or **Tools →**:

| Tool | Script | Use |
|------|--------|-----|
| Migrate MainMenu to Prefab | `MainMenuPrefabMigrator.cs` | One-time: reduce MainMenu.unity to a prefab-driven bootstrap scene |
| Polish MainMenu (v12) *(deprecated)* | `VisualOverhaul_v12.cs` | Legacy baked main-menu rebuild — superseded by the prefab kit |
| Setup Stick Archers Tags | `AutoTagSetup.cs` | Tags/layers (one-time) |
| Validate Prefabs | `PrefabValidator.cs` | Create/assign Resources prefabs |
| Setup URP / Performance | `SetupURP.cs`, `PerformanceSetup.cs` | Render pipeline |
| Inter Font Setup | `InterFontSetup.cs` | TMP font assets |

**Deprecated / legacy:** `ArenaManager` in GameArena scene is a no-op stub (spawn moved to bootstrap). Old setup helpers (`SceneSetupHelper`, `MainMenuSetupHelper`) remain for greenfield scaffolding only. `VisualOverhaul_v12.cs` (baked MainMenu) is superseded by the `Screen_MainMenu` prefab + `MainMenuController` presenter.

---

## 11. Removed / dead code (2026-06-08 cleanup)

The following were removed as unused (superseded by other systems):

| Removed | Superseded by |
|---------|---------------|
| `HealthBarUI.cs` | `UIManager.UpdateBar()` |
| `CameraController.cs` | Fixed orthographic camera in bootstrap |
| `EnvironmentManager.cs` | `ArenaGenerator` + round rebuild in managers |
| Empty folders: `CityAssets`, `Pixel Adventure 1`, `Audio`, `Prefabs` | N/A |
| `_downloads/` Kenney zips | Assets already in `Assets/Art/` |
| `patch.cs` | Dummy test file |

---

## 12. Conventions for new code

1. **Minimize scope** — match existing naming and patterns in the file you edit.
2. **Online + local** — if it affects gameplay, plan both paths upfront.
3. **No SafeAreaFitter in editor scripts** — runtime only (see SCREEN_FIX_GUIDE lesson 1).
4. **No TMP for Unicode ornaments** — use `Image` shapes (lesson 2).

---

## 13. Testing strategy

No automated test suite exists yet — tracked as roadmap Phase P5 (`Documentation/PROJECT_DOCUMENTATION.md` §2)
under "unit tests". This section documents the *intended* layers so future work has a target instead of
starting from nothing:

| Layer | Tool | Scope |
|-------|------|-------|
| Unit (EditMode) | Unity Test Framework (`com.unity.test-framework`, add to `Packages/manifest.json`) | Pure logic: AI ballistic solver, damage/hit-zone math, wind/gravity randomization |
| Integration (PlayMode) | Unity Test Framework PlayMode tests | Archer↔Arrow interactions, round/score flow in `PracticeGameManager` (local path is easier to test than the Photon-networked path) |
| E2E / manual | Play mode in Editor or on-device (Android) | Full match flow, both Practice and Online, per `docs/CONTRIBUTING.md` "Running Locally" / "Testing Online Mode" |

Until this lands, manual Play-mode verification (per `AGENTS.md` §2 Definition of done) is the only correctness
signal — don't claim test coverage that doesn't exist.
5. **Resources paths** — lowercase, no spaces; test on device build.
6. **Analytics** — fire events through `Analytics.*`, not directly to backends.
