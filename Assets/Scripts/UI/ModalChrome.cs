using TMPro;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Shared runtime layout rules for kit modals that wear the painted <c>panel_shell_modal</c>.
///
/// The shell is 9-sliced with a 72-unit border; its gold inner line sits ~34 units in from the
/// edge and the corners are a large curve. The prefab kit placed the close button inside that
/// curved corner (Settings at 300,420 on an 800x980 card; Daily Rewards at 340,250 on 800x640),
/// so on both screens the X disc sat on top of the gold line. These helpers place chrome against
/// the shell's real geometry instead of the raw card edge.
/// </summary>
public static class ModalChrome
{
    /// <summary>Size of the painted shell's 9-slice border, in reference units.</summary>
    public const float ShellSlice = 72f;

    /// <summary>Distance from the card edge to the shell's gold inner line.</summary>
    public const float ShellRim = 34f;

    /// <summary>Applies the shared scrim alpha to the modal's full-screen "Dim".</summary>
    public static void ApplyScrim(Transform screen)
    {
        var dim = FindDeep(screen, "Dim")?.GetComponent<Image>();
        if (dim == null) return;
        dim.color = new Color(0f, 0f, 0f, UIDesignSystem.ModalScrimAlpha);
    }

    /// <summary>
    /// Parks the close button fully inside the shell's top-right corner slice and puts the
    /// title on the same centre line, so the header reads as one row.
    /// Returns the header row's centre Y (card-local).
    /// </summary>
    public static float PlaceHeader(RectTransform card, RectTransform close, RectTransform title,
        float closeSize = 64f)
    {
        if (card == null) return 0f;
        Vector2 half = card.rect.size * 0.5f;
        if (half.x < 1f) half = card.sizeDelta * 0.5f;

        float y = half.y - ShellSlice - closeSize * 0.5f;
        if (close != null)
        {
            CenterAnchor(close);
            close.sizeDelta = new Vector2(closeSize, closeSize);
            close.anchoredPosition = new Vector2(half.x - ShellSlice - closeSize * 0.5f, y);

            // The kit hangs a 96px "Shadow" disc under a 56-64px button, which reads as a
            // dark halo spilling onto the rim. Keep it the same size as the disc.
            var shadow = close.Find("Shadow") as RectTransform;
            if (shadow != null)
            {
                shadow.sizeDelta = new Vector2(closeSize, closeSize);
                shadow.anchoredPosition = new Vector2(0f, -3f);
            }
            var icon = close.Find("Icon") as RectTransform;
            if (icon != null) icon.sizeDelta = new Vector2(closeSize * 0.5f, closeSize * 0.5f);
        }

        if (title != null)
        {
            CenterAnchor(title);
            title.anchoredPosition = new Vector2(0f, y);
        }
        return y;
    }

    public static void CenterAnchor(RectTransform rt)
    {
        if (rt == null) return;
        rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
    }

    /// <summary>Moves a centre-anchored child to (x, y), optionally resizing it.</summary>
    public static RectTransform Place(Transform root, string name, float x, float y,
        float width = -1f, float height = -1f)
    {
        var rt = FindDeep(root, name) as RectTransform;
        if (rt == null) return null;
        CenterAnchor(rt);
        rt.anchoredPosition = new Vector2(x, y);
        if (width > 0f || height > 0f)
            rt.sizeDelta = new Vector2(width > 0f ? width : rt.sizeDelta.x,
                                       height > 0f ? height : rt.sizeDelta.y);
        return rt;
    }

    /// <summary>Places a left-aligned label so its LEFT edge sits at <paramref name="left"/>.</summary>
    public static void PlaceLeft(Transform root, string name, float left, float y, float width)
    {
        var rt = Place(root, name, left + width * 0.5f, y, width);
        var tmp = rt != null ? rt.GetComponent<TextMeshProUGUI>() : null;
        if (tmp != null)
        {
            tmp.alignment = TextAlignmentOptions.MidlineLeft;
            tmp.enableWordWrapping = false;
        }
    }

    /// <summary>Places an element so its RIGHT edge sits at <paramref name="right"/>.</summary>
    public static void PlaceRight(Transform root, string name, float right, float y, float width)
    {
        var rt = Place(root, name, right - width * 0.5f, y, width);
        var tmp = rt != null ? rt.GetComponent<TextMeshProUGUI>() : null;
        if (tmp != null)
        {
            tmp.alignment = TextAlignmentOptions.MidlineRight;
            tmp.enableWordWrapping = false;
        }
    }

    public static Transform FindDeep(Transform root, string objectName)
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
