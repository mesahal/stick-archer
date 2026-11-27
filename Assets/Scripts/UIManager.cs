using UnityEngine;
using UnityEngine.UI;
using TMPro;
using StickArcher.Progression;
using System.Collections.Generic;

/// <summary>
/// Manages all in-game UI state — score updates, health bars, charge meter,
/// panel visibility, and button callbacks.
///
/// PREFAB-DRIVEN (v2): Instantiates screens from UIPrefabCatalog instead of
/// building them procedurally. All public API methods remain identical.
///
/// SETUP: In the Unity Editor, build the GameArena HUD visually:
///   1. Scoreboard panel (top center) with P1Score and P2Score TextMeshPro texts
///   2. Two health bar Images (P1 left, P2 right) — fill bars whose anchorMax.x is adjusted
///   3. Wind indicator text
///   4. Charge meter Slider
///   5. GameHUDPanel, ResultPanel, OpponentLeftPanel containers
///   6. Drag-assign all references in the Inspector below
/// </summary>
public class UIManager : MonoBehaviour
{
    public static UIManager Instance;
    private static Button wiredPauseButton;

    [Header("Panels (assign in Inspector)")]
    public GameObject mainMenuPanel;
    public GameObject lobbyPanel;
    public GameObject gameHUDPanel;
    public GameObject resultPanel;
    public GameObject opponentLeftPanel;

    [Header("HUD - Scores (assign in Inspector)")]
    public TextMeshProUGUI player1ScoreText;
    public TextMeshProUGUI player2ScoreText;

    [Header("HUD - Score Badges (design 05, optional)")]
    [Tooltip("Gold badge text showing P1 score on the player HUD panel")]
    public TextMeshProUGUI player1ScoreBadge;
    [Tooltip("Gold badge text showing P2 score on the player HUD panel")]
    public TextMeshProUGUI player2ScoreBadge;

    [Header("HUD - Player Names (design 05, optional)")]
    public TextMeshProUGUI player1NameText;
    public TextMeshProUGUI player2NameText;

    [Header("HUD - Round Indicator (design 05, optional)")]
    [Tooltip("Text showing current round, e.g. '3 / 5'")]
    public TextMeshProUGUI roundNumberText;

    [Header("HUD - Charge Meter (assign in Inspector)")]
    public Slider chargeMeter;

    [Header("HUD - Health Bars (assign in Inspector)")]
    [Tooltip("The fill Image for Player 1's health bar.")]
    public Image player1HealthBar;
    [Tooltip("The fill Image for Player 2's health bar.")]
    public Image player2HealthBar;
    [Tooltip("Optional: Text overlay on P1 health bar, e.g. '73 / 100'")]
    public TextMeshProUGUI player1HealthText;
    [Tooltip("Optional: Text overlay on P2 health bar, e.g. '73 / 100'")]
    public TextMeshProUGUI player2HealthText;

    [Header("HUD - Wind (assign in Inspector)")]
    [Tooltip("Text that displays wind direction and strength")]
    public TextMeshProUGUI windText;

    [Header("HUD - Pause (design 06)")]
    [Tooltip("Button that opens the pause menu")]
    public Button pauseButton;

    [Header("HP Heart Indicators (legacy, optional)")]
    public Image[] player1Hearts;
    public Image[] player2Hearts;

    [Header("Lobby")]
    public TextMeshProUGUI lobbyStatusText;

    [Header("Result (design 08/09)")]
    public TextMeshProUGUI resultTitleText;
    [Tooltip("Final score text on results screen, e.g. '5 — 2'")]
    public TextMeshProUGUI resultScoreText;
    [Tooltip("Optional: confetti/particle parent to enable on victory")]
    public GameObject victoryEffects;
    [Tooltip("Background Image on the result panel — tinted differently for win/lose")]
    public Image resultBackground;

    void Awake()
    {
        Instance = this;
    }

    void Start()
    {
        WireButtons();
        WirePauseButton();

        // If we're in the GameArena scene, show the HUD
        if (UnityEngine.SceneManagement.SceneManager.GetActiveScene().name == "GameArena")
        {
            ShowGameHUD();
        }
    }

    void OnDestroy()
    {
        if (wiredPauseButton != null && wiredPauseButton == pauseButton)
        {
            wiredPauseButton.onClick.RemoveListener(OnPauseButtonPressed);
            wiredPauseButton = null;
        }
    }

    // ── Score ────────────────────────────────────────────────────

    /// <summary>
    /// The duel currently being played. Both game managers score first-to-N, so the round
    /// number is simply the number of completed duels plus one. Single source of truth for
    /// the HUD badge, the round transition and the pause menu — they used to derive it
    /// separately and drift apart.
    /// </summary>
    public int CurrentRound { get; private set; } = 1;

