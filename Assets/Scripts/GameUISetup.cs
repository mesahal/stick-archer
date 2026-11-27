using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

/// <summary>
/// Binds the prefab-built gameplay HUD to UIManager and creates transient overlay
/// effects that do not need authored layout: round transitions and headshot feedback.
/// Also repairs legacy GameArena HUD layouts that predate the Cricket League kit
/// (nested panels, ghost boxes, misplaced pause).
/// </summary>
public class GameUISetup : MonoBehaviour
{
    [Header("Overlay Effects")]
    public bool createRoundDisplay = true;
    public bool createHeadshotFeedback = true;

    Canvas canvas;

    void Awake()
    {
        canvas = GetComponent<Canvas>();
        if (canvas == null)
            canvas = GetComponentInParent<Canvas>();
    }

    void Start()
    {
        if (canvas == null) return;

        // GameArena.unity still carries match = 0.5 in its YAML; pull every scene canvas
        // onto the shared standard so the HUD scales like the menus and overlays.
        UIOverlay.NormalizeSceneCanvases();

        EnsurePrefabHud();
        NormalizeHudChrome();
        BindPrefabHudReferences();
        BuildChargeMeterBinding();
        EnsureFireButton();

        Transform hudRoot = FindHudRoot();
        if (hudRoot != null)
            CLChromePolish.Apply(hudRoot);

        if (createRoundDisplay) SetupRoundDisplay();
        if (createHeadshotFeedback) SetupHeadshotFeedback();

#if UNITY_EDITOR
        if (GetComponent<DebugUIHarness>() == null)
            gameObject.AddComponent<DebugUIHarness>();
#endif
    }

    void EnsurePrefabHud()
    {
        var catalog = UIPrefabCatalog.Get();
        Transform hudRoot = FindHudRoot();

        if (hudRoot == null && catalog != null && catalog.screenGameHUD != null)
        {
            var screen = catalog.Instantiate(catalog.screenGameHUD, canvas.transform);
            hudRoot = screen != null ? screen.transform : null;
        }

        if (hudRoot == null || catalog == null) return;

        EnsurePlayerPanel(hudRoot, "P1Hud", "YOU", catalog);
        EnsurePlayerPanel(hudRoot, "P2Hud", "RIVAL", catalog);
        EnsureChargeMeter(hudRoot, catalog);
    }

    void EnsurePlayerPanel(Transform hudRoot, string slotName, string label, UIPrefabCatalog catalog)
    {
        var slot = FindDeep(hudRoot, slotName);
        if (slot == null || catalog.hudPlayerPanel == null) return;

        // Kit layout uses ScoreCircle + HealthBar. Legacy GameArena uses Name + HealthTrack
        // + ScoreBadge — without replacement, Ensure used to nest a second panel and create
        // ghost translucent boxes plus overlapping "Player 1" / "YOU" labels.
        bool kitLayout = FindDeep(slot, "ScoreCircle") != null && FindDeep(slot, "HealthBar") != null;
        if (!kitLayout)
        {
            ClearChildren(slot);
            var slotImg = slot.GetComponent<Image>();
            if (slotImg != null)
                slotImg.enabled = false;

            var panel = catalog.Instantiate(catalog.hudPlayerPanel, slot);
            if (panel != null)
                CenterInParent(panel.GetComponent<RectTransform>());
        }

        PolishPlayerPanelChrome(slot, slotName == "P2Hud");

        // Assign Wave F HUD portraits when present; hide empty translucent slots.
        var avatar = FindDeep(slot, "AvatarSlot");
        if (avatar != null)
        {
            var avImg = avatar.GetComponent<Image>();
            if (avImg == null) avImg = avatar.gameObject.AddComponent<Image>();
            Sprite portrait = slotName == "P1Hud" ? UIArtProvider.AvatarP1 : UIArtProvider.AvatarP2;
            if (portrait != null)
            {
                avImg.sprite = portrait;
                avImg.color = Color.white;
                avImg.preserveAspect = true;
                avatar.gameObject.SetActive(true);
            }
            else if (avImg.sprite == null || avImg.color.a < 0.5f)
            {
                avatar.gameObject.SetActive(false);
            }
        }

        var nameText = FindDeep(slot, "PlayerName")?.GetComponent<TextMeshProUGUI>()
            ?? FindDeep(slot, "Name")?.GetComponent<TextMeshProUGUI>();
        if (nameText != null)
        {
            nameText.text = label;
            nameText.enableWordWrapping = false;
            nameText.overflowMode = TextOverflowModes.Overflow;
        }
    }

