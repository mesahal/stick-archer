# Wave E install notes (2026-07-25)

## Button shells E1–E4 (4:1)

Installed at **1024×256** (~4:1) to match MainMenu CTA slots (640×140):

- `Assets/Art/UI/Chrome/btn_shell_{primary,success,danger,gold}.png`
- `Assets/Resources/UI/Chrome/btn_shell_*.png` (byte copy)
- Backup of prior ~2.4:1 plates: `designs/generated_wave_e/backup_2p4_aspect/`

**9-slice (btn shells):** L/R **80**, T/B **36** (past end-cap flats on the 1024-wide plate).

## Other chrome (E5–E8)

Still from Canva zip `Stick Archer (2).zip` (2026-07-19):

| Zip | → File |
|-----|--------|
| 30.png | `hud_shell_charge.png` |
| 31.png | `hud_shell_pill.png` |
| 32.png | `panel_shell_card.png` |
| 33.png | `panel_shell_modal.png` |

## Wiring — which surface updates what

| Surface | How shells appear | Command |
|---------|-------------------|---------|
| **Live MainMenu** (`MainMenu.unity`) | Editor bake reads **Art** Chrome | **`Tools → Design Sync → 4 – Polish MainMenu (v12)`** |
| **Play Mode (any canvas)** | Runtime swap from **Resources** | Automatic via `CLChromePolish` + `UIArtProvider` |
| **Overlay prefabs** (Pause, Settings, Lobby, …) | Prefab kit bake | **`Stick Archer → UI → Build Cricket League Style Prefab Kit`** |

**Important:** rebuilding the prefab kit does **not** change `MainMenu.unity`. The launch menu is scene-baked by VisualOverhaul v12, not an instance of `Screen_MainMenu.prefab`.

**CTA sizing:** MainMenu buttons are **640×160** (exact 4:1 with `btn_shell_*`) using Image **Simple** — not Sliced — so the enamel bevel/gloss is not crushed by 9-slice T/B borders.

**Unity after dropping new shells:** reimport Chrome folders → run **Design Sync / 4** for MainMenu → Play Mode QA → optional prefab kit for overlays.
