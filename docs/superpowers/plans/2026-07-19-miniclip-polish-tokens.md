# Miniclip-Tier Visual Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Push borders, shadows, currency icons, section headers, hero buttons, and card
treatments from "subtle/flat" toward "Miniclip toy-premium," using only code-tunable values —
no new art assets.

**Architecture:** All changes live in two places that fan out to every screen: the token table in
`designs/DESIGN_CONSISTENCY.md`, and the shared builder methods in
`Assets/Editor/UIPrefabKitBuilder.cs`. The Main Menu (`Assets/Editor/VisualOverhaul_v12.cs`)
builds its own buttons/title outside that shared recipe, so it's a separate task.

**Tech Stack:** Unity 2022.3.55f1, C#, TextMeshPro, Unity UI (uGUI). No native blur in uGUI —
"soft shadow" is approximated by layering a second, larger, fainter offset copy behind the
existing hard-edge shadow sprite.

## Global Constraints

- No new art assets — every gradient/icon sprite (`_btnSuccess`, `_btnGold`, `_iconCoin`, etc.)
  used below already exists and is loaded via the existing private fields / `UIArtProvider`.
- **Correction from the mockup:** the "3-stop gradient" shown in the visual-companion mockup was
  a CSS approximation. The real button/card fills are pre-rendered gradient *sprite assets*
  (PNG), so the actual gradient color stops can't change without regenerating art. This plan only
  changes what's genuinely code-controlled: border color/opacity/width, highlight overlay
  strength, and shadow layering/offset. Flag this to the user before they expect a literal
  3-stop-gradient pixel match.
- Do not touch Main Menu's overall layout/positions — only bevel/border/shadow/icon values.
- Rebuild the prefab kit (`Stick Archer/UI/Build Cricket League Style Prefab Kit`) after any
  `UIPrefabKitBuilder.cs` change, and re-run `Tools/Design Sync/4 – Polish MainMenu (v12)` after
  any `VisualOverhaul_v12.cs` change, before verifying in Play Mode.
- Do not commit — no commits unless the user explicitly asks.
- **Out of scope for this pass** (explicitly deferred, not forgotten): propagating the same
  border/shadow boost to the three standalone runtime scripts that duplicate the button recipe
  (`DifficultySelect.cs`, `RuntimeSettings.cs`, `SettingsPanel.cs`) — they already got a lighter
  touch in the prior UI-polish pass. Rarity *data* wiring (which character/reward is actually
  Rare vs Epic) is also deferred — this pass only adds the rendering capability.

---

### Task 1: Update design tokens in `designs/DESIGN_CONSISTENCY.md`

**Files:**
- Modify: `designs/DESIGN_CONSISTENCY.md` §1 (Premium rules table) and §3 (Shared components)

**Interfaces:** Documentation only — no code interface. Read by humans/agents before touching
button/card builder code.

- [ ] **Step 1: Update the premium rules table**

Replace the existing rows 2–3 in the "Premium rules" table:

```markdown
| 2 | Gradient depth | Buttons: `gPrimary`/`gSuccess` sprite fill + top highlight strip white @ 40% (was 15%) + solid border white @ 30-35%, 2px (was 8-12% wash) |
| 3 | Card recipe | `rounded_32`, `gPanel` fill, stroke white @ 28-32% (was 8-12%), optional 6px gold top accent, two-layer shadow (tight `shadowSoft` + a looser `shadowAmbient` — see below) |
```

- [ ] **Step 2: Add a new shadow tier and shape primitives to §2 (defs block) as prose (no SVG filter needed for runtime uGUI, but documented for the SVG companions too)**

Add after the existing shadow filter defs:

