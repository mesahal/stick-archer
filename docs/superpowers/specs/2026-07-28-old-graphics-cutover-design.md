# Design: Old-graphics cutover (new assets only)

**Date:** 2026-07-28  
**Status:** Implemented (code + deletes 2026-07-28)

## Rule
Only Pack C / Wave generated art is loaded. Missing slots stay empty (`null` sprite / no `SpriteRenderer` art). No Kenney tiles, layered Kenney BGs, `_WhiteSquare` world fills, or `Gradients/btn_*` chrome fallbacks.

## Arena
- Background: `arena_bg_*` only; else camera clear color.
- Platforms / pillars / crates: colliders (+ rigidbodies where needed), **no sprites** until new platform art is provided under `Assets/Art/Platforms/` (+ Resources sync).

## UI
- Buttons / charge / modal / card: Chrome shells only.
- Shapes + icons + menu/result BGs that exist stay.
- HUD HP gradients (`hp_full` / `hp_low`) kept (no chrome replacement yet).

## Deletes
Platforms folders, `_WhiteSquare`, Kenney BG layers, superseded Gradients (`btn_*`, `charge_meter`, `panel_*`, `bg_sky_menu`, `title_gold`).
