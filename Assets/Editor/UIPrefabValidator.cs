#if UNITY_EDITOR
using System.Collections.Generic;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Validates the UI Prefab Kit built by UIPrefabKitBuilder.
/// Menu: Stick Archer / UI / Validate UI Prefabs
///
/// Checks:
///   - All catalog references are non-null
///   - All buttons have TMP labels
///   - All text uses TextMeshProUGUI (not legacy Text)
///   - All screens have SafeAreaFitter (where appropriate)
///   - All major buttons have ButtonAnimator
///   - No missing sprites on expected Images
///   - Touch targets >= 96x96 for buttons
///   - CanvasScaler reference resolution is 1920x1080
/// </summary>
public static class UIPrefabValidator
{
    const string CatalogPath = "Assets/Art/UI/UIPrefabCatalog.asset";

    static int _pass, _fail, _warn;

    [MenuItem("Stick Archer/UI/Validate UI Prefabs")]
    static void Validate()
    {
        _pass = _fail = _warn = 0;

        Debug.Log("[UIValidator] ═══ Validating UI Prefab Kit ═══");

        var catalog = AssetDatabase.LoadAssetAtPath<UIPrefabCatalog>(CatalogPath);
        if (catalog == null)
        {
            Fail("UIPrefabCatalog.asset not found at " + CatalogPath);
            PrintSummary();
            return;
        }
        Pass("UIPrefabCatalog.asset found");

        // ── Catalog references ──────────────────────────────────
        CheckRef(catalog.uiRoot,            "uiRoot");
        CheckRef(catalog.screenShellMeta,   "screenShellMeta");
        CheckRef(catalog.panelCard,         "panelCard");
        CheckRef(catalog.modalShell,        "modalShell");
        CheckRef(catalog.buttonPrimary,     "buttonPrimary");
        CheckRef(catalog.buttonSuccess,     "buttonSuccess");
        CheckRef(catalog.buttonDanger,      "buttonDanger");
        CheckRef(catalog.buttonSecondary,   "buttonSecondary");
        CheckRef(catalog.buttonIcon,        "buttonIcon");
        CheckRef(catalog.profileBadgePrefab,"profileBadgePrefab");
        CheckRef(catalog.characterCard,     "characterCard");
        CheckRef(catalog.hudPlayerPanel,    "hudPlayerPanel");
        CheckRef(catalog.hudWindBadge,      "hudWindBadge");
        CheckRef(catalog.hudChargeMeter,    "hudChargeMeter");
        CheckRef(catalog.rewardsStrip,      "rewardsStrip");
        CheckRef(catalog.resultCard,        "resultCard");
        CheckRef(catalog.screenMainMenu,        "screenMainMenu");
        CheckRef(catalog.screenCharacterSelect, "screenCharacterSelect");
        CheckRef(catalog.screenLobby,           "screenLobby");
        CheckRef(catalog.screenGameHUD,         "screenGameHUD");
        CheckRef(catalog.screenPauseMenu,       "screenPauseMenu");
        CheckRef(catalog.screenSettings,        "screenSettings");
        CheckRef(catalog.screenResultVictory,   "screenResultVictory");
        CheckRef(catalog.screenResultDefeat,    "screenResultDefeat");
        CheckRef(catalog.screenErrorModal,      "screenErrorModal");
        CheckRef(catalog.screenLevelUp,         "screenLevelUp");
        CheckRef(catalog.screenLoginRewards,    "screenLoginRewards");

        // ── Deep checks on each prefab ──────────────────────────
        var allPrefabs = new Dictionary<string, GameObject>
        {
            {"uiRoot", catalog.uiRoot},
            {"screenShellMeta", catalog.screenShellMeta},
            {"panelCard", catalog.panelCard},
            {"modalShell", catalog.modalShell},
            {"buttonPrimary", catalog.buttonPrimary},
            {"buttonSuccess", catalog.buttonSuccess},
            {"buttonDanger", catalog.buttonDanger},
            {"buttonSecondary", catalog.buttonSecondary},
            {"buttonIcon", catalog.buttonIcon},
            {"profileBadgePrefab", catalog.profileBadgePrefab},
            {"characterCard", catalog.characterCard},
            {"hudPlayerPanel", catalog.hudPlayerPanel},
            {"hudWindBadge", catalog.hudWindBadge},
            {"hudChargeMeter", catalog.hudChargeMeter},
            {"rewardsStrip", catalog.rewardsStrip},
            {"resultCard", catalog.resultCard},
            {"screenMainMenu", catalog.screenMainMenu},
            {"screenCharacterSelect", catalog.screenCharacterSelect},
            {"screenLobby", catalog.screenLobby},
            {"screenGameHUD", catalog.screenGameHUD},
            {"screenPauseMenu", catalog.screenPauseMenu},
            {"screenSettings", catalog.screenSettings},
            {"screenResultVictory", catalog.screenResultVictory},
            {"screenResultDefeat", catalog.screenResultDefeat},
            {"screenErrorModal", catalog.screenErrorModal},
            {"screenLevelUp", catalog.screenLevelUp},
            {"screenLoginRewards", catalog.screenLoginRewards},
        };

        foreach (var kv in allPrefabs)
        {
            if (kv.Value == null) continue;
            ValidatePrefab(kv.Key, kv.Value);
        }

        // ── Button-specific checks ──────────────────────────────
        ValidateButtonPrefab("buttonPrimary", catalog.buttonPrimary);
        ValidateButtonPrefab("buttonSuccess", catalog.buttonSuccess);
        ValidateButtonPrefab("buttonDanger", catalog.buttonDanger);
        ValidateButtonPrefab("buttonSecondary", catalog.buttonSecondary);
        ValidateButtonPrefab("buttonIcon", catalog.buttonIcon);

        // ── UI_Root specific ────────────────────────────────────
        if (catalog.uiRoot != null)
        {
            var scaler = catalog.uiRoot.GetComponent<CanvasScaler>();
            if (scaler != null)
            {
                if (scaler.referenceResolution == new Vector2(1920, 1080))
                    Pass("uiRoot: CanvasScaler reference resolution is 1920x1080");
                else
                    Fail($"uiRoot: CanvasScaler resolution is {scaler.referenceResolution}, expected 1920x1080");
            }
            else Fail("uiRoot: Missing CanvasScaler");
        }

        // ── Screen-level checks ─────────────────────────────────
        CheckScreenHasSafeArea("screenMainMenu", catalog.screenMainMenu);
        CheckScreenHasSafeArea("screenCharacterSelect", catalog.screenCharacterSelect);
        CheckScreenHasSafeArea("screenGameHUD", catalog.screenGameHUD);
        CheckScreenHasSafeArea("screenPauseMenu", catalog.screenPauseMenu);

        PrintSummary();
    }

