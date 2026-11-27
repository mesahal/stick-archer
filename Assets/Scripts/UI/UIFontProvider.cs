using TMPro;
using UnityEngine;

/// <summary>
/// Lazy-loads TMP font assets from Resources (baked by InterFontSetup): Inter at weights
/// 500–900 for body/UI copy, and Lilita One as the casual-game display face
/// (designs/DESIGN_CONSISTENCY.md → "Game-label type").
/// </summary>
public static class UIFontProvider
{
    public static TMP_FontAsset Black     => Load(ref _black,     "Inter Black SDF");
    public static TMP_FontAsset ExtraBold => Load(ref _extraBold, "Inter ExtraBold SDF");
    public static TMP_FontAsset Bold      => Load(ref _bold,      "Inter Bold SDF");
    public static TMP_FontAsset Medium    => Load(ref _medium,    "Inter Medium SDF");
    public static TMP_FontAsset Regular   => Load(ref _regular,   "Inter Regular SDF");

    /// <summary>
    /// Rounded display face for casual-game labels (titles, button labels, reward amounts).
    /// Inter stays the body/UI face. Always pair it with <see cref="ApplyGameLabel"/> —
    /// setting <c>tmp.font</c> alone leaves the previous font's material on the label and
    /// renders garbage glyphs.
    /// </summary>
    public static TMP_FontAsset Display   => Load(ref _display,   "LilitaOne SDF");

    static TMP_FontAsset _black, _extraBold, _bold, _medium, _regular, _display;

    public const string GameLabelMaterialName = "LilitaOne SDF - Game Label";
    public static readonly Color GameLabelOutline = UIDesignSystem.HexColor("#0E1428");
    static Material _gameLabelMat;

    /// <summary>
    /// White Lilita One with a thick dark outline and a hard (unsoftened) drop shadow — the
    /// sticker-like label used by mobile casual games, readable on any plate colour.
    /// One shared material for every game label; the baked preset (InterFontSetup) is
    /// preferred so the UNDERLAY_ON shader variant is guaranteed to ship in player builds.
    /// </summary>
    public static bool ApplyGameLabel(TextMeshProUGUI tmp)
    {
        if (tmp == null) return false;
        var font = Display;
        var mat = GameLabelMaterial(font);
        if (font == null || mat == null) return false;

        AssignFace(tmp, font, mat);
        tmp.fontStyle = FontStyles.Normal;
        tmp.fontWeight = FontWeight.Regular;
        tmp.color = Color.white;
        tmp.characterSpacing = 0f;
        // Lilita's own outline/underlay live in the material; per-label outlineWidth would
        // instance a new material per label and fight the preset.
        return true;
    }

    /// <summary>True for the Lilita One display face (see <see cref="TMPSafe.SetOutline"/>).</summary>
    public static bool IsDisplayFont(TMP_FontAsset font) => font != null && font == Display;

    static void AssignFace(TextMeshProUGUI tmp, TMP_FontAsset font, Material mat)
    {
        tmp.font = font;
        tmp.fontSharedMaterial = mat;
    }

    /// <summary>
    /// Swaps a kit button's "Label" for a brand-new TMP object and returns it; the kit label
    /// is kept (renamed "Label_Kit", inactive).
    ///
    /// Why not restyle the kit label in place: CLChromePolish gives every button label an
    /// Inter ExtraBold *material instance* via the outline setters, and TMP keeps pushing that
    /// instance onto the CanvasRenderer after a font swap. In Play mode the CLAIM labels drew
    /// Lilita glyph UVs on the Inter atlas — scrambled blocks — while fontSharedMaterial
    /// already read "Game Label"; re-assigning, guarding the deferred outline calls and
    /// re-instancing the material did not clear it. A fresh label has none of that history.
    /// Call before anything caches the label (bind handlers after this).
    /// </summary>
    public static TextMeshProUGUI FreshButtonLabel(Transform button)
    {
        if (button == null) return null;
        var old = button.Find("Label");
        var oldTmp = old != null ? old.GetComponent<TextMeshProUGUI>() : null;
        if (oldTmp == null) return null;

        var go = new GameObject("Label", typeof(RectTransform), typeof(CanvasRenderer));
        var rt = (RectTransform)go.transform;
        var ort = (RectTransform)old;
        rt.SetParent(button, false);
        rt.SetSiblingIndex(ort.GetSiblingIndex() + 1);
        rt.anchorMin = ort.anchorMin;
        rt.anchorMax = ort.anchorMax;
        rt.pivot = ort.pivot;
        rt.offsetMin = ort.offsetMin;
        rt.offsetMax = ort.offsetMax;

        var tmp = go.AddComponent<TextMeshProUGUI>();
        tmp.text = oldTmp.text;
        tmp.fontSize = oldTmp.fontSize;
        tmp.color = oldTmp.color;
        tmp.alignment = oldTmp.alignment;
        tmp.enableWordWrapping = false;
        tmp.overflowMode = TextOverflowModes.Overflow;
        tmp.raycastTarget = false;

        old.name = "Label_Kit";
        old.gameObject.SetActive(false);
        return tmp;
    }

