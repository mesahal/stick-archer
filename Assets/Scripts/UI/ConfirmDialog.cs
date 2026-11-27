using System;
using UnityEngine;
using UnityEngine.UI;
using TMPro;

/// <summary>
/// Runtime confirmation modal: title, message, a destructive confirm and a cancel, over a
/// dim overlay. Self-contained so any screen can request a confirmation without scene wiring.
/// Used by the Settings "Reset Progress" action.
///
/// Built on the same chrome as every other modal — its own overlay canvas from
/// <see cref="UIOverlay"/>, painted <c>panel_shell_*</c> / <c>btn_shell_*</c> plates,
/// design-system type sizes and <see cref="ButtonAnimator"/> press feedback. It previously
/// used flat colours, skipped CLChromePolish entirely and parented itself into whichever
/// canvas happened to have the highest sorting order. See designs/UI_AUDIT.md §3.12.
/// </summary>
public static class ConfirmDialog
{
    public static void Show(string title, string message, string confirmLabel, Action onConfirm)
    {
        // Own canvas, above Settings (which is where the only caller lives). Parenting into
        // "whatever canvas sorts highest" was non-deterministic on ties.
        UIEventSystem.Ensure();
        var canvas = UIOverlay.CreateCanvas("ConfirmDialogCanvas", UIOverlay.Layer.Confirm);
        GameObject rootGO = canvas.gameObject;

        // Dim — blocks input, closes on background tap (= cancel).
        var root = new GameObject("Dim", typeof(RectTransform));
        root.transform.SetParent(canvas.transform, false);
        var rrt = root.GetComponent<RectTransform>();
        rrt.anchorMin = Vector2.zero; rrt.anchorMax = Vector2.one;
        rrt.offsetMin = rrt.offsetMax = Vector2.zero;

        var dim = root.AddComponent<Image>();
        dim.color = new Color(0f, 0f, 0f, 0.65f); // matches the modal dim in 00_foundations §H

        var bgBtn = root.AddComponent<Button>();
        bgBtn.targetGraphic = dim;
        bgBtn.transition = Selectable.Transition.None;
        bgBtn.onClick.AddListener(() => UnityEngine.Object.Destroy(rootGO));

        // Modal card — named "Card" so CLChromePolish.PolishModalCard picks it up.
        var card = new GameObject("Card", typeof(RectTransform));
        card.transform.SetParent(root.transform, false);
        var crt = card.GetComponent<RectTransform>();
        crt.anchorMin = crt.anchorMax = crt.pivot = new Vector2(0.5f, 0.5f);
        crt.sizeDelta = new Vector2(820f, 460f);
        var cardImg = card.AddComponent<Image>();
        // Painted shell first, flat token fill only as a fallback.
        if (UIArtProvider.PanelModalShell != null)
        {
            cardImg.sprite = UIArtProvider.PanelModalShell;
            cardImg.type = Image.Type.Sliced;
            cardImg.color = Color.white;
        }
        else
        {
            cardImg.color = UIDesignSystem.BgPanel;
            UIArtProvider.ApplySliced(cardImg, UIArtProvider.Rounded32);
        }
        // Card must eat taps so they don't fall through to the dim and cancel the dialog.
        cardImg.raycastTarget = true;

        MakeText(card.transform, "Title", title, UIDesignSystem.FontH2, UIFontProvider.ExtraBold,
            UIDesignSystem.TextPrimary, new Vector2(0f, 150f), new Vector2(740f, 70f),
            TextAlignmentOptions.Center);
        MakeText(card.transform, "Body", message, UIDesignSystem.FontSmall, UIFontProvider.Medium,
            UIDesignSystem.TextSecondary, new Vector2(0f, 30f), new Vector2(720f, 160f),
            TextAlignmentOptions.Top);

        // Cancel left, destructive right — the platform convention, and this is the only
        // irreversible action in the game.
        MakeButton(card.transform, "CancelBtn", "CANCEL", new Vector2(-150f, -150f),
            UIArtProvider.BtnPrimary, UIDesignSystem.Primary,
            () => UnityEngine.Object.Destroy(rootGO));

        MakeButton(card.transform, "ConfirmBtn", confirmLabel, new Vector2(150f, -150f),
            UIArtProvider.BtnDanger, UIDesignSystem.Danger,
            () =>
            {
                onConfirm?.Invoke();
                UnityEngine.Object.Destroy(rootGO);
            });

        // Same gloss / gold rim / shadow / readable-label pass every other modal gets.
        CLChromePolish.Apply(canvas.transform);
    }

    static void MakeText(Transform parent, string name, string text, float size, TMP_FontAsset font,
        Color color, Vector2 pos, Vector2 sizeDelta, TextAlignmentOptions align)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = sizeDelta; rt.anchoredPosition = pos;
        var tmp = go.AddComponent<TextMeshProUGUI>();
        tmp.text = text; tmp.fontSize = size; tmp.color = color; tmp.alignment = align;
        tmp.raycastTarget = false;
        UIFontProvider.Apply(tmp, font);
    }

    static void MakeButton(Transform parent, string name, string label, Vector2 pos,
        Sprite shell, Color fallbackTint, Action onClick)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
        // Design token: secondary button is 560x90. Two side by side inside an 820 card
        // gets the token height and the widest width that leaves a 16px gutter.
        rt.sizeDelta = new Vector2(280f, UIDesignSystem.BtnSecondarySize.y);
        rt.anchoredPosition = pos;

        // Body child so CLChromePolish's Find("Body") / Find("Label") lookups resolve.
        var body = new GameObject("Body", typeof(RectTransform));
        body.transform.SetParent(go.transform, false);
        var brt = body.GetComponent<RectTransform>();
        brt.anchorMin = Vector2.zero; brt.anchorMax = Vector2.one;
        brt.offsetMin = brt.offsetMax = Vector2.zero;

        var img = body.AddComponent<Image>();
        if (shell != null)
        {
            img.sprite = shell;
            img.type = Image.Type.Simple;
            img.color = Color.white;
        }
        else
        {
            img.color = fallbackTint;
            UIArtProvider.ApplySliced(img, UIArtProvider.Pill128);
        }
        img.raycastTarget = true;

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = img;
        btn.onClick.AddListener(() => onClick?.Invoke());

        // Press punch — every other button in the app has this; these two did not.
        var anim = go.AddComponent<ButtonAnimator>();
        anim.slideInOnEnable = false;

        var txtGO = new GameObject("Label", typeof(RectTransform));
        txtGO.transform.SetParent(body.transform, false);
        var trt = txtGO.GetComponent<RectTransform>();
        trt.anchorMin = Vector2.zero; trt.anchorMax = Vector2.one;
        trt.offsetMin = trt.offsetMax = Vector2.zero;
        var tmp = txtGO.AddComponent<TextMeshProUGUI>();
        tmp.text = label;
        tmp.fontSize = UIDesignSystem.FontBody;
        tmp.color = UIDesignSystem.TextPrimary;
        tmp.alignment = TextAlignmentOptions.Center;
        tmp.enableWordWrapping = false;
        tmp.raycastTarget = false;
        UIFontProvider.Apply(tmp, UIFontProvider.ExtraBold);
    }
}