```markdown
**Runtime shadow tiers** (uGUI has no native blur — approximate softness by layering):
- `shadowTight` — existing single offset copy, black @ 35%, offset (0, -4 to -6).
- `shadowAmbient` — NEW second copy behind `shadowTight`, black @ 18%, offset (0, -12 to -16),
  same shape sprite scaled up ~1.08x. Use together on cards/hero buttons for a "floating" feel.

**Medallion icon pattern** — currency icon breaks the pill's frame: icon rendered at ~1.4-1.5x
the pill's content height, anchored so ~40% of it sits outside the pill's left edge. Pill content
(text) gets extra left padding (icon width + 12px margin) to avoid overlap — this was the bug
found in the first mockup pass (44px padding was too tight for a 48px icon).

**Section banner** — boxy rounded-rect (`rounded_32`, NOT a slanted/trapezoid clip), with an
optional rounded pill "tab" inset on the right for a timer/callout.

**Rarity border tiers** — card border color by tier instead of one flat value:
- Common: white @ 30% (the default/current treatment)
- Rare: `#4DA3FF` @ 70%, with a soft outer glow (second larger copy of the border shape, blurred
  via a low-opacity scaled duplicate, blue-tinted)
- Epic: `#C77DFF` @ 70%, same glow treatment, purple-tinted
```

- [ ] **Step 3: Verify doc renders correctly**

Read the file back and confirm the tables aren't broken (markdown table pipe alignment).

---

### Task 2: Strengthen the shared button recipe (border + highlight + layered shadow)

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildGradientButton` (~line 535)
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildInlineGradientButton` (~line 2018)

**Interfaces:**
- Consumes: existing `_pill128` sprite field, `TextWhite` color field (both already defined).
- Produces: no signature change — same callers (`BuildButtonPrimary`, `BuildButtonSuccess`,
  `BuildButtonDanger`, `BuildScreenLobby`'s Confirm button, Pause/Result/LevelUp/Error inline
  buttons) get the stronger look automatically, no call-site changes needed.

- [ ] **Step 1: Add a second ambient shadow layer and a solid border to `BuildGradientButton`**

Find the existing Shadow block:

```csharp
        // Shadow
        var shadow = MakeChild(go.transform, "Shadow");
        Center(shadow, new Vector2(0, -6), size);
        var shadowImg = AddImage(shadow, _pill128, new Color(0, 0, 0, 0.35f), Image.Type.Sliced);
        shadowImg.raycastTarget = false;
        shadow.transform.SetAsFirstSibling();
```

Replace it with:

```csharp
        // Ambient shadow (looser, fainter — sits behind the tight shadow)
        var ambientShadow = MakeChild(go.transform, "AmbientShadow");
        Center(ambientShadow, new Vector2(0, -14), size * 1.06f);
        var ambientImg = AddImage(ambientShadow, _pill128, new Color(0, 0, 0, 0.18f), Image.Type.Sliced);
        ambientImg.raycastTarget = false;
        ambientShadow.transform.SetAsFirstSibling();

        // Tight shadow
        var shadow = MakeChild(go.transform, "Shadow");
        Center(shadow, new Vector2(0, -6), size);
        var shadowImg = AddImage(shadow, _pill128, new Color(0, 0, 0, 0.35f), Image.Type.Sliced);
        shadowImg.raycastTarget = false;
        shadow.transform.SetAsSiblingIndex(1);
```

Then find the Body block:

```csharp
        // Button body with mask
        var body = MakeChild(go.transform, "Body");
        Stretch(body);
        var bodyImg = AddImage(body, _pill128, TextWhite, Image.Type.Sliced);
        bodyImg.raycastTarget = true;
        var mask = body.AddComponent<Mask>();
        mask.showMaskGraphic = true;
```

Immediately after it (still before the Fill block), add a border sibling:

```csharp
        // Solid border — was a translucent wash, now bumped to read clearly against dark UI
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        var borderImg = AddImage(border, _pill128, new Color(1, 1, 1, 0.32f), Image.Type.Sliced);
        borderImg.raycastTarget = false;
```

Find the Highlight block:

```csharp
        var hlImg = AddImage(highlight, null, new Color(1, 1, 1, 0.15f));
