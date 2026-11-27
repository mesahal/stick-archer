using System;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using StickArcher.Progression;

/// <summary>
/// Thin presenter for the prefab-built character select screen.
/// The visual hierarchy comes from UIPrefabCatalog; this class only binds data,
/// selection state, unlock logic, and callbacks.
/// </summary>
public class RuntimeCharacterSelect : MonoBehaviour
{
    public const int SoldierUnlockLevel = 5;
    public const int SoldierUnlockCost = 500;

    static readonly string[] Names    = { "ADVENTURER", "SOLDIER" };
    static readonly string[] Taglines = { "QUICK - NIMBLE - LIGHT", "STURDY - DEFENSIVE - TANKY" };
    static readonly string[] Art      = { "Characters/Player1/archer_idle", "Characters/Player2/archer_idle" };
    static readonly int[] Speed       = { 9, 5 };
    static readonly int[] Power       = { 6, 9 };

    /// <summary>Speed rating (out of 10) for a character index — shared with the lobby card.</summary>
    public static int SpeedOf(int index) => Speed[Mathf.Clamp(index, 0, Speed.Length - 1)];

    /// <summary>Power rating (out of 10) for a character index — shared with the lobby card.</summary>
    public static int PowerOf(int index) => Power[Mathf.Clamp(index, 0, Power.Length - 1)];

    /// <summary>Display name for a character index — shared with the results-screen duel cards.</summary>
    public static string NameOf(int index) => Names[Mathf.Clamp(index, 0, Names.Length - 1)];

    /// <summary>Tagline for a character index — shared with the results-screen duel cards.</summary>
    public static string TaglineOf(int index) => Taglines[Mathf.Clamp(index, 0, Taglines.Length - 1)];

    /// <summary>Resources path to a character's idle art — shared with the results-screen duel cards.</summary>
    public static string ArtPathOf(int index) => Art[Mathf.Clamp(index, 0, Art.Length - 1)];

    readonly Image[] _border = new Image[2];
    readonly GameObject[] _check = new GameObject[2];
    readonly GameObject[] _lock = new GameObject[2];
    readonly CanvasGroup[] _cardGroup = new CanvasGroup[2];
    readonly Coroutine[] _rejectRoutine = new Coroutine[2];
    readonly Color[] _requirementColor = new Color[2];
    readonly bool[] _hasRequirementColor = new bool[2];

    int _selected;
    Action<int> _onConfirm;
    GameObject _root;
    GameObject _screen;

    public static void Show(Action<int> onConfirm)
    {
        var go = UIOverlay.CreateCanvas("RuntimeCharacterSelectCanvas",
            UIOverlay.Layer.CharacterSelect).gameObject;

        var ctrl = go.AddComponent<RuntimeCharacterSelect>();
        ctrl._root = go;
        ctrl._onConfirm = onConfirm;
        ctrl.Build(go.transform);
    }

    void Build(Transform parent)
    {
        _selected = Mathf.Clamp(CharacterSelectUI.SelectedCharacter, 0, 1);
        if (!IsAvailable(_selected))
            _selected = 0;

        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenCharacterSelect == null || catalog.characterCard == null)
        {
            Debug.LogWarning("[RuntimeCharacterSelect] UI prefab catalog is missing. Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
            Destroy(_root);
            return;
        }

        _screen = catalog.Instantiate(catalog.screenCharacterSelect, parent);
        if (_screen == null)
        {
            Destroy(_root);
            return;
        }

        WireButton("BackButton", OnBack);
        WireButton("ConfirmButton", OnConfirm);

        BuildCard(catalog, 0, FindDeep(_screen.transform, "CardSlot0"));
        BuildCard(catalog, 1, FindDeep(_screen.transform, "CardSlot1"));
        PolishCharacterSelectChrome();

        CLChromePolish.Apply(_screen.transform);
        UpdateVisuals();
    }

