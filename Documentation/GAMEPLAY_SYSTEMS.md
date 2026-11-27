# Stick Archer — Gameplay Systems

> Detailed description of **what happens in the game** and **how the code implements it**.
> Use this as context when planning features or updating designs.
> Last updated: 2026-06-08.

---

## 1. Match flow (end to end)

### Starting a match

1. **Main Menu** — player picks Practice or Online, optional difficulty (Practice) and character.
2. `GameMode.Current` and `CharacterSelectUI.SelectedCharacter` are set.
3. **GameArena** scene loads; `GameArenaBootstrap.Start()` runs.
4. Arena platforms and background are generated; two archers spawn on opposite platforms.
5. HUD appears: score pill, health bars, round badge, charge meter (when charging).

### During a round

- Both archers are alive at full health (100 HP).
- Wind and gravity are fixed for the round (randomized at round start).
- Players charge and fire arrows; damage reduces HP.
- When HP reaches 0 → ragdoll death → kill credited to shooter → score +1.

### After a kill (not match end)

1. **2 second delay** (`Invoke ResetRound`).
2. Dead archer **respawns** at spawn point, health reset to 100.
3. **Online only:** master broadcasts new arena seed; both clients rebuild platforms.
4. Wind/gravity re-randomize (`WindSystem.RandomizeConditions`).
5. Round counter increments; "ROUND X" transition may show.

### Match end

- First to **5 kills** (`RemoteConfig score_to_win`) wins.
- `UIManager.ShowResult(true/false)` builds victory/defeat panel at runtime.
- Practice: `ProfileManager.GrantMatchRewards` runs (coins/XP persisted locally).
- Touch input disabled; REMATCH / MAIN MENU buttons shown.

---

## 2. Character movement & positioning

### What the player sees

Archers **do not walk or run**. Each stands on a platform and:

- **Bobs slightly** via `ArcherSpriteController` (idle breathing animation).
- **Aims automatically** via `BowSwayController` — bow angle oscillates up/down continuously.
- **Faces the opponent** — Player 1 faces right, Player 2 faces left (sprite mirrored).

### Spawn alignment

When spawning or respawning, feet align to platform surface:

```
SpawnAlignment.AlignFeetTo(archer, platformPoint)
```

Uses collider/sprite bounds so characters stand on grass tops, not inside tiles.

### Ragdoll (death)

On fatal hit, `Ragdoll2D` activates:

- Torso, head, and limb segments become independent `Rigidbody2D` pieces.
- Impact force applied at hit point.
- Character sprite hidden; ragdoll pieces fade after ~3s.
- Root transform kept for respawn.

---

## 3. Aiming system

### Auto sway (primary mechanic)

`BowSwayController` drives aim every frame:

```
phase += dt × swayFrequency × 2π     // 0.48 Hz default
t = (sin(phase) + 1) / 2              // 0..1
angle = lerp(-30°, +58°, t)
aimDir = (cos(angle)×facing, sin(angle))
```

- Each archer gets a **random start phase** so they don't sway in sync.
- Player 2's X component is flipped (`facing = -1`).

### Charge

While finger/mouse is held (`TouchControls` or AI hold timer):

```
chargeTimer += dt (capped at maxChargeTime = 1.5s)
chargeRatio = chargeTimer / maxChargeTime
launchForce = lerp(3, 9, chargeRatio)
```

Release fires at **current sway angle** + **current charge power**.

### Trajectory preview

While charging, `ArcherLocal.UpdateAimLine()` draws a yellow `LineRenderer` arc:

```
speed = launchForce / arrowMass          // mass = 0.5
g = |Physics2D.gravity| × gravityScale   // scale = 1.2
position(t) = origin + v0·t + (½·wind·t², -½·g·t²)
```

- 24 samples at 0.05s steps.
- Stops early if point hits **Ground** layer.

### Input (`TouchControls`)