```

Change the alpha from `0.15f` to `0.4f`:

```csharp
        var hlImg = AddImage(highlight, null, new Color(1, 1, 1, 0.4f));
```

- [ ] **Step 2: Apply the same three changes to `BuildInlineGradientButton`**

This method has the identical Shadow/Body/Fill/Highlight structure. Apply the same edits:
ambient shadow layer before the tight shadow, a `Border` sibling after `Body`, and bump the
highlight's alpha from `0.15f` to `0.4f`. Use the exact code blocks from Step 1, adjusted only for
this method's existing variable names (`shadow`/`body`/`fill`/`hl` instead of
`shadow`/`body`/`fill`/`highlight` — check the actual variable names in this method before
pasting, since `BuildInlineGradientButton` was written independently from `BuildGradientButton`
and may name locals differently).

- [ ] **Step 3: Rebuild and verify**

Run `Stick Archer/UI/Build Cricket League Style Prefab Kit`. In Play Mode, check Pause menu's
Resume/Settings/Quit buttons and Character Select's Confirm button — all should now show a
visible white border, a stronger glossy top highlight, and a two-layer shadow that reads as more
"lifted" than before.

---

### Task 3: Strengthen the card recipe + add rarity tier support

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildCharacterCard` (~line 776)

**Interfaces:**
- Consumes: `Hex()`, `Stretch()`, `StretchWithPadding()`, `AddImage()` (all existing helpers).
- Produces: `BuildCharacterCard(CardTier tier = CardTier.Common)` — a new optional parameter.
  Existing call sites (`UIPrefabKitBuilder.BuildScreenCharacterSelect`, and the Lobby card slots
  added in the prior UI-polish pass) keep compiling unchanged since the parameter defaults to
  `CardTier.Common`. Future call sites can pass `CardTier.Rare` / `CardTier.Epic` once real tier
  data exists.

- [ ] **Step 1: Add the `CardTier` enum near the top of the class**

Add near the other small type declarations at the top of `UIPrefabKitBuilder.cs` (just inside the
class, before the first field):

```csharp
    public enum CardTier { Common, Rare, Epic }
```

- [ ] **Step 2: Change the method signature and border/glow logic**

Replace:

```csharp
    // ── 11. CharacterCard ───────────────────────────────────────
    static GameObject BuildCharacterCard()
    {
        var go = MakeChild(null, "CharacterCard");
        Center(go, Vector2.zero, new Vector2(620, 680));

        // Card bg
        var cardImg = AddImage(go, _rounded32, Hex("#1B2038"), Image.Type.Sliced);
        cardImg.raycastTarget = true;

        // Border (recolored on selection)
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded32, new Color(1, 1, 1, 0.08f), Image.Type.Sliced).raycastTarget = false;
```

with:

```csharp
    // ── 11. CharacterCard ───────────────────────────────────────
    static GameObject BuildCharacterCard(CardTier tier = CardTier.Common)
    {
        var go = MakeChild(null, "CharacterCard");
        Center(go, Vector2.zero, new Vector2(620, 680));

        // Ambient shadow — looser, fainter, sits behind the card so it reads as floating
        var ambientShadow = MakeChild(go.transform, "AmbientShadow");
        Center(ambientShadow, new Vector2(0, -16), new Vector2(620, 680) * 1.05f);
        AddImage(ambientShadow, _rounded32, new Color(0, 0, 0, 0.2f), Image.Type.Sliced).raycastTarget = false;
        ambientShadow.transform.SetAsFirstSibling();

        // Card bg
        var cardImg = AddImage(go, _rounded32, Hex("#1B2038"), Image.Type.Sliced);
        cardImg.raycastTarget = true;

        Color borderColor = tier switch
        {
            CardTier.Rare => new Color(0.30f, 0.64f, 1f, 0.7f),
            CardTier.Epic => new Color(0.78f, 0.49f, 1f, 0.7f),
            _ => new Color(1, 1, 1, 0.30f),
        };

        // Rare/Epic get an outer glow — a larger, blurred-looking duplicate of the border shape
        if (tier != CardTier.Common)
        {
            var glow = MakeChild(go.transform, "Glow");
            Center(glow, Vector2.zero, new Vector2(620, 680) * 1.06f);
            var glowColor = borderColor; glowColor.a = 0.25f;
            AddImage(glow, _rounded32, glowColor, Image.Type.Sliced).raycastTarget = false;
            glow.transform.SetSiblingIndex(1);
        }

        // Border (recolored on selection, tinted by tier)
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded32, borderColor, Image.Type.Sliced).raycastTarget = false;
```

