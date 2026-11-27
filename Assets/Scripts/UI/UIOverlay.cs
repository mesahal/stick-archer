using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Single source of truth for every runtime overlay canvas.
///
/// Before this existed, each presenter built its own Canvas + CanvasScaler inline and
/// they had drifted apart: seven canvases used <c>matchWidthOrHeight = 0.5</c> and three
/// used <c>1.0</c>, so opening Settings from the Main Menu visibly re-scaled the whole UI.
/// Sorting orders were ad-hoc magic numbers with a lobby/pause collision at 500.
///
/// See <c>designs/UI_AUDIT.md</c> §G-1/G-2 and <c>Documentation/DECISIONS.md</c>.
/// </summary>
public static class UIOverlay
{
    /// <summary>Reference resolution every screen is authored against.</summary>
    public static readonly Vector2 ReferenceResolution = new Vector2(1920f, 1080f);

    /// <summary>
    /// Match height, not a 0.5 blend. The game is landscape-locked
    /// (ProjectSettings <c>defaultScreenOrientation: 3</c>) and every screen is authored
    /// 1080 tall, while target phones are *wider* than 16:9 (18:9 … 21:9).
    ///
    /// With 0.5 on a 2400x1080 device the scale factor is 1.118, so the canvas is only
    /// 966 reference-pixels tall — the bottom and top 57px of every layout fall off
    /// screen. Matching height keeps the full 1080 design visible on any phone and
    /// spends the extra device width as side margin.
    /// </summary>
    public const float MatchWidthOrHeight = 1f;

    /// <summary>
    /// Named sorting layers, ordered by how "interrupting" a surface is. Gaps of 50 leave
    /// room to slot a surface in without renumbering.
    /// </summary>
    public static class Layer
    {
        public const int Screen         = 0;    // main menu / in-scene screens
        public const int CharacterSelect = 400;
        public const int DifficultySelect = 410;
        public const int DailyRewards   = 450;
        public const int Lobby          = 500;
        public const int PauseMenu      = 550;  // was 500 — collided with Lobby
        public const int Settings       = 600;  // opens from PauseMenu, must sit above it
        public const int LevelUp        = 650;
        public const int Confirm        = 700;  // confirms a Settings action → above Settings
        public const int Error          = 750;  // always the top-most surface
    }

    /// <summary>
    /// Creates a screen-space overlay canvas configured to the shared standard.
    /// </summary>
    public static Canvas CreateCanvas(string name, int sortingOrder)
    {
        var go = new GameObject(name,
            typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));

        var canvas = go.GetComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = sortingOrder;

        Configure(go.GetComponent<CanvasScaler>());
        return canvas;
    }

    /// <summary>
    /// Applies the shared scaler settings to an existing canvas — use for scene-authored
    /// canvases so they can't drift from the runtime ones.
    /// </summary>
    public static void Configure(CanvasScaler scaler)
    {
        if (scaler == null) return;
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = ReferenceResolution;
        scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
        scaler.matchWidthOrHeight = MatchWidthOrHeight;
    }

    /// <summary>
    /// Re-applies the standard to every canvas in the loaded scenes. Scene-authored
    /// canvases (MainMenu.unity, GameArena.unity) still carry match = 0.5 in their YAML;
    /// this normalises them at runtime so there is exactly one effective value.
    /// </summary>
    public static void NormalizeSceneCanvases()
    {
        foreach (var scaler in Object.FindObjectsOfType<CanvasScaler>(true))
        {
            if (scaler == null) continue;
            if (scaler.uiScaleMode != CanvasScaler.ScaleMode.ScaleWithScreenSize) continue;
            Configure(scaler);
        }
    }
}
