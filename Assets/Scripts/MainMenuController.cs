using UnityEngine;
using UnityEngine.UI;
using TMPro;
using Photon.Pun;
using Photon.Realtime;
using StickArcher.Analytics;
using StickArcher.UI;

/// <summary>
/// MainMenu presenter. Pipeline-agnostic: it binds the menu UI by node name, so it
/// works whether the UI is baked into the scene (legacy VisualOverhaul_v12) OR the
/// single-source-of-truth <c>Screen_MainMenu</c> prefab from the kit. When the scene
/// contains no baked UI (post-migration bootstrap scene), it self-instantiates the
/// prefab under its own canvas — the same pattern as LevelUpModal / DailyRewardsScreen.
///
/// Because binding is by name, the prefab kit is the only place menu visuals need to
/// be edited; see designs/specs/01_main_menu.md and Documentation/DECISIONS.md.
/// </summary>
public class MainMenuController : MonoBehaviourPunCallbacks
{
    [Header("Optional overrides (auto-found by name when unset)")]
    [Tooltip("Button that starts online matchmaking")]
    public Button playOnlineButton;

    [Tooltip("Button that starts practice vs AI")]
    public Button practiceButton;

    [Tooltip("Text that shows connection status (Connecting... / Finding opponent...)")]
    public TextMeshProUGUI statusText;

    [Tooltip("Optional character select flow shown before Online or Practice starts.")]
    public CharacterSelectUI characterSelectUI;

    [Header("Practice Difficulty")]
    [Tooltip("Legacy dropdown (Easy / Normal / Hard). Optional — difficulty is now a popup.")]
    public TMP_Dropdown difficultyDropdown;

    /// <summary>Root of the live menu UI — either this canvas (baked) or the
    /// instantiated Screen_MainMenu prefab. All name lookups resolve from here.</summary>
    Transform _uiRoot;

    void Awake()
    {
        // Build the menu in Awake so it exists before other Starts (and so a blank
        // bootstrap scene never spends a frame on a clear-color void).
        UIEventSystem.Ensure();
        // MainMenu.unity still carries match = 0.5 in its YAML; pull every scene canvas
        // onto the shared standard so the menu and the overlays scale identically.
        UIOverlay.NormalizeSceneCanvases();
        _uiRoot = ResolveOrBuildUI();
    }

    void Start()
    {
        // MainMenu.unity has historically shipped without an EventSystem — without
        // one, every menu / overlay button is dead (clicks land nowhere).
        UIEventSystem.Ensure();

        if (_uiRoot == null)
            _uiRoot = ResolveOrBuildUI();

        // Bind buttons by name (works for baked + prefab). RemoveListener before Add
        // keeps this idempotent and avoids double-firing if a ref was pre-assigned.
        playOnlineButton = playOnlineButton ?? FindButton("PlayOnlineButton") ?? FindButton("PlayButton");
        if (playOnlineButton != null)
        {
            playOnlineButton.onClick.RemoveListener(OnPlayOnlineClicked);
            playOnlineButton.onClick.AddListener(OnPlayOnlineClicked);
            RelabelPlayButton(playOnlineButton);
        }

        // VS Computer removed from the unified Play funnel — hide if still in prefab.
        practiceButton = practiceButton ?? FindButton("VsComputerButton");
        if (practiceButton != null)
        {
            practiceButton.onClick.RemoveAllListeners();
            practiceButton.gameObject.SetActive(false);
        }

        // Wire difficulty dropdown (legacy baked scenes only — unused by unified Play)
        if (difficultyDropdown != null)
        {
            difficultyDropdown.value = (int)GameMode.Difficulty;
            difficultyDropdown.onValueChanged.AddListener(OnDifficultyChanged);
            difficultyDropdown.gameObject.SetActive(false);
        }

        statusText = statusText ?? FindDeep(_uiRoot, "StatusText")?.GetComponent<TextMeshProUGUI>();
        if (statusText != null)
            statusText.text = "";

        WireGearButton();
        EnsureProfileBadge();
        EnsureFreeCoinsChip();
        EnsureLogoEmblem();
        if (_uiRoot != null)
            CLChromePolish.Apply(_uiRoot);
        PolishMainMenuCopy();

        // Offer daily rewards on launch when something is claimable (design 12).
        DailyRewardsScreen.ShowOnLaunchIfAvailable();
    }