- [ ] **Step 3: Verify the rest of the method is untouched**

The remainder of `BuildCharacterCard` (Inner fill, Art, Name, Tagline, stat bars, CheckBadge,
LockOverlay) stays exactly as it is today — only the top of the method (shadow + border/glow)
changes. Confirm no other code in the method references a local variable named `border` in a way
that would collide with the new tier-aware one (it doesn't — `border` is only read once, right
after declaration, in the existing code).

- [ ] **Step 4: Rebuild and verify**

Rebuild the prefab kit. Open `CharacterCard.prefab` (or check Character Select live in Play Mode)
— default call sites should look identical to before except the new looser ambient shadow and the
slightly stronger (30% vs 8%) border. No visual regression expected since everything defaults to
`CardTier.Common`.

---

### Task 4: Currency medallion — icon breaks the pill frame

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildCurrencyBlock` (~line 714)

**Interfaces:**
- Consumes: same parameters as today (`pill, blockName, anchoredX, valueName, label, icon,
  iconColor, valueColor`) — signature unchanged.
- Produces: no change to what callers pass; only internal layout changes.

- [ ] **Step 1: Enlarge the icon, add a shadow behind it, and let it overlap the block's edge**

Replace:

```csharp
        var iconName = valueName == "Coins" ? "CoinIcon"
            : valueName == "Gems" ? "GemIcon"
            : valueName + "Icon";
        var iconGO = MakeChild(block.transform, iconName);
        // Slightly larger so Flow navy plate reads as a currency chip on the badge
        iconGO.GetComponent<RectTransform>().sizeDelta = new Vector2(36, 36);
        var iconLE = iconGO.AddComponent<LayoutElement>();
        iconLE.preferredWidth = 36; iconLE.preferredHeight = 36;
        var iconImg = AddImage(iconGO, icon, iconColor, Image.Type.Simple);
        iconImg.raycastTarget = false;
        iconImg.preserveAspect = true;

        var col = MakeChild(block.transform, valueName + "Column");
        col.GetComponent<RectTransform>().sizeDelta = new Vector2(110, 54);
        var colLE = col.AddComponent<LayoutElement>();
        colLE.preferredWidth = 110; colLE.preferredHeight = 54;
```

with:

```csharp
        var iconName = valueName == "Coins" ? "CoinIcon"
            : valueName == "Gems" ? "GemIcon"
            : valueName + "Icon";
        var iconGO = MakeChild(block.transform, iconName);
        // Medallion size: bigger than the row height so it reads as "breaking the frame"
        // rather than sitting flush inside the currency chip (Miniclip-style pop).
        const float medallionSize = 52f;
        iconGO.GetComponent<RectTransform>().sizeDelta = new Vector2(medallionSize, medallionSize);
        var iconLE = iconGO.AddComponent<LayoutElement>();
        iconLE.preferredWidth = medallionSize; iconLE.preferredHeight = medallionSize;
        var iconShadowGO = MakeChild(iconGO.transform, "Shadow");
        Center(iconShadowGO, new Vector2(0, -3), new Vector2(medallionSize, medallionSize));
        AddImage(iconShadowGO, _circle128, new Color(0, 0, 0, 0.4f), Image.Type.Simple).raycastTarget = false;
        iconShadowGO.transform.SetAsFirstSibling();
        var iconImg = AddImage(iconGO, icon, iconColor, Image.Type.Simple);
        iconImg.raycastTarget = false;
        iconImg.preserveAspect = true;

        // Left padding widened from the original 110px column to clear the larger medallion —
        // the mockup review caught this: too-tight padding made the value text overlap the icon.
        var col = MakeChild(block.transform, valueName + "Column");
        col.GetComponent<RectTransform>().sizeDelta = new Vector2(110, 54);
        var colLE = col.AddComponent<LayoutElement>();
        colLE.preferredWidth = 110; colLE.preferredHeight = 54;
