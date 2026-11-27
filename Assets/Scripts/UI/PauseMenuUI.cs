using TMPro;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Pause menu presenter. Uses assigned scene references when present, otherwise
/// instantiates Screen_PauseMenu from UIPrefabCatalog.
/// </summary>
public class PauseMenuUI : MonoBehaviour
{
    public static PauseMenuUI Instance;

    [Header("Root Panels")]
    [Tooltip("The full-screen overlay (dim + modal). Toggled on/off.")]
    public GameObject pauseOverlay;

    [Tooltip("Semi-transparent dim background")]
    public Image dimBackground;

    [Header("Modal Content")]
    public CanvasGroup modalCanvasGroup;

    [Header("Buttons")]
    public Button resumeButton;
    public Button settingsButton;
    public Button quitButton;

    [Header("Status")]
    public TextMeshProUGUI statusText;

    [Header("Animation")]
    public bool animateOpen = true;
    public float openDuration = 0.25f;

    bool isPaused;
    RectTransform modalRect;
    bool buttonsWired;

    void Awake()
    {
        Instance = this;
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();

        if (pauseOverlay != null)
            pauseOverlay.SetActive(false);
    }

    void Start()
    {
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();
    }

    void OnDestroy()
    {
        UnwireButtons();
    }

    void Update()
    {
        if (isPaused && Input.GetKeyDown(KeyCode.Escape))
            OnResume();
    }

    /// <summary>Toggle pause on/off.</summary>
    public void TogglePause()
    {
        if (isPaused)
            OnResume();
        else
            Show();
    }

    /// <summary>Open the pause menu.</summary>
    public void Show()
    {
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();

        isPaused = true;
        Time.timeScale = 0f;

        if (pauseOverlay != null)
        {
            pauseOverlay.transform.SetAsLastSibling();
            // Activate first: the contrast pass touches TMP material properties, which are
            // only safe once TMP's Awake has run on a live GameObject.
            pauseOverlay.SetActive(true);
            EnsureModalChrome();
            ApplyQuitOnlyLayout();
            FixPauseButtonContrast(pauseOverlay.transform);
        }
        else
        {
            Debug.LogWarning("[PauseMenuUI] Pause overlay is missing. Run Stick Archer/UI/Build Cricket League Style Prefab Kit.");
        }

        UpdateStatusText();

        if (animateOpen)
            StartCoroutine(AnimateOpen());
    }

    bool chromeApplied;

    /// <summary>
    /// Brings the pause card up to the same chrome as every other modal.
    ///
    /// EnsureOverlayFromCatalog returns early when the scene already carries a pause
    /// overlay, and it was the ONLY caller of CLChromePolish.Apply here — so on the real
    /// GameArena path the card shipped as a flat untextured slab while Settings, Results and
    /// the Level-Up modal all wore the painted gold-rimmed shell. Verified side by side in
    /// Play mode. Runs once per overlay; Show() may be called many times.
    /// </summary>
    void EnsureModalChrome()
    {
        if (chromeApplied || pauseOverlay == null) return;
        chromeApplied = true;

        CLChromePolish.Apply(pauseOverlay.transform);

        Transform card = FindDeep(pauseOverlay.transform, "Modal")
            ?? FindDeep(pauseOverlay.transform, "Card");
        if (card == null) return;

        // Painted plate, matching Settings / Results.
        var cardImg = card.GetComponent<Image>();
        if (cardImg != null && UIArtProvider.PanelModalShell != null)
        {
            cardImg.sprite = UIArtProvider.PanelModalShell;
            cardImg.type = Image.Type.Sliced;
            cardImg.color = Color.white;

            // The painted shell draws its own frame inset from the edge, so the kit's flat
            // top-accent bar floats outside it (that lone gold line above the card).
            var accent = card.Find("TopAccent") ?? card.Find("Accent");
            if (accent != null) accent.gameObject.SetActive(false);
        }

        // NOTE: deliberately NOT resizing the card. Shrinking it to fit the single QUIT
        // button left the pause glyph straddling the top rim and pushed the status line
        // outside the frame entirely — the children are positioned against the authored
        // height. Tightening this belongs in the prefab, with the children, not here.
        EnsureCloseButton(card);
    }