- Tap/hold anywhere except top ~12% HUD strip → charge.
- Release → fire.
- **Not** drag-to-aim (Angry Birds style was removed); timing the sway is the skill.
- Since 2026-08-05 the same gesture also has a visible thumb target: the bottom-left round
  `FireBtn` (`HudFireButton` → `TouchControls.SetHoldFromButton`). It is a second entry point to
  one hold state, not a second input scheme — `HandleTouches` drops touches that start on a UI
  graphic, so the button has to hand the press over explicitly.

---

## 4. Arrow physics & firing

### Launch

On fire (`ArcherLocal.FireArrow` / `Archer.FireArrow`):

1. Compute direction from `aimDirInput` (set by sway).
2. Spawn arrow at `spawnPoint + direction × 1.0` (offset avoids self-collision).
3. Apply impulse: `rb.AddForce(direction × launchForce, ForceMode2D.Impulse)`.
4. Pass owner `playerIndex` to arrow for friendly-fire checks.

### Arrow rigidbody defaults

| Property | Value |
|----------|-------|
| Mass | 0.5 |
| Gravity scale | 1.2 |
| Collision | Continuous |
| Lifetime | 4 seconds |

### In flight

Every **FixedUpdate**, `WindSystem.ApplyWind(rb)` adds horizontal force:

```
rb.AddForce(right × windForce × fixedDeltaTime)
```

Global gravity set each round: `Physics2D.gravity = (0, -9.81 × gravityMultiplier)`.

Arrow rotates to match velocity vector each frame.

### Spawn grace period

For **0.15s** after launch, arrow ignores **all** trigger collisions so it clears the shooter's body hitboxes.

---

## 5. Hit detection

### Hit zones (`HitZone` + `ArcherAutoSetup`)

At runtime, each archer gets child colliders:

| Zone | Shape | Size | Damage |
|------|-------|------|--------|
| Head | Circle | r=0.25 | 100 (instant kill) |
| Body | Box | 0.4×0.6 | 30% → 30 HP |
| Limbs | Capsule | 0.15×0.4 | 15% → 15 HP |

All zones are **triggers** on the `HitZone` layer.

### Local hit pipeline (`ArrowLocal`)

Uses multi-stage detection to avoid missed fast arrows:

1. **Grace period** — skip if active.
2. **Swept samples** — linecast from previous to current position.
3. **Overlap circle** at current position (radius 0.14).
4. **Visual body samples** — ray against opponent sprite bounds (fallback).
5. On hit → resolve zone damage → `ArcherLocal.OnHitReceived(shooter, damage)`.

Online arrows delegate damage through `Arrow.cs` RPCs so all clients stay in sync.

### Arrow sticking

On ground/obstacle hit (non-player), arrow may convert to `ArrowStuck` — kinematic, parented to surface.

### Birds

`BirdSpawner` / `BirdController` — flying obstacles that deflect or block arrows (optional arena hazard).

---

## 6. Health & damage

### Health pool

- **Max HP:** 100 per archer.
- **HUD update:** `UIManager.SetPlayerHealth(playerIndex, current, max)`.

### Damage application

```csharp
currentHealth = max(0, currentHealth - damage);
UIManager.SetPlayerHealth(...);
HitFlash.Flash();
DamageNumber.Spawn(...)  // optional floating text
```

### Health bar rendering (`UIManager.UpdateBar`)

Health bars are **horizontal fill images**, not sliders:

```
bar.rectTransform.anchorMax.x = health / maxHealth   // 0..1 width
bar.color = UIDesignSystem.GetHealthColor(pct)     // green → orange → red
```

Text overlay shows `"72 / 100"`.

Legacy heart icons still sync via `SetPlayerHP` but are secondary.

### Death

When `currentHealth <= 0`:

1. `isDead = true`
2. `TriggerRagdoll()` with last hit force/point
3. `PracticeGameManager.RecordKill(shooterIndex)` or online RPC equivalent
4. Headshot triggers extra FX: `HeadshotFeedback`, camera shake, post-FX punch

---