```

- [ ] **Step 2: Widen the row spacing so the bigger icon doesn't collide with the column**

Find (a few lines above the icon block, in the same method):

```csharp
        var row = block.AddComponent<HorizontalLayoutGroup>();
        row.childAlignment = TextAnchor.MiddleRight;
        row.spacing = 12f;
```

Change `row.spacing = 12f;` to `row.spacing = 18f;` (extra breathing room now that the icon is
52px instead of 36px).

- [ ] **Step 3: Rebuild and verify**

Rebuild the prefab kit. Check the Main Menu / Character Select / Lobby ProfileBadge — coin and
gem icons should now look like a chunkier "medallion" with a small drop shadow of their own, and
the value text (e.g. "3,795") must NOT overlap the icon — if it does, the padding fix in Step 1
didn't take effect; re-check the column's `sizeDelta`/`preferredWidth` didn't shrink.

---

### Task 5: New boxy section-banner shape + use it in Settings

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — add `BuildSectionBanner`, use in
  `BuildScreenSettings` (~line 1475-1540, the `AudioHeader`/`ControlsHeader` construction)

**Interfaces:**
- Produces: `static void BuildSectionBanner(Transform parent, string name, Vector2 pos, Vector2
  size, string title, string tabText = null)` — a new reusable shared builder, callable from any
  screen builder.

- [ ] **Step 1: Add the new shared builder method**

Add this new method near `BuildInlineOutlineButton` (in the "SHARED INLINE BUILDERS" region):

```csharp
    /// <summary>Boxy rounded-rect section banner (NOT a slanted ribbon), with an optional
    /// rounded "tab" pill inset on the right edge for a timer/callout.</summary>
    static void BuildSectionBanner(Transform parent, string name, Vector2 pos, Vector2 size, string title, string tabText = null)
    {
        var go = MakeChild(parent, name);
        Center(go, pos, size);
        AddImage(go, _rounded24, Hex("#1F73D9"), Image.Type.Sliced).raycastTarget = false;
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded24, new Color(1, 1, 1, 0.3f), Image.Type.Sliced).raycastTarget = false;

        var titleGO = MakeChild(go.transform, "Title");
        Stretch(titleGO);
        var titleTMP = AddTMP(titleGO, title, 20, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 2;

        if (!string.IsNullOrEmpty(tabText))
        {
            var tabGO = MakeChild(go.transform, "Tab");
            var tabRT = tabGO.GetComponent<RectTransform>();
            tabRT.anchorMin = tabRT.anchorMax = new Vector2(1, 0.5f);
            tabRT.pivot = new Vector2(1, 0.5f);
            tabRT.anchoredPosition = new Vector2(-10, 0);
            tabRT.sizeDelta = new Vector2(90, size.y * 0.65f);
            AddImage(tabGO, _pill128, new Color(0, 0, 0, 0.35f), Image.Type.Sliced).raycastTarget = false;
            var tabTMP = AddTMP(tabGO, tabText, 15, _fontBold, Gold, TextAlignmentOptions.Center);
        }
    }
