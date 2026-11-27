# 04 — Lobby / Matchmaking (build spec)

Blueprint: [`designs/04_lobby.svg`](../04_lobby.svg). Driven by [`UIManager.ShowLobby(string)`](../../Assets/Scripts/UIManager.cs) + [`NetworkManager`](../../Assets/Scripts/NetworkManager.cs). Read [`00_foundations.md`](00_foundations.md).

Word-guess-style searching: **You vs ???** with opponent avatar **shuffle**, then settle on human nickname or bot roster identity. Cancel leaves the queue via `NetworkManager.CancelMatchmaking()` (does not start a bot match).

Timeout: **10 seconds** → disguised bot fallback (`MatchSession` + `BotOpponentRoster`).

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md).

---

## Hierarchy
```
Canvas › Screen_Lobby
├─ Background       full-bleed, outside the safe area
└─ SafeArea         SafeAreaFitter
   ├─ Title ("FINDING OPPONENT" → "MATCH FOUND")
   ├─ Subtitle / StatusText (StatusText hidden at runtime — it overlapped the subtitle)
   ├─ YouCardSlot      CharacterCard — YOU + saved character avatar + that archer's SPEED / POWER
   ├─ OpponentCardSlot CharacterCard — SEARCHING... + SearchSpinner + Art shuffle, no stat rows
   ├─ VS circle
   ├─ CancelButton     CANCEL SEARCH → CancelMatchmaking
   └─ ProfileBadge
```

Presenter: [`MatchmakingScreen`](../../Assets/Scripts/UI/MatchmakingScreen.cs) (self-bootstrapping
overlay; `UIManager.ShowLobby` is no longer the entry point).

- **No watermark.** The old 150pt `STICK ARCHER` watermark was hidden by the cards except for
  the "AI" between them.
- **Cards show the painted card shell.** Lobby cards have no selection state, so the `Border`
  and `Inner` fills are switched off and `CardBg` (`panel_shell_card`) is the visible plate.
  Character Select keeps both fills — its `Border` carries the selection colour.
- **Opponent card has no SPEED / POWER rows**, searching or settled: the opponent's archer is
  not known to this screen.
- **Stat rows are re-fitted at runtime** (`FitStatRows`): the prefab authors them for a wider
  card, so label and value are inset to clear the painted frame and the bar fills between.
- Until the prefab kit is rebuilt, `Screen_Lobby.prefab` still has the old flat layout and
  `MatchmakingScreen` applies all of the above at runtime (including the `SafeArea` wrap).
  🟡 Written 2026-11-10 without an Editor — not compiled or seen in Play mode yet.

## Wiring
| Target | Assign |
|---|---|
| StatusText | `UIManager` lobby status |
| CancelButton | `UIManager.OnCancelSearch` → `NetworkManager.CancelMatchmaking` |
| Opponent Art | `MatchmakingAvatarShuffle` (runtime) |

`SettleMatchmaking(name, avatar)` stops the reel, shows “Matched!”, then arena load after ~1s.

## Verify
From Main Menu tap **PLAY** → lobby shuffle. Wait 10s with no second client → bot name settles → Practice arena with that name on HUD. Two clients → human match. **Cancel** → Main Menu, Play re-enabled, no arena.
