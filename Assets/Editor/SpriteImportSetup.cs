#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>
/// One-time setup: configures art assets with correct import settings.
/// Arena plates = Bilinear. Characters = high PPU. Future platform art under
/// Platforms/ uses Point + 64 PPU (folders may be empty after 2026-07-28 cutover).
/// </summary>
[InitializeOnLoad]
public static class SpriteImportSetup
{
    const string DoneKey = "SpriteImportSetup_v9_cutover";

    static SpriteImportSetup()
    {
        if (EditorPrefs.GetBool(DoneKey, false)) return;
        if (EditorApplication.isPlayingOrWillChangePlaymode) return;
        EditorApplication.delayCall += Run;
    }

    static void Run()
    {
        EditorApplication.delayCall -= Run;
        if (EditorApplication.isPlaying) return;

        Debug.Log("[SpriteImportSetup] Configuring sprite imports...");
        int count = 0;

        // Future platform art (empty until user supplies platform_top / pillar / crate)
        count += SetupFolder("Assets/Resources/Platforms", 64, FilterMode.Point);
        count += SetupFolder("Assets/Art/Platforms", 64, FilterMode.Point);

        // Arena background plates
        count += SetupFolder("Assets/Resources/Backgrounds", 100, FilterMode.Bilinear);
        count += SetupFolder("Assets/Art/Backgrounds", 100, FilterMode.Bilinear);

        // Character sprites (512 PPU for 1024px images = 2 world units)
        count += SetupFolder("Assets/Art/Sprites/Player1_Adventurer", 512, FilterMode.Bilinear);
        count += SetupFolder("Assets/Art/Sprites/Player2_Soldier", 512, FilterMode.Bilinear);
        count += SetupFolder("Assets/Resources/Characters/Player1", 512, FilterMode.Bilinear);
        count += SetupFolder("Assets/Resources/Characters/Player2", 512, FilterMode.Bilinear);

        // Bird
        count += SetupFolder("Assets/Resources/Sprites", 128, FilterMode.Point);

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();
        EditorPrefs.SetBool(DoneKey, true);

        Debug.Log($"[SpriteImportSetup] Configured {count} sprites.");
    }

    static int SetupFolder(string path, int ppu, FilterMode filter)
    {
        int count = 0;
        string[] guids;

        if (path.EndsWith(".png"))
        {
            // Single file
            guids = new[] { AssetDatabase.AssetPathToGUID(path) };
            if (string.IsNullOrEmpty(guids[0]))
            {
                SetupSingle(path, ppu, filter, ref count);
                return count;
            }
        }
        else
        {
            if (!AssetDatabase.IsValidFolder(path)) return 0;
            guids = AssetDatabase.FindAssets("t:Texture2D", new[] { path });
        }

        foreach (var guid in guids)
        {
            string assetPath = AssetDatabase.GUIDToAssetPath(guid);
            SetupSingle(assetPath, ppu, filter, ref count);
        }
        return count;
    }

    static void SetupSingle(string assetPath, int ppu, FilterMode filter, ref int count)
    {
        if (string.IsNullOrEmpty(assetPath)) return;
        var imp = AssetImporter.GetAtPath(assetPath) as TextureImporter;
        if (imp == null) return;

        bool changed = false;

        if (imp.textureType != TextureImporterType.Sprite)
        { imp.textureType = TextureImporterType.Sprite; changed = true; }

        if (imp.spritePixelsPerUnit != ppu)
        { imp.spritePixelsPerUnit = ppu; changed = true; }

        if (imp.filterMode != filter)
        { imp.filterMode = filter; changed = true; }

        if (imp.textureCompression != TextureImporterCompression.Uncompressed)
        { imp.textureCompression = TextureImporterCompression.Uncompressed; changed = true; }

        // Enable Read/Write for tiling
        if (!imp.isReadable)
        { imp.isReadable = true; changed = true; }

        if (changed)
        {
            AssetDatabase.ImportAsset(assetPath, ImportAssetOptions.ForceUpdate);
            count++;
        }
    }
}
#endif