    void PolishCharacterSelectChrome()
    {
        if (_screen == null) return;

        var confirmLbl = FindDeep(_screen.transform, "ConfirmButton")?.Find("Label")
            ?.GetComponent<TextMeshProUGUI>()
            ?? FindDeep(_screen.transform, "ConfirmButton")?.GetComponentInChildren<TextMeshProUGUI>();
        if (confirmLbl != null)
        {
            confirmLbl.alignment = TextAlignmentOptions.Center;
            confirmLbl.enableWordWrapping = false;
        }

        var vs = FindDeep(_screen.transform, "VsCircle");
        if (vs != null)
        {
            var vsRt = vs.GetComponent<RectTransform>();
            if (vsRt != null)
                vsRt.anchoredPosition = new Vector2(0f, -10f);
        }
    }

    void BuildCard(UIPrefabCatalog catalog, int index, Transform slot)
    {
        if (slot == null) return;

        var card = catalog.Instantiate(catalog.characterCard, slot);
        if (card == null) return;

        var rt = card.GetComponent<RectTransform>();
        if (rt != null)
        {
            rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.anchoredPosition = Vector2.zero;
        }

        // CardBg carries the clickable background Image (CharacterCard's root no longer does,
        // now that the card has an ambient shadow/glow sibling that must render behind it).
        var image = FindDeep(card.transform, "CardBg")?.GetComponent<Image>();
        if (image != null) image.raycastTarget = true;

        var button = card.GetComponent<Button>();
        if (button == null) button = card.AddComponent<Button>();
        button.targetGraphic = image;
        int captured = index;
        button.onClick.RemoveAllListeners();
        button.onClick.AddListener(() => OnCardClicked(captured));

        var group = card.GetComponent<CanvasGroup>();
        if (group == null) group = card.AddComponent<CanvasGroup>();
        _cardGroup[index] = group;

        _border[index] = FindDeep(card.transform, "Border")?.GetComponent<Image>();
        _check[index] = FindDeep(card.transform, "CheckBadge")?.gameObject;
        _lock[index] = FindDeep(card.transform, "LockOverlay")?.gameObject;

        SetText(card.transform, "Name", Names[index]);
        SetText(card.transform, "Tagline", Taglines[index]);
        SetText(card.transform, "SpeedValue", $"{Speed[index]} / 10");
        SetText(card.transform, "PowerValue", $"{Power[index]} / 10");

        SetBar(card.transform, "SpeedBar", Speed[index] / 10f);
        SetBar(card.transform, "PowerBar", Power[index] / 10f);

        var artImage = FindDeep(card.transform, "Art")?.GetComponent<Image>();
        if (artImage != null)
        {
            var artRt = artImage.rectTransform;
            if (artRt != null)
            {
                artRt.anchoredPosition = new Vector2(0f, 100f);
                artRt.sizeDelta = new Vector2(300f, 300f);
                artRt.anchorMin = artRt.anchorMax = new Vector2(0.5f, 0.5f);
                artRt.pivot = new Vector2(0.5f, 0.5f);
            }

            var sprite = Resources.Load<Sprite>(Art[index]);
            if (sprite != null)
            {
                artImage.sprite = sprite;
                artImage.color = Color.white;
                artImage.preserveAspect = true;
                artImage.type = Image.Type.Simple;
            }
        }

        UpdateLock(index);
    }

    void OnCardClicked(int index)
    {
        if (IsAvailable(index))
        {
            _selected = index;
            UpdateVisuals();
            return;
        }

        var pm = ProfileManager.Instance;
        if (pm == null || pm.Profile == null) return;
        if (pm.Profile.level < SoldierUnlockLevel)
        {
            RejectLockedTap(index, $"REACH LV {SoldierUnlockLevel} TO UNLOCK");
            return;
        }

        if (pm.TrySpendCoins(SoldierUnlockCost, "unlock_character"))
        {
            pm.UnlockCharacter(index);
            _selected = index;
            UpdateLock(index);
            UpdateVisuals();
        }
        else
        {
            long missing = SoldierUnlockCost - pm.Profile.coins;
            RejectLockedTap(index, missing > 0 ? $"NEED {missing:N0} MORE COINS" : "NOT ENOUGH COINS");
        }
    }

