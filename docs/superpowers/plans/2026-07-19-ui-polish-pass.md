# UI Polish Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring Difficulty Select, the Settings modal, the Error modal's Retry button, and the
Lobby's player card slots up to the same gradient-button/card visual recipe already used by
Main Menu, Character Select, Pause, Rewards, Level Up, and Results.

**Architecture:** No new systems — extend the existing button/card builders already in
`Assets/Editor/UIPrefabKitBuilder.cs` (editor-time prefab generation) and
`Assets/Scripts/UI/DifficultySelect.cs` (runtime-built overlay). Both already have access to the
same gradient sprites via `UIArtProvider` (runtime) / private `_btn*` fields (editor).

**Tech Stack:** Unity 2022.3.55f1, C#, TextMeshPro, Unity UI (uGUI). No test framework exists in
this project (see `Documentation/ARCHITECTURE.md` §13) — verification is manual Play Mode /
prefab-isolation inspection instead of automated tests.

## Global Constraints

- No new art assets — reuse `_btnPrimary`/`_btnSuccess`/`_btnGold`/`_btnDanger` gradient sprites
  and the `BuildCharacterCard` frame that already exist.
- Minimal diffs — match existing code style in each file (see `docs/CONTRIBUTING.md`).
- Do not touch Main Menu, Character Select, Pause, Rewards, Level Up, or Results screens.
- After any `UIPrefabKitBuilder.cs` change, the prefab kit must be rebuilt via
  `Stick Archer/UI/Build Cricket League Style Prefab Kit` in the Unity Editor before it's visible.
- Do not commit — this repo's rule (`docs/CONTRIBUTING.md`, `designs/CLAUDE_HANDOFF_2026-07-19.md`)
  is no commits unless the user explicitly asks.

---

### Task 1: Difficulty Select — gradient button recipe

**Files:**
- Modify: `Assets/Scripts/UI/DifficultySelect.cs:66-92` (`BuildOption` method and its call sites)
- Modify: `Assets/Scripts/UI/DifficultySelect.cs:60-61` (Back button)

**Interfaces:**
- Consumes: `UIArtProvider.Pill128`, `UIArtProvider.BtnSuccess`, `UIArtProvider.BtnGold`,
  `UIArtProvider.BtnDanger` (existing gradient sprites), `UIDesignSystem.Success/Gold/Danger`
  (existing colors), `UIFontProvider.ExtraBold/Medium/Bold` (existing font accessors).
- Produces: nothing consumed elsewhere — this is a leaf runtime overlay.

- [ ] **Step 1: Replace `BuildOption` with the Shadow/Body/Fill/Highlight recipe**

Replace the existing `BuildOption` method body with:

