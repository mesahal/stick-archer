# Cricket League moodboard — REFERENCE ONLY

**Legal / usage:** Screenshots are for **style study only**. Do **not** copy, crop, or ship Miniclip art. Stick Archer keeps its own archery art; since 2026-11-28 its meta screens use a royal-blue palette (see `DESIGN_CONSISTENCY.md` §2.3).

**Sources:** Google Play public listing screenshots for *Cricket League* (Miniclip), downloaded 2026-07-19 into this folder as `cl_ref_*.jpg`.

**Play Store:** https://play.google.com/store/apps/details?id=com.miniclip.cricketleague

**IGN menu overview:** https://in.ign.com/cricket-league/246008/guide/exploring-the-various-features-of-cricket-league

---

## What “CL professional” means (steal the *principles*, not the art)

From gameplay + meta screenshots:

| Principle | What CL does | Stick Archer translation |
|-----------|--------------|---------------------------|
| **Depth** | Soft gradients, rim highlights, drop shadows — not flat 1-color fills | Paint 9-slice **shells** like the gold coin (bevel + gloss) |
| **Panels** | Semi-transparent deep blue rounded bars that sit *on* the scene | Navy `#0F1421`–`#1F2438` panels with gold hairline / top bevel |
| **CTAs** | Thick glossy pills; orange/green action color; bold white ALL CAPS | Primary blue / success green **painted** button plates + white labels |
| **Hierarchy** | Huge numbers, small all-caps labels, one clear hero CTA | Keep Inter; boost title weight + gold gradient; captions dimmer |
| **Badges** | Circle avatar + thin name pill + glow ring | HUD score circle gold + YOU/RIVAL name; optional portrait later |
| **Meta cards** | Multi-layer crests (icon + frame + banner + glow) | Character cards = framed portrait + painted card shell |
| **Safe periphery** | HUD hugs top; center clear for gameplay | Keep HUD top + charge bottom (already) |

What we **do not** copy: cricket balls, stadium UI layouts, branding, iconographs, exact fonts, bottom-tab home structure.

---

## Gap vs Stick Archer today

| Layer | Stick Archer now | Target |
|-------|------------------|--------|
| Arena / characters / coin / logo | Pack C painted ✓ | Keep |
| Buttons / modal / card / HUD pill | 8px flat gradient strips ✓ kit | Pack-C-quality **chrome shells** |
| Title | TMP flat gold text | Logo emblem hero + lighter wordmark |

---

## Next step (Wave D — Chrome Shells)

Generate **8 PNG shells** in Google Flow → Canva transparent → wire into Unity kit.  
Full prompts: [`../CHROME_SHELL_PROMPTS.md`](../CHROME_SHELL_PROMPTS.md)