    /// <summary>Points needed to take the match, from whichever game manager is running.</summary>
    public static int ScoreToWin =>
        GameMode.IsPractice
            ? (PracticeGameManager.Instance != null ? PracticeGameManager.Instance.scoreToWin : 5)
            : (GameManager.Instance != null ? GameManager.Instance.scoreToWin : 5);

    public void UpdateScore(int p1Score, int p2Score)
    {
        if (player1ScoreText != null) player1ScoreText.text = p1Score.ToString();
        if (player2ScoreText != null) player2ScoreText.text = p2Score.ToString();

        // Also update HUD score badges (design 05)
        if (player1ScoreBadge != null) player1ScoreBadge.text = p1Score.ToString();
        if (player2ScoreBadge != null) player2ScoreBadge.text = p2Score.ToString();

        // Keep the ROUND badge live — nothing else called UpdateRound, so it sat at its
        // baked "1 / 5" for the whole match.
        UpdateRound(p1Score + p2Score + 1, ScoreToWin);
    }

    /// <summary>Update the round indicator text (design 05).</summary>
    public void UpdateRound(int currentRound, int totalRounds)
    {
        CurrentRound = currentRound;
        if (roundNumberText != null)
            roundNumberText.text = $"{currentRound} / {totalRounds}";
    }

    /// <summary>Update the wind indicator text. Pushed by WindSystem each round.</summary>
    public void UpdateWind(float windForce)
    {
        if (windText == null) return;
        string direction = windForce > 0 ? "→" : "←";
        Transform arrow = windText.transform.parent != null
            ? windText.transform.parent.Find("WindArrow")
            : null;

        // Prefab kit builds the arrow as the wind_arrow sprite; flip it for direction.
        Image arrowImage = arrow != null ? arrow.GetComponent<Image>() : null;
        if (arrowImage != null && arrowImage.sprite != null)
        {
            var scale = arrow.localScale;
            scale.x = Mathf.Abs(scale.x) * (windForce >= 0 ? 1f : -1f);
            arrow.localScale = scale;
            windText.text = $"{Mathf.Abs(windForce):F1}";
            return;
        }

        // Authored scenes use a TMP glyph arrow instead.
        TextMeshProUGUI arrowText = arrow != null ? arrow.GetComponent<TextMeshProUGUI>() : null;
        if (arrowText != null)
        {
            arrowText.text = direction;
            windText.text = $"{Mathf.Abs(windForce):F1}";
        }
        else
        {
            windText.text = $"{direction} {Mathf.Abs(windForce):F1}";
        }
    }

    // ── Charge Meter ────────────────────────────────────────────

    public void UpdateChargeMeter(float value)
    {
        if (chargeMeter != null)
        {
            chargeMeter.value = value;

            // Tint the slider fill using design system: green → yellow → red
            var fill = chargeMeter.fillRect != null ? chargeMeter.fillRect.GetComponent<Image>() : null;
            if (fill != null)
            {
                ChargeMeterUI chargeUI = fill.GetComponent<ChargeMeterUI>();
                if (chargeUI != null)
                    chargeUI.SetCharge(value);
                else
                    fill.color = UIDesignSystem.GetChargeColor(value);
            }
        }
    }

    // ── Health ───────────────────────────────────────────────────

    /// <summary>Update percentage health bar (0-maxHealth).</summary>
    public void SetPlayerHealth(int playerIndex, float health, float maxHealth)
    {
        Image bar = playerIndex == 1 ? player1HealthBar : player2HealthBar;
        if (bar != null)
            UpdateBar(bar, health, maxHealth);

        // Update health text overlay (design 05)
        TextMeshProUGUI healthText = playerIndex == 1 ? player1HealthText : player2HealthText;
        if (healthText != null)
            healthText.text = $"{Mathf.RoundToInt(health)} / {Mathf.RoundToInt(maxHealth)}";

        // Also keep legacy hearts in sync
        if (maxHealth > 0)
            SetPlayerHP(playerIndex, Mathf.RoundToInt(health / (maxHealth / 3f)), 3);
    }

    void UpdateBar(Image bar, float health, float maxHealth)
    {
        if (bar == null) return;
        float pct = maxHealth > 0 ? health / maxHealth : 0f;
        bar.rectTransform.anchorMax = new Vector2(pct, 1f);

        // Gradient fill (design 05): green gradient when healthy, red gradient when low,
        // with a warm amber tint through the mid band. Falls back to a flat colour if the
        // gradient sprites aren't present.
        Sprite full = UIArtProvider.HpFull;
        Sprite low  = UIArtProvider.HpLow;
        if (full != null && low != null)
        {
            bar.type = Image.Type.Simple;
            if (pct <= 0.33f)
            {
                bar.sprite = low;
                bar.color = Color.white;
            }
            else
            {
                bar.sprite = full;
                bar.color = pct > 0.6f
                    ? Color.white
                    : Color.Lerp(new Color(1f, 0.72f, 0.38f, 1f), Color.white, (pct - 0.33f) / 0.27f);
            }
        }
        else
        {
            bar.color = UIDesignSystem.GetHealthColor(pct);
        }
    }