    static void PolishPlayerPanelChrome(Transform slot, bool mirrorForP2 = false)
    {
        // Panel root may be the kit instance under the slot.
        var panel = FindDeep(slot, "HUD_PlayerPanel") ?? slot;
        var panelImg = panel.GetComponent<Image>();
        if (panelImg != null && UIArtProvider.HudPlayerShell != null)
        {
            panelImg.sprite = UIArtProvider.HudPlayerShell;
            panelImg.type = Image.Type.Sliced;
            panelImg.color = Color.white;
            panelImg.raycastTarget = false;
        }

        var scoreCircle = FindDeep(slot, "ScoreCircle");
        if (scoreCircle != null)
        {
            var scRt = scoreCircle.GetComponent<RectTransform>();
            if (scRt != null)
            {
                // P1: score on outer-left; P2: score on outer-right.
                float x = mirrorForP2 ? 210f : -210f;
                scRt.anchoredPosition = new Vector2(x, 0f);
            }
            if (UIArtProvider.HudScoreShell != null)
            {
                var scImg = scoreCircle.GetComponent<Image>();
                if (scImg != null)
                {
                    scImg.sprite = UIArtProvider.HudScoreShell;
                    scImg.type = Image.Type.Simple;
                    scImg.color = Color.white;
                    scImg.raycastTarget = false;
                }
            }
        }

        var avatar = FindDeep(slot, "AvatarSlot");
        if (avatar != null)
        {
            var avRt = avatar.GetComponent<RectTransform>();
            if (avRt != null)
            {
                // Inside the shell — not hanging off the gold rim.
                float x = mirrorForP2 ? -195f : 195f;
                avRt.anchoredPosition = new Vector2(x, 0f);
                avRt.sizeDelta = new Vector2(64f, 64f);
            }
        }

        var healthBar = FindDeep(slot, "HealthBar") ?? FindDeep(slot, "HealthTrack");
        if (healthBar != null)
        {
            var hbRt = healthBar.GetComponent<RectTransform>();
            if (hbRt != null)
            {
                hbRt.anchoredPosition = new Vector2(mirrorForP2 ? -16f : 16f, -6f);
                hbRt.sizeDelta = new Vector2(280f, 20f);
            }

            var fillImg = FindDeep(healthBar, "Fill")?.GetComponent<Image>();
            if (fillImg != null)
            {
                if (UIArtProvider.HpFull != null)
                    fillImg.sprite = UIArtProvider.HpFull;
                // UIManager drives fill via anchorMax — must stay Simple, not Filled.
                fillImg.type = Image.Type.Simple;
                fillImg.color = Color.white;
                fillImg.raycastTarget = false;
            }

            // Mirror P2 so depleting health shrinks toward the outer score medal.
            // Un-flip the text overlay so "100 / 100" stays readable.
            var hbScale = healthBar.localScale;
            hbScale.x = mirrorForP2 ? -1f : 1f;
            healthBar.localScale = hbScale;
            var hpText = FindDeep(healthBar, "HealthText");
            if (hpText != null)
            {
                var ts = hpText.localScale;
                ts.x = mirrorForP2 ? -1f : 1f;
                hpText.localScale = ts;
            }
        }

        var name = FindDeep(slot, "PlayerName") ?? FindDeep(slot, "Name");
        if (name != null)
        {
            var nRt = name.GetComponent<RectTransform>();
            if (nRt != null)
            {
                nRt.anchoredPosition = new Vector2(mirrorForP2 ? -16f : 16f, 24f);
                nRt.sizeDelta = new Vector2(260f, 30f);
                var tmp = name.GetComponent<TextMeshProUGUI>();
                if (tmp != null)
                {
                    tmp.alignment = mirrorForP2
                        ? TextAlignmentOptions.Right
                        : TextAlignmentOptions.Left;
                    // Caption token (22) rather than a private 20-24 clamp (UI_AUDIT H-3).
                    tmp.fontSize = UIDesignSystem.FontCaption;
                }
            }
        }
    }

    void EnsureChargeMeter(Transform hudRoot, UIPrefabCatalog catalog)
    {
        var chargeSlot = FindDeep(hudRoot, "ChargeMeter");
        if (chargeSlot == null) return;

        bool hasFill = FindDeep(chargeSlot, "Fill") != null;
        bool hasSlider = chargeSlot.GetComponent<Slider>() != null
            || chargeSlot.GetComponentInChildren<Slider>(true) != null;

        // Rebuild when nested kit meter was previously parented under a legacy slot,
        // or when the authored meter is missing a fill graphic.
        bool nestedKit = FindDeep(chargeSlot, "HUD_ChargeMeter") != null
            || (FindDeep(chargeSlot, "ChargeMeter") != null
                && FindDeep(chargeSlot, "ChargeMeter") != chargeSlot);

        if (nestedKit || !hasFill || !hasSlider)
        {
            if (catalog == null || catalog.hudChargeMeter == null) return;

            ClearChildren(chargeSlot);
            var oldSlider = chargeSlot.GetComponent<Slider>();
            if (oldSlider != null)
                Destroy(oldSlider);

            var meter = catalog.Instantiate(catalog.hudChargeMeter, chargeSlot);
            if (meter != null)
            {
                meter.name = "HUD_ChargeMeter";
                StretchFill(meter.GetComponent<RectTransform>());
            }
        }

        PolishChargeMeter(chargeSlot);
    }

