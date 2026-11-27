using UnityEngine;
using UnityEngine.UI;
using TMPro;
using StickArcher.Analytics;

/// <summary>
/// Lightweight settings panel: SFX + Music sliders + Mute toggle + character pick.
/// Drives AudioManager directly. Persists via PlayerPrefs (handled in AudioManager /
/// CharacterSelectUI.SelectedCharacter).
/// </summary>
public class SettingsPanel : MonoBehaviour
{
    [Header("UI References")]
    public GameObject panel;            // root panel (toggled on/off)
    public Button     openButton;       // gear icon
    public Button     closeButton;
    public Slider     sfxSlider;
    public Slider     musicSlider;
    public Toggle     muteToggle;
    public TextMeshProUGUI sfxValueText;
    public TextMeshProUGUI musicValueText;

    Image muteToggleBackground;
    RectTransform muteToggleKnob;
    bool controlsWired;

    // Procedurally-built extras (design 03): CONTROLS section + Aim Assist + Reset link.
    bool extrasBuilt;
    Toggle aimAssistToggle;
    Image aimToggleBackground;
    RectTransform aimToggleKnob;
    Button adventurerCharButton;
    Button soldierCharButton;
    Image adventurerCharBg;
    Image soldierCharBg;

    void Awake()
    {
        ResolveReferences();
    }

    void Start()
    {
        ResolveReferences();
        WireControls();

        if (panel != null)
            panel.SetActive(false);
    }

    void OnDestroy()
    {
        UnwireControls();
    }

    void WireControls()
    {
        UnwireControls();
        var am = AudioManager.Instance;

        if (openButton != null)
            openButton.onClick.AddListener(Open);
        if (closeButton != null)
            closeButton.onClick.AddListener(Close);

        if (sfxSlider != null)
        {
            if (am != null)
                sfxSlider.value = am.SFXVolume;
            sfxSlider.onValueChanged.AddListener(OnSfx);
        }

        if (musicSlider != null)
        {
            if (am != null)
                musicSlider.value = am.MusicVolume;
            musicSlider.onValueChanged.AddListener(OnMusic);
        }

        RestyleSlider(sfxSlider);
        RestyleSlider(musicSlider);
        NormalizeAudioRows();
        CacheMuteToggleVisuals();

        if (muteToggle != null)
        {
            if (am != null)
                muteToggle.isOn = am.Muted;
            muteToggle.onValueChanged.AddListener(OnMute);
        }

        controlsWired = true;
        BuildExtras();
        UpdateLabels();
        UpdateMuteToggleVisual();
        UpdateAimToggleVisual();
    }

