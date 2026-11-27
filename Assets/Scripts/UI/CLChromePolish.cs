using TMPro;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Runtime Cricket League chrome upgrade for baked scenes and prefab screens.
/// Pack C painted props already look premium; this raises kit chrome (buttons,
/// modal cards, titles) to match — dual shadows, gloss highlight, stronger stroke,
/// gold micro-rim, title underlay.
/// </summary>
public static class CLChromePolish
{
    const float HighlightAlpha = 0.42f;
    const float BorderAlpha = 0.34f;
    const float GoldRimAlpha = 0.55f;

    /// <summary>Polish entire canvas tree once (idempotent via markers).</summary>
    public static void Apply(Transform root)
    {
        if (root == null) return;

        // Painted Wave E shells first so PolishButton can skip layered chrome.
        ApplyWaveEShells(root);

        foreach (var btn in root.GetComponentsInChildren<Button>(true))
            PolishButton(btn.transform);

        foreach (var btn in root.GetComponentsInChildren<Button>(true))
            EnsureReadableButtonLabel(btn.transform);

        foreach (var tmp in root.GetComponentsInChildren<TextMeshProUGUI>(true))
            PolishTitle(tmp);

        foreach (var t in root.GetComponentsInChildren<Transform>(true))
        {
            if (t.name == "Modal" || t.name == "Card" || t.name == "Panel")
                PolishModalCard(t);
        }
    }

    /// <summary>Swap Wave E painted shells onto known MainMenu / kit button roots.</summary>
    public static void ApplyWaveEShells(Transform root)
    {
        if (root == null) return;

        foreach (var btn in root.GetComponentsInChildren<Button>(true))
        {
            // VisualOverhaul puts Button on child "Btn"; kit puts it on the named root.
            Transform shellRoot = btn.transform;
            if (shellRoot.name == "Btn" && shellRoot.parent != null)
                shellRoot = shellRoot.parent;

            string n = shellRoot.name;
            string label = "";
            var lbl = btn.transform.Find("Label")?.GetComponent<TextMeshProUGUI>()
                ?? shellRoot.Find("Btn/Label")?.GetComponent<TextMeshProUGUI>()
                ?? shellRoot.Find("Body/Label")?.GetComponent<TextMeshProUGUI>();
            if (lbl != null) label = lbl.text ?? "";

            Sprite shell = ResolveButtonShell(n, label);
            if (shell != null)
                ApplyShellSprite(shellRoot, shell);
        }

        // Modal / card panels
        Sprite modal = UIArtProvider.PanelModalShell;
        Sprite card = UIArtProvider.PanelCardShell;
        Sprite hudPill = UIArtProvider.HudPillShell;
        foreach (var t in root.GetComponentsInChildren<Transform>(true))
        {
            if (modal != null && (t.name == "Modal" || t.name == "Card" || t.name == "Panel"
                || t.name == "Modal_Shell" || t.name == "Panel_Card"))
                ApplyShellOnSelfOrBackground(t, modal);
            // Only the tall character card takes the painted card shell. The small
            // reward cards (HourlyCard/TwelveHourCard) are a different aspect ratio —
            // the shell's gold nameplate/frame would clip their header text — so they
            // keep their own proportional frame from BuildRewardCard.
            if (card != null && t.name == "CharacterCard")
                ApplyShellOnSelfOrBackground(t, card);
            if (hudPill != null && (t.name == "RoundBadge" || t.name == "WindBadge"
                || t.name == "HUD_PlayerPanel" || t.name == "P1Hud" || t.name == "P2Hud"
                || t.name == "ProfilePill"))
            {
                if (t.name == "ProfilePill")
                {
                    var img = t.GetComponent<Image>();
                    if (img != null && hudPill != null)
                    {
                        // Wide capsule only — never the 1920 plate profile shell.
                        UIArtProvider.ApplyCapsuleShell(img, hudPill);
                    }
                    var border = t.Find("Border");
                    if (border != null) border.gameObject.SetActive(false);
                    var hl = t.Find("Highlight");
                    if (hl != null) hl.gameObject.SetActive(false);
                    continue;
                }

                var panelImg = t.GetComponent<Image>();
                if (panelImg != null && (t.name == "RoundBadge" || t.name == "WindBadge" || t.name == "HUD_PlayerPanel"))
                {
                    UIArtProvider.ApplyCapsuleShell(panelImg, hudPill);
                }
                else if (t.name == "P1Hud" || t.name == "P2Hud")
                {
                    var panel = t.Find("HUD_PlayerPanel");
                    var pImg = panel != null ? panel.GetComponent<Image>() : t.GetComponent<Image>();
                    if (pImg != null)
                    {
                        UIArtProvider.ApplyCapsuleShell(pImg, hudPill);
                        pImg.enabled = true;
                    }
                }
            }
        }
    }