    // hud_shell_charge is painted with its trough at 528x28, y -6 inside a 720x194 plate, and
    // the CHARGE / MAX / RELEASE labels are placed against those same numbers. Everything is
    // scaled from the shell's actual width instead of hardcoded, so resizing the meter (720 ->
    // 520 when it moved to the corner) cannot slide the fill off the painted trough.
    const float ChargeShellNativeWidth = 720f;
    /// <summary>Inset of the two bottom-corner HUD widgets (charge meter, fire button).</summary>
    const float HudCornerInset = 28f;
    static float ChargeShellScale  => UIDesignSystem.ChargeMeterSize.x / ChargeShellNativeWidth;
    static float ChargeWellWidth   => 528f * ChargeShellScale;
    static float ChargeWellHeight  => 28f  * ChargeShellScale;
    static float ChargeWellY       => -6f  * ChargeShellScale;

    /// <summary>
    /// Boxes inside the meter scale freely, point sizes do not: a straight 0.72x scale put
    /// CHARGE at 13 and MAX!/RELEASE at 10, which is unreadable at phone size.
    /// </summary>
    static float ChargeFont(float nativeSize) => Mathf.Max(13f, nativeSize * ChargeShellScale);

    static void PolishChargeMeter(Transform chargeSlot)
    {
        if (chargeSlot == null) return;

        // Prefer the nested kit meter (has Slider) over an empty outer slot.
        Transform meter = chargeSlot;
        var slider = chargeSlot.GetComponent<Slider>()
            ?? chargeSlot.GetComponentInChildren<Slider>(true);
        if (slider != null)
            meter = slider.transform;

        // hud_shell_charge.png is 512×138 (aspect ≈ 3.71). Drawing it at 720×72 crushed the
        // gold rim, recessed well and tick marks into a flat grey pill (see Play-mode HUD).
        Vector2 shellSize = UIDesignSystem.ChargeMeterSize;
        float k = ChargeShellScale;
        float wellWidth = ChargeWellWidth;
        float wellHeight = ChargeWellHeight;
        float wellY = ChargeWellY; // slightly below centre, above the shell's tick rail

        // Placement belongs to the outer slot, not the kit meter: baked GameArena still carries
        // an 800x80 bottom-centre slot from the pre-kit HUD, and corner-anchoring only the nested
        // meter would park it in that slot's corner — still centre screen. Slot moves, meter fills.
        var slotRt = chargeSlot.GetComponent<RectTransform>();
        if (slotRt != null)
        {
            slotRt.anchorMin = slotRt.anchorMax = new Vector2(1f, 0f);
            slotRt.pivot = new Vector2(1f, 0f);
            slotRt.anchoredPosition = new Vector2(-HudCornerInset, HudCornerInset);
            slotRt.sizeDelta = shellSize;
        }

        var rootRt = meter.GetComponent<RectTransform>();
        if (rootRt != null && meter != chargeSlot)
            StretchFill(rootRt);

        var rootImg = meter.GetComponent<Image>();
        if (rootImg == null)
        {
            rootImg = meter.gameObject.AddComponent<Image>();
            rootImg.raycastTarget = false;
        }
        if (rootImg != null)
        {
            Sprite shell = UIArtProvider.ChargeMeter;
            if (shell != null)
            {
                rootImg.sprite = shell;
                rootImg.type = Image.Type.Sliced;
                rootImg.color = Color.white;
                rootImg.pixelsPerUnitMultiplier = 1f;
            }
            else
            {
                UIArtProvider.ApplySliced(rootImg, UIArtProvider.PillBar);
                rootImg.color = new Color(0.12f, 0.13f, 0.21f, 0.96f);
            }
            rootImg.enabled = true;
            rootImg.raycastTarget = false;
        }

        // Shell already paints a recessed well — hide the old opaque track so it doesn't
        // cover the chrome ticks / texture.
        var track = FindDeep(meter, "Background");
        if (track != null)
        {
            var trackRt = track.GetComponent<RectTransform>();
            if (trackRt != null)
            {
                trackRt.anchorMin = trackRt.anchorMax = new Vector2(0.5f, 0.5f);
                trackRt.pivot = new Vector2(0.5f, 0.5f);
                trackRt.anchoredPosition = new Vector2(0f, wellY);
                trackRt.sizeDelta = new Vector2(wellWidth, wellHeight);
            }
            var trackImg = track.GetComponent<Image>();
            if (trackImg != null)
            {
                trackImg.enabled = false;
                trackImg.raycastTarget = false;
            }
        }

        var fillArea = FindDeep(meter, "Fill Area");
        if (fillArea != null)
        {
            var faRt = fillArea.GetComponent<RectTransform>();
            if (faRt != null)
            {
                faRt.anchorMin = faRt.anchorMax = new Vector2(0.5f, 0.5f);
                faRt.pivot = new Vector2(0.5f, 0.5f);
                faRt.anchoredPosition = new Vector2(0f, wellY);
                faRt.sizeDelta = new Vector2(wellWidth, wellHeight);
            }
        }

        var fill = FindDeep(meter, "Fill")?.GetComponent<Image>();
        if (fill != null)
        {
            // Neutral white shape — ChargeMeterUI tints green → gold → red. Never hp_full
            // (sprite × tint turned max charge olive). See designs/UI_AUDIT.md H-1.
            if (UIArtProvider.PillBar != null)
                fill.sprite = UIArtProvider.PillBar;
            fill.type = Image.Type.Filled;
            fill.fillMethod = Image.FillMethod.Horizontal;
            fill.fillOrigin = (int)Image.OriginHorizontal.Left;
            fill.color = Color.white;
            fill.raycastTarget = false;
        }

        // "CHARGE" sits in the shell's top chrome band (not a dim secondary caption).
        var label = FindDeep(meter, "ChargeLabel")?.GetComponent<TextMeshProUGUI>()
            ?? FindDeep(meter, "Label")?.GetComponent<TextMeshProUGUI>();
        if (label != null)
        {
            var lrt = label.rectTransform;
            if (lrt != null)
            {
                lrt.anchorMin = lrt.anchorMax = new Vector2(0.5f, 0.5f);
                lrt.pivot = new Vector2(0.5f, 0.5f);
                lrt.anchoredPosition = new Vector2(0f, 68f * k);
                lrt.sizeDelta = new Vector2(280f * k, 28f * k);
                lrt.localScale = Vector3.one;
            }
            label.text = "CHARGE";
            label.alignment = TextAlignmentOptions.Center;
            label.fontSize = ChargeFont(18f);
            label.color = Color.white;
            label.characterSpacing = 8f;
            label.enableWordWrapping = false;
            label.raycastTarget = false;
            if (UIFontProvider.Bold != null)
                UIFontProvider.Apply(label, UIFontProvider.Bold);
        }

        EnsureChargeTipMarker(meter, wellWidth, wellHeight, wellY);
    }