    /// <summary>Set the HP heart indicators for a player (legacy).</summary>
    public void SetPlayerHP(int playerIndex, int hp, int maxHp)
    {
        Image[] hearts = playerIndex == 1 ? player1Hearts : player2Hearts;
        if (hearts == null) return;
        for (int i = 0; i < hearts.Length; i++)
        {
            if (hearts[i] == null) continue;
            if (i < hp)
                hearts[i].color = new Color(1f, 0.25f, 0.30f, 1f);
            else
                hearts[i].color = new Color(0.3f, 0.3f, 0.3f, 0.5f);
        }
    }

    // ── Panel Management ────────────────────────────────────────

    public void ShowMainMenu()    => SetPanel(mainMenuPanel);

    /// <summary>
    /// Lobby/matchmaking now lives in <see cref="MatchmakingScreen"/>, which owns its own
    /// overlay canvas and therefore works in MainMenu too. These stay as thin forwarders so
    /// any scene-authored caller keeps working. See designs/UI_AUDIT.md L-5.
    /// </summary>
    public void BeginLobby() => MatchmakingScreen.Begin();

    public void ShowLobby(string statusMessage)
    {
        if (lobbyPanel != null)
        {
            SetPanel(lobbyPanel);
            if (lobbyStatusText != null) lobbyStatusText.text = statusMessage;
            return;
        }

        MatchmakingScreen.Show(statusMessage);
    }

    /// <summary>Stop the avatar reel and show the matched opponent before arena load.</summary>
    public void SettleMatchmaking(string opponentName, Sprite opponentAvatar)
        => MatchmakingScreen.Settle(opponentName, opponentAvatar);

    public void ShowGameHUD()
    {
        // The arena is up — the matchmaking overlay has done its job. Without this it would
        // sit on its own canvas above the HUD forever.
        MatchmakingScreen.Hide();
        SetPanel(gameHUDPanel);
        ApplyMatchSessionNames();
    }

    void ApplyMatchSessionNames()
    {
        if (player1NameText != null)
            player1NameText.text = "YOU";

        if (player2NameText == null) return;
        if (MatchSession.HasOpponent)
            player2NameText.text = MatchSession.OpponentDisplayName.ToUpperInvariant();
        else if (GameMode.IsPractice)
            player2NameText.text = "RIVAL";
    }

    public void ShowResult(bool localPlayerWon)
    {
        string p1 = player1ScoreText != null ? player1ScoreText.text : "0";
        string p2 = player2ScoreText != null ? player2ScoreText.text : "0";

        BuildPrefabResultPanel(localPlayerWon);
        if (resultPanel == null) return;

        resultPanel.SetActive(true);
        if (gameHUDPanel != null) gameHUDPanel.SetActive(false);

        if (resultTitleText != null)
        {
            resultTitleText.text = localPlayerWon ? "VICTORY!" : "DEFEAT";
        }

        // Score text (design 08/09)
        if (resultScoreText != null)
        {
            resultScoreText.text = localPlayerWon
                ? $"{p1} <color=#FFFFFF66>—</color> {p2}"
                : $"{p1} <color=#FFFFFF4D>—</color> <color=#F23F3F>{p2}</color>";
        }

        // Victory effects (confetti, spotlight)
        if (victoryEffects != null)
            victoryEffects.SetActive(localPlayerWon);

        // Populate rewards strip — defeat also shows the (smaller) coins/XP earned (spec 08)
        PopulateRewardsStrip();
    }

    // ── Prefab-driven Result (instantiated from UIPrefabCatalog) ──

