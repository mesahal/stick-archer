# 11 — Progression Economy (Coins, Gems, Level)

> Full feature rules: [`Documentation/FEATURES_COINS_GEMS_LEVEL.md`](../../Documentation/FEATURES_COINS_GEMS_LEVEL.md)  
> Implementation status: [`PROJECT_DOCUMENTATION.md` §3](../../Documentation/PROJECT_DOCUMENTATION.md#3-implementation-status-matrix)  
> Cricket League reference: [`Documentation/CRICKET_LEAGUE_REFERENCE.md`](../../Documentation/CRICKET_LEAGUE_REFERENCE.md)

This doc maps **which design files** show coins, gems, and level — use it when updating scenes.

**Built as of 2026-08-02:** profile badge (level · gems · coins), rewards strip on both result
screens, level-up modal, login-rewards screen, and the character lock overlay. **Not built:**
roster, archer detail, tour select, shop/daily deals, chest UI, gem shop — those screens exist
as SVG boards (13–19) without written specs yet.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

---

## Design file index

| Screen | SVG | Spec | Progression elements |
|--------|-----|------|-------------------|
| Main Menu | [`01_main_menu.svg`](../01_main_menu.svg) | [`01_main_menu.md`](01_main_menu.md) | Profile badge: star+level, coins, gems |
| Character Select | [`02_character_select.svg`](../02_character_select.svg) | [`02_character_select.md`](02_character_select.md) | Compact badge; hero lock (LV + coin cost) |
| Results Victory | [`08_results_victory.svg`](../08_results_victory.svg) | [`08_results.md`](08_results.md) | Rewards strip: +coins, +XP, LEVEL UP badge |
| Results Defeat | [`09_results_defeat.svg`](../09_results_defeat.svg) | [`08_results.md`](08_results.md) | Rewards strip: +coins, +XP (no level-up) |
| Level Up Modal | [`11_level_up.svg`](../11_level_up.svg) | [`11_level_up.md`](11_level_up.md) | Full overlay after level increase |
| Login Rewards | [`12_login_rewards.svg`](../12_login_rewards.svg) | [`12_login_rewards.md`](12_login_rewards.md) | Hourly + 12h chests (coins + gems) |

> **One board per screen.** The former `*-target.svg` variants were folded into their base
> boards on 2026-08-02 — every SVG here is the design we are building, and implementation
> status lives only in [`PROJECT_DOCUMENTATION.md` §3](../../Documentation/PROJECT_DOCUMENTATION.md#3-implementation-status-matrix).
> Don't reintroduce a parallel "target" board; that split is how the docs drifted before.

### Economy screens (boards 13–19)

| Screen | SVG | Shows |
|--------|-----|-------|
| Roster / Archers | [`13_roster.svg`](../13_roster.svg) | card progress per archer — `12/15` to upgrade, `n/50` to unlock |
| Archer Detail | [`14_archer_detail.svg`](../14_archer_detail.svg) | cards **+** coins upgrade cost; "NEED 3 MORE CARDS" short state |
| Shop / Daily Deals | [`15_shop_daily_deals.svg`](../15_shop_daily_deals.svg) | slot 2 = targeted card bundle (coins) |
| Tour Select | [`16_tour_select.svg`](../16_tour_select.svg) | level gates + coin multipliers |
| Chest Slots | [`17_chests.svg`](../17_chests.svg) | 4 slots, gem skip, card counts per tier |
| Chest Open | [`18_chest_open.svg`](../18_chest_open.svg) | coins · gems · **cards** with rarity split |
| **Gem Shop / IAP** | [`19_gem_shop.svg`](../19_gem_shop.svg) | **NEW** — 6-tier gem ladder, starter bundle, remove-ads |

**Icons:** [`icons/coin.svg`](../icons/coin.svg) · [`icons/gem.svg`](../icons/gem.svg) · [`icons/xp.svg`](../icons/xp.svg)
**Card token:** no asset yet — drawn inline as an SVG `<symbol>` in boards 13/14/15/17/18/19.
Needs a real sprite before implementation.

---

## Currencies

| Currency | Icon | Color token | Primary earn | Primary spend |
|----------|------|-------------|--------------|---------------|
| **Coins** | `UI/Icons/coin` | Gold `#FFD933` | Matches, login chests | Archer unlocks + upgrades, card bundles |
| **Gems** | `UI/Icons/gem` | Gem `#6B8CFF` | 12h chest, milestones, IAP | Daily deals, chest skips, coin bundles |
| **Cards** | ⬜ needs art | rarity-tinted (Common `#9A9AA8` · Rare `#4DA3FF` · Epic `#C77DFF`) | Reward chests, shop | Archer unlocks + upgrades |

Cards are **per-archer**, not a pooled balance — every card UI shows which archer it belongs
to. See [`FEATURES_COINS_GEMS_LEVEL.md` §3](../../Documentation/FEATURES_COINS_GEMS_LEVEL.md).

Add **Gem** to [`00_foundations.md`](00_foundations.md) token table when implementing.

---

## Shared component: ProfileBadge

Used on **Main Menu**, **Character Select**, and **Lobby** — same layout everywhere.

### ProfileBadge — 480×72

Single horizontal row, three segments separated by vertical dividers:

| Segment | Icon | Value |
|---------|------|-------|
| Level | `Icons/star` (gold) | `{n}` — level number only, no "LV" prefix |
| Coins | `Icons/coin` | `{amount}` |
| Gems | `Icons/gem` | `{amount}` |

No XP bar. No "COINS"/"GEMS" labels.

Positions: Main Menu @ (40, 40) top-left · Char Select / Lobby @ (1400, 40) top-right.

Data: `ProfileManager.Instance.Profile` + `OnProfileChanged`.

---

## Shared component: RewardsStrip

Used on **result screens** — **below** score card, **above** buttons. Never overlap score card (Fix 03).

| Variant | Height | Content |
|---------|--------|---------|
| Victory | 88px @ y=780 | +coins · +XP · optional `LEVEL UP!` pill |
| Defeat | 88px @ y=790 | +coins · +XP (muted) |

Buttons shift down ~90px to y=900 (victory) / y=920 (defeat).

---

## Level gating (Character Select)

Locked hero overlay on card:

- Padlock icon + `LOCKED`
- `REQUIRES LV {n}`
- Cost pill: `{amount} COINS` with coin icon

Unlock when `profile.level >= required` **and** `TrySpendCoins` succeeds (or already owned).

---

## Implementation order (design → code)

1. ✅ Export `gem.png` from `icons/gem.svg` → `Assets/Art/UI/Icons/` + `Resources/UI/Icons/`
2. ✅ Main Menu badge — `ProfileBadge` builds `★ LV · gems · coins`; the XP track is hidden at
   runtime, matching this spec's "no XP bar" (rationale in [`DECISIONS.md`](../../Documentation/DECISIONS.md))
3. ✅ Result rewards strip — `RewardsStrip` prefab on victory **and** defeat
4. ✅ Level-up modal — `UI/LevelUpModal.cs`
5. ✅ Login rewards popup — `UI/DailyRewardsScreen.cs`, entered from the Main-Menu "FREE COINS" chip
6. ✅ Character lock overlay — `RuntimeCharacterSelect` shows `REQUIRES LV 5 · 500 COINS`

### Next (no specs written yet)

7. ⬜ **Card token sprite** — Common / Rare / Epic. Blocks every screen below; currently an
   inline SVG `<symbol>` placeholder.
8. ⬜ Roster + archer detail, with card progress bars — `13_roster.svg`, `14_archer_detail.svg`
9. ⬜ Tour select — `16_tour_select.svg`
10. ⬜ Shop / daily deals — `15_shop_daily_deals.svg`
11. ⬜ Chests — `17_chests.svg`, `18_chest_open.svg`
12. ⬜ Gem shop / IAP — `19_gem_shop.svg` *(gated on the §8 pricing sign-off)*

> The lock overlay's **level** requirement is scheduled for removal — tours will carry the
> pacing, and cards or coins gate archers (see `DECISIONS.md`). The cost pill stays, and gains
> a `n / 50` card-progress row beside it.
