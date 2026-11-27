# Claude handoff — Stick Archer UI / Pack C (2026-07-19)

Use these prompts in a **new Claude chat** with the repo open. Paste **Prompt A** first, then one task prompt at a time.

---

## Prompt A — Master context (paste first)

```
You are continuing work on Stick Archer, a Unity 2022.3.55f1 2D archery mobile game at:
/Users/bs01100/projects/my/stick-archer

Branch: main (large uncommitted working tree — DO NOT commit unless I ask).

## Product goal
Premium Cricket League–style glossy meta UI + Pack C art (characters, arenas, victory/defeat plates, logo), not asset rips.

## Architecture (locked)
- UI is prefab-driven via UIPrefabCatalog + editor builder UIPrefabKitBuilder
- Menu: Stick Archer/UI/Build Cricket League Style Prefab Kit
- Menu: Stick Archer/UI/Validate UI Prefabs
- Thin presenters: RuntimeCharacterSelect, RuntimeSettings, DailyRewardsScreen, LevelUpModal, PauseMenuUI, ErrorModalUI
- Art loads via UIArtProvider from Resources/UI/…
- Pipeline for new art: Google Flow → Canva BG remove → PNG (avoid checkerboard JPEG)

## Pack C STATUS (done)
Installed (see designs/generated_pack_c/INSTALL_NOTES.md):
- Characters: Resources/Characters/Player{1,2}/ idle|charge|fire|ragdoll
- Arenas: Resources/Backgrounds/arena_bg_{fortress,forest,canyon,duel}
- Results: UI/Backgrounds/bg_victory, bg_defeat
- Logo: UI/logo_emblem.png ; store: Art/UI/app_icon.png
- Wave A menu_bg/coin/gem/chests KEPT
- ArenaBackground uses painted plates; BirdController Pack C bird; UIManager results use victory/defeat sprites

## UI kit STATUS (done)
- 27 prefabs rebuilt 2026-07-19 ~08:53 (Screen_*, HUD_*, catalog updated)
- Builder updated: HUD layout YOU/RIVAL, pause top-right, RoundBadge, SafeArea on pause, logo on main menu, Pack C result plates, menu_bg on char select/lobby

## HUD runtime fix STATUS (code done, Play Mode QA incomplete)
GameArena scene still has LEGACY HUD under GameHUDPanel (Name/HealthTrack/ScoreBadge).
GameUISetup.EnsurePrefabHud() clears legacy P1/P2 children with DestroyImmediate and instantiates HUD_PlayerPanel so we don’t nest kit inside legacy (that caused ghost boxes + “Play YOU” / “RIVALER”).

Also done:
- FloatingHealthBar.Enabled = false by default (hide world HP; HUD has bars)
- Charge meter polish + Pack C fill
- Pause top-right, RoundBadge pill, SafeAreaFitter on GameHUDPanel
- MainMenuController.EnsureLogoEmblem()
- PracticeGameManager score-pop null-safe after HUD rebuild (MissingReferenceException on kill)

## Known issues / evidence
- Pre-rebuild Simulator shot (~08:17) showed: ghost panels, “Play YOU”, pause mid-right, floating HP, messy charge — expect FIXED after new Play with latest scripts + rebuilt prefabs
- Editor.log had MissingReferenceException in PracticeGameManager.RecordKill → fixed in code; re-verify in Play
- GameArena still uses scene GameHUDPanel (not instantiating Screen_GameHUD wholesale) — runtime repair is intentional
- Many PNGs are multi‑MB (star/trophy/xp etc.) — optional later optimize

## Docs to read when needed
- Documentation/ART_ASSET_PROMPTS.md (Pack C prompts + §5b pose fixes)
- designs/CL_ASSET_CHECKLIST.md
- designs/UI_PREFAB_KIT_PROGRESS.md
- designs/generated_pack_c/INSTALL_NOTES.md

## Rules
- Prefer minimal diffs; match existing style
- No Force push / no commit unless asked
- After UI prefab builder changes: tell me to re-run Build Cricket League Style Prefab Kit in Editor
- Visual QA: I will attach Game view screenshots; older assets/image-3b19758f… is PRE-rebuild

Acknowledge status, then wait for the next task prompt.
```

---

## Prompt B — Fresh visual QA (do this next)

```
Task: Visual QA after prefab rebuild + HUD fixes.

1. Tell me exactly what to do in Unity Play Mode (MainMenu → character select → VS Computer → GameArena → pause → finish match for results).
2. I’ll attach fresh Game view screenshots.
3. For each shot, score: DONE / PARTIAL / BROKEN and list concrete code/prefab fixes if needed.
4. Priority order if broken: (1) ghost boxes / name text, (2) charge meter, (3) floating HP, (4) pause position, (5) logo/results art.

Do not refactor unrelated systems. Do not commit.
```

---

## Prompt C — HUD residual polish