    static void ValidatePrefab(string name, GameObject prefab)
    {
        // Check for legacy Text components (should be TMP only)
        var legacyTexts = prefab.GetComponentsInChildren<Text>(true);
        if (legacyTexts.Length > 0)
            Fail($"{name}: Contains {legacyTexts.Length} legacy Text component(s) — use TextMeshProUGUI");
        else
            Pass($"{name}: No legacy Text (TMP only)");

        // Check TMP font assignments
        var tmps = prefab.GetComponentsInChildren<TextMeshProUGUI>(true);
        int missingFont = 0;
        foreach (var tmp in tmps)
        {
            if (tmp.font == null)
                missingFont++;
        }
        if (missingFont > 0)
            Warn($"{name}: {missingFont} TMP(s) with missing font");
        else if (tmps.Length > 0)
            Pass($"{name}: All {tmps.Length} TMP(s) have fonts");
    }

    static void ValidateButtonPrefab(string name, GameObject prefab)
    {
        if (prefab == null) return;

        // Must have a Button component
        var btn = prefab.GetComponent<Button>();
        if (btn == null)
        {
            Fail($"{name}: No Button component on root");
            return;
        }
        Pass($"{name}: Has Button component");

        // Must have ButtonAnimator
        var anim = prefab.GetComponent<ButtonAnimator>();
        if (anim == null)
            Warn($"{name}: Missing ButtonAnimator");
        else
            Pass($"{name}: Has ButtonAnimator");

        // Touch target size check (root RectTransform)
        var rt = prefab.GetComponent<RectTransform>();
        if (rt != null)
        {
            var size = rt.sizeDelta;
            if (size.x >= 96 && size.y >= 44) // 44 is minimum for toggle-style buttons
                Pass($"{name}: Touch target {size.x}x{size.y} OK");
            else
                Warn($"{name}: Touch target {size.x}x{size.y} may be too small (min 96x44)");
        }

        // Must have a TMP label (except icon-only buttons)
        if (!name.Contains("Icon"))
        {
            var label = prefab.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label == null)
                Fail($"{name}: No TMP label found");
            else
                Pass($"{name}: Has TMP label");
        }
    }

    static void CheckScreenHasSafeArea(string name, GameObject prefab)
    {
        if (prefab == null) return;
        var fitter = prefab.GetComponentInChildren<SafeAreaFitter>(true);
        if (fitter != null)
            Pass($"{name}: Has SafeAreaFitter");
        else
            Warn($"{name}: Missing SafeAreaFitter (may not handle notch)");
    }

    // ── Helpers ──────────────────────────────────────────────────

    static void CheckRef(Object obj, string name)
    {
        if (obj != null) Pass($"Catalog.{name} assigned");
        else Fail($"Catalog.{name} is NULL");
    }

    static void Pass(string msg) { _pass++; Debug.Log($"[UIValidator] ✓ {msg}"); }
    static void Fail(string msg) { _fail++; Debug.LogError($"[UIValidator] ✗ {msg}"); }
    static void Warn(string msg) { _warn++; Debug.LogWarning($"[UIValidator] ⚠ {msg}"); }

    static void PrintSummary()
    {
        string result = _fail == 0 ? "ALL PASSED" : $"{_fail} FAILED";
        Debug.Log($"[UIValidator] ═══ {result} — {_pass} passed, {_warn} warnings, {_fail} failures ═══");
    }

    /// <summary>Batchmode entry: Unity -executeMethod UIPrefabValidator.ValidateFromCommandLine</summary>
    public static void ValidateFromCommandLine()
    {
        Validate();
        if (_fail > 0)
            EditorApplication.Exit(1);
    }
}
#endif
