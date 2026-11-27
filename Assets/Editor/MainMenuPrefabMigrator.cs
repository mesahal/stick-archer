#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

/// <summary>
/// Migrates MainMenu.unity from the legacy editor-baked UI (VisualOverhaul_v12) to a
/// clean bootstrap scene whose UI is driven entirely by the Screen_MainMenu prefab.
///
/// After running, the scene contains only:
///   • Main Camera + Directional Light
///   • NetworkManager, AudioManager singletons
///   • EventSystem (StandaloneInputModule)
///   • MainMenuCanvas (Canvas + Scaler + Raycaster + MainMenuController)
///     → controller self-instantiates Screen_MainMenu at runtime
///
/// Menu: Tools / Design Sync / 5 – Migrate MainMenu to Prefab
/// </summary>
public static class MainMenuPrefabMigrator
{
    const string AutoFixKey = "MainMenuPrefabMigrator_AutoFixBlank_20260725";

    [InitializeOnLoadMethod]
    static void AutoFixBlankBootstrap()
    {
        // One-shot: the first migrate left a Transform-only MainMenuBootstrap with no
        // Canvas. That looked like a successful migrate but Play showed a blank screen
        // until Screen_MainMenu spawned — and spawn failures were silent. Promote the
        // bootstrap to a real canvas once after domain reload.
        if (EditorPrefs.GetBool(AutoFixKey, false)) return;
        EditorApplication.delayCall += () =>
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            if (EditorPrefs.GetBool(AutoFixKey, false)) return;

            var scene = EditorSceneManager.GetActiveScene();
            if (!scene.IsValid() || scene.path != "Assets/Scenes/MainMenu.unity")
            {
                // Still mark done only after we actually touch MainMenu — retry later.
                return;
            }

            var bootstrap = GameObject.Find("MainMenuBootstrap");
            if (bootstrap == null)
            {
                // Already on a canvas bootstrap, or not yet migrated.
                if (Object.FindObjectOfType<MainMenuController>() != null &&
                    Object.FindObjectOfType<Canvas>() != null)
                    EditorPrefs.SetBool(AutoFixKey, true);
                return;
            }

            if (bootstrap.GetComponent<Canvas>() != null)
            {
                EditorPrefs.SetBool(AutoFixKey, true);
                return;
            }

            EditorPrefs.SetBool(AutoFixKey, true);
            Debug.Log("[MainMenuMigrator] Repairing blank bootstrap → MainMenuCanvas…");
            MigrateInternal(showDialog: false);
        };
    }

    [MenuItem("Tools/Design Sync/5 – Migrate MainMenu to Prefab")]
    static void Migrate()
    {
        if (EditorApplication.isPlaying)
        {
            Debug.LogWarning("[MainMenuMigrator] Stop Play mode first.");
            return;
        }

        if (!EditorUtility.DisplayDialog(
                "Migrate MainMenu to Prefab",
                "This rewrites Assets/Scenes/MainMenu.unity into a clean bootstrap scene. " +
                "The baked UI canvas will be removed; the menu will be driven by the " +
                "Screen_MainMenu prefab at runtime.\n\nContinue?",
                "Migrate", "Cancel"))
            return;

        MigrateInternal(showDialog: false);
    }

    static void MigrateInternal(bool showDialog)
    {
        var scene = EditorSceneManager.OpenScene("Assets/Scenes/MainMenu.unity", OpenSceneMode.Single);

        EnsureSingleton<NetworkManager>("NetworkManager");
        EnsureSingleton<AudioManager>("AudioManager");
        EnsureEventSystem();

        if (Camera.main != null)
        {
            Camera.main.backgroundColor = new Color(0.078f, 0.102f, 0.161f);
            Camera.main.clearFlags = CameraClearFlags.SolidColor;
        }

        foreach (var sr in Object.FindObjectsOfType<SpriteRenderer>())
        {
            if (sr.GetComponentInParent<Canvas>() != null) continue;
            Object.DestroyImmediate(sr.gameObject);
        }

        // Remove baked UI canvases and the old Transform-only bootstrap.
        foreach (var c in Object.FindObjectsOfType<Canvas>())
            Object.DestroyImmediate(c.gameObject);

        var oldBootstrap = GameObject.Find("MainMenuBootstrap");
        if (oldBootstrap != null)
            Object.DestroyImmediate(oldBootstrap);

        foreach (var leftover in Object.FindObjectsOfType<MainMenuController>())
            Object.DestroyImmediate(leftover.gameObject);

        // Canvas bootstrap — controller lives on the canvas and spawns Screen_MainMenu
        // as a child in Awake. Having a real Canvas in the scene avoids a blank frame
        // and makes hierarchy debugging obvious.
        var canvasGO = new GameObject("MainMenuCanvas");
        var canvas = canvasGO.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 0;
        var scaler = canvasGO.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1920, 1080);
        scaler.matchWidthOrHeight = 0.5f;
        canvasGO.AddComponent<GraphicRaycaster>();
        canvasGO.AddComponent<MainMenuController>();

        EditorSceneManager.MarkSceneDirty(scene);
        EditorSceneManager.SaveScene(scene);
        EditorPrefs.SetBool(AutoFixKey, true);
        Debug.Log("[MainMenuMigrator] ✓ MainMenu.unity is now a prefab-driven canvas bootstrap. " +
            "Play to spawn Screen_MainMenu. Legacy VisualOverhaul_v12 bake is no longer used.");
    }

    static void EnsureSingleton<T>(string goName) where T : MonoBehaviour
    {
        if (Object.FindObjectOfType<T>() == null)
            new GameObject(goName).AddComponent<T>();
    }

    static void EnsureEventSystem()
    {
        if (Object.FindObjectOfType<EventSystem>() == null)
        {
            var go = new GameObject("EventSystem");
            go.AddComponent<EventSystem>();
            go.AddComponent<StandaloneInputModule>();
        }
    }
}
#endif