    static Sprite ResolveButtonShell(string objectName, string label)
    {
        string n = (objectName ?? "") + " " + (label ?? "");
        if (n.IndexOf("Online", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Primary", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Confirm", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Resume", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Menu", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("MAIN MENU", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("PLAY ONLINE", System.StringComparison.OrdinalIgnoreCase) >= 0)
            return UIArtProvider.BtnPrimary;
        if (n.IndexOf("Computer", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Success", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Practice", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Rematch", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("VS COMPUTER", System.StringComparison.OrdinalIgnoreCase) >= 0)
            return UIArtProvider.BtnSuccess;
        if (n.IndexOf("Quit", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Danger", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Cancel", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Reset", System.StringComparison.OrdinalIgnoreCase) >= 0)
            return UIArtProvider.BtnDanger;
        if (n.IndexOf("Gold", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Retry", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("Settings", System.StringComparison.OrdinalIgnoreCase) >= 0
            || n.IndexOf("SETTINGS", System.StringComparison.OrdinalIgnoreCase) >= 0)
            return UIArtProvider.BtnGold;
        return null;
    }

    static void ApplyShellSprite(Transform buttonRoot, Sprite shell)
    {
        if (buttonRoot == null || shell == null) return;

        Transform body = buttonRoot.Find("Body") ?? buttonRoot.Find("Btn");
        if (body == null && buttonRoot.name == "Btn")
            body = buttonRoot;

        Image target = null;
        if (body != null)
        {
            // Kill the old gradient Fill + Mask so the painted shell is the only plate.
            var fill = body.Find("Fill");
            if (fill != null)
                fill.gameObject.SetActive(false);

            var mask = body.GetComponent<Mask>();
            if (mask != null)
                UnityEngine.Object.Destroy(mask);

            target = body.GetComponent<Image>();
        }
        if (target == null)
            target = buttonRoot.GetComponent<Image>();
        if (target == null) return;

        target.sprite = shell;
        // Button shells are painted plates — Simple preserves bevel/gloss.
        // HUD/panel shells stay Sliced (variable sizes).
        bool isBtnShell = shell.name != null && shell.name.StartsWith("btn_shell_");
        target.type = isBtnShell ? Image.Type.Simple : Image.Type.Sliced;
        target.color = Color.white;
        target.pixelsPerUnitMultiplier = 1f;
        target.enabled = true;
        target.raycastTarget = true;

        // Hide stacked kit chrome that fights painted shells (under wrap and body)
        string[] chromeKids = { "GoldRim", "Border", "Highlight", "AmbientShadow", "Shadow", "DropShadow" };
        void HideChrome(Transform parent)
        {
            if (parent == null) return;
            for (int i = 0; i < parent.childCount; i++)
            {
                var c = parent.GetChild(i);
                for (int k = 0; k < chromeKids.Length; k++)
                {
                    if (c.name == chromeKids[k] || c.name.StartsWith("DropShadow"))
                        c.gameObject.SetActive(false);
                }
            }
        }
        HideChrome(buttonRoot);
        HideChrome(body);
    }

    static void ApplyShellOnSelfOrBackground(Transform t, Sprite shell)
    {
        if (t == null || shell == null) return;
        var bg = t.Find("Background") ?? t.Find("Fill") ?? t.Find("CardBg") ?? t.Find("Inner");
        var img = bg != null ? bg.GetComponent<Image>() : t.GetComponent<Image>();
        if (img == null) return;
        img.sprite = shell;
        img.type = Image.Type.Sliced;
        img.color = Color.white;
    }

    /// <summary>
    /// White TMP on light enamel shells (gold / washed primary) is unreadable.
    /// Call after shell swap so early-return PolishButton still gets contrast.
    /// </summary>
    public static void EnsureReadableButtonLabel(Transform buttonRoot)
    {
        if (buttonRoot == null) return;
        Transform body = buttonRoot.Find("Body") ?? buttonRoot.Find("Btn");
        var label = buttonRoot.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? (body != null ? body.Find("Label")?.GetComponent<TextMeshProUGUI>() : null);
        if (label == null) return;

        var bodyImg = body != null ? body.GetComponent<Image>() : buttonRoot.GetComponent<Image>();
        Sprite spr = bodyImg != null ? bodyImg.sprite : null;
        string sn = spr != null ? spr.name ?? "" : "";
        string bn = buttonRoot.name ?? "";

        bool lightShell = sn.IndexOf("gold", System.StringComparison.OrdinalIgnoreCase) >= 0
            || sn.IndexOf("warning", System.StringComparison.OrdinalIgnoreCase) >= 0
            || bn.IndexOf("Settings", System.StringComparison.OrdinalIgnoreCase) >= 0;

        // If shell is missing and body is near-white, treat as light plate.
        if (!lightShell && bodyImg != null && bodyImg.sprite != null
            && !sn.StartsWith("btn_shell_") && bodyImg.color.grayscale > 0.85f)
            lightShell = true;

        if (lightShell)
        {
            label.color = new Color(0.08f, 0.10f, 0.16f, 1f);
            TMPSafe.SetOutline(label, 0f, Color.clear);
        }
        else if (label.color.r > 0.85f && label.color.g > 0.85f && label.color.b > 0.85f)
        {
            TMPSafe.SetOutlineAtLeast(label, 0.22f, new Color(0f, 0f, 0f, 0.55f));
        }
    }

    public static void PolishButton(Transform buttonRoot)
    {
        if (buttonRoot == null) return;
        // Skip extra kit layering when Wave E shell already applied
        Transform body = buttonRoot.Find("Body") ?? buttonRoot.Find("Btn");
        var check = body != null ? body.GetComponent<Image>() : buttonRoot.GetComponent<Image>();
        if (check != null && check.sprite != null && check.sprite.name.StartsWith("btn_shell_"))
            return;
        if (buttonRoot.Find("__CLChrome") != null) return;

        var marker = new GameObject("__CLChrome");
        marker.transform.SetParent(buttonRoot, false);
        marker.hideFlags = HideFlags.HideAndDontSave;

        var rt = buttonRoot as RectTransform;
        if (rt == null) return;
        Vector2 size = rt.sizeDelta;
        if (size.x < 8f || size.y < 8f)
            size = new Vector2(640f, 140f);

        Image bodyImg = body != null ? body.GetComponent<Image>() : null;

        // Ensure top gloss highlight inside masked body
        if (body != null && body.Find("Highlight") == null)
        {
            var hl = new GameObject("Highlight", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
            hl.transform.SetParent(body, false);
            var hlRt = hl.GetComponent<RectTransform>();
            hlRt.anchorMin = new Vector2(0f, 0.68f);
            hlRt.anchorMax = Vector2.one;
            hlRt.offsetMin = hlRt.offsetMax = Vector2.zero;
            var hlImg = hl.GetComponent<Image>();
            hlImg.color = new Color(1f, 1f, 1f, HighlightAlpha);
            hlImg.raycastTarget = false;
            hl.transform.SetAsLastSibling();
        }

        // Gold micro-rim behind white border (Pack C gold language)
        if (buttonRoot.Find("GoldRim") == null && buttonRoot.Find("Border") != null)
        {
            Sprite shape = FindShapeSprite(buttonRoot);
            var gold = new GameObject("GoldRim", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
            gold.transform.SetParent(buttonRoot, false);
            var gr = gold.GetComponent<RectTransform>();
            gr.anchorMin = gr.anchorMax = new Vector2(0.5f, 0.5f);
            gr.pivot = new Vector2(0.5f, 0.5f);
            gr.sizeDelta = size + new Vector2(7f, 7f);
            gr.anchoredPosition = Vector2.zero;
            var gImg = gold.GetComponent<Image>();
            gImg.sprite = shape;
            gImg.type = Image.Type.Sliced;
            gImg.color = new Color(1f, 0.85f, 0.2f, GoldRimAlpha);
            gImg.raycastTarget = false;
            // Insert behind Border
            var border = buttonRoot.Find("Border");
            gold.transform.SetSiblingIndex(Mathf.Max(0, border.GetSiblingIndex()));
        }

        var borderT = buttonRoot.Find("Border");
        if (borderT != null)
        {
            var bImg = borderT.GetComponent<Image>();
            if (bImg != null)
                bImg.color = new Color(1f, 1f, 1f, BorderAlpha);
        }

        // Ambient shadow if missing
        if (buttonRoot.Find("AmbientShadow") == null &&
            buttonRoot.Find("DropShadow") == null &&
            buttonRoot.Find("Shadow") == null)
        {
            Sprite shape = FindShapeSprite(buttonRoot) ?? UIArtProvider.Pill128;
            if (shape != null)
            {
                AddShadow(buttonRoot, "AmbientShadow", size * 1.07f, new Vector2(0f, -14f),
                    new Color(0f, 0f, 0f, 0.20f), shape);
                AddShadow(buttonRoot, "Shadow", size, new Vector2(0f, -6f),
                    new Color(0f, 0f, 0f, 0.38f), shape);
            }
        }

        // Button label: Inter ExtraBold + spacing
        var label = buttonRoot.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? (body != null ? body.Find("Label")?.GetComponent<TextMeshProUGUI>() : null);
        if (label != null)
        {
            if (UIFontProvider.ExtraBold != null)
                UIFontProvider.Apply(label, UIFontProvider.ExtraBold);
            label.characterSpacing = Mathf.Max(label.characterSpacing, 3f);
            label.enableWordWrapping = false;

            // Painted gold/warning shells read as light enamel — white TMP is invisible.
            Sprite spr = bodyImg != null ? bodyImg.sprite : null;
            string sn = spr != null ? spr.name ?? "" : "";
            bool lightShell = sn.IndexOf("gold", System.StringComparison.OrdinalIgnoreCase) >= 0
                || sn.IndexOf("warning", System.StringComparison.OrdinalIgnoreCase) >= 0
                || buttonRoot.name.IndexOf("Settings", System.StringComparison.OrdinalIgnoreCase) >= 0;
            if (lightShell)
                label.color = new Color(0.08f, 0.10f, 0.16f, 1f);
            else if (label.color.r > 0.85f && label.color.g > 0.85f && label.color.b > 0.85f)
                TMPSafe.SetOutlineAtLeast(label, 0.22f, new Color(0f, 0f, 0f, 0.55f));
        }

        if (bodyImg != null)
            bodyImg.color = Color.white;
    }

    public static void PolishTitle(TextMeshProUGUI tmp)
    {
        if (tmp == null) return;
        if (tmp.fontSize < 42f) return;
        string n = tmp.gameObject.name;
        bool titleish = n == "Title" || n.Contains("Title") || n == "Subtitle" && tmp.fontSize >= 48f
            || tmp.fontSize >= 72f;
        if (!titleish && tmp.fontSize < 72f) return;
        // fontSharedMaterial, not fontMaterial — the fontMaterial getter instances a material
        // and throws on a label TMP has not awakened yet. It already returns the per-object
        // material once one has been assigned, so the underlay check is equivalent.
        var mat = tmp.fontSharedMaterial;
        if (mat != null && mat.IsKeywordEnabled("UNDERLAY_ON"))
            return;
        UIFontProvider.ApplyTitleDropShadow(tmp);
        if (tmp.characterSpacing < 2f && tmp.fontSize >= 48f)
            tmp.characterSpacing = tmp.fontSize >= 100f ? 8f : 4f;
    }

    public static void PolishModalCard(Transform card)
    {
        if (card == null) return;
        if (card.Find("__CLModal") != null) return;

        var marker = new GameObject("__CLModal");
        marker.transform.SetParent(card, false);
        marker.hideFlags = HideFlags.HideAndDontSave;

        var rt = card as RectTransform;
        Vector2 size = rt != null ? rt.sizeDelta : new Vector2(800f, 600f);
        if (size.x < 40f) size = new Vector2(800f, 600f);

        Transform bg = card.Find("Background") ?? card.Find("Fill") ?? card.Find("CardBg");
        var bgImg = bg != null ? bg.GetComponent<Image>() : card.GetComponent<Image>();
        bool hasWaveEShell = bgImg != null && bgImg.sprite != null
            && (bgImg.sprite.name.StartsWith("panel_shell_") || bgImg.sprite.name.StartsWith("hud_shell_"));

        // Prefer painted Wave E modal shell over flat panel_bg
        if (!hasWaveEShell && UIArtProvider.PanelModalShell != null && bgImg != null)
        {
            bgImg.sprite = UIArtProvider.PanelModalShell;
            bgImg.type = Image.Type.Sliced;
            bgImg.color = Color.white;
            hasWaveEShell = true;
        }

        if (hasWaveEShell)
        {
            // The painted shell already draws its own frame inset from the card
            // edge. The flat kit stroke/accent bar are anchored to the raw edge,
            // so they float outside the frame — hide them. The accent can be a
            // child of either the card or its Background/Fill wrapper.
            var strokeHide = card.Find("Stroke") ?? card.Find("Border");
            if (strokeHide != null) strokeHide.gameObject.SetActive(false);
            var accent = card.Find("TopAccent") ?? (bg != null ? bg.Find("TopAccent") : null);
            if (accent != null) accent.gameObject.SetActive(false);
            return;
        }

        // Stronger outer stroke
        Transform stroke = card.Find("Stroke") ?? card.Find("Border");
        Image strokeImg = stroke != null ? stroke.GetComponent<Image>() : null;
        if (strokeImg != null)
            strokeImg.color = new Color(1f, 1f, 1f, 0.30f);

        // Prefer panel_bg gradient on Background / Fill
        if (bgImg != null && UIArtProvider.PanelBg != null)
        {
            bgImg.sprite = UIArtProvider.PanelBg;
            bgImg.type = Image.Type.Simple;
            bgImg.color = Color.white;
        }

        // Ambient shadow behind card
        if (card.Find("AmbientShadow") == null && card.Find("Shadow") != null)
        {
            Sprite shape = UIArtProvider.Rounded32;
            if (shape != null)
                AddShadow(card, "AmbientShadow", size * 1.06f, new Vector2(0f, -14f),
                    new Color(0f, 0f, 0f, 0.22f), shape);
        }


        // Gold top accent if missing
        if (card.Find("TopAccent") == null && (bg != null || card.Find("Fill") != null))
        {
            Transform parent = bg != null ? bg : card;
            if (parent.Find("TopAccent") == null)
            {
                var accent = new GameObject("TopAccent", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
                accent.transform.SetParent(parent, false);
                var aRt = accent.GetComponent<RectTransform>();
                aRt.anchorMin = new Vector2(0f, 1f);
                aRt.anchorMax = new Vector2(1f, 1f);
                aRt.pivot = new Vector2(0.5f, 1f);
                aRt.sizeDelta = new Vector2(-16f, 6f);
                aRt.anchoredPosition = new Vector2(0f, -4f);
                var aImg = accent.GetComponent<Image>();
                aImg.color = UIDesignSystem.Gold;
                aImg.raycastTarget = false;
            }
        }
    }

    static Sprite FindShapeSprite(Transform buttonRoot)
    {
        foreach (var img in buttonRoot.GetComponentsInChildren<Image>(true))
        {
            if (img.sprite == null) continue;
            string sn = img.sprite.name;
            if (sn.Contains("pill") || sn.Contains("rounded") || sn.Contains("circle"))
                return img.sprite;
        }
        return UIArtProvider.Pill128;
    }

    static void AddShadow(Transform parent, string name, Vector2 size, Vector2 pos, Color color, Sprite shape)
    {
        var go = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
        go.transform.SetParent(parent, false);
        go.transform.SetAsFirstSibling();
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.pivot = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = size;
        rt.anchoredPosition = pos;
        var img = go.GetComponent<Image>();
        img.sprite = shape;
        img.type = Image.Type.Sliced;
        img.color = color;
        img.raycastTarget = false;
    }
}
