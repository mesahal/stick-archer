#if UNITY_EDITOR
using TMPro;
using UnityEditor;
using UnityEngine;

/// <summary>
/// Bakes Inter TMP SDF assets from static TTF files (matches design spec font-family: Inter).
/// Run via Tools / Design Sync / 0 – Setup Inter Fonts, or automatically from v12 polish.
/// </summary>
public static class InterFontSetup
{
    const string FontsDir = "Assets/Art/UI/Fonts";
    const string OutDir   = "Assets/TextMesh Pro/Resources/Fonts & Materials";

    // padding 0 = TMP's default bake (what the Inter assets were made with). Lilita One is the
    // display face for "game labels" (thick outline + hard drop shadow, see UIFontProvider), and
    // both effects are drawn inside the glyph's SDF padding — the default 9px at 90pt clips them.
    static readonly (string ttf, string asset, int padding)[] Weights =
    {
        ("Inter-Black.ttf",       "Inter Black SDF",     0),
        ("Inter-ExtraBold.ttf",   "Inter ExtraBold SDF", 0),
        ("Inter-Bold.ttf",        "Inter Bold SDF",      0),
        ("Inter-Medium.ttf",      "Inter Medium SDF",    0),
        ("Inter-Regular.ttf",     "Inter Regular SDF",   0),
        ("LilitaOne-Regular.ttf", "LilitaOne SDF",       16),
    };

    [MenuItem("Tools/Design Sync/0 – Setup Inter Fonts")]
    public static void SetupAll() => EnsureAll(force: true);

    /// <summary>
    /// Bakes only the SDF assets that don't exist yet. Prefer this over the force rebake above:
    /// force deletes and recreates each asset, which gives it a new GUID and breaks every
    /// prefab/material that references the old one.
    /// </summary>
    [MenuItem("Tools/Design Sync/0b – Bake Missing Fonts")]
    public static void BakeMissing() => EnsureAll(force: false);

    /// <summary>Creates missing or broken Inter SDF assets. Safe to call repeatedly.</summary>
    public static void EnsureAll(bool force = false)
    {
        int created = 0;
        foreach (var (ttf, asset, padding) in Weights)
        {
            if (EnsureOne(ttf, asset, padding, force)) created++;
        }

        AssetDatabase.SaveAssets();
        EnsureGameLabelMaterial();
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        Debug.Log($"[InterFontSetup] Ready — {created} asset(s) created/updated.");
    }

    /// <summary>
    /// Persists the game-label preset (outline + hard underlay) next to the font so
    /// UIFontProvider loads a real asset: a material that only exists at runtime does not
    /// make the build keep the UNDERLAY_ON shader variant.
    /// </summary>
    static void EnsureGameLabelMaterial()
    {
        var font = Load("LilitaOne SDF");
        if (font == null || font.material == null) return;

        string path = $"{OutDir}/{UIFontProvider.GameLabelMaterialName}.mat";
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null)
        {
            mat = new Material(font.material) { name = UIFontProvider.GameLabelMaterialName };
            AssetDatabase.CreateAsset(mat, path);
        }
        else
        {
            mat.shader = font.material.shader;
            mat.SetTexture(ShaderUtilities.ID_MainTex, font.material.GetTexture(ShaderUtilities.ID_MainTex));
        }
        UIFontProvider.ConfigureGameLabel(mat);
        EditorUtility.SetDirty(mat);
    }

    static bool EnsureOne(string ttfFile, string assetName, int padding, bool force)
    {
        string ttfPath = $"{FontsDir}/{ttfFile}";
        string outPath = $"{OutDir}/{assetName}.asset";

        if (!System.IO.File.Exists(ttfPath))
        {
            Debug.LogError($"[InterFontSetup] Missing {ttfPath}");
            return false;
        }

        var existing = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(outPath);
        if (!force && IsValid(existing))
            return false;

        AssetDatabase.ImportAsset(ttfPath, ImportAssetOptions.ForceUpdate);
        Font source = AssetDatabase.LoadAssetAtPath<Font>(ttfPath);
        if (source == null)
        {
            Debug.LogError($"[InterFontSetup] Could not load Font at {ttfPath}");
            return false;
        }

        if (existing != null)
            AssetDatabase.DeleteAsset(outPath);

        if (!CreateAndSaveFontAsset(source, assetName, outPath, padding))
            return false;

        Debug.Log($"[InterFontSetup] Created {outPath}");
        return true;
    }

    /// <summary>CreateFontAsset + embed atlas texture and material as sub-assets (public TMP API only).</summary>
    static bool CreateAndSaveFontAsset(Font sourceFont, string assetName, string outPath, int padding)
    {
        var fontAsset = padding > 0
            ? TMP_FontAsset.CreateFontAsset(sourceFont, 90, padding,
                UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA, 2048, 2048)   // wide padding → fewer glyphs per atlas
            : TMP_FontAsset.CreateFontAsset(sourceFont);
        if (fontAsset == null)
        {
            Debug.LogError($"[InterFontSetup] TMP failed for [{sourceFont.name}] — enable Include Font Data on the TTF import.");
            return false;
        }

        fontAsset.name = assetName;
        AssetDatabase.CreateAsset(fontAsset, outPath);

        if (fontAsset.atlasTextures != null)
        {
            for (int i = 0; i < fontAsset.atlasTextures.Length; i++)
            {
                var tex = fontAsset.atlasTextures[i];
                if (tex == null) continue;
                tex.name = assetName + " Atlas" + (i > 0 ? i.ToString() : "");
                AssetDatabase.AddObjectToAsset(tex, fontAsset);
            }
        }

        if (fontAsset.material != null)
        {
            fontAsset.material.name = assetName + " Atlas Material";
            AssetDatabase.AddObjectToAsset(fontAsset.material, fontAsset);
        }

        EditorUtility.SetDirty(fontAsset);
        return true;
    }

    static bool IsValid(TMP_FontAsset fa) =>
        fa != null
        && fa.material != null
        && fa.atlasTextures != null
        && fa.atlasTextures.Length > 0
        && fa.atlasTextures[0] != null;

    public static TMP_FontAsset Load(string assetName) =>
        AssetDatabase.LoadAssetAtPath<TMP_FontAsset>($"{OutDir}/{assetName}.asset");
}

#endif
