# Unified Play Matchmaking (bot fallback) — Design

**Date:** 2026-07-30  
**Status:** Approved for planning (pending user review of this file)  
**Reference:** word-guess ADR-0002 / online matchmaking + bot fallback; Stick Archer `NetworkManager` existing 6s bot fallback hook

## Goal

Replace the dual Main Menu entry (**Play Online** + **VS Computer**) with a single **Play** button. Play always opens a word-guess-style matchmaking screen. If a human opponent joins within **10 seconds**, start an online Photon match; otherwise fall back to a **disguised bot** match that looks like a real opponent.

## Non-goals

- Rematch rooms / instant rematch from results (results return to menu → Play again searches anew)
- Server-side bot roster (~300 bots), ratings, or leaderboard bots (word-guess-specific)
- Photon custom avatar sync for humans (use nickname + default avatar art for now)
- New difficulty picker (bot fallback is always Normal)
- Approach 2/3 architecture (unified arena mode or fake Photon peer)

## Product decisions (locked)

| Decision | Choice |
|---|---|
| Bot presentation | **A** — Disguised as human (name + avatar), never “Practice / Computer / AI” in player-facing UI |
| VS Computer / difficulty | **A** — Removed from Main Menu; bot uses fixed **Normal** |
| Character select timing | Moved to **Settings**; saved character auto-applies to every match |
| Matchmaking UI | **A** — Word-guess style You vs ??? with shuffling opponent avatars |
| Architecture | **Approach 1** — Extend Photon join/create + local Practice under the hood for bots |
| Search timeout | **10 seconds** |

## User flow

```
Main Menu
  └─ [PLAY]
       └─ Matchmaking screen (searching)
            ├─ Human joins ≤ 10s  → settle avatar → “Matched!” → GameArena (Online)
            └─ Timeout / no human → pick bot roster entry → settle → “Matched!”
                 → disconnect Photon → GameArena (Practice + Normal AI, disguised UI)
```

Cancel on the searching screen returns to Main Menu and leaves the queue; no arena, no rewards.

## Main Menu

- Single primary CTA labeled **PLAY** (reuse / retarget current Play Online control; remove or hide **VS Computer**).
- Spec / prefab kit (`designs/specs/01_main_menu.md`, `UIPrefabKitBuilder.BuildScreenMainMenu`) updated to one button layout.
- `MainMenuController`: wire only Play → matchmaking start; remove practice click path and difficulty popup from the default flow.
- Do **not** open character select before Play.

## Character in Settings

- Add a **Character** section to Settings (Adventurer / Soldier).
- Persist with existing `CharacterSelectUI.SelectedCharacter` (`PlayerPrefs` key `"SelectedCharacter"`).
- Spawn paths (`NetworkManager` online spawn, Practice bootstrap) already read this value — keep that; stop calling `RuntimeCharacterSelect.Show` from Play.
- Pre-match character select screen remains available for reuse inside Settings UI, but is not part of the Play funnel.

## Matchmaking UI

Upgrade / replace the current lobby (`UIManager.ShowLobby`) with a searching presentation inspired by word-guess:

- Layout: **You** (saved character avatar + profile name if available) **vs** shuffling opponent avatar reel.
- Status: “Finding opponent…”
- Cancel button → leave queue / disconnect / dismiss UI → Main Menu.
- On resolve (human or bot): stop shuffle, settle on opponent identity, brief “Matched!” (~1s), then load arena.
- Prefer extending `screenLobby` / prefab kit over a one-off procedural panel so art stays editable in the kit.

## Networking & resolution

Existing `NetworkManager.ConnectAndPlay` path stays the backbone:

1. Start search UI + **10s** bot-fallback timer (replace current `botFallbackSeconds = 6`).
2. Photon connect → `JoinRandomRoom` / create room (`MaxPlayers = 2`).
3. When room reaches 2 players → cancel timer → `StartGame` → load `GameArena` (Online).
4. If timer fires with `_matchStarted == false` → `StartBotMatch`: suppress disconnect errors, disconnect Photon, set `GameMode.Practice` + `AIDifficulty.Normal`, choose bot identity, then load `GameArena`.

**Race:** `_matchStarted` (or equivalent) must be set atomically so human `StartGame` and bot fallback cannot both proceed.

**Photon failure before match:** Prefer disguised bot fallback over a dead-end error when a local bot match can still start. Hard error modal only if even local start fails.

## Bot roster & disguise

- Small **local** roster (hardcoded or ScriptableObject): display name + avatar sprite reference.
- On fallback: pick randomly (optionally avoid last used).
- Store active opponent identity in a small session holder (e.g. `MatchSession` / static on `GameMode`) consumed by:
  - Matchmaking settle animation
  - HUD opponent label / portrait if present
  - Result screen opponent name
- Under the hood `GameMode.IsPractice == true`; strip or rewrite player-facing strings that currently say Practice / VS Computer / AI.
- Analytics: match start includes `opponent_type=human|bot_fallback` for tuning; UI stays disguised.

## Edge cases

| Case | Behavior |
|---|---|
| Cancel during search | Leave Photon, stop timers, Main Menu |
| Human joins at timeout | First writer of `_matchStarted` wins; other path no-ops |
| Disconnect / join failure | Fall back to disguised bot when possible |
| Mid-match leave | Unchanged online / Practice return-to-menu paths |
| Play again from results | Back to menu → Play → search again (no rematch room in this change) |

## Docs to update (implementation time)

- `designs/specs/01_main_menu.md` — single Play button
- Settings screen spec (if present) / `DESIGN_CONSISTENCY.md` if new shared tokens
- `Documentation/PROJECT_DOCUMENTATION.md` §3 + match flow — unified Play + bot fallback
- `Documentation/ARCHITECTURE.md` — matchmaking / fallback behavior
- `Documentation/DECISIONS.md` — why Practice remains under the hood for bots; character moved to Settings
- `docs/CONTRIBUTING.md` — if Play funnel conventions change

## Success criteria

- Main Menu shows one Play CTA; VS Computer / difficulty entry gone from the default funnel.
- Play → searching UI with avatar shuffle; Cancel works.
- Human within 10s → online duel.
- No human by 10s → bot match that looks like a human opponent (name/avatar), Normal AI.
- Settings can change character; subsequent matches use it without a pre-Play select screen.
- Dual-mode pairs remain correct: bot path updates Practice side; human path updates Online side.

## Out of scope follow-ups (optional later)

- Richer bot roster / ratings like word-guess
- Photon avatar custom properties for humans
- Explicit ranked queues / ELO
- Rematch protocol