```csharp
    void BuildOption(Transform canvas, Vector2 pos, string label, string desc, Sprite gradient, GameMode.AIDifficulty diff)
    {
        var btnGo = new GameObject(label + "Btn", typeof(RectTransform));
        btnGo.transform.SetParent(canvas, false);
        var rt = btnGo.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = new Vector2(620, 110);
        rt.anchoredPosition = pos;

        // Shadow
        var shadow = new GameObject("Shadow", typeof(RectTransform));
        shadow.transform.SetParent(btnGo.transform, false);
        var shadowRt = shadow.GetComponent<RectTransform>();
        shadowRt.anchorMin = shadowRt.anchorMax = new Vector2(0.5f, 0.5f);
        shadowRt.sizeDelta = new Vector2(620, 110);
        shadowRt.anchoredPosition = new Vector2(0, -5);
        var shadowImg = shadow.AddComponent<Image>();
        shadowImg.sprite = UIArtProvider.Pill128;
        shadowImg.type = Image.Type.Sliced;
        shadowImg.color = new Color(0, 0, 0, 0.35f);
        shadowImg.raycastTarget = false;

        // Body (masked) + gradient fill + top highlight
        var body = new GameObject("Body", typeof(RectTransform));
        body.transform.SetParent(btnGo.transform, false);
        var bodyRt = body.GetComponent<RectTransform>();
        bodyRt.anchorMin = Vector2.zero; bodyRt.anchorMax = Vector2.one;
        bodyRt.offsetMin = bodyRt.offsetMax = Vector2.zero;
        var bodyImg = body.AddComponent<Image>();
        bodyImg.sprite = UIArtProvider.Pill128;
        bodyImg.type = Image.Type.Sliced;
        bodyImg.color = Color.white;
        body.AddComponent<Mask>().showMaskGraphic = true;

        var fill = new GameObject("Fill", typeof(RectTransform));
        fill.transform.SetParent(body.transform, false);
        var fillRt = fill.GetComponent<RectTransform>();
        fillRt.anchorMin = Vector2.zero; fillRt.anchorMax = Vector2.one;
        fillRt.offsetMin = fillRt.offsetMax = Vector2.zero;
        var fillImg = fill.AddComponent<Image>();
        fillImg.sprite = gradient;
        fillImg.color = Color.white;
        fillImg.raycastTarget = false;

        var highlight = new GameObject("Highlight", typeof(RectTransform));
        highlight.transform.SetParent(body.transform, false);
        var hlRt = highlight.GetComponent<RectTransform>();
        hlRt.anchorMin = new Vector2(0, 0.65f); hlRt.anchorMax = Vector2.one;
        hlRt.offsetMin = hlRt.offsetMax = Vector2.zero;
        var hlImg = highlight.AddComponent<Image>();
        hlImg.color = new Color(1, 1, 1, 0.15f);
        hlImg.raycastTarget = false;

        var btn = btnGo.AddComponent<Button>();
        btn.targetGraphic = bodyImg;
        btn.onClick.AddListener(() => OnPick(diff));

        var name = NewText(btnGo.transform, "Name", new Vector2(-140, 22), new Vector2(420, 50), label,
            40f, UIFontProvider.ExtraBold, Color.white, TextAlignmentOptions.Left);
        name.characterSpacing = 3f;
        NewText(btnGo.transform, "Desc", new Vector2(-140, -26), new Vector2(420, 36), desc,
            21f, UIFontProvider.Medium, new Color(1, 1, 1, 0.85f), TextAlignmentOptions.Left);
    }
```

Note the label/desc text moves from `36` to `-140` x-offset and narrows from `560` to `420` wide
because the accent-stripe layout (left-aligned at x=36) is gone — text is now horizontally
centered-left within the solid gradient pill, matching how `BuildInlineGradientButton` labels
buttons elsewhere.

- [ ] **Step 2: Update the three `BuildOption` call sites to pass a gradient sprite instead of a color**

In `Build(Transform canvas)`, replace:

```csharp
        BuildOption(canvas, new Vector2(0, 110), "EASY", "Relaxed · the computer misses a lot",
            UIDesignSystem.Success, GameMode.AIDifficulty.Easy);
        BuildOption(canvas, new Vector2(0, -20), "MEDIUM", "Balanced · a fair fight",
            UIDesignSystem.Gold, GameMode.AIDifficulty.Normal);
        BuildOption(canvas, new Vector2(0, -150), "HARD", "Ruthless · sharp aim, fast shots",
            UIDesignSystem.Danger, GameMode.AIDifficulty.Hard);
```

with:

```csharp
        BuildOption(canvas, new Vector2(0, 110), "EASY", "Relaxed · the computer misses a lot",
            UIArtProvider.BtnSuccess, GameMode.AIDifficulty.Easy);
        BuildOption(canvas, new Vector2(0, -20), "MEDIUM", "Balanced · a fair fight",
            UIArtProvider.BtnGold, GameMode.AIDifficulty.Normal);
        BuildOption(canvas, new Vector2(0, -150), "HARD", "Ruthless · sharp aim, fast shots",
            UIArtProvider.BtnDanger, GameMode.AIDifficulty.Hard);
```

- [ ] **Step 3: Give the Back button the same shadow/body treatment via `NewButton`**

Replace the existing `NewButton` helper body (used only by Back) so it also gets a shadow and
sliced pill body instead of a flat `Image`:

```csharp
    Button NewButton(Transform parent, string name, Vector2 pos, Vector2 size, string label, Color color, Action onClick)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = size; rt.anchoredPosition = pos;

        var shadow = new GameObject("Shadow", typeof(RectTransform));
        shadow.transform.SetParent(go.transform, false);
        var shadowRt = shadow.GetComponent<RectTransform>();
        shadowRt.anchorMin = shadowRt.anchorMax = new Vector2(0.5f, 0.5f);
        shadowRt.sizeDelta = size; shadowRt.anchoredPosition = new Vector2(0, -4);
        var shadowImg = shadow.AddComponent<Image>();
        shadowImg.sprite = UIArtProvider.Pill128;
        shadowImg.type = Image.Type.Sliced;
        shadowImg.color = new Color(0, 0, 0, 0.3f);
        shadowImg.raycastTarget = false;

        var img = go.AddComponent<Image>();
        img.sprite = UIArtProvider.Pill128;
        img.type = Image.Type.Sliced;
        img.color = color;
        var btn = go.AddComponent<Button>();
        btn.targetGraphic = img;
        btn.onClick.AddListener(() => onClick?.Invoke());
        var t = NewText(go.transform, "Label", Vector2.zero, size, label, 28f,
            UIFontProvider.Bold, Color.white, TextAlignmentOptions.Center);
        t.characterSpacing = 2f;
        return btn;
    }
```

The existing call site (`NewButton(canvas, "BackBtn", new Vector2(0, -300), new Vector2(260, 80),
"BACK", UIDesignSystem.HexColor("#1F2438", 0.95f), OnBack);`) is unchanged — it already passes a
flat color, which now just renders behind a shadow instead of flat.

- [ ] **Step 4: Verify in Unity**

In the Editor: enter Play Mode, MainMenu → VS COMPUTER → the difficulty picker should now show
three gradient pill buttons (green/gold/red) with drop shadows and a glossy top highlight, plus a
shadowed Back button. Screenshot and compare against the Pause menu's button style for
consistency.

---

### Task 2: Settings screen — gradient sliders, toggles, and Reset button

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildInlineSlider` (~line 1965)
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildScreenSettings`'s toggle and Reset button
  construction (~lines 1531-1572)

**Interfaces:**
- Consumes: existing private fields `_pill128`, `_pillBar`, `_circle128`, `_btnDanger`, `Gold`,
  `Success`, `Danger`, `TextWhite` already defined in `UIPrefabKitBuilder.cs`.
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Add a shadow and gradient fill to `BuildInlineSlider`**

Replace the existing `BuildInlineSlider` body with a version that adds a `Shadow` sibling behind
`Background` and swaps the flat `Gold` fill color for the `_btnGold` gradient sprite, and gives
`Handle` a small shadow of its own:

```csharp
    static void BuildInlineSlider(Transform parent, float value)
    {
        var sliderGO = MakeChild(parent, "Slider");
        Stretch(sliderGO);
        var slider = sliderGO.AddComponent<Slider>();

        var shadow = MakeChild(sliderGO.transform, "Shadow");
        var shadowRT = shadow.GetComponent<RectTransform>();
        shadowRT.anchorMin = new Vector2(0, 0.2f);
        shadowRT.anchorMax = new Vector2(1, 0.8f);
        shadowRT.offsetMin = new Vector2(0, -3); shadowRT.offsetMax = new Vector2(0, -3);
        AddImage(shadow, _pillBar, new Color(0, 0, 0, 0.3f), Image.Type.Sliced).raycastTarget = false;

        var bg = MakeChild(sliderGO.transform, "Background");
        var bgRT = bg.GetComponent<RectTransform>();
        bgRT.anchorMin = new Vector2(0, 0.2f);
        bgRT.anchorMax = new Vector2(1, 0.8f);
        bgRT.offsetMin = bgRT.offsetMax = Vector2.zero;
        AddImage(bg, _pillBar, Hex("#0F1421"), Image.Type.Sliced).raycastTarget = true;

        var fillArea = MakeChild(sliderGO.transform, "Fill Area");
        var fillAreaRT = fillArea.GetComponent<RectTransform>();
        fillAreaRT.anchorMin = new Vector2(0, 0.2f);
        fillAreaRT.anchorMax = new Vector2(1, 0.8f);
        fillAreaRT.offsetMin = new Vector2(8, 0);
        fillAreaRT.offsetMax = new Vector2(-8, 0);

        var fill = MakeChild(fillArea.transform, "Fill");
        var fillRT = fill.GetComponent<RectTransform>();
        fillRT.anchorMin = Vector2.zero;
        fillRT.anchorMax = Vector2.one;
        fillRT.offsetMin = fillRT.offsetMax = Vector2.zero;
        AddImage(fill, _btnGold, TextWhite).raycastTarget = false;

        var handleArea = MakeChild(sliderGO.transform, "Handle Slide Area");
        var handleAreaRT = handleArea.GetComponent<RectTransform>();
        handleAreaRT.anchorMin = Vector2.zero;
        handleAreaRT.anchorMax = Vector2.one;
        handleAreaRT.offsetMin = new Vector2(10, 0);
        handleAreaRT.offsetMax = new Vector2(-10, 0);

        var handleShadow = MakeChild(handleArea.transform, "HandleShadow");
        var hsRT = handleShadow.GetComponent<RectTransform>();
        hsRT.anchorMin = hsRT.anchorMax = new Vector2(0, 0.5f);
        hsRT.pivot = new Vector2(0.5f, 0.5f);
        hsRT.sizeDelta = new Vector2(28, 28);
        hsRT.anchoredPosition = new Vector2(0, -2);
        AddImage(handleShadow, _circle128, new Color(0, 0, 0, 0.35f), Image.Type.Simple).raycastTarget = false;

        var handle = MakeChild(handleArea.transform, "Handle");
        var handleRT = handle.GetComponent<RectTransform>();
        handleRT.anchorMin = handleRT.anchorMax = new Vector2(0, 0.5f);
        handleRT.pivot = new Vector2(0.5f, 0.5f);
        handleRT.sizeDelta = new Vector2(28, 28);
        var handleImg = AddImage(handle, _circle128, TextWhite, Image.Type.Simple);
        handleImg.raycastTarget = true;

        slider.fillRect = fillRT;
        slider.handleRect = handleRT;
        slider.targetGraphic = handleImg;
        slider.value = value;
    }
```

(The last three lines — `slider.fillRect`/`handleRect`/`targetGraphic`/`value` — already existed
in the method; keep whatever follows them in the current file unchanged.)

- [ ] **Step 2: Add shadow + gradient fill to the Mute and Aim Assist toggles**

Replace the Mute toggle block in `BuildScreenSettings`:

```csharp
        var muteToggle = MakeChild(card.transform, "MuteToggle");
        Center(muteToggle, new Vector2(276, -55), new Vector2(96, 44));
        var muteShadow = MakeChild(muteToggle.transform, "Shadow");
        Center(muteShadow, new Vector2(0, -3), new Vector2(96, 44));
        AddImage(muteShadow, _pill128, new Color(0, 0, 0, 0.3f), Image.Type.Sliced).raycastTarget = false;
        AddImage(muteToggle, _pill128, Hex("#3A3F52"), Image.Type.Sliced).raycastTarget = true;
        var muteHighlight = MakeChild(muteToggle.transform, "Highlight");
        var mhRT = muteHighlight.GetComponent<RectTransform>();
        mhRT.anchorMin = new Vector2(0, 0.6f); mhRT.anchorMax = Vector2.one;
        mhRT.offsetMin = mhRT.offsetMax = Vector2.zero;
        AddImage(muteHighlight, null, new Color(1, 1, 1, 0.12f)).raycastTarget = false;
        var muteKnob = MakeChild(muteToggle.transform, "Knob");
        Center(muteKnob, new Vector2(-26, 0), new Vector2(34, 34));
        AddImage(muteKnob, _circle128, TextWhite, Image.Type.Simple);
```

and the Aim Assist toggle block:

```csharp
        var aimToggle = MakeChild(card.transform, "AimAssistToggle");
        Center(aimToggle, new Vector2(276, -195), new Vector2(96, 44));
        var aimShadow = MakeChild(aimToggle.transform, "Shadow");
        Center(aimShadow, new Vector2(0, -3), new Vector2(96, 44));
        AddImage(aimShadow, _pill128, new Color(0, 0, 0, 0.3f), Image.Type.Sliced).raycastTarget = false;
        AddImage(aimToggle, _pill128, Success, Image.Type.Sliced).raycastTarget = true;
        var aimHighlight = MakeChild(aimToggle.transform, "Highlight");
        var ahRT2 = aimHighlight.GetComponent<RectTransform>();
        ahRT2.anchorMin = new Vector2(0, 0.6f); ahRT2.anchorMax = Vector2.one;
        ahRT2.offsetMin = ahRT2.offsetMax = Vector2.zero;
        AddImage(aimHighlight, null, new Color(1, 1, 1, 0.15f)).raycastTarget = false;
        var aimKnob = MakeChild(aimToggle.transform, "Knob");
        Center(aimKnob, new Vector2(26, 0), new Vector2(34, 34));
        AddImage(aimKnob, _circle128, TextWhite, Image.Type.Simple);
```

- [ ] **Step 3: Fix Reset Progress contrast by using the Danger gradient**

Replace:

```csharp
        var resetGO = MakeChild(card.transform, "ResetBtn");
        Center(resetGO, new Vector2(0, -285), new Vector2(360, 70));
        var resetImg = AddImage(resetGO, _pill128, Hex("#2A1722"), Image.Type.Sliced);
        resetImg.raycastTarget = true;
        var resetBtn = resetGO.AddComponent<Button>();
        resetBtn.targetGraphic = resetImg;
        var resetLbl = MakeChild(resetGO.transform, "Label");
        Stretch(resetLbl);
        AddTMP(resetLbl, "RESET PROGRESS", 26, _fontBold, Danger, TextAlignmentOptions.Center);
```

with:

```csharp
        var resetGO = MakeChild(card.transform, "ResetBtn");
        Center(resetGO, new Vector2(0, -285), new Vector2(360, 70));
        BuildInlineGradientButton(resetGO, _btnDanger, "RESET PROGRESS", null);
```

- [ ] **Step 4: Verify in Unity**

Rebuild the prefab kit (`Stick Archer/UI/Build Cricket League Style Prefab Kit`), then in Play
Mode open Pause → Settings. Sliders should show a gradient gold fill with a drop shadow behind the
track and handle; both toggles should look like glossy pill switches, not flat rectangles; "Reset
Progress" should read as a solid red gradient button, clearly visible against the dark card.

---

### Task 3: Error modal — Retry button visual weight

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildScreenErrorModal` (~line 1749-1752)

**Interfaces:**
- Consumes: `BuildInlineGradientButton` (already defined in the same file), `_btnGold` (existing
  field).
- Produces: nothing consumed elsewhere.

- [ ] **Step 1: Swap the outline button for a gradient button**

Replace:

```csharp
        // Retry button (inactive by default)
        var retryGO = MakeChild(card.transform, "RetryButton");
        Center(retryGO, new Vector2(120, -180), new Vector2(260, 80));
        BuildInlineOutlineButton(retryGO, "RETRY");
        retryGO.SetActive(false);
```

with:

```csharp
        // Retry button (inactive by default)
        var retryGO = MakeChild(card.transform, "RetryButton");
        Center(retryGO, new Vector2(120, -180), new Vector2(260, 80));
        BuildInlineGradientButton(retryGO, _btnGold, "RETRY", null);
        retryGO.SetActive(false);
