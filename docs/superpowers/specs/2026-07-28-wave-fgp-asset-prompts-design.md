# Design: Wave F / G / P asset prompts (gap-fill + polish)

**Date:** 2026-07-28  
**Status:** Approved (user chose approach C, then approved asset list)  
**Deliverable:** Paste-ready Google Flow prompts in [`Documentation/ART_ASSET_PROMPTS.md`](../../../Documentation/ART_ASSET_PROMPTS.md) §10–§12.

## Goal
Cover the whole app after the old-graphics cutover: every empty gameplay/UI slot plus recommended polish so meta + arena feel finished. Do **not** regenerate Waves A–E (already ✅).

## Waves

| Wave | Focus | IDs |
|------|--------|-----|
| **E9** | Missing chrome color | Warning button shell |
| **P** | Arena solids | platform_top, pillar, crate, ground_strip |
| **F** | Gameplay heroes | avatar_p1/p2, arrow projectile |
| **G** | UI polish | HUD panel, score circle, round banner, bow glow, hit ring, wind shell, reward card, profile plate |

## Rules
- Same Flow project / style lock as Pack C.
- Ingredients: `NightNavyWorld`, `CoinGold`; arena locks for platforms; char locks for avatars.
- Missing art stays empty in code until drop-in; wiring is a separate follow-up (especially P4 ground, F2 arrow, G*).

## Out of scope
Regenerating menu_bg, icons, characters×8, arena_bg×4, bird, E1–E8, VFX fx_*, shapes, hp gradients.
