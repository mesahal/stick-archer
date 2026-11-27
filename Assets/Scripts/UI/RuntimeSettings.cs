using System;
using TMPro;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;
using StickArcher.Analytics;

/// <summary>
/// Thin presenter for the prefab-built settings overlay.
/// Screen layout comes from UIPrefabCatalog; this class only binds live controls.
/// </summary>
public class RuntimeSettings : MonoBehaviour
{
    GameObject _root;
    GameObject _screen;
    TextMeshProUGUI _sfxVal;
    TextMeshProUGUI _musicVal;
    // Chip ROOTS, not their Images. The kit builds chips via BuildInlineGradientButton,
    // which parents the plate on a child "Body" and the label on a sibling "Label" — so
    // chip.GetComponent<Image>() is null and any styling hung off it silently no-ops.
    Transform _adventurerChip;
    Transform _soldierChip;

    public static void Show()
    {
        var go = UIOverlay.CreateCanvas("RuntimeSettingsCanvas", UIOverlay.Layer.Settings).gameObject;

        var ctrl = go.AddComponent<RuntimeSettings>();
        ctrl._root = go;
        ctrl.Build(go.transform);
    }

    void Build(Transform parent)
    {
        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenSettings == null)
        {
            Debug.LogWarning("[RuntimeSettings] UI prefab catalog is missing. Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
            Destroy(_root);
            return;
        }

        _screen = catalog.Instantiate(catalog.screenSettings, parent);
        if (_screen == null)
        {
            Destroy(_root);
            return;
        }

        CLChromePolish.Apply(_screen.transform);

        WireButton("Dim", Close, Selectable.Transition.None);
        WireButton("CloseBtn", Close);
        WireButton("ResetBtn", OnResetProgress);

        WireCharacterChips();

        _sfxVal = GetText("SfxValue");
        _musicVal = GetText("MusicValue");

        var am = AudioManager.Instance;
        float sfx = am != null ? am.SFXVolume : 1f;
        float music = am != null ? am.MusicVolume : 0.4f;

        if (_sfxVal != null) _sfxVal.text = Pct(sfx);
        if (_musicVal != null) _musicVal.text = Pct(music);

        MakeSlider(FindDeep(_screen.transform, "SfxSliderSlot"), sfx, v =>
        {
            AudioManager.Instance?.SetSFXVolume(v);
            if (_sfxVal != null) _sfxVal.text = Pct(v);
        });

        MakeSlider(FindDeep(_screen.transform, "MusicSliderSlot"), music, v =>
        {
            AudioManager.Instance?.SetMusicVolume(v);
            if (_musicVal != null) _musicVal.text = Pct(v);
        });

        BindToggle("MuteToggle", am != null && am.Muted,
            on => AudioManager.Instance?.SetMuted(on));

        BindToggle("VibrationToggle", GameSettings.Vibration,
            on => GameSettings.Vibration = on);

        BindToggle("AimAssistToggle", GameSettings.AimAssist,
            on => GameSettings.AimAssist = on);
    }

    void WireCharacterChips()
    {
        var adv = FindDeep(_screen.transform, "AdventurerChip");
        var sol = FindDeep(_screen.transform, "SoldierChip");

        // Older prefabs may lack chips — inject a simple row under the title.
        if (adv == null || sol == null)
        {
            EnsureInjectedCharacterRow();
            adv = FindDeep(_screen.transform, "AdventurerChip");
            sol = FindDeep(_screen.transform, "SoldierChip");
        }

        if (adv != null)
        {
            _adventurerChip = adv;
            var btn = adv.GetComponent<Button>() ?? adv.gameObject.AddComponent<Button>();
            PrepareChipButton(btn, adv);
            btn.onClick.RemoveAllListeners();
            btn.onClick.AddListener(() => OnCharacterPicked(0));
        }
        if (sol != null)
        {
            _soldierChip = sol;
            var btn = sol.GetComponent<Button>() ?? sol.gameObject.AddComponent<Button>();
            PrepareChipButton(btn, sol);
            btn.onClick.RemoveAllListeners();
            btn.onClick.AddListener(() => OnCharacterPicked(1));
        }
        UpdateCharacterChipVisuals();
    }