    /// <summary>Adds the CONTROLS section (Aim Assist toggle) and a Reset Progress link
    /// below the audio rows. Cloned from the mute row so styling matches the scene exactly.</summary>
    void BuildExtras()
    {
        if (extrasBuilt) return;
        if (muteToggle == null) return;

        RectTransform muteRow = muteToggle.transform.parent as RectTransform;
        if (muteRow == null) return;
        Transform rowsParent = muteRow.parent;
        if (rowsParent == null) return;
        extrasBuilt = true;

        float spacing = 150f;
        if (musicSlider != null)
        {
            RectTransform musicRow = musicSlider.transform.parent as RectTransform;
            if (musicRow != null)
                spacing = Mathf.Abs(muteRow.anchoredPosition.y - musicRow.anchoredPosition.y);
            if (spacing < 40f) spacing = 150f;
        }

        // ── CHARACTER section (saved pick used by every Play match) ──
        TextMeshProUGUI audioHeader = FindHeader(rowsParent, "AUDIO");
        float charHeaderY = muteRow.anchoredPosition.y - spacing * 0.75f;
        if (audioHeader != null)
        {
            var charHdr = Instantiate(audioHeader.gameObject, rowsParent);
            charHdr.name = "CharacterHeader";
            var chrt = charHdr.GetComponent<RectTransform>();
            chrt.anchoredPosition = new Vector2(audioHeader.rectTransform.anchoredPosition.x, charHeaderY);
            var chtmp = charHdr.GetComponent<TextMeshProUGUI>();
            if (chtmp != null) chtmp.text = "CHARACTER";
        }

        float charRowY = muteRow.anchoredPosition.y - spacing * 1.35f;
        BuildCharacterPickRow(rowsParent, muteRow, charRowY);

        // ── CONTROLS section header ──
        float headerY = muteRow.anchoredPosition.y - spacing * 2.1f;
        if (audioHeader != null)
        {
            var hdr = Instantiate(audioHeader.gameObject, rowsParent);
            hdr.name = "ControlsHeader";
            var hrt = hdr.GetComponent<RectTransform>();
            hrt.anchoredPosition = new Vector2(audioHeader.rectTransform.anchoredPosition.x, headerY);
            var htmp = hdr.GetComponent<TextMeshProUGUI>();
            if (htmp != null) htmp.text = "CONTROLS";
        }

        // ── Aim Assist row (clone the mute row) ──
        var aimRowGO = Instantiate(muteRow.gameObject, rowsParent);
        aimRowGO.name = "AimAssistRow";
        var aimRow = aimRowGO.GetComponent<RectTransform>();
        aimRow.anchoredPosition = new Vector2(muteRow.anchoredPosition.x, muteRow.anchoredPosition.y - spacing * 2.7f);

        // Relabel: find the first text in the cloned row that isn't inside the toggle.
        foreach (var t in aimRowGO.GetComponentsInChildren<TextMeshProUGUI>(true))
        {
            if (t.GetComponentInParent<Toggle>() == null) { t.text = "Aim Assist"; break; }
        }

        aimAssistToggle = aimRowGO.GetComponentInChildren<Toggle>(true);
        if (aimAssistToggle != null)
        {
            aimAssistToggle.onValueChanged.RemoveAllListeners();
            aimToggleBackground = aimAssistToggle.GetComponent<Image>();
            aimAssistToggle.graphic = null;
            var knob = aimAssistToggle.transform.Find("Checkmark");
            if (knob != null)
            {
                aimToggleKnob = knob as RectTransform;
                var ki = knob.GetComponent<Image>();
                if (ki != null) { ki.color = Color.white; ki.CrossFadeAlpha(1f, 0f, true); }
            }
            aimAssistToggle.isOn = GameSettings.AimAssist;
            aimAssistToggle.onValueChanged.AddListener(OnAimAssist);
        }

        // ── Reset Progress button (red gradient pill, matching the rest of the design
        // system, instead of a bare underlined text link that was nearly invisible). ──
        var linkGO = new GameObject("ResetProgressLink", typeof(RectTransform));
        linkGO.transform.SetParent(rowsParent, false);
        var lrt = linkGO.GetComponent<RectTransform>();
        lrt.anchorMin = muteRow.anchorMin;
        lrt.anchorMax = muteRow.anchorMax;
        lrt.pivot = muteRow.pivot;
        lrt.sizeDelta = new Vector2(300f, 70f);
        lrt.anchoredPosition = new Vector2(muteRow.anchoredPosition.x, muteRow.anchoredPosition.y - spacing * 3.5f);

        var shadowGO = new GameObject("Shadow", typeof(RectTransform));
        shadowGO.transform.SetParent(linkGO.transform, false);
        var shadowRT = shadowGO.GetComponent<RectTransform>();
        shadowRT.anchorMin = Vector2.zero; shadowRT.anchorMax = Vector2.one;
        shadowRT.offsetMin = new Vector2(0, -4); shadowRT.offsetMax = new Vector2(0, -4);
        var shadowImg = shadowGO.AddComponent<Image>();
        shadowImg.sprite = UIArtProvider.Pill128;
        shadowImg.type = Image.Type.Sliced;
        shadowImg.color = new Color(0, 0, 0, 0.35f);
        shadowImg.raycastTarget = false;

        var bodyGO = new GameObject("Body", typeof(RectTransform));
        bodyGO.transform.SetParent(linkGO.transform, false);
        var bodyRT = bodyGO.GetComponent<RectTransform>();
        bodyRT.anchorMin = Vector2.zero; bodyRT.anchorMax = Vector2.one;
        bodyRT.offsetMin = bodyRT.offsetMax = Vector2.zero;
        var bodyImg = bodyGO.AddComponent<Image>();
        bodyImg.sprite = UIArtProvider.Pill128;
        bodyImg.type = Image.Type.Sliced;
        bodyImg.color = Color.white;
        bodyGO.AddComponent<Mask>().showMaskGraphic = true;

        var fillGO = new GameObject("Fill", typeof(RectTransform));
        fillGO.transform.SetParent(bodyGO.transform, false);
        var fillRT = fillGO.GetComponent<RectTransform>();
        fillRT.anchorMin = Vector2.zero; fillRT.anchorMax = Vector2.one;
        fillRT.offsetMin = fillRT.offsetMax = Vector2.zero;
        var fillImg = fillGO.AddComponent<Image>();
        fillImg.sprite = UIArtProvider.BtnDanger;
        fillImg.color = Color.white;
        fillImg.raycastTarget = false;

        var hlGO = new GameObject("Highlight", typeof(RectTransform));
        hlGO.transform.SetParent(bodyGO.transform, false);
        var hlRT = hlGO.GetComponent<RectTransform>();
        hlRT.anchorMin = new Vector2(0, 0.65f); hlRT.anchorMax = Vector2.one;
        hlRT.offsetMin = hlRT.offsetMax = Vector2.zero;
        var hlImg = hlGO.AddComponent<Image>();
        hlImg.color = new Color(1, 1, 1, 0.15f);
        hlImg.raycastTarget = false;

        var linkLabelGO = new GameObject("Label", typeof(RectTransform));
        linkLabelGO.transform.SetParent(linkGO.transform, false);
        var labelRT = linkLabelGO.GetComponent<RectTransform>();
        labelRT.anchorMin = Vector2.zero; labelRT.anchorMax = Vector2.one;
        labelRT.offsetMin = labelRT.offsetMax = Vector2.zero;
        var linkTMP = linkLabelGO.AddComponent<TextMeshProUGUI>();
        linkTMP.text = "RESET PROGRESS";
        linkTMP.fontSize = 24f;
        linkTMP.alignment = TextAlignmentOptions.Center;
        linkTMP.color = Color.white;
        linkTMP.characterSpacing = 2f;
        UIFontProvider.Apply(linkTMP, UIFontProvider.ExtraBold);

        var linkBtn = linkGO.AddComponent<Button>();
        linkBtn.targetGraphic = bodyImg;
        linkBtn.onClick.AddListener(OnResetProgressClicked);
    }