    void BuildPrefabResultPanel(bool localPlayerWon)
    {
        Canvas canvas = GetComponent<Canvas>() ?? FindObjectOfType<Canvas>();
        if (canvas == null)
        {
            Debug.LogWarning("[UIManager] Cannot show result: no Canvas found.");
            return;
        }

        // Disable any existing result panels
        for (int i = 0; i < canvas.transform.childCount; i++)
        {
            Transform child = canvas.transform.GetChild(i);
            if (child != null && (child.name.StartsWith("ResultPanel_Runtime")
                || child.name == "Screen_ResultVictory" || child.name == "Screen_ResultDefeat"))
                child.gameObject.SetActive(false);
        }

        if (resultPanel != null)
        {
            try { resultPanel.SetActive(false); }
            catch (MissingReferenceException) { resultPanel = null; }
        }

        Transform legacyPanel = canvas.transform.Find("ResultPanel");
        if (legacyPanel != null)
            legacyPanel.gameObject.SetActive(false);

        var catalog = UIPrefabCatalog.Get();
        if (catalog == null)
        {
            Debug.LogWarning("[UIManager] UIPrefabCatalog not found. Cannot show result.");
            return;
        }

        GameObject screenPrefab = localPlayerWon ? catalog.screenResultVictory : catalog.screenResultDefeat;
        if (screenPrefab == null)
        {
            Debug.LogWarning($"[UIManager] Result screen prefab not found for {(localPlayerWon ? "victory" : "defeat")}.");
            return;
        }

        GameObject panel = catalog.Instantiate(screenPrefab, canvas.transform);
        if (panel == null) return;
        panel.transform.SetAsLastSibling();
        CLChromePolish.Apply(panel.transform);
        PolishResultLayout(panel.transform);

        // Bind references from prefab hierarchy
        resultPanel = panel;

        var titleGO = panel.transform.Find("Title");
        resultTitleText = titleGO != null ? titleGO.GetComponent<TextMeshProUGUI>() : null;

        // Score card
        var scoreCardSlot = panel.transform.Find("ScoreCardSlot");
        if (scoreCardSlot != null && catalog.resultCard != null)
        {
            var scoreCard = catalog.Instantiate(catalog.resultCard, scoreCardSlot);
            if (scoreCard != null)
            {
                var scoreRT = scoreCard.GetComponent<RectTransform>();
                scoreRT.anchoredPosition = Vector2.zero;
                // ResultCard is authored at 960x240; shrink it to the 280x190 medal slot (spec 08).
                scoreRT.sizeDelta = new Vector2(280f, 190f);

                var scoreTMP = scoreCard.transform.Find("Content/Score");
                resultScoreText = scoreTMP != null ? scoreTMP.GetComponent<TextMeshProUGUI>() : null;
            }
        }

        // Duel cards — YouCard always shows the local player's chosen character; OpponentCard
        // shows the match's human/bot identity, falling back to the Lobby's "unknown" treatment
        // (name/tagline/stats hidden) for a human opponent whose character pick isn't synced.
        BindDuelCard(panel.transform.Find("YouCard"), CharacterSelectUI.SelectedCharacter, UIArtProvider.AvatarP1, "YOU");

        string opponentName = MatchSession.HasOpponent
            ? MatchSession.OpponentDisplayName.ToUpperInvariant()
            : (GameMode.IsPractice ? "RIVAL" : "OPPONENT");
        BindDuelCard(panel.transform.Find("OpponentCard"), MatchSession.OpponentCharacterIndex,
            MatchSession.OpponentAvatar != null ? MatchSession.OpponentAvatar : UIArtProvider.AvatarP2, opponentName);

        // Background reference — paint Pack C victory/defeat plates when present
        var bgGO = panel.transform.Find("Background");
        resultBackground = bgGO != null ? bgGO.GetComponent<Image>() : null;
        if (resultBackground != null)
        {
            Sprite plate = localPlayerWon ? UIArtProvider.BgVictory : UIArtProvider.BgDefeat;
            if (plate != null)
            {
                resultBackground.sprite = plate;
                resultBackground.type = Image.Type.Simple;
                resultBackground.preserveAspect = false;
                resultBackground.color = Color.white;
            }
        }

        // Victory effects
        var fxGO = panel.transform.Find("VictoryEffects");
        if (fxGO != null)
        {
            if (localPlayerWon && fxGO.GetComponent<ConfettiBurst>() == null)
                fxGO.gameObject.AddComponent<ConfettiBurst>();
            victoryEffects = fxGO.gameObject;
        }

        // Rewards strip slot — both results carry one; defeat renders it muted (spec 08)
        var rewardsSlot = panel.transform.Find("RewardsSlot");
        if (rewardsSlot != null && catalog.rewardsStrip != null)
        {
            var strip = catalog.Instantiate(catalog.rewardsStrip, rewardsSlot);
            if (strip != null && !localPlayerWon)
            {
                var group = strip.GetComponent<CanvasGroup>();
                if (group == null) group = strip.AddComponent<CanvasGroup>();
                group.alpha = 0.7f;
            }
        }

        // Wire buttons
        var rematchGO = panel.transform.Find("RematchButton");
        if (rematchGO != null)
        {
            var rematchBtn = rematchGO.GetComponent<Button>();
            if (rematchBtn != null) { rematchBtn.onClick.RemoveAllListeners(); rematchBtn.onClick.AddListener(OnRematchPressed); }
        }

        var menuGO = panel.transform.Find("MenuButton");
        if (menuGO != null)
        {
            var menuBtn = menuGO.GetComponent<Button>();
            if (menuBtn != null) { menuBtn.onClick.RemoveAllListeners(); menuBtn.onClick.AddListener(OnMenuPressed); }
            // Force readable MAIN MENU ink even if an old outline prefab is still cached.
            EnsureResultMenuButtonContrast(menuGO);
        }

        // Last: the score card and rewards strip only exist now that their slots are filled.
        PolishResultChrome(panel.transform, localPlayerWon);
    }