    static void EnsureChargeTipMarker(Transform meter, float wellWidth, float wellHeight, float wellY)
    {
        if (meter == null) return;

        Transform tip = FindDeep(meter, "TipMarker");
        if (tip == null)
        {
            var go = new GameObject("TipMarker", typeof(RectTransform), typeof(CanvasRenderer));
            tip = go.transform;
            tip.SetParent(meter, false);
            var tmp = go.AddComponent<TextMeshProUGUI>();
            tmp.text = "▼";
            tmp.alignment = TextAlignmentOptions.Center;
            tmp.fontSize = ChargeFont(16f);
            tmp.color = Color.white;
            tmp.raycastTarget = false;
            if (UIFontProvider.Bold != null)
                UIFontProvider.Apply(tmp, UIFontProvider.Bold);
        }

        var tipRt = tip.GetComponent<RectTransform>();
        if (tipRt != null)
        {
            tipRt.anchorMin = tipRt.anchorMax = new Vector2(0.5f, 0.5f);
            tipRt.pivot = new Vector2(0.5f, 1f);
            tipRt.sizeDelta = new Vector2(24f, 20f) * ChargeShellScale;
            // Resting position; ChargeMeterUI.SetCharge repositions along the well.
            tipRt.anchoredPosition = new Vector2(-wellWidth * 0.5f, wellY + wellHeight * 0.5f + 2f);
        }

        tip.gameObject.SetActive(false);
    }

