using System;
using TMPro;
using UnityEngine;

/// <summary>
/// Safe wrappers for the TMP properties that allocate a per-object material on assignment
/// (<c>outlineWidth</c>, <c>fontMaterial</c>).
///
/// Those setters dereference <c>m_sharedMaterial</c> / <c>m_canvasRenderer</c>, which TMP only
/// assigns in <c>Awake</c>. On a label whose GameObject has never been active — a hidden modal
/// prefab, a freshly instantiated overlay — Awake has not run yet, so the assignment throws:
/// <c>ArgumentNullException</c> out of <c>CreateMaterialInstance</c> when the shared material is
/// null, or <c>NullReferenceException</c> on the canvas renderer when it isn't.
///
/// The polish passes deliberately walk inactive trees (<c>GetComponentsInChildren(true)</c>), so
/// the rule is: apply now when the label is live, otherwise re-apply on its first enable.
/// </summary>
public static class TMPSafe
{
    /// <summary>True when TMP's Awake has run and a shared material exists to instance from.</summary>
    public static bool IsReady(TMP_Text text)
        => text != null && text.gameObject.activeInHierarchy && text.fontSharedMaterial != null;

    /// <summary>Run <paramref name="apply"/> now if the label is live, else on its first enable.</summary>
    public static void WhenReady(TMP_Text text, Action<TMP_Text> apply)
    {
        if (text == null || apply == null) return;

        if (IsReady(text)) { apply(text); return; }

        TMPDeferredApply.Schedule(text, apply);
    }

    /// <summary>Set outline width (and colour, when the width is non-zero).</summary>
    public static void SetOutline(TMP_Text text, float width, Color color)
    {
        WhenReady(text, t =>
        {
            // Game labels (Lilita One) carry outline + shadow in their shared material. A
            // per-label outline call would instance that material and override the preset
            // (and can swap an older Inter instance back onto the renderer). Skip them.
            if (UIFontProvider.IsDisplayFont(t.font)) return;
            t.outlineWidth = width;
            if (width > 0f) t.outlineColor = color;
        });
    }

    /// <summary>Raise the outline to at least <paramref name="width"/>, leaving a thicker one alone.</summary>
    public static void SetOutlineAtLeast(TMP_Text text, float width, Color color)
    {
        if (text == null) return;
        SetOutline(text, Mathf.Max(text.outlineWidth, width), color);
    }
}