    /// <summary>
    /// Fills a DuelCard's name/tagline/art/stat rows. <paramref name="characterIndex"/> is -1 for
    /// a human opponent whose character pick isn't synced — the Lobby's "unknown identity"
    /// treatment applies: tagline and stat rows are hidden rather than showing wrong data.
    /// </summary>
    static void BindDuelCard(Transform card, int characterIndex, Sprite avatar, string displayName)
    {
        if (card == null) return;

        SetTMP(card, "Inner/Name", displayName);

        var tagline = card.Find("Inner/Tagline")?.GetComponent<TextMeshProUGUI>();
        bool knownCharacter = characterIndex >= 0;
        if (tagline != null)
        {
            tagline.gameObject.SetActive(knownCharacter);
            if (knownCharacter) tagline.text = RuntimeCharacterSelect.TaglineOf(characterIndex);
        }

        foreach (string stat in new[] { "SpeedLabel", "SpeedBar", "SpeedValue", "PowerLabel", "PowerBar", "PowerValue" })
            card.Find("Inner/" + stat)?.gameObject.SetActive(knownCharacter);

        if (knownCharacter)
        {
            SetTMP(card, "Inner/SpeedValue", $"{RuntimeCharacterSelect.SpeedOf(characterIndex)} / 10");
            SetTMP(card, "Inner/PowerValue", $"{RuntimeCharacterSelect.PowerOf(characterIndex)} / 10");
            SetBarFill(card, "Inner/SpeedBar", RuntimeCharacterSelect.SpeedOf(characterIndex) / 10f);
            SetBarFill(card, "Inner/PowerBar", RuntimeCharacterSelect.PowerOf(characterIndex) / 10f);
        }

        var artImg = card.Find("Inner/AvatarWell/Art")?.GetComponent<Image>();
        if (artImg != null)
        {
            // Portrait avatars (same art as the lobby cards) fill the round well; the full-body
            // idle sprite rendered as a tiny figure floating in an empty circle on the result screen.
            Sprite sprite = knownCharacter
                ? (characterIndex == 0 ? UIArtProvider.AvatarP1 : UIArtProvider.AvatarP2)
                : avatar;
            if (sprite == null && knownCharacter)
                sprite = Resources.Load<Sprite>(RuntimeCharacterSelect.ArtPathOf(characterIndex));
            if (sprite != null) artImg.sprite = sprite;
        }
    }

    static void SetTMP(Transform root, string path, string value)
    {
        var tmp = root.Find(path)?.GetComponent<TextMeshProUGUI>();
        if (tmp != null) tmp.text = value;
    }

    static void SetBarFill(Transform root, string path, float value)
    {
        var fill = root.Find(path)?.Find("Fill") as RectTransform;
        if (fill != null) fill.anchorMax = new Vector2(Mathf.Clamp01(value), 1f);
    }

    /// <summary>Score / rewards / CTAs must not overlap on tall phone aspect ratios.</summary>
    static void PolishResultLayout(Transform root)
    {
        if (root == null) return;

        void Place(string name, Vector2 pos, Vector2 size)
        {
            var t = root.Find(name);
            if (t == null) return;
            var rt = t.GetComponent<RectTransform>();
            if (rt == null) return;
            rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.anchoredPosition = pos;
            rt.sizeDelta = size;
        }

        // 280x190 medal dropped into the gutter between YouCard/OpponentCard (spec 08)
        Place("ScoreCardSlot", new Vector2(0f, 110f), new Vector2(280f, 190f));
        // RewardsStrip is authored 1040x130. Forcing the slot to 960x120 squashed it, so the
        // sub-labels ("COINS - n TOTAL", "n / n XP") were clipped by the plate's bottom edge.
        // Match the strip's own size instead. Seen in Play mode on the defeat screen.
        Place("RewardsSlot", new Vector2(0f, -200f), new Vector2(1040f, 140f));

        void PlaceBottomBtn(string name, float x)
        {
            var t = root.Find(name);
            if (t == null) return;
            var rt = t.GetComponent<RectTransform>();
            if (rt == null) return;
            rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0f);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.anchoredPosition = new Vector2(x, 96f);
            rt.sizeDelta = new Vector2(460f, 100f);
        }

