using TMPro;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Self-bootstrapping presenter for the matchmaking / lobby screen (designs/specs/04_lobby.md).
///
/// This used to live inside <see cref="UIManager"/>, reached as
/// <c>UIManager.Instance?.ShowLobby(...)</c>. UIManager only exists in the GameArena scene, so
/// on the real funnel — press PLAY in MainMenu — every one of those calls was a null no-op and
/// the screen never appeared: players got "Waiting for opponent..." as small grey text under a
/// dimmed button, with no spinner, no opponent card and no cancel, for the full 10s until the
/// bot fallback fired. Confirmed in Play mode; see designs/UI_AUDIT.md L-5.
///
/// Owning its own overlay canvas (same pattern as DailyRewardsScreen / LevelUpModal / RuntimeSettings)
/// makes it scene-independent, so it works from MainMenu, GameArena, or anywhere else.
/// </summary>
public class MatchmakingScreen : MonoBehaviour
{
    static MatchmakingScreen _current;

    /// <summary>
    /// Once cancelled, stay dismissed until an explicit new Play (<see cref="Begin"/>) — so a
    /// stray late matchmaking callback can't resurrect the panel over the menu.
    /// </summary>
    static bool _dismissed;

    GameObject _root;
    GameObject _panel;
    TextMeshProUGUI _title;
    TextMeshProUGUI _status;
    TextMeshProUGUI _oppName;
    TextMeshProUGUI _oppTagline;
    Image _oppArt;
    Image _youArt;
    GameObject _spinner;
    MatchmakingAvatarShuffle _shuffle;

    /// <summary>Call right before starting matchmaking so the screen is allowed to show again.</summary>
    public static void Begin() => _dismissed = false;

    /// <summary>Show (or update) the searching state.</summary>
    public static void Show(string statusMessage)
    {
        if (_dismissed) return;

        if (_current == null)
        {
            UIEventSystem.Ensure();

            var canvas = UIOverlay.CreateCanvas("MatchmakingCanvas", UIOverlay.Layer.Lobby);
            var ctrl = canvas.gameObject.AddComponent<MatchmakingScreen>();
            ctrl._root = canvas.gameObject;
            if (!ctrl.Build(canvas.transform))
            {
                Destroy(canvas.gameObject);
                return;
            }
            _current = ctrl;
        }

        _current.SetSearching(statusMessage);
    }

    /// <summary>Stop the avatar reel and reveal the matched opponent before the arena loads.</summary>
    public static void Settle(string opponentName, Sprite opponentAvatar)
    {
        if (_current == null) return;
        _current.ApplySettled(opponentName, opponentAvatar);
    }

    /// <summary>Tear the screen down (arena loaded, or matchmaking abandoned).</summary>
    public static void Hide()
    {
        if (_current == null) return;
        var root = _current._root;
        _current = null;
        if (root != null) Destroy(root);
    }

    bool Build(Transform parent)
    {
        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenLobby == null)
        {
            Debug.LogWarning("[MatchmakingScreen] UIPrefabCatalog or screenLobby not found. " +
                "Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
            return false;
        }

        _panel = catalog.Instantiate(catalog.screenLobby, parent);
        if (_panel == null) return false;

        CLChromePolish.Apply(_panel.transform);

        _title  = Find("Title");
        _status = Find("StatusText");

        // The prefab parks StatusText on top of the "BATTLE OF THE BOWS" subtitle, so
        // "Finding opponent..." rendered straight through it (seen in Play mode). It is also
        // redundant — the title already reads FINDING OPPONENT / MATCH FOUND and the
        // opponent card reads SEARCHING... — so retire the overlapping line rather than
        // shuffle three elements around a fixed layout.
        if (_status != null)
        {
            _status.gameObject.SetActive(false);
            _status = null;
        }

        // L-7: the prefab's 150pt "STICK ARCHER" watermark is almost entirely covered by the
        // two cards; the only part left showing was the "AI" between them, behind the VS
        // circle, which read as a stray glyph.
        var watermark = FindDeep(_panel.transform, "Watermark");
        if (watermark != null) watermark.gameObject.SetActive(false);

        BindCards(_panel.transform);

        var cancel = FindDeep(_panel.transform, "CancelButton")?.GetComponent<Button>();
        if (cancel != null)
        {
            cancel.onClick.RemoveAllListeners();
            cancel.onClick.AddListener(OnCancel);
        }

        // SA-1: the lobby prefab has no SafeArea child, and its profile badge hangs off the
        // top-right corner — where a landscape phone's cutout is. Must run after the
        // direct-child lookups above, since it re-parents everything but the backdrop.
        SafeAreaFitter.WrapContent(_panel.transform, "Background");
        return true;
    }