    /// <summary>Readable subtitle + kill stray button glow leftovers on the logo.</summary>
    void PolishMainMenuCopy()
    {
        if (_uiRoot == null) return;

        var sub = FindDeep(_uiRoot, "Subtitle")?.GetComponent<TextMeshProUGUI>();
        if (sub != null)
        {
            sub.fontSize = Mathf.Max(sub.fontSize, 34f);
            sub.color = new Color(1f, 1f, 1f, 0.88f);
            sub.characterSpacing = Mathf.Max(sub.characterSpacing, 10f);
            var srt = sub.rectTransform;
            if (srt != null && srt.anchoredPosition.y < -360f)
                srt.anchoredPosition = new Vector2(srt.anchoredPosition.x, -380f);
            srt.sizeDelta = new Vector2(Mathf.Max(srt.sizeDelta.x, 1400f), Mathf.Max(srt.sizeDelta.y, 56f));
        }

        // Logo should never pick up GoldRim/AmbientShadow from button polish.
        var logo = FindDeep(_uiRoot, "LogoEmblem");
        if (logo != null)
        {
            for (int i = logo.childCount - 1; i >= 0; i--)
            {
                var c = logo.GetChild(i);
                if (c.name == "GoldRim" || c.name == "AmbientShadow" || c.name == "Shadow"
                    || c.name == "Highlight" || c.name == "Border")
                    c.gameObject.SetActive(false);
            }
        }

        PolishFreeCoinsChipLayout();
        PolishPlayButtonLayout();
        PolishMainMenuChromeCorners();

        // Version / copyright footers were baked at white@25% — nearly invisible on the
        // backdrop. Use the shared token (now 45%) so they stay quiet but legible.
        foreach (var footer in new[] { "FooterLeft", "FooterRight" })
        {
            var t = FindDeep(_uiRoot, footer)?.GetComponent<TextMeshProUGUI>();
            if (t != null) t.color = UIDesignSystem.TextVersion;
        }

        // Soften icon fringe on gear — preserveAspect + opaque white.
        var gear = FindDeep(_uiRoot, "GearButton");
        if (gear != null)
        {
            foreach (var img in gear.GetComponentsInChildren<Image>(true))
            {
                if (img.sprite == null) continue;
                if (img.gameObject.name == "Icon" || img.gameObject.name.Contains("Icon"))
                {
                    img.preserveAspect = true;
                    img.color = Color.white;
                }
            }
        }
    }

    /// <summary>
    /// Main menu chrome corners (2026-08-05): settings gear top-left; profile + FREE COINS
    /// top-right — matches designs/01_main_menu.svg.
    /// </summary>
    void PolishMainMenuChromeCorners()
    {
        if (_uiRoot == null) return;

        var gear = FindDeep(_uiRoot, "GearButton")?.GetComponent<RectTransform>();
        if (gear != null)
        {
            gear.anchorMin = gear.anchorMax = new Vector2(0f, 1f);
            gear.pivot = new Vector2(0f, 1f);
            gear.anchoredPosition = new Vector2(60f, -60f);
            gear.sizeDelta = new Vector2(96f, 96f);
        }

        var slot = FindDeep(_uiRoot, "ProfileBadgeSlot")?.GetComponent<RectTransform>();
        if (slot != null)
        {
            slot.anchorMin = slot.anchorMax = new Vector2(1f, 1f);
            slot.pivot = new Vector2(1f, 1f);
            slot.anchoredPosition = Vector2.zero;
            slot.sizeDelta = Vector2.zero;
        }

        var badge = _uiRoot.GetComponentInChildren<ProfileBadge>(true);
        if (badge != null)
            badge.PlaceTopRight();
    }

    /// <summary>Center FREE COINS label; park the chip under the top-right profile badge.</summary>
    void PolishFreeCoinsChipLayout()
    {
        var chip = FindDeep(_uiRoot, "FreeCoinsChip");
        if (chip == null) return;

        var rt = chip as RectTransform ?? chip.GetComponent<RectTransform>();
        if (rt != null)
        {
            rt.anchorMin = rt.anchorMax = new Vector2(1f, 1f);
            rt.pivot = new Vector2(1f, 1f);
            rt.anchoredPosition = new Vector2(-40f, -144f);
            rt.sizeDelta = new Vector2(268f, 64f);
        }

        var icon = chip.Find("Icon");
        if (icon != null)
        {
            var iconRT = icon.GetComponent<RectTransform>();
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0f, 0.5f);
            iconRT.pivot = new Vector2(0.5f, 0.5f);
            iconRT.anchoredPosition = new Vector2(30f, 0f);
            iconRT.sizeDelta = new Vector2(40f, 40f);
            var img = icon.GetComponent<Image>();
            if (img != null)
            {
                img.preserveAspect = true;
                img.color = Color.white;
            }
        }

