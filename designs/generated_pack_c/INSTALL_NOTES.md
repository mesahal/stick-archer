# Pack C installed assets (2026-07-19)

Source: Canva zips `Stick Archer.zip` + `Stick Archer (1).zip` + `Stick Archer.png` (app icon).

## Icons → `Assets/Art|Resources/UI/Icons/`
- star, trophy, xp (replaced flat placeholders)
- logo_emblem → `UI/logo_emblem.png`
- bird → `Sprites/bird.png`

## Characters → `Resources/Characters/Player{1,2}/` (+ Art/Sprites mirrors)
- Adventurer: idle, charge, fire, ragdoll
- Soldier: idle, charge, fire, ragdoll

## Backgrounds
- `UI/Backgrounds/bg_victory.png`, `bg_defeat.png`
- `Backgrounds/arena_bg_{fortress,forest,canyon,duel}.png`
- Wave A `menu_bg` kept (not overwritten)

## Store
- `Art/UI/app_icon.png`

## Runtime wiring done
- `UIArtProvider`: BgVictory, BgDefeat, LogoEmblem
- `UIManager` result screens use victory/defeat plates
- `ArenaBackground` prefers painted arena plates
- `BirdController` scales Pack C bird to ~1u and keeps Color.white

## Still manual / next QA
- Unity reimport (focus Editor so metas refresh)
- Play Mode: MainMenu badge + select; GameArena characters/bird/arena plate; win/lose results
- Optional: rebuild UI prefab kit; swap title bow → logo_emblem in scene
- Optional: Player Settings Android icon ← app_icon
- Character foot pivots if sprites float/sink