    // A locked card the player can't unlock yet used to swallow the tap silently.
    // Shake the card and say why, then fall back to the standing requirement line.
    void RejectLockedTap(int index, string reason)
    {
        if (_rejectRoutine[index] != null) StopCoroutine(_rejectRoutine[index]);
        _rejectRoutine[index] = StartCoroutine(RejectRoutine(index, reason));
    }

    System.Collections.IEnumerator RejectRoutine(int index, string reason)
    {
        var text = _lock[index] != null
            ? FindDeep(_lock[index].transform, "RequirementsText")?.GetComponent<TextMeshProUGUI>()
            : null;
        if (text != null)
        {
            if (!_hasRequirementColor[index])
            {
                _requirementColor[index] = text.color;
                _hasRequirementColor[index] = true;
            }
            text.text = reason;
            text.color = UIDesignSystem.Danger;
        }

        var card = _cardGroup[index] != null ? _cardGroup[index].transform as RectTransform : null;
        if (card != null)
        {
            const float duration = 0.3f, amplitude = 14f;
            for (float t = 0f; t < duration; t += Time.unscaledDeltaTime)
            {
                float damp = 1f - t / duration;
                card.anchoredPosition = new Vector2(Mathf.Sin(t * 60f) * amplitude * damp, 0f);
                yield return null;
            }
            card.anchoredPosition = Vector2.zero;
        }

        yield return new WaitForSecondsRealtime(1.4f);

        if (text != null) text.color = _requirementColor[index];
        UpdateLock(index);
        _rejectRoutine[index] = null;
    }

    void UpdateVisuals()
    {
        for (int i = 0; i < 2; i++)
        {
            bool selected = i == _selected;
            bool available = IsAvailable(i);

            if (_border[i] != null)
                _border[i].color = selected ? UIDesignSystem.Gold : new Color(1f, 1f, 1f, 0.08f);
            if (_check[i] != null)
                _check[i].SetActive(selected);
            if (_cardGroup[i] != null)
                _cardGroup[i].alpha = selected || !available ? 1f : 0.9f;

            UpdateLock(i);
        }
    }

    void UpdateLock(int index)
    {
        if (_lock[index] == null) return;

        bool available = IsAvailable(index);
        _lock[index].SetActive(!available);
        if (available) return;

        var profile = ProfileManager.Instance?.Profile;
        int level = profile != null ? profile.level : 1;
        bool levelMet = level >= SoldierUnlockLevel;
        SetText(_lock[index].transform, "RequirementsText",
            levelMet
                ? $"TAP TO UNLOCK · {SoldierUnlockCost} COINS"
                : $"REQUIRES LV {SoldierUnlockLevel} · {SoldierUnlockCost} COINS");
    }

    bool IsAvailable(int index)
    {
        if (index == 0) return true;
        var pm = ProfileManager.Instance;
        return pm != null && pm.Profile != null && pm.Profile.OwnsCharacter(index);
    }

    void OnConfirm()
    {
        CharacterSelectUI.SelectedCharacter = _selected;
        var callback = _onConfirm;
        Destroy(_root);
        callback?.Invoke(_selected);
    }

    void OnBack()
    {
        Destroy(_root);
    }

    void WireButton(string objectName, UnityEngine.Events.UnityAction action)
    {
        var button = FindDeep(_screen.transform, objectName)?.GetComponent<Button>();
        if (button == null) return;
        button.onClick.RemoveAllListeners();
        button.onClick.AddListener(action);
    }

    static void SetText(Transform root, string objectName, string value)
    {
        var tmp = FindDeep(root, objectName)?.GetComponent<TextMeshProUGUI>();
        if (tmp != null) tmp.text = value;
    }

    static void SetBar(Transform root, string objectName, float value)
    {
        var bar = FindDeep(root, objectName);
        var fill = bar != null ? bar.Find("Fill") as RectTransform : null;
        if (fill != null)
            fill.anchorMax = new Vector2(Mathf.Clamp01(value), 1f);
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