    static readonly string[] StatNodes =
        { "SpeedLabel", "SpeedBar", "SpeedValue", "PowerLabel", "PowerBar", "PowerValue" };

    /// <summary>
    /// L-6: the card's painted shell (CardBg) sits underneath a full-size Border fill and an
    /// opaque Inner fill, so only a 4px sliver of it ever showed and the cards read as flat
    /// near-black slabs. Character Select needs the Border for its selection colour; the lobby
    /// has no selection state, so drop both fills here and let the shell show.
    /// </summary>
    static void RevealCardShell(Transform card)
    {
        Sprite shell = UIArtProvider.PanelCardShell;
        var bg = card.Find("CardBg")?.GetComponent<Image>();
        if (shell == null || bg == null) return;   // no painted art — keep the flat fills

        bg.sprite = shell;
        bg.type = Image.Type.Sliced;
        bg.color = Color.white;

        var border = card.Find("Border")?.GetComponent<Image>();
        if (border != null) border.enabled = false;
        var inner = card.Find("Inner")?.GetComponent<Image>();
        if (inner != null) inner.enabled = false;
    }

    /// <summary>
    /// The prefab authors its stat rows for a wider card (label centred at x=-200 / 120 wide,
    /// value at x=195 / 80 wide), so on the painted lobby shell the SPEED / POWER labels and the
    /// "9 / 10" values hung ~45px past the frame and were clipped. Re-fit each row to the card's
    /// real width: label and value hug an inset that clears the painted frame, bar fills between.
    /// </summary>
    static void FitStatRows(Transform card)
    {
        var inner = card.Find("Inner") as RectTransform;
        if (inner == null) return;

        Canvas.ForceUpdateCanvases();
        float width = inner.rect.width > 1f ? inner.rect.width : 430f;

        const float labelW = 84f, valueW = 76f, gap = 10f;
        float inset = Mathf.Max(48f, width * 0.12f);
        float left = -width * 0.5f + inset;
        float right = width * 0.5f - inset;

        foreach (string stat in new[] { "Speed", "Power" })
        {
            var label = inner.Find(stat + "Label") as RectTransform;
            var bar = inner.Find(stat + "Bar") as RectTransform;
            var value = inner.Find(stat + "Value") as RectTransform;
            if (label == null || bar == null || value == null) continue;

            label.sizeDelta = new Vector2(labelW, label.sizeDelta.y);
            label.anchoredPosition = new Vector2(left + labelW * 0.5f, label.anchoredPosition.y);

            value.sizeDelta = new Vector2(valueW, value.sizeDelta.y);
            value.anchoredPosition = new Vector2(right - valueW * 0.5f, value.anchoredPosition.y);

            float barLeft = left + labelW + gap;
            float barRight = right - valueW - gap;
            bar.sizeDelta = new Vector2(Mathf.Max(60f, barRight - barLeft), bar.sizeDelta.y);
            bar.anchoredPosition = new Vector2((barLeft + barRight) * 0.5f, bar.anchoredPosition.y);

            var labelText = label.GetComponent<TextMeshProUGUI>();
            if (labelText != null) labelText.enableWordWrapping = false;
            var valueText = value.GetComponent<TextMeshProUGUI>();
            if (valueText != null) valueText.enableWordWrapping = false;
        }
    }

    static void SetStat(Transform card, string stat, int value)
    {
        var text = card.Find("Inner/" + stat + "Value")?.GetComponent<TextMeshProUGUI>();
        if (text != null) text.text = $"{value} / 10";
        var fill = card.Find("Inner/" + stat + "Bar/Fill") as RectTransform;
        if (fill != null) fill.anchorMax = new Vector2(Mathf.Clamp01(value / 10f), 1f);
    }

    TextMeshProUGUI Find(string objectName)
        => FindDeep(_panel.transform, objectName)?.GetComponent<TextMeshProUGUI>();