    /// <summary>
    /// A visible way out. The overlay's dim eats raycasts so the HUD pause button beneath it
    /// can't be tapped again, which left "Tap outside to continue" buried in the footer text
    /// as the only affordance — the clearest not-a-shipping-game moment in the app.
    /// </summary>
    void EnsureCloseButton(Transform card)
    {
        if (card == null || card.Find("CloseBtn") != null) return;

        var go = new GameObject("CloseBtn", typeof(RectTransform));
        go.transform.SetParent(card, false);
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(1f, 1f);
        rt.pivot = new Vector2(1f, 1f);
        rt.anchoredPosition = new Vector2(-28f, -28f);
        rt.sizeDelta = new Vector2(72f, 72f);

        var img = go.AddComponent<Image>();
        img.sprite = UIArtProvider.Circle128;
        img.type = Image.Type.Simple;
        img.color = new Color(1f, 1f, 1f, 0.10f);
        img.raycastTarget = true;

        var iconGO = new GameObject("Icon", typeof(RectTransform));
        iconGO.transform.SetParent(go.transform, false);
        var irt = iconGO.GetComponent<RectTransform>();
        irt.anchorMin = irt.anchorMax = irt.pivot = new Vector2(0.5f, 0.5f);
        irt.anchoredPosition = Vector2.zero;
        irt.sizeDelta = new Vector2(34f, 34f);
        var iconImg = iconGO.AddComponent<Image>();
        iconImg.sprite = UIArtProvider.IconClose;
        iconImg.color = Color.white;
        iconImg.preserveAspect = true;
        iconImg.raycastTarget = false;
        if (iconImg.sprite == null) iconGO.SetActive(false);

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = img;
        btn.onClick.AddListener(OnResume);
    }

    /// <summary>
    /// The arena pause menu is quit-only: RESUME and SETTINGS are hidden, and QUIT moves into
    /// the middle slot so the card isn't left with two gaps.
    ///
    /// Resuming then needs its own affordance. The overlay's dim covers the whole screen and
    /// eats raycasts, so the HUD pause button underneath can no longer be tapped to toggle back
    /// out — without this the player would be stuck with quit as the only exit. Tapping the dim
    /// (anywhere outside the card) resumes, which is the usual mobile modal gesture; Escape /
    /// Android back still resumes too.
    /// </summary>
    void ApplyQuitOnlyLayout()
    {
        Vector2? middleSlot = null;
        if (settingsButton != null)
        {
            var srt = settingsButton.GetComponent<RectTransform>();
            if (srt != null) middleSlot = srt.anchoredPosition;
            settingsButton.gameObject.SetActive(false);
        }

        if (resumeButton != null)
            resumeButton.gameObject.SetActive(false);

        if (quitButton != null && middleSlot.HasValue)
        {
            var qrt = quitButton.GetComponent<RectTransform>();
            if (qrt != null) qrt.anchoredPosition = middleSlot.Value;
        }

        WireDimToResume();
    }

    /// <summary>Makes the dim backdrop a tap-to-resume target.</summary>
    void WireDimToResume()
    {
        if (dimBackground == null && pauseOverlay != null)
            dimBackground = pauseOverlay.GetComponent<Image>();
        if (dimBackground == null) return;

        dimBackground.raycastTarget = true;

        var dimBtn = dimBackground.GetComponent<Button>();
        if (dimBtn == null) dimBtn = dimBackground.gameObject.AddComponent<Button>();
        dimBtn.transition = Selectable.Transition.None;
        dimBtn.onClick.RemoveListener(OnResume);
        dimBtn.onClick.AddListener(OnResume);
    }

    void OnResume()
    {
        isPaused = false;
        Time.timeScale = 1f;

        if (pauseOverlay != null)
            pauseOverlay.SetActive(false);
    }

    void OnSettings()
    {
        // Prefer the Cricket League kit screen — the scene SettingsPanel still has
        // legacy row layouts that clip labels and overlap slider handles.
        RuntimeSettings.Show();
    }

    void OnQuit()
    {
        isPaused = false;
        Time.timeScale = 1f;

        if (pauseOverlay != null)
            pauseOverlay.SetActive(false);

        if (GameMode.IsPractice)
            PracticeGameManager.Instance?.ReturnToMenu();
        else
            NetworkManager.Instance?.ReturnToMenu();
    }

