# Wave F/G/P install — 2026-07-29

Source: `~/Downloads/Stick Archer (4).zip` (Canva BG-removed PNGs `36.png`–`51.png`).  
Named Flow JPEGs in Downloads used only for identification (not installed).

| Zip | Flow name | Installed path (Art + Resources) |
|-----|-----------|----------------------------------|
| 36 | ChromeBtnWarning | `UI/Chrome/btn_shell_warning.png` |
| 37 | PlatformTop | `Platforms/platform_top.png` |
| 38 | GroundStrip | `Platforms/ground_strip.png` |
| 39 | Side-view arrow | `Sprites/arrow.png` |
| 40 | HUD_player_panel | `UI/Chrome/hud_shell_player.png` |
| 41 | Round_banner_plate | `UI/Chrome/hud_shell_round.png` |
| 42 | Profile_badge_plate | `UI/Chrome/hud_shell_profile.png` |
| 43 | Wind_badge_shell | `UI/Chrome/hud_shell_wind.png` |
| 44 | ArenaCrate | `Platforms/crate.png` |
| 45 | AvatarAdventurer | `UI/Icons/avatar_p1.png` |
| 46 | AvatarSoldier | `UI/Icons/avatar_p2.png` |
| 47 | Score_circle_plate | `UI/Chrome/hud_shell_score.png` |
| 48 | Hit_marker_ring | `UI/Icons/hit_marker.png` |
| 49 | charge_glow (1953) | `Particles/fx_bow_glow.png` |
| 50 | PlatformPillar | `Platforms/platform_pillar.png` |
| 51 | Daily_reward_card_frame | `UI/Chrome/panel_shell_reward.png` |

**Wired on install:** platforms/crate/ground via `ArenaGenerator`, arrow via `ArrowTrail`, avatars via `GameUISetup`, warning button via `UIArtProvider` / prefab kit rebuild.  
**Accessors ready, prefab polish TBD:** G1–G8 shells (`UIArtProvider.Hud*Shell` / `PanelRewardShell` / `IconHitMarker`).

**Issues seen in GameArena (2026-07-29 Play):**
- New Wave F/G/P PNGs imported as Default textures → `Resources.Load<Sprite>` null (no avatars, no platform sprites, arrow stayed procedural). Fixed metas + `AutoFixWaveFGPSpriteImport`.
- Charge meter looked like a flat black bar: idle fill=0 + fill sprite wrongly set to chrome shell in prefab. Runtime polish now uses nested meter + `hp_full` fill; builder corrected.
- Wind badge tiny/plain — runtime applies `hud_shell_wind` + larger type.
- HUD panels can apply `hud_shell_player` / `hud_shell_score` at runtime after reimport.

