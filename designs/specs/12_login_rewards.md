> **Superseded 2026-11-28** — see `Documentation/DECISIONS.md` ("Settings is a full-screen page").

# 12 — Login Rewards (build spec)

Blueprint: [`designs/12_login_rewards.svg`](../12_login_rewards.svg).  
Feature rules: [`phaser-game/docs/ECONOMY.md`](../../phaser-game/docs/ECONOMY.md).

**Overlay modal** on Main Menu — entry via Home promo chip ("Free Coins") or auto-prompt when chest ready.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

---

## Hierarchy

```
Canvas › Safe (Main Menu)
└─ LoginRewardsModal           (overlay)
   ├─ Overlay    full-screen dim
   └─ Card       800×600 centered
      ├─ Title   "DAILY REWARDS"
      ├─ HourlyChest   panel 300×320
      │  ├─ Chest art
      │  ├─ Reward  +100 coins
      │  └─ Claim   Btn_Success
      ├─ MegaChest     panel 300×320 (12-hour)
      │  ├─ Chest art (purple)
      │  ├─ Rewards +600 coins, +5 gems
      │  ├─ Watch Ad / Claim button
      │  └─ Timer   "Available in 4h 12m" when locked
      └─ Close     icon top-right
```

---

## Rewards (defaults — RemoteConfig)

| Chest | Cooldown | Coins | Gems | Ad required |
|-------|----------|-------|------|-------------|
| Hourly | 60 min | 100 | 0 | No |
| 12-hour | 12 h | 600 | 5 | Optional (double if ad) |

---

## States

| Chest | Ready | Claimed / waiting |
|-------|-------|-------------------|
| Hourly | Green CLAIM button | Grey button + countdown |
| 12-hour | CLAIM or WATCH AD | Timer text below |

On claim: animate coin/gem fly to ProfileBadge; `ProfileManager.AddCoins` / `AddGems`; save timestamps.

**Card frame (2026-07-25):** reward cards use their own proportional gold/accent frame with an
accent **header ribbon** (dark text on gold/blue pill) — they are explicitly excluded from the tall
character-card shell in `CLChromePolish`, whose nameplate was clipping the `HOURLY` / `12 HOUR` labels.

**Layout pass (2026-07-25b):** the modal is `720×580` (was `800×600`, which pinned the title against
the frame and left a dead band under the cards) with cards at `300×380`. Reward amounts live in a
`RewardRow` `HorizontalLayoutGroup` so each value is sized to its own text — the previous fixed-x
labels overlapped their icons and swallowed the `+` of `+100`. CLAIM uses the painted
`btn_shell_success` plate; `SetClaimState` dims it via `CanvasGroup` instead of tinting, because
recolouring a painted shell muds the artwork.

**Implementation notes (2026-07-25):** locked chests now show a dedicated `TimerText`
("Available in 4h 12m") under the CLAIM button (`DailyRewardsScreen.SetClaimState`); the Main Menu
carries a "FREE COINS" chip (`MainMenuController.EnsureFreeCoinsChip`) as the always-available entry
point. WATCH AD double-reward and the coin fly-to-badge animation are deferred until ads/juice work
(roadmap P3 — see `Documentation/PROJECT_DOCUMENTATION.md` §3).

---

## Verify

1. Open from Main Menu — modal matches SVG.
2. Claim hourly → +100 coins, badge updates.
3. Re-open within 60 min — hourly locked with timer.
4. 12h chest shows gems row with gem icon.

## Runtime polish pass (2026-11-27, Play-mode verified on Note20, iPad Pro 12.9, iPhone 12 Pro Max)

`DailyRewardsScreen.PolishLayout()`:
- Header row via `ModalChrome.PlaceHeader` (60px close disc inside the shell's corner slice;
  it sat on the gold rim before). Subtitle 24pt @ 80%, 44 units under the title.
- Cards at **±170, y −60** (were ±200, y −30): ~46 units to the side and bottom rims instead of
  16 to the sides and a dead band below.
- Reward row: amounts sized to their text (were fixed 72px left-aligned boxes), icon→amount 8,
  plus a 12-unit `GroupGap` between the coin and gem groups. Header pill text 22pt.
- The claimed state already exists: CLAIM dims and `TimerText` shows "Available in …".

### Game-label type + lime CTA (2026-11-27, Play-mode verified on Note20)

Matched to the casual "collect" look (see `DESIGN_CONSISTENCY.md` → "Game-label type"):

| Element | Treatment |
|---|---|
| Title DAILY REWARDS | Game label, 52pt, spacing 2 |
| HOURLY / 12 HOUR pills | Game label, 26pt (white + outline on both the gold and blue pill) |
| Reward amounts | Game label, 34pt white; icons 40px; row at y −40 |
| Chest | 120px at y 48 |
| CLAIM button | **248×70 `btn_shell_lime`** at y −106 (was 220×56 emerald); label game label 36pt, lifted 4 units for optical centre above the lip |
| Timer line | y −158, unchanged Inter 15pt @ 55% |
| Subtitle | Inter, unchanged (body copy stays Inter) |

CLAIM labels are fresh TMP objects created before `BindRewardCard` caches them
(`UIFontProvider.FreshButtonLabel`). **Not verified:** the claimed/disabled state with the new
plate (claiming would change save data) — it uses the same 40% CanvasGroup dim as before.