    void UpdateStatusText()
    {
        if (statusText == null) return;

        var ui = UIManager.Instance;
        string p1 = ui?.player1ScoreText?.text ?? "0";
        string p2 = ui?.player2ScoreText?.text ?? "0";

        // Round comes from UIManager so the pause footer and the HUD badge can never disagree.
        int round = ui != null ? ui.CurrentRound : 1;
        // Was one hyphen-separated run — "Round 1 / 5 - Score 0 - 0 - Tap outside to continue"
        // parses ambiguously with five hyphens. Middots separate the facts; the close button
        // (EnsureCloseButton) now carries the exit affordance, so drop it from the copy.
        statusText.text = $"ROUND {round} / {UIManager.ScoreToWin}   ·   SCORE {p1} — {p2}";
    }

    System.Collections.IEnumerator AnimateOpen()
    {
        if (modalCanvasGroup == null || modalRect == null) yield break;

        modalCanvasGroup.alpha = 0f;
        modalRect.localScale = Vector3.one * 0.85f;

        float elapsed = 0f;
        while (elapsed < openDuration)
        {
            elapsed += Time.unscaledDeltaTime;
            float t = Mathf.Clamp01(elapsed / openDuration);
            float ease = 1f - Mathf.Pow(1f - t, 3f);

            modalCanvasGroup.alpha = ease;
            modalRect.localScale = Vector3.Lerp(Vector3.one * 0.85f, Vector3.one, ease);
            yield return null;
        }

        modalCanvasGroup.alpha = 1f;
        modalRect.localScale = Vector3.one;
    }

    void EnsureOverlayFromCatalog()
    {
        if (pauseOverlay != null) return;

        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenPauseMenu == null)
            return;

