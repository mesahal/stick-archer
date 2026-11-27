using UnityEngine;

/// <summary>
/// Resizes this RectTransform to the device safe area (notches, rounded
/// corners, gesture bars). Put each screen's interactive content under a child
/// with this component; keep full-bleed backgrounds OUTSIDE it so the art still
/// fills the screen.
/// </summary>
[RequireComponent(typeof(RectTransform))]
[DisallowMultipleComponent]
public class SafeAreaFitter : MonoBehaviour
{
    RectTransform _rt;
    Rect _lastSafe;
    Vector2Int _lastRes;

    /// <summary>
    /// Runtime retrofit for a screen whose prefab was built without a SafeArea child: adds one
    /// and moves every direct child into it except the named full-bleed ones (backdrops, dims),
    /// which stay outside so they still cover the cutout. No-op if the screen already has a
    /// fitter. Children keep their anchored layout — the new parent is the same size as the old
    /// one until the fitter insets it. Call it AFTER any direct-child <c>Find</c> lookups on
    /// the screen root, because those paths gain a "SafeArea/" prefix.
    /// </summary>
    public static RectTransform WrapContent(Transform screenRoot, params string[] fullBleed)
    {
        if (screenRoot == null) return null;

        var existing = screenRoot.GetComponentInChildren<SafeAreaFitter>(true);
        if (existing != null) return existing.transform as RectTransform;

        var toMove = new System.Collections.Generic.List<Transform>();
        for (int i = 0; i < screenRoot.childCount; i++)
        {
            var child = screenRoot.GetChild(i);
            if (fullBleed != null && System.Array.IndexOf(fullBleed, child.name) >= 0) continue;
            toMove.Add(child);
        }

        var go = new GameObject("SafeArea", typeof(RectTransform));
        go.layer = screenRoot.gameObject.layer;
        var rt = go.GetComponent<RectTransform>();
        rt.SetParent(screenRoot, false);
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = rt.offsetMax = Vector2.zero;

        // Same order as before, so draw order between the moved children is unchanged.
        foreach (var child in toMove)
            child.SetParent(rt, false);

        go.AddComponent<SafeAreaFitter>();
        return rt;
    }

    void Awake()
    {
        _rt = GetComponent<RectTransform>();
        Apply();
    }

    void Update()
    {
        if (Screen.safeArea != _lastSafe ||
            Screen.width != _lastRes.x || Screen.height != _lastRes.y)
            Apply();
    }

    void Apply()
    {
        if (Screen.width <= 0 || Screen.height <= 0) return;

        _lastSafe = Screen.safeArea;
        _lastRes = new Vector2Int(Screen.width, Screen.height);

        Vector2 min = _lastSafe.position;
        Vector2 max = _lastSafe.position + _lastSafe.size;
        min.x /= Screen.width;  min.y /= Screen.height;
        max.x /= Screen.width;  max.y /= Screen.height;

        if (float.IsNaN(min.x) || float.IsNaN(min.y) || float.IsNaN(max.x) || float.IsNaN(max.y))
            return;

        _rt.anchorMin = min;
        _rt.anchorMax = max;
        _rt.offsetMin = Vector2.zero;
        _rt.offsetMax = Vector2.zero;
    }
}