    void NormalizeHudChrome()
    {
        Transform hudRoot = FindHudRoot();
        if (hudRoot == null) return;

        // Inset whole HUD for notches / rounded corners.
        if (hudRoot.GetComponent<SafeAreaFitter>() == null
            && FindDeep(hudRoot, "SafeArea") == null)
            hudRoot.gameObject.AddComponent<SafeAreaFitter>();

        // Pause: top-right (scene had mid-right).
        var pause = FindDeep(hudRoot, "PauseBtn") ?? FindDeep(hudRoot, "PauseButton");
        if (pause != null)
        {
            var rt = pause.GetComponent<RectTransform>();
            if (rt != null)
            {
                rt.anchorMin = rt.anchorMax = new Vector2(1f, 1f);
                rt.pivot = new Vector2(1f, 1f);
                rt.anchoredPosition = new Vector2(-20f, -20f);
                rt.sizeDelta = new Vector2(88f, 88f);
            }
        }

        // Round pill: compact top-center, under safe inset.
        var round = FindDeep(hudRoot, "RoundBadge");
        if (round != null)
        {
            var rt = round.GetComponent<RectTransform>();
            if (rt != null)
            {
                rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 1f);
                rt.pivot = new Vector2(0.5f, 1f);
                rt.anchoredPosition = new Vector2(0f, -16f);
                rt.sizeDelta = new Vector2(168f, 52f);
            }

            var img = round.GetComponent<Image>();
            if (img != null)
            {
                UIArtProvider.ApplySliced(img, UIArtProvider.Pill128);
                img.color = new Color(0.06f, 0.08f, 0.13f, 0.94f);
                img.raycastTarget = false;
            }
        }

