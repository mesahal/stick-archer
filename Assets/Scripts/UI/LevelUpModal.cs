using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using StickArcher.Progression;

/// <summary>
/// Self-bootstrapping presenter for the prefab-built level-up modal.
/// Queues level-ups and binds the active level/reward data into Screen_LevelUp.
/// </summary>
public class LevelUpModal : MonoBehaviour
{
    static LevelUpModal _instance;

    readonly Queue<int> _pending = new Queue<int>();
    bool _subscribed;
    bool _showing;
    GameObject _current;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (_instance != null) return;
        var go = new GameObject("LevelUpModal");
        _instance = go.AddComponent<LevelUpModal>();
        DontDestroyOnLoad(go);
    }

    void Update()
    {
        if (!_subscribed && ProfileManager.Instance != null)
        {
            ProfileManager.Instance.OnLevelUp += OnLevelUp;
            _subscribed = true;
        }

        if (!_showing && _pending.Count > 0)
            ShowNext();
    }

    void OnDestroy()
    {
        if (_subscribed && ProfileManager.Instance != null)
            ProfileManager.Instance.OnLevelUp -= OnLevelUp;
    }

    void OnLevelUp(int newLevel)
    {
        _pending.Enqueue(newLevel);
    }

    void ShowNext()
    {
        if (_pending.Count == 0) return;

        int level = _pending.Dequeue();
        _showing = true;
        _current = Build(level, ProfileManager.LevelUpCoins(level));

        if (_current == null)
            _showing = false;
    }

    void OnContinue()
    {
        if (_current != null)
            Destroy(_current);

        _current = null;
        _showing = false;
    }

    GameObject Build(int level, int coins)
    {
        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenLevelUp == null)
        {
            Debug.LogWarning("[LevelUpModal] UI prefab catalog is missing. Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
            return null;
        }

        var canvasGO = UIOverlay.CreateCanvas("LevelUpCanvas", UIOverlay.Layer.LevelUp).gameObject;

        var screen = catalog.Instantiate(catalog.screenLevelUp, canvasGO.transform);
        if (screen == null)
        {
            Destroy(canvasGO);
            return null;
        }

        CLChromePolish.Apply(screen.transform);

        SetText(screen.transform, "LevelNumber", level.ToString());
        SetText(screen.transform, "RewardText", $"+{coins} COINS");

        string unlock = UnlockFor(level);
        SetOptionalText(screen.transform, "UnlockHeader", "UNLOCKED", !string.IsNullOrEmpty(unlock));
        SetOptionalText(screen.transform, "UnlockText", unlock, !string.IsNullOrEmpty(unlock));

        var continueButton = FindDeep(screen.transform, "ContinueButton")?.GetComponent<Button>();
        if (continueButton != null)
        {
            continueButton.onClick.RemoveAllListeners();
            continueButton.onClick.AddListener(OnContinue);
        }

        return canvasGO;
    }

    static string UnlockFor(int level)
    {
        if (level == RuntimeCharacterSelect.SoldierUnlockLevel)
            return "Soldier archer available";
        return null;
    }

    static void SetText(Transform root, string objectName, string value)
    {
        var text = FindDeep(root, objectName)?.GetComponent<TextMeshProUGUI>();
        if (text != null)
            text.text = value;
    }

    static void SetOptionalText(Transform root, string objectName, string value, bool visible)
    {
        var target = FindDeep(root, objectName);
        if (target == null) return;

        target.gameObject.SetActive(visible);
        var text = target.GetComponent<TextMeshProUGUI>();
        if (text != null)
            text.text = value ?? string.Empty;
    }

    static Transform FindDeep(Transform root, string objectName)
    {
        if (root == null) return null;
        if (root.name == objectName) return root;
        for (int i = 0; i < root.childCount; i++)
        {
            var found = FindDeep(root.GetChild(i), objectName);
            if (found != null) return found;
        }
        return null;
    }
}