    /// <summary>
    /// Lilita One without outline/shadow (its own atlas material) for secondary copy on the
    /// same screen — row labels, values, links — so the screen stays one typeface.
    /// Don't call TMP's outlineWidth setter afterwards: it instances the material per label.
    /// </summary>
    public static bool ApplyDisplayPlain(TextMeshProUGUI tmp, Color color)
    {
        if (tmp == null) return false;
        var font = Display;
        if (font == null || font.material == null) return false;

        AssignFace(tmp, font, font.material);
        tmp.fontStyle = FontStyles.Normal;
        tmp.fontWeight = FontWeight.Regular;
        tmp.color = color;
        tmp.characterSpacing = 0f;
        return true;
    }

    static Material GameLabelMaterial(TMP_FontAsset font)
    {
        if (_gameLabelMat != null) return _gameLabelMat;
        _gameLabelMat = Resources.Load<Material>($"Fonts & Materials/{GameLabelMaterialName}");
        if (_gameLabelMat == null && font != null && font.material != null)
        {
            _gameLabelMat = new Material(font.material) { name = GameLabelMaterialName + " (runtime)" };
            ConfigureGameLabel(_gameLabelMat);
        }
        return _gameLabelMat;
    }

    /// <summary>Single definition of the game-label look; also used by the editor bake.</summary>
    public static void ConfigureGameLabel(Material mat)
    {
        mat.SetColor(ShaderUtilities.ID_FaceColor, Color.white);
        mat.EnableKeyword("OUTLINE_ON");
        mat.SetFloat(ShaderUtilities.ID_OutlineWidth, 0.28f);
        mat.SetColor(ShaderUtilities.ID_OutlineColor, GameLabelOutline);
        mat.SetFloat(ShaderUtilities.ID_FaceDilate, 0.1f);

        mat.EnableKeyword("UNDERLAY_ON");
        mat.SetColor(ShaderUtilities.ID_UnderlayColor, new Color(GameLabelOutline.r, GameLabelOutline.g, GameLabelOutline.b, 0.9f));
        mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetX, 0f);
        mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetY, -0.9f);
        mat.SetFloat(ShaderUtilities.ID_UnderlayDilate, 0.28f);
        mat.SetFloat(ShaderUtilities.ID_UnderlaySoftness, 0f);
        ShaderUtilities.UpdateShaderRatios(mat);
    }

    static TMP_FontAsset Load(ref TMP_FontAsset field, string name)
    {
        if (field == null)
            field = Resources.Load<TMP_FontAsset>($"Fonts & Materials/{name}");
        return field;
    }

    /// <summary>Assigns a weight-specific Inter face (weight is baked into the asset).</summary>
    public static void Apply(TextMeshProUGUI tmp, TMP_FontAsset font)
    {
        if (tmp == null || font == null) return;
        tmp.font = font;
        tmp.fontStyle = FontStyles.Normal;
        tmp.fontWeight = FontWeight.Regular;
    }

    /// <summary>Soft drop shadow for large display titles (matches designs titleShadow filter).</summary>
    public static void ApplyTitleDropShadow(TextMeshProUGUI tmp)
    {
        // Deferred when the label is still inside a hidden overlay — instancing a material
        // before TMP's Awake has assigned one throws. See TMPSafe.
        TMPSafe.WhenReady(tmp, t =>
        {
            Material mat = Object.Instantiate(t.fontSharedMaterial);
            mat.EnableKeyword("UNDERLAY_ON");
            mat.SetColor(ShaderUtilities.ID_UnderlayColor, new Color(0f, 0f, 0f, 0.55f));
            mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetX, 0f);
            mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetY, -0.7f);
            mat.SetFloat(ShaderUtilities.ID_UnderlayDilate, 0f);
            mat.SetFloat(ShaderUtilities.ID_UnderlaySoftness, 0.85f);
            t.fontMaterial = mat;
        });
    }
}
