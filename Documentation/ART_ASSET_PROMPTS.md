# Stick Archer — Asset Generation Guide

> **Goal:** Generate glossy art in Google Flow, then wire in Unity.  
> **Each ☐ step below is a full copy-paste** — style lock + subject + Avoid + aspect + Ingredients.  
> Skip anything marked ✅.  
> Layout: [`designs/specs/00_foundations.md`](../designs/specs/00_foundations.md) · Moodboard (CL refs only): [`designs/moodboard_cl/`](../designs/moodboard_cl/) · Checklist: [`designs/CL_ASSET_CHECKLIST.md`](../designs/CL_ASSET_CHECKLIST.md)

---

## Master status (skip ✅)

| Wave | Asset | File | Status |
|------|-------|------|--------|
| **Chrome kit (flat)** | Shapes + HUD HP gradients only | `Art/UI/Shapes/*`, `Gradients/hp_*` | ✅ keep (btn/panel gradients deleted 2026-07-28) |
| **VFX** | Particles | `Art/Particles/fx_*` | ✅ keep |
| **A1–A5** | menu_bg, coin, gem, chests | §3 | ✅ done |
| **B1–B7** | Trophy, star, xp, logo, victory/defeat BG, app icon | §4 | ✅ done (installed 2026-07-19) |
| **C1–C8** | Adventurer + Soldier ×4 | §5 | ✅ done |
| **D1–D4** | Arenas + bird | §6 | ✅ done |
| **E1** | Primary blue button shell | `btn_shell_primary.png` | ✅ 1024×256 4:1 (2026-07-25) |
| **E2** | Success green button shell | `btn_shell_success.png` | ✅ 1024×256 4:1 |
| **E3** | Danger red button shell | `btn_shell_danger.png` | ✅ 1024×256 4:1 |
| **E4** | Gold button shell | `btn_shell_gold.png` | ✅ 1024×256 4:1 |
| **E5** | Modal panel shell | `panel_shell_modal.png` | ✅ installed Wave E |
| **E6** | Character card shell | `panel_shell_card.png` | ✅ installed Wave E |
| **E7** | HUD info pill | `hud_shell_pill.png` | ✅ installed Wave E |
| **E8** | Charge meter shell | `hud_shell_charge.png` | ✅ installed Wave E |
| **E9** | Warning orange button shell | `btn_shell_warning.png` | ✅ installed 2026-07-29 |
| **P1** | Platform top strip | `Platforms/platform_top.png` | ✅ installed 2026-07-29 |
| **P2** | Platform pillar | `Platforms/platform_pillar.png` | ✅ installed 2026-07-29 |
| **P3** | Crate | `Platforms/crate.png` | ✅ installed 2026-07-29 |
| **P4** | Ground strip | `Platforms/ground_strip.png` | ✅ installed 2026-07-29 |
| **F1a** | HUD avatar YOU (Adventurer) | `UI/Icons/avatar_p1.png` | ✅ installed 2026-07-29 |
| **F1b** | HUD avatar RIVAL (Soldier) | `UI/Icons/avatar_p2.png` | ✅ installed 2026-07-29 |
| **F2** | Arrow projectile | `Sprites/arrow.png` | ✅ installed 2026-07-29 |
| **G1** | HUD player panel shell | `Chrome/hud_shell_player.png` | ✅ installed (wire polish TBD) |
| **G2** | Score circle plate | `Chrome/hud_shell_score.png` | ✅ installed (wire polish TBD) |
| **G3** | Round banner plate | `Chrome/hud_shell_round.png` | ✅ installed (wire polish TBD) |
| **G4** | Bowstring / charge glow | `Particles/fx_bow_glow.png` | ✅ installed (wire polish TBD) |
| **G5** | Hit marker ring (UI) | `UI/Icons/hit_marker.png` | ✅ installed (wire polish TBD) |
| **G6** | Wind badge shell | `Chrome/hud_shell_wind.png` | ✅ installed (wire polish TBD) |
| **G7** | Daily reward card frame | `Chrome/panel_shell_reward.png` | ✅ installed (wire polish TBD) |
| **G8** | Profile badge plate | `Chrome/hud_shell_profile.png` | ✅ installed (wire polish TBD) |

**Old-graphics cutover (2026-07-28):** Kenney platforms/BGs, `_WhiteSquare`, and superseded
`Gradients/btn_*|panel_*|charge_meter|bg_sky_menu|title_gold` were **deleted**. Only Chrome +
`hp_full`/`hp_low` + Wave A–E heroes remain. Missing slots stay empty — do not restore old fallbacks.

**Wave F/G/P (2026-07-28):** Gap-fill + polish prompts — paste-ready in **§10–§13**. Generate in Flow
order **E9 → P1–P4 → F1–F2 → G1–G8**. Wiring after drop-in is a separate pass (P4/F2/G* may need code).

**Placement pass (2026-07-25):** every generated asset is now wired — star → ProfileBadge level icon,
spinner → Lobby search arc (`UISpinner`), sound/globe → Settings section banners, play/home → result
buttons, xp → RewardsStrip, retry/back → Error modal buttons, wind_arrow flips with wind direction,
chest_hourly also fronts the Main-Menu "FREE COINS" chip. Remaining unused icons:
`Icons/heart|target|bow` (legacy HUD), `Art/UI/app_icon.png` (duplicate of `Branding/app_icon.png`).

**Wave E status:** Button shells E1–E4 rebuilt to **1024×256 (4:1)** (2026-07-25) in `Art` + `Resources` · MainMenu rebaked via VisualOverhaul v12 · overlays via prefab kit / `CLChromePolish`.  
**Unity:** reimport Chrome → **`Tools → Design Sync → 4 – Polish MainMenu (v12)`** for launch UI → Play Mode QA → optional prefab kit for overlay screens.  
**Do not** expect the prefab kit alone to update `MainMenu.unity` (that scene is v12-baked, not `Screen_MainMenu.prefab`).

See [`designs/generated_wave_e/INSTALL_NOTES.md`](../designs/generated_wave_e/INSTALL_NOTES.md).

**Paste order now:** §10 E9 → §11 Platforms → §12 Avatars + arrow → §13 polish G1–G8.
---

## How to use each step in Flow