        // Wind badge removed from the HUD (2026-08-05, owner direction). Baked scenes and
        // stale Screen_GameHUD prefabs still carry the node, so hide it here rather than
        // relying on a kit rebuild. WindSystem keeps applying wind to arrows.
        var wind = FindDeep(hudRoot, "WindBadge")
            ?? FindDeep(hudRoot, "HUD_WindBadge")
            ?? FindDeep(hudRoot, "WindIndicator");
        if (wind != null)
            wind.gameObject.SetActive(false);
    }

    void BindPrefabHudReferences()
    {
        UIManager ui = GetComponent<UIManager>() ?? GetComponentInParent<UIManager>();
        if (ui == null)
        {
            var managers = FindObjectsOfType<UIManager>(true);
            if (managers.Length > 0)
                ui = managers[0];
        }
        if (ui == null) return;

        Transform hudRoot = FindHudRoot();
        if (hudRoot == null) return;

        if (ui.gameHUDPanel == null)
            ui.gameHUDPanel = hudRoot.gameObject;

        var pauseButton = FindDeep(hudRoot, "PauseBtn")?.GetComponent<Button>()
            ?? FindDeep(hudRoot, "PauseButton")?.GetComponent<Button>();
        if (pauseButton != null)
            ui.pauseButton = pauseButton;

        // Only bind the wind readout if a live one exists. The badge was removed from the HUD,
        // so the node NormalizeHudChrome() finds is deactivated — binding it would leave
        // UpdateWind() writing into a hidden label every round.
        var wind = FindDeep(hudRoot, "WindValue")?.GetComponent<TextMeshProUGUI>()
            ?? FindDeep(hudRoot, "WindText")?.GetComponent<TextMeshProUGUI>();
        if (wind != null && wind.gameObject.activeInHierarchy)
            ui.windText = wind;

        var roundNum = FindDeep(hudRoot, "RoundNumber")?.GetComponent<TextMeshProUGUI>();
        if (roundNum != null)
            ui.roundNumberText = roundNum;

        BindPlayerHud(ui, hudRoot, true);
        BindPlayerHud(ui, hudRoot, false);

        var charge = FindDeep(hudRoot, "ChargeMeter");
        var slider = charge != null
            ? charge.GetComponent<Slider>() ?? charge.GetComponentInChildren<Slider>(true)
            : null;
        if (slider != null)
            ui.chargeMeter = slider;

        if (SceneManager.GetActiveScene().name == "GameArena" && ui.gameHUDPanel != null)
            ui.gameHUDPanel.SetActive(true);

        ui.WirePauseButton();
    }

    void BindPlayerHud(UIManager ui, Transform hudRoot, bool playerOne)
    {
        Transform hud = FindDeep(hudRoot, playerOne ? "P1Hud" : "P2Hud");
        if (hud == null) return;

        var score = FindDeep(hud, "Score")?.GetComponent<TextMeshProUGUI>();
        var name = FindDeep(hud, "PlayerName")?.GetComponent<TextMeshProUGUI>()
            ?? FindDeep(hud, "Name")?.GetComponent<TextMeshProUGUI>();
        var healthBar = FindDeep(hud, "HealthBar") ?? FindDeep(hud, "HealthTrack");
        var fill = healthBar != null
            ? FindDeep(healthBar, "Fill")?.GetComponent<Image>()
            : null;
        var healthText = healthBar != null
            ? FindDeep(healthBar, "HealthText")?.GetComponent<TextMeshProUGUI>()
            : null;

        if (playerOne)
        {
            if (score != null)
            {
                ui.player1ScoreText = score;
                ui.player1ScoreBadge = score;
            }
            if (name != null) ui.player1NameText = name;
            if (fill != null) ui.player1HealthBar = fill;
            if (healthText != null) ui.player1HealthText = healthText;
        }
        else
        {
            if (score != null)
            {
                ui.player2ScoreText = score;
                ui.player2ScoreBadge = score;
            }
            if (name != null) ui.player2NameText = name;
            if (fill != null) ui.player2HealthBar = fill;
            if (healthText != null) ui.player2HealthText = healthText;
        }
    }

    void BuildChargeMeterBinding()
    {
        Transform hudRoot = FindHudRoot();
        if (hudRoot == null) return;

        Transform chargeMeter = FindDeep(hudRoot, "ChargeMeter");
        if (chargeMeter == null) return;

        chargeMeter.gameObject.SetActive(true);
        PolishChargeMeter(chargeMeter);

        Slider slider = chargeMeter.GetComponent<Slider>()
            ?? chargeMeter.GetComponentInChildren<Slider>(true);

        Image fillImage = null;
        if (slider != null && slider.fillRect != null)
            fillImage = slider.fillRect.GetComponent<Image>();

        if (fillImage == null)
            fillImage = FindDeep(chargeMeter, "Fill")?.GetComponent<Image>()
                ?? FindDeep(chargeMeter, "ChargeFill")?.GetComponent<Image>();

        if (fillImage == null) return;

        if (slider != null && slider.fillRect == null)
            slider.fillRect = fillImage.rectTransform;

        fillImage.type = Image.Type.Filled;
        fillImage.fillMethod = Image.FillMethod.Horizontal;
        fillImage.fillOrigin = (int)Image.OriginHorizontal.Left;
        fillImage.raycastTarget = false;

        var chargeUI = fillImage.GetComponent<ChargeMeterUI>()
            ?? fillImage.gameObject.AddComponent<ChargeMeterUI>();
        chargeUI.fillImage = fillImage;
        chargeUI.releaseToFireLabel = FindDeep(chargeMeter, "ReleaseToFireLabel")?.GetComponent<TextMeshProUGUI>();
        chargeUI.maxChargeLabel = FindDeep(chargeMeter, "MaxChargeLabel")?.GetComponent<TextMeshProUGUI>();
        var tip = FindDeep(chargeMeter, "TipMarker")?.GetComponent<RectTransform>();
        if (tip != null)
        {
            chargeUI.tipMarker = tip;
            chargeUI.wellWidth = ChargeWellWidth;
            chargeUI.wellY = ChargeWellY;
            chargeUI.wellHeight = ChargeWellHeight;
        }
        chargeUI.SetCharge(slider != null ? slider.value : 0f);
    }

    /// <summary>
    /// Bottom-left round action button — hold to draw, release to fire. Built here rather than
    /// only in the prefab kit because the baked GameArena HUD has no such node, so a kit rebuild
    /// is not a prerequisite for the button existing in Play mode (same reason the charge meter's
    /// tip marker is created at runtime).
    /// </summary>
    void EnsureFireButton()
    {
        Transform hudRoot = FindHudRoot();
        if (hudRoot == null) return;

        Transform existing = FindDeep(hudRoot, "FireBtn");
        GameObject go;
        if (existing != null)
        {
            go = existing.gameObject;
        }
        else
        {
            go = new GameObject("FireBtn", typeof(RectTransform), typeof(CanvasRenderer), typeof(Image));
            // SafeArea in kit screens, Safe in baked ones — same split MainMenuController handles.
            Transform parent = FindDeep(hudRoot, "SafeArea") ?? FindDeep(hudRoot, "Safe") ?? hudRoot;
            go.transform.SetParent(parent, false);
        }

        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0f, 0f);
        rt.pivot = new Vector2(0f, 0f);
        rt.anchoredPosition = new Vector2(HudCornerInset, HudCornerInset);
        rt.sizeDelta = UIDesignSystem.FireBtnSize;

        // Gold ring + dark disc: the HUD's own round-chrome recipe (score medal, pause button),
        // with the gold reserved for the one interactive element on the play field.
        var ring = go.GetComponent<Image>() ?? go.AddComponent<Image>();
        ring.sprite = UIArtProvider.Circle128;
        ring.type = Image.Type.Simple;
        ring.color = UIDesignSystem.Gold;
        ring.raycastTarget = true;

        // "Disc", not "Fill" — CLChromePolish force-hides children named Fill when it swaps a
        // painted button shell in, and ApplyShellSprite treats Fill as a legacy gradient layer.
        var disc = EnsureFireButtonChild(go.transform, "Disc");
        var discRt = disc.GetComponent<RectTransform>();
        discRt.anchorMin = Vector2.zero;
        discRt.anchorMax = Vector2.one;
        discRt.offsetMin = new Vector2(6f, 6f);
        discRt.offsetMax = new Vector2(-6f, -6f);
        var discImg = disc.GetComponent<Image>() ?? disc.gameObject.AddComponent<Image>();
        discImg.sprite = UIArtProvider.Circle128;
        discImg.type = Image.Type.Simple;
        discImg.color = new Color(0.078f, 0.102f, 0.161f, 0.96f);
        discImg.raycastTarget = false;

        if (UIArtProvider.IconBow != null)
        {
            var icon = EnsureFireButtonChild(go.transform, "Icon");
            var iconRt = icon.GetComponent<RectTransform>();
            iconRt.anchorMin = iconRt.anchorMax = new Vector2(0.5f, 0.5f);
            iconRt.pivot = new Vector2(0.5f, 0.5f);
            iconRt.anchoredPosition = new Vector2(0f, 12f);
            iconRt.sizeDelta = new Vector2(84f, 84f);
            var iconImg = icon.GetComponent<Image>() ?? icon.gameObject.AddComponent<Image>();
            iconImg.sprite = UIArtProvider.IconBow;
            iconImg.color = Color.white; // gold ring already marks the action; gold on gold muddies it
            iconImg.preserveAspect = true;
            iconImg.raycastTarget = false;
        }

        Transform caption = FindDeep(go.transform, "Caption");
        if (caption == null)
        {
            var capGO = new GameObject("Caption", typeof(RectTransform), typeof(CanvasRenderer));
            capGO.transform.SetParent(go.transform, false);
            caption = capGO.transform;
            capGO.AddComponent<TextMeshProUGUI>();
        }
        var capRt = caption.GetComponent<RectTransform>();
        capRt.anchorMin = capRt.anchorMax = new Vector2(0.5f, 0.5f);
        capRt.pivot = new Vector2(0.5f, 0.5f);
        capRt.anchoredPosition = new Vector2(0f, -50f);
        capRt.sizeDelta = new Vector2(150f, 26f);
        var capTmp = caption.GetComponent<TextMeshProUGUI>();
        if (capTmp != null)
        {
            capTmp.text = "HOLD";
            capTmp.fontSize = 18f;
            capTmp.characterSpacing = 6f;
            capTmp.alignment = TextAlignmentOptions.Center;
            capTmp.color = new Color(1f, 1f, 1f, 0.8f);
            capTmp.enableWordWrapping = false;
            capTmp.raycastTarget = false;
            if (UIFontProvider.Bold != null)
                UIFontProvider.Apply(capTmp, UIFontProvider.Bold);
        }

        var button = go.GetComponent<Button>() ?? go.AddComponent<Button>();
        button.targetGraphic = ring;
        button.transition = Selectable.Transition.ColorTint;

        if (go.GetComponent<HudFireButton>() == null)
            go.AddComponent<HudFireButton>();
    }

    static Transform EnsureFireButtonChild(Transform parent, string name)
    {
        Transform child = FindDeep(parent, name);
        if (child != null && child != parent) return child;

        var go = new GameObject(name, typeof(RectTransform), typeof(CanvasRenderer));
        go.transform.SetParent(parent, false);
        return go.transform;
    }

    Transform FindHudRoot()
    {
        return FindDeep(canvas.transform, "GameHUDPanel")
            ?? FindDeep(canvas.transform, "Screen_GameHUD");
    }

    static void ClearChildren(Transform parent)
    {
        if (parent == null) return;
        // DestroyImmediate so Follow-up FindDeep("Score") cannot bind to
        // deferred-destroyed legacy texts (causes MissingReferenceException on kill pop).
        for (int i = parent.childCount - 1; i >= 0; i--)
            Object.DestroyImmediate(parent.GetChild(i).gameObject);
    }

    static void CenterInParent(RectTransform rt)
    {
        if (rt == null) return;
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.pivot = new Vector2(0.5f, 0.5f);
        rt.anchoredPosition = Vector2.zero;
    }

    static void StretchFill(RectTransform rt)
    {
        if (rt == null) return;
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = rt.offsetMax = Vector2.zero;
        rt.pivot = new Vector2(0.5f, 0.5f);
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

    void SetupRoundDisplay()
    {
        if (GameObject.Find("RoundTransition") != null) return;

        GameObject roundObj = new GameObject("RoundTransition");
        roundObj.transform.SetParent(canvas.transform, false);

        RectTransform rt = roundObj.AddComponent<RectTransform>();
        rt.anchorMin = new Vector2(0.5f, 0.5f);
        rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.anchoredPosition = Vector2.zero;
        rt.sizeDelta = new Vector2(600f, 300f);

        CanvasGroup cg = roundObj.AddComponent<CanvasGroup>();
        cg.alpha = 0f;

        GameObject textObj = new GameObject("RoundText");
        textObj.transform.SetParent(roundObj.transform, false);
        RectTransform textRt = textObj.AddComponent<RectTransform>();
        textRt.anchorMin = Vector2.zero;
        textRt.anchorMax = Vector2.one;
        textRt.offsetMin = new Vector2(0f, 50f);
        textRt.offsetMax = Vector2.zero;

        TextMeshProUGUI roundText = textObj.AddComponent<TextMeshProUGUI>();
        roundText.text = "ROUND 1";
        roundText.fontSize = UIDesignSystem.FontH1;
        roundText.alignment = TextAlignmentOptions.Center;
        roundText.color = UIDesignSystem.TextPrimary;
        // RoundTransition.BuildExtras restyles this into the hero number, but bind the
        // brand face here too so a frame never renders in TMP's default LiberationSans.
        UIFontProvider.Apply(roundText, UIFontProvider.ExtraBold);

        GameObject arenaObj = new GameObject("ArenaName");
        arenaObj.transform.SetParent(roundObj.transform, false);
        RectTransform arenaRt = arenaObj.AddComponent<RectTransform>();
        arenaRt.anchorMin = Vector2.zero;
        arenaRt.anchorMax = new Vector2(1f, 0.5f);
        arenaRt.offsetMin = Vector2.zero;
        arenaRt.offsetMax = Vector2.zero;

        TextMeshProUGUI arenaText = arenaObj.AddComponent<TextMeshProUGUI>();
        arenaText.text = string.Empty;
        arenaText.fontSize = UIDesignSystem.FontBody;
        arenaText.alignment = TextAlignmentOptions.Center;
        arenaText.color = UIDesignSystem.Gold;
        arenaText.characterSpacing = 6f;
        arenaText.enableWordWrapping = false;
        // Was default-font TMP with a raw (1, 0.8, 0.2) tint — the only non-Inter label
        // in the transition. See designs/UI_AUDIT.md R-2.
        UIFontProvider.Apply(arenaText, UIFontProvider.Bold);

        RoundTransition transition = roundObj.AddComponent<RoundTransition>();
        transition.roundText = roundText;
        transition.arenaNameText = arenaText;
        transition.canvasGroup = cg;
    }

    void SetupHeadshotFeedback()
    {
        if (GameObject.Find("HeadshotFeedback") != null) return;

        GameObject hsObj = new GameObject("HeadshotFeedback");
        hsObj.transform.SetParent(canvas.transform, false);

        RectTransform rt = hsObj.AddComponent<RectTransform>();
        rt.anchorMin = new Vector2(0.5f, 0.5f);
        rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.anchoredPosition = Vector2.zero;
        rt.sizeDelta = new Vector2(1100f, 220f);

        CanvasGroup cg = hsObj.AddComponent<CanvasGroup>();
        cg.alpha = 0f;

        TextMeshProUGUI hsText = hsObj.AddComponent<TextMeshProUGUI>();
        hsText.text = "HEADSHOT!";
        // Was raw default-font TMP at 96 with a hand-mixed red and no shadow — flat text
        // over a bright arena, at the game's highest-stakes moment. Now on the brand face,
        // the Danger token, and the same underlay treatment as every display title.
        // See designs/UI_AUDIT.md HS-1..HS-4.
        hsText.fontSize = UIDesignSystem.FontDisplay;
        hsText.alignment = TextAlignmentOptions.Center;
        hsText.color = UIDesignSystem.Danger;
        hsText.characterSpacing = 8f;
        hsText.enableWordWrapping = false;
        hsText.overflowMode = TextOverflowModes.Overflow;
        UIFontProvider.Apply(hsText, UIFontProvider.Black);
        // Gold rim + dark underlay so it reads against both the sky and the ground.
        hsText.enableVertexGradient = true;
        hsText.colorGradient = new VertexGradient(
            UIDesignSystem.DangerTop, UIDesignSystem.DangerTop,
            UIDesignSystem.DangerBot, UIDesignSystem.DangerBot);
        hsText.color = Color.white;
        // Drop shadow, not an SDF outline: ApplyTitleDropShadow instances a material from
        // fontSharedMaterial, which would discard an outline set beforehand — and outlines
        // fragment at display sizes anyway (same call the round number and result titles make).
        TMPSafe.SetOutline(hsText, 0f, Color.clear);
        UIFontProvider.ApplyTitleDropShadow(hsText);

        HeadshotFeedback feedback = hsObj.AddComponent<HeadshotFeedback>();
        feedback.headshotText = hsText;
        feedback.canvasGroup = cg;
    }
}
