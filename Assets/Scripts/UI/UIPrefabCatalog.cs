using UnityEngine;

/// <summary>
/// Central registry of all UI prefabs (component + screen).
/// Created/updated by the UIPrefabKitBuilder editor tool.
/// Place in a Resources folder or assign via Inspector.
/// </summary>
[CreateAssetMenu(fileName = "UIPrefabCatalog", menuName = "Stick Archer/UI Prefab Catalog")]
public class UIPrefabCatalog : ScriptableObject
{
    // ── Component Prefabs ────────────────────────────────────────
    [Header("Root & Shells")]
    public GameObject uiRoot;
    public GameObject screenShellMeta;

    [Header("Panels")]
    public GameObject panelCard;
    public GameObject modalShell;

    [Header("Buttons")]
    public GameObject buttonPrimary;
    public GameObject buttonSuccess;
    public GameObject buttonDanger;
    public GameObject buttonSecondary;
    public GameObject buttonIcon;

    [Header("HUD Components")]
    public GameObject profileBadgePrefab;
    public GameObject characterCard;
    public GameObject hudPlayerPanel;
    public GameObject hudWindBadge;
    public GameObject hudChargeMeter;

    [Header("Result Components")]
    public GameObject rewardsStrip;
    public GameObject resultCard;

    // ── Screen Prefabs ───────────────────────────────────────────
    [Header("Meta Screens")]
    public GameObject screenMainMenu;
    public GameObject screenCharacterSelect;
    public GameObject screenLobby;

    [Header("Gameplay Screens")]
    public GameObject screenGameHUD;
    public GameObject screenPauseMenu;

    [Header("Modal Screens")]
    public GameObject screenSettings;
    public GameObject screenErrorModal;
    public GameObject screenLevelUp;
    public GameObject screenLoginRewards;

    [Header("Result Screens")]
    public GameObject screenResultVictory;
    public GameObject screenResultDefeat;

    // ── Helpers ──────────────────────────────────────────────────

    /// <summary>Instantiate a prefab and return the root GameObject, or null.</summary>
    public GameObject Instantiate(GameObject prefab, Transform parent = null)
    {
        if (prefab == null)
        {
            Debug.LogWarning("[UIPrefabCatalog] Attempted to instantiate a null prefab reference.");
            return null;
        }
        var instance = UnityEngine.Object.Instantiate(prefab, parent);
        instance.name = prefab.name; // strip "(Clone)" suffix
        return instance;
    }

    /// <summary>Instantiate a prefab and return a component of type T from the root.</summary>
    public T Instantiate<T>(GameObject prefab, Transform parent = null) where T : Component
    {
        var go = Instantiate(prefab, parent);
        return go != null ? go.GetComponent<T>() : null;
    }

    // ── Singleton-style loader ───────────────────────────────────
    private static UIPrefabCatalog _instance;

    /// <summary>
    /// Loads the catalog from Resources. Returns null if not found.
    /// </summary>
    public static UIPrefabCatalog Get()
    {
        if (_instance == null)
            _instance = Resources.Load<UIPrefabCatalog>("UIPrefabCatalog");
        return _instance;
    }
}