1. Open [Google Flow](https://labs.google.com/fx/tools/flow) → **same** project as Pack C / Wave A (do **not** start a new project).
2. Mode: **Image** · Model: **Nano Banana 2** or **Pro** · Outputs: **4**.
3. Set **Aspect ratio** from the step card.
4. **Add Ingredients** listed under *Attach before generate* (click Add / `@Name`).
5. Paste the **entire Prompt block** (one paste — includes style lock + Avoid).
6. Generate → pick best → Download → rename → Canva BG remove if needed.
7. **Save Ingredients** listed under *After keep — Set as Ingredient*.

### Ingredient registry (build as you go)

| Ingredient name | Source asset | When to create |
|-----------------|--------------|----------------|
| `NightNavyWorld` | `menu_bg.png` (✅) | Create once from approved menu_bg if missing |
| `CoinGold` | `coin.png` (✅) | **Attach for Wave E** — material lock |
| `LogoEmblem` | `logo_emblem.png` (✅) | Optional for Wave E |
| `GemBlue` | `gem.png` | Optional |
| `ChestHourly` / `ChestMega` | chests | Optional |
| `TrophyGold` / `StarGold` / `XpBadge` | B props | Optional |
| `AdventurerLock` / `SoldierLock` | C keepers | Characters only |
| `ArenaFortress` / etc. | D arenas | Arenas only |
| `ChromeBtnPrimary` | E1 keeper | After E1 — **required for E2–E4, E9** |
| `ChromePanelModal` | E5 keeper | After E5 — for E6–E8 / G* |
| `ChromeHudPill` | E7 keeper | After E7 |
| `ArenaFortress` | D arena plate | **Attach for Wave P** platforms |
| `AdventurerLock` / `SoldierLock` | C keepers | **Attach for F1 avatars** |
| `PlatformTop` | P1 keeper | After P1 — for P2–P4 material lock |

### Pipelines

| Pipeline | Rule |
|----------|------|
| Chrome kit (flat) | White tintable shapes — keep as fallback |
| Hero props (A–D) | Full-color glossy → Canva transparent PNG → Art **and** Resources |
| **Chrome shells (E)** | Full-color glossy **9-slice plates** → Canva transparent → `Art/UI/Chrome/` + `Resources/UI/Chrome/` → rebuild prefab kit |
| **Platforms (P)** | Arena props → Canva transparent → `Art/Platforms/` + `Resources/Platforms/` |
| **Avatars / arrow (F)** | Bust + projectile → Canva transparent → Icons / Sprites |
| **Polish (G)** | Extra chrome / VFX → Chrome, Icons, or Particles as listed |

---

## 3. Wave A — Meta heroes (✅ DONE — skip unless regenerating)

> If regenerating, each block below is still complete (style + Avoid + aspect + Ingredients).

### ✅ A1 — Menu background · `menu_bg.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | *(none — first world lock)* |
| **After keep — Set as Ingredient** | `NightNavyWorld` |
| **Save to** | `Assets/Art/UI/Backgrounds/menu_bg.png` + `Assets/Resources/UI/Backgrounds/menu_bg.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set.

Create a full-bleed mobile game main-menu background, landscape 1920x1080.
Stick Archer night arena atmosphere: deep navy vertical sky gradient, soft moon glow near upper center, sparse subtle stars, distant dark mountain or fortress silhouettes, quiet drama — not busy. Leave the center third relatively calm for UI title and buttons. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal). Soft vignette at edges.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple unrelated objects, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder
```

### ✅ A2 — Coin · `coin.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `CoinGold` |
| **Save to** | `Assets/Art/UI/Icons/coin.png` + `Assets/Resources/UI/Icons/coin.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game hard-currency coin icon, single object centered with ~15% padding. Polished gold metal coin, thick rim, embossed simple archery emblem (tiny bow or arrowhead) in the center — no letters. Colors #FFE066 to #FFD933 to #E6B800 with bright specular highlight and soft underside shadow. Glossy F2P sports-game UI prop, readable at 32px. Transparent background. One coin only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple coins, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ✅ A3 — Gem · `gem.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `GemBlue` |
| **Save to** | Icons (Art + Resources) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game gem currency icon, single object centered with ~15% padding. Faceted crystal gemstone (hexagonal / diamond cut), translucent blue crystal #6B8CFF #8BA8FF with darker #4A6BE6 facets, sharp cuts, internal light, soft rim light, tiny sparkle glints. Glossy F2P sports-game UI prop, readable at 32px. Transparent background. One gem only. No jewelry setting, no hands.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple gems, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ✅ A4 — Hourly chest · `chest_hourly.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `ChestHourly` |
| **Save to** | Icons (Art + Resources) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game reward chest icon, single object centered with padding. Wooden treasure chest, closed, warm brown wood + gold metal bands and latch, subtle gold accents (#FFD933), soft gloss, light contact shadow. Friendly common/hourly reward look (not legendary). Stylized mobile F2P UI prop, clear silhouette. Transparent background. One chest only. No coins spilling out, no text, no UI frame.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple chests, open chest with loot explosion, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ✅ A5 — Mega chest · `chest_mega.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `ChestMega` |
| **Save to** | Icons (Art + Resources) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game mega reward chest icon, single object centered with padding. Ornate closed treasure chest, darker wood or deep navy panels, heavy gold trim, purple-blue gem accents (#6B8CFF), stronger glow and specular highlights than a common chest, slightly more magical/premium. Stylized mobile F2P UI prop. Transparent background. One chest only. No exploding loot, no text, no UI frame.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple chests, open chest with loot explosion, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

---

## 4. Wave B — Remaining meta props (☐ GENERATE)

### ☐ B1 — Trophy · `trophy.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `TrophyGold` |
| **Save to** | `Assets/Art/UI/Icons/trophy.png` + `Assets/Resources/UI/Icons/trophy.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game trophy UI icon, single object centered with ~15% padding. Gold metal cup trophy with two handles and a stepped base, polished #FFE066 to #FFD933 to #E6B800, bright specular highlight, soft contact shadow. Glossy F2P sports-game prop, readable at 32px. Transparent background. One trophy only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple trophies, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ B2 — Star · `star.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `StarGold` |
| **Save to** | Icons (Art + Resources) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game star UI icon, single object centered with ~15% padding. Five-point gold star, soft rounded points, metallic #FFE066–#FFD933 with sharp highlight and soft underside shadow. Glossy F2P sports-game prop, readable at 32px. Transparent background. One star only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple stars, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ B3 — XP badge · `xp.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 512×512 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `XpBadge` |
| **Save to** | Icons (Art + Resources) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Premium mobile game XP badge UI icon, single object centered with ~15% padding. Rounded shield or hex badge: deep navy face (#1A2552) with thick gold border (#FFD933), double upward gold chevrons in the center (no letters). Glossy F2P sports-game prop, readable at 32px. Transparent background. One badge only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple badges, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background, written XP letters
```

### ☐ B4 — Logo emblem · `logo_emblem.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 1024×1024 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `LogoEmblem` |
| **Save to** | `Assets/Art/UI/logo_emblem.png` + `Assets/Resources/UI/logo_emblem.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Game logo emblem only (no wordmark): polished gold metallic bow with two crossed arrows behind it, #FFD933 metal, soft gloss and rim light, centered crest for a mobile archery game. Transparent background, clean stylized shading, readable as a small app emblem and title garnish. No text, no UI frame. One emblem only.

Avoid: text, letters, numbers, watermark, signature, logo text, wordmark, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple emblems, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ B5 — Victory mood BG · `bg_victory.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | *(optional)* `VictoryBg` |
| **Save to** | `Assets/Art/UI/Backgrounds/bg_victory.png` + `Assets/Resources/UI/Backgrounds/bg_victory.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Same world as @NightNavyWorld but warmer / triumphant lighting.

Full-bleed mobile game results background, landscape 1920x1080. Victory mood: deep navy night sky with warm gold light rays / soft golden haze near center, subtle sparkle dust, distant mountain silhouettes, celebratory but not cluttered. Leave the center third calm for UI title and buttons. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal). Soft vignette at edges.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, characters, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder
```

### ☐ B6 — Defeat mood BG · `bg_defeat.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | *(optional)* `DefeatBg` |
| **Save to** | `Assets/Art/UI/Backgrounds/bg_defeat.png` + `Assets/Resources/UI/Backgrounds/bg_defeat.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Same world as @NightNavyWorld but colder / somber lighting.

Full-bleed mobile game results background, landscape 1920x1080. Defeat mood: deep navy to near-black sky, cooler blue moonlight, soft desaturated haze, distant fortress silhouette, quiet somber drama — not scary horror. Leave the center third calm for UI. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal). Soft vignette at edges.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, characters, blood, gore, horror, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder
```

### ☐ B7 — App icon · `app_icon.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 1024×1024 · **opaque OK** |
| **Attach before generate** | `NightNavyWorld` (+ `AdventurerLock` if already made, else skip) |
| **After keep — Set as Ingredient** | *(optional)* `AppIcon` |
| **Save to** | `designs/generated_pack_c/app_icon.png` (store export) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match lighting and materials of @NightNavyWorld.

Mobile game app icon, square 1024x1024, opaque background (no transparency needed). Dynamic Stick Archer hero: stylized archer drawing a glowing gold bow, bold silhouette readable at small sizes, dark navy #141A29 background, gold #FFD933 accent, subtle radial glow behind character, centered hero, soft glossy cel-shade. No text, no wordmark, no UI chrome.

Avoid: text, letters, numbers, watermark, signature, logo text, wordmark, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple characters, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, transparent checkerboard
```

---

## 5. Wave C — Characters (☐ GENERATE)

**Gameplay requirement:** full-body **side view facing RIGHT**, feet on invisible ground line, transparent BG, consistent proportions across poses.

**Save paths:**

| Who | Folders |
|-----|---------|
| Adventurer | `Assets/Resources/Characters/Player1/` + `Assets/Art/Sprites/Player1_Adventurer/` |
| Soldier | `Assets/Resources/Characters/Player2/` + `Assets/Art/Sprites/Player2_Soldier/` |

| File | Pose |
|------|------|
| `archer_idle.png` | Standing ready, bow at side / lowered |
| `archer_charge.png` | Drawing bow fully, arrow nocked, aim right |
| `archer_fire.png` | Just released — follow-through, arrow leaving right |
| `archer_ragdoll.png` | Knocked / limp defeat pose (readable, not gory) |

### ☐ C1 — Adventurer idle · `archer_idle.png`

| | |
|--|--|
| **Aspect** | **3:4** (preferred) or **1:1** · keep full body + ~12% padding |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `AdventurerLock` *(required for C2–C4)* |
| **Save to** | Player1 folders above |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld.

Full-body side-view mobile game character: Adventurer archer facing right. Green tunic, scarf, brown spiked hair, tan skin, brown boots, holding a wooden bow at ready (idle stance). Soft cel-shade, glossy casual sports-game polish, clean thick silhouette, athletic friendly proportions. Feet on invisible ground line. Isolated, transparent background. ~10–15% padding around silhouette. One character only. Readable at mobile size — no tiny noisy detail.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, pure geometric placeholder, MS Paint shapes, navy plate background, checkerboard background
```

### ☐ C2 — Adventurer charge · `archer_charge.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `AdventurerLock` |
| **After keep — Set as Ingredient** | *(optional update)* keep using `AdventurerLock` |
| **Save to** | Player1 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @AdventurerLock.

Same Adventurer as @AdventurerLock (green tunic, scarf, brown hair), full-body side view facing right. Pose: drawing the bow fully with arrow nocked, aiming right, tense athletic stance. Soft cel-shade glossy mobile game art. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C3 — Adventurer fire · `archer_fire.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `AdventurerLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | Player1 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @AdventurerLock.

Same Adventurer as @AdventurerLock, full-body side view facing right. Pose: just released the arrow — bowstring forward, follow-through, arrow leaving to the right. Soft cel-shade glossy mobile game art. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C4 — Adventurer ragdoll · `archer_ragdoll.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `AdventurerLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | Player1 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @AdventurerLock.

Same Adventurer as @AdventurerLock, full-body side view (may tilt). Pose: knocked back / limp ragdoll defeat pose, still readable silhouette, bow loose or falling. Soft cel-shade glossy mobile game art. Transparent background. ~10–15% padding. One character only. Not gory.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, blood, gore, horror, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C5 — Soldier idle · `archer_idle.png`

| | |
|--|--|
| **Aspect** | **3:4** (preferred) or **1:1** |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `SoldierLock` *(required for C6–C8)* |
| **Save to** | Player2 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld.

Full-body side-view mobile game character: Soldier archer facing right. Light-blue armor with helmet, steel-blue accents, sturdy build, holding a reinforced bow at ready (idle). Soft cel-shade, glossy casual sports-game polish, clean thick silhouette. Feet on invisible ground line. Isolated, transparent background. ~10–15% padding. One character only. Must clearly differ from a green-tunic Adventurer. Readable at mobile size.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, green tunic adventurer look, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C6 — Soldier charge · `archer_charge.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `SoldierLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | Player2 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @SoldierLock.

Same Soldier as @SoldierLock (light-blue armor + helmet), full-body side view facing right. Pose: drawing the bow fully with arrow nocked, aiming right. Soft cel-shade glossy mobile game art. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C7 — Soldier fire · `archer_fire.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `SoldierLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | Player2 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @SoldierLock.

Same Soldier as @SoldierLock, full-body side view facing right. Pose: just released the arrow — follow-through to the right. Soft cel-shade glossy mobile game art. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ C8 — Soldier ragdoll · `archer_ragdoll.png`

| | |
|--|--|
| **Aspect** | **3:4** or **1:1** |
| **Attach before generate** | `NightNavyWorld` + `SoldierLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | Player2 folders |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @SoldierLock.

Same Soldier as @SoldierLock, full-body (may tilt). Pose: knocked back / limp ragdoll defeat pose, still readable, bow loose or falling. Soft cel-shade glossy mobile game art. Transparent background. ~10–15% padding. One character only. Not gory.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, blood, gore, horror, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

---

## 6. Wave D — Worlds & props (☐ GENERATE)

### ☐ D1 — Arena BG fortress · `arena_bg_fortress.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `ArenaFortress` |
| **Save to** | `Assets/Art/Backgrounds/arena_bg_fortress.png` + `Assets/Resources/Backgrounds/arena_bg_fortress.png` (+ copy in `designs/generated_pack_c/`) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match mood and palette of @NightNavyWorld.

Full-bleed side-view archery duel arena background, landscape 1920x1080. Night fortress arena: deep navy sky, moon glow, distant castle/fortress silhouette, flat mid-ground fighting strip kept relatively clear (platforms will sit here), soft vignette. Leave lower third simpler for ground. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal).

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, characters, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder
```

### ☐ D2 — Arena BG forest · `arena_bg_forest.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `ArenaForest` |
| **Save to** | Art + Resources `Backgrounds/` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match mood and palette of @NightNavyWorld (forest theme variation).

Full-bleed side-view archery duel arena background, landscape 1920x1080. Dusk forest arena: deep teal-navy sky, tree silhouettes left/right, warm gold horizon hairline, clear center fighting strip, soft vignette. Leave lower third simpler for ground/platforms. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal).

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, characters, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder
```

### ☐ D3 — Arena BG canyon · `arena_bg_canyon.png`

| | |
|--|--|
| **Aspect** | **16:9** · target 1920×1080 |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | `ArenaCanyon` |
| **Save to** | Art + Resources `Backgrounds/` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match mood and palette of @NightNavyWorld (canyon theme variation).

Full-bleed side-view archery duel arena background, landscape 1920x1080. Moonlit canyon arena: deep navy sky, rocky cliff silhouettes, cool moonlight, clear center fighting strip, soft vignette. Leave lower third simpler for ground/platforms. No characters, no UI, no text, no logo. Painterly stylized game background (not photoreal).

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, characters, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder
```

### ☐ D4 — Bird · `bird.png`

| | |
|--|--|
| **Aspect** | **1:1** · target 256–512² |
| **Attach before generate** | `NightNavyWorld` |
| **After keep — Set as Ingredient** | *(optional)* `BirdLock` |
| **Save to** | `Assets/Art/Sprites/bird.png` + `Assets/Resources/Sprites/bird.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow if useful. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld.

Premium mobile game flying bird obstacle sprite, single bird centered with ~15% padding. Stylized side-view bird in flight facing right, simple readable silhouette, soft cel-shade, dark wing + warm accent fitting navy night world. Transparent background. One bird only. No flock.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, flock of birds, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

---

## 5b. Pose regen fix pack (2026-07-18 QA)

> **Do not use Flow “edit/modify” on the bad poses** — full-body pose fixes are cleaner as **new Image generates**.  
> Keep Ingredients: `@NightNavyWorld` + `@AdventurerLock` or `@SoldierLock`.  
> Aspect for all four: **3:4** (1792×2400-class). Discard 1:1 fire attempts.  
> Folder for rejects: `~/Downloads/StickArcher_PackC_NEEDS_REGEN/`

### ☐ FIX-C2 — Adventurer charge · `archer_charge.png`

| | |
|--|--|
| **Aspect** | **3:4** |
| **Attach before generate** | `NightNavyWorld` + `AdventurerLock` |
| **After keep — Set as Ingredient** | *(optional)* `AdventurerCharge` |
| **Save to** | `characters/adventurer/archer_charge` (then Canva → Player1 folders) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @AdventurerLock — green tunic, scarf/cowl, brown spiked hair, brown boots, blue gem belt buckle, wooden bow with gold tips, quiver on back.

Same Adventurer as @AdventurerLock, full-body CLEAR SIDE PROFILE facing RIGHT. Pose: FULLY DRAWING the SINGLE bow — bowstring pulled all the way back to the cheek, ONE arrow properly nocked on the string, aiming horizontally to the RIGHT, tense athletic stance, exactly TWO arms (one pushes the bow, one draws the string). Feet on invisible ground line. Transparent background. ~10–15% padding. One character only. Exactly one bow. Exactly one arrow on the string.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, three-quarter selfie angle, facing left, extra arms, extra limbs, third arm, multiple bows, dual bows, two bows, broken bow, extra bow limbs, tangled bowstring, bowstring behind head, string through head, string through helmet, missing arrow, no arrow on string, floating disconnected arrow, arrow not on string, idle pose, fire release pose, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ FIX-C3 — Adventurer fire · `archer_fire.png`

| | |
|--|--|
| **Aspect** | **3:4** |
| **Attach before generate** | `NightNavyWorld` + `AdventurerLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | `characters/adventurer/archer_fire` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @AdventurerLock.

Same Adventurer as @AdventurerLock, full-body CLEAR SIDE PROFILE facing RIGHT. Pose: JUST RELEASED the arrow — this is the FIRE / FOLLOW-THROUGH pose, NOT drawing. Bowstring has snapped forward toward the bow riser, drawing hand open or forward after release, ONE arrow already leaving to the RIGHT (slightly ahead of the bow, still in flight, connected to the action). Athletic follow-through stance. Exactly TWO arms. Exactly ONE bow. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, drawing pose, charge pose, string pulled to cheek, full draw, idle standing ready, extra arms, extra limbs, multiple bows, dual bows, broken bow, extra bow limbs, tangled bowstring, bowstring behind head, string through head, missing arrow, floating random arrow with no motion, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ FIX-C6 — Soldier charge · `archer_charge.png`

| | |
|--|--|
| **Aspect** | **3:4** |
| **Attach before generate** | `NightNavyWorld` + `SoldierLock` |
| **After keep — Set as Ingredient** | *(optional)* `SoldierCharge` |
| **Save to** | `characters/soldier/archer_charge` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @SoldierLock — light-blue plate armor, gold trim, helmet with blue gem, reinforced blue-gold bow.

Same Soldier as @SoldierLock, full-body CLEAR SIDE PROFILE facing RIGHT. Pose: FULLY DRAWING the SINGLE bow — bowstring pulled all the way back, ONE arrow properly nocked on the string, aiming horizontally to the RIGHT (true charge/aim pose, not idle holding). Exactly TWO arms. Exactly ONE bow. Exactly one arrow on the string. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, green tunic adventurer, front view, facing left, idle pose, bow held low at rest, arrow held against bow without drawing, weak ready stance, extra arms, extra limbs, multiple bows, dual bows, broken bow, extra bow limbs, tangled bowstring, bowstring behind head, string through helmet, missing arrow, no arrow on string, floating disconnected arrow, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

### ☐ FIX-C7 — Soldier fire · `archer_fire.png`

| | |
|--|--|
| **Aspect** | **3:4** |
| **Attach before generate** | `NightNavyWorld` + `SoldierLock` |
| **After keep — Set as Ingredient** | — |
| **Save to** | `characters/soldier/archer_fire` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), gem blue (#6B8CFF, #8BA8FF, #4A6BE6). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under feet. No text. High clarity, cohesive set. Match lighting of @NightNavyWorld. Identical face, costume, proportions, and materials as @SoldierLock.

Same Soldier as @SoldierLock, full-body CLEAR SIDE PROFILE facing RIGHT. Pose: JUST RELEASED the arrow — FIRE / FOLLOW-THROUGH, NOT idle and NOT drawing. Bowstring forward after release, drawing hand open/forward, ONE arrow in flight to the RIGHT just leaving the bow (part of the same action, not a random floating prop). Exactly TWO arms. Exactly ONE bow. Feet on invisible ground line. Transparent background. ~10–15% padding. One character only.

Avoid: text, letters, numbers, watermark, signature, logo text, UI chrome, buttons, panels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, second character, wrong costume, front view, facing left, idle ready pose, charge draw pose, string pulled to cheek, separate floating arrow disconnected from shot, missing arrow, broken bow, extra bow limbs, tangled bowstring, bowstring behind head, string through helmet, extra arms, extra limbs, multiple bows, dual bows, cropped limbs, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, navy plate background, checkerboard background
```

**After these four pass QA:** copy into `~/Downloads/StickArcher_PackC_OK/characters/…`, then Canva BG remove with the rest of the OK set.

---

## 9. Wave E — Chrome shells (☐ GENERATE — make UI match Pack C gloss)

> **Why:** Flat 8px gradient strips look cheap next to coin/logo. These are **full-color glossy button/panel/HUD plates** (Cricket League–style *depth*, Stick Archer navy/gold materials).  
> **Moodboard (reference only):** [`designs/moodboard_cl/`](../designs/moodboard_cl/) — do **not** rip CL art.  
> **Same Flow project** as Pack C. Attach `@CoinGold` (+ `@NightNavyWorld`) for every step.  
> **Save to:** `Assets/Art/UI/Chrome/` + `Assets/Resources/UI/Chrome/` (create folders).  
> After Canva: Unity Sprite (2D and UI), set **9-slice** borders.  
> **MainMenu:** run **`Tools → Design Sync → 4 – Polish MainMenu (v12)`** (reads Art Chrome).  
> **Overlays only:** optional **Stick Archer → UI → Build Cricket League Style Prefab Kit** (does not rewrite `MainMenu.unity`).

**9-slice hint (after import):**

| Asset | Suggested border L,R,T,B |
|-------|-------------------------|
| Button shells E1–E4 (**1024×256**) | **~80, 80, 36, 36** (past end-cap flats; measure if regenerating) |
| Modal E5 | ~64, 64, 64, 64 |
| Card E6 | ~48, 48, 48, 48 |
| HUD pill E7 | ~80, 80, 32, 32 |
| Charge E8 | ~64, 64, 24, 24 |

> **Aspect rule:** button shells must be ~**4:1** (target **1024×256**). ~2.4:1 plates stretch flat inside 640×140 CTAs and look like the old gradient pills even when correctly wired.


### ☐ E1 — Primary blue button · `btn_shell_primary.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` *(required)* |
| **After keep — Set as Ingredient** | `ChromeBtnPrimary` *(required for E2–E4)* |
| **Save to** | `Assets/Art/UI/Chrome/btn_shell_primary.png` + `Assets/Resources/UI/Chrome/btn_shell_primary.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933, #FFE066, #E6B800), primary blue (#268CF2, #4DA3FF, #1F73D9). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match glossy materials and bevel language of @CoinGold and night mood of @NightNavyWorld.

Premium mobile game UI BUTTON PLATE only — wide horizontal capsule / pill (~4:1), thick rounded ends, SINGLE object centered with ~10% padding. Glossy royal-blue enamel sports CTA (#4DA3FF top → #268CF2 mid → #1F73D9 bottom), bright top rim highlight, soft underside shade, thin darker outline. Center of the pill must stay relatively clean/flat for white label text added later in Unity (no letters in the image). Same premium physical depth as Pack C gold coin — NOT a flat vector rectangle, NOT a thin 1px UI strip. Transparent background. One button shell only.

Avoid: text, letters, numbers, watermark, signature, logo text, wordmark, icons, bow, arrow, cricket bat, cricket ball, UI labels, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple buttons, stacked buttons, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, stick figure, geometric placeholder, solid grey iOS panel, purple neon hologram, navy plate background filling the frame, checkerboard background
```

### ☐ E2 — Success green button · `btn_shell_success.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeBtnPrimary` |
| **After keep — Set as Ingredient** | *(optional)* `ChromeBtnSuccess` |
| **Save to** | Art + Resources `UI/Chrome/btn_shell_success.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1A2552, #0F1A38, #0A0E1C), premium gold (#FFD933), success green (#5BD980, #33B859, #258F44). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match exact bevel, thickness, gloss, and silhouette of @ChromeBtnPrimary. Match materials of @CoinGold. Mood of @NightNavyWorld.

Same premium mobile UI BUTTON PLATE as @ChromeBtnPrimary — identical wide capsule / pill shape and depth — but emerald SUCCESS green enamel (#5BD980 → #33B859 → #258F44). Bright top rim highlight, soft underside shade, thin darker outline. Clean center for Unity label text. Transparent background. One button shell only. Do not change proportions from @ChromeBtnPrimary.

Avoid: text, letters, numbers, watermark, signature, logo text, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple buttons, blue primary color leftover, different shape than @ChromeBtnPrimary, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, navy plate background, checkerboard background
```

### ☐ E3 — Danger red button · `btn_shell_danger.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeBtnPrimary` |
| **After keep — Set as Ingredient** | *(optional)* `ChromeBtnDanger` |
| **Save to** | Art + Resources `UI/Chrome/btn_shell_danger.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29), danger red (#FF7070, #F23F3F, #D63232). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match exact bevel, thickness, gloss, and silhouette of @ChromeBtnPrimary. Match materials of @CoinGold.

Same premium mobile UI BUTTON PLATE as @ChromeBtnPrimary — identical wide capsule shape — but DANGER red enamel (#FF7070 → #F23F3F → #D63232). Bright top rim, soft underside shade, clean center for Unity label. Transparent background. One button shell only.

Avoid: text, letters, numbers, watermark, signature, logo text, icons, blood, gore, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple buttons, different shape than @ChromeBtnPrimary, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, navy plate background, checkerboard background
```

### ☐ E4 — Gold button · `btn_shell_gold.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeBtnPrimary` |
| **After keep — Set as Ingredient** | *(optional)* `ChromeBtnGold` |
| **Save to** | Art + Resources `UI/Chrome/btn_shell_gold.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: premium gold (#FFE066, #FFD933, #E6B800), deep navy night mood. Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match gold metal of @CoinGold. Match exact capsule silhouette and bevel thickness of @ChromeBtnPrimary.

Same premium mobile UI BUTTON PLATE as @ChromeBtnPrimary — identical wide capsule — but polished GOLD metallic-enamel (#FFE066 → #FFD933 → #E6B800) like the Pack C currency coin material. Bright specular, soft underside shade, clean center (no embossed emblem — solid gold shell only). Transparent background. One button shell only.

Avoid: text, letters, numbers, watermark, signature, logo text, embossed bow, embossed arrow, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple buttons, different shape than @ChromeBtnPrimary, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, navy plate background, checkerboard background
```

### ☐ E5 — Modal panel shell · `panel_shell_modal.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **1024×1024** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **After keep — Set as Ingredient** | `ChromePanelModal` *(use for E6–E8)* |
| **Save to** | Art + Resources `UI/Chrome/panel_shell_modal.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1F2438, #161B30, #0F1421), premium gold accent (#FFD933). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match material richness of @CoinGold and night mood of @NightNavyWorld.

Premium mobile game MODAL PANEL shell only — large rounded rectangle (~1:1), corner radius about 10% of side length, SINGLE object centered with ~8% padding. Deep navy fill with subtle vertical gradient (#1F2438 top → #161B30 bottom), soft inner vignette, thin gold hairline border (#FFD933 at soft opacity), slight top bevel highlight. Large calm dark center for Unity UI content (buttons/text added later). Looks like a premium sports meta card — NOT flat iOS grey, NOT a photo frame with wallpaper. Transparent outside the rounded rectangle. One panel only.

Avoid: text, letters, numbers, watermark, signature, logo text, wordmark, icons, character portraits, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple panels, buttons drawn on the panel, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, checkerboard background, purple neon
```

### ☐ E6 — Character card shell · `panel_shell_card.png`

| | |
|--|--|
| **Aspect** | **3:4** · target **768×1024** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromePanelModal` |
| **After keep — Set as Ingredient** | *(optional)* `ChromeCard` |
| **Save to** | Art + Resources `UI/Chrome/panel_shell_card.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29, #1F2438, #161B30), premium gold (#FFD933). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match panel materials of @ChromePanelModal and gloss of @CoinGold. Mood of @NightNavyWorld.

Premium mobile game CHARACTER SELECT CARD backplate — tall portrait rounded rectangle (~3:4), SINGLE object. Deep navy gloss panel with gold top accent bar, soft bevel corners, subtle bottom contact shadow. Large clear empty center (Unity will place character art). Same family as @ChromePanelModal but taller card proportions. Transparent outside. One card shell only. No character drawn.

Avoid: text, letters, numbers, watermark, signature, logo text, drawn character, archer, portrait face, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple cards, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, checkerboard background
```

### ☐ E7 — HUD info pill · `hud_shell_pill.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromePanelModal` (if made; else CoinGold only) |
| **After keep — Set as Ingredient** | `ChromeHudPill` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_pill.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#0F1421, #141A29, #1F2438), soft gold rim optional (#FFD933 low opacity). Lighting: soft key light from upper-left, gentle rim light. No text. High clarity, cohesive set. Match navy gloss of @ChromePanelModal / @NightNavyWorld and premium finish of @CoinGold.

Premium mobile gameplay HUD INFO PILL — wide stadium-banner capsule for name/score/round overlays, SINGLE object centered with ~10% padding. Semi-opaque deep navy (#0F1421), soft gloss, thin highlight rim, readable over a busy arena background. Center clean for Unity text. Transparent background. One pill only. Feels like glossy sports HUD chrome — NOT a flat semi-transparent rectangle.

Avoid: text, letters, numbers, watermark, signature, logo text, score digits, player names, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple pills, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, checkerboard background
```

### ☐ E8 — Charge meter shell · `hud_shell_charge.png`

| | |
|--|--|
| **Aspect** | **16:9** or very wide · target **1024×128** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeHudPill` (or `ChromePanelModal`) |
| **After keep — Set as Ingredient** | *(optional)* `ChromeCharge` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_charge.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy (#0A0C15, #0F1421, #1E2236), optional thin gold edge (#FFD933). Lighting: soft key light from upper-left. No text. High clarity, cohesive set. Match HUD chrome of @ChromeHudPill and materials of @CoinGold.

Premium mobile archery POWER / CHARGE METER FRAME — very wide horizontal bar with rounded ends, SINGLE object. Dark inset track in the middle, glossy navy outer bevel frame, optional subtle gold edge ticks (no numerals). Room in the track for Unity to fill power later (empty track — do not paint a full green/orange fill to the end; leave the channel dark). Transparent background. One meter shell only.

Avoid: text, letters, numbers, watermark, signature, logo text, CHARGE word, percentage, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple meters, full rainbow fill covering the whole bar, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, checkerboard background
```

---

## 10. Wave E9 — Warning button (⬜ GENERATE)

> Completes the button color set. `BtnWarning` currently reuses gold shell.

### ☐ E9 — Warning orange button · `btn_shell_warning.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeBtnPrimary` |
| **After keep — Set as Ingredient** | *(optional)* `ChromeBtnWarning` |
| **Save to** | Art + Resources `UI/Chrome/btn_shell_warning.png` |
| **9-slice** | Same as E1–E4: **~80, 80, 36, 36** |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29), warning amber/orange (#FFB84D, #F28C1A, #D97706). Lighting: soft key light from upper-left, gentle rim light, light contact shadow under the object. No text. High clarity, cohesive set. Match exact bevel, thickness, gloss, and silhouette of @ChromeBtnPrimary. Match materials of @CoinGold. Mood of @NightNavyWorld.

Same premium mobile UI BUTTON PLATE as @ChromeBtnPrimary — identical wide capsule / pill shape and depth (~4:1) — but WARNING amber-orange enamel (#FFB84D → #F28C1A → #D97706). Bright top rim highlight, soft underside shade, thin darker outline. Clean flat center for Unity label text. Transparent background. One button shell only. Do not change proportions from @ChromeBtnPrimary.

Avoid: text, letters, numbers, watermark, signature, logo text, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple buttons, gold shell leftover, different shape than @ChromeBtnPrimary, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, flat white line icon only, geometric placeholder, navy plate background, checkerboard background
```

---

## 11. Wave P — Arena platforms (⬜ GENERATE — must-have)

> After old-graphics cutover, platforms/crates are **collider-only**. Drop PNGs into Art + Resources `Platforms/`.  
> Style: stylized night stone/wood that sits on `arena_bg_*` plates — **not** Kenney pixel tiles.  
> Attach `@ArenaFortress` (or any approved arena plate) + `@NightNavyWorld` + `@CoinGold` for material lock.

### ☐ P1 — Platform top · `platform_top.png`

| | |
|--|--|
| **Aspect** | **16:9** or wide · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ArenaFortress` |
| **After keep — Set as Ingredient** | `PlatformTop` *(required for P2–P4)* |
| **Save to** | `Assets/Art/Platforms/platform_top.png` + `Assets/Resources/Platforms/platform_top.png` |
| **Import** | Sprite, Point or Bilinear, tileable left–right if possible; PPU ~64 |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night arena (#141A29, #1A2552, #2A3348), warm stone/wood (#8B7355, #6B5344, #C4A882), soft moon rim light. Lighting: soft key from upper-left, gentle rim. No text. High clarity, cohesive set. Match night mood of @NightNavyWorld and painted arena atmosphere of @ArenaFortress. Premium depth like @CoinGold — not flat pixel tiles.

Premium mobile game SIDE-VIEW PLATFORM TOP strip — single wide horizontal standing platform (~4:1), SINGLE object centered with ~8% padding. Thick stone or timber slab with flat walkable top surface, slight bevel edge, soft underside shade / contact shadow. Looks like a Stick Archer duel platform an archer can stand on — readable silhouette, not busy. Seamless-feeling left and right edges (tileable strip preferred). Transparent background outside the platform. One platform only. No character, no ladder, no railing clutter.

Avoid: text, letters, numbers, watermark, signature, logo text, Kenney pixel art, 18px pixel tiles, Minecraft blocks, grass green top strip, bright cartoon grass, characters, archers, UI chrome, buttons, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple platforms, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, checkerboard background, purple neon
```

### ☐ P2 — Center pillar · `platform_pillar.png`

| | |
|--|--|
| **Aspect** | **1:2** or tall · target **512×1024** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ArenaFortress`, `PlatformTop` |
| **After keep — Set as Ingredient** | *(optional)* `PlatformPillar` |
| **Save to** | Art + Resources `Platforms/platform_pillar.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night arena stone (#2A3348, #3D4558, #1A2030), warm mortar accents. Lighting: soft key from upper-left, gentle rim. No text. High clarity, cohesive set. Match materials and bevel language of @PlatformTop. Mood of @NightNavyWorld and @ArenaFortress. Premium finish like @CoinGold.

Premium mobile game SIDE-VIEW CENTER PILLAR / COLUMN — tall vertical rectangle (~1:2), SINGLE object centered with ~8% padding. Solid stone pillar for mid-arena cover, flat sides, subtle block seams or carved bands, soft top rim where a platform could rest, soft underside contact. Same stone family as @PlatformTop. Transparent background. One pillar only. No windows, no doors, no banners with text, no character.

Avoid: text, letters, numbers, watermark, signature, logo text, Kenney pixel tiles, castle tower with battlements clutter, flags with writing, characters, UI, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple pillars, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, checkerboard background, purple neon
```

### ☐ P3 — Crate · `crate.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **512×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `PlatformTop` |
| **After keep — Set as Ingredient** | *(optional)* `ArenaCrate` |
| **Save to** | Art + Resources `Platforms/crate.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: warm wood crate (#C4A882, #8B6914, #5C4033), iron band accents (#4A4A52), night mood. Lighting: soft key from upper-left, light contact shadow under the object. No text. High clarity, cohesive set. Match wood/stone family of @PlatformTop and gloss language of @CoinGold. Mood of @NightNavyWorld.

Premium mobile game PHYSICS PROP CRATE — single wooden crate, 3/4 or slight side view, centered with ~15% padding. Thick planks, dark iron straps, soft bevel, readable at small size. Looks kickable/destructible in a Stick Archer arena. Transparent background. One crate only. No labels, no logos, no fruit inside.

Avoid: text, letters, numbers, watermark, signature, logo text, barcode, shipping labels, Kenney pixel crate, Minecraft chest, treasure chest gold lid, characters, UI, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple crates, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, checkerboard background
```

### ☐ P4 — Ground strip · `ground_strip.png`

| | |
|--|--|
| **Aspect** | **16:9** or very wide · target **2048×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ArenaFortress`, `PlatformTop` |
| **After keep — Set as Ingredient** | *(optional)* `GroundStrip` |
| **Save to** | Art + Resources `Platforms/ground_strip.png` |
| **Note** | Code wiring TBD — `ArenaGenerator.MakeGround` is collider-only today |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: dark packed earth / stone floor (#3A342C, #2A2620, #1A1814), subtle cool night rim. Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match @PlatformTop and @ArenaFortress ground language. Mood of @NightNavyWorld.

Premium mobile game ARENA GROUND STRIP — very wide horizontal floor band (~8:1), SINGLE object. Flat dark earth or flagstone top edge with a short dirt/stone body below; soft top rim so archers can stand; left–right edges feel tileable. Quiet detail only — no grass lawn, no flowers. Transparent above the ground (sky cut out). One strip only. No characters, no props on the ground.

Avoid: text, letters, numbers, watermark, signature, logo text, bright green grass lawn, Kenney pixel dirt, Minecraft dirt block row, characters, crates drawn on the strip, UI, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple strips, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, geometric placeholder, checkerboard background
```

---

## 11b. Wave C-CARD — Archer card token (⬜ GENERATE — blocks the roster UI)

Adopted with the Cricket League card system — see
[ECONOMY.md](../phaser-game/docs/ECONOMY.md). Design boards 13/14/15/17/18/19
currently draw this as an inline SVG `<symbol>` placeholder; it needs a real sprite before any
roster or chest UI is built.

### ☐ C1 — Card frame, 3 rarities · `card_frame_common.png` · `_rare.png` · `_epic.png`

| | |
|--|--|
| **Aspect** | **3:4** · target **384×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **Save to** | Art + Resources `UI/Icons/card_frame_<rarity>.png` |
| **Use** | Roster card thumbs, chest-open reveal, shop card bundles, card-progress rows |

Generate **three** variants sharing one silhouette, differing only in frame metal and glow:

| Rarity | Frame | Glow | Design token |
|---|---|---|---|
| Common | brushed steel / pewter | none | `#9A9AA8` |
| Rare | polished blue steel | soft blue | `#4DA3FF` |
| Epic | violet-gold alloy | violet bloom | `#C77DFF` |

**Prompt (paste all, swapping the rarity words):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29), premium gold accents. Lighting: soft key from upper-left, gentle rim. No text. High clarity, cohesive set.

Premium mobile game COLLECTIBLE CARD FRAME — an empty portrait-orientation trading-card frame with rounded corners, RARE polished blue steel border with a soft blue outer glow, hollow centre left fully transparent so a character portrait can be composited behind it in Unity. Ornamental but restrained corner flourishes. Reads clearly at 40px tall in a progress row and at 200px on a roster card. Straight-on, no perspective, no tilt. Transparent background outside the frame.

Avoid: text, letters, numbers, watermark, signature, logo text, a character inside the frame, filled opaque centre, playing-card pips or suits, poker card, tarot art, perspective tilt, drop shadow baked in, busy cluttered ornament, photorealistic, photo, screenshot, blurry, low-res, jpeg artifacts, cheap clipart
```

**Note:** the card must read at **two very different sizes** — a 20px token beside a
`12 / 15` counter, and a full roster thumb. Check the small size first; ornament that
disappears at 20px is wasted.

---

## 12. Wave F — HUD avatars + arrow (⬜ GENERATE — must-have)

### ☐ F1a — Avatar YOU (Adventurer) · `avatar_p1.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **512×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `AdventurerLock` |
| **After keep — Set as Ingredient** | *(optional)* `AvatarAdventurer` |
| **Save to** | Art + Resources `UI/Icons/avatar_p1.png` |
| **Use** | Game HUD `AvatarSlot` (YOU) — bust/portrait, not full body |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29), Adventurer greens/browns matching @AdventurerLock, premium gold rim optional. Lighting: soft key from upper-left, gentle rim. No text. High clarity, cohesive set. Identical face, hair, costume, and materials as @AdventurerLock.

Premium mobile game HUD PLAYER AVATAR — circular bust portrait of the Adventurer archer from @AdventurerLock, head and shoulders only, facing slightly toward camera (friendly three-quarter OK). Clean silhouette for a round mask in Unity. Soft premium sports-meta portrait, readable at 64–96px. Transparent background outside the character (Unity supplies circular frame). One portrait only. No second character, no full body, no bow filling the whole frame (small bow tip OK if it fits the bust).

Avoid: text, letters, numbers, watermark, signature, logo text, full-body sprite, Soldier costume, wrong Adventurer colors, photorealistic real human, photo, phone mockup, screenshot, UI chrome baked in, circular plate background filling the frame, navy disc background, checkerboard background, busy cluttered scene, multiple faces, cropped through eyes, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure
```

### ☐ F1b — Avatar RIVAL (Soldier) · `avatar_p2.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **512×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `SoldierLock` |
| **After keep — Set as Ingredient** | *(optional)* `AvatarSoldier` |
| **Save to** | Art + Resources `UI/Icons/avatar_p2.png` |
| **Use** | Game HUD `AvatarSlot` (RIVAL) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy night (#141A29), Soldier armor colors matching @SoldierLock, premium gold rim optional. Lighting: soft key from upper-left, gentle rim. No text. High clarity, cohesive set. Identical face, helmet, costume, and materials as @SoldierLock.

Premium mobile game HUD PLAYER AVATAR — circular bust portrait of the Soldier archer from @SoldierLock, head and shoulders only, facing slightly toward camera. Clean silhouette for a round mask in Unity. Soft premium sports-meta portrait, readable at 64–96px. Transparent background outside the character. One portrait only. No Adventurer costume, no full body.

Avoid: text, letters, numbers, watermark, signature, logo text, full-body sprite, Adventurer green tunic, wrong Soldier colors, photorealistic real human, photo, phone mockup, screenshot, UI chrome baked in, circular plate background filling the frame, navy disc background, checkerboard background, busy cluttered scene, multiple faces, cropped through eyes, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure
```

### ☐ F2 — Arrow projectile · `arrow.png`

| | |
|--|--|
| **Aspect** | **4:1** or wide · target **512×128** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **After keep — Set as Ingredient** | `ArrowProjectile` |
| **Save to** | `Assets/Art/Sprites/arrow.png` + `Assets/Resources/Sprites/arrow.png` |
| **Note** | Code still builds shaft/tip from white quads — wire `ArrowTrail` to this sprite after drop-in |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: wood shaft (#C4A882, #8B6914), dark tip (#2A2A30), fletching (#E8E8F0 or soft team colors), night mood. Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match premium prop finish of @CoinGold. Mood of @NightNavyWorld.

Premium mobile game SIDE-VIEW ARROW PROJECTILE — single arrow pointing RIGHT, centered with ~10% padding. Clear tip, straight shaft, simple fletching at the left/tail. Readable silhouette for 2D physics projectile (not a UI icon). Transparent background. One arrow only. Horizontal orientation. No motion blur trails baked in (Unity adds trail). No bow.

Avoid: text, letters, numbers, watermark, signature, logo text, bow, quiver, multiple arrows, motion blur streaks, glowing neon arrow, Kenney pixel arrow, photo, photorealistic, real human, UI chrome, phone mockup, screenshot, busy cluttered scene, cropped tip or fletching, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, stick figure, checkerboard background, navy plate background
```

---

## 13. Wave G — Whole-app polish shells (⬜ GENERATE — recommended)

> Not all wired yet — generate so every screen/component can drop in without waiting on another Flow pass.  
> Prefer attaching `@ChromePanelModal` / `@ChromeHudPill` / `@ChromeBtnPrimary` for family match.

### ☐ G1 — HUD player panel · `hud_shell_player.png`

| | |
|--|--|
| **Aspect** | **16:9** · target **1024×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeHudPill` (or `ChromePanelModal`) |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_player.png` |
| **Use** | Top-left / top-right HUD cards (spec 05) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy (#0F1421, #141A29, #1F2438), soft gold hairline optional. Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match HUD chrome of @ChromeHudPill and materials of @CoinGold. Mood of @NightNavyWorld.

Premium mobile gameplay HUD PLAYER PANEL shell — wide rounded rectangle (~4:1) for name + health + score cluster, SINGLE object centered with ~8% padding. Semi-opaque deep navy gloss, soft bevel, thin rim, calm empty interior for Unity content. Transparent outside. One panel only. Feels like sports HUD chrome over a busy arena — NOT flat grey iOS.

Avoid: text, letters, numbers, watermark, signature, logo text, player names, health bar already filled green, score digits, icons, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple panels, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background
```

### ☐ G2 — Score circle plate · `hud_shell_score.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **512×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_score.png` |
| **Use** | Gold score badge behind round score TMP |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: premium gold (#FFE066, #FFD933, #E6B800), deep navy mood. Lighting: soft key from upper-left, light contact shadow. No text. High clarity, cohesive set. Match gold metal of @CoinGold. Mood of @NightNavyWorld.

Premium mobile gameplay SCORE BADGE PLATE — single glossy gold circle / disc, thick rim, soft bevel, clean flat center for a dark score digit added in Unity. Transparent background. One disc only. Same premium coin-like metal as @CoinGold but a plain badge (no embossed emblem required).

Avoid: text, letters, numbers, watermark, signature, logo text, score digits painted in, embossed bow, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple discs, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background, navy plate filling the frame
```

### ☐ G3 — Round banner plate · `hud_shell_round.png`

| | |
|--|--|
| **Aspect** | **16:9** · target **1024×512** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromePanelModal` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_round.png` |
| **Use** | Round transition overlay (spec 07) — optional backplate behind "ROUND N" |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights, readable at small phone sizes. Color world: deep navy (#141A29, #1F2438), gold accent hairline (#FFD933). Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match @ChromePanelModal and @CoinGold. Mood of @NightNavyWorld.

Premium mobile game ROUND ANNOUNCEMENT BANNER plate — wide theatrical sports banner / ribbon plate (~2:1), SINGLE object. Deep navy gloss with gold edge accents, calm empty center for large Unity "ROUND" text. Transparent outside. One banner only. Dramatic but not busy — no fireworks, no characters.

Avoid: text, letters, numbers, watermark, signature, logo text, ROUND word painted in, score, characters, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple banners, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background, purple neon
```

### ☐ G4 — Bowstring / charge glow · `fx_bow_glow.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **256×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **Save to** | `Assets/Art/Particles/fx_bow_glow.png` + `Assets/Resources/Particles/fx_bow_glow.png` |
| **Use** | Soft additive glow while charging |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish. Soft VFX texture for Unity particles / sprite glow. Color world: warm gold-white core (#FFE066, #FFF5CC) fading to transparent soft amber. No text. High clarity.

Soft circular ENERGY GLOW / bowstring charge bloom — single soft radial glow, bright center, smooth falloff to fully transparent edges. No hard ring outline. Suitable as additive particle sprite. Transparent background. One glow only.

Avoid: text, letters, numbers, watermark, signature, logo text, hard black outline, square frame, UI chrome, character, bow silhouette, photo, photorealistic, busy cluttered scene, multiple glows, jpeg artifacts, checkerboard background, solid opaque disc
```

### ☐ G5 — Hit marker ring · `hit_marker.png`

| | |
|--|--|
| **Aspect** | **1:1** · target **256×256** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold` |
| **Save to** | Art + Resources `UI/Icons/hit_marker.png` |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish. Clean stylized game art, readable at small sizes. Color world: crisp white / soft gold impact (#FFFFFF, #FFE066) on transparent. No text. Match premium clarity of @CoinGold.

Premium mobile HIT FEEDBACK RING — single thin circular impact ring with soft outer glow, optional tiny tick marks, center hollow/transparent for overlay on hit point. Transparent background. One ring only. Feels like sports hit confirm — not a target reticle with crosshair clutter.

Avoid: text, letters, numbers, watermark, signature, logo text, crosshair, X mark, blood, gore, skull, UI panels, phone mockup, photo, photorealistic, busy cluttered scene, multiple rings, solid filled circle, checkerboard background, jpeg artifacts
```

### ☐ G6 — Wind badge shell · `hud_shell_wind.png`

| | |
|--|--|
| **Aspect** | **16:9** · target **512×128** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeHudPill` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_wind.png` |
| **Use** | Distinct shell for wind badge (arrow icon stays separate) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights. Color world: deep navy (#0F1421, #1A2552), soft cyan/sky accent rim optional (#6B8CFF low opacity). Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match family of @ChromeHudPill; materials of @CoinGold. Mood of @NightNavyWorld.

Premium mobile HUD WIND BADGE shell — compact wide pill (~4:1), SINGLE object. Semi-opaque navy gloss with a slightly airier / cooler rim than the generic HUD pill so it reads as wind. Clean center for Unity wind arrow + value. Transparent background. One pill only. Do not draw the wind arrow inside (Unity uses Icons/wind_arrow).

Avoid: text, letters, numbers, watermark, signature, logo text, WIND word, arrow glyph drawn in, weather icons, cloud drawings, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple pills, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background
```

### ☐ G7 — Daily reward card frame · `panel_shell_reward.png`

| | |
|--|--|
| **Aspect** | **3:4** · target **512×682** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromePanelModal` |
| **Save to** | Art + Resources `UI/Chrome/panel_shell_reward.png` |
| **Use** | Login / daily reward cards (not the full modal shell) |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights. Color world: deep navy (#1F2438, #161B30), gold accent top bar (#FFD933). Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match @ChromePanelModal family but smaller reward-card proportions. Materials of @CoinGold. Mood of @NightNavyWorld.

Premium mobile DAILY REWARD CARD frame — tall rounded rectangle (~3:4), SINGLE object. Deep navy gloss panel with gold top accent, soft bevel, large empty center for chest/coin art + claim button in Unity. Transparent outside. One card only. No chest drawn, no coin drawn, no CLAIM text.

Avoid: text, letters, numbers, watermark, signature, logo text, CLAIM, chest illustration, coin illustration, characters, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple cards, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background
```

### ☐ G8 — Profile badge plate · `hud_shell_profile.png`

| | |
|--|--|
| **Aspect** | **16:9** · target **512×128** |
| **Attach before generate** | `NightNavyWorld`, `CoinGold`, `ChromeHudPill` |
| **Save to** | Art + Resources `UI/Chrome/hud_shell_profile.png` |
| **Use** | Main-menu ProfileBadge / currency chip backplate |

**Prompt (paste all):**
```
Art style lock for Stick Archer mobile game:
Premium free-to-play sports-game polish (glossy Miniclip-style mobile meta — original archery theme, not a cricket copy). Clean stylized game art, soft cel-shade + subtle specular highlights. Color world: deep navy (#0F1421, #1F2438), soft gold rim (#FFD933 low opacity). Lighting: soft key from upper-left. No text. High clarity, cohesive set. Match @ChromeHudPill; materials of @CoinGold. Mood of @NightNavyWorld.

Premium mobile PROFILE / CURRENCY CHIP plate — compact wide pill (~4:1), SINGLE object. Semi-opaque navy gloss sports meta chip for level star + coin row. Clean center for Unity icons/text. Transparent background. One chip only. No star or coin drawn inside.

Avoid: text, letters, numbers, watermark, signature, logo text, star glyph, coin glyph, player name, cricket props, phone mockup, screenshot, photo, photorealistic, real human, busy cluttered scene, multiple chips, cropped edges, blurry, low-res, jpeg artifacts, ugly noise, cheap clipart, geometric placeholder, checkerboard background
```

---

## 7. After Flow — drop-in

1. Rename exactly as listed.
2. Canva BG remove for JPEG / plate-backed icons, characters, **and Wave E shells**.
3. Copy to Art **and** Resources paths.
4. Unity: Sprite (2D and UI), Alpha Is Transparency, no mips, Full Rect.  
   - Wave E: set **9-slice** borders (table in §9).
5. Tick Master status rows as you finish.
6. **Wave E wiring (pick the surface you care about):**
   - **Live MainMenu:** Art Chrome installed → **`Tools → Design Sync → 4 – Polish MainMenu (v12)`**. Prefab kit rebuild alone will **not** change the launch scene.
   - **Play Mode fallback / overlays:** Resources Chrome + `CLChromePolish` (automatic on `MainMenuController.Start` and screen presenters).
   - **Overlay prefabs:** optional **Stick Archer → UI → Build Cricket League Style Prefab Kit**.
7. **Wave P:** copy to Art + Resources `Platforms/`; P1–P3 auto-attach via `ArenaGenerator` if named correctly. P4 needs a small `MakeGround` sprite wire.
8. **Wave F:** avatars → enable HUD `AvatarSlot` (spec 05); arrow → wire `ArrowTrail` / arrow prefab to `Sprites/arrow`.
9. **Wave G:** drop into Chrome/Icons/Particles; wire in prefab kit / presenters as you polish each screen.

Working folders: `designs/generated_pack_c/` · `designs/generated_wave_e/` · `designs/generated_wave_fgp/` (optional downloads).

---

## 8. Progress log

| Date | Done | Notes |
|------|------|-------|
| 2026-07-12 | ✅ Wave A | menu_bg, coin, gem, chests |
| 2026-07-18 | ✅ most Pack C | OK folder in Downloads; pose fixes |
| 2026-07-19 | ✅ Pack C Canva install | icons, chars, arenas, results BGs, app_icon → Art/Resources |
| 2026-07-19 | ☐ Wave E start | Chrome shells E1–E8 — paste-ready §9; moodboard in `designs/moodboard_cl/` |
| 2026-07-25 | ✅ E1–E4 4:1 fix | btn_shell_* rebuilt 1024×256; 9-slice 80/36; MainMenu v12 rebake; install notes clarify scene vs kit |
| 2026-07-28 | ✅ Cutover | Deleted Kenney / WhiteSquare / gradient fallbacks |
| 2026-07-28 | ☐ Wave F/G/P prompts | Paste-ready §10–§13 (E9, P1–P4, F1–F2, G1–G8) — generate next |
| 2026-07-29 | ✅ Wave F/G/P install | `Stick Archer (4).zip` → Art+Resources; P/F/E9 wired; G* accessors ready |
| — | ☐ Play Mode QA | confirm glossy bevels on Play Online / VS Computer at 640×140 |

## Bow layer (2026-12-01) — Google Flow, mdsahal.info account, Nano Banana 2.1, 3:4

Relaxed bow (`phaser-game/public/assets/gear/bow_relaxed.png`; source `designs/generated_bowless/bows/training_src.jpg`):
"Game asset: a single relaxed wooden recurve archery bow, no arrow, shown in perfect side view standing vertically, the bow's belly curving to the right, slim leather-wrapped grip in the exact middle, carved wood with small gold trim, thin straight bowstring between the two tips. Polished mobile game cel-shaded style with dark outline, fantasy archer game. Centered on a flat solid pure magenta (#ff00ff) background, nothing else, no shadow, no text."
Keyed with ImageMagick; the painted string is removed by a morphological open (the game draws the string in code). One image is tinted per bow until each bow gets its own art.

The four other bows used the same framing with a per-bow description (Oak: pale oak, leather grip, iron fittings. Falcon: silver-steel and blue lacquer, feather patterns, feather tufts. Storm: violet and midnight blue, lightning veins, energy crystal. Dragonbone: ivory dragon bone, gold plating, dragon-head tips, ember runes, red gem). Dragonbone came out facing the other way and is flipped. All five live at `public/assets/gear/bow_<id>.png`, 538 px tall, with grip and string-nock offsets in `BOW_ART` (`src/game/geometry.ts`). Sources and keyed PNGs: `designs/generated_bowless/bows/`.

## Soldier bow-less poses (2026-12-01) — Flow, reference `soldier_idle.png`
Idle: "Same character, same armour, same art style and same size and feet position as the attached image, standing in a relaxed idle pose in 3/4 side view facing right, but WITHOUT any bow and without any bowstring: both hands hang relaxed in front of the hips as loosely closed fists… Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only."
Charge, fire and ragdoll were edits of that image ("Same character… NEW POSE: …"): charge = front arm straight forward in a fist, back hand curled by the cheek; fire = back arm snapped open and thrown back; ragdoll = knocked out, falling backward, limp, eyes closed. Fitted with `scripts/fit-sprite.sh`; sources in `designs/generated_bowless/soldier/`. Bow anchors in `BOW_ANCHORS_BY_ART.soldier`.

## Arrows (2026-12-01) — Flow, 3:4, drawn vertical then rotated 90° clockwise
"Game asset: a single <NAME> ARROW, <materials/fletching per arrow>, no bow, shown perfectly straight and perfectly vertical with the arrowhead pointing UP, full length visible, centered, a long thin object filling most of the image height. Polished mobile game cel-shaded style with dark outline, fantasy archer game. Flat solid pure magenta (#ff00ff) background, nothing else, no shadow, no text."
Wooden: stone-flint head, white feathers. Iron: dark iron shaft, leather wrap, grey feathers. Steel: blue-silver steel, blue and white feathers. Obsidian: black volcanic glass, purple glow, purple feathers. Starfire: golden, flame inside the shaft, star head, red-orange feathers. Keyed and rotated with ImageMagick; installed as `public/assets/gear/arrow_<id>.png` (480 px wide); sources in `designs/generated_bowless/arrows/`. The flying arrow uses the shooter's equipped arrow (`arrowSprite` in `src/ui/gear.ts`).

## Ranger bow-less poses (2026-12-01) — Flow, refs: male forest ranger portrait + bow-less soldier idle (pose/size reference)
Idle: "Full-body game character sprite. Draw the hooded forest ranger from the FIRST image (…) in the EXACT same pose, camera angle (3/4 side view facing right), body proportions, size, line weight and cel-shaded style as the armoured soldier in the SECOND image: standing relaxed, both hands hanging as loose fists in front of the hips as if holding a bow that is not there, NO bow, no bowstring. Forest-green tunic and hooded cloak, brown leather belt, bracers and boots. Plain flat solid magenta (#ff00ff) background…" Charge/fire/ragdoll: same edit prompts as Soldier. Fire reads almost like charge. Sources `designs/generated_bowless/ranger/`; anchors `BOW_ANCHORS_BY_ART.ranger`.

## Hunter bow-less poses (2026-12-01) — Flow, refs: hunter portrait + bow-less soldier idle
Same prompt shape as Ranger, costume text: "bearded rugged hunter (dark messy hair, full dark beard, brown fur collar, orange-brown leather jacket with crossed leather straps and metal buckles, leather quiver…) … brown leather trousers, fur-trimmed boots, bracers". Poses edited from the idle with the Soldier edit prompts (the Chrome screenshot tool froze mid-way, so the later steps were driven by element refs and checked from the downloaded files). Sources `designs/generated_bowless/hunter/`; anchors `BOW_ANCHORS_BY_ART.hunter`.

## Knight bow-less poses (2026-12-01) — Flow, refs: knight portrait + bow-less soldier idle
Costume text: "ornate golden plate armour with white-silver filigree, golden helmet with open visor and a tall white plume, short blond beard, red cape, red gem on the chest, brown leather strap across the chest … golden greaves and boots, dark navy undersuit", plus "no bow, no bowstring, no sword, no shield". Poses edited from the idle with the Soldier edit prompts; the fire pose came out properly open-handed. Fitted at 440 px (the plume adds height). Sources `designs/generated_bowless/knight/`; anchors `BOW_ANCHORS_BY_ART.knight`.

## Shadow bow-less poses (2026-12-01) — Flow, refs: shadow portrait + bow-less soldier idle
Costume text: "deep purple hood, black face mask and scarf, glowing violet eyes, dark charcoal leather armour with silver trim and studs, crossed black straps, wisps of purple smoke … dark purple trousers, black boots, silver-trimmed bracers, small quiver", "no bow, no bowstring, no dagger". The first ragdoll came out with extra arms, so it was regenerated with "exactly two arms and two legs". The purple smoke wisps leave a faint pink edge after the magenta key. Sources `designs/generated_bowless/shadow/`; anchors `BOW_ANCHORS_BY_ART.shadow`.

---

## Roster phase A (2026-12-15) — generated in Flow, installed

Plan: `docs/superpowers/plans/2026-12-15-roster-gear-tours-assets.md` (sections 3 to 5, 7). Everything is generated by the agent in the
**Stick Archer** Flow project (the same project as the earlier waves), account **mdsahal.info@gmail.com**, model **Nano Banana 2.1**,
**one new image per generation**, references attached every time. A bad image is **regenerated, never edited** with Flow's edit tool.
Names are our own, never Cricket League's; no Cricket League screenshot is used as a reference or as art. All archers are male and original.

### Common rules (prefix every prompt)

- Style words, repeated in every prompt: "Polished mobile game cel-shaded style with dark outline, fantasy archer game."
- Transparent assets (sprites, gear) are drawn on "a flat solid pure magenta (#ff00ff) background, nothing else, no shadow, no text", keyed
  with ImageMagick and fitted with `phaser-game/scripts/fit-sprite.sh` as in the 2026-12-01 waves. Purple smoke or glow leaves a pink edge; avoid it
  in the prompt for new archers.
- Output sizes: backgrounds 1920x1080 JPG, portraits 512x512 JPG, sprites 360x480 PNG, bows 58x538 PNG, arrows 480x56 PNG.
- Sources (raw Flow downloads and keyed PNGs) go to `designs/generated_roster_a/<kind>/<id>_*`, like `designs/generated_bowless/`.

### Batch 1a — four arena backgrounds (16:9, reference `arena_canyon.jpg` and `arena_forest.jpg`)

Template: "Game background: a wide empty duel arena for a 2D archery game, <SCENE>. Same painterly look, lighting quality, depth and level of detail
as the attached images. The lower third is a wide, flat, open stretch of ground with nothing on it so two archers can stand on it, the centre of
the picture is calm and uncluttered, no characters, no creatures, no bows, no UI, no text, no logo, no watermark. Polished mobile game painted
style, fantasy archer game, 16:9."

| File | Tour | `<SCENE>` |
|---|---|---|
| `arena_frozen.jpg` | 5 | "a frozen mountain pass at dusk: snow-covered flat ground with ice patches, tall blue-white glacier walls on both sides, a pale violet and teal sky with a low sun, drifting snow, a distant ruined watchtower, cold blue palette with small warm glints" |
| `arena_ruins.jpg` | 6 | "ancient desert ruins in late afternoon: sand-coloured flat flagstone ground half buried in sand, broken sandstone columns and a crumbling arch on both sides, huge carved stone statue in the distance, hazy orange sky, drifting dust, warm ochre palette" |
| `arena_volcano.jpg` | 7 | "a volcano rim at night: flat dark basalt ground with glowing orange cracks, black rock walls on both sides, rivers of lava glowing far below, a smoking crater and an ember-filled red-orange sky, hot red-black palette" |
| `arena_sky.jpg` | 8 | "a floating citadel in the sky: flat white-marble platform with gold inlay, tall pale pillars and an arch on both sides, a glowing golden citadel and floating islands in the distance, a sea of clouds below, bright blue sky with a golden sunset, bright white-blue-gold palette" |

### Batch 1b — two bows, three arrows (3:4, reference an existing gear source)

Bows: reference `designs/generated_bowless/bows/oak_src.jpg`. Template (the 2026-12-01 relaxed-bow prompt with a new description):
"Game asset: a single relaxed <DESCRIPTION> recurve archery bow, no arrow, shown in perfect side view standing vertically, the bow's belly curving to
the right, slim grip in the exact middle, thin straight bowstring between the two tips. Polished mobile game cel-shaded style with dark outline,
fantasy archer game. Centered on a flat solid pure magenta (#ff00ff) background, nothing else, no shadow, no text." The painted string is removed
by the morphological open, as before.

| File | Description |
|---|---|
| `bow_ashwood.png` (common) | "plain pale grey-brown ash wood bow, simple rope-wrapped grip, no decoration, a few knots in the wood, small iron nock caps" |
| `bow_gale.png` (epic) | "white and teal lacquered bow with swirling wind-cloud patterns carved into the limbs, small feathered tips, a faint cyan glow in the grooves, silver grip wrap" |

Arrows: reference `designs/generated_bowless/arrows/iron_src.jpg` (vertical, head up). Template (the 2026-12-01 arrow prompt):
"Game asset: a single <NAME> ARROW, <DESCRIPTION>, no bow, shown perfectly straight and perfectly vertical with the arrowhead pointing UP, full
length visible, centered, a long thin object filling most of the image height. Polished mobile game cel-shaded style with dark outline, fantasy
archer game. Flat solid pure magenta (#ff00ff) background, nothing else, no shadow, no text." Rotated 90 degrees clockwise after keying.

| File | Name | Description |
|---|---|---|
| `arrow_flint.png` (common) | FLINT | "chipped grey flint arrowhead, plain brown wooden shaft with twine binding, brown and grey feathers" |
| `arrow_bronze.png` (rare) | BRONZE | "polished bronze leaf-shaped arrowhead and bronze ferrule, reddish-brown shaft, copper-orange feathers" |
| `arrow_thunder.png` (epic) | THUNDER | "jagged lightning-bolt arrowhead in glowing yellow-white, blue-white shaft with a crackling electric line, electric-blue and yellow feathers" |

### Batch 2 and 3 — archers (13)

Each archer is made in this order, one image per generation:

1. **Portrait** (1:1, `portraits/<id>.jpg`). References: `ranger.jpg` (framing and style) plus one portrait of the same rarity (Common: `soldier.jpg`,
   Rare: `knight.jpg`, Epic: `shadow.jpg`, Legendary: `phoenix.jpg`).
   "Bust portrait of a game character, <COSTUME>. Head and shoulders, 3/4 view facing slightly right, friendly confident expression, same framing,
   size, line weight and cel-shaded style as the attached images. Background: a soft radial gradient in <RARITY COLOUR> with no objects and no text.
   Polished mobile game cel-shaded style with dark outline, fantasy archer game, square."
   Rarity colours (match `RARITY_STYLE`): Common soft steel grey-blue (#9aa3b8), Rare bright blue (#3d8bff), Epic vivid violet (#a64dff),
   Legendary bright amber orange (#ffa31a).
2. **Idle** (3:4, `chars/<id>_idle.png`). References: the archer's approved portrait (identity and costume) plus `soldier_idle.png` (pose, size, feet position).
   "Full-body game character sprite. Draw the character from the FIRST image (<COSTUME>) in the EXACT same pose, camera angle (3/4 side view facing
   right), body proportions, size, line weight and cel-shaded style as the armoured soldier in the SECOND image: standing relaxed, both hands hanging
   as loose fists in front of the hips as if holding a bow that is not there, NO bow, no bowstring, no weapon, exactly two arms and two legs. Plain flat
   solid magenta (#ff00ff) background, no shadow, no text, one character only."
3. **Charge, fire, ragdoll** (3:4). Each is a **new generation** (not an edit). References: the archer's approved portrait and the archer's approved
   idle, plus the matching pose of the soldier (`soldier_charge.png`, `soldier_fire.png`, `soldier_ragdoll.png`) as the pose and size guide.
   "Same character as the first two images (same costume, face, colours, proportions, size and art style), full-body game sprite in 3/4 side view
   facing right, NEW POSE as in the third image: <POSE>. No bow, no bowstring, no weapon, exactly two arms and two legs. Plain flat solid magenta
   (#ff00ff) background, no shadow, no text, one character only."
   - charge: "front arm stretched straight forward in a fist, back hand curled in a fist next to the cheek, as if drawing a bow that is not there"
   - fire: "back arm snapped fully open and thrown back, hand open, front arm straight forward, just after releasing a bow that is not there"
   - ragdoll: "knocked out and falling backward, body limp, arms and legs loose, eyes closed"

   This differs from 2026-12-01 only in that the three poses are generated, not edited (the owner's rule for this wave). Bow anchors for each new
   archer are measured after approval and added to `BOW_ANCHORS_BY_ART`.

`<COSTUME>` (all male, original; no bow, no weapon in hand):

| id | Rarity | Costume |
|---|---|---|
| scout | common | "young lean scout with short messy brown hair, khaki tan leather vest over a cream shirt, red neckerchief, small leather satchel on the hip, brown bracers, trousers and boots" |
| woodsman | common | "stocky woodsman with a short brown beard, brown wool cap, red and black checked flannel shirt with rolled sleeves and suspenders, canvas trousers, heavy boots" |
| trapper | common | "weathered trapper with a raccoon-tail fur cap, olive-brown wool coat with a toggle fastening, a rolled blanket pack on the back, grey scarf, leather mittens, dark trousers, boots" |
| sailor | common | "tanned sailor with a blue bandana, navy and white striped shirt with bare forearms, rope belt, rolled canvas trousers, bare ankles and worn boots, a small gold hoop earring" |
| nomad | common | "desert nomad with a sand-coloured turban and a cloth face wrap pulled down to the neck, long ochre tunic, red sash, light leather bracers, loose cream trousers, wrapped boots" |
| militia | common | "town militiaman with a round steel kettle helmet, padded faded-brown gambeson with a red armband, short stubble, leather belt, grey trousers, sturdy boots" |
| falconer | rare | "falconer with short dark hair and a brown hawk feather tucked in it, brown leather jerkin, a feather-trimmed grey-teal shoulder mantle, one thick leather falconry glove on the left forearm, brown trousers and boots" |
| duelist | rare | "dashing duelist with a thin moustache, black wide-brim hat with a long red feather, crimson doublet with black trim, white ruffled collar, black sash, tall black boots" |
| mercenary | rare | "scarred sellsword with a shaved head and an eyepatch, dark-grey leather and mail shirt, one black steel pauldron, red scarf, studded bracers, worn dark boots" |
| samurai | epic | "samurai with a topknot under a gold-crested kabuto helmet, thin moustache, lacquered crimson and black lamellar armour with gold lacing, a black waist sash, armoured sleeves, greaves and sandals" |
| warlock | epic | "gaunt pale warlock with short goat beard and glowing green eyes, ragged black and dark-crimson robes with glowing green runes, bone-white shoulder trim, a hanging amulet, dark boots (green glow only, no purple smoke)" |
| assassin | epic | "sleek assassin with short silver hair and sharp features, charcoal tunic with gold trim, a single black leather shoulder cape, crossed black straps, fingerless gloves, slim dark trousers, soft boots" |
| dragoon | legendary | "dragoon in deep teal dragon-scale armour with gold edging, a helmet shaped like a dragon head with an open face and a small horn crest, short dark beard, a flowing orange cape, gold bracers and greaves" |

### What was actually done (2026-12-15, overnight run; the owner asked for the whole task in one go, so no per-batch review happened)

- Account **mdsahal.info@gmail.com**, project **Stick Archer**, Nano Banana 2.1, one image per generation (x1), 0 credits shown. All art is original; no Cricket League screenshot or art was used.
- **Backgrounds (4):** one generation each, accepted first time, resized to 1920x1080 JPG (`arena_frozen|ruins|volcano|sky.jpg`). Reference: `arena_canyon.jpg`.
- **Gear (5):** one generation each, accepted first time. The bows needed the string painted out (`scripts/key-magenta.py` with open 5, then a column cut at the tips to drop the stubs of the string): `bow_ashwood.png` 53x538, `bow_gale.png` 89x538 (other bows are 58 to 175 wide). Arrows keyed, rotated 90 degrees clockwise, 480 wide. `BOW_ART` grip/tip measured from the final art.
- **Portraits (13):** one generation each, all accepted. Only ONE reference was attached (`ranger.jpg`, or `knight.jpg` for the Rares, `shadow.jpg` for the Epics, `phoenix.jpg` for the Legendary), not two: the picker moved when a second reference was attached and the rarity colour is in the prompt anyway.
- **Idle (13):** references the archer's portrait plus the bow-less `soldier_idle` source. All accepted first time.
- **Charge, fire, ragdoll (39):** references the archer's own **idle** plus the matching bow-less soldier pose (not the portrait; the idle already carries the face and costume). All accepted. One failed twice with Flow's "third-party content" message (falconer charge, same prompt that passed for the others); it was regenerated with the reworded prompt "Redraw the cartoon game character from the first image in the body pose of the second image ... Empty hands, nothing held". Nothing was edited with Flow's edit tool.
- **Fitting:** `scripts/key-magenta.py` (soft key plus matte removal, no pink fringe), then `scripts/fit-sprite.sh` at 416 px (436 for the tall headwear of falconer, duelist, samurai and dragoon, like the knight's plume). Ragdolls are 400 px tall, centred at x=180 with the bottom at y=430. Poses wider than the 360 px frame (falconer, duelist, samurai, dragoon, mercenary fire; warlock charge and fire) were nudged sideways, and the falconer fire was scaled down 2%, so nothing is cut at the frame edge.
- **Bow anchors:** `BOW_ANCHORS_BY_ART` for the 13 archers is measured from the final sprites: grip = front fist (right edge minus 16 px, fist height), idle grip = right edge minus 17 px, draw = cheek height 20 px above the front fist. This rule reproduces the existing six within a few pixels; it was not tuned by eye on the 13 new ones, so a pixel check on the phone is worthwhile.
- Sources (compressed to JPG 80) are in `designs/generated_roster_a/` (`archers/<id>_{portrait,idle,charge,fire,ragdoll}_src.jpg`, `gear/`, `bg/`) with contact sheets.

### Generation log

| Date | Asset | References | Result |
|---|---|---|---|
| 2026-12-15 | arena_frozen, arena_ruins, arena_volcano, arena_sky | arena_canyon.jpg | accepted, 1 each |
| 2026-12-15 | bow_ashwood, bow_gale | designs/generated_bowless/bows/oak_src.jpg | accepted, 1 each |
| 2026-12-15 | arrow_flint, arrow_bronze, arrow_thunder | designs/generated_bowless/arrows/iron_src.jpg | accepted, 1 each |
| 2026-12-15 | 13 portraits | ranger / knight / shadow / phoenix portrait by rarity | accepted, 1 each |
| 2026-12-15 | 13 idles | own portrait + soldier idle | accepted, 1 each |
| 2026-12-15 | 39 charge/fire/ragdoll | own idle + soldier pose | accepted; falconer charge failed twice (content filter), reworded once |

## Duck crouch poses (2026-12-19) — Flow, installed

For the duck prototype (DECISIONS "Duck prototype"). Account **mdsahal.info@gmail.com** (`/u/0` in Chrome now), project **Stick Archer**,
Nano Banana 2.1, 3:4, x1, one new image per generation, 0 credits. Nothing edited with Flow's edit tool.

1. **Pose guide, Soldier** (reference `soldier_idle_ref.jpg`, the bow-less Soldier idle): "Same character as the attached image (same armour,
   face, colours, proportions, line weight and cel-shaded art style), full-body game sprite in 3/4 side view facing right, NEW POSE: ducking low to
   dodge an arrow - crouched down on deeply bent knees with the back knee almost touching the ground, back hunched forward, head tucked down low
   between the shoulders, front arm held forward at chest height as a loose fist as if holding a bow upright that is not there, the other hand
   resting on the front knee. The whole crouched figure is only about 60% as tall as when standing. No bow, no bowstring, no weapon, exactly two arms
   and two legs. Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with
   dark outline, fantasy archer game." Accepted first time; renamed `soldier_duck_src` in Flow.
2. **The other 19** (references: the archer's bow-less idle — `<id>_idle_src.jpg` for the 13 roster-A archers, and `<id>_bowless_idle.jpg`
   uploaded for adventurer, hunter, knight, phoenix, ranger, shadow — plus `soldier_duck_src`): "Same character as the FIRST image (same costume,
   face, hair, colours, proportions, line weight and cel-shaded art style), full-body game sprite in 3/4 side view facing right, in the EXACT same
   crouching pose, size and framing as the armoured soldier in the SECOND image: ducking low on deeply bent knees with the back knee almost touching
   the ground, back hunched forward, head tucked down, front arm held forward at chest height as a loose fist as if holding a bow upright that is not
   there, the other hand resting on the front knee. No bow, no bowstring, nothing in the hands, no weapon, exactly two arms and two legs. Plain flat
   solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with dark outline, fantasy
   archer game." All accepted; the Mercenary failed once in Flow ("failed to generate", not charged) and passed on the second try. Four extra images
   in the Flow project from this run were made with only the Soldier reference (a picker step failed) and are not used.
3. **Fitting:** `scripts/key-magenta.py`, then `scripts/fit-sprite.sh` at 280 px (293 for the tall headwear of knight, falconer, duelist, samurai,
   dragoon), i.e. 67% of the standing 416/436 px — `DUCK.crouch` is 0.67 to match. Grips measured with `scripts/measure-duck-grip.py`
   (front-most opaque column between chest and knee, 16 px in) into `DUCK_ANCHORS`; checked on a contact sheet with the grip marked.
   Sources (JPG 80) in `designs/generated_duck/` with `contact_duck_src.jpg`.


## Aim poses and body parts (2026-12-21) — Flow, shelved

Four painted aim frames for the Adventurer were generated and installed, then **removed** (cross-fading frames read as pictures changing, not one body moving). Then a rig from parts: (1) cut from the flat sprite (`scripts/cut-parts.py`, removed) left holes; (2) a Flow "puppet parts sheet" (`public/assets/rig_src/adventurer/parts_sheet.png`, split by `scripts/extract-parts.py` into `public/assets/rig/adventurer/*.png`) worked but was flatter than the stills because the references were the low-resolution 360x480 sprites. Handoffs: `docs/superpowers/plans/2026-12-21-aim-body-swing-flow-handoff.md`, `…-archer-body-rig-parts-flow-handoff.md`, `…-handoff-v2.md` (uses the 896x1200 originals in `designs/generated_bowless/adventurer/`; not run). The shipped look is the premium stills tipping with their platform (DECISIONS "The archer and platform tip with the aim").