```
Task: Fix remaining GameArena HUD polish only if QA screenshots still fail.

Context files:
- Assets/Scripts/GameUISetup.cs (legacy→kit panel swap, charge polish, chrome layout)
- Assets/Scripts/FloatingHealthBar.cs (Enabled=false)
- Assets/Editor/UIPrefabKitBuilder.cs BuildScreenGameHUD / BuildHUDPlayerPanel / BuildHUDChargeMeter
- Assets/Scenes/GameArena.unity still has legacy GameHUDPanel children

Goals:
- Clean YOU / RIVAL only (no “Play YOU”, no truncated RIVAL…)
- Single panel bg (no translucent ghost boxes)
- Charge meter aligned, fill works via ChargeMeterUI
- Pause top-right; RoundBadge top-center pill; wind under round
- No world-space floating HP
- Safe area on notch devices (Simulator Note20 Ultra)

After code/builder changes, remind me to rebuild prefab kit if builder changed.
Verify with PracticeGameManager kill score-pop (previously MissingReferenceException).
```

---

## Prompt D — Meta screens consistency pass

```
Task: Ensure all meta screens use Pack C / kit consistently.

Screens: MainMenu, CharacterSelect, Settings, Lobby, Pause, LoginRewards, LevelUp, Error, ResultVictory, ResultDefeat.

Check:
- menu_bg / painted BGs where expected
- logo_emblem on main menu
- bg_victory / bg_defeat on results (UIManager + prefab Background)
- ProfileBadge coin/gem icons (Canva heroes, not flat placeholders)
- Icon tinting: chrome icons white/tintable; hero props full-color white Color.white
- SafeAreaFitter on interactive content; full-bleed BG outside SafeArea

Key files: MainMenuController, UIArtProvider, UIManager, RuntimeCharacterSelect, RuntimeSettings, DailyRewardsScreen, LevelUpModal, PauseMenuUI, ErrorModalUI, UIPrefabKitBuilder.

Minimal changes; rebuild kit if builder updates.
```

---

## Prompt E — Character / arena / feet polish

```
Task: Gameplay visuals polish for Pack C characters & arenas (no new Flow art unless QA proves regen needed).

Check:
- Adventurer/Soldier idle/charge/fire/ragdoll pivots (feet on platform, no float/sink)
- Facing right for player side; rival flip if needed
- ArenaBackground random plate looks correct behind pillars
- Bird scale/color (BirdController already normalizes)
- Aim trajectory readability over dark arenas

Scripts: ArcherSpriteController / ArcherAutoSetup / ArenaBackground / BirdController.
Only change pivots/scale offsets if playtest shows misalignment.
```

---

## Prompt F — Android ship prep

```
Task: Store / build readiness for Android.

1. Wire Player Settings app icon from Assets/Art/UI/app_icon.png
2. Check texture import sizes for huge PNGs (trophy/star/xp etc. — multi‑MB): recommend max size / compression for mobile without visual loss of meta icons
3. Confirm Resources paths still work for builds (UIArtProvider)
4. Smoke list for a release build (menu → play → result)

Do not change networking unless something is broken.
```

---

## Prompt G — Commit when ready

```
Task: When I say commit, create a clean commit (or split commits) for this worktree.

Suggested split if I ask for multiple commits:
1) Pack C art assets (sprites, arenas, backgrounds, icons)
2) UI prefab kit + catalog + editor builder/validator
3) Runtime UI wiring (GameUISetup, UIManager, presenters, ProfileBadge, results)

Follow project git rules: HEREDOC commit message, no --no-verify, no force push, no secrets.
Ask me before committing.
```

---

## Prompt H — Optional: bake GameArena to Screen_GameHUD

```
Task (optional / larger): Stop runtime-repairing legacy GameHUDPanel.

Approach:
- Either replace GameArena.unity HUD with instance of Screen_GameHUD prefab
- Or have GameUISetup deactivate legacy GameHUDPanel and instantiate Screen_GameHUD under canvas when catalog present

Preserve UIManager bindings (scores, health, wind, charge, pause, round).
Prefer the least risky approach that removes DestroyImmediate/legacy dual layout forever.

Only do this after Prompt B QA passes with current runtime repair.
```

---

## Chrome polish track (2026-07-19 evening)

- Moodboard (CL Play Store refs, reference-only): `designs/moodboard_cl/`
- Wave D shell prompts: `designs/CHROME_SHELL_PROMPTS.md`
- User path: Flow D1–D8 → Canva → wire Chrome/ → rebuild prefab kit

## Suggested Claude session order

1. A (context)  
2. B (QA with your new screenshots)  
3. C / D as screenshots demand  
4. After Wave D PNGs land: wire `Assets/Art|Resources/UI/Chrome/` into kit builder  
5. E feet/arena if needed  
6. F before release  
7. G commit when you want  


## One-liner if Claude forgets context

```
Stick Archer Unity 2022.3 — Pack C art installed; UI prefab kit rebuilt 2026-07-19; GameUISetup repairs legacy GameArena HUD at runtime; floating HP off; kill-pop MissingReference fixed. Read designs/generated_pack_c/INSTALL_NOTES.md + designs/UI_PREFAB_KIT_PROGRESS.md. Continue from visual QA — do not commit unless asked.
```
