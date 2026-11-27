using System;
using UnityEngine;
using UnityEngine.UI;
using TMPro;

/// <summary>
/// Runtime difficulty picker shown after the player chooses VS Computer. Three options
/// — Easy / Medium / Hard — set GameMode.Difficulty, then invoke a callback to continue
/// into character select / the match. Self-contained overlay (own canvas), matching the
/// other runtime menus' style.
/// </summary>
public class DifficultySelect : MonoBehaviour
{
    Action<GameMode.AIDifficulty> _onPick;
    GameObject _root;

    public static void Show(Action<GameMode.AIDifficulty> onPick)
    {
        var go = UIOverlay.CreateCanvas("DifficultySelectCanvas",
            UIOverlay.Layer.DifficultySelect).gameObject;

        var ctrl = go.AddComponent<DifficultySelect>();
        ctrl._onPick = onPick;
        ctrl._root = go;
        ctrl.Build(go.transform);
    }

    void Build(Transform canvas)
    {
        NewImage(canvas, "Dim", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero,
            new Color(0f, 0f, 0f, 0.92f), true);

        var card = NewImage(canvas, "Card", Vector2.one * 0.5f, Vector2.one * 0.5f,
            Vector2.zero, new Vector2(820, 760), UIDesignSystem.HexColor("#161B30"), true);
        if (UIArtProvider.PanelModalShell != null)
        {
            card.sprite = UIArtProvider.PanelModalShell;
            card.type = Image.Type.Sliced;
            card.color = Color.white;
        }
        else
            UIArtProvider.ApplySliced(card, UIArtProvider.Rounded32);

        var title = NewText(canvas, "Title", new Vector2(0, 300), new Vector2(1400, 90), "SELECT DIFFICULTY",
            56f, UIFontProvider.ExtraBold, Color.white, TextAlignmentOptions.Center);
        title.characterSpacing = 6f;
        NewText(canvas, "Subtitle", new Vector2(0, 246), new Vector2(1200, 40),
            "How tough should the computer be?",
            24f, UIFontProvider.Medium, new Color(1, 1, 1, 0.6f), TextAlignmentOptions.Center);

        BuildOption(canvas, new Vector2(0, 110), "EASY", "Relaxed · the computer misses a lot",
            UIArtProvider.BtnSuccess, GameMode.AIDifficulty.Easy, false);
        BuildOption(canvas, new Vector2(0, -20), "MEDIUM", "Balanced · a fair fight",
            UIArtProvider.BtnGold, GameMode.AIDifficulty.Normal, true);
        BuildOption(canvas, new Vector2(0, -150), "HARD", "Ruthless · sharp aim, fast shots",
            UIArtProvider.BtnDanger, GameMode.AIDifficulty.Hard, false);

        NewButton(canvas, "BackBtn", new Vector2(0, -300), new Vector2(260, 80), "BACK",
            UIDesignSystem.HexColor("#1F2438", 0.95f), OnBack);
    }

    void BuildOption(Transform canvas, Vector2 pos, string label, string desc, Sprite gradient,
        GameMode.AIDifficulty diff, bool darkText)
    {
        var btnGo = new GameObject(label + "Btn", typeof(RectTransform));
        btnGo.transform.SetParent(canvas, false);
        var rt = btnGo.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = new Vector2(620, 120);
        rt.anchoredPosition = pos;

        var shadow = new GameObject("Shadow", typeof(RectTransform));
        shadow.transform.SetParent(btnGo.transform, false);
        var shadowRt = shadow.GetComponent<RectTransform>();
        shadowRt.anchorMin = shadowRt.anchorMax = new Vector2(0.5f, 0.5f);
        shadowRt.sizeDelta = new Vector2(620, 120);
        shadowRt.anchoredPosition = new Vector2(0, -5);
        var shadowImg = shadow.AddComponent<Image>();
        shadowImg.sprite = UIArtProvider.Pill128;
        shadowImg.type = Image.Type.Sliced;
        shadowImg.color = new Color(0, 0, 0, 0.35f);
        shadowImg.raycastTarget = false;

        var body = new GameObject("Body", typeof(RectTransform));
        body.transform.SetParent(btnGo.transform, false);
        var bodyRt = body.GetComponent<RectTransform>();
        bodyRt.anchorMin = Vector2.zero; bodyRt.anchorMax = Vector2.one;
        bodyRt.offsetMin = bodyRt.offsetMax = Vector2.zero;
        var bodyImg = body.AddComponent<Image>();
        bodyImg.sprite = gradient != null ? gradient : UIArtProvider.Pill128;
        bodyImg.type = gradient != null ? Image.Type.Simple : Image.Type.Sliced;
        bodyImg.color = Color.white;
        bodyImg.preserveAspect = false;

        var btn = btnGo.AddComponent<Button>();
        btn.targetGraphic = bodyImg;
        btn.onClick.AddListener(() => OnPick(diff));

        Color titleColor = darkText ? new Color(0.14f, 0.10f, 0.04f, 1f) : Color.white;
        Color descColor = darkText
            ? new Color(0.20f, 0.14f, 0.06f, 0.85f)
            : new Color(1f, 1f, 1f, 0.88f);

        // Centered label + description inside the pill (no left-edge float).
        var name = NewText(btnGo.transform, "Name", new Vector2(0, 16), new Vector2(560, 48), label,
            40f, UIFontProvider.ExtraBold, titleColor, TextAlignmentOptions.Center);
        name.characterSpacing = 3f;
        if (!darkText)
            TMPSafe.SetOutline(name, 0.2f, new Color(0f, 0f, 0f, 0.45f));

        NewText(btnGo.transform, "Desc", new Vector2(0, -22), new Vector2(560, 36), desc,
            20f, UIFontProvider.Medium, descColor, TextAlignmentOptions.Center);
    }

    void OnPick(GameMode.AIDifficulty diff)
    {
        GameMode.Difficulty = diff;
        var cb = _onPick;
        Destroy(_root);
        cb?.Invoke(diff);
    }

    void OnBack() => Destroy(_root);

    Image NewImage(Transform parent, string name, Vector2 aMin, Vector2 aMax, Vector2 pos, Vector2 size, Color color, bool raycast)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        if (aMin == Vector2.zero && aMax == Vector2.one)
        {
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
        }
        else
        {
            rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.sizeDelta = size; rt.anchoredPosition = pos;
        }
        var img = go.AddComponent<Image>();
        img.color = color; img.raycastTarget = raycast;
        return img;
    }

    TextMeshProUGUI NewText(Transform parent, string name, Vector2 pos, Vector2 size, string text,
        float fontSize, TMP_FontAsset font, Color color, TextAlignmentOptions align)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.sizeDelta = size; rt.anchoredPosition = pos;
        var tmp = go.AddComponent<TextMeshProUGUI>();
        tmp.text = text; tmp.fontSize = fontSize; tmp.color = color;
        tmp.alignment = align; tmp.raycastTarget = false; tmp.enableWordWrapping = false;
        UIFontProvider.Apply(tmp, font);
        return tmp;
    }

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
        img.color = color;
        UIArtProvider.ApplySliced(img, UIArtProvider.Pill128);
        var btn = go.AddComponent<Button>();
        btn.targetGraphic = img;
        btn.onClick.AddListener(() => onClick?.Invoke());
        var t = NewText(go.transform, "Label", Vector2.zero, size, label, 28f,
            UIFontProvider.Bold, Color.white, TextAlignmentOptions.Center);
        t.characterSpacing = 2f;
        return btn;
    }
}