    void EnsureInjectedCharacterRow()
    {
        var card = FindDeep(_screen.transform, "Card");
        if (card == null) return;
        if (FindDeep(card, "AdventurerChip") != null) return;

        var row = new GameObject("CharacterPickRow", typeof(RectTransform));
        row.transform.SetParent(card, false);
        var rt = row.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = new Vector2(560f, 64f);
        rt.anchoredPosition = new Vector2(0f, 280f);

        MakeChip(row.transform, "AdventurerChip", "ADVENTURER", new Vector2(-150f, 0f));
        MakeChip(row.transform, "SoldierChip", "SOLDIER", new Vector2(150f, 0f));
    }

    static void MakeChip(Transform parent, string name, string label, Vector2 pos)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = new Vector2(260f, 64f);
        rt.anchoredPosition = pos;
        var img = go.AddComponent<Image>();
        img.sprite = UIArtProvider.Pill128;
        img.type = Image.Type.Sliced;
        img.color = ChipIdle;
        go.AddComponent<Button>().targetGraphic = img;

        var labelGO = new GameObject("Label", typeof(RectTransform));
        labelGO.transform.SetParent(go.transform, false);
        var lrt = labelGO.GetComponent<RectTransform>();
        lrt.anchorMin = Vector2.zero;
        lrt.anchorMax = Vector2.one;
        lrt.offsetMin = lrt.offsetMax = Vector2.zero;
        var tmp = labelGO.AddComponent<TextMeshProUGUI>();
        tmp.text = label;
        tmp.fontSize = 22f;
        tmp.alignment = TextAlignmentOptions.Center;
        tmp.color = Color.white;
        UIFontProvider.Apply(tmp, UIFontProvider.Bold);
    }

    void OnCharacterPicked(int index)
    {
        CharacterSelectUI.SelectedCharacter = Mathf.Clamp(index, 0, 1);
        Analytics.Log(GameEvents.CharacterSelected, EventParams.Character, CharacterSelectUI.SelectedCharacter);
        UpdateCharacterChipVisuals();
    }

    void UpdateCharacterChipVisuals()
    {
        int selected = CharacterSelectUI.SelectedCharacter;
        ApplyChipState(_adventurerChip, selected == 0);
        ApplyChipState(_soldierChip, selected == 1);
    }

    /// <summary>
    /// A chip is a two-state selector, not a push button. The kit gives it
    /// <c>Transition = ColorTint</c> with <c>normalColor = white</c> and
    /// <c>targetGraphic = Body</c>, so Unity's Selectable rewrites the plate's colour to
    /// white on every state change — silently undoing any tint we apply for the selected
    /// state. Switch it off and let ApplyChipState own the plate; ButtonAnimator still
    /// supplies the press punch. Confirmed in the Inspector during Play mode.
    /// </summary>
    static void PrepareChipButton(Button btn, Transform chip)
    {
        if (btn == null) return;
        btn.transition = Selectable.Transition.None;
        btn.targetGraphic = ChipPlate(chip);
    }

    /// <summary>The painted plate of a kit-built chip: child "Body", else the root's own Image.</summary>
    static Image ChipPlate(Transform chip)
    {
        if (chip == null) return null;
        return chip.Find("Body")?.GetComponent<Image>() ?? chip.GetComponent<Image>();
    }

    /// <summary>
    /// Selection state for the character chips.
    ///
    /// The prefab bakes the state into the art: UIPrefabKitBuilder gives AdventurerChip
    /// btn_shell_gold and SoldierChip btn_shell_primary unconditionally, so *both* chips
    /// always read as active enamel buttons and there is no way to tell which character is
    /// picked. Tinting alone can't fix that — a colour multiplied over a painted plate just
    /// muddies it, and white-on-gold is unreadable besides.
    ///
    /// So swap the plate: selected = gold enamel + dark ink (the app's standard light-plate
    /// treatment), idle = flat dark pill + secondary ink. Verified in Play mode.
    /// See designs/UI_AUDIT.md S-5.
    /// </summary>
    static void ApplyChipState(Transform chip, bool selected)
    {
        if (chip == null) return;

        var plate = ChipPlate(chip);
        if (plate != null)
        {
            Sprite gold = UIArtProvider.BtnGold;
            if (selected && gold != null)
            {
                plate.sprite = gold;
                plate.type = Image.Type.Simple;
                plate.color = Color.white;
            }
            else if (selected)
            {
                plate.color = UIDesignSystem.Gold;
            }
            else
            {
                // Flat, recessive pill — unmistakably "not chosen" beside gold enamel.
                plate.sprite = UIArtProvider.Pill128;
                plate.type = Image.Type.Sliced;
                plate.color = ChipIdle;
            }
        }

        // Label is a sibling of Body under the chip root, so search from the root.
        var label = chip.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? chip.GetComponentInChildren<TextMeshProUGUI>(true);
        if (label == null) return;

        label.color = selected ? GoldInk : UIDesignSystem.TextSecondary;
        TMPSafe.SetOutline(label, 0f, Color.clear);

        // The kit hangs an AmbientShadow under the chip for the enamel look; a flat idle
        // pill shouldn't float, so only the selected chip keeps it.
        var shadow = chip.Find("AmbientShadow");
        if (shadow != null) shadow.gameObject.SetActive(selected);
    }

    static readonly Color ChipIdle = UIDesignSystem.HexColor("#242938");
    /// <summary>Dark ink used on light/gold enamel plates across the whole UI.</summary>
    static readonly Color GoldInk = new Color(0.08f, 0.10f, 0.16f, 1f);

    void OnResetProgress()
    {
        ConfirmDialog.Show(
            "RESET PROGRESS?",
            "This permanently erases your coins, level, and stats. This cannot be undone.",
            "RESET",
            () => StickArcher.Progression.ProfileManager.Instance?.ResetProgress());
    }

    void Close()
    {
        if (_root != null)
            Destroy(_root);
    }

    TextMeshProUGUI GetText(string objectName)
    {
        return FindDeep(_screen.transform, objectName)?.GetComponent<TextMeshProUGUI>();
    }

    void WireButton(string objectName, UnityAction action,
        Selectable.Transition transition = Selectable.Transition.ColorTint)
    {
        var target = FindDeep(_screen.transform, objectName);
        if (target == null) return;

        var button = target.GetComponent<Button>();
        if (button == null)
            button = target.gameObject.AddComponent<Button>();

        button.transition = transition;
        button.onClick.RemoveAllListeners();
        button.onClick.AddListener(action);

        if (button.targetGraphic == null)
            button.targetGraphic = target.GetComponent<Graphic>();
    }

    void BindToggle(string objectName, bool initial, Action<bool> onChanged)
    {
        var toggleRoot = FindDeep(_screen.transform, objectName);
        if (toggleRoot == null) return;

        var bg = toggleRoot.GetComponent<Image>();
        var knob = FindDeep(toggleRoot, "Knob")?.GetComponent<RectTransform>();
        bool state = initial;

        void Apply()
        {
            if (bg != null)
                bg.color = state ? UIDesignSystem.Success : UIDesignSystem.HexColor("#3A3F52");
            if (knob != null)
                knob.anchoredPosition = new Vector2(state ? 26f : -26f, 0f);
        }

        Apply();

        var button = toggleRoot.GetComponent<Button>();
        if (button == null)
            button = toggleRoot.gameObject.AddComponent<Button>();

        button.targetGraphic = bg;
        button.transition = Selectable.Transition.None;
        button.onClick.RemoveAllListeners();
        button.onClick.AddListener(() =>
        {
            state = !state;
            Apply();
            onChanged?.Invoke(state);
        });
    }

    Slider MakeSlider(Transform slot, float val, UnityAction<float> cb)
    {
        if (slot == null) return null;

        var slider = slot.GetComponentInChildren<Slider>(true);
        if (slider == null)
            slider = BuildSliderControl(slot);

        if (slider == null) return null;

        // Screen_Settings ships its OWN slider, so BuildSliderControl above almost never
        // runs and enlarging the handle only there fixed nothing. Normalise whichever
        // slider we ended up with. See designs/UI_AUDIT.md S-1.
        NormalizeSliderTouchTarget(slider);

        slider.minValue = 0f;
        slider.maxValue = 1f;
        slider.wholeNumbers = false;
        slider.value = Mathf.Clamp01(val);
        slider.onValueChanged.RemoveAllListeners();
        slider.onValueChanged.AddListener(cb);
        return slider;
    }

    /// <summary>
    /// Grows a slider's handle to a real finger target and makes the whole row draggable.
    /// The kit authors a 22x22 handle on a ~36px row — roughly a quarter of
    /// <see cref="UIDesignSystem.MinTouch"/> on the one control users must drag.
    ///
    /// The handle can't simply be grown to 96: Unity's Slider subtracts the handle width
    /// from the travel range, so an oversized handle stops the fill short of both ends.
    /// 44px is the largest that still tracks cleanly; the rest of the target comes from a
    /// transparent full-rect raycatcher, since a press anywhere on a Slider jumps the value.
    /// </summary>
    static void NormalizeSliderTouchTarget(Slider slider)
    {
        if (slider == null) return;

        const float knob = 44f;

        var handle = slider.handleRect;
        if (handle != null)
        {
            handle.sizeDelta = new Vector2(knob, knob);
            var img = handle.GetComponent<Image>();
            if (img != null)
            {
                img.preserveAspect = true;
                img.raycastTarget = true;
            }

            // The kit parks a HandleShadow sibling at the old size — keep them in step or
            // the shadow reads as a second, smaller knob peeking out from under the first.
            var shadow = handle.parent != null ? handle.parent.Find("HandleShadow") : null;
            var shadowRT = shadow != null ? shadow as RectTransform : null;
            if (shadowRT != null)
            {
                shadowRT.sizeDelta = new Vector2(knob, knob);
                var simg = shadowRT.GetComponent<Image>();
                if (simg != null) simg.preserveAspect = true;
            }
        }

        // Full-rect transparent catcher so the whole row height is pressable, not just the
        // ~22px track. Added once — re-opening Settings rebuilds the screen anyway.
        var root = slider.GetComponent<RectTransform>();
        if (root != null && root.Find("HitArea") == null)
        {
            var hit = NewImage(root, "HitArea", new Color(0f, 0f, 0f, 0f), true);
            var hitRT = hit.rectTransform;
            hitRT.anchorMin = Vector2.zero;
            hitRT.anchorMax = Vector2.one;
            hitRT.offsetMin = hitRT.offsetMax = Vector2.zero;
            hitRT.SetAsFirstSibling();
        }
    }

    Slider BuildSliderControl(Transform slot)
    {
        var go = new GameObject("RuntimeSlider", typeof(RectTransform), typeof(Slider));
        go.transform.SetParent(slot, false);

        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = Vector2.zero;
        rt.offsetMax = Vector2.zero;

        var slider = go.GetComponent<Slider>();

        var bg = NewImage(go.transform, "Background", UIDesignSystem.HexColor("#0F1421"), true);
        var bgRT = bg.rectTransform;
        bgRT.anchorMin = new Vector2(0f, 0.2f);
        bgRT.anchorMax = new Vector2(1f, 0.8f);
        bgRT.offsetMin = Vector2.zero;
        bgRT.offsetMax = Vector2.zero;
        UIArtProvider.ApplySliced(bg, UIArtProvider.PillBar);

        var fillArea = new GameObject("Fill Area", typeof(RectTransform));
        fillArea.transform.SetParent(go.transform, false);
        var fillAreaRT = fillArea.GetComponent<RectTransform>();
        fillAreaRT.anchorMin = new Vector2(0f, 0.2f);
        fillAreaRT.anchorMax = new Vector2(1f, 0.8f);
        fillAreaRT.offsetMin = new Vector2(8f, 0f);
        fillAreaRT.offsetMax = new Vector2(-8f, 0f);

        var fill = NewImage(fillArea.transform, "Fill", UIDesignSystem.Gold, true);
        var fillRT = fill.rectTransform;
        fillRT.anchorMin = Vector2.zero;
        fillRT.anchorMax = Vector2.one;
        fillRT.offsetMin = Vector2.zero;
        fillRT.offsetMax = Vector2.zero;
        UIArtProvider.ApplySliced(fill, UIArtProvider.PillBar);

        var handleArea = new GameObject("Handle Slide Area", typeof(RectTransform));
        handleArea.transform.SetParent(go.transform, false);
        var handleAreaRT = handleArea.GetComponent<RectTransform>();
        handleAreaRT.anchorMin = Vector2.zero;
        handleAreaRT.anchorMax = Vector2.one;
        handleAreaRT.offsetMin = new Vector2(10f, 0f);
        handleAreaRT.offsetMax = new Vector2(-10f, 0f);

        // 28px was ~3.5x under UIDesignSystem.MinTouch on the one control users have to
        // drag. The knob can't simply be grown to 96 — Unity's Slider subtracts the handle
        // width from the travel range, so an oversized handle stops the fill short of the
        // ends. Instead: a 44px knob (a real finger target), plus a transparent full-rect
        // raycatcher on the slider root so the whole row height is draggable, not just
        // the 22px track. See designs/UI_AUDIT.md S-1.
        var handle = NewImage(handleArea.transform, "Handle", Color.white, true);
        var handleRT = handle.rectTransform;
        handleRT.anchorMin = new Vector2(0f, 0.5f);
        handleRT.anchorMax = new Vector2(0f, 0.5f);
        handleRT.sizeDelta = new Vector2(44f, 44f);
        handle.sprite = UIArtProvider.Circle128;
        handle.type = Image.Type.Simple;
        handle.preserveAspect = true;

        var hitArea = NewImage(go.transform, "HitArea", new Color(0f, 0f, 0f, 0f), true);
        var hitRT = hitArea.rectTransform;
        hitRT.anchorMin = Vector2.zero;
        hitRT.anchorMax = Vector2.one;
        hitRT.offsetMin = hitRT.offsetMax = Vector2.zero;
        hitRT.SetAsFirstSibling();

        slider.fillRect = fillRT;
        slider.handleRect = handleRT;
        slider.targetGraphic = handle;
        slider.direction = Slider.Direction.LeftToRight;
        return slider;
    }

    static Image NewImage(Transform parent, string objectName, Color color, bool raycast)
    {
        var go = new GameObject(objectName, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var image = go.AddComponent<Image>();
        image.color = color;
        image.raycastTarget = raycast;
        return image;
    }

    static string Pct(float v)
    {
        return Mathf.RoundToInt(Mathf.Clamp01(v) * 100f) + "%";
    }

    static Transform FindDeep(Transform root, string objectName)
    {
        if (root == null) return null;
        if (root.name == objectName) return root;
        for (int i = 0; i < root.childCount; i++)
        {
            var found = FindDeep(root.GetChild(i), objectName);
            if (found != null) return found;
        }
        return null;
    }
}