    void BindCards(Transform panel)
    {
        // FindDeep, not Find: a rebuilt prefab nests the slots under SafeArea.
        var youCard = FindDeep(panel, "YouCardSlot");
        if (youCard != null)
        {
            var youName = youCard.Find("Inner/Name")?.GetComponent<TextMeshProUGUI>();
            if (youName != null) youName.text = "YOU";
            var youTag = youCard.Find("Inner/Tagline")?.GetComponent<TextMeshProUGUI>();
            if (youTag != null)
                youTag.text = CharacterSelectUI.SelectedCharacter == 0 ? "ADVENTURER" : "SOLDIER";
            _youArt = youCard.Find("Inner/Art")?.GetComponent<Image>();

            // The prefab ships placeholder 7 / 10 bars — show the picked archer's real ratings.
            int me = Mathf.Clamp(CharacterSelectUI.SelectedCharacter, 0, 1);
            SetStat(youCard, "Speed", RuntimeCharacterSelect.SpeedOf(me));
            SetStat(youCard, "Power", RuntimeCharacterSelect.PowerOf(me));
            RevealCardShell(youCard);
            FitStatRows(youCard);
        }

        var oppCard = FindDeep(panel, "OpponentCardSlot");
        if (oppCard != null)
        {
            _oppName    = oppCard.Find("Inner/Name")?.GetComponent<TextMeshProUGUI>();
            _oppTagline = oppCard.Find("Inner/Tagline")?.GetComponent<TextMeshProUGUI>();
            _oppArt     = oppCard.Find("Inner/Art")?.GetComponent<Image>();
            _spinner    = oppCard.Find("Inner/SearchSpinner")?.gameObject;

            // L-8: the opponent is unknown while searching, and a settled opponent's archer is
            // never sent to this screen either — so the placeholder SPEED/POWER 7 / 10 rows were
            // invented numbers. Hide them for the whole life of the card.
            foreach (var node in StatNodes)
            {
                var stat = oppCard.Find("Inner/" + node);
                if (stat != null) stat.gameObject.SetActive(false);
            }
            RevealCardShell(oppCard);

            if (_oppArt != null)
            {
                _shuffle = _oppArt.GetComponent<MatchmakingAvatarShuffle>()
                    ?? _oppArt.gameObject.AddComponent<MatchmakingAvatarShuffle>();
                _shuffle.target = _oppArt;
            }
        }
    }

    void SetSearching(string statusMessage)
    {
        if (_title  != null) _title.text  = "FINDING OPPONENT";
        if (_status != null) _status.text = statusMessage;

        if (_oppName    != null) _oppName.text = "SEARCHING...";
        if (_oppTagline != null) _oppTagline.text = "";
        if (_spinner    != null) _spinner.SetActive(true);

        if (_youArt != null)
        {
            _youArt.sprite = CharacterSelectUI.SelectedCharacter == 0
                ? UIArtProvider.AvatarP1 : UIArtProvider.AvatarP2;
            _youArt.color = Color.white;
        }

        if (_shuffle != null)
            _shuffle.Begin(BotOpponentRoster.ShuffleAvatars());
    }

    void ApplySettled(string opponentName, Sprite opponentAvatar)
    {
        if (_title  != null) _title.text  = "MATCH FOUND";
        if (_status != null) _status.text = "Matched!";

        if (_oppName != null)
            _oppName.text = string.IsNullOrWhiteSpace(opponentName)
                ? "OPPONENT" : opponentName.ToUpperInvariant();
        if (_oppTagline != null) _oppTagline.text = "READY TO DUEL";

        if (_shuffle != null)
            _shuffle.Settle(opponentAvatar);
        else if (_oppArt != null && opponentAvatar != null)
        {
            _oppArt.sprite = opponentAvatar;
            _oppArt.color = Color.white;
        }

        if (_spinner != null) _spinner.SetActive(false);
    }

    void OnCancel()
    {
        Debug.Log("[MatchmakingScreen] Cancel search pressed.");
        _dismissed = true;
        if (_shuffle != null) _shuffle.Stop();

        Hide();

        try { NetworkManager.Instance?.CancelMatchmaking(); }
        catch (System.Exception ex)
        {
            Debug.LogWarning("[MatchmakingScreen] Cancel network teardown: " + ex.Message);
        }

        // Re-enable Play if we never got a Photon disconnect callback.
        foreach (var btn in FindObjectsOfType<Button>(true))
        {
            if (btn != null && (btn.gameObject.name == "PlayOnlineButton"
                             || btn.gameObject.name == "PlayButton"))
                btn.interactable = true;
        }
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