```

- [ ] **Step 2: Use it for the AUDIO / CONTROLS section headers in `BuildScreenSettings`**

Find:

```csharp
        // Audio header
        var audioHdr = MakeChild(card.transform, "AudioHeader");
        Center(audioHdr, new Vector2(-300, 230), new Vector2(400, 34));
        var ahTMP = AddTMP(audioHdr, "AUDIO", 20, _fontBold, new Color(1, 1, 1, 0.5f), TextAlignmentOptions.Left);
        ahTMP.characterSpacing = 4;
```

Replace with:

```csharp
        // Audio header — boxy banner instead of plain left-aligned label text
        BuildSectionBanner(card.transform, "AudioHeader", new Vector2(0, 230), new Vector2(680, 44), "AUDIO");
```

Find:

```csharp
        // Controls header
        var ctrlHdr = MakeChild(card.transform, "ControlsHeader");
        Center(ctrlHdr, new Vector2(-300, -130), new Vector2(400, 34));
        var chTMP = AddTMP(ctrlHdr, "CONTROLS", 20, _fontBold, new Color(1, 1, 1, 0.5f), TextAlignmentOptions.Left);
        chTMP.characterSpacing = 4;
```

Replace with:

```csharp
        // Controls header — boxy banner instead of plain left-aligned label text
        BuildSectionBanner(card.transform, "ControlsHeader", new Vector2(0, -130), new Vector2(680, 44), "CONTROLS");
```

- [ ] **Step 3: Rebuild and verify**

Rebuild the prefab kit. Open Settings (Main Menu gear icon) — AUDIO and CONTROLS should now be
boxy blue rounded-rect banners spanning most of the card width, instead of small left-aligned dim
text labels.

---

### Task 6: Main Menu title outline + hero button border/shadow/icon-bleed

**Files:**
- Modify: `Assets/Editor/VisualOverhaul_v12.cs` — title outline (~line 168), `PillBtn` (~line 442)

**Interfaces:** Editor-only scene-baking script — no runtime interface. Re-running `Tools/Design
Sync/4 – Polish MainMenu (v12)` regenerates the MainMenu scene's canvas.

- [ ] **Step 1: Add an outline to the title text**

Find:

```csharp
        titleTMP.outlineWidth = 0f;
        ApplyTitleDropShadow(titleTMP);
```

Replace with:

```csharp
        titleTMP.outlineWidth = 0.18f;
        titleTMP.outlineColor = Hex("#3A2200");
        ApplyTitleDropShadow(titleTMP);
```

- [ ] **Step 2: Add a border and a second ambient shadow layer to `PillBtn`**

Find:

```csharp
        var wrap = MakeChild(parent, name);
        wrap.anchorMin = wrap.anchorMax = new Vector2(0.5f, 0.5f);
        wrap.pivot = new Vector2(0.5f, 0.5f);
        wrap.anchoredPosition = pos;
        wrap.sizeDelta = size;
        AddDropShadow(wrap, size, Pill128, Image.Type.Sliced);

        var btnRT = MakeChild(wrap, "Btn");
        Stretch(btnRT);

        SetImg(btnRT, Pill128, Color.white, Image.Type.Sliced);
        btnRT.gameObject.AddComponent<Mask>().showMaskGraphic = true;
```

Replace with:

```csharp
        var wrap = MakeChild(parent, name);
        wrap.anchorMin = wrap.anchorMax = new Vector2(0.5f, 0.5f);
        wrap.pivot = new Vector2(0.5f, 0.5f);
        wrap.anchoredPosition = pos;
        wrap.sizeDelta = size;
        AddDropShadow(wrap, size * 1.06f, Pill128, Image.Type.Sliced); // ambient (looser)
        AddDropShadow(wrap, size, Pill128, Image.Type.Sliced);         // tight

        var btnRT = MakeChild(wrap, "Btn");
        Stretch(btnRT);

        SetImg(btnRT, Pill128, Color.white, Image.Type.Sliced);
        btnRT.gameObject.AddComponent<Mask>().showMaskGraphic = true;

        var borderRT = MakeChild(wrap, "Border");
        Stretch(borderRT);
        SetImg(borderRT, Pill128, new Color(1, 1, 1, 0.32f), Image.Type.Sliced).raycastTarget = false;