    void BuildCharacterPickRow(Transform parent, RectTransform muteRow, float y)
    {
        var rowGO = new GameObject("CharacterPickRow", typeof(RectTransform));
        rowGO.transform.SetParent(parent, false);
        var row = rowGO.GetComponent<RectTransform>();
        row.anchorMin = muteRow.anchorMin;
        row.anchorMax = muteRow.anchorMax;
        row.pivot = muteRow.pivot;
        row.sizeDelta = new Vector2(Mathf.Max(muteRow.sizeDelta.x, 520f), 72f);
        row.anchoredPosition = new Vector2(muteRow.anchoredPosition.x, y);

        adventurerCharButton = BuildCharChip(row, "AdventurerChip", "ADVENTURER", new Vector2(-140f, 0f));
        soldierCharButton = BuildCharChip(row, "SoldierChip", "SOLDIER", new Vector2(140f, 0f));
        adventurerCharBg = adventurerCharButton != null ? adventurerCharButton.targetGraphic as Image : null;
        soldierCharBg = soldierCharButton != null ? soldierCharButton.targetGraphic as Image : null;

        if (adventurerCharButton != null)
            adventurerCharButton.onClick.AddListener(() => OnCharacterPicked(0));
        if (soldierCharButton != null)
            soldierCharButton.onClick.AddListener(() => OnCharacterPicked(1));

        UpdateCharacterPickVisuals();
    }

    Button BuildCharChip(RectTransform parent, string name, string label, Vector2 pos)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = new Vector2(240f, 64f);
        rt.anchoredPosition = pos;

