#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>
/// One-shot: force-reimport Wave F/G/P PNGs as Sprites after the 2026-07-29 install
/// copied files with Default textureType (Resources.Load&lt;Sprite&gt; returned null → missing
/// HUD avatars / platforms / arrow).
/// </summary>
[InitializeOnLoad]
public static class AutoFixWaveFGPSpriteImport
{
    const string DoneKey = "AutoFixWaveFGPSpriteImport_20260729a";

    static AutoFixWaveFGPSpriteImport()
    {
        if (EditorPrefs.GetBool(DoneKey, false)) return;
        EditorApplication.delayCall += Run;
    }

    static void Run()
    {
        EditorApplication.delayCall -= Run;
        if (EditorApplication.isPlayingOrWillChangePlaymode) return;

        string[] folders =
        {
            "Assets/Art/Platforms",
            "Assets/Resources/Platforms",
            "Assets/Art/UI/Chrome",
            "Assets/Resources/UI/Chrome",
            "Assets/Art/UI/Icons",
            "Assets/Resources/UI/Icons",
            "Assets/Art/Sprites",
            "Assets/Resources/Sprites",
            "Assets/Art/Particles",
            "Assets/Resources/Particles",
        };

        int n = 0;
        foreach (var folder in folders)
        {
            if (!AssetDatabase.IsValidFolder(folder)) continue;
            foreach (var guid in AssetDatabase.FindAssets("t:Texture2D", new[] { folder }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var imp = AssetImporter.GetAtPath(path) as TextureImporter;
                if (imp == null) continue;
                if (imp.textureType == TextureImporterType.Sprite
                    && imp.spriteImportMode == SpriteImportMode.Single
                    && imp.alphaIsTransparency)
                    continue;

                imp.textureType = TextureImporterType.Sprite;
                imp.spriteImportMode = SpriteImportMode.Single;
                imp.alphaIsTransparency = true;
                imp.mipmapEnabled = false;
                imp.npotScale = TextureImporterNPOTScale.None;
                imp.wrapMode = TextureWrapMode.Clamp;
                if (path.Contains("/Platforms/"))
                {
                    imp.spritePixelsPerUnit = 64f;
                    imp.filterMode = FilterMode.Point;
                }
                EditorUtility.SetDirty(imp);
                imp.SaveAndReimport();
                n++;
            }
        }

        EditorPrefs.SetBool(DoneKey, true);
        Debug.Log($"[AutoFixWaveFGPSpriteImport] Reimported {n} textures as Sprites.");
    }
}
#endif
