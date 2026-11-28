> **Superseded 2026-11-28** — see `Documentation/DECISIONS.md` ("Settings is a full-screen page").

# 03 — Settings Modal (build spec)

Blueprint: [`designs/03_settings_modal.svg`](../03_settings_modal.svg). Script: [`SettingsPanel.cs`](../../Assets/Scripts/SettingsPanel.cs) (already exists, drives `AudioManager`). Read [`00_foundations.md`](00_foundations.md).

The comp shows **SFX slider and Vibration toggle** only. Music, Mute All, and Aim Assist are **not** in the design — omit them from UI. Reachable from the gear button on the Main Menu and from the Pause menu's Settings button.

---

> **Design consistency:** [`../DESIGN_CONSISTENCY.md`](../DESIGN_CONSISTENCY.md) — standard defs (`gPrimary`, `gSuccess`, `gPanel`, `shadowSoft`, `goldTitle`), shared components in [`00_foundations.md`](00_foundations.md) §7.

---

## Hierarchy
```
Canvas (MainMenu and/or GameArena) › Safe
└─ SettingsPanel        (full-rect; starts INACTIVE)        → SettingsPanel.panel
   ├─ Dim       Image #000 @65% (full-rect, raycast ON)
   └─ Modal     Card (rounded_32, BgPanel), center, 800×440
      ├─ HeaderBar   Image rounded_32 top strip, BgPanelDeep
      │  ├─ Title    TMP "SETTINGS"  (H1 36, Bold, white)
      │  └─ CloseBtn IconBtn (close), top-right            → SettingsPanel.closeButton
      ├─ AudioHeader 32×32 icon tile + TMP "AUDIO" (label baseline y=23 in 32px row)
      ├─ SfxRow      Label "Sound Effects" + Slider + ValueText
      ├─ ControlsHeader 32×32 globe icon + TMP "CONTROLS"
      └─ VibrationRow  Label "Vibration" + Toggle
```

## Section header layout

Each section header is a **32px-tall row** at **`x=60`** — same left edge as the SFX slider track and vibration row content. Icon tile is 32×32 at `(0,0)` with glyph centered at `(16,16)`. Label TMP uses baseline **`y=23`** (26px Bold caps).

| Section | Icon | Tile tint |
|---------|------|-----------|
| AUDIO | `Icons/sound` | Gold @ 15% |
| CONTROLS | `Icons/globe` | Primary @ 15% |

## Elements (anchored px; Modal is 800×640 centered; children use Modal's center anchor)

| Element | Anchor | Pos | Size | Content |
|---|---|---|---|---|
| Dim | stretch | 0,0 | stretch | black @65% |
| Modal | center | 0,0 | 800,440 | `Card` (rounded_32, gPanel) — no top accent bar |
| HeaderBar | top-stretch | 0,0 | h=100 | rounded_32 BgPanelDeep |
| Title | top-left | 40,-50 | 400,60 | TMP "SETTINGS", Bold, white, H2 |
| CloseBtn | top-right (1,1) | -50,-50 | 64,64 | `IconBtn` + `Icons/close` |
| AudioHeader | top-left (0,1) | 60,-128 | 200,32 | Icon tile + "AUDIO" (baseline y=23); icon x aligns with slider |
| **SfxRow** | top-stretch (0,1)-(1,1) | 0,-180 | h=64 | "Sound Effects" + Slider + ValueText ("80"); slider starts x=60 |
| ControlsHeader | top-left (0,1) | 60,-280 | 220,32 | Globe icon tile + "CONTROLS"; same x column as slider |
| **VibrationRow** | top-stretch | 0,-332 | h=56 | "Vibration" + subtitle + Toggle (right) |