        var img = go.AddComponent<Image>();
        img.sprite = UIArtProvider.Pill128;
        img.type = Image.Type.Sliced;
        img.color = new Color(0.14f, 0.16f, 0.24f, 1f);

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
        tmp.characterSpacing = 1f;
        UIFontProvider.Apply(tmp, UIFontProvider.Bold);

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = img;
        return btn;
    }

    void OnCharacterPicked(int index)
    {
        index = Mathf.Clamp(index, 0, 1);
        CharacterSelectUI.SelectedCharacter = index;
        Analytics.Log(GameEvents.CharacterSelected, EventParams.Character, index);
        UpdateCharacterPickVisuals();
    }

    void UpdateCharacterPickVisuals()
    {
        int selected = CharacterSelectUI.SelectedCharacter;
        Color selectedCol = new Color(0.80f, 0.62f, 0.12f, 1f);
        Color idleCol = new Color(0.14f, 0.16f, 0.24f, 1f);
        if (adventurerCharBg != null)
            adventurerCharBg.color = selected == 0 ? selectedCol : idleCol;
        if (soldierCharBg != null)
            soldierCharBg.color = selected == 1 ? selectedCol : idleCol;
    }

    /// <summary>Gives a scene-baked default Unity Slider a drop shadow and gradient fill
    /// matching the rest of the design system, instead of the flat default look.</summary>
    void RestyleSlider(Slider slider)
    {
        if (slider == null) return;

        if (slider.fillRect != null)
        {
            var fillImg = slider.fillRect.GetComponent<Image>();
            if (fillImg != null)
            {
                fillImg.sprite = UIArtProvider.BtnGold;
                fillImg.type = Image.Type.Simple;
                fillImg.color = Color.white;
            }
        }

        if (slider.transform.Find("Shadow") == null)
        {
            var shadowGO = new GameObject("Shadow", typeof(RectTransform));
            shadowGO.transform.SetParent(slider.transform, false);
            var shadowRT = shadowGO.GetComponent<RectTransform>();
            shadowRT.anchorMin = Vector2.zero; shadowRT.anchorMax = Vector2.one;
            shadowRT.offsetMin = new Vector2(0, -3); shadowRT.offsetMax = new Vector2(0, -3);
            var shadowImg = shadowGO.AddComponent<Image>();
            shadowImg.sprite = UIArtProvider.PillBar;
            shadowImg.type = Image.Type.Sliced;
            shadowImg.color = new Color(0, 0, 0, 0.3f);
            shadowImg.raycastTarget = false;
            shadowGO.transform.SetAsFirstSibling();
        }

        if (slider.handleRect != null)
        {
            var handleImg = slider.handleRect.GetComponent<Image>();
            if (handleImg != null) handleImg.color = Color.white;
            var hRt = slider.handleRect;
            // Compact round knob — tall default handles overlapped "Sound Effects" labels.
            hRt.sizeDelta = new Vector2(22f, 22f);
        }

        var handleArea = slider.transform.Find("Handle Slide Area") as RectTransform;
        if (handleArea != null)
        {
            handleArea.offsetMin = new Vector2(10f, 2f);
            handleArea.offsetMax = new Vector2(-10f, -2f);
        }
    }

    /// <summary>
    /// Scene-baked SettingsPanel rows stretch the Slider across the full width, so the
    /// handle sits on top of the left label. Inset the slider and pad labels.
    /// </summary>
    void NormalizeAudioRows()
    {
        NormalizeOneAudioRow(sfxSlider, sfxValueText);
        NormalizeOneAudioRow(musicSlider, musicValueText);

        // Reset Progress link — keep inside the modal bottom margin.
        var reset = FindDeep(panel != null ? panel.transform : transform, "ResetProgress");
        if (reset == null)
            reset = FindDeep(panel != null ? panel.transform : transform, "ResetBtn");
        if (reset != null)
        {
            var rt = reset.GetComponent<RectTransform>();
            if (rt != null && rt.sizeDelta.x > 420f)
                rt.sizeDelta = new Vector2(360f, Mathf.Max(56f, rt.sizeDelta.y));
        }
    }

    void NormalizeOneAudioRow(Slider slider, TextMeshProUGUI valueText)
    {
        if (slider == null) return;
        var row = slider.transform.parent as RectTransform;
        if (row == null) return;

        // Pad the whole row inward from the modal gold rim.
        if (row.offsetMin.x < 36f || row.offsetMax.x > -36f)
        {
            // Only adjust when using stretch anchors.
            if (row.anchorMin.x <= 0.01f && row.anchorMax.x >= 0.99f)
            {
                row.offsetMin = new Vector2(Mathf.Max(row.offsetMin.x, 40f), row.offsetMin.y);
                row.offsetMax = new Vector2(Mathf.Min(row.offsetMax.x, -40f), row.offsetMax.y);
            }
        }

        var label = row.Find("Label")?.GetComponent<RectTransform>()
            ?? FindLabelRect(row);
        if (label != null)
        {
            label.anchorMin = new Vector2(0f, 0.5f);
            label.anchorMax = new Vector2(0f, 0.5f);
            label.pivot = new Vector2(0f, 0.5f);
            label.anchoredPosition = new Vector2(8f, 18f);
            label.sizeDelta = new Vector2(220f, 36f);
            var tmp = label.GetComponent<TextMeshProUGUI>();
            if (tmp != null)
            {
                tmp.alignment = TextAlignmentOptions.Left;
                tmp.enableWordWrapping = false;
                tmp.overflowMode = TextOverflowModes.Overflow;
                tmp.fontSize = Mathf.Max(tmp.fontSize, 24f);
            }
        }

        if (valueText != null)
        {
            var vRt = valueText.rectTransform;
            vRt.anchorMin = vRt.anchorMax = new Vector2(1f, 0.5f);
            vRt.pivot = new Vector2(1f, 0.5f);
            vRt.anchoredPosition = new Vector2(-8f, 18f);
            vRt.sizeDelta = new Vector2(80f, 36f);
            valueText.alignment = TextAlignmentOptions.Right;
            valueText.fontSize = Mathf.Max(valueText.fontSize, 22f);
        }

        var sRt = slider.GetComponent<RectTransform>();
        if (sRt != null)
        {
            // Slider sits on its own row under the label, full remaining width.
            sRt.anchorMin = new Vector2(0f, 0.5f);
            sRt.anchorMax = new Vector2(1f, 0.5f);
            sRt.pivot = new Vector2(0.5f, 0.5f);
            sRt.anchoredPosition = new Vector2(0f, -14f);
            sRt.offsetMin = new Vector2(8f, sRt.offsetMin.y);
            sRt.offsetMax = new Vector2(-8f, sRt.offsetMax.y);
            sRt.sizeDelta = new Vector2(sRt.sizeDelta.x, 28f);
        }
    }

    RectTransform FindLabelRect(Transform row)
    {
        foreach (var tmp in row.GetComponentsInChildren<TextMeshProUGUI>(true))
        {
            if (tmp == sfxValueText || tmp == musicValueText) continue;
            if (tmp.gameObject.name.IndexOf("Value", System.StringComparison.OrdinalIgnoreCase) >= 0)
                continue;
            return tmp.rectTransform;
        }
        return null;
    }

    TextMeshProUGUI FindHeader(Transform root, string text)
    {
        foreach (var t in root.GetComponentsInChildren<TextMeshProUGUI>(true))
            if (t.text != null && t.text.Trim().ToUpper() == text) return t;
        return null;
    }

    void OnAimAssist(bool on)
    {
        GameSettings.AimAssist = on;
        UpdateAimToggleVisual();
    }

    void UpdateAimToggleVisual()
    {
        if (aimAssistToggle == null) return;
        bool isOn = aimAssistToggle.isOn;
        if (aimToggleBackground != null)
            aimToggleBackground.color = isOn ? UIDesignSystem.Success : new Color(0.227f, 0.247f, 0.333f, 1f);
        if (aimToggleKnob != null)
        {
            float width = ((RectTransform)aimAssistToggle.transform).rect.width;
            float knobWidth = aimToggleKnob.rect.width;
            float travel = Mathf.Max(0f, (width - knobWidth) * 0.5f - 4f);
            aimToggleKnob.anchoredPosition = new Vector2(isOn ? travel : -travel, 0f);
        }
    }

    void OnResetProgressClicked()
    {
        ConfirmDialog.Show(
            "RESET PROGRESS?",
            "This permanently erases your coins, level, and stats. This cannot be undone.",
            "RESET",
            () =>
            {
                StickArcher.Progression.ProfileManager.Instance?.ResetProgress();
            });
    }

    void UnwireControls()
    {
        if (!controlsWired) return;

        if (openButton != null)
            openButton.onClick.RemoveListener(Open);
        if (closeButton != null)
            closeButton.onClick.RemoveListener(Close);
        if (sfxSlider != null)
            sfxSlider.onValueChanged.RemoveListener(OnSfx);
        if (musicSlider != null)
            musicSlider.onValueChanged.RemoveListener(OnMusic);
        if (muteToggle != null)
            muteToggle.onValueChanged.RemoveListener(OnMute);

        controlsWired = false;
    }

    public void Toggle(bool show)
    {
        ResolveReferences();
        WireControls();

        if (panel == null)
        {
            Debug.LogWarning("[SettingsPanel] Toggle requested, but no panel GameObject is assigned or found.");
            return;
        }

        if (show)
        {
            PlacePanelOnTop();
            UpdateLabels();
            UpdateMuteToggleVisual();
        }

        panel.SetActive(show);
    }

    void Open()
    {
        UpdateCharacterPickVisuals();
        Toggle(true);
    }

    void Close() => Toggle(false);

    void OnSfx(float v)
    {
        AudioManager.Instance?.SetSFXVolume(v);
        UpdateLabels();
    }

    void OnMusic(float v)
    {
        AudioManager.Instance?.SetMusicVolume(v);
        UpdateLabels();
    }

    void OnMute(bool m)
    {
        AudioManager.Instance?.SetMuted(m);
        UpdateMuteToggleVisual();
        UpdateLabels();
    }

    void UpdateLabels()
    {
        if (sfxValueText   != null && AudioManager.Instance != null)
            sfxValueText.text   = Mathf.RoundToInt(AudioManager.Instance.SFXVolume   * 100) + "%";
        if (musicValueText != null && AudioManager.Instance != null)
            musicValueText.text = Mathf.RoundToInt(AudioManager.Instance.MusicVolume * 100) + "%";
    }

    void CacheMuteToggleVisuals()
    {
        if (muteToggle == null) return;

        muteToggleBackground = muteToggle.GetComponent<Image>();
        muteToggle.graphic = null;

        if (muteToggleBackground != null)
        {
            muteToggleBackground.sprite = UIArtProvider.Pill128;
            muteToggleBackground.type = Image.Type.Sliced;
        }

        if (muteToggle.transform.Find("Shadow") == null)
        {
            var shadowGO = new GameObject("Shadow", typeof(RectTransform));
            shadowGO.transform.SetParent(muteToggle.transform, false);
            var shadowRT = shadowGO.GetComponent<RectTransform>();
            shadowRT.anchorMin = Vector2.zero; shadowRT.anchorMax = Vector2.one;
            shadowRT.offsetMin = new Vector2(0, -3); shadowRT.offsetMax = new Vector2(0, -3);
            var shadowImg = shadowGO.AddComponent<Image>();
            shadowImg.sprite = UIArtProvider.Pill128;
            shadowImg.type = Image.Type.Sliced;
            shadowImg.color = new Color(0, 0, 0, 0.3f);
            shadowImg.raycastTarget = false;
            shadowGO.transform.SetAsFirstSibling();
        }

        if (muteToggle.transform.Find("Highlight") == null)
        {
            var hlGO = new GameObject("Highlight", typeof(RectTransform));
            hlGO.transform.SetParent(muteToggle.transform, false);
            var hlRT = hlGO.GetComponent<RectTransform>();
            hlRT.anchorMin = new Vector2(0, 0.6f); hlRT.anchorMax = Vector2.one;
            hlRT.offsetMin = hlRT.offsetMax = Vector2.zero;
            var hlImg = hlGO.AddComponent<Image>();
            hlImg.color = new Color(1, 1, 1, 0.12f);
            hlImg.raycastTarget = false;
            hlGO.transform.SetAsFirstSibling();
            hlGO.transform.SetSiblingIndex(1); // above Shadow, below Checkmark
        }

        Transform knob = muteToggle.transform.Find("Checkmark");
        if (knob != null)
        {
            muteToggleKnob = knob.GetComponent<RectTransform>();
            Image knobImage = knob.GetComponent<Image>();
            if (knobImage != null)
            {
                knobImage.color = Color.white;
                knobImage.CrossFadeAlpha(1f, 0f, true);
            }
        }
    }

    void UpdateMuteToggleVisual()
    {
        if (muteToggle == null) return;

        bool isOn = muteToggle.isOn;
        if (muteToggleBackground != null)
            muteToggleBackground.color = isOn ? UIDesignSystem.Success : new Color(0.227f, 0.247f, 0.333f, 1f);

        if (muteToggleKnob != null)
        {
            float width = ((RectTransform)muteToggle.transform).rect.width;
            float knobWidth = muteToggleKnob.rect.width;
            float travel = Mathf.Max(0f, (width - knobWidth) * 0.5f - 4f);
            muteToggleKnob.anchoredPosition = new Vector2(isOn ? travel : -travel, 0f);
        }
    }

    void ResolveReferences()
    {
        if (panel == null)
        {
            Transform found = FindDeep(transform, "SettingsPanel");
            if (found == null && transform.name == "SettingsPanel")
                found = transform;
            if (found != null)
                panel = found.gameObject;
        }

        Transform searchRoot = panel != null ? panel.transform : transform;

        if (closeButton == null)
            closeButton = FindDeep(searchRoot, "CloseBtn")?.GetComponent<Button>()
                ?? FindDeep(searchRoot, "CloseButton")?.GetComponent<Button>();

        if (sfxSlider == null)
            sfxSlider = FindDeep(searchRoot, "SfxRow")?.GetComponentInChildren<Slider>(true)
                ?? FindDeep(searchRoot, "SFXRow")?.GetComponentInChildren<Slider>(true);

        if (musicSlider == null)
            musicSlider = FindDeep(searchRoot, "MusicRow")?.GetComponentInChildren<Slider>(true);

        if (muteToggle == null)
            muteToggle = FindDeep(searchRoot, "MuteRow")?.GetComponentInChildren<Toggle>(true);

        if (sfxValueText == null)
            sfxValueText = FindDeep(searchRoot, "SfxRow")?.Find("Value")?.GetComponent<TextMeshProUGUI>()
                ?? FindDeep(searchRoot, "SFXRow")?.Find("Value")?.GetComponent<TextMeshProUGUI>();

        if (musicValueText == null)
            musicValueText = FindDeep(searchRoot, "MusicRow")?.Find("Value")?.GetComponent<TextMeshProUGUI>();
    }

    void PlacePanelOnTop()
    {
        Canvas canvas = panel.GetComponentInParent<Canvas>(true);
        if (canvas != null && panel.transform.parent != canvas.transform)
        {
            panel.transform.SetParent(canvas.transform, false);
            StretchToParent(panel.GetComponent<RectTransform>());
        }

        panel.transform.SetAsLastSibling();
    }

    void StretchToParent(RectTransform rectTransform)
    {
        if (rectTransform == null) return;

        rectTransform.anchorMin = Vector2.zero;
        rectTransform.anchorMax = Vector2.one;
        rectTransform.pivot = new Vector2(0.5f, 0.5f);
        rectTransform.offsetMin = Vector2.zero;
        rectTransform.offsetMax = Vector2.zero;
        rectTransform.anchoredPosition = Vector2.zero;
        rectTransform.sizeDelta = Vector2.zero;
    }

    Transform FindDeep(Transform root, string objectName)
    {
        if (root == null) return null;
        if (root.name == objectName) return root;

        for (int i = 0; i < root.childCount; i++)
        {
            Transform found = FindDeep(root.GetChild(i), objectName);
            if (found != null)
                return found;
        }

        return null;
    }
}
