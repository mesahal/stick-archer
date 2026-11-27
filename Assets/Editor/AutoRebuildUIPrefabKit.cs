#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>
/// One-shot: rebuilds the CL UI prefab kit after the 2026-07-25 asset-placement pass
/// (ProfileBadge star + badge on CharacterSelect/Lobby, lobby spinner, settings section
/// glyphs + Vibration row, result button icons + defeat rewards, error modal icons,
/// login-rewards timer). Batchmode couldn't run because the editor had the project open,
/// so this triggers on the next domain reload instead — same pattern as RebuildAPK.
/// Safe to delete once it has run (check for the log line below).
/// </summary>
[InitializeOnLoad]
public static class AutoRebuildUIPrefabKit
{
    const string DoneKey = "AutoRebuildUIKit_MainMenuTextLayout_20260730e";

    static AutoRebuildUIPrefabKit()
    {
        if (EditorPrefs.GetBool(DoneKey, false)) return;
        EditorApplication.update += TryBuild;
    }

    static void TryBuild()
    {
        if (EditorApplication.isPlayingOrWillChangePlaymode
            || EditorApplication.isCompiling
            || EditorApplication.isUpdating)
            return;

        EditorApplication.update -= TryBuild;
        EditorPrefs.SetBool(DoneKey, true);

        UIPrefabKitBuilder.BuildFromCommandLine();
        Debug.Log("[AutoRebuildUIPrefabKit] ✓ Prefab kit rebuilt for unified Play matchmaking.");
    }
}
#endif
