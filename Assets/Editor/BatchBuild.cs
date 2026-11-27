#if UNITY_EDITOR
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

/// <summary>
/// Command-line Android build, for building without opening the Editor window:
///   Unity -batchmode -quit -projectPath . -buildTarget Android -executeMethod BatchBuild.Android
/// Writes Builds/StickArcher.apk under the project root and exits non-zero on failure.
/// Uses the Player Settings as they are — it does not reconfigure anything
/// (unlike AndroidBuildHelper.ConfigureAndroid).
/// </summary>
public static class BatchBuild
{
    public static void Android()
    {
        string dir = Path.Combine(Directory.GetParent(Application.dataPath).FullName, "Builds");
        Directory.CreateDirectory(dir);
        string path = Path.Combine(dir, "StickArcher.apk");

        var report = BuildPipeline.BuildPlayer(
            new[] { "Assets/Scenes/MainMenu.unity", "Assets/Scenes/GameArena.unity" },
            path,
            BuildTarget.Android,
            BuildOptions.None);

        var s = report.summary;
        Debug.Log($"[BatchBuild] result={s.result} errors={s.totalErrors} warnings={s.totalWarnings} " +
                  $"size={s.totalSize} path={path}");

        if (Application.isBatchMode)
            EditorApplication.Exit(s.result == BuildResult.Succeeded ? 0 : 1);
    }
}
#endif
