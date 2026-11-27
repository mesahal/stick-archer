# UI Polish Pass — Design

**Date:** 2026-07-19
**Status:** Approved

## Problem

Most screens (Main Menu, Character Select, Pause, Daily/Login Rewards, Level Up, Result
Victory/Defeat) use a consistent gradient-button recipe (Shadow → Body/Mask → gradient Fill →
glossy top Highlight) defined in `Assets/Editor/UIPrefabKitBuilder.cs`. Four screens don't:

1. **Difficulty Select** (`Assets/Scripts/UI/DifficultySelect.cs`) is a standalone hand-rolled
   script, not part of the prefab kit at all. Its options are flat-colored rects with a left
   accent stripe — no shadow, no gradient, no highlight.
2. **Settings screen** (`UIPrefabKitBuilder.BuildScreenSettings` / `BuildInlineSlider`) is built
   by the kit, but its sliders and toggles use flat colors with no shadow/gradient/highlight, and
   `ResetBtn`'s dark-maroon fill has almost no contrast against the dark navy card, so it reads
   as a bare text link rather than a button.
3. **Error modal** (`UIPrefabKitBuilder.BuildScreenErrorModal`) — `RetryButton` is missing the
   Shadow/Body/Fill/Highlight sub-hierarchy that its sibling `OkButton` has.
4. **Lobby** (`UIPrefabKitBuilder.BuildScreenLobby`) — `YouCardSlot`/`OpponentCardSlot` are empty
   placeholder GameObjects with no card frame, unlike Character Select's populated cards.

## Scope

Fix all four. No new art assets — reuse gradient sprites (`_btnSuccess`, `_btnDanger`,
`_btnPrimary`, gold) and the card recipe (`BuildCharacterCard`) already loaded/defined in the
builder.

## Approach

1. **DifficultySelect.cs** — rewrite `BuildOption` to emit the same Shadow/Body/Fill/Highlight
   structure as `BuildGradientButton`, color-coded per difficulty (Success/Gold/Danger gradients).
   Rebuild the Back button the same way using the secondary/dark gradient Pause's buttons use.
2. **UIPrefabKitBuilder.BuildScreenSettings** — sliders (`BuildInlineSlider`) get a drop shadow
   behind the track and a gradient fill instead of flat gold. Both toggles (Mute, Aim Assist) get
   a drop shadow, gradient fill, and top highlight instead of flat color. `ResetBtn` swaps its
   fill for the Danger gradient sprite (same one Pause's Quit button uses).
3. **UIPrefabKitBuilder.BuildScreenErrorModal** — rebuild `RetryButton` with the same
   Shadow/Body/Fill/Highlight sub-hierarchy as `OkButton`.
4. **UIPrefabKitBuilder.BuildScreenLobby** — replace empty card slot placeholders with the
   `BuildCharacterCard` frame (rounded card, border, portrait area, name label); wire the
   selected/opponent character's portrait and name into them at runtime (lobby population script,
   TBD which file — likely `NetworkManager.cs` or a lobby-specific presenter).

## Testing

Rebuild the prefab kit (`Stick Archer/UI/Build Cricket League Style Prefab Kit`), then verify
each of the 4 screens live in Play Mode via computer-use screenshots. Difficulty Select, Settings,
and Error modal are reachable through Practice mode's normal flow. Lobby requires Online mode
(Photon) to reach normally — if that's not practical to trigger live, verify by opening the
`Screen_Lobby` prefab in isolation the same way used during the design investigation.

## Out of scope

- Any screen not listed above (Main Menu, Character Select, Pause, Rewards, Level Up, Results) —
  user confirmed these are not to be touched in this pass.
- New generated art — user confirmed reuse of existing Character Select card style for Lobby.