        PlaceBottomBtn("RematchButton", -260f);
        PlaceBottomBtn("MenuButton", 260f);
    }

    /// <summary>
    /// Match Main Menu / Settings card language: dark vector plates (Rounded32 + BgPanel +
    /// white@30% hairline), not stretched panel_shell_modal. Boards 08/09 already use that
    /// recipe; painted shells on these wide slots looked cheap in Play mode.
    /// Call AFTER the slots have been populated.
    /// </summary>
    static void PolishResultChrome(Transform root, bool localPlayerWon)
    {
        if (root == null) return;

        ApplyVectorResultPlate(root.Find("ScoreCardSlot"));
        ApplyVectorResultPlate(root.Find("RewardsSlot"));
        EnsureRewardsStripContrast(root.Find("RewardsSlot"));

        // Title: match the menu's display treatment — soft drop shadow, generous tracking.
        // Defeat stays cool/silver, victory gold, but both get the same weight and depth.
        var title = root.Find("Title")?.GetComponent<TextMeshProUGUI>();
        if (title != null)
        {
            if (UIFontProvider.Black != null)
                UIFontProvider.Apply(title, UIFontProvider.Black);
            title.characterSpacing = 10f;
            title.enableWordWrapping = false;
            title.color = localPlayerWon
                ? UIDesignSystem.Gold
                : new Color(0.82f, 0.86f, 0.94f, 1f);
            TMPSafe.SetOutline(title, 0f, Color.clear);
            UIFontProvider.ApplyTitleDropShadow(title);
        }
    }

    /// <summary>
    /// Guards the rewards strip against any leftover light-plate / white-ink failure.
    /// </summary>
    static void EnsureRewardsStripContrast(Transform slot)
    {
        if (slot == null) return;

        Transform card = slot.childCount > 0 ? slot.GetChild(0) : null;
        var plate = FindResultPlateImage(card) ?? slot.GetComponent<Image>();

        string spriteName = plate != null && plate.sprite != null ? plate.sprite.name : "";
        bool lightPlate = spriteName.IndexOf("card", System.StringComparison.OrdinalIgnoreCase) >= 0
            || spriteName.IndexOf("gold", System.StringComparison.OrdinalIgnoreCase) >= 0
            || spriteName.IndexOf("panel_shell", System.StringComparison.OrdinalIgnoreCase) >= 0;
        if (!lightPlate) return;

        Color ink = new Color(0.08f, 0.10f, 0.16f, 1f);
        foreach (var tmp in slot.GetComponentsInChildren<TextMeshProUGUI>(true))
        {
            if (tmp == null) continue;
            if (tmp.color.r > 0.85f && tmp.color.g > 0.85f && tmp.color.b > 0.85f)
                tmp.color = ink;
            TMPSafe.SetOutline(tmp, 0f, Color.clear);
        }
    }

    /// <summary>
    /// Vector plate recipe for result slots: Rounded32 fill at BgPanel, white@30% rim.
    /// Never applies panel_shell_* (those warp on wide 960×240 / 1040×140 cards).
    /// </summary>
    static void ApplyVectorResultPlate(Transform slot)
    {
        if (slot == null) return;

        Transform card = slot.childCount > 0 ? slot.GetChild(0) : slot;
        Sprite shape = UIArtProvider.Rounded32 ?? UIArtProvider.Rounded24;
        if (shape == null) return;

        Color hairline = new Color(1f, 1f, 1f, 0.30f);

        Transform fill = card.Find("Fill") ?? card.Find("Background") ?? card.Find("CardBg")
            ?? card.Find("__VectorFill");
        Transform stroke = card.Find("Stroke") ?? card.Find("Border");

        if (fill != null)
        {
            var fillImg = fill.GetComponent<Image>();
            if (fillImg != null)
            {
                UIArtProvider.ApplySliced(fillImg, shape);
                fillImg.color = UIDesignSystem.BgPanel;
                fillImg.preserveAspect = false;
                fillImg.enabled = true;
            }

            if (stroke != null)
            {
                var strokeImg = stroke.GetComponent<Image>();
                if (strokeImg != null)
                {
                    UIArtProvider.ApplySliced(strokeImg, shape);
                    strokeImg.color = hairline;
                    strokeImg.preserveAspect = false;
                    strokeImg.enabled = true;
                    strokeImg.raycastTarget = false;
                }
            }

            // Drop any painted shell left on the card root (slot polish used to put it there).
            var rootImg = card.GetComponent<Image>();
            if (rootImg != null && rootImg != fillImg
                && rootImg.sprite != null
                && rootImg.sprite.name.IndexOf("panel_shell", System.StringComparison.OrdinalIgnoreCase) >= 0)
            {
                rootImg.enabled = false;
            }
            return;
        }

        // RewardsStrip-style: plate on root + wash Border → convert to rim + inset fill.
        var plateImg = card.GetComponent<Image>();
        if (plateImg == null)
            plateImg = card.gameObject.AddComponent<Image>();

        UIArtProvider.ApplySliced(plateImg, shape);
        plateImg.color = hairline;
        plateImg.preserveAspect = false;
        plateImg.raycastTarget = false;
        plateImg.enabled = true;

        var inset = new GameObject("__VectorFill", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
        inset.transform.SetParent(card, false);
        inset.transform.SetSiblingIndex(0);
        var irt = inset.GetComponent<RectTransform>();
        irt.anchorMin = Vector2.zero;
        irt.anchorMax = Vector2.one;
        irt.offsetMin = new Vector2(3f, 3f);
        irt.offsetMax = new Vector2(-3f, -3f);
        var insetImg = inset.GetComponent<Image>();
        UIArtProvider.ApplySliced(insetImg, shape);
        insetImg.color = UIDesignSystem.BgPanel;
        insetImg.raycastTarget = false;

        if (stroke != null)
            stroke.gameObject.SetActive(false);
    }

    static Image FindResultPlateImage(Transform card)
    {
        if (card == null) return null;
        Transform fill = card.Find("Fill") ?? card.Find("Background") ?? card.Find("__VectorFill");
        if (fill != null)
        {
            var img = fill.GetComponent<Image>();
            if (img != null) return img;
        }
        return card.GetComponent<Image>();
    }

    static void EnsureResultMenuButtonContrast(Transform menuBtn)
    {
        if (menuBtn == null) return;
        var body = menuBtn.Find("Body") ?? menuBtn;
        var img = body.GetComponent<Image>() ?? menuBtn.GetComponent<Image>();
        Sprite shell = UIArtProvider.BtnPrimary ?? UIArtProvider.BtnGold;
        if (img != null && shell != null)
        {
            img.sprite = shell;
            img.type = Image.Type.Simple;
            img.color = Color.white;
            img.preserveAspect = false;
        }

        // Hide leftover outline chrome from the old Menu button build.
        for (int i = 0; i < menuBtn.childCount; i++)
        {
            var c = menuBtn.GetChild(i);
            if (c.name == "Inner" || c.name == "Border" || c.name == "GoldRim")
                c.gameObject.SetActive(false);
        }

        var label = menuBtn.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? menuBtn.GetComponentInChildren<TextMeshProUGUI>(true);
        if (label != null)
        {
            bool gold = shell != null && shell.name.IndexOf("gold", System.StringComparison.OrdinalIgnoreCase) >= 0;
            label.color = gold
                ? new Color(0.08f, 0.10f, 0.16f, 1f)
                : Color.white;
            if (!gold)
                TMPSafe.SetOutline(label, 0.22f, new Color(0f, 0f, 0f, 0.55f));
            label.enableWordWrapping = false;
        }
    }

    /// <summary>Populates the rewards strip data from ProfileManager.</summary>
    void PopulateRewardsStrip()
    {
        if (resultPanel == null) return;
        var pm = ProfileManager.Instance;
        if (pm == null || pm.Profile == null) return;
        var profile = pm.Profile;

        // Find any rewards strip (nested under RewardsSlot)
        var rewardsSlot = resultPanel.transform.Find("RewardsSlot");
        if (rewardsSlot == null || rewardsSlot.childCount == 0) return;
        var strip = rewardsSlot.GetChild(0);

        // Coins value
        var coinsVal = strip.Find("CoinsValue");
        if (coinsVal != null)
        {
            var tmp = coinsVal.GetComponent<TextMeshProUGUI>();
            if (tmp != null) tmp.text = $"+{pm.LastRewardCoins}";
        }

        // Coins label
        var coinsLbl = strip.Find("CoinsLabel");
        if (coinsLbl != null)
        {
            var tmp = coinsLbl.GetComponent<TextMeshProUGUI>();
            if (tmp != null) tmp.text = $"COINS   •   {profile.coins:N0} TOTAL";
        }

        // Level value
        var levelVal = strip.Find("LevelValue");
        if (levelVal != null)
        {
            var tmp = levelVal.GetComponent<TextMeshProUGUI>();
            if (tmp != null)
            {
                tmp.text = pm.LeveledUpLastMatch ? $"LEVEL {profile.level}  ▲" : $"LEVEL {profile.level}";
                tmp.color = pm.LeveledUpLastMatch ? UIDesignSystem.Gold : Color.white;
            }
        }

        // XP bar fill
        int needed = pm.XpForNextLevel();
        float frac = needed > 0 ? Mathf.Clamp01((float)profile.xp / needed) : 0f;
        var xpBg = strip.Find("XpBarBG");
        if (xpBg != null)
        {
            var xpFill = xpBg.Find("XpFill");
            if (xpFill != null)
            {
                var rt = xpFill.GetComponent<RectTransform>();
                rt.anchorMax = new Vector2(frac, 1);
            }
            var xpText = xpBg.Find("XpText");
            if (xpText != null)
            {
                var tmp = xpText.GetComponent<TextMeshProUGUI>();
                if (tmp != null) tmp.text = $"{profile.xp} / {needed} XP";
            }
        }
    }

    public void ShowOpponentLeft()
    {
        if (opponentLeftPanel != null) opponentLeftPanel.SetActive(true);
    }

    void SetPanel(GameObject target)
    {
        if (mainMenuPanel != null) mainMenuPanel.SetActive(mainMenuPanel == target);
        if (lobbyPanel != null) lobbyPanel.SetActive(lobbyPanel == target);
        if (gameHUDPanel != null) gameHUDPanel.SetActive(gameHUDPanel == target);
        if (resultPanel != null) resultPanel.SetActive(false);
        if (opponentLeftPanel != null) opponentLeftPanel.SetActive(false);
    }

    // ── Button Wiring ───────────────────────────────────────────

    void WireButtons()
    {
        if (resultPanel != null)
        {
            var rb = resultPanel.transform.Find("RematchButton")?.GetComponent<Button>();
            if (rb != null) { rb.onClick.RemoveAllListeners(); rb.onClick.AddListener(OnRematchPressed); }

            var mb = resultPanel.transform.Find("MenuButton")?.GetComponent<Button>();
            if (mb != null) { mb.onClick.RemoveAllListeners(); mb.onClick.AddListener(OnMenuPressed); }
        }
        if (opponentLeftPanel != null)
        {
            var bk = opponentLeftPanel.transform.Find("BackBtn")?.GetComponent<Button>();
            if (bk != null) { bk.onClick.RemoveAllListeners(); bk.onClick.AddListener(OnMenuPressed); }
        }
    }

    public void WirePauseButton()
    {
        // PauseButton only exists in the GameArena scene
        if (UnityEngine.SceneManagement.SceneManager.GetActiveScene().name != "GameArena") return;

        if (pauseButton == null)
        {
            var pauseButtonObject = GameObject.Find("PauseBtn") ?? GameObject.Find("PauseButton");
            if (pauseButtonObject != null)
                pauseButton = pauseButtonObject.GetComponent<Button>();
        }

        if (pauseButton == null)
        {
            Debug.LogWarning("[UIManager] PauseButton is not assigned and could not be found.");
            return;
        }

        if (wiredPauseButton != null && wiredPauseButton != pauseButton)
            wiredPauseButton.onClick.RemoveListener(OnPauseButtonPressed);

        pauseButton.onClick.RemoveListener(OnPauseButtonPressed);
        pauseButton.onClick.AddListener(OnPauseButtonPressed);
        wiredPauseButton = pauseButton;
    }

    // ── Button Callbacks ────────────────────────────────────────

    static void OnPauseButtonPressed()
    {
        var pause = PauseMenuUI.Instance;
        if (pause == null)
        {
            var pauseMenus = UnityEngine.Object.FindObjectsOfType<PauseMenuUI>(true);
            if (pauseMenus.Length > 0)
                pause = pauseMenus[0];
        }

        if (pause == null)
        {
            Debug.LogWarning("[UIManager] Pause button clicked, but no PauseMenuUI exists in the scene.");
            return;
        }

        pause.TogglePause();
    }

    public void OnPlayButtonPressed()   => NetworkManager.Instance?.ConnectAndPlay();
    public void OnRematchPressed()
    {
        if (GameMode.IsPractice) PracticeGameManager.Instance?.ReturnToMenu();
        else                     NetworkManager.Instance?.ReturnToMenu();
    }
    public void OnMenuPressed()
    {
        if (GameMode.IsPractice) PracticeGameManager.Instance?.ReturnToMenu();
        else                     NetworkManager.Instance?.ReturnToMenu();
    }

    // ── Utility ─────────────────────────────────────────────────

    Color Hex(string hex, float alpha = 1f)
    {
        ColorUtility.TryParseHtmlString(hex, out Color color);
        color.a = alpha;
        return color;
    }
}
