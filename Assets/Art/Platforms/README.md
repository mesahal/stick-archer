# Platform art

Installed 2026-07-29 (Wave F/G/P). Mirror under `Assets/Resources/Platforms/`.

| Resource path | File | Used for |
|---------------|------|----------|
| `platform_top` | `platform_top.png` | Standing platforms |
| `platform_pillar` | `platform_pillar.png` | Mid-arena pillar |
| `crate` | `crate.png` | Physics crates |
| `ground_strip` | `ground_strip.png` | **Unused** — the ground is collider-only since 2026-08-05; the strip clashed with the painted `arena_bg_*` floors |

Loaded via `Resources.Load<Sprite>("Platforms/<name>")` in `ArenaGenerator`.
