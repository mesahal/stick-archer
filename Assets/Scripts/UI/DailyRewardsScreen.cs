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

        // Fresh CLAIM labels before BindRewardCard caches them (see FreshButtonLabel).
        UIFontProvider.FreshButtonLabel(FindDeep(hourly, "ClaimButton"));
        UIFontProvider.FreshButtonLabel(FindDeep(twelve, "ClaimButton"));

        BindRewardCard(hourly, true);
        BindRewardCard(twelve, false);
        PolishLayout(hourly, twelve);
        Refresh();
    }

    /// <summary>
    /// Re-fits the kit layout to the painted modal shell (gold line ~34 units in, 72-unit
    /// curved corner slice). As built, the cards sat at ±200 x 300 wide — 16 units off the side
    /// rims — and their tops 14 units under the subtitle, leaving a dead band beneath them; the
    /// close disc sat on the gold line in the top-right curve. Now: header row inside the corner
    /// slice, cards at ±170 with even ~46-unit margins to the side and bottom rim.
    /// </summary>
    void PolishLayout(Transform hourly, Transform twelve)
    {
        ModalChrome.ApplyScrim(_screen.transform);

        var panel = FindDeep(_screen.transform, "Panel") as RectTransform;
        if (panel == null) return;

        float header = ModalChrome.PlaceHeader(panel,
            FindDeep(panel, "CloseButton") as RectTransform,
            FindDeep(panel, "Title") as RectTransform, 60f);   // 218 on the 640-tall panel

        var title = FindDeep(panel, "Title")?.GetComponent<TextMeshProUGUI>();
        if (UIFontProvider.ApplyGameLabel(title))
        {
            title.fontSize = 52f;
            title.characterSpacing = 2f;
        }

        var sub = ModalChrome.Place(panel, "Subtitle", 0f, header - 44f, 680f, 34f);
        var subText = sub != null ? sub.GetComponent<TextMeshProUGUI>() : null;
        if (subText != null)
        {
            subText.fontSize = 24f;
            subText.color = new Color(1f, 1f, 1f, 0.8f);
        }

        ModalChrome.Place(panel, "HourlyCard", -170f, -60f);
        ModalChrome.Place(panel, "TwelveHourCard", 170f, -60f);

        PolishRewardCard(hourly);
        PolishRewardCard(twelve);
    }

    /// <summary>
    /// The reward row ran icon/amount/icon/amount at one uniform 12px spacing inside fixed
    /// 72px text boxes, so "+600 ◆ +5" read as one cramped run and the left-aligned boxes
    /// pushed the visible content off-centre. Size amounts to their text, keep icon→amount
    /// tight and put a wider gap between the coin and gem groups.
    /// </summary>
    static void PolishRewardCard(Transform card)
    {
        if (card == null) return;

        // Casual-game type (spec 12 "Game-label type"): Lilita One, white with a dark outline
        // and hard shadow, on the header pill, the amounts and the CTA.
        var header = FindDeep(card, "Header")?.GetComponent<TextMeshProUGUI>();
        if (UIFontProvider.ApplyGameLabel(header))
        {
            header.fontSize = 26f;
            header.characterSpacing = 2f;
        }
        else if (header != null) header.fontSize = 22f;

        ModalChrome.Place(card, "Chest", 0f, 48f, 120f, 120f);
        PolishClaimButton(card);

        var row = FindDeep(card, "RewardRow");
        if (row == null) return;
        ModalChrome.Place(card, "RewardRow", 0f, -40f, 260f, 48f);

        var layout = row.GetComponent<HorizontalLayoutGroup>();
        if (layout != null) layout.spacing = 8f;

        foreach (var name in new[] { "CoinIcon", "GemIcon" })
        {
            var icon = row.Find(name);
            var ile = icon != null ? icon.GetComponent<LayoutElement>() : null;
            if (ile != null) { ile.preferredWidth = 40f; ile.preferredHeight = 40f; }
        }

        foreach (var name in new[] { "CoinText", "GemText" })
        {
            var t = row.Find(name);
            if (t == null) continue;
            var le = t.GetComponent<LayoutElement>();
            if (le != null) le.preferredWidth = -1f;   // let TMP report its own width
            var tmp = t.GetComponent<TextMeshProUGUI>();
            if (tmp != null)
            {
                tmp.alignment = TextAlignmentOptions.MidlineLeft;
                tmp.fontSize = UIFontProvider.ApplyGameLabel(tmp) ? 34f : 26f;
            }
        }

        var gemIcon = row.Find("GemIcon");
        if (gemIcon != null && row.Find("GroupGap") == null)
        {
            var gap = new GameObject("GroupGap", typeof(RectTransform), typeof(LayoutElement));
            gap.transform.SetParent(row, false);
            gap.transform.SetSiblingIndex(gemIcon.GetSiblingIndex());
            var gle = gap.GetComponent<LayoutElement>();
            gle.preferredWidth = 12f;
            gle.minWidth = 12f;
        }
    }

    /// <summary>
    /// The kit CTA was 220×56 emerald with a 30pt Inter label — small and flat next to the
    /// chest. Now a taller lime plate (btn_shell_lime, the casual "collect" green) whose
    /// game-label fills ~half its height. Body stays Simple (painted bevel), so keep the plate
    /// close to the sprite's 4:1 aspect.
    /// </summary>
    static void PolishClaimButton(Transform card)
    {
        var btn = ModalChrome.Place(card, "ClaimButton", 0f, -106f, 248f, 70f);
        if (btn == null) return;

        var bodyT = btn.Find("Body");
        var body = bodyT != null ? bodyT.GetComponent<Image>() : btn.GetComponent<Image>();
        var lime = UIArtProvider.BtnLime;
        if (body != null && lime != null)
        {
            body.sprite = lime;
            body.type = Image.Type.Simple;
            body.color = Color.white;
        }

        var label = btn.Find("Label")?.GetComponent<TextMeshProUGUI>();
        if (UIFontProvider.ApplyGameLabel(label))
        {
            label.fontSize = 36f;
            label.characterSpacing = 1f;
            label.rectTransform.offsetMin = new Vector2(0f, 4f);   // optical centre above the lip
        }

        ModalChrome.Place(card, "TimerText", 0f, -158f, 260f, 24f);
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
