# Cricket League UI — Image Asset Checklist

Living inventory for the premium arcade UI kit. Architecture: **white 9-slice shapes** + **gradient strips** + **white tintable icons** + **Inter** + **code tweens**. Do not bake colored labeled buttons as single PNGs.

Sources: [`specs/00_foundations.md`](specs/00_foundations.md), [`Documentation/ART_ASSET_PROMPTS.md`](../Documentation/ART_ASSET_PROMPTS.md), [`Assets/Editor/UIPrefabKitBuilder.cs`](../Assets/Editor/UIPrefabKitBuilder.cs).

Runtime loads the same icons via `UIArtProvider` from `Assets/Resources/UI/…` (mirror of `Assets/Art/UI/…`).

---

## 1. Present — do not regenerate

| Folder | Files | Used for |
|--------|-------|----------|
| `Assets/Art/UI/Shapes/` | `rounded_16/24/32`, `pill_128`, `pill_bar`, `circle_128` | Panels, buttons, tracks |
| `Assets/Art/UI/Gradients/` | `hp_full`, `hp_low` only (btn/panel strips deleted 2026-07-28) | HUD HP fills |
| `Assets/Art/UI/Chrome/` | `btn_shell_*`, `panel_shell_*`, `hud_shell_*` | Buttons / modals / HUD |
| `Assets/Art/UI/Backgrounds/` | `menu_bg.png`, `bg_victory`, `bg_defeat` | Meta screens |
| `Assets/Art/UI/Fonts/` | Inter TTF family | TMP |
| `Assets/Art/UI/Icons/` (core) | back, bow, check, close, coin, gear, globe, heart, home, pause, play, retry, robot, sound, spinner, star, target, trophy, warning, xp | Chrome / economy |
| Characters | `Resources/Characters/Player{1,2}/archer_*` | Select + gameplay |

Import once: Sprite (2D and UI), no mips, Bilinear; 9-slice borders per foundations §3.

---

## 2. Added this pass (must-have + polish)

| Asset | Art path | Resources path | Wired in |
|-------|----------|----------------|----------|
| `gem.png` | `Art/UI/Icons/gem.png` | `Resources/UI/Icons/gem.png` | `UIArtProvider`, builder ProfileBadge + daily rewards, `ProfileBadge.cs` |
| `lock.png` | `Art/UI/Icons/lock.png` | same under Resources | Character card lock overlay |
| `exit.png` | `Art/UI/Icons/exit.png` | same | Pause quit button |
| `wind_arrow.png` | `Art/UI/Icons/wind_arrow.png` | same | `HUD_WindBadge.prefab` only — the badge was removed from the HUD 2026-08-05 |
| `sparkle.png` | `Art/UI/Icons/sparkle.png` | same | Level-up flourish |
| `chest_hourly.png` | `Art/UI/Icons/chest_hourly.png` | same | Daily hourly card |
| `chest_mega.png` | `Art/UI/Icons/chest_mega.png` | same | Daily 12h card |

SVG sources: `designs/icons/{gem,lock,exit,wind_arrow,sparkle,chest_hourly,chest_mega}.svg` (white, tintable).

---

## 3. Per-screen image map

| Screen | Required (reuse kit) | Optional / now wired |
|--------|----------------------|----------------------|
| Main menu | `menu_bg`, buttons, globe/robot/gear/star/coin | gem on ProfileBadge |
| Character select | shapes, back/check, char idle | lock overlay icon |
| Settings | modal shell, close, sound/globe, pill_bar | — |
| Lobby | meta kit + char art | gem; spinner available |
| Game HUD | pause, hp/charge gradients | wind_arrow |
| Pause | play/gear | exit on quit |
| Results | coin/xp, play/home | confetti = code only |
| Level-up | coin, gold TMP | sparkle |
| Daily rewards | close, coin | gem + chests |
| Error | warning, retry/back | — |

---

## 4. Animation — art vs code

| Motion | System | Needs PNG? |
|--------|--------|------------|
| Button press / slide-in | `ButtonAnimator` | No |
| Modal fade+scale | `UITween` | No |
| Score pop | score animators | No |
| Round wipe | `RoundTransition` | No |
| Title bob | `Bob` | No |
| Spinner | `UISpinner` | `Icons/spinner.png` (present) |
| Victory confetti | `ConfettiBurst` | No |
| Character poses | sprite swap | `archer_{idle,charge,fire,ragdoll}` |

### VFX textures (gameplay polish)

| File | Path | Size |
|------|------|------|
| `fx_glow.png` | `Assets/Art/Particles/` | 256² |
| `fx_spark.png` | same | 128² |
| `fx_smoke.png` | same | 256² |
| `fx_dust.png` | same | 128² |
| `fx_trail.png` | same | 256×64 |
| `fx_impact_ring.png` | same | 256² |
| `fx_hit_burst.png` | same | 256² |
| `particle_spark.png` | `Assets/Resources/Particles/` | copy of spark for `ImpactEffect` |

---

## 5. Pack C remaining (generate in Flow — wiring later)

Full paste-ready prompts + ✅/☐ status: [`Documentation/ART_ASSET_PROMPTS.md`](../Documentation/ART_ASSET_PROMPTS.md).

| Wave | What’s left |
|------|-------------|
| **A–E** | ✅ done (skip unless regenerating) |
| **E9** | Warning button shell |
| **P1–P4** | Platforms, pillar, crate, ground strip |
| **F1–F2** | HUD avatars + arrow projectile |
| **G1–G8** | HUD/panel polish (player panel, score, round, glow, hit, wind, reward, profile) |

Generate order: **E9 → P → F → G**. See ART_ASSET_PROMPTS §10–§13.

---

## 6. Unity verification

After assets land:

1. `Stick Archer/UI/Build Cricket League Style Prefab Kit`
2. `Stick Archer/UI/Validate UI Prefabs`
3. Play Mode: MainMenu + GameArena smoke of meta screens + HUD
