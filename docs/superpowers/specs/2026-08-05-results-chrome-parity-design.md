# Results Chrome Parity — Design Spec

**Date:** 2026-08-05  
**Status:** Approved for implementation (owner: approach 1)  
**Scope:** Victory + Defeat result screens (boards already mostly correct; runtime + prefabs + docs)

---

## 1. Problem

Play-mode victory/defeat cards look unprofessional next to Main Menu / Settings. Root cause: `UIManager.PolishResultChrome` paints stretched `panel_shell_modal` onto `ScoreCardSlot` / `RewardsSlot`, while design boards use the vector plate recipe (`gPanel` + `cardSheen` + white@30% inset hairline) and painted `btn_shell_*` CTAs.

## 2. Goal

Match the rest of Stick Archer’s UI language (option A): dark vector plates + painted CTA shells. No layout merge, no new ad-strip design, no rematch networking.

## 3. Approach

**Chrome parity only.**

1. Runtime: replace `ApplyPaintedPanel(..., PanelModalShell)` with a vector-style plate helper (`Rounded32` + `UIDesignSystem.BgPanel` + white@30% hairline).
2. Prefab kit: `BuildResultCard` / `BuildRewardsStrip` author the same recipe so rebuilds don’t reintroduce `panel_shell_*`.
3. Prefabs: patch `ResultCard` / `RewardsStrip` to match.
4. Docs: `designs/specs/08_results.md` + `Documentation/DECISIONS.md`.

## 4. Non-goals

- Merging score + rewards into one card
- Redesigning the watch-video strip
- Changing victory/defeat mood art beyond chrome
- Pause/Settings modal chrome (separate)

## 5. Verify

VS Computer → win and lose. Score + rewards cards read as dark glass plates with visible hairline (not warped painted shells). Rematch/Main Menu keep enamel buttons. Labels readable. Boards `08`/`09` still match.
