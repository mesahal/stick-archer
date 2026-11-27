# Unified Play Matchmaking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Single Play button → word-guess-style matchmaking → human within 10s or disguised Normal bot; character pick lives in Settings.

**Architecture:** Extend Photon `NetworkManager` join/create + existing Practice bot path. Add `MatchSession` for opponent identity (human/bot). Upgrade lobby UI to avatar-shuffle searching. Settings hosts character picker via existing `CharacterSelectUI.SelectedCharacter` PlayerPrefs.

**Tech Stack:** Unity 2022.3 LTS, C#, Photon PUN2, existing UI prefab kit (`UIPrefabCatalog`).

## Global Constraints

- Search timeout: **10 seconds**
- Bot difficulty: **Normal** only
- Bot presentation: disguised as human (no Practice/Computer/AI in player-facing copy)
- Character: Settings only; `PlayerPrefs` key `"SelectedCharacter"`
- Dual-mode: Online path for humans; Practice path under the hood for bots
- No automated tests in repo — verify in Practice Play mode + describe observations
- Do not commit Photon secret assets

---

### Task 1: MatchSession + bot roster

**Files:**
- Create: `Assets/Scripts/MatchSession.cs`
- Create: `Assets/Scripts/BotOpponentRoster.cs`
- Modify: `Assets/Scripts/NetworkManager.cs` (timeout 10s, set session on bot/human start)
- Modify: `Assets/Scripts/GameMode.cs` (optional clear helpers if needed)

**Interfaces:**
- Produces: `MatchSession.BeginHuman(string opponentName)`, `MatchSession.BeginBot(BotOpponent identity)`, `MatchSession.Clear()`, `MatchSession.IsBotFallback`, `MatchSession.OpponentDisplayName`, `MatchSession.OpponentAvatar`
- Produces: `BotOpponentRoster.PickRandom()` → `BotOpponent { string DisplayName; Sprite Avatar }`

- [ ] **Step 1:** Add `MatchSession` + `BotOpponentRoster` with a small hardcoded name list and avatar sprites from `Resources/UI/Icons` (`avatar_p2`, `avatar_p1`, or similar).
- [ ] **Step 2:** Set `NetworkManager.botFallbackSeconds = 10f`. On `StartBotMatch`, pick roster entry, `MatchSession.BeginBot(...)`, then existing Practice load. On human `StartGame`, `MatchSession.BeginHuman(Photon nickname or "Opponent")`.
- [ ] **Step 3:** Clear session when returning to Main Menu (pause/result return paths).
- [ ] **Step 4:** Manual sanity: entering Play without UI still times out to Practice with session set (log).

---

### Task 2: Matchmaking searching UI (avatar shuffle + cancel)

**Files:**
- Modify: `Assets/Scripts/UIManager.cs` (`ShowLobby` / prefab lobby build)
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` (lobby layout if needed)
- Modify: `Assets/Scripts/NetworkManager.cs` (cancel API)
- Create or modify: matchmaking presenter helpers as needed

**Interfaces:**
- Consumes: `MatchSession`, `CharacterSelectUI.SelectedCharacter`
- Produces: `NetworkManager.CancelMatchmaking()` — stop timer, disconnect, dismiss lobby, clear session

- [ ] **Step 1:** Upgrade lobby to You vs ??? with opponent avatar cycling while searching; Cancel calls `CancelMatchmaking`.
- [ ] **Step 2:** On human/bot resolve: settle avatar + name, brief “Matched!”, then load arena (bot path already loads after settle delay).
- [ ] **Step 3:** Wire Photon status updates into the same panel without resurrecting after cancel (`_lobbyDismissed` pattern).

---

### Task 3: Main Menu single PLAY

**Files:**
- Modify: `Assets/Scripts/MainMenuController.cs`
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` (`BuildScreenMainMenu`)
- Modify: `designs/specs/01_main_menu.md`

- [ ] **Step 1:** Hide/remove VsComputer button; relabel PlayOnline → PLAY; skip `RuntimeCharacterSelect`; call `UIManager.BeginLobby` + `ConnectAndPlay`.
- [ ] **Step 2:** Update prefab kit builder so rebuilt menus only show one CTA.
- [ ] **Step 3:** Update main menu design spec.

---

### Task 4: Character in Settings

**Files:**
- Modify: `Assets/Scripts/SettingsPanel.cs`
- Modify settings screen prefab builder if applicable

- [ ] **Step 1:** Add Character row (Adventurer / Soldier toggle or two buttons) writing `CharacterSelectUI.SelectedCharacter`.
- [ ] **Step 2:** Remove pre-Play `RuntimeCharacterSelect.Show` from online/practice menu paths.

---

### Task 5: Disguise bot match UI + opponent labels

**Files:**
- Modify: `Assets/Scripts/UIManager.cs` (result/HUD names)
- Modify: `Assets/Scripts/PracticeGameManager.cs` / pause copy if it says Practice
- Grep and fix player-facing "Practice" / "VS Computer" / "Computer" strings on match path

- [ ] **Step 1:** HUD/result opponent display uses `MatchSession.OpponentDisplayName` / avatar when set.
- [ ] **Step 2:** Analytics: log `opponent_type` human vs bot_fallback on match start.

---

### Task 6: Docs

**Files:**
- Modify: `Documentation/PROJECT_DOCUMENTATION.md` §3 + match flow
- Modify: `Documentation/ARCHITECTURE.md`
- Modify: `Documentation/DECISIONS.md`
- Modify: `designs/specs/01_main_menu.md` (if not done in Task 3)

- [ ] **Step 1:** Update status/docs per AGENTS.md docs-update contract.

---

## Spec coverage check

| Spec item | Task |
|---|---|
| Single Play CTA | 3 |
| Word-guess searching UI | 2 |
| 10s human-or-bot | 1 |
| Disguised bot / Normal | 1, 5 |
| Character in Settings | 4 |
| Cancel / race / Photon fail | 1, 2 |
| Docs | 3, 6 |