        pauseOverlay = catalog.Instantiate(catalog.screenPauseMenu, GetOverlayParent());
        if (pauseOverlay != null)
        {
            CLChromePolish.Apply(pauseOverlay.transform);
            FixPauseButtonContrast(pauseOverlay.transform);
            pauseOverlay.SetActive(false);
        }
    }

    /// <summary>
    /// Pause CTAs shipped as white enamel + white TMP after shell polish — force shells
    /// and ink so RESUME / SETTINGS / QUIT stay readable.
    /// </summary>
    static void FixPauseButtonContrast(Transform root)
    {
        if (root == null) return;
        FixOnePauseBtn(FindDeep(root, "ResumeBtn"), UIArtProvider.BtnPrimary,
            new Color(0.18f, 0.42f, 0.95f, 1f), Color.white);
        FixOnePauseBtn(FindDeep(root, "SettingsBtn"), UIArtProvider.BtnGold,
            new Color(1f, 0.85f, 0.2f, 1f), new Color(0.08f, 0.10f, 0.16f, 1f));
        FixOnePauseBtn(FindDeep(root, "QuitBtn"), UIArtProvider.BtnDanger,
            new Color(0.85f, 0.22f, 0.28f, 1f), Color.white);
    }

    static void FixOnePauseBtn(Transform btn, Sprite shell, Color fallbackTint, Color labelColor)
    {
        if (btn == null) return;
        var body = btn.Find("Body") ?? btn;
        var img = body.GetComponent<Image>() ?? btn.GetComponent<Image>();
        if (img != null)
        {
            if (shell != null)
            {
                img.sprite = shell;
                img.type = Image.Type.Simple;
                img.color = Color.white;
            }
            else
            {
                UIArtProvider.ApplySliced(img, UIArtProvider.Pill128);
                img.color = fallbackTint;
            }
            img.raycastTarget = true;
        }

        // Hide leftover white outline chrome from the old outline-button build.
        for (int i = 0; i < btn.childCount; i++)
        {
            var c = btn.GetChild(i);
            if (c.name == "Border" || c.name == "GoldRim" || c.name == "Highlight"
                || c.name == "Inner")
                c.gameObject.SetActive(false);
        }

        var label = btn.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? btn.GetComponentInChildren<TextMeshProUGUI>(true);
        if (label != null)
        {
            label.color = labelColor;
            if (labelColor.grayscale > 0.8f)
                TMPSafe.SetOutline(label, 0.22f, new Color(0f, 0f, 0f, 0.55f));
            else
                TMPSafe.SetOutline(label, 0f, Color.clear);
            label.enableWordWrapping = false;
        }
    }

    Transform GetOverlayParent()
    {
        Canvas canvas = GetComponent<Canvas>() ?? GetComponentInParent<Canvas>(true);
        if (canvas != null)
            return canvas.transform;

        canvas = UIOverlay.CreateCanvas("RuntimePauseMenuCanvas", UIOverlay.Layer.PauseMenu);
        canvas.transform.SetParent(transform, false);
        return canvas.transform;
    }

    void ResolveReferences()
    {
        if (pauseOverlay == null)
        {
            Transform found = FindDeep(transform, "Screen_PauseMenu")
                ?? FindDeep(transform, "PauseOverlay");
            if (found != null)
                pauseOverlay = found.gameObject;
        }

        if (pauseOverlay == null) return;

        if (dimBackground == null)
            dimBackground = FindDeep(pauseOverlay.transform, "Dim")?.GetComponent<Image>();

        if (modalCanvasGroup == null)
            modalCanvasGroup = FindDeep(pauseOverlay.transform, "Modal")?.GetComponent<CanvasGroup>();

        if (resumeButton == null)
            resumeButton = FindDeep(pauseOverlay.transform, "ResumeBtn")?.GetComponent<Button>()
                ?? FindDeep(pauseOverlay.transform, "ResumeButton")?.GetComponent<Button>();

        if (settingsButton == null)
            settingsButton = FindDeep(pauseOverlay.transform, "SettingsBtn")?.GetComponent<Button>()
                ?? FindDeep(pauseOverlay.transform, "SettingsButton")?.GetComponent<Button>();

        if (quitButton == null)
            quitButton = FindDeep(pauseOverlay.transform, "QuitBtn")?.GetComponent<Button>()
                ?? FindDeep(pauseOverlay.transform, "QuitButton")?.GetComponent<Button>();

        if (statusText == null)
            statusText = FindDeep(pauseOverlay.transform, "StatusText")?.GetComponent<TextMeshProUGUI>();

        if (modalCanvasGroup != null)
            modalRect = modalCanvasGroup.GetComponent<RectTransform>();
    }

    void WireButtons()
    {
        UnwireButtons();

        if (resumeButton != null)
            resumeButton.onClick.AddListener(OnResume);
        if (settingsButton != null)
            settingsButton.onClick.AddListener(OnSettings);
        if (quitButton != null)
            quitButton.onClick.AddListener(OnQuit);

        buttonsWired = true;
    }

    void UnwireButtons()
    {
        if (!buttonsWired) return;

        if (resumeButton != null)
            resumeButton.onClick.RemoveListener(OnResume);
        if (settingsButton != null)
            settingsButton.onClick.RemoveListener(OnSettings);
        if (quitButton != null)
            quitButton.onClick.RemoveListener(OnQuit);

        buttonsWired = false;
    }

    SettingsPanel FindBestSettingsPanel()
    {
        SettingsPanel[] panels = FindObjectsOfType<SettingsPanel>(true);
        if (panels == null || panels.Length == 0)
            return null;

        Canvas ownCanvas = GetComponent<Canvas>() ?? GetComponentInParent<Canvas>(true);
        SettingsPanel fallback = null;

        foreach (SettingsPanel settings in panels)
        {
            if (settings == null)
                continue;

            if (fallback == null)
                fallback = settings;

            Canvas settingsCanvas = settings.GetComponent<Canvas>()
                ?? settings.GetComponentInParent<Canvas>(true);
            if (ownCanvas != null && settingsCanvas == ownCanvas)
                return settings;
        }

        return fallback ?? panels[0];
    }

    static Transform FindDeep(Transform root, string objectName)
    {
        if (root == null) return null;
        if (root.name == objectName) return root;
        for (int i = 0; i < root.childCount; i++)
        {
            Transform found = FindDeep(root.GetChild(i), objectName);
            if (found != null) return found;
        }
        return null;
    }
}