## 7. Scoring & rounds

### Kill credit

Scored when victim's HP hits 0, not on first hit. `RecordKill`:

- Increments shooter score.
- Updates HUD score pill (`UIManager.UpdateScore`).
- Plays point SFX, kill feed, camera shake.
- Checks win condition.

### Win / lose

| Condition | Result |
|-----------|--------|
| Score ≥ 5 | Match ends, result screen |
| Online timer expires | Higher score wins; tie = draw |

### Respawn (`ArcherLocal.Respawn`)

- Reset health, `isDead = false`
- Teleport to spawn position (feet aligned)
- Disable ragdoll, show sprite
- Re-enable sway and input

---

## 8. AI opponent

`AIController` on Player 2 in Practice mode.

### Targeting

Brute-force search over launch angle (5°–80°) with a world-space simulation of the arrow under
gravity and wind (not the closed-form `atan2` solution), scoring closest approach to the target and
penalising arcs blocked by Ground-layer cover.

- **Full power first.** If the best arc lands within 0.6 world units of the target centre it fires
  at full charge.
- **Otherwise weaker charges (0.9 → 0.1) are searched too** and the lowest-error shot wins.
  Without this the AI cannot hit in some low-gravity rounds (see `DECISIONS.md`).
- Falls back to an analytical range-equation shot, then to aiming straight at the target.
- Adds difficulty noise to the angle (and to the charge on weak shots). Full formulas and
  constants: [PROJECT_DOCUMENTATION.md §5](PROJECT_DOCUMENTATION.md).

### Difficulty

| Level | Reaction delay | Aim noise | Charge noise (weak shots) |
|-------|----------------|-----------|--------------|
| Easy | 1.9–3.2s | ±17° | −0.15…+0.08 |
| Normal | 1.1–2.0s | ±7° | −0.05…+0.03 |
| Hard | 0.7–1.3s | ±2.5° | −0.01…+0.01 |

AI uses same sway/charge/fire pipeline as human (`SetAimAndCharge`, `SetHoldInput`).

---

## 9. Arena & environment

### Generation (`ArenaGenerator`)

Each round is generated fresh from a seed (`GenerateArena(type, seed)`):

- **Ground** — a 40×1 collider strip at `groundY - 0.5`.
- **Two spawn platforms** at x = ±5.5, each 3.5 wide, surface Y randomized in −2.8…1.4 and
  clamped to within 3.0 of each other. Creates / repositions the `Player1Spawn` /
  `Player2Spawn` transforms.
- **Centre pillar** at x = 0. Its top is derived from the higher bow line
  (clamped to `groundY + 1.4` … 3.3), and its **width follows the painted column's own
  aspect** — `width = height * spriteAspect` (≈0.38) — **capped at 1.8 units**. It is a real
  centre tower, not a thin pole. The cap matters for balance: uncapped, a full-height pillar
  is ~2.9 wide, and that much cover on top of the height makes rounds unwinnable (observed —
  both archers just plink arrows off it). Above the cap the art takes some horizontal squash.
- **Two crates** at x = ±3.0 with Rigidbody2D.

Everything it creates is tagged `Arena`; both game managers tear the arena down by that tag
before regenerating.

Painted art comes from `Resources/Platforms/` (`platform_top`, `platform_pillar`, `crate`) and
is fitted to the colliders by aspect — see `Documentation/DECISIONS.md` for why the sprites are
cropped to content. The **ground collider carries no art**: `ground_strip` used to hang below
`groundY` and painted a brown band across the bottom of the screen that matched none of the
`arena_bg_*` floors, so `MakeGround()` no longer attaches a sprite.

- **Online:** layout type and seed come from the master client so both clients match.

### Background (`ArenaBackground`)