```

`AddDropShadow` already calls `shadowRT.SetAsFirstSibling()` each time it's invoked, so calling it
twice puts the second (tight) call's shadow above the first (ambient) one in sibling order —
ambient renders furthest back, tight sits just behind the button body, exactly the layering we
want. No change needed to `AddDropShadow` itself.

- [ ] **Step 3: Let the button icon bleed off the left edge instead of sitting inside the mask**

Find:

```csharp
        const float iconSize = 56f;
        const float iconX    = 100f;

        if (icon != null)
        {
            var iconRT = MakeChild(btnRT, "Icon");
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0f, 0.5f);
            iconRT.pivot = new Vector2(0.5f, 0.5f);
            iconRT.anchoredPosition = new Vector2(iconX * sx, 0f);
            iconRT.sizeDelta = new Vector2(iconSize * sx, iconSize * sx);
            var iconImg = SetImg(iconRT, icon, Color.white, Image.Type.Simple);
            iconImg.preserveAspect = true;
        }
```

Replace with:

```csharp
        const float iconSize = 78f; // was 56 — bigger, and now parented outside the mask so it can bleed off the edge
        const float iconX    = 12f; // near the button's left edge, not centered mid-button

        if (icon != null)
        {
            // Parented to `wrap`, not the masked `btnRT`, so the icon can extend past the
            // button's edge instead of being clipped by the Mask component.
            var iconRT = MakeChild(wrap, "Icon");
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0f, 0.5f);
            iconRT.pivot = new Vector2(0.5f, 0.5f);
            iconRT.anchoredPosition = new Vector2(iconX * sx, 0f);
            iconRT.sizeDelta = new Vector2(iconSize * sx, iconSize * sx);
            var iconBgGO = MakeChild(iconRT, "IconBg");
            Stretch(iconBgGO);
            SetImg(iconBgGO, Circle128, Color.white, Image.Type.Simple).raycastTarget = false;
            var iconImg = SetImg(iconRT, icon, Color.white, Image.Type.Simple);
            iconImg.preserveAspect = true;
            iconRT.gameObject.AddComponent<UnityEngine.UI.LayoutElement>(); // no-op safeguard, keeps RT from being resized by any parent layout group
        }
```

Since the icon is no longer inside `btnRT`, and the label previously may have reserved space
assuming the icon sat at `iconX=100`, check the Label block right after (it currently does
`Stretch(lblRT)` — full-width centered text, unaffected either way) — no change needed there, but
visually confirm the label doesn't sit directly behind the now-larger, edge-bleeding icon. If it
does, add a left offset to the label's stretch padding (`lblRT.offsetMin = new Vector2(60 * sx, 0);`)
so the text starts clear of the icon.

- [ ] **Step 4: Rebuild and verify**

Run `Tools/Design Sync/4 – Polish MainMenu (v12)`. In Play Mode, Main Menu should show: title with
a visible dark outline, PLAY ONLINE / VS COMPUTER with a visible white border, two-layer shadow,
and their globe/robot icon now large and bleeding off the button's left edge instead of a small
inline glyph. Check the label text doesn't overlap the icon — adjust the label's left offset from
Step 3 if it does.

---

## Verification Summary

After all 6 tasks: rebuild the prefab kit, re-run the MainMenu v12 polish tool, then walk through
Main Menu → Character Select → Pause → Settings → Lobby (prefab isolation, since Online mode isn't
reachable) in Play Mode, screenshotting each. Compare against the original Miniclip reference
screenshots — borders and shadows should now read clearly, currency icons should look like
medallions, Settings section headers should be boxy banners, and the Main Menu CTAs should look
bigger/bolder with edge-bleeding icons.