```

Gold (not Danger) is used so Retry doesn't visually clash with the modal's existing red
`TopAccent` warning stripe, while still having the same shadow/gradient/highlight weight as `OkButton` (`_btnPrimary`).

- [ ] **Step 2: Verify in Unity**

Rebuild the prefab kit. `RetryButton` is inactive by default (`SetActive(false)`), so to inspect
it: open `Assets/Art/UI/Prefabs/Screens/Screen_ErrorModal.prefab` in Prefab Mode, select
`Card/RetryButton` in the Hierarchy, and toggle it active in the Inspector to preview — it should
now show the same Shadow/Body/Fill/Highlight structure as `OkButton` right next to it, in gold.
Toggle it back to inactive before exiting Prefab Mode (or discard changes) so the shipped default
is unchanged.

---

### Task 4: Lobby — populated character cards instead of empty slots

**Files:**
- Modify: `Assets/Editor/UIPrefabKitBuilder.cs` — `BuildScreenLobby` (~lines 1305-1310)

**Interfaces:**
- Consumes: `BuildCharacterCard()` (already defined in the same file, returns a `GameObject` with
  children `Border`, `Inner/Art`, `Inner/Name`, `Inner/Tagline`, `Inner/Speed`/`Inner/Power` stat
  bars, `CheckBadge`, `LockOverlay`).
- Produces: `Screen_Lobby`'s `YouCardSlot`/`OpponentCardSlot` will now each contain a full
  `CharacterCard` hierarchy instead of being empty — any runtime script that populates the lobby
  (search `Assets/Scripts` for `YouCardSlot`/`OpponentCardSlot` before wiring, since none currently
  exists) should target `YouCardSlot/Inner/Art` (Image) and `YouCardSlot/Inner/Name` (TMP) the same
  way `RuntimeCharacterSelect` populates `CharacterCard` on the Character Select screen.

- [ ] **Step 1: Replace the empty slot GameObjects with populated card frames**

Replace:

```csharp
        // Player card slots
        var youCard = MakeChild(go.transform, "YouCardSlot");
        Center(youCard, new Vector2(-380, -40), new Vector2(560, 640));

        var oppCard = MakeChild(go.transform, "OpponentCardSlot");
        Center(oppCard, new Vector2(380, -40), new Vector2(560, 640));
```

with:

```csharp
        // Player card slots — reuse the Character Select card frame so Lobby doesn't
        // show bare empty rects while waiting to find an opponent.
        var youCard = BuildCharacterCard();
        youCard.name = "YouCardSlot";
        youCard.transform.SetParent(go.transform, false);
        Center(youCard, new Vector2(-380, -40), new Vector2(560, 640));
        youCard.transform.Find("CheckBadge")?.gameObject.SetActive(false);
        youCard.transform.Find("LockOverlay")?.gameObject.SetActive(false);

        var oppCard = BuildCharacterCard();
        oppCard.name = "OpponentCardSlot";
        oppCard.transform.SetParent(go.transform, false);
        Center(oppCard, new Vector2(380, -40), new Vector2(560, 640));
        oppCard.transform.Find("CheckBadge")?.gameObject.SetActive(false);
        oppCard.transform.Find("LockOverlay")?.gameObject.SetActive(false);
        // Opponent's identity isn't known until matched — show a waiting state by default.
        var oppNameTMP = oppCard.transform.Find("Inner/Name")?.GetComponent<TextMeshProUGUI>();
        if (oppNameTMP != null) oppNameTMP.text = "WAITING...";
        var oppTaglineTMP = oppCard.transform.Find("Inner/Tagline")?.GetComponent<TextMeshProUGUI>();
        if (oppTaglineTMP != null) oppTaglineTMP.text = "";
```

- [ ] **Step 2: Verify in Unity**

Rebuild the prefab kit. Open `Screen_Lobby.prefab` in Prefab Mode (Photon lobby isn't reachable
from Practice mode, so isolation preview is the practical check here): both slots should now show
the full rounded-card frame with border, name, and stat bars, matching Character Select's look,
with the opponent card reading "WAITING..." until a real wiring script fills it in later (that
wiring is explicitly out of scope for this pass — this task only fixes the visual, per the design
doc's approach section).

---

## Verification Summary

After all 4 tasks: rebuild the prefab kit once via `Stick Archer/UI/Build Cricket League Style
Prefab Kit`, then in Play Mode walk MainMenu → VS COMPUTER → Difficulty Select → Character Select
→ match → Pause → Settings, screenshotting each. Compare Difficulty Select and Settings against
Pause's button styling — they should now look like the same design system, not a separate one.
Check `Screen_ErrorModal` and `Screen_Lobby` in Prefab Mode since neither is reachable through the
Practice-mode Play flow.