One painted full-bleed plate, scaled to `worldWidth * 1.35` x `worldHeight * 1.15` at sorting
order −100. `ArenaBackground.plate` holds its full `Resources` path and is **fixed to
`UI/Backgrounds/menu_bg`** (2026-08-05) — the arena shares the main menu's backdrop rather than
cutting to a separate scene. `FallbackPlates` is only consulted when that resource fails to load.
The layered-parallax silhouette stack this class used to build was deleted with the Kenney art in
the 2026-07-28 cutover.

The four `arena_bg_*` plates stay in `Resources/Backgrounds/` — they are the Tour 1–4 arenas in
`FEATURES_COINS_GEMS_LEVEL.md`, and nothing selects by tour yet.

### Wind display

**There is none as of 2026-08-05** — the HUD wind badge was removed. `WindSystem` still
randomizes wind per round and still pushes arrows sideways; it calls
`UIManager.UpdateWind(windForce)`, which no-ops because `windText` is unassigned. Wind is
therefore an unsignalled variable the player has to read off arrow flight.

---

## 10. Visual & audio feedback chain

| Event | Systems triggered |
|-------|-------------------|
| Charge start | Bow draw SFX, charge meter, optional glow |
| Fire | Release SFX, arrow trail, camera micro-shake |
| Body hit | Hit flash, damage number, impact particles, light shake |
| Headshot | Headshot text, slow-mo, heavy shake, post-FX |
| Kill | Kill feed, point SFX, score pop animation, strong shake |
| Match win | Victory/defeat panel, confetti (win), music stinger |

All SFX from `AudioManager` + `ProceduralAudio` (no audio files required).

---

## 11. Progression (post-match)

> Economy design rules: [`FEATURES_COINS_GEMS_LEVEL.md`](FEATURES_COINS_GEMS_LEVEL.md).
> Status: [`PROJECT_DOCUMENTATION.md` §3](PROJECT_DOCUMENTATION.md#3-implementation-status-matrix).

After a Practice/Online match ends, both `GameManager` and `PracticeGameManager` call:

```
ProfileManager.GrantMatchRewards(won, mode)
  coins = coins_per_match (10) + (won ? coins_per_win (25) : 0)
  xp    = xp_per_match    (20) + (won ? xp_per_win    (50) : 0)
```

`AddXp` then applies the curve `XpToAdvance(L) = 100 + (L−1)·50`, rolling over as many levels
as the grant covers. **Each level-up also grants `50 × level` coins** and raises
`LevelUpModal`.

- Persisted to `profile.json` in `Application.persistentDataPath` (atomic write).
- Main menu `ProfileBadge` shows **★ level · gems · coins**. The XP track exists in the prefab
  but is **hidden at runtime** — it read as a stray dash against the shell, and spec 11
  specifies no XP bar.
- **Both** result screens show the `RewardsStrip` (coins + XP); defeat is muted to 0.7 alpha.
  *(This supersedes the earlier "victory shows score only, rewards card removed per Fix 03" —
  the strip was reinstated below the score card on 2026-07-25.)*

Outside the match loop, `ProfileManager.ClaimHourly` / `Claim12h` grant the timed login
chests (100 coins · 600 coins + 5 gems) on wall-clock cooldowns stored as UTC ticks.

---

## 12. Key files quick reference

| System | Primary files |
|--------|---------------|
| Bootstrap | `GameArenaBootstrap.cs` |
| Character | `ArcherLocal.cs`, `Archer.cs`, `BowSwayController.cs`, `ArcherSpriteController.cs` |
| Arrow | `ArrowLocal.cs`, `Arrow.cs`, `WindSystem.cs` |
| Damage | `HitZone.cs`, `ArcherAutoSetup.cs`, `Ragdoll2D.cs` |
| Input | `TouchControls.cs` |
| AI | `AIController.cs` |
| Scoring | `PracticeGameManager.cs`, `GameManager.cs` |
| HUD | `UIManager.cs`, `GameUISetup.cs`, `ChargeMeterUI.cs` |
| Arena | `ArenaGenerator.cs`, `ArenaBackground.cs` |

For architecture and extension points, see [ARCHITECTURE.md](ARCHITECTURE.md).
