using System;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using StickArcher.Progression;

/// <summary>
/// Thin presenter for the prefab-built login rewards screen.
/// </summary>
public class DailyRewardsScreen : MonoBehaviour
{
    static bool _shownThisSession;

    GameObject _root;
    GameObject _screen;
    Button _hourlyBtn;
    Button _twelveBtn;
    TextMeshProUGUI _hourlyBtnLbl;
    TextMeshProUGUI _twelveBtnLbl;
    TextMeshProUGUI _hourlyCoinText;
    TextMeshProUGUI _twelveCoinText;
    TextMeshProUGUI _twelveGemText;
    TextMeshProUGUI _hourlyTimerText;
    TextMeshProUGUI _twelveTimerText;
    float _refreshTimer;

    /// <summary>Show once per app session if any timed reward is currently claimable.</summary>
    public static void ShowOnLaunchIfAvailable()
    {
        if (_shownThisSession) return;

        var pm = ProfileManager.Instance;
        if (pm == null || !pm.HasClaimableReward()) return;

        _shownThisSession = true;
        Show();
    }

    public static void Show()
    {
        // MainMenu ships without an EventSystem; without one, Claim/Close never fire.
        UIEventSystem.Ensure();

        var go = UIOverlay.CreateCanvas("DailyRewardsCanvas", UIOverlay.Layer.DailyRewards).gameObject;

        var ctrl = go.AddComponent<DailyRewardsScreen>();
        ctrl._root = go;
        ctrl.Build(go.transform);
    }

    void Build(Transform parent)
    {
        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenLoginRewards == null)
        {
            Debug.LogWarning("[DailyRewardsScreen] UI prefab catalog is missing. Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
            Destroy(_root);
            return;
        }

        _screen = catalog.Instantiate(catalog.screenLoginRewards, parent);
        if (_screen == null)
        {
            Destroy(_root);
            return;
        }

        CLChromePolish.Apply(_screen.transform);

        WireClose("Dim");
        WireClose("CloseButton");

        Transform hourly = FindDeep(_screen.transform, "HourlyCard");
        Transform twelve = FindDeep(_screen.transform, "TwelveHourCard");

        BindRewardCard(hourly, true);
        BindRewardCard(twelve, false);
        Refresh();
    }

    void BindRewardCard(Transform card, bool hourly)
    {
        if (card == null) return;

        var button = FindDeep(card, "ClaimButton")?.GetComponent<Button>();
        var label = FindDeep(card, "Label")?.GetComponent<TextMeshProUGUI>();
        var coin = FindDeep(card, "CoinText")?.GetComponent<TextMeshProUGUI>();
        var gem = FindDeep(card, "GemText")?.GetComponent<TextMeshProUGUI>();
        var timer = FindDeep(card, "TimerText")?.GetComponent<TextMeshProUGUI>();

        if (hourly)
        {
            _hourlyBtn = button;
            _hourlyBtnLbl = label;
            _hourlyCoinText = coin;
            _hourlyTimerText = timer;
            if (_hourlyBtn != null)
            {
                _hourlyBtn.onClick.RemoveAllListeners();
                _hourlyBtn.onClick.AddListener(OnClaimHourly);
            }
        }
        else
        {
            _twelveBtn = button;
            _twelveBtnLbl = label;
            _twelveCoinText = coin;
            _twelveGemText = gem;
            _twelveTimerText = timer;
            if (_twelveBtn != null)
            {
                _twelveBtn.onClick.RemoveAllListeners();
                _twelveBtn.onClick.AddListener(OnClaim12h);
            }
        }
    }

    void WireClose(string objectName)
    {
        var target = FindDeep(_screen.transform, objectName);
        if (target == null) return;

        var button = target.GetComponent<Button>();
        if (button == null)
            button = target.gameObject.AddComponent<Button>();

        button.transition = Selectable.Transition.None;
        if (button.targetGraphic == null)
            button.targetGraphic = target.GetComponent<Graphic>();
        button.onClick.RemoveAllListeners();
        button.onClick.AddListener(Close);
    }

    void OnClaimHourly()
    {
        if (ProfileManager.Instance != null && ProfileManager.Instance.ClaimHourly())
            Refresh();
    }

    void OnClaim12h()
    {
        if (ProfileManager.Instance != null && ProfileManager.Instance.Claim12h())
            Refresh();
    }

    void Update()
    {
        // Countdown text only needs ~1 Hz; avoiding per-frame CanvasGroup writes
        // that fight ButtonAnimator / press feedback.
        _refreshTimer -= Time.unscaledDeltaTime;
        if (_refreshTimer > 0f) return;
        _refreshTimer = 0.25f;
        Refresh();
    }

    void Refresh()
    {
        var pm = ProfileManager.Instance;
        if (pm == null) return;

        if (_hourlyCoinText != null)
            _hourlyCoinText.text = $"+{ProfileManager.HourlyRewardCoins}";
        if (_twelveCoinText != null)
            _twelveCoinText.text = $"+{ProfileManager.TwelveHourRewardCoins}";
        if (_twelveGemText != null)
            _twelveGemText.text = $"+{ProfileManager.TwelveHourRewardGems}";

        SetClaimState(_hourlyBtn, _hourlyBtnLbl, _hourlyTimerText, pm.CanClaimHourly(), pm.HourlyRemaining());
        SetClaimState(_twelveBtn, _twelveBtnLbl, _twelveTimerText, pm.CanClaim12h(), pm.TwelveHourRemaining());
    }

    void SetClaimState(Button button, TextMeshProUGUI label, TextMeshProUGUI timer,
        bool canClaim, TimeSpan remaining)
    {
        if (button == null || label == null) return;

        button.interactable = canClaim;

        string countdown = remaining.Hours > 0
            ? $"{remaining.Hours}h {remaining.Minutes}m"
            : $"{remaining.Minutes}m {remaining.Seconds}s";

        var image = button.targetGraphic as Image;
        // A painted btn_shell_ plate carries its own colour — tinting it would mud
        // the artwork, so dim the whole button (plate + label) with a CanvasGroup.
        bool painted = image != null && image.sprite != null
            && image.sprite.name.StartsWith("btn_shell_");
        if (painted)
        {
            // Use Unity's overloaded == for destroyed/"fake null" components.
            // The C# `??` operator does NOT treat them as null, which throws
            // MissingComponentException on ClaimButton when a prior CanvasGroup was destroyed.
            var group = button.GetComponent<CanvasGroup>();
            if (group == null)
                group = button.gameObject.AddComponent<CanvasGroup>();
            group.alpha = canClaim ? 1f : UIDesignSystem.DisabledAlpha;
            group.interactable = canClaim;
            group.blocksRaycasts = true;
            image.color = Color.white;
        }

        if (canClaim)
        {
            if (image != null && !painted) image.color = UIDesignSystem.Success;
            label.text = "CLAIM";
            if (timer != null) timer.text = "";
        }
        else
        {
            if (image != null && !painted) image.color = new Color(1f, 1f, 1f, 0.12f);
            // Dedicated timer line (spec 12); fall back to the button label on
            // older prefab builds that have no TimerText.
            if (timer != null)
            {
                label.text = "CLAIM";
                timer.text = $"Available in {countdown}";
            }
            else
            {
                label.text = countdown;
            }
        }
    }

    void Close()
    {
        if (_root != null)
            Destroy(_root);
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