**Slider** build: Unity UI Slider, Background = `pill_bar` (BgPanelDeep), Fill = Primary gradient, Handle = `circle_128` white + shadowSoft. **Toggle** build: Background = `pill_128` (#3A3F55 off / Success on), knob = `circle_128` white.

## Wiring — `SettingsPanel`
| Field | Assign |
|---|---|
| `panel` | SettingsPanel root |
| `openButton` | the gear button (Main Menu **Gear**, or HUD gear) |
| `closeButton` | CloseBtn |
| `sfxSlider` | SFX Slider |
| `sfxValueText` | SFX value TMP |
| `muteToggle` / `musicSlider` / `musicValueText` | *(leave unassigned — not in design)* |

Vibration toggle: ✅ implemented 2026-07-25 — `GameSettings.Vibration` (PlayerPrefs, on by default) +
`GameSettings.Vibrate()` haptics hook; row built in `UIPrefabKitBuilder.BuildScreenSettings` (`VibrationToggle`)
and bound by `RuntimeSettings`. Section banners now carry the `sound` (AUDIO) and `globe` (CONTROLS) glyphs.

It reads/writes `AudioManager` (SFX volume + mute) on change; values persist via PlayerPrefs. Pause menu's Settings button already calls `FindObjectOfType<SettingsPanel>().Toggle(true)`.

**Implementation note (2026-07-25):** the shipped modal deliberately keeps Music, Mute All, Aim Assist,
and Reset Progress rows despite the "omit" note above — see `Documentation/DECISIONS.md`
("Settings modal keeps extra rows"). Card is 760×800 to fit the Vibration row.

## Verify
From Main Menu, tap gear → modal opens; drag SFX → label updates and audio changes; toggle Vibration → persists across reopen; Close → hides. Re-open → values persisted.

## Runtime polish pass (2026-11-27, Play-mode verified on Note20, iPad Pro 12.9, iPhone 12 Pro Max)

`RuntimeSettings.PolishLayout()` re-lays the kit prefab at runtime until the kit is rebuilt:

- **Card 800×900** (was 980 — left a dead band under Aim Assist). Header row via
  `ModalChrome.PlaceHeader`: close disc 64px inside the shell's 72-unit corner slice, title on the
  same line. Previously the disc sat on the gold rim and the title touched it.
- **One 620-wide column (x −310…310)** for everything. Labels start at −310 (were −330/−340),
  values, slider knobs at 100% and toggles all end at 310 (toggles ended at 298).
- **Section headers** are a gold 22pt caption over a white@14% hairline — no slate pill, no
  glyph (the CHARACTER bow read as a back arrow).
- **Slider**: 12px `pill_bar` track in `#2B3350`, `pill_bar` gold fill, 44px white knob with a
  `Shadow` effect that moves with it. The kit fill was `btn_shell_gold` squeezed into a 20px
  bar (thin tapered line) and `HandleShadow` was a sibling anchored at x=0 (dark stub at the left
  end). Track is inset by the knob radius so the knob stays inside the column at 0/100%.
- **Mute All** greys out (40%) and disables both volume rows.
- **Toggle off** track `#4A5270` (was `#3A3F52`, nearly the card colour). Idle character chip `#2E3550`.
- **RESET PROGRESS** is an underlined red text link (DangerTop), not a red enamel CTA; it still
  goes through `ConfirmDialog`.

### Game-label type (2026-11-27, Play-mode verified on Note20)

The card uses **Lilita One** throughout (see `DESIGN_CONSISTENCY.md` → "Game-label type"):

| Element | Treatment |
|---|---|
| Title SETTINGS | Game label, 52pt, spacing 2 |
| Section captions (CHARACTER / AUDIO / CONTROLS) | Game label tinted `Gold`, 28pt, over the hairline rule |
| Selected chip | Game label (white + dark outline) on gold enamel, 30pt |
| Idle chip | Plain Lilita, `TextSecondary`, 30pt on the flat `#2E3550` pill |
| Row labels / values (Sound FX, 100%, Vibration …) | Plain Lilita 28pt, white / `TextSecondary` |
| RESET PROGRESS | Plain Lilita 26pt, `DangerTop`, underlined |

The chip and Reset labels are **fresh TMP objects** (`UIFontProvider.FreshButtonLabel`, kit label
kept inactive as `Label_Kit`) — restyling the kit label in place rendered scrambled glyphs; see
DECISIONS "Casual-game type".