        var label = chip.Find("Label")?.GetComponent<TextMeshProUGUI>();
        if (label != null)
        {
            var labelRT = label.rectTransform;
            labelRT.anchorMin = Vector2.zero;
            labelRT.anchorMax = Vector2.one;
            labelRT.offsetMin = new Vector2(56f, 2f);
            labelRT.offsetMax = new Vector2(-12f, -2f);
            label.alignment = TextAlignmentOptions.MidlineLeft;
            label.fontSize = 22f;
            label.characterSpacing = 1.5f;
            label.enableWordWrapping = false;
            label.overflowMode = TextOverflowModes.Ellipsis;
            label.margin = Vector4.zero;
            label.text = "FREE COINS";
        }
    }

    /// <summary>Hide break-the-frame play glyph; center PLAY label on the CTA.</summary>
    void PolishPlayButtonLayout()
    {
        var play = FindDeep(_uiRoot, "PlayOnlineButton");
        if (play == null) return;

        var icon = play.Find("Icon");
        if (icon != null)
            icon.gameObject.SetActive(false);

        var label = play.Find("Label")?.GetComponent<TextMeshProUGUI>();
        if (label != null)
        {
            var labelRT = label.rectTransform;
            labelRT.anchorMin = Vector2.zero;
            labelRT.anchorMax = Vector2.one;
            labelRT.offsetMin = Vector2.zero;
            labelRT.offsetMax = Vector2.zero;
            label.alignment = TextAlignmentOptions.Center;
            label.text = "PLAY";
            label.enableWordWrapping = false;
            label.margin = Vector4.zero;
        }
    }

    /// <summary>Returns the live UI root. If the scene already has baked menu UI
    /// (PlayOnlineButton present under this object), uses it. Otherwise instantiates
    /// the Screen_MainMenu prefab under a canvas.</summary>
    Transform ResolveOrBuildUI()
    {
        if (FindDeep(transform, "PlayOnlineButton") != null)
            return transform;

        // Already spawned earlier this session (Awake → Start).
        var existing = GameObject.Find("MainMenuCanvas");
        if (existing != null)
        {
            var screen = FindDeep(existing.transform, "Screen_MainMenu");
            if (screen != null) return screen;
            if (FindDeep(existing.transform, "PlayOnlineButton") != null)
                return existing.transform;
        }

        var catalog = UIPrefabCatalog.Get();
        GameObject prefab = catalog != null ? catalog.screenMainMenu : null;
        // Fallback: direct Resources load if the catalog asset is stale/unassigned.
        if (prefab == null)
            prefab = Resources.Load<GameObject>("UI/Screens/Screen_MainMenu");

        if (prefab == null)
        {
            Debug.LogError("[MainMenuController] Screen_MainMenu prefab not found. " +
                "Run Stick Archer/UI/Build Cricket League Style Prefab Kit, then play again.");
            return transform;
        }

        // Prefer parenting under an existing Canvas on this object (migrated scene);
        // otherwise create a dedicated overlay canvas at the scene root.
        Transform canvasTransform;
        var ownCanvas = GetComponent<Canvas>() ?? GetComponentInParent<Canvas>();
        if (ownCanvas != null)
        {
            canvasTransform = ownCanvas.transform;
        }
        else
        {
            canvasTransform = UIOverlay.CreateCanvas("MainMenuCanvas", UIOverlay.Layer.Screen).transform;
        }

        GameObject screenGO;
        try
        {
            screenGO = catalog != null
                ? catalog.Instantiate(prefab, canvasTransform)
                : Instantiate(prefab, canvasTransform);
            if (screenGO != null) screenGO.name = "Screen_MainMenu";
        }
        catch (System.Exception ex)
        {
            Debug.LogException(ex);
            return transform;
        }

        if (screenGO == null)
        {
            Debug.LogError("[MainMenuController] Instantiate(Screen_MainMenu) returned null.");
            return transform;
        }

        Debug.Log($"[MainMenuController] ✓ Spawned Screen_MainMenu under {canvasTransform.name}");
        return screenGO.transform;
    }

    Button FindButton(string objectName)
    {
        var t = FindDeep(_uiRoot, objectName);
        return t != null ? t.GetComponent<Button>() : null;
    }

    /// <summary>SafeArea (prefab) or Safe (baked) container under the UI root.</summary>
    Transform UiParent()
    {
        return FindDeep(_uiRoot, "SafeArea") ?? FindDeep(_uiRoot, "Safe") ?? _uiRoot;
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

    /// <summary>
    /// "FREE COINS" promo chip under the profile badge — the always-available entry
    /// point into the daily rewards screen (design 12), independent of the
    /// once-per-session launch prompt.
    /// </summary>
    void EnsureFreeCoinsChip()
    {
        if (_uiRoot != null && FindDeep(_uiRoot, "FreeCoinsChip") != null)
        {
            PolishFreeCoinsChipLayout();
            return;
        }

        var parent = UiParent();
        if (parent == null) return;

        var chip = new GameObject("FreeCoinsChip");
        var rt = chip.AddComponent<RectTransform>();
        chip.transform.SetParent(parent, false);
        rt.anchorMin = rt.anchorMax = new Vector2(1f, 1f);
        rt.pivot = new Vector2(1f, 1f);
        rt.anchoredPosition = new Vector2(-40f, -144f);
        rt.sizeDelta = new Vector2(268f, 64f);

        var bg = chip.AddComponent<Image>();
        Sprite shell = UIArtProvider.BtnGold ?? UIArtProvider.Pill128;
        if (shell != null)
        {
            bg.sprite = shell;
            bg.type = shell.name.Contains("shell") ? Image.Type.Simple : Image.Type.Sliced;
            bg.color = Color.white;
        }
        else
        {
            bg.color = new Color(1f, 0.85f, 0.2f, 0.22f);
        }
        bg.raycastTarget = true;

        var iconGO = new GameObject("Icon");
        var iconRT = iconGO.AddComponent<RectTransform>();
        iconGO.transform.SetParent(chip.transform, false);
        iconRT.anchorMin = iconRT.anchorMax = new Vector2(0f, 0.5f);
        iconRT.pivot = new Vector2(0.5f, 0.5f);
        iconRT.anchoredPosition = new Vector2(30f, 0f);
        iconRT.sizeDelta = new Vector2(40f, 40f);
        var iconImg = iconGO.AddComponent<Image>();
        iconImg.sprite = UIArtProvider.IconChestHourly;
        iconImg.preserveAspect = true;
        iconImg.raycastTarget = false;
        if (iconImg.sprite == null) iconGO.SetActive(false);

        var labelGO = new GameObject("Label");
        var labelRT = labelGO.AddComponent<RectTransform>();
        labelGO.transform.SetParent(chip.transform, false);
        labelRT.anchorMin = Vector2.zero;
        labelRT.anchorMax = Vector2.one;
        labelRT.offsetMin = new Vector2(56f, 2f);
        labelRT.offsetMax = new Vector2(-12f, -2f);
        var label = labelGO.AddComponent<TMPro.TextMeshProUGUI>();
        label.text = "FREE COINS";
        label.fontSize = 22f;
        label.color = shell != null && shell.name.Contains("shell")
            ? new Color(0.08f, 0.1f, 0.16f, 1f)
            : UIDesignSystem.Gold;
        label.alignment = TextAlignmentOptions.MidlineLeft;
        label.characterSpacing = 1.5f;
        label.enableWordWrapping = false;
        label.raycastTarget = false;
        UIFontProvider.Apply(label, UIFontProvider.Bold);

        var btn = chip.AddComponent<Button>();
        btn.targetGraphic = bg;
        btn.onClick.AddListener(() => DailyRewardsScreen.Show());
    }

    /// <summary>
    /// Ensures a ProfileBadge exists (baked by v12 editor tool under Safe; runtime fallback for old scenes).
    /// </summary>
    void EnsureProfileBadge()
    {
        if (_uiRoot == null) return;
        if (_uiRoot.GetComponentInChildren<ProfileBadge>(true) != null) return;

        // Prefer the prefab's dedicated slot; fall back to the safe-area container.
        var slot = FindDeep(_uiRoot, "ProfileBadgeSlot");
        if (slot != null)
        {
            slot.gameObject.AddComponent<ProfileBadge>();
            return;
        }

        var parent = UiParent();
        if (parent == null) return;

        var go = new GameObject("ProfileBadge");
        var rt = go.AddComponent<RectTransform>();
        go.transform.SetParent(parent, false);
        rt.anchorMin = rt.anchorMax = new Vector2(1f, 1f);
        rt.pivot = new Vector2(1f, 1f);
        rt.anchoredPosition = Vector2.zero;
        rt.sizeDelta = Vector2.zero;
        var badge = go.AddComponent<ProfileBadge>();
        badge.PlaceTopRight();
    }

    /// <summary>Applies Pack C logo emblem sprite to the scene LogoEmblem image when present.</summary>
    void EnsureLogoEmblem()
    {
        Sprite emblem = UIArtProvider.LogoEmblem;
        if (emblem == null || _uiRoot == null) return;

        var t = FindDeep(_uiRoot, "LogoEmblem");
        var img = t != null ? t.GetComponent<Image>() : null;
        if (img == null) return;
        img.sprite = emblem;
        img.color = Color.white;
        img.preserveAspect = true;
        img.raycastTarget = false;
    }

    /// <summary>Wire the top-left gear to open the runtime settings overlay (the scene
    /// has a GearButton but no authored settings panel).</summary>
    void WireGearButton()
    {
        // Gear lives under the UI root (SafeArea/Safe). It may be an Image without a
        // Button, so get-or-add the Button before wiring.
        var gearT = _uiRoot != null ? FindDeep(_uiRoot, "GearButton") : null;
        GameObject gearGO = gearT != null ? gearT.gameObject : null;
        if (gearGO == null) return;

        // Make every graphic in the gear hierarchy catch clicks (the icon image often has
        // Raycast Target off, so taps land on nothing).
        foreach (var g in gearGO.GetComponentsInChildren<Graphic>(true))
            g.raycastTarget = true;

        // Wire any existing Button(s) in the hierarchy to open settings.
        bool wired = false;
        foreach (var b in gearGO.GetComponentsInChildren<Button>(true))
        {
            b.onClick.RemoveAllListeners();
            b.onClick.AddListener(() => RuntimeSettings.Show());
            wired = true;
        }

        // None present — add one on the holder and give it a raycast graphic.
        if (!wired)
        {
            var btn = gearGO.AddComponent<Button>();
            var graphic = gearGO.GetComponent<Graphic>() ?? gearGO.GetComponentInChildren<Graphic>(true);
            if (graphic == null)
            {
                var img = gearGO.AddComponent<Image>();
                img.color = new Color(1f, 1f, 1f, 0f);
                graphic = img;
            }
            btn.targetGraphic = graphic;
            btn.onClick.AddListener(() => RuntimeSettings.Show());
        }
    }

    // ── Button Callbacks ────────────────────────────────────────

    void OnPlayOnlineClicked()
    {
        GameMode.Current = GameMode.Mode.Online;
        if (playOnlineButton != null) playOnlineButton.interactable = false;
        // MatchmakingScreen directly, not UIManager.Instance — UIManager only exists in
        // GameArena, so this was a null no-op and the lobby never opened (UI_AUDIT L-5).
        MatchmakingScreen.Begin();
        SetStatus("");
        NetworkManager.Instance?.ConnectAndPlay();
    }

    void OnDifficultyChanged(int index)
    {
        GameMode.Difficulty = (GameMode.AIDifficulty)Mathf.Clamp(index, 0, 2);
        Analytics.Log(GameEvents.DifficultyChanged, EventParams.Difficulty, GameMode.Difficulty.ToString().ToLower());
    }

    void RelabelPlayButton(Button button)
    {
        if (button == null) return;
        var label = button.transform.Find("Label")?.GetComponent<TextMeshProUGUI>()
            ?? button.GetComponentInChildren<TextMeshProUGUI>(true);
        if (label != null)
            label.text = "PLAY";

        // Main Menu PLAY is text-only — hide break-the-frame icon leftovers from older kits.
        var icon = button.transform.Find("Icon");
        if (icon != null)
            icon.gameObject.SetActive(false);
    }

    // ── Photon Callbacks ────────────────────────────────────────

    public override void OnConnectedToMaster()
    {
        SetStatus("Finding opponent...");
    }

    public override void OnJoinedRoom()
    {
        int count = PhotonNetwork.CurrentRoom.PlayerCount;
        SetStatus(count >= 2 ? "Starting game..." : "Waiting for opponent...");
    }

    public override void OnPlayerEnteredRoom(Player newPlayer)
    {
        SetStatus("Starting game...");
    }

    public override void OnDisconnected(DisconnectCause cause)
    {
        SetStatus("");
        if (playOnlineButton != null)
            playOnlineButton.interactable = true;
    }

    public override void OnJoinRandomFailed(short returnCode, string message)
    {
        SetStatus("Finding opponent...");
    }

    // ── Helpers ─────────────────────────────────────────────────

    void SetStatus(string msg)
    {
        if (statusText != null)
            statusText.text = msg;
    }
}
