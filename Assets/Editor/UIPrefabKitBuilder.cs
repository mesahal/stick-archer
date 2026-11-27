#if UNITY_EDITOR
using System.IO;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Builds the full premium arcade-style UI prefab kit.
/// Menu: Stick Archer / UI / Build Cricket League Style Prefab Kit
///
/// Creates 16 component prefabs and 11 screen prefabs under Assets/Art/UI/Prefabs/.
/// Uses PrefabUtility.SaveAsPrefabAsset — never hand-edits YAML.
/// Leverages existing sprites, gradients, icons, and Inter TMP fonts.
///
/// This file is long (~2200 lines) because it's a single static builder for the whole
/// kit rather than a per-prefab class — one entry point (BuildAll) keeps the build order
/// and shared helpers (colors, gradients, EnsureFolders) in one place. Jump by section
/// instead of reading top to bottom:
///   BuildAll / BuildFromCommandLine / EnsureFolders / LoadAssets / CreateOrUpdateCatalog
///                                    — orchestration + asset loading, read this first
///   BuildUIRoot .. BuildProfileBadge — shared components (buttons, cards, modal shell)
///   BuildCurrencyBlock .. BuildHUDChargeMeter — HUD-specific pieces
///   BuildRewardsStrip .. BuildRewardCard      — progression/results pieces
///   BuildScreen*                              — one method per full screen prefab
/// See Documentation/ARCHITECTURE.md §10 (Editor tools) for how this fits the rest of the toolset.
/// </summary>
public static class UIPrefabKitBuilder
{
    public enum CardTier { Common, Rare, Epic }

    // ── Paths ─────────────────────────────────────────────────────
    const string ComponentDir = "Assets/Art/UI/Prefabs/Components";
    const string ScreenDir    = "Assets/Art/UI/Prefabs/Screens";
    const string CatalogPath  = "Assets/Art/UI/UIPrefabCatalog.asset";
    const string ResourceCatalogDir  = "Assets/Resources";
    const string ResourceCatalogPath = "Assets/Resources/UIPrefabCatalog.asset";

    // ── Cached assets ─────────────────────────────────────────────
    static Sprite _rounded16, _rounded24, _rounded32, _pill128, _pillBar, _circle128;
    static Sprite _bgSkyMenu, _menuBg, _bgVictory, _bgDefeat, _logoEmblem, _panelBg, _panelDark;
    static Sprite _btnPrimary, _btnSuccess, _btnDanger, _btnGold, _btnWarning;
    static Sprite _hpFull, _hpLow, _chargeMeter, _titleGold;
    static Sprite _chromeHudPill, _chromeModal, _chromeCard;
    static Sprite _chromeHudPlayer, _chromeHudScore, _chromeHudWind, _chromeHudRound, _chromeHudProfile;
    static Sprite _chromeReward, _avatarP1, _avatarP2;
    static Sprite _iconCoin, _iconXp, _iconTrophy, _iconStar, _iconHeart, _iconTarget, _iconBow;
    static Sprite _iconGear, _iconGlobe, _iconRobot, _iconPause, _iconPlay, _iconBack;
    static Sprite _iconCheck, _iconHome, _iconRetry, _iconSound, _iconClose, _iconWarning;
    static Sprite _iconGem, _iconLock, _iconExit, _iconWindArrow, _iconSparkle;
    static Sprite _iconChestHourly, _iconChestMega, _iconSpinner;
    static TMP_FontAsset _fontBlack, _fontExtraBold, _fontBold, _fontMedium, _fontRegular;

    // ── Design tokens (mirrors UIDesignSystem) ────────────────────
    static Color BgDark      => Hex("#141A29");
    static Color BgPanel     => Hex("#1F2438", 0.96f);
    static Color BgPanelDeep => Hex("#0F1421", 0.98f);
    static Color BgSkyMid    => Hex("#0F1A38");
    static Color Primary     => Hex("#268CF2");
    static Color PrimaryTop  => Hex("#4DA3FF");
    static Color PrimaryBot  => Hex("#1F73D9");
    static Color Success     => Hex("#33B859");
    static Color SuccessTop  => Hex("#5BD980");
    static Color SuccessBot  => Hex("#258F44");
    static Color Danger      => Hex("#F23F3F");
    static Color DangerTop   => Hex("#FF7070");
    static Color DangerBot   => Hex("#D63232");
    static Color Gold        => Hex("#FFD933");
    static Color GoldLight   => Hex("#FFE066");
    static Color GoldDark    => Hex("#E6B800");
    static Color GoldTitle   => Hex("#FFF3A0");
    static Color GoldStroke  => Hex("#C9990A");
    static Color Gem         => Hex("#6B8CFF");
    static Color GemLight    => Hex("#8BA8FF");
    static Color PanelTop    => Hex("#252B45");
    static Color PanelBot    => Hex("#181D30");
    static Color TextWhite   => Color.white;
    static Color TextDim     => new Color(1, 1, 1, 0.55f);
    static Color TextHint    => new Color(1, 1, 1, 0.4f);

    // ══════════════════════════════════════════════════════════════
    //  MAIN ENTRY POINT
    // ══════════════════════════════════════════════════════════════

    [MenuItem("Stick Archer/UI/Build Cricket League Style Prefab Kit")]
    static void BuildAll()
    {
        if (EditorApplication.isPlaying)
        {
            Debug.LogError("[UIPrefabKit] Exit Play mode before building.");
            return;
        }

        Debug.Log("[UIPrefabKit] ═══ Building Premium Arcade UI Prefab Kit ═══");

        EnsureFolders();
        LoadAssets();

        int created = 0;

        // ── Component Prefabs ──────────────────────────────────
        var uiRoot          = SavePrefab(BuildUIRoot(),          ComponentDir, "UI_Root");          created++;
        var shellMeta       = SavePrefab(BuildScreenShellMeta(), ComponentDir, "ScreenShell_Meta"); created++;
        var panelCard       = SavePrefab(BuildPanelCard(),       ComponentDir, "Panel_Card");       created++;
        var modalShell      = SavePrefab(BuildModalShell(),      ComponentDir, "Modal_Shell");      created++;
        var btnPrimary      = SavePrefab(BuildButtonPrimary(),   ComponentDir, "Button_Primary");   created++;
        var btnSuccess      = SavePrefab(BuildButtonSuccess(),   ComponentDir, "Button_Success");   created++;
        var btnDanger       = SavePrefab(BuildButtonDanger(),    ComponentDir, "Button_Danger");    created++;
        var btnSecondary    = SavePrefab(BuildButtonSecondary(), ComponentDir, "Button_Secondary"); created++;
        var btnIcon         = SavePrefab(BuildButtonIcon(),      ComponentDir, "Button_Icon");      created++;
        var profileBadge    = SavePrefab(BuildProfileBadge(),    ComponentDir, "ProfileBadge");     created++;
        var charCard        = SavePrefab(BuildCharacterCard(),   ComponentDir, "CharacterCard");    created++;
        var hudPlayer       = SavePrefab(BuildHUDPlayerPanel(),  ComponentDir, "HUD_PlayerPanel");  created++;
        var hudWind         = SavePrefab(BuildHUDWindBadge(),    ComponentDir, "HUD_WindBadge");    created++;
        var hudCharge       = SavePrefab(BuildHUDChargeMeter(),  ComponentDir, "HUD_ChargeMeter");  created++;
        var rewardsStrip    = SavePrefab(BuildRewardsStrip(),    ComponentDir, "RewardsStrip");     created++;
        var resultCard      = SavePrefab(BuildResultCard(),      ComponentDir, "ResultCard");       created++;

        // ── Screen Prefabs ─────────────────────────────────────
        var scrMainMenu     = SavePrefab(BuildScreenMainMenu(),         ScreenDir, "Screen_MainMenu");         created++;
        var scrCharSel      = SavePrefab(BuildScreenCharacterSelect(),  ScreenDir, "Screen_CharacterSelect");  created++;
        var scrLobby        = SavePrefab(BuildScreenLobby(),            ScreenDir, "Screen_Lobby");            created++;
        var scrGameHUD      = SavePrefab(BuildScreenGameHUD(),          ScreenDir, "Screen_GameHUD");          created++;
        var scrPause        = SavePrefab(BuildScreenPauseMenu(),        ScreenDir, "Screen_PauseMenu");        created++;
        var scrSettings     = SavePrefab(BuildScreenSettings(),         ScreenDir, "Screen_Settings");         created++;
        var scrVictory      = SavePrefab(BuildScreenResultVictory(),    ScreenDir, "Screen_ResultVictory");     created++;
        var scrDefeat       = SavePrefab(BuildScreenResultDefeat(),     ScreenDir, "Screen_ResultDefeat");      created++;
        var scrError        = SavePrefab(BuildScreenErrorModal(),       ScreenDir, "Screen_ErrorModal");        created++;
        var scrLevelUp      = SavePrefab(BuildScreenLevelUp(),          ScreenDir, "Screen_LevelUp");           created++;
        var scrLoginRewards = SavePrefab(BuildScreenLoginRewards(),     ScreenDir, "Screen_LoginRewards");      created++;

        // ── Catalog ────────────────────────────────────────────
        CreateOrUpdateCatalog(
            uiRoot, shellMeta, panelCard, modalShell,
            btnPrimary, btnSuccess, btnDanger, btnSecondary, btnIcon,
            profileBadge, charCard, hudPlayer, hudWind, hudCharge,
            rewardsStrip, resultCard,
            scrMainMenu, scrCharSel, scrLobby, scrGameHUD,
            scrPause, scrSettings, scrVictory, scrDefeat,
            scrError, scrLevelUp, scrLoginRewards);

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();

        Debug.Log($"[UIPrefabKit] ═══ Done! Created {created} prefabs ═══");
    }

    /// <summary>Batchmode entry: Unity -executeMethod UIPrefabKitBuilder.BuildFromCommandLine</summary>
    public static void BuildFromCommandLine()
    {
        BuildAll();
    }

    // ══════════════════════════════════════════════════════════════
    //  INFRASTRUCTURE
    // ══════════════════════════════════════════════════════════════

    static void EnsureFolders()
    {
        EnsureFolder("Assets/Art/UI/Prefabs");
        EnsureFolder(ComponentDir);
        EnsureFolder(ScreenDir);
        EnsureFolder(ResourceCatalogDir);
    }

    static void EnsureFolder(string path)
    {
        if (!AssetDatabase.IsValidFolder(path))
        {
            string parent = Path.GetDirectoryName(path).Replace("\\", "/");
            string folder = Path.GetFileName(path);
            AssetDatabase.CreateFolder(parent, folder);
        }
    }

    static void LoadAssets()
    {
        // Shapes
        _rounded16  = Spr("Assets/Art/UI/Shapes/rounded_16.png");
        _rounded24  = Spr("Assets/Art/UI/Shapes/rounded_24.png");
        _rounded32  = Spr("Assets/Art/UI/Shapes/rounded_32.png");
        _pill128    = Spr("Assets/Art/UI/Shapes/pill_128.png");
        _pillBar    = Spr("Assets/Art/UI/Shapes/pill_bar.png");
        _circle128  = Spr("Assets/Art/UI/Shapes/circle_128.png");

        // Backgrounds + chrome (no Gradients/btn_* fallbacks — old-graphics cutover)
        _bgSkyMenu   = Spr("Assets/Art/UI/Backgrounds/menu_bg.png");
        _menuBg      = Spr("Assets/Art/UI/Backgrounds/menu_bg.png");
        _bgVictory   = Spr("Assets/Art/UI/Backgrounds/bg_victory.png")
                    ?? Spr("Assets/Resources/UI/Backgrounds/bg_victory.png");
        _bgDefeat    = Spr("Assets/Art/UI/Backgrounds/bg_defeat.png")
                    ?? Spr("Assets/Resources/UI/Backgrounds/bg_defeat.png");
        _logoEmblem  = Spr("Assets/Art/UI/logo_emblem.png")
                    ?? Spr("Assets/Resources/UI/logo_emblem.png");
        _panelBg     = Spr("Assets/Art/UI/Chrome/panel_shell_modal.png");
        _panelDark   = Spr("Assets/Art/UI/Chrome/panel_shell_modal.png");
        _btnPrimary  = Spr("Assets/Art/UI/Chrome/btn_shell_primary.png");
        _btnSuccess  = Spr("Assets/Art/UI/Chrome/btn_shell_success.png");
        _btnDanger   = Spr("Assets/Art/UI/Chrome/btn_shell_danger.png");
        _btnGold     = Spr("Assets/Art/UI/Chrome/btn_shell_gold.png");
        _btnWarning  = Spr("Assets/Art/UI/Chrome/btn_shell_warning.png")
                    ?? Spr("Assets/Art/UI/Chrome/btn_shell_gold.png");
        _hpFull      = Spr("Assets/Art/UI/Gradients/hp_full.png");
        _hpLow       = Spr("Assets/Art/UI/Gradients/hp_low.png");
        _chargeMeter = Spr("Assets/Art/UI/Chrome/hud_shell_charge.png");
        _titleGold   = null; // deleted; title uses TMP color
        _chromeHudPill = Spr("Assets/Art/UI/Chrome/hud_shell_pill.png");
        _chromeModal   = Spr("Assets/Art/UI/Chrome/panel_shell_modal.png");
        _chromeCard    = Spr("Assets/Art/UI/Chrome/panel_shell_card.png");
        _chromeHudPlayer = Spr("Assets/Art/UI/Chrome/hud_shell_player.png");
        _chromeHudScore  = Spr("Assets/Art/UI/Chrome/hud_shell_score.png");
        _chromeHudWind   = Spr("Assets/Art/UI/Chrome/hud_shell_wind.png");
        _chromeHudRound  = Spr("Assets/Art/UI/Chrome/hud_shell_round.png");
        _chromeHudProfile= Spr("Assets/Art/UI/Chrome/hud_shell_profile.png");
        _chromeReward    = Spr("Assets/Art/UI/Chrome/panel_shell_reward.png");
        _avatarP1        = Spr("Assets/Art/UI/Icons/avatar_p1.png");
        _avatarP2        = Spr("Assets/Art/UI/Icons/avatar_p2.png");

        // Icons
        _iconCoin    = Spr("Assets/Art/UI/Icons/coin.png");
        _iconXp      = Spr("Assets/Art/UI/Icons/xp.png");
        _iconTrophy  = Spr("Assets/Art/UI/Icons/trophy.png");
        _iconStar    = Spr("Assets/Art/UI/Icons/star.png");
        _iconHeart   = Spr("Assets/Art/UI/Icons/heart.png");
        _iconTarget  = Spr("Assets/Art/UI/Icons/target.png");
        _iconBow     = Spr("Assets/Art/UI/Icons/bow.png");
        _iconGear    = Spr("Assets/Art/UI/Icons/gear.png");
        _iconGlobe   = Spr("Assets/Art/UI/Icons/globe.png");
        _iconRobot   = Spr("Assets/Art/UI/Icons/robot.png");
        _iconPause   = Spr("Assets/Art/UI/Icons/pause.png");
        _iconPlay    = Spr("Assets/Art/UI/Icons/play.png");
        _iconBack    = Spr("Assets/Art/UI/Icons/back.png");
        _iconCheck   = Spr("Assets/Art/UI/Icons/check.png");
        _iconHome    = Spr("Assets/Art/UI/Icons/home.png");
        _iconRetry   = Spr("Assets/Art/UI/Icons/retry.png");
        _iconSound   = Spr("Assets/Art/UI/Icons/sound.png");
        _iconClose   = Spr("Assets/Art/UI/Icons/close.png");
        _iconWarning = Spr("Assets/Art/UI/Icons/warning.png");
        _iconGem     = Spr("Assets/Art/UI/Icons/gem.png");
        _iconLock    = Spr("Assets/Art/UI/Icons/lock.png");
        _iconExit    = Spr("Assets/Art/UI/Icons/exit.png");
        _iconWindArrow = Spr("Assets/Art/UI/Icons/wind_arrow.png");
        _iconSparkle = Spr("Assets/Art/UI/Icons/sparkle.png");
        _iconChestHourly = Spr("Assets/Art/UI/Icons/chest_hourly.png");
        _iconChestMega   = Spr("Assets/Art/UI/Icons/chest_mega.png");
        _iconSpinner = Spr("Assets/Art/UI/Icons/spinner.png");

        // Fonts
        _fontBlack     = LoadFont("Inter Black SDF");
        _fontExtraBold = LoadFont("Inter ExtraBold SDF");
        _fontBold      = LoadFont("Inter Bold SDF");
        _fontMedium    = LoadFont("Inter Medium SDF");
        _fontRegular   = LoadFont("Inter Regular SDF");
    }

    static Sprite Spr(string path)
    {
        var s = AssetDatabase.LoadAssetAtPath<Sprite>(path);
        if (s == null) Debug.LogWarning($"[UIPrefabKit] Sprite not found: {path}");
        return s;
    }

    static TMP_FontAsset LoadFont(string name)
    {
        // Try InterFontSetup first, then direct path
        var font = InterFontSetup.Load(name);
        if (font != null) return font;
        font = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>($"Assets/TextMesh Pro/Resources/Fonts & Materials/{name}.asset");
        if (font == null) Debug.LogWarning($"[UIPrefabKit] Font not found: {name}");
        return font;
    }

    static GameObject SavePrefab(GameObject instance, string dir, string name)
    {
        string path = $"{dir}/{name}.prefab";
        var prefab = PrefabUtility.SaveAsPrefabAsset(instance, path);
        Object.DestroyImmediate(instance);
        if (prefab != null)
            Debug.Log($"[UIPrefabKit] ✓ {name}");
        else
            Debug.LogError($"[UIPrefabKit] ✗ Failed to save {path}");
        return prefab;
    }

    static void CreateOrUpdateCatalog(
        GameObject uiRoot, GameObject shellMeta, GameObject panelCard, GameObject modalShell,
        GameObject btnP, GameObject btnS, GameObject btnD, GameObject btnSec, GameObject btnI,
        GameObject profile, GameObject charCard, GameObject hudP, GameObject hudW, GameObject hudC,
        GameObject rewards, GameObject result,
        GameObject scrMain, GameObject scrChar, GameObject scrLobby, GameObject scrHud,
        GameObject scrPause, GameObject scrSettings, GameObject scrVictory, GameObject scrDefeat,
        GameObject scrError, GameObject scrLevelUp, GameObject scrLogin)
    {
        // Create in both the asset path and Resources for runtime access
        var catalog = AssetDatabase.LoadAssetAtPath<UIPrefabCatalog>(CatalogPath);
        if (catalog == null)
        {
            catalog = ScriptableObject.CreateInstance<UIPrefabCatalog>();
            AssetDatabase.CreateAsset(catalog, CatalogPath);
        }

        catalog.uiRoot            = uiRoot;
        catalog.screenShellMeta   = shellMeta;
        catalog.panelCard         = panelCard;
        catalog.modalShell        = modalShell;
        catalog.buttonPrimary     = btnP;
        catalog.buttonSuccess     = btnS;
        catalog.buttonDanger      = btnD;
        catalog.buttonSecondary   = btnSec;
        catalog.buttonIcon        = btnI;
        catalog.profileBadgePrefab = profile;
        catalog.characterCard     = charCard;
        catalog.hudPlayerPanel    = hudP;
        catalog.hudWindBadge      = hudW;
        catalog.hudChargeMeter    = hudC;
        catalog.rewardsStrip      = rewards;
        catalog.resultCard        = result;
        catalog.screenMainMenu        = scrMain;
        catalog.screenCharacterSelect = scrChar;
        catalog.screenLobby           = scrLobby;
        catalog.screenGameHUD         = scrHud;
        catalog.screenPauseMenu       = scrPause;
        catalog.screenSettings        = scrSettings;
        catalog.screenResultVictory   = scrVictory;
        catalog.screenResultDefeat    = scrDefeat;
        catalog.screenErrorModal      = scrError;
        catalog.screenLevelUp         = scrLevelUp;
        catalog.screenLoginRewards    = scrLogin;

        EditorUtility.SetDirty(catalog);

        // Also copy/link to Resources for UIPrefabCatalog.Get() runtime access
        var resCatalog = AssetDatabase.LoadAssetAtPath<UIPrefabCatalog>(ResourceCatalogPath);
        if (resCatalog == null)
        {
            AssetDatabase.CopyAsset(CatalogPath, ResourceCatalogPath);
        }
        else
        {
            EditorUtility.CopySerialized(catalog, resCatalog);
            EditorUtility.SetDirty(resCatalog);
        }

        // Direct Resources copy of Screen_MainMenu so MainMenuController can fall back
        // to Resources.Load when the catalog reference is missing/stale.
        EnsureFolder("Assets/Resources/UI");
        EnsureFolder("Assets/Resources/UI/Screens");
        const string resMain = "Assets/Resources/UI/Screens/Screen_MainMenu.prefab";
        if (scrMain != null)
        {
            if (AssetDatabase.LoadAssetAtPath<GameObject>(resMain) == null)
                AssetDatabase.CopyAsset(AssetDatabase.GetAssetPath(scrMain), resMain);
            else
            {
                AssetDatabase.DeleteAsset(resMain);
                AssetDatabase.CopyAsset(AssetDatabase.GetAssetPath(scrMain), resMain);
            }
        }

        Debug.Log("[UIPrefabKit] ✓ UIPrefabCatalog.asset updated");
    }

    // ══════════════════════════════════════════════════════════════
    //  COMPONENT PREFAB BUILDERS
    // ══════════════════════════════════════════════════════════════

    // ── 1. UI_Root ──────────────────────────────────────────────
    static GameObject BuildUIRoot()
    {
        var go = new GameObject("UI_Root");
        var canvas = go.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;

        var scaler = go.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1920, 1080);
        scaler.matchWidthOrHeight = 0.5f;

        go.AddComponent<GraphicRaycaster>();

        // Background layer (behind safe area)
        var bgLayer = MakeChild(go.transform, "BackgroundLayer");
        Stretch(bgLayer);
        var bgImg = AddImage(bgLayer, null, BgDark);
        bgImg.raycastTarget = false;

        // Safe area
        var safeGO = MakeChild(go.transform, "SafeArea");
        Stretch(safeGO);
        safeGO.AddComponent<SafeAreaFitter>();

        // Screen container (under safe area)
        var container = MakeChild(safeGO.transform, "ScreenContainer");
        Stretch(container);

        return go;
    }

    // ── 2. ScreenShell_Meta ─────────────────────────────────────
    static GameObject BuildScreenShellMeta()
    {
        var go = MakeChild(null, "ScreenShell_Meta");
        Stretch(go);

        // Background
        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _menuBg ?? _bgSkyMenu, Color.white);
        if (bgImg.sprite == null) bgImg.color = BgSkyMid;
        bgImg.raycastTarget = false;

        // Safe area
        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // Content root
        var content = MakeChild(safe.transform, "Content");
        Stretch(content);

        // Top-left slot (back button)
        var topLeft = MakeChild(safe.transform, "TopLeftSlot");
        SetAnchored(topLeft, new Vector2(0, 1), new Vector2(0, 1),
            new Vector2(0, 1), new Vector2(110, -90), new Vector2(96, 96));

        // Top-right slot (profile/gear)
        var topRight = MakeChild(safe.transform, "TopRightSlot");
        SetAnchored(topRight, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), new Vector2(-60, -60), new Vector2(96, 96));

        return go;
    }

    // ── 3. Panel_Card ───────────────────────────────────────────
    static GameObject BuildPanelCard()
    {
        var go = MakeChild(null, "Panel_Card");
        Center(go, Vector2.zero, new Vector2(800, 400));

        // Shadow
        var shadow = MakeChild(go.transform, "Shadow");
        Center(shadow, new Vector2(0, -6), new Vector2(800, 400));
        var shadowImg = AddImage(shadow, _rounded32, new Color(0, 0, 0, 0.35f), Image.Type.Sliced);
        shadowImg.raycastTarget = false;

        // Background (stroke layer)
        var stroke = MakeChild(go.transform, "Stroke");
        Stretch(stroke);
        var strokeImg = AddImage(stroke, _rounded32, new Color(1, 1, 1, 0.08f), Image.Type.Sliced);
        strokeImg.raycastTarget = false;

        // Fill (inner panel) — Wave E card shell when available
        var fill = MakeChild(go.transform, "Fill");
        StretchWithPadding(fill, 3);
        Sprite cardShell = _chromeCard ?? _rounded32;
        var fillImg = AddImage(fill, cardShell,
            _chromeCard != null ? Color.white : BgPanel, Image.Type.Sliced);
        fillImg.raycastTarget = false;

        // Gold top accent (optional, active by default)
        var accent = MakeChild(fill.transform, "TopAccent");
        var accentRT = accent.GetComponent<RectTransform>();
        accentRT.anchorMin = new Vector2(0, 1); accentRT.anchorMax = new Vector2(1, 1);
        accentRT.pivot = new Vector2(0.5f, 1);
        accentRT.sizeDelta = new Vector2(-24, 6);
        accentRT.anchoredPosition = new Vector2(0, -6);
        var accentImg = AddImage(accent, null, Gold);
        accentImg.raycastTarget = false;

        // Content area
        var content = MakeChild(fill.transform, "Content");
        Stretch(content);

        return go;
    }

    // ── 4. Modal_Shell ──────────────────────────────────────────
    static GameObject BuildModalShell()
    {
        var go = MakeChild(null, "Modal_Shell");
        Stretch(go);

        // Dim overlay
        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        var dimImg = AddImage(dim, null, new Color(0, 0, 0, 0.70f));
        dimImg.raycastTarget = true;

        // Modal card
        var card = MakeChild(go.transform, "Card");
        Center(card, Vector2.zero, new Vector2(800, 600));
        var cardCG = card.AddComponent<CanvasGroup>();

        // Ambient + tight shadows (CL DESIGN_CONSISTENCY §2)
        var ambientShadow = MakeChild(card.transform, "AmbientShadow");
        Center(ambientShadow, new Vector2(0, -14), new Vector2(800, 600) * 1.06f);
        AddImage(ambientShadow, _rounded32, new Color(0, 0, 0, 0.22f), Image.Type.Sliced).raycastTarget = false;
        ambientShadow.transform.SetAsFirstSibling();

        var shadow = MakeChild(card.transform, "Shadow");
        Center(shadow, new Vector2(0, -8), new Vector2(800, 600));
        AddImage(shadow, _rounded32, new Color(0, 0, 0, 0.45f), Image.Type.Sliced).raycastTarget = false;

        // Stroke then Wave E modal shell (or panel_bg fallback)
        var stroke = MakeChild(card.transform, "Stroke");
        Stretch(stroke);
        AddImage(stroke, _rounded32, new Color(1, 1, 1, 0.30f), Image.Type.Sliced).raycastTarget = false;
        if (_chromeModal != null) stroke.SetActive(false);

        var cardBg = MakeChild(card.transform, "Background");
        StretchWithPadding(cardBg, 3);
        Sprite modalShell = _chromeModal ?? _panelBg ?? _rounded32;
        var cardBgImg = AddImage(cardBg, modalShell, Color.white,
            _chromeModal != null || _panelBg != null
                ? (_chromeModal != null ? Image.Type.Sliced : Image.Type.Simple)
                : Image.Type.Sliced);
        cardBgImg.raycastTarget = false;

        // Gold top accent
        var accent = MakeChild(cardBg.transform, "TopAccent");
        var accentRT = accent.GetComponent<RectTransform>();
        accentRT.anchorMin = new Vector2(0, 1); accentRT.anchorMax = new Vector2(1, 1);
        accentRT.pivot = new Vector2(0.5f, 1);
        accentRT.sizeDelta = new Vector2(-16, 6);
        accentRT.anchoredPosition = new Vector2(0, -4);
        AddImage(accent, null, Gold).raycastTarget = false;

        // Title
        var titleGO = MakeChild(card.transform, "Title");
        Center(titleGO, new Vector2(0, 240), new Vector2(700, 70));
        var titleTMP = AddTMP(titleGO, "MODAL TITLE", 48, _fontExtraBold,
            TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 5f;
        ApplyTitleUnderlay(titleTMP);

        // Close button
        var closeGO = MakeChild(card.transform, "CloseButton");
        SetAnchored(closeGO, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), new Vector2(-20, -20), new Vector2(56, 56));
        var closeBg = AddImage(closeGO, _circle128, Hex("#2A3050"), Image.Type.Simple);
        closeBg.raycastTarget = true;
        var closeBtn = closeGO.AddComponent<Button>();
        closeBtn.targetGraphic = closeBg;
        // Close icon
        var closeIcon = MakeChild(closeGO.transform, "Icon");
        Center(closeIcon, Vector2.zero, new Vector2(26, 26));
        var closeIconImg = AddImage(closeIcon, _iconClose, TextWhite);
        closeIconImg.preserveAspect = true;

        // Content slot
        var contentSlot = MakeChild(card.transform, "ContentSlot");
        var csRT = contentSlot.GetComponent<RectTransform>();
        csRT.anchorMin = new Vector2(0, 0.15f); csRT.anchorMax = new Vector2(1, 0.8f);
        csRT.offsetMin = new Vector2(40, 0); csRT.offsetMax = new Vector2(-40, 0);

        // Primary action slot
        var primarySlot = MakeChild(card.transform, "PrimaryActionSlot");
        Center(primarySlot, new Vector2(-140, -240), new Vector2(300, 80));

        // Secondary action slot
        var secondarySlot = MakeChild(card.transform, "SecondaryActionSlot");
        Center(secondarySlot, new Vector2(140, -240), new Vector2(300, 80));

        return go;
    }

    // ── 5. Button_Primary ───────────────────────────────────────
    static GameObject BuildButtonPrimary()
    {
        return BuildGradientButton("Button_Primary", _btnPrimary, new Vector2(640, 160));
    }

    // ── 6. Button_Success ───────────────────────────────────────
    static GameObject BuildButtonSuccess()
    {
        return BuildGradientButton("Button_Success", _btnSuccess, new Vector2(640, 160));
    }

    // ── 7. Button_Danger ────────────────────────────────────────
    static GameObject BuildButtonDanger()
    {
        return BuildGradientButton("Button_Danger", _btnDanger, new Vector2(640, 160));
    }

    static GameObject BuildGradientButton(string name, Sprite gradient, Vector2 size)
    {
        var go = MakeChild(null, name);
        Center(go, Vector2.zero, size);
        BuildInlineGradientButton(go, gradient, "BUTTON", null);
        return go;
    }

    // ── 8. Button_Secondary ─────────────────────────────────────
    static GameObject BuildButtonSecondary()
    {
        var go = MakeChild(null, "Button_Secondary");
        Center(go, Vector2.zero, new Vector2(560, 90));

        // Outer border (pill shape)
        var outerImg = AddImage(go, _pill128, new Color(1, 1, 1, 0.25f), Image.Type.Sliced);
        outerImg.raycastTarget = true;

        // Inner dark fill
        var inner = MakeChild(go.transform, "Inner");
        StretchWithPadding(inner, 3);
        var innerImg = AddImage(inner, _pill128, Hex("#0A0E1C"), Image.Type.Sliced);
        innerImg.raycastTarget = false;

        // Label
        var labelGO = MakeChild(go.transform, "Label");
        Stretch(labelGO);
        var label = AddTMP(labelGO, "BUTTON", 32, _fontBold,
            new Color(1, 1, 1, 0.7f), TextAlignmentOptions.Center);
        label.characterSpacing = 3f;

        // Button
        var btn = go.AddComponent<Button>();
        btn.targetGraphic = outerImg;

        AddButtonAnimator(go);
        return go;
    }

    // ── 9. Button_Icon ──────────────────────────────────────────
    static GameObject BuildButtonIcon()
    {
        var go = MakeChild(null, "Button_Icon");
        Center(go, Vector2.zero, new Vector2(96, 96));

        // Background circle
        var bgImg = AddImage(go, _circle128, Hex("#1F2438", 0.85f), Image.Type.Simple);
        bgImg.raycastTarget = true;

        // Icon
        var icon = MakeChild(go.transform, "Icon");
        Center(icon, Vector2.zero, new Vector2(52, 52));
        var iconImg = AddImage(icon, null, TextWhite);
        iconImg.preserveAspect = true;
        iconImg.raycastTarget = false;

        // Button
        var btn = go.AddComponent<Button>();
        btn.targetGraphic = bgImg;

        AddButtonAnimator(go);
        return go;
    }

    // ── 10. ProfileBadge ────────────────────────────────────────
    static GameObject BuildProfileBadge()
    {
        var go = MakeChild(null, "ProfileBadge");
        var goRT = go.GetComponent<RectTransform>();
        goRT.anchorMin = goRT.anchorMax = new Vector2(0, 1);
        goRT.pivot = new Vector2(0, 1);
        goRT.sizeDelta = Vector2.zero;

        // Wide 9-sliced capsule — never the 1920×1080 profile plate.
        var pill = MakeChild(go.transform, "ProfilePill");
        SetAnchored(pill, new Vector2(0, 1), new Vector2(0, 1),
            new Vector2(0, 1), new Vector2(40, -40), new Vector2(640, 88));
        Sprite pillShell = _chromeHudPill ?? _rounded32;
        var pillImg = AddImage(pill, pillShell,
            pillShell != null ? Color.white : Hex("#141A29", 0.96f), Image.Type.Sliced);
        pillImg.raycastTarget = false;
        pillImg.preserveAspect = false;

        const float pad = 36f;

        if (_iconStar != null)
        {
            var starGO = MakeChild(pill.transform, "LevelIcon");
            var starRT = starGO.GetComponent<RectTransform>();
            starRT.anchorMin = starRT.anchorMax = new Vector2(0, 0.5f);
            starRT.pivot = new Vector2(0, 0.5f);
            starRT.anchoredPosition = new Vector2(pad, 0);
            starRT.sizeDelta = new Vector2(36, 36);
            var starImg = AddImage(starGO, _iconStar, TextWhite, Image.Type.Simple);
            starImg.preserveAspect = true;
            starImg.raycastTarget = false;
        }

        var levelGO = MakeChild(pill.transform, "Level");
        var levelRT = levelGO.GetComponent<RectTransform>();
        levelRT.anchorMin = levelRT.anchorMax = new Vector2(0, 0.5f);
        levelRT.pivot = new Vector2(0, 0.5f);
        levelRT.anchoredPosition = new Vector2(pad + (_iconStar != null ? 44 : 0), 0);
        levelRT.sizeDelta = new Vector2(120, 44);
        var levelTMP = AddTMP(levelGO, "LV 1", 30, _fontExtraBold, Gold, TextAlignmentOptions.Left);
        levelTMP.characterSpacing = 1f;

        BuildCurrencyBlock(pill.transform, "GemsBlock", -(pad + 130 + 16), "Gems", "GEMS",
            _iconGem ?? _circle128, TextWhite, GemLight);
        BuildCurrencyBlock(pill.transform, "CoinsBlock", -pad, "Coins", "COINS",
            _iconCoin ?? _circle128, TextWhite, TextWhite);

        return go;
    }

    static void BuildCurrencyBlock(Transform pill, string blockName, float anchoredX,
        string valueName, string label, Sprite icon, Color iconColor, Color valueColor)
    {
        var block = MakeChild(pill, blockName);
        var blockRT = block.GetComponent<RectTransform>();
        blockRT.anchorMin = blockRT.anchorMax = new Vector2(1, 0.5f);
        blockRT.pivot = new Vector2(1, 0.5f);
        blockRT.anchoredPosition = new Vector2(anchoredX, 0);
        blockRT.sizeDelta = new Vector2(130, 48);

        var row = block.AddComponent<HorizontalLayoutGroup>();
        row.childAlignment = TextAnchor.MiddleLeft;
        row.spacing = 6f;
        row.childControlWidth = false;
        row.childControlHeight = false;
        row.childForceExpandWidth = false;
        row.childForceExpandHeight = false;

        var iconName = valueName == "Coins" ? "CoinIcon"
            : valueName == "Gems" ? "GemIcon"
            : valueName + "Icon";
        var iconGO = MakeChild(block.transform, iconName);
        const float medallionSize = 36f;
        iconGO.GetComponent<RectTransform>().sizeDelta = new Vector2(medallionSize, medallionSize);
        var iconLE = iconGO.AddComponent<LayoutElement>();
        iconLE.preferredWidth = medallionSize; iconLE.preferredHeight = medallionSize;
        var iconImg = AddImage(iconGO, icon, iconColor, Image.Type.Simple);
        iconImg.raycastTarget = false;
        iconImg.preserveAspect = true;

        var col = MakeChild(block.transform, valueName + "Column");
        col.GetComponent<RectTransform>().sizeDelta = new Vector2(88, 48);
        var colLE = col.AddComponent<LayoutElement>();
        colLE.preferredWidth = 88; colLE.preferredHeight = 48;
        var vcol = col.AddComponent<VerticalLayoutGroup>();
        vcol.childAlignment = TextAnchor.MiddleLeft;
        vcol.spacing = 0;
        vcol.childControlWidth = false; vcol.childControlHeight = false;
        vcol.childForceExpandWidth = false; vcol.childForceExpandHeight = false;

        var valueGO = MakeChild(col.transform, valueName);
        valueGO.GetComponent<RectTransform>().sizeDelta = new Vector2(88, 36);
        var valueLE = valueGO.AddComponent<LayoutElement>();
        valueLE.preferredWidth = 88; valueLE.preferredHeight = 36;
        var valueTMP = AddTMP(valueGO, "0", 26, _fontExtraBold, valueColor, TextAlignmentOptions.Left);
        valueTMP.enableWordWrapping = false;
        valueTMP.overflowMode = TextOverflowModes.Overflow;

        var labelGO = MakeChild(col.transform, valueName + "Label");
        labelGO.GetComponent<RectTransform>().sizeDelta = new Vector2(88, 18);
        AddTMP(labelGO, label, 12, _fontBold, TextDim, TextAlignmentOptions.Left);
        labelGO.SetActive(false);
    }

    // Kept for any callers; delegates to BuildCurrencyBlock
    static void BuildCoinsBlock(Transform pill)
    {
        BuildCurrencyBlock(pill, "CoinsBlock", -28, "Coins", "COINS",
            _iconCoin ?? _circle128, TextWhite, TextWhite);
    }

    // ── 11. CharacterCard ───────────────────────────────────────
    static GameObject BuildCharacterCard(CardTier tier = CardTier.Common)
    {
        var go = MakeChild(null, "CharacterCard");
        Center(go, Vector2.zero, new Vector2(620, 680));

        // Ambient shadow — looser, fainter, sits behind the card so it reads as floating.
        var ambientShadow = MakeChild(go.transform, "AmbientShadow");
        Center(ambientShadow, new Vector2(0, -16), new Vector2(620, 680) * 1.05f);
        AddImage(ambientShadow, _rounded32, new Color(0, 0, 0, 0.2f), Image.Type.Sliced).raycastTarget = false;

        Color borderColor = tier switch
        {
            CardTier.Rare => new Color(0.30f, 0.64f, 1f, 0.7f),
            CardTier.Epic => new Color(0.78f, 0.49f, 1f, 0.7f),
            _ => new Color(1, 1, 1, 0.30f),
        };

        // Rare/Epic get an outer glow — a larger, lower-opacity duplicate of the card shape
        if (tier != CardTier.Common)
        {
            var glow = MakeChild(go.transform, "Glow");
            Center(glow, Vector2.zero, new Vector2(620, 680) * 1.06f);
            var glowColor = borderColor; glowColor.a = 0.25f;
            AddImage(glow, _rounded32, glowColor, Image.Type.Sliced).raycastTarget = false;
        }

        // Card bg — Wave E painted card shell when available
        var cardBg = MakeChild(go.transform, "CardBg");
        Stretch(cardBg);
        Sprite charCardShell = _chromeCard ?? _rounded32;
        var cardImg = AddImage(cardBg, charCardShell,
            _chromeCard != null ? Color.white : Hex("#1B2038"), Image.Type.Sliced);
        cardImg.raycastTarget = true;

        // Border (recolored on selection, tinted by tier)
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded32, borderColor, Image.Type.Sliced).raycastTarget = false;

        // Inner fill
        var inner = MakeChild(go.transform, "Inner");
        StretchWithPadding(inner, 4);
        AddImage(inner, _rounded32, Hex("#161B30"), Image.Type.Sliced).raycastTarget = false;

        // Character art — centered in the upper card well (larger frame for painted plates)
        var art = MakeChild(inner.transform, "Art");
        Center(art, new Vector2(0, 100), new Vector2(300, 300));
        var artImg = AddImage(art, null, new Color(1, 1, 1, 0.12f));
        artImg.preserveAspect = true;
        artImg.raycastTarget = false;

        // Name
        var nameGO = MakeChild(inner.transform, "Name");
        Center(nameGO, new Vector2(0, -90), new Vector2(560, 70));
        var nameTMP = AddTMP(nameGO, "CHARACTER", 52, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
        nameTMP.characterSpacing = 3;

        // Tagline
        var tagGO = MakeChild(inner.transform, "Tagline");
        Center(tagGO, new Vector2(0, -140), new Vector2(560, 36));
        AddTMP(tagGO, "QUICK · NIMBLE · LIGHT", 20, _fontMedium,
            new Color(1, 1, 1, 0.6f), TextAlignmentOptions.Center);

        // Speed / Power — continue into existing BuildStatBar calls below
        BuildStatBar(inner.transform, "Speed", new Vector2(0, -200), Gold);

        // Power stat bar
        BuildStatBar(inner.transform, "Power", new Vector2(0, -250), Success);

        // Check badge
        var check = MakeChild(go.transform, "CheckBadge");
        SetAnchored(check, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), new Vector2(-44, -44), new Vector2(64, 64));
        AddImage(check, _circle128, Gold, Image.Type.Simple).raycastTarget = false;
        if (_iconCheck != null)
        {
            var chkIcon = MakeChild(check.transform, "Mark");
            Center(chkIcon, Vector2.zero, new Vector2(38, 38));
            var chkImg = AddImage(chkIcon, _iconCheck, Hex("#141A29"));
            chkImg.preserveAspect = true;
        }
        check.SetActive(false);

        // Lock overlay
        var lockOverlay = MakeChild(go.transform, "LockOverlay");
        Stretch(lockOverlay);
        AddImage(lockOverlay, _rounded32, Hex("#0A0E1C", 0.72f), Image.Type.Sliced);
        if (_iconLock != null)
        {
            var lockIcon = MakeChild(lockOverlay.transform, "LockIcon");
            Center(lockIcon, new Vector2(0, 90), new Vector2(56, 56));
            var lockImg = AddImage(lockIcon, _iconLock, TextWhite);
            lockImg.preserveAspect = true;
            lockImg.raycastTarget = false;
        }
        var lockedGO = MakeChild(lockOverlay.transform, "LockedText");
        Center(lockedGO, new Vector2(0, 40), new Vector2(400, 50));
        AddTMP(lockedGO, "LOCKED", 28, _fontExtraBold, TextWhite, TextAlignmentOptions.Center).characterSpacing = 3;
        var reqGO = MakeChild(lockOverlay.transform, "RequirementsText");
        Center(reqGO, new Vector2(0, -10), new Vector2(460, 40));
        AddTMP(reqGO, "REQUIRES LV 5 · 500 COINS", 22, _fontBold, new Color(1, 1, 1, 0.6f), TextAlignmentOptions.Center);
        lockOverlay.SetActive(false);

        return go;
    }

    static void BuildStatBar(Transform parent, string label, Vector2 pos, Color fillColor)
    {
        var lblGO = MakeChild(parent, label + "Label");
        Center(lblGO, new Vector2(-200, pos.y), new Vector2(120, 30));
        AddTMP(lblGO, label.ToUpper(), 18, _fontMedium, TextDim, TextAlignmentOptions.Left);

        var bg = MakeChild(parent, label + "Bar");
        Center(bg, new Vector2(20, pos.y), new Vector2(280, 16));
        AddImage(bg, _pillBar, BgPanelDeep, Image.Type.Sliced).raycastTarget = false;

        var fill = MakeChild(bg.transform, "Fill");
        var frt = fill.GetComponent<RectTransform>();
        frt.anchorMin = Vector2.zero; frt.anchorMax = new Vector2(0.7f, 1);
        frt.offsetMin = frt.offsetMax = Vector2.zero;
        AddImage(fill, _pillBar, fillColor, Image.Type.Sliced).raycastTarget = false;

        var valGO = MakeChild(parent, label + "Value");
        Center(valGO, new Vector2(195, pos.y), new Vector2(80, 30));
        AddTMP(valGO, "7 / 10", 18, _fontMedium, new Color(1, 1, 1, 0.7f), TextAlignmentOptions.Right);
    }

    // ── 12. HUD_PlayerPanel ─────────────────────────────────────
    static GameObject BuildHUDPlayerPanel()
    {
        var go = MakeChild(null, "HUD_PlayerPanel");
        Center(go, Vector2.zero, new Vector2(540, 120));

        // Panel bg — prefer player shell, fall back to wide pill (never 1920 plates without borders)
        var bg = AddImage(go, _chromeHudPlayer ?? _chromeHudPill ?? _pill128,
            (_chromeHudPlayer != null || _chromeHudPill != null) ? Color.white : Hex("#0F1421", 0.88f),
            Image.Type.Sliced);
        bg.raycastTarget = false;
        bg.preserveAspect = false;

        // Score circle (left)
        var circle = MakeChild(go.transform, "ScoreCircle");
        Center(circle, new Vector2(-210, 0), new Vector2(88, 88));
        AddImage(circle, _chromeHudScore ?? _circle128, _chromeHudScore != null ? Color.white : Gold, Image.Type.Simple).raycastTarget = false;
        var scoreGO = MakeChild(circle.transform, "Score");
        Center(scoreGO, Vector2.zero, new Vector2(88, 88));
        var scoreTMP = AddTMP(scoreGO, "0", 40, _fontBold, Hex("#0A0A0A"), TextAlignmentOptions.Center);
        scoreTMP.enableWordWrapping = false;

        // Player name (right of score, left-aligned — avoids center overlap)
        var nameGO = MakeChild(go.transform, "PlayerName");
        Center(nameGO, new Vector2(20, 22), new Vector2(280, 32));
        var nameTMP = AddTMP(nameGO, "PLAYER", 22, _fontBold, TextWhite, TextAlignmentOptions.Left);
        nameTMP.enableWordWrapping = false;
        nameTMP.overflowMode = TextOverflowModes.Overflow;

        // Health bar — inset from gold rim of hud_shell_player
        var hpBg = MakeChild(go.transform, "HealthBar");
        Center(hpBg, new Vector2(20, -8), new Vector2(300, 18));
        AddImage(hpBg, _pillBar, Hex("#0A0C15"), Image.Type.Sliced).raycastTarget = false;
        var hpFill = MakeChild(hpBg.transform, "Fill");
        var hpRT = hpFill.GetComponent<RectTransform>();
        hpRT.anchorMin = Vector2.zero; hpRT.anchorMax = Vector2.one;
        hpRT.offsetMin = hpRT.offsetMax = Vector2.zero;
        AddImage(hpFill, _hpFull, TextWhite, Image.Type.Simple).raycastTarget = false;

        // Health text
        var hpTextGO = MakeChild(hpBg.transform, "HealthText");
        Stretch(hpTextGO);
        AddTMP(hpTextGO, "100 / 100", 14, _fontBold, new Color(1, 1, 1, 0.85f), TextAlignmentOptions.Center);

        // Avatar slot — portraits from Wave F when present
        var avatar = MakeChild(go.transform, "AvatarSlot");
        Center(avatar, new Vector2(220, 0), new Vector2(72, 72));
        var avImg = AddImage(avatar, _avatarP1, _avatarP1 != null ? Color.white : new Color(1, 1, 1, 0.08f));
        avImg.preserveAspect = true;
        avImg.raycastTarget = false;
        if (_avatarP1 == null)
            avatar.SetActive(false);

        return go;
    }

    /// <summary>Flip P1 left-score layout into P2 right-score layout (outer medal / inner portrait).</summary>
    static void MirrorHUDPlayerPanel(Transform panel)
    {
        if (panel == null) return;

        void FlipX(string childName, float x)
        {
            var t = panel.Find(childName);
            if (t == null) return;
            var rt = t.GetComponent<RectTransform>();
            if (rt != null) rt.anchoredPosition = new Vector2(x, rt.anchoredPosition.y);
        }

        FlipX("ScoreCircle", 210f);
        FlipX("AvatarSlot", -220f);
        FlipX("PlayerName", -20f);
        FlipX("HealthBar", -20f);

        var name = panel.Find("PlayerName")?.GetComponent<TextMeshProUGUI>();
        if (name != null) name.alignment = TextAlignmentOptions.Right;
    }

    // ── 13. HUD_WindBadge ────────────────────────────────────────
    static GameObject BuildHUDWindBadge()
    {
        var go = MakeChild(null, "HUD_WindBadge");
        Center(go, Vector2.zero, new Vector2(260, 56));

        var bg = AddImage(go, _chromeHudWind ?? _pill128,
            _chromeHudWind != null ? Color.white : Hex("#0F1421", 0.94f),
            Image.Type.Sliced);
        bg.raycastTarget = false;

        var windLabel = MakeChild(go.transform, "WindLabel");
        Center(windLabel, new Vector2(-70, 0), new Vector2(80, 28));
        var windTMP = AddTMP(windLabel, "WIND", 16, _fontBold, TextDim, TextAlignmentOptions.Center);
        windTMP.characterSpacing = 2;

        var arrowGO = MakeChild(go.transform, "WindArrow");
        Center(arrowGO, new Vector2(10, 0), new Vector2(36, 28));
        if (_iconWindArrow != null)
        {
            var arrowImg = AddImage(arrowGO, _iconWindArrow, Gold);
            arrowImg.preserveAspect = true;
            arrowImg.raycastTarget = false;
        }
        else
        {
            AddTMP(arrowGO, "→", 26, _fontBold, Gold, TextAlignmentOptions.Center);
        }

        var valueGO = MakeChild(go.transform, "WindValue");
        Center(valueGO, new Vector2(72, 0), new Vector2(72, 28));
        AddTMP(valueGO, "0.0", 20, _fontMedium, Success, TextAlignmentOptions.Center);

        return go;
    }

    // ── 14. HUD_ChargeMeter ─────────────────────────────────────
    // hud_shell_charge.png is 512×138 (aspect ≈ 3.71). Keep that ratio at 720×194 so
    // 9-slice preserves the gold rim, recessed well and tick marks.
    static GameObject BuildHUDChargeMeter()
    {
        // The painted shell is authored at 720x194 with its trough at 528x28, y -6. The meter now
        // ships smaller and corner-anchored, so every inner number scales by k — matching
        // GameUISetup.ChargeShellScale, which re-derives the same geometry at runtime.
        Vector2 shell = UIDesignSystem.ChargeMeterSize;
        float k = shell.x / 720f;
        float wellW = 528f * k;
        float wellH = 28f * k;
        float wellY = -6f * k;

        var go = MakeChild(null, "HUD_ChargeMeter");
        var goRT = go.GetComponent<RectTransform>();
        goRT.anchorMin = goRT.anchorMax = new Vector2(1, 0);
        goRT.pivot = new Vector2(1, 0);
        goRT.anchoredPosition = new Vector2(-28, 28);
        goRT.sizeDelta = shell;

        var rootImg = AddImage(go,
            IsChromeShell(_chargeMeter) ? _chargeMeter : _pillBar,
            IsChromeShell(_chargeMeter) ? Color.white : Hex("#1E2236", 0.96f),
            Image.Type.Sliced);
        rootImg.raycastTarget = false;

        // Label in the shell's top chrome band. Boxes scale with the shell, point sizes do not
        // go below 13 — a straight 0.72x scale put CHARGE at 13 and MAX!/RELEASE at 10, which is
        // unreadable on a phone. GameUISetup.ChargeFont applies the same floor at runtime.
        var labelGO = MakeChild(go.transform, "ChargeLabel");
        Center(labelGO, new Vector2(0, 68 * k), new Vector2(280 * k, 28 * k));
        var labelTMP = AddTMP(labelGO, "CHARGE", 13, _fontBold, TextWhite, TextAlignmentOptions.Center);
        labelTMP.characterSpacing = 8;

        // Track — kept for hierarchy compat; disabled when the painted well is present
        var track = MakeChild(go.transform, "Background");
        Center(track, new Vector2(0, wellY), new Vector2(wellW, wellH));
        var trackImg = AddImage(track, _pillBar, Hex("#0A0C15"), Image.Type.Sliced);
        trackImg.raycastTarget = false;
        if (IsChromeShell(_chargeMeter))
            trackImg.enabled = false;

        var fillArea = MakeChild(go.transform, "Fill Area");
        Center(fillArea, new Vector2(0, wellY), new Vector2(wellW, wellH));

        // Neutral white pill — ChargeMeterUI tints green→gold→red (never hp_full)
        var fill = MakeChild(fillArea.transform, "Fill");
        var fillRT = fill.GetComponent<RectTransform>();
        fillRT.anchorMin = Vector2.zero; fillRT.anchorMax = new Vector2(1, 1);
        fillRT.offsetMin = fillRT.offsetMax = Vector2.zero;
        var fillImg = AddImage(fill, _pillBar, Color.white);
        fillImg.type = Image.Type.Filled;
        fillImg.fillMethod = Image.FillMethod.Horizontal;
        fillImg.fillOrigin = (int)Image.OriginHorizontal.Left;
        fillImg.raycastTarget = false;

        var tipGO = MakeChild(go.transform, "TipMarker");
        Center(tipGO, new Vector2(-wellW * 0.5f, wellY + wellH * 0.5f + 2f), new Vector2(24, 20) * k);
        var tipTMP = AddTMP(tipGO, "▼", 13, _fontBold, TextWhite, TextAlignmentOptions.Center);
        tipTMP.raycastTarget = false;
        tipGO.SetActive(false);

        var slider = go.AddComponent<Slider>();
        slider.fillRect = fillRT;
        slider.minValue = 0; slider.maxValue = 1;
        slider.value = 0;
        slider.direction = Slider.Direction.LeftToRight;
        slider.interactable = false;

        var releaseGO = MakeChild(go.transform, "ReleaseToFireLabel");
        Center(releaseGO, new Vector2(0, 110 * k), new Vector2(360 * k, 24 * k));
        var relTMP = AddTMP(releaseGO, "RELEASE TO FIRE", 13, _fontBold, TextWhite, TextAlignmentOptions.Center);
        relTMP.characterSpacing = 6;
        releaseGO.SetActive(false);

        var maxGO = MakeChild(go.transform, "MaxChargeLabel");
        SetAnchored(maxGO, new Vector2(1, 0.5f), new Vector2(1, 0.5f),
            new Vector2(0.5f, 0.5f), new Vector2(-84 * k, 8 * k), new Vector2(120 * k, 24 * k));
        var maxTMP = AddTMP(maxGO, "MAX!", 13, _fontBold, Danger, TextAlignmentOptions.Right);
        maxTMP.characterSpacing = 2;
        maxGO.SetActive(false);

        return go;
    }

    // ── 14b. HUD fire button ────────────────────────────────────
    // Bottom-left thumb action: hold to draw, release to fire. Gold ring + dark disc is the HUD's
    // own round-chrome language (score medal, pause button), with gold marking the one interactive
    // element on the play field. Mirrored by GameUISetup.EnsureFireButton() for baked scenes.
    static void BuildHUDFireButton(Transform parent)
    {
        var go = MakeChild(parent, "FireBtn");
        Vector2 size = UIDesignSystem.FireBtnSize;
        SetAnchored(go, new Vector2(0, 0), new Vector2(0, 0),
            new Vector2(0, 0), new Vector2(28, 28), size);

        var ring = AddImage(go, _circle128, Gold, Image.Type.Simple);
        ring.raycastTarget = true;

        // "Disc", not "Fill" — CLChromePolish hides children named Fill when swapping in a shell.
        var disc = MakeChild(go.transform, "Disc");
        StretchWithPadding(disc, 6);
        AddImage(disc, _circle128, Hex("#141A29", 0.96f), Image.Type.Simple).raycastTarget = false;

        if (_iconBow != null)
        {
            var icon = MakeChild(go.transform, "Icon");
            Center(icon, new Vector2(0, 12), new Vector2(84, 84));
            var iconImg = AddImage(icon, _iconBow, TextWhite);
            iconImg.preserveAspect = true;
            iconImg.raycastTarget = false;
        }

        var caption = MakeChild(go.transform, "Caption");
        Center(caption, new Vector2(0, -50), new Vector2(150, 26));
        var capTMP = AddTMP(caption, "HOLD", 18, _fontBold, new Color(1f, 1f, 1f, 0.8f),
            TextAlignmentOptions.Center);
        capTMP.characterSpacing = 6;
        capTMP.raycastTarget = false;

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = ring;
        btn.transition = Selectable.Transition.ColorTint;
        go.AddComponent<HudFireButton>();
    }

    // ── 15. RewardsStrip ────────────────────────────────────────
    // Vector plate recipe (DESIGN_CONSISTENCY): Stroke rim + inset Fill — never panel_shell_*.
    static GameObject BuildRewardsStrip()
    {
        var go = MakeChild(null, "RewardsStrip");
        Center(go, Vector2.zero, new Vector2(1040, 140));

        // Hairline rim (white @ 30%)
        var stroke = MakeChild(go.transform, "Stroke");
        Stretch(stroke);
        AddImage(stroke, _rounded32 ?? _rounded24, new Color(1, 1, 1, 0.30f), Image.Type.Sliced)
            .raycastTarget = false;

        // Dark plate inset — matches board gPanel
        var fill = MakeChild(go.transform, "Fill");
        StretchWithPadding(fill, 3);
        AddImage(fill, _rounded32 ?? _rounded24, Hex("#1F2438", 0.96f), Image.Type.Sliced)
            .raycastTarget = false;

        // Coin icon
        var coinIcon = MakeChild(go.transform, "CoinIcon");
        Center(coinIcon, new Vector2(-438, 18), new Vector2(40, 40));
        var coinImg = AddImage(coinIcon, _iconCoin, TextWhite);
        coinImg.preserveAspect = true; coinImg.raycastTarget = false;

        // Coins value
        var coinsVal = MakeChild(go.transform, "CoinsValue");
        Center(coinsVal, new Vector2(-230, 18), new Vector2(420, 72));
        var coinsTMP = AddTMP(coinsVal, "+0", 58, _fontBold, Gold, TextAlignmentOptions.Center);
        coinsTMP.enableWordWrapping = false;

        // Coins label
        var coinsLbl = MakeChild(go.transform, "CoinsLabel");
        Center(coinsLbl, new Vector2(-230, -36), new Vector2(420, 34));
        var clTMP = AddTMP(coinsLbl, "COINS   •   0 TOTAL", 23, _fontBold, TextDim, TextAlignmentOptions.Center);
        clTMP.characterSpacing = 4;

        // Divider
        var divider = MakeChild(go.transform, "Divider");
        Center(divider, Vector2.zero, new Vector2(2, 84));
        AddImage(divider, null, new Color(1, 1, 1, 0.12f)).raycastTarget = false;

        // XP badge icon (spec 08) — mirrors the coin icon on the left half
        var xpIcon = MakeChild(go.transform, "XpIcon");
        Center(xpIcon, new Vector2(60, 18), new Vector2(40, 40));
        var xpIconImg = AddImage(xpIcon, _iconXp ?? _circle128, TextWhite);
        xpIconImg.preserveAspect = true; xpIconImg.raycastTarget = false;

        // Level value
        var levelVal = MakeChild(go.transform, "LevelValue");
        Center(levelVal, new Vector2(280, 24), new Vector2(400, 50));
        var lvlTMP = AddTMP(levelVal, "LEVEL 1", 38, _fontBold, TextWhite, TextAlignmentOptions.Center);
        lvlTMP.characterSpacing = 4;

        // XP bar
        var xpBg = MakeChild(go.transform, "XpBarBG");
        Center(xpBg, new Vector2(250, -32), new Vector2(380, 16));
        AddImage(xpBg, _pillBar, new Color(1, 1, 1, 0.12f), Image.Type.Sliced).raycastTarget = false;

        var xpFill = MakeChild(xpBg.transform, "XpFill");
        var xpRT = xpFill.GetComponent<RectTransform>();
        xpRT.anchorMin = Vector2.zero; xpRT.anchorMax = new Vector2(0.5f, 1);
        xpRT.offsetMin = xpRT.offsetMax = Vector2.zero;
        AddImage(xpFill, _btnGold ?? _pillBar, Gold, Image.Type.Sliced).raycastTarget = false;

        // XP text
        var xpText = MakeChild(xpBg.transform, "XpText");
        Stretch(xpText);
        AddTMP(xpText, "0 / 100 XP", 14, _fontBold, new Color(1, 1, 1, 0.85f), TextAlignmentOptions.Center);

        return go;
    }

    // ── 16. ResultCard ──────────────────────────────────────────
    // Vector plate recipe — Stroke rim + inset Fill (never panel_shell_* / gold wash stroke).
    static GameObject BuildResultCard()
    {
        var go = MakeChild(null, "ResultCard");
        Center(go, Vector2.zero, new Vector2(960, 240));

        // Soft drop
        // Stretched (not fixed-size) so it follows the card when UIManager shrinks it to the
        // 280x190 results medal — a fixed 960x240 shadow bled across both duel cards.
        var shadow = MakeChild(go.transform, "Shadow");
        Stretch(shadow);
        var shadowRT = shadow.GetComponent<RectTransform>();
        shadowRT.offsetMin = new Vector2(0, -8); shadowRT.offsetMax = new Vector2(0, -8);
        AddImage(shadow, _rounded32, new Color(0, 0, 0, 0.35f), Image.Type.Sliced).raycastTarget = false;

        // Hairline rim (white @ 30%)
        var stroke = MakeChild(go.transform, "Stroke");
        Stretch(stroke);
        AddImage(stroke, _rounded32, new Color(1, 1, 1, 0.30f), Image.Type.Sliced).raycastTarget = false;

        // Dark plate
        var fill = MakeChild(go.transform, "Fill");
        StretchWithPadding(fill, 3);
        AddImage(fill, _rounded32, Hex("#1F2438", 0.96f), Image.Type.Sliced).raycastTarget = false;

        // Content
        var content = MakeChild(go.transform, "Content");
        Stretch(content);
        var layout = content.AddComponent<VerticalLayoutGroup>();
        layout.childAlignment = TextAnchor.MiddleCenter;
        layout.spacing = 14;
        layout.childControlWidth = true; layout.childControlHeight = true;
        layout.childForceExpandWidth = true; layout.childForceExpandHeight = false;

        // Label
        var lblGO = MakeChild(content.transform, "Label");
        lblGO.GetComponent<RectTransform>().sizeDelta = new Vector2(0, 32);
        var lblLE = lblGO.AddComponent<LayoutElement>();
        lblLE.preferredHeight = 32; lblLE.flexibleWidth = 1;
        var lblTMP = AddTMP(lblGO, "FINAL SCORE", 24, _fontBold, Gold, TextAlignmentOptions.Center);
        lblTMP.characterSpacing = 6;

        // Score
        var scoreGO = MakeChild(content.transform, "Score");
        scoreGO.GetComponent<RectTransform>().sizeDelta = new Vector2(0, 120);
        var scoreLE = scoreGO.AddComponent<LayoutElement>();
        scoreLE.preferredHeight = 120; scoreLE.flexibleWidth = 1;
        var scoreTMP = AddTMP(scoreGO, "0 — 0", 92, _fontBlack, TextWhite, TextAlignmentOptions.Center);
        scoreTMP.richText = true;
        scoreTMP.enableAutoSizing = false;

        return go;
    }

    // ── 13. DuelCard (results-screen win/lose card, spec 08) ─────
    // 560×448, origin top-left +y down in the spec; converted here to Unity's
    // centered +y-up anchoring (cx = x-280, cy = 224-y) so it can reuse the
    // MakeChild/Center helpers like every other component in this file.
    static GameObject BuildDuelCard(bool winState)
    {
        var go = MakeChild(null, "DuelCard");
        Center(go, Vector2.zero, new Vector2(560, 448));

        Color hairline = winState ? Gold : Hex("#FFFFFF", 0.18f);
        float hairlineWidth = winState ? 4f : 3f;

        // Border + inset fill — same ring trick BuildCharacterCard uses: a full-rect
        // Border shows as a thin frame because Inner is padded in from it.
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded32, hairline, Image.Type.Sliced).raycastTarget = false;

        var inner = MakeChild(go.transform, "Inner");
        StretchWithPadding(inner, hairlineWidth);
        AddImage(inner, _rounded32, winState ? BgPanel : BgPanelDeep, Image.Type.Sliced).raycastTarget = true;

        if (winState)
        {
            // cardSheen — faint top highlight so the win plate doesn't read flat.
            var sheen = MakeChild(inner.transform, "Sheen");
            Center(sheen, new Vector2(0, 120), new Vector2(552, 200));
            AddImage(sheen, _rounded32, Hex("#FFFFFF", 0.05f), Image.Type.Sliced).raycastTarget = false;

            // Winner wash — soft gold radial glow behind the avatar, win only.
            var wash = MakeChild(inner.transform, "WinnerWash");
            Center(wash, new Vector2(0, 74), new Vector2(460, 330));
            AddImage(wash, _circle128, Hex("#FFD933", 0.16f), Image.Type.Simple).raycastTarget = false;
        }

        // Avatar well — c(280,140) r78 in spec-local coords → cx 0, cy 84.
        var avatarWell = MakeChild(inner.transform, "AvatarWell");
        Center(avatarWell, new Vector2(0, 84), new Vector2(162, 162));
        var avatarGroup = avatarWell.AddComponent<CanvasGroup>();
        avatarGroup.alpha = winState ? 1f : 0.62f; // spec: lose group @62%

        var avatarRing = MakeChild(avatarWell.transform, "Ring");
        Stretch(avatarRing);
        AddImage(avatarRing, _circle128, winState ? Gold : Hex("#6B7386"), Image.Type.Simple).raycastTarget = false;

        var avatarBacking = MakeChild(avatarWell.transform, "Backing");
        Center(avatarBacking, Vector2.zero, new Vector2(156, 156));
        AddImage(avatarBacking, _circle128, winState ? Hex("#FFD933", 0.10f) : BgPanelDeep, Image.Type.Simple).raycastTarget = false;

        var avatarArt = MakeChild(avatarWell.transform, "Art");
        Center(avatarArt, Vector2.zero, new Vector2(140, 140));
        // Unity UI has no feColorMatrix saturate() equivalent; a flat grey tint on the
        // Image color approximates the spec's "saturate 0.12" desaturation on the lose card.
        var artImg = AddImage(avatarArt, null, winState ? Color.white : Hex("#9A9FAC"));
        artImg.preserveAspect = true;
        artImg.raycastTarget = false;

        // Trophy badge — c(335,85) r28 → cx 55, cy 139. Win only.
        if (winState)
        {
            var trophy = MakeChild(inner.transform, "TrophyBadge");
            Center(trophy, new Vector2(55, 139), new Vector2(62, 62));
            AddImage(trophy, _circle128, Gold, Image.Type.Simple).raycastTarget = false;

            var trophyDisc = MakeChild(trophy.transform, "Disc");
            Center(trophyDisc, Vector2.zero, new Vector2(56, 56));
            AddImage(trophyDisc, _circle128, Hex("#141A29"), Image.Type.Simple).raycastTarget = false;

            if (_iconTrophy != null)
            {
                var trophyIcon = MakeChild(trophy.transform, "Icon");
                Center(trophyIcon, Vector2.zero, new Vector2(36, 36));
                AddImage(trophyIcon, _iconTrophy, Gold, Image.Type.Simple).preserveAspect = true;
            }
        }

        // Name — (280,284) → cx 0, cy -60.
        var nameGO = MakeChild(inner.transform, "Name");
        Center(nameGO, new Vector2(0, -60), new Vector2(520, 60));
        var nameTMP = AddTMP(nameGO, "PLAYER", 46, _fontExtraBold,
            winState ? TextWhite : Hex("#FFFFFF", 0.55f), TextAlignmentOptions.Center);
        nameTMP.characterSpacing = 3;

        // Tagline — (280,318) → cx 0, cy -94.
        var tagGO = MakeChild(inner.transform, "Tagline");
        Center(tagGO, new Vector2(0, -94), new Vector2(520, 32));
        AddTMP(tagGO, "", 18, _fontMedium,
            winState ? Hex("#FFFFFF", 0.60f) : Hex("#FFFFFF", 0.35f), TextAlignmentOptions.Center)
            .characterSpacing = 2;

        // Divider — x 60→500 @ y346 → cx 0 width 440, cy -122.
        var divider = MakeChild(inner.transform, "Divider");
        Center(divider, new Vector2(0, -122), new Vector2(440, 2));
        AddImage(divider, null, winState ? Hex("#FFFFFF", 0.12f) : Hex("#FFFFFF", 0.10f)).raycastTarget = false;

        // Stat rows — y386 / y424 → cy -162 / -200. Reuses the CharacterCard stat-bar
        // helper; runtime binding (UIManager) overwrites the placeholder "7 / 10" values.
        Color speedFill = winState ? Gold : Hex("#4A5168");
        Color powerFill = winState ? Success : Hex("#4A5168");
        BuildStatBar(inner.transform, "Speed", new Vector2(0, -162), speedFill);
        BuildStatBar(inner.transform, "Power", new Vector2(0, -200), powerFill);

        // Ribbon — local (160,-26) 240×52 → center (280,0) → cx 0, cy 224 (card's top edge).
        var ribbon = MakeChild(go.transform, "Ribbon");
        Center(ribbon, new Vector2(0, 224), new Vector2(240, 52));
        Color ribbonStroke = winState ? Hex("#FFFFFF", 0.45f) : Hex("#F23F3F", 0.75f);
        Color ribbonFill = winState ? Gold : Hex("#241726");
        AddImage(ribbon, _pill128 ?? _rounded32, ribbonStroke, Image.Type.Sliced).raycastTarget = false;

        var ribbonFillGO = MakeChild(ribbon.transform, "Fill");
        StretchWithPadding(ribbonFillGO, winState ? 2.5f : 3f);
        AddImage(ribbonFillGO, _pill128 ?? _rounded32, ribbonFill, Image.Type.Sliced).raycastTarget = false;

        var ribbonLabelGO = MakeChild(ribbonFillGO.transform, "Label");
        Stretch(ribbonLabelGO);
        var ribbonTMP = AddTMP(ribbonLabelGO, winState ? "WINNER" : "DEFEATED",
            winState ? 26 : 24, _fontBlack,
            winState ? Hex("#141A29") : Hex("#FF8A8A"), TextAlignmentOptions.Center);
        ribbonTMP.characterSpacing = winState ? 5 : 4;

        return go;
    }

    // ══════════════════════════════════════════════════════════════
    //  SCREEN PREFAB BUILDERS
    // ══════════════════════════════════════════════════════════════

    // ── Screen_MainMenu ─────────────────────────────────────────
    static GameObject BuildScreenMainMenu()
    {
        var go = MakeChild(null, "Screen_MainMenu");
        Stretch(go);

        // Background
        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _menuBg ?? _bgSkyMenu, TextWhite);
        if (bgImg.sprite == null) bgImg.color = BgSkyMid;
        bgImg.raycastTarget = false;

        // Safe area
        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // Logo emblem (Pack C) above wordmark
        var logoGO = MakeChild(safe.transform, "LogoEmblem");
        SetAnchored(logoGO, new Vector2(0.5f, 1), new Vector2(0.5f, 1),
            new Vector2(0.5f, 1), new Vector2(0, -36), new Vector2(220, 220));
        if (_logoEmblem != null)
        {
            var logoImg = AddImage(logoGO, _logoEmblem, TextWhite);
            logoImg.preserveAspect = true;
            logoImg.raycastTarget = false;
        }
        logoGO.AddComponent<Bob>().amplitude = 8;

        // Title
        var titleGO = MakeChild(safe.transform, "Title");
        SetAnchored(titleGO, new Vector2(0.5f, 1), new Vector2(0.5f, 1),
            new Vector2(0.5f, 1), new Vector2(0, -250), new Vector2(1600, 160));
        var titleTMP = AddTMP(titleGO, "STICK ARCHER", 120, _fontExtraBold, Gold, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 8;
        titleTMP.enableVertexGradient = true;
        titleTMP.colorGradient = new VertexGradient(GoldTitle, GoldTitle, GoldStroke, GoldStroke);

        // Subtitle — larger / brighter so it reads under the gold wordmark
        var subGO = MakeChild(safe.transform, "Subtitle");
        SetAnchored(subGO, new Vector2(0.5f, 1), new Vector2(0.5f, 1),
            new Vector2(0.5f, 1), new Vector2(0, -380), new Vector2(1400, 56));
        var subTMP = AddTMP(subGO, "BATTLE OF THE BOWS", 34, _fontMedium, new Color(1, 1, 1, 0.88f), TextAlignmentOptions.Center);
        subTMP.characterSpacing = 12;

        // Play button — single CTA; matchmaking decides human vs bot.
        var onlineGO = MakeChild(safe.transform, "PlayOnlineButton");
        Center(onlineGO, new Vector2(0, -40), new Vector2(640, 160));
        // Text-only CTA — break-the-frame play glyph sat outside the blue shell.
        BuildInlineGradientButton(onlineGO, _btnPrimary, "PLAY", null);

        // Connection-status line (optional; lobby owns searching status now)
        var statusGO = MakeChild(safe.transform, "StatusText");
        Center(statusGO, new Vector2(0, -180), new Vector2(900, 44));
        AddTMP(statusGO, "", 26, _fontMedium, new Color(1, 1, 1, 0.75f), TextAlignmentOptions.Center);

        // Gear button (top-left)
        var gearGO = MakeChild(safe.transform, "GearButton");
        SetAnchored(gearGO, new Vector2(0, 1), new Vector2(0, 1),
            new Vector2(0, 1), new Vector2(60, -60), new Vector2(96, 96));
        BuildInlineIconButton(gearGO, _iconGear);

        // Profile badge slot (top-right) — Free Coins chip sits under it at runtime
        AddProfileBadgeTopRight(safe.transform);

        // Footers
        var flGO = MakeChild(safe.transform, "FooterLeft");
        SetAnchored(flGO, Vector2.zero, Vector2.zero, Vector2.zero, new Vector2(40, 30), new Vector2(420, 30));
        AddTMP(flGO, "v1.0.0", 20, _fontRegular ?? _fontMedium, new Color(1, 1, 1, 0.25f), TextAlignmentOptions.Left);

        var frGO = MakeChild(safe.transform, "FooterRight");
        SetAnchored(frGO, new Vector2(1, 0), new Vector2(1, 0), new Vector2(1, 0),
            new Vector2(-40, 30), new Vector2(420, 30));
        AddTMP(frGO, "© Stick Archer 2026", 20, _fontRegular ?? _fontMedium, new Color(1, 1, 1, 0.25f), TextAlignmentOptions.Right);

        return go;
    }

    // ── Screen_CharacterSelect ──────────────────────────────────
    static GameObject BuildScreenCharacterSelect()
    {
        var go = MakeChild(null, "Screen_CharacterSelect");
        Stretch(go);

        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _menuBg ?? _bgSkyMenu, TextWhite);
        if (bgImg.sprite == null) bgImg.color = BgSkyMid;
        bgImg.raycastTarget = false;

        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // Title
        var titleGO = MakeChild(safe.transform, "Title");
        Center(titleGO, new Vector2(0, 410), new Vector2(1500, 90));
        var titleTMP = AddTMP(titleGO, "CHOOSE YOUR ARCHER", 56, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 6;

        // Subtitle
        var subGO = MakeChild(safe.transform, "Subtitle");
        Center(subGO, new Vector2(0, 358), new Vector2(1400, 40));
        AddTMP(subGO, "Each archer plays differently — pick the one that suits you",
            22, _fontMedium, TextDim, TextAlignmentOptions.Center);

        // Back button
        var backGO = MakeChild(safe.transform, "BackButton");
        SetAnchored(backGO, new Vector2(0, 1), new Vector2(0, 1),
            new Vector2(0.5f, 0.5f), new Vector2(110, -90), new Vector2(96, 96));
        BuildInlineIconButton(backGO, _iconBack);

        // Card slots (left and right)
        var card0 = MakeChild(safe.transform, "CardSlot0");
        Center(card0, new Vector2(-430, -30), new Vector2(620, 680));

        var card1 = MakeChild(safe.transform, "CardSlot1");
        Center(card1, new Vector2(430, -30), new Vector2(620, 680));

        // VS circle — anchored mid between cards
        BuildVSCircle(safe.transform, new Vector2(0, -10));

        // Confirm button
        var confirmGO = MakeChild(safe.transform, "ConfirmButton");
        Center(confirmGO, new Vector2(0, -450), new Vector2(580, 100));
        BuildInlineGradientButton(confirmGO, _btnPrimary, "CONFIRM SELECTION", null);

        // Profile badge (spec 02: top-right)
        AddProfileBadgeTopRight(safe.transform);

        return go;
    }

    // ── Screen_Lobby ────────────────────────────────────────────
    static GameObject BuildScreenLobby()
    {
        var go = MakeChild(null, "Screen_Lobby");
        Stretch(go);

        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _menuBg ?? _bgSkyMenu, TextWhite);
        if (bgImg.sprite == null) bgImg.color = BgSkyMid;
        bgImg.raycastTarget = true; // block clicks behind

        // No watermark: the cards cover all of it but the "AI" between them, which read as
        // a stray glyph behind the VS circle (UI_AUDIT L-7).

        // Safe area — everything interactive goes under it; the backdrop stays full-bleed.
        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // Title
        var titleGO = MakeChild(safe.transform, "Title");
        Center(titleGO, new Vector2(0, 380), new Vector2(1400, 90));
        var titleTMP = AddTMP(titleGO, "FINDING OPPONENT", 60, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 6;

        // Subtitle (spec 04: brand tagline under the title)
        var lobbySubGO = MakeChild(safe.transform, "Subtitle");
        Center(lobbySubGO, new Vector2(0, 330), new Vector2(1200, 36));
        var lobbySubTMP = AddTMP(lobbySubGO, "BATTLE OF THE BOWS", 22, _fontMedium,
            new Color(1, 1, 1, 0.5f), TextAlignmentOptions.Center);
        lobbySubTMP.characterSpacing = 10;

        // Status
        var statusGO = MakeChild(safe.transform, "StatusText");
        Center(statusGO, new Vector2(0, 285), new Vector2(1000, 50));
        AddTMP(statusGO, "Connecting...", 30, _fontMedium, new Color(1, 1, 1, 0.7f), TextAlignmentOptions.Center);

        // Player card slots — reuse the Character Select card frame so Lobby doesn't
        // show bare empty rects while waiting to find an opponent.
        var youCard = BuildCharacterCard();
        youCard.name = "YouCardSlot";
        youCard.transform.SetParent(safe.transform, false);
        Center(youCard, new Vector2(-380, -40), new Vector2(560, 640));
        youCard.transform.Find("CheckBadge")?.gameObject.SetActive(false);
        youCard.transform.Find("LockOverlay")?.gameObject.SetActive(false);
        ShowLobbyCardShell(youCard);

        var oppCard = BuildCharacterCard();
        oppCard.name = "OpponentCardSlot";
        oppCard.transform.SetParent(safe.transform, false);
        Center(oppCard, new Vector2(380, -40), new Vector2(560, 640));
        oppCard.transform.Find("CheckBadge")?.gameObject.SetActive(false);
        oppCard.transform.Find("LockOverlay")?.gameObject.SetActive(false);
        ShowLobbyCardShell(oppCard);
        // Unknown player — no SPEED / POWER rows (UI_AUDIT L-8).
        foreach (var stat in new[] { "SpeedLabel", "SpeedBar", "SpeedValue",
                                     "PowerLabel", "PowerBar", "PowerValue" })
            oppCard.transform.Find("Inner/" + stat)?.gameObject.SetActive(false);
        // Opponent's identity isn't known until matched — show a searching state by default.
        var oppNameTMP = oppCard.transform.Find("Inner/Name")?.GetComponent<TextMeshProUGUI>();
        if (oppNameTMP != null) oppNameTMP.text = "SEARCHING...";
        var oppTaglineTMP = oppCard.transform.Find("Inner/Tagline")?.GetComponent<TextMeshProUGUI>();
        if (oppTaglineTMP != null) oppTaglineTMP.text = "";

        // Spinning search arc over the opponent card's art area (spec 04)
        var oppInner = oppCard.transform.Find("Inner");
        if (oppInner != null)
        {
            var spinnerGO = MakeChild(oppInner, "SearchSpinner");
            Center(spinnerGO, new Vector2(0, 110), new Vector2(96, 96));
            var spinnerImg = AddImage(spinnerGO, _iconSpinner ?? _circle128, Gold, Image.Type.Simple);
            spinnerImg.preserveAspect = true;
            spinnerImg.raycastTarget = false;
            spinnerGO.AddComponent<UISpinner>();
        }

        // VS circle
        BuildVSCircle(safe.transform, new Vector2(0, -40));

        // Cancel button
        var cancelGO = MakeChild(safe.transform, "CancelButton");
        Center(cancelGO, new Vector2(0, -430), new Vector2(520, 120));
        BuildInlineGradientButton(cancelGO, _btnDanger, "CANCEL SEARCH", null);

        // Profile badge (spec 04: top-right)
        AddProfileBadgeTopRight(safe.transform);

        return go;
    }

    /// <summary>
    /// Lobby cards have no selection state, so the Border and Inner fills that sit on top of
    /// the painted CardBg shell only hide it (UI_AUDIT L-6). Keep them when there is no painted
    /// shell — they are the fallback look. Mirrors MatchmakingScreen.RevealCardShell.
    /// </summary>
    static void ShowLobbyCardShell(GameObject card)
    {
        if (_chromeCard == null) return;
        var border = card.transform.Find("Border")?.GetComponent<Image>();
        if (border != null) border.enabled = false;
        var inner = card.transform.Find("Inner")?.GetComponent<Image>();
        if (inner != null) inner.enabled = false;
    }

    // ── Screen_GameHUD ──────────────────────────────────────────
    static GameObject BuildScreenGameHUD()
    {
        var go = MakeChild(null, "Screen_GameHUD");
        Stretch(go);

        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // P1 HUD (top-left)
        var p1 = MakeChild(safe.transform, "P1Hud");
        SetAnchored(p1, new Vector2(0, 1), new Vector2(0, 1),
            new Vector2(0, 1), new Vector2(20, -20), new Vector2(540, 120));
        var p1Panel = BuildHUDPlayerPanel();
        p1Panel.transform.SetParent(p1.transform, false);
        Center(p1Panel, Vector2.zero, new Vector2(540, 120));
        var p1Name = p1Panel.transform.Find("PlayerName")?.GetComponent<TextMeshProUGUI>();
        if (p1Name != null) p1Name.text = "YOU";

        // P2 HUD (top-right)
        var p2 = MakeChild(safe.transform, "P2Hud");
        SetAnchored(p2, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), new Vector2(-20, -20), new Vector2(540, 120));
        var p2Panel = BuildHUDPlayerPanel();
        p2Panel.transform.SetParent(p2.transform, false);
        Center(p2Panel, Vector2.zero, new Vector2(540, 120));
        MirrorHUDPlayerPanel(p2Panel.transform);
        var p2Name = p2Panel.transform.Find("PlayerName")?.GetComponent<TextMeshProUGUI>();
        if (p2Name != null) p2Name.text = "RIVAL";

        // Round badge (top center)
        var roundGO = MakeChild(safe.transform, "RoundBadge");
        SetAnchored(roundGO, new Vector2(0.5f, 1), new Vector2(0.5f, 1),
            new Vector2(0.5f, 1), new Vector2(0, -16), new Vector2(168, 52));
        AddImage(roundGO, _pill128, Hex("#0F1421", 0.94f), Image.Type.Sliced).raycastTarget = false;
        var roundNum = MakeChild(roundGO.transform, "RoundNumber");
        Center(roundNum, new Vector2(0, 8), new Vector2(140, 28));
        AddTMP(roundNum, "1 / 5", 22, _fontBold, TextWhite, TextAlignmentOptions.Center);
        var roundLbl = MakeChild(roundGO.transform, "RoundLabel");
        Center(roundLbl, new Vector2(0, -12), new Vector2(140, 18));
        var rlTMP = AddTMP(roundLbl, "ROUND", 12, _fontBold, TextDim, TextAlignmentOptions.Center);
        rlTMP.characterSpacing = 2;

        // Pause button (top-right)
        var pauseGO = MakeChild(safe.transform, "PauseBtn");
        SetAnchored(pauseGO, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), new Vector2(-20, -20), new Vector2(88, 88));
        BuildInlineIconButton(pauseGO, _iconPause);

        // No wind badge — removed from the HUD 2026-08-05 (owner direction). WindSystem still
        // applies wind to arrows; HUD_WindBadge stays in the kit but is not placed on a screen.

        // Charge meter (bottom right)
        var chargeGO = BuildHUDChargeMeter();
        chargeGO.name = "ChargeMeter";
        chargeGO.transform.SetParent(safe.transform, false);

        // Fire button (bottom left) — hold to draw, release to fire. GameUISetup.EnsureFireButton
        // builds the same node at runtime for baked scenes; keep the two recipes in step.
        BuildHUDFireButton(safe.transform);

        return go;
    }

    // ── Screen_PauseMenu ────────────────────────────────────────
    static GameObject BuildScreenPauseMenu()
    {
        var go = MakeChild(null, "Screen_PauseMenu");
        Stretch(go);

        // Dim
        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        AddImage(dim, null, new Color(0, 0, 0, 0.7f)).raycastTarget = true;

        var safe = MakeChild(go.transform, "SafeArea");
        Stretch(safe);
        safe.AddComponent<SafeAreaFitter>();

        // Modal
        var modal = MakeChild(safe.transform, "Modal");
        Center(modal, Vector2.zero, new Vector2(680, 720));
        modal.AddComponent<CanvasGroup>();

        // Ambient + tight shadow
        var amb = MakeChild(modal.transform, "AmbientShadow");
        Center(amb, new Vector2(0, -14), new Vector2(680, 720) * 1.06f);
        AddImage(amb, _rounded32, new Color(0, 0, 0, 0.22f), Image.Type.Sliced).raycastTarget = false;
        amb.transform.SetAsFirstSibling();
        var sh = MakeChild(modal.transform, "Shadow");
        Center(sh, new Vector2(0, -8), new Vector2(680, 720));
        AddImage(sh, _rounded32, new Color(0, 0, 0, 0.45f), Image.Type.Sliced).raycastTarget = false;

        // Stroke + Wave E modal shell (or panel_bg fallback)
        var stroke = MakeChild(modal.transform, "Stroke");
        Stretch(stroke);
        AddImage(stroke, _rounded32, new Color(1, 1, 1, 0.30f), Image.Type.Sliced).raycastTarget = false;
        if (_chromeModal != null) stroke.SetActive(false);
        var fill = MakeChild(modal.transform, "Background");
        StretchWithPadding(fill, 3);
        Sprite pauseModal = _chromeModal ?? _panelBg ?? _rounded32;
        AddImage(fill, pauseModal, Color.white,
            _chromeModal != null ? Image.Type.Sliced
                : (_panelBg != null ? Image.Type.Simple : Image.Type.Sliced)).raycastTarget = false;

        // Gold accent
        var accent = MakeChild(fill.transform, "TopAccent");
        var aRT = accent.GetComponent<RectTransform>();
        aRT.anchorMin = new Vector2(0, 1); aRT.anchorMax = new Vector2(1, 1);
        aRT.pivot = new Vector2(0.5f, 1); aRT.sizeDelta = new Vector2(-16, 6);
        aRT.anchoredPosition = new Vector2(0, -4);
        AddImage(accent, null, Gold).raycastTarget = false;

        // Pause icon
        var pauseIcon = MakeChild(modal.transform, "PauseIcon");
        Center(pauseIcon, new Vector2(0, 280), new Vector2(72, 72));
        var piImg = AddImage(pauseIcon, _iconPause, Gold);
        piImg.preserveAspect = true; piImg.raycastTarget = false;

        // Title
        var titleGO = MakeChild(modal.transform, "Title");
        Center(titleGO, new Vector2(0, 200), new Vector2(600, 70));
        AddTMP(titleGO, "PAUSED", 48, _fontExtraBold, TextWhite, TextAlignmentOptions.Center).characterSpacing = 5;

        // Subtitle (spec 06)
        var pauseSubGO = MakeChild(modal.transform, "Subtitle");
        Center(pauseSubGO, new Vector2(0, 150), new Vector2(600, 34));
        AddTMP(pauseSubGO, "Take a breath, archer", 22, _fontMedium, TextDim, TextAlignmentOptions.Center);

        // Resume button
        var resumeGO = MakeChild(modal.transform, "ResumeBtn");
        Center(resumeGO, new Vector2(0, 60), new Vector2(540, 100));
        BuildInlineGradientButton(resumeGO, _btnPrimary, "RESUME", _iconPlay);

        // Settings — gold shell + dark label (outline button was white-on-white after polish)
        var settingsGO = MakeChild(modal.transform, "SettingsBtn");
        Center(settingsGO, new Vector2(0, -70), new Vector2(540, 80));
        BuildInlineGradientButton(settingsGO, _btnGold, "SETTINGS", _iconGear);

        // Quit button
        var quitGO = MakeChild(modal.transform, "QuitBtn");
        Center(quitGO, new Vector2(0, -180), new Vector2(540, 80));
        BuildInlineGradientButton(quitGO, _btnDanger, "QUIT TO MENU", _iconExit);

        // Status text
        var statusGO = MakeChild(modal.transform, "StatusText");
        Center(statusGO, new Vector2(0, -300), new Vector2(600, 40));
        AddTMP(statusGO, "Round 1 / 5 · Score 0 — 0 · Tap Resume to continue",
            18, _fontMedium, TextDim, TextAlignmentOptions.Center);

        go.SetActive(false);
        return go;
    }

    // ── Screen_Settings ─────────────────────────────────────────
    static GameObject BuildScreenSettings()
    {
        var go = MakeChild(null, "Screen_Settings");
        Stretch(go);

        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        AddImage(dim, null, new Color(0, 0, 0, 0.92f)).raycastTarget = true;

        var card = MakeChild(go.transform, "Card");
        Center(card, Vector2.zero, new Vector2(800, 980));
        Sprite settingsShell = _chromeModal ?? _rounded32;
        AddImage(card, settingsShell,
            _chromeModal != null ? Color.white : Hex("#161B30"), Image.Type.Sliced);

        // Title
        var titleGO = MakeChild(card.transform, "Title");
        Center(titleGO, new Vector2(0, 420), new Vector2(620, 70));
        AddTMP(titleGO, "SETTINGS", 48, _fontExtraBold, TextWhite, TextAlignmentOptions.Center).characterSpacing = 5;

        // Close button
        var closeGO = MakeChild(card.transform, "CloseBtn");
        Center(closeGO, new Vector2(300, 420), new Vector2(64, 64));
        BuildInlineIconButton(closeGO, _iconClose);

        // Content inset — modal shell gold rim eats ~40px each side
        const float contentW = 620f;

        // Character header + chips (saved pick used by every Play match)
        BuildSectionBanner(card.transform, "CharacterHeader", new Vector2(0, 345), new Vector2(contentW, 48), "CHARACTER",
            icon: _iconBow);
        var advChip = MakeChild(card.transform, "AdventurerChip");
        Center(advChip, new Vector2(-160, 275), new Vector2(260, 64));
        BuildInlineGradientButton(advChip, _btnGold, "ADVENTURER", null);
        var solChip = MakeChild(card.transform, "SoldierChip");
        Center(solChip, new Vector2(160, 275), new Vector2(260, 64));
        BuildInlineGradientButton(solChip, _btnPrimary, "SOLDIER", null);

        // Audio header — muted slate banner (not bright CL blue)
        BuildSectionBanner(card.transform, "AudioHeader", new Vector2(0, 200), new Vector2(contentW, 48), "AUDIO",
            icon: _iconSound);

        // SFX — label + value on one row, full-width slider under
        var sfxLbl = MakeChild(card.transform, "SfxLabel");
        Center(sfxLbl, new Vector2(-200, 140), new Vector2(260, 36));
        AddTMP(sfxLbl, "Sound FX", 26, _fontMedium, TextWhite, TextAlignmentOptions.Left);
        var sfxVal = MakeChild(card.transform, "SfxValue");
        Center(sfxVal, new Vector2(250, 140), new Vector2(120, 36));
        AddTMP(sfxVal, "100%", 26, _fontBold, Gold, TextAlignmentOptions.Right);

        var sfxSlider = MakeChild(card.transform, "SfxSliderSlot");
        Center(sfxSlider, new Vector2(0, 90), new Vector2(contentW, 36));
        BuildInlineSlider(sfxSlider.transform, 1f);

        var musicLbl = MakeChild(card.transform, "MusicLabel");
        Center(musicLbl, new Vector2(-200, 30), new Vector2(260, 36));
        AddTMP(musicLbl, "Music", 26, _fontMedium, TextWhite, TextAlignmentOptions.Left);
        var musicVal = MakeChild(card.transform, "MusicValue");
        Center(musicVal, new Vector2(250, 30), new Vector2(120, 36));
        AddTMP(musicVal, "40%", 26, _fontBold, Gold, TextAlignmentOptions.Right);

        var musicSlider = MakeChild(card.transform, "MusicSliderSlot");
        Center(musicSlider, new Vector2(0, -20), new Vector2(contentW, 36));
        BuildInlineSlider(musicSlider.transform, 0.4f);

        // Vibration toggle (spec 03: required audio-section row)
        BuildInlineToggleRow(card.transform, "Vibration", -80, true);

        // Mute toggle
        BuildInlineToggleRow(card.transform, "Mute", -145, false, "Mute All");

        // Controls header
        BuildSectionBanner(card.transform, "ControlsHeader", new Vector2(0, -220), new Vector2(contentW, 48), "CONTROLS",
            icon: _iconGlobe);

        // Aim Assist
        BuildInlineToggleRow(card.transform, "AimAssist", -285, true, "Aim Assist");

        // Reset progress — inset from shell bottom rim
        var resetGO = MakeChild(card.transform, "ResetBtn");
        Center(resetGO, new Vector2(0, -385), new Vector2(360, 70));
        BuildInlineGradientButton(resetGO, _btnDanger, "RESET PROGRESS", null);

        return go;
    }

    /// <summary>Label + pill toggle row for the settings card. Names follow the existing
    /// convention RuntimeSettings binds against: "{name}Label" / "{name}Toggle" / "Knob".</summary>
    static void BuildInlineToggleRow(Transform card, string name, float y, bool defaultOn, string labelText = null)
    {
        var lbl = MakeChild(card, name + "Label");
        Center(lbl, new Vector2(-200, y), new Vector2(280, 40));
        AddTMP(lbl, labelText ?? name, 26, _fontMedium, TextWhite, TextAlignmentOptions.Left);

        var toggle = MakeChild(card, name + "Toggle");
        Center(toggle, new Vector2(250, y), new Vector2(96, 44));
        var shadow = MakeChild(toggle.transform, "Shadow");
        Center(shadow, new Vector2(0, -3), new Vector2(96, 44));
        AddImage(shadow, _pill128, new Color(0, 0, 0, 0.3f), Image.Type.Sliced).raycastTarget = false;
        AddImage(toggle, _pill128, defaultOn ? Success : Hex("#3A3F52"), Image.Type.Sliced).raycastTarget = true;
        var highlight = MakeChild(toggle.transform, "Highlight");
        var hlRT = highlight.GetComponent<RectTransform>();
        hlRT.anchorMin = new Vector2(0, 0.6f); hlRT.anchorMax = Vector2.one;
        hlRT.offsetMin = hlRT.offsetMax = Vector2.zero;
        AddImage(highlight, null, new Color(1, 1, 1, defaultOn ? 0.15f : 0.12f)).raycastTarget = false;
        var knob = MakeChild(toggle.transform, "Knob");
        Center(knob, new Vector2(defaultOn ? 26 : -26, 0), new Vector2(34, 34));
        AddImage(knob, _circle128, TextWhite, Image.Type.Simple);
    }

    // ── Screen_ResultVictory ────────────────────────────────────
    static GameObject BuildScreenResultVictory()
    {
        var go = MakeChild(null, "Screen_ResultVictory");
        Stretch(go);

        // Background — Pack C victory plate when present
        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _bgVictory, TextWhite);
        if (bgImg.sprite == null) bgImg.color = Hex("#0A0E1C");
        bgImg.raycastTarget = true;

        // Soft vignette (kept subtle over painted plate)
        var glow = MakeChild(go.transform, "ResultGlow");
        Center(glow, new Vector2(0, -40), new Vector2(1800, 1000));
        AddImage(glow, null, new Color(0.08f, 0.13f, 0.28f, _bgVictory != null ? 0.25f : 0.84f)).raycastTarget = false;

        // Confetti slot
        var confetti = MakeChild(go.transform, "VictoryEffects");
        Stretch(confetti);

        // Title — 120pt (spec 08: cards now own the middle band, 200pt left no room)
        var titleGO = MakeChild(go.transform, "Title");
        Center(titleGO, new Vector2(0, 415), new Vector2(1400, 200));
        var titleTMP = AddTMP(titleGO, "VICTORY!", 120, _fontBlack, TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 12;
        titleTMP.enableWordWrapping = false;
        titleTMP.overflowMode = TextOverflowModes.Overflow;
        titleTMP.enableVertexGradient = true;
        titleTMP.colorGradient = new VertexGradient(GoldTitle, Gold, Gold, GoldStroke);
        titleTMP.outlineColor = Hex("#3A2200");
        titleTMP.outlineWidth = 0.24f;

        // YouCard (win) / OpponentCard (lose) — spec 08 duel layout
        var youCard = BuildDuelCard(winState: true);
        youCard.name = "YouCard";
        youCard.transform.SetParent(go.transform, false);
        Center(youCard, new Vector2(-450, 110), new Vector2(560, 448));

        var opponentCard = BuildDuelCard(winState: false);
        opponentCard.name = "OpponentCard";
        opponentCard.transform.SetParent(go.transform, false);
        Center(opponentCard, new Vector2(450, 110), new Vector2(560, 448));

        // Score card — 280×190 medal dropped into the gutter between the two cards
        var scoreCard = MakeChild(go.transform, "ScoreCardSlot");
        Center(scoreCard, new Vector2(0, 110), new Vector2(280, 190));

        // Rewards strip — gap above buttons (UIManager.PolishResultLayout re-places this
        // to 1040×140 at runtime; the values here only matter before that pass runs)
        var rewardsSlot = MakeChild(go.transform, "RewardsSlot");
        Center(rewardsSlot, new Vector2(0, -200), new Vector2(960, 120));

        // Rematch / Menu — bottom row with breathing room under rewards
        var rematchGO = MakeChild(go.transform, "RematchButton");
        var rematchRT = rematchGO.GetComponent<RectTransform>();
        rematchRT.anchorMin = rematchRT.anchorMax = new Vector2(0.5f, 0);
        rematchRT.pivot = new Vector2(0.5f, 0.5f);
        rematchRT.anchoredPosition = new Vector2(-260, 96);
        rematchRT.sizeDelta = new Vector2(460, 100);
        BuildInlineGradientButton(rematchGO, _btnSuccess, "REMATCH", _iconPlay);

        var menuGO = MakeChild(go.transform, "MenuButton");
        var menuRT = menuGO.GetComponent<RectTransform>();
        menuRT.anchorMin = menuRT.anchorMax = new Vector2(0.5f, 0);
        menuRT.pivot = new Vector2(0.5f, 0.5f);
        menuRT.anchoredPosition = new Vector2(260, 96);
        menuRT.sizeDelta = new Vector2(460, 100);
        // Primary shell + white ink — outline button went dark-on-dark after chrome polish.
        BuildInlineGradientButton(menuGO, _btnPrimary, "MAIN MENU", _iconHome);

        return go;
    }

    // ── Screen_ResultDefeat ─────────────────────────────────────
    static GameObject BuildScreenResultDefeat()
    {
        var go = MakeChild(null, "Screen_ResultDefeat");
        Stretch(go);

        // Background — Pack C defeat plate when present
        var bg = MakeChild(go.transform, "Background");
        Stretch(bg);
        var bgImg = AddImage(bg, _bgDefeat, TextWhite);
        if (bgImg.sprite == null) bgImg.color = Hex("#0A060C");
        bgImg.raycastTarget = true;

        // Rain lines (skip when painted plate is present)
        if (_bgDefeat == null)
        {
            var rainRoot = MakeChild(go.transform, "RainLines");
            Stretch(rainRoot);
            float[] xPositions = { 200, 420, 640, 860, 1080, 1300, 1520, 1740 };
            for (int i = 0; i < xPositions.Length; i++)
            {
                var line = MakeChild(rainRoot.transform, "RainLine" + i);
                Center(line, new Vector2(xPositions[i] - 960, 450), new Vector2(1, 220));
                AddImage(line, null, new Color(1, 1, 1, 0.06f)).raycastTarget = false;
                line.GetComponent<RectTransform>().localRotation = Quaternion.Euler(0, 0, -5.2f);
            }
        }

        // Title — 120pt, cool silver, no outline (spec 08)
        var titleGO = MakeChild(go.transform, "Title");
        Center(titleGO, new Vector2(0, 415), new Vector2(1400, 200));
        var titleTMP = AddTMP(titleGO, "DEFEAT", 120, _fontBlack, TextWhite, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 12;
        titleTMP.enableWordWrapping = false;
        titleTMP.overflowMode = TextOverflowModes.Overflow;
        titleTMP.enableVertexGradient = true;
        titleTMP.colorGradient = new VertexGradient(Hex("#E8ECF5"), Hex("#E8ECF5"), Hex("#8C93A6"), Hex("#8C93A6"));
        titleTMP.outlineWidth = 0f;

        // YouCard (lose) / OpponentCard (win) — states swap sides vs. the victory board
        var youCard = BuildDuelCard(winState: false);
        youCard.name = "YouCard";
        youCard.transform.SetParent(go.transform, false);
        Center(youCard, new Vector2(-450, 110), new Vector2(560, 448));

        var opponentCard = BuildDuelCard(winState: true);
        opponentCard.name = "OpponentCard";
        opponentCard.transform.SetParent(go.transform, false);
        Center(opponentCard, new Vector2(450, 110), new Vector2(560, 448));

        var scoreCard = MakeChild(go.transform, "ScoreCardSlot");
        Center(scoreCard, new Vector2(0, 110), new Vector2(280, 190));

        var rewardsSlot = MakeChild(go.transform, "RewardsSlot");
        Center(rewardsSlot, new Vector2(0, -200), new Vector2(960, 120));

        var rematchGO = MakeChild(go.transform, "RematchButton");
        var rematchRT = rematchGO.GetComponent<RectTransform>();
        rematchRT.anchorMin = rematchRT.anchorMax = new Vector2(0.5f, 0);
        rematchRT.pivot = new Vector2(0.5f, 0.5f);
        rematchRT.anchoredPosition = new Vector2(-260, 96);
        rematchRT.sizeDelta = new Vector2(460, 100);
        BuildInlineGradientButton(rematchGO, _btnPrimary, "REMATCH", _iconPlay);

        var menuGO = MakeChild(go.transform, "MenuButton");
        var menuRT = menuGO.GetComponent<RectTransform>();
        menuRT.anchorMin = menuRT.anchorMax = new Vector2(0.5f, 0);
        menuRT.pivot = new Vector2(0.5f, 0.5f);
        menuRT.anchoredPosition = new Vector2(260, 96);
        menuRT.sizeDelta = new Vector2(460, 100);
        BuildInlineGradientButton(menuGO, _btnGold, "MAIN MENU", _iconHome);

        return go;
    }

    // ── Screen_ErrorModal ───────────────────────────────────────
    static GameObject BuildScreenErrorModal()
    {
        var go = MakeChild(null, "Screen_ErrorModal");
        Stretch(go);

        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        AddImage(dim, null, new Color(0, 0, 0, 0.7f)).raycastTarget = true;

        var card = MakeChild(go.transform, "Card");
        Center(card, Vector2.zero, new Vector2(700, 500));
        card.AddComponent<CanvasGroup>();
        Sprite errShell = _chromeModal ?? _rounded32;
        AddImage(card, errShell,
            _chromeModal != null ? Color.white : Hex("#161B30"), Image.Type.Sliced);

        // Top accent (red for errors) — hide when painted shell already has frame
        var accent = MakeChild(card.transform, "TopAccent");
        var aRT = accent.GetComponent<RectTransform>();
        aRT.anchorMin = new Vector2(0, 1); aRT.anchorMax = new Vector2(1, 1);
        aRT.pivot = new Vector2(0.5f, 1); aRT.sizeDelta = new Vector2(-12, 6);
        aRT.anchoredPosition = new Vector2(0, -4);
        AddImage(accent, null, Danger).raycastTarget = false;
        if (_chromeModal != null) accent.SetActive(false);

        // Danger glow behind the warning icon (spec 10)
        var glowGO = MakeChild(card.transform, "WarningGlow");
        Center(glowGO, new Vector2(0, 180), new Vector2(104, 104));
        var glowImg = AddImage(glowGO, _circle128, new Color(Danger.r, Danger.g, Danger.b, 0.22f), Image.Type.Simple);
        glowImg.raycastTarget = false;

        // Warning icon
        var iconGO = MakeChild(card.transform, "WarningIcon");
        Center(iconGO, new Vector2(0, 180), new Vector2(64, 64));
        var iconImg = AddImage(iconGO, _iconWarning, Hex("#F2A11A"));
        iconImg.preserveAspect = true; iconImg.raycastTarget = false;

        // Title
        var titleGO = MakeChild(card.transform, "TitleText");
        Center(titleGO, new Vector2(0, 110), new Vector2(620, 60));
        AddTMP(titleGO, "ERROR", 42, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);

        // Body
        var bodyGO = MakeChild(card.transform, "BodyText");
        Center(bodyGO, new Vector2(0, 10), new Vector2(580, 120));
        var bodyTMP = AddTMP(bodyGO, "Something went wrong.", 24, _fontMedium, new Color(1, 1, 1, 0.75f), TextAlignmentOptions.Center);
        bodyTMP.enableWordWrapping = true;

        // OK button (spec 10: routes back to the menu — back glyph)
        var okGO = MakeChild(card.transform, "OkButton");
        Center(okGO, new Vector2(-150, -180), new Vector2(280, 80));
        BuildInlineGradientButton(okGO, _btnPrimary, "OK", _iconBack);

        // Retry button (inactive by default; spec 10: retry glyph)
        var retryGO = MakeChild(card.transform, "RetryButton");
        Center(retryGO, new Vector2(150, -180), new Vector2(280, 80));
        BuildInlineGradientButton(retryGO, _btnGold, "RETRY", _iconRetry);
        retryGO.SetActive(false);

        go.SetActive(false);
        return go;
    }

    // ── Screen_LevelUp ──────────────────────────────────────────
    static GameObject BuildScreenLevelUp()
    {
        var go = MakeChild(null, "Screen_LevelUp");
        Stretch(go);

        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        AddImage(dim, null, new Color(0, 0, 0, 0.65f)).raycastTarget = true;

        var panel = MakeChild(go.transform, "Panel");
        Center(panel, Vector2.zero, new Vector2(800, 680));
        Sprite levelShell = _chromeModal ?? _rounded32;
        AddImage(panel, levelShell,
            _chromeModal != null ? Color.white : Hex("#202540", 0.99f), Image.Type.Sliced);

        // Gold border — skip when painted shell supplies frame
        var border = MakeChild(panel.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded32, new Color(Gold.r, Gold.g, Gold.b, 0.4f), Image.Type.Sliced).raycastTarget = false;
        if (_chromeModal != null) border.SetActive(false);
        var inner = MakeChild(panel.transform, "Inner");
        StretchWithPadding(inner, 3);
        AddImage(inner, _rounded32, Hex("#202540"), Image.Type.Sliced).raycastTarget = false;
        if (_chromeModal != null) inner.GetComponent<Image>().color = new Color(1f, 1f, 1f, 0f);

        // Gold accent
        var accent = MakeChild(inner.transform, "TopAccent");
        var aRT = accent.GetComponent<RectTransform>();
        aRT.anchorMin = new Vector2(0, 1); aRT.anchorMax = new Vector2(1, 1);
        aRT.pivot = new Vector2(0.5f, 1); aRT.sizeDelta = new Vector2(-12, 8);
        aRT.anchoredPosition = new Vector2(0, -4);
        AddImage(accent, null, Gold).raycastTarget = false;

        // Title
        var titleGO = MakeChild(inner.transform, "Title");
        Center(titleGO, new Vector2(0, 250), new Vector2(720, 100));
        var titleTMP = AddTMP(titleGO, "LEVEL UP!", 72, _fontBlack, GoldTitle, TextAlignmentOptions.Center);
        titleTMP.characterSpacing = 8;
        titleTMP.enableVertexGradient = true;
        titleTMP.colorGradient = new VertexGradient(GoldTitle, GoldTitle, GoldStroke, GoldStroke);

        if (_iconSparkle != null)
        {
            void AddSparkle(string name, Vector2 pos, float size)
            {
                var s = MakeChild(inner.transform, name);
                Center(s, pos, new Vector2(size, size));
                var img = AddImage(s, _iconSparkle, GoldLight);
                img.preserveAspect = true;
                img.raycastTarget = false;
            }
            AddSparkle("SparkleL", new Vector2(-220, 220), 36);
            AddSparkle("SparkleR", new Vector2(220, 210), 28);
            AddSparkle("SparkleB", new Vector2(160, 40), 22);
        }

        // Big level number
        var levelGO = MakeChild(inner.transform, "LevelNumber");
        Center(levelGO, new Vector2(0, 90), new Vector2(400, 200));
        AddTMP(levelGO, "1", 150, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);

        // Sub
        var subGO = MakeChild(inner.transform, "SubText");
        Center(subGO, new Vector2(0, -10), new Vector2(600, 40));
        var subTMP = AddTMP(subGO, "NEW LEVEL REACHED", 22, _fontMedium, new Color(1, 1, 1, 0.5f), TextAlignmentOptions.Center);
        subTMP.characterSpacing = 6;

        // Unlock header (optional)
        var unlockHdr = MakeChild(inner.transform, "UnlockHeader");
        Center(unlockHdr, new Vector2(0, -70), new Vector2(620, 32));
        AddTMP(unlockHdr, "UNLOCKED", 20, _fontBold, Gold, TextAlignmentOptions.Center).characterSpacing = 4;
        unlockHdr.SetActive(false);

        // Unlock text
        var unlockTxt = MakeChild(inner.transform, "UnlockText");
        Center(unlockTxt, new Vector2(0, -108), new Vector2(640, 36));
        AddTMP(unlockTxt, "", 24, _fontMedium, new Color(1, 1, 1, 0.85f), TextAlignmentOptions.Center);
        unlockTxt.SetActive(false);

        // Coin reward pill
        var pill = MakeChild(inner.transform, "RewardPill");
        Center(pill, new Vector2(0, -170), new Vector2(360, 60));
        AddImage(pill, _pill128, new Color(Gold.r, Gold.g, Gold.b, 0.14f), Image.Type.Sliced);
        var coinIcon = MakeChild(pill.transform, "CoinIcon");
        Center(coinIcon, new Vector2(-120, 0), new Vector2(34, 34));
        var cImg = AddImage(coinIcon, _iconCoin ?? _circle128, TextWhite);
        cImg.preserveAspect = true; cImg.raycastTarget = false;
        var rewardTxt = MakeChild(pill.transform, "RewardText");
        Center(rewardTxt, new Vector2(20, 0), new Vector2(280, 50));
        AddTMP(rewardTxt, "+0 COINS", 26, _fontExtraBold, Gold, TextAlignmentOptions.Center);

        // Continue button
        var continueGO = MakeChild(inner.transform, "ContinueButton");
        Center(continueGO, new Vector2(0, -250), new Vector2(560, 80));
        BuildInlineGradientButton(continueGO, _btnPrimary, "CONTINUE", null);

        return go;
    }

    // ── Screen_LoginRewards ─────────────────────────────────────
    static GameObject BuildScreenLoginRewards()
    {
        var go = MakeChild(null, "Screen_LoginRewards");
        Stretch(go);

        var dim = MakeChild(go.transform, "Dim");
        Stretch(dim);
        AddImage(dim, null, new Color(0, 0, 0, 0.65f)).raycastTarget = true;

        // 800×640 — room for twin cards without a dead band under them
        var panel = MakeChild(go.transform, "Panel");
        Center(panel, Vector2.zero, new Vector2(800, 640));
        Sprite panelShell = _chromeModal ?? _rounded32;
        AddImage(panel, panelShell,
            panelShell != null ? Color.white : Hex("#202540", 0.99f), Image.Type.Sliced).raycastTarget = true;

        // Gold accent (fallback chrome — CLChromePolish hides it once the painted
        // modal shell, which has its own frame cap, is swapped in)
        var accent = MakeChild(panel.transform, "TopAccent");
        var aRT = accent.GetComponent<RectTransform>();
        aRT.anchorMin = new Vector2(0, 1); aRT.anchorMax = new Vector2(1, 1);
        aRT.pivot = new Vector2(0.5f, 1); aRT.sizeDelta = new Vector2(-12, 8);
        aRT.anchoredPosition = new Vector2(0, -4);
        AddImage(accent, null, Gold).raycastTarget = false;

        // Title
        var titleGO = MakeChild(panel.transform, "Title");
        Center(titleGO, new Vector2(0, 250), new Vector2(680, 56));
        AddTMP(titleGO, "DAILY REWARDS", 44, _fontBlack, TextWhite, TextAlignmentOptions.Center).characterSpacing = 4;

        // Subtitle — brighter so it reads under the gold frame
        var subGO = MakeChild(panel.transform, "Subtitle");
        Center(subGO, new Vector2(0, 200), new Vector2(680, 32));
        AddTMP(subGO, "Claim free coins and gems", 22, _fontMedium,
            new Color(1f, 1f, 1f, 0.72f), TextAlignmentOptions.Center);

        // Close button
        var closeGO = MakeChild(panel.transform, "CloseButton");
        Center(closeGO, new Vector2(340, 250), new Vector2(56, 56));
        BuildInlineIconButton(closeGO, _iconClose);
        var closeAnim = closeGO.GetComponent<ButtonAnimator>();
        if (closeAnim != null) closeAnim.slideInOnEnable = false;

        // Twin cards — balanced gap, shared vertical center
        BuildRewardCard(panel.transform, "HourlyCard", new Vector2(-200, -30), "HOURLY", Gold, true);
        BuildRewardCard(panel.transform, "TwelveHourCard", new Vector2(200, -30), "12 HOUR", Hex("#6B8CFF"), false);

        return go;
    }

    static void BuildRewardCard(Transform parent, string name, Vector2 pos, string header, Color accent, bool isHourly)
    {
        // Shorter card so header → chest → amounts → claim breathe without a dead footer.
        var card = MakeChild(parent, name);
        Center(card, pos, new Vector2(300, 360));

        var shadow = MakeChild(card.transform, "Shadow");
        Center(shadow, new Vector2(0, -8), new Vector2(300, 360));
        AddImage(shadow, _rounded24, new Color(0, 0, 0, 0.30f), Image.Type.Sliced).raycastTarget = false;

        AddImage(card, _rounded24, new Color(accent.r, accent.g, accent.b, 0.55f), Image.Type.Sliced).raycastTarget = true;

        var inner = MakeChild(card.transform, "Inner");
        StretchWithPadding(inner, 4);
        AddImage(inner, _rounded24, Hex("#171C30"), Image.Type.Sliced).raycastTarget = false;

        var banner = MakeChild(inner.transform, "HeaderBanner");
        Center(banner, new Vector2(0, 140), new Vector2(248, 42));
        AddImage(banner, _pill128, accent, Image.Type.Sliced).raycastTarget = false;
        var hdrGO = MakeChild(banner.transform, "Header");
        Stretch(hdrGO);
        // Dark ink on gold; white ink on blue accent
        Color hdrInk = accent.r > 0.7f && accent.g > 0.55f
            ? Hex("#141A29") : TextWhite;
        var hdrTMP = AddTMP(hdrGO, header, 20, _fontExtraBold, hdrInk, TextAlignmentOptions.Center);
        hdrTMP.characterSpacing = 3;
        hdrTMP.enableWordWrapping = false;

        var chest = MakeChild(inner.transform, "Chest");
        Center(chest, new Vector2(0, 42), new Vector2(120, 120));
        var chestSprite = isHourly ? _iconChestHourly : _iconChestMega;
        if (chestSprite != null)
        {
            var chestImg = AddImage(chest, chestSprite, TextWhite, Image.Type.Simple);
            chestImg.preserveAspect = true;
            chestImg.raycastTarget = false;
        }
        else
        {
            AddImage(chest, _rounded16, accent, Image.Type.Sliced).raycastTarget = false;
        }

        var row = MakeChild(inner.transform, "RewardRow");
        Center(row, new Vector2(0, -48), new Vector2(260, 40));
        var rowLayout = row.AddComponent<HorizontalLayoutGroup>();
        rowLayout.childAlignment = TextAnchor.MiddleCenter;
        rowLayout.spacing = 12f;
        rowLayout.childControlWidth = true;
        rowLayout.childControlHeight = true;
        rowLayout.childForceExpandWidth = false;
        rowLayout.childForceExpandHeight = false;
        rowLayout.padding = new RectOffset(8, 8, 0, 0);

        BuildRewardAmount(row.transform, "CoinIcon", _iconCoin ?? _circle128, "CoinText", Gold);
        if (!isHourly)
            BuildRewardAmount(row.transform, "GemIcon", _iconGem ?? _rounded16, "GemText", GemLight);

        var claimGO = MakeChild(inner.transform, "ClaimButton");
        Center(claimGO, new Vector2(0, -118), new Vector2(220, 56));
        BuildInlineGradientButton(claimGO, _btnSuccess, "CLAIM", null);
        var claimAnim = claimGO.GetComponent<ButtonAnimator>();
        if (claimAnim != null) claimAnim.slideInOnEnable = false;
        if (claimGO.GetComponent<CanvasGroup>() == null)
            claimGO.AddComponent<CanvasGroup>();

        var timerGO = MakeChild(inner.transform, "TimerText");
        Center(timerGO, new Vector2(0, -158), new Vector2(260, 24));
        var timerTMP = AddTMP(timerGO, "", 15, _fontMedium,
            new Color(1f, 1f, 1f, 0.55f), TextAlignmentOptions.Center);
        timerTMP.enableWordWrapping = false;
    }

    static void BuildRewardAmount(Transform row, string iconName, Sprite icon, string textName, Color textColor)
    {
        var iconGO = MakeChild(row, iconName);
        iconGO.GetComponent<RectTransform>().sizeDelta = new Vector2(34, 34);
        var img = AddImage(iconGO, icon, TextWhite);
        img.preserveAspect = true;
        img.raycastTarget = false;
        var le = iconGO.AddComponent<LayoutElement>();
        le.preferredWidth = 34;
        le.preferredHeight = 34;

        var txtGO = MakeChild(row, textName);
        txtGO.GetComponent<RectTransform>().sizeDelta = new Vector2(72, 34);
        var tmp = AddTMP(txtGO, "+0", 24, _fontExtraBold, textColor, TextAlignmentOptions.Left);
        tmp.enableWordWrapping = false;
        var txtLE = txtGO.AddComponent<LayoutElement>();
        txtLE.preferredWidth = 72;
        txtLE.preferredHeight = 34;
    }

    // ══════════════════════════════════════════════════════════════
    //  SHARED INLINE BUILDERS
    // ══════════════════════════════════════════════════════════════

    static void BuildInlineSlider(Transform parent, float value)
    {
        var sliderGO = MakeChild(parent, "Slider");
        Stretch(sliderGO);
        var slider = sliderGO.AddComponent<Slider>();

        var shadow = MakeChild(sliderGO.transform, "Shadow");
        var shadowRT = shadow.GetComponent<RectTransform>();
        shadowRT.anchorMin = new Vector2(0, 0.2f);
        shadowRT.anchorMax = new Vector2(1, 0.8f);
        shadowRT.offsetMin = new Vector2(0, -3); shadowRT.offsetMax = new Vector2(0, -3);
        AddImage(shadow, _pillBar, new Color(0, 0, 0, 0.3f), Image.Type.Sliced).raycastTarget = false;

        var bg = MakeChild(sliderGO.transform, "Background");
        var bgRT = bg.GetComponent<RectTransform>();
        bgRT.anchorMin = new Vector2(0, 0.2f);
        bgRT.anchorMax = new Vector2(1, 0.8f);
        bgRT.offsetMin = bgRT.offsetMax = Vector2.zero;
        AddImage(bg, _pillBar, Hex("#0F1421"), Image.Type.Sliced).raycastTarget = true;

        var fillArea = MakeChild(sliderGO.transform, "Fill Area");
        var fillAreaRT = fillArea.GetComponent<RectTransform>();
        fillAreaRT.anchorMin = new Vector2(0, 0.2f);
        fillAreaRT.anchorMax = new Vector2(1, 0.8f);
        fillAreaRT.offsetMin = new Vector2(8, 0);
        fillAreaRT.offsetMax = new Vector2(-8, 0);

        var fill = MakeChild(fillArea.transform, "Fill");
        var fillRT = fill.GetComponent<RectTransform>();
        fillRT.anchorMin = Vector2.zero;
        fillRT.anchorMax = Vector2.one;
        fillRT.offsetMin = fillRT.offsetMax = Vector2.zero;
        AddImage(fill, _btnGold, TextWhite).raycastTarget = false;

        var handleArea = MakeChild(sliderGO.transform, "Handle Slide Area");
        var handleAreaRT = handleArea.GetComponent<RectTransform>();
        handleAreaRT.anchorMin = Vector2.zero;
        handleAreaRT.anchorMax = Vector2.one;
        handleAreaRT.offsetMin = new Vector2(10, 0);
        handleAreaRT.offsetMax = new Vector2(-10, 0);

        var handleShadow = MakeChild(handleArea.transform, "HandleShadow");
        var hsRT = handleShadow.GetComponent<RectTransform>();
        hsRT.anchorMin = hsRT.anchorMax = new Vector2(0, 0.5f);
        hsRT.pivot = new Vector2(0.5f, 0.5f);
        hsRT.sizeDelta = new Vector2(28, 28);
        hsRT.anchoredPosition = new Vector2(0, -2);
        AddImage(handleShadow, _circle128, new Color(0, 0, 0, 0.35f), Image.Type.Simple).raycastTarget = false;

        var handle = MakeChild(handleArea.transform, "Handle");
        var handleRT = handle.GetComponent<RectTransform>();
        handleRT.anchorMin = handleRT.anchorMax = new Vector2(0, 0.5f);
        handleRT.pivot = new Vector2(0.5f, 0.5f);
        handleRT.sizeDelta = new Vector2(22, 22);
        var handleImg = AddImage(handle, _circle128, TextWhite, Image.Type.Simple);
        handleImg.raycastTarget = true;

        // Keep the handle on the track — tall ovals were overlapping row labels.
        handleAreaRT.offsetMin = new Vector2(12, 4);
        handleAreaRT.offsetMax = new Vector2(-12, -4);
        hsRT.sizeDelta = new Vector2(22, 22);

        slider.fillRect = fillRT;
        slider.handleRect = handleRT;
        slider.targetGraphic = handleImg;
        slider.direction = Slider.Direction.LeftToRight;
        slider.minValue = 0;
        slider.maxValue = 1;
        slider.value = value;
    }

    static bool IsChromeShell(Sprite s)
    {
        if (s == null) return false;
        string n = s.name ?? "";
        return n.StartsWith("btn_shell_") || n.StartsWith("hud_shell_") || n.StartsWith("panel_shell_");
    }

    static void BuildInlineGradientButton(GameObject go, Sprite gradient, string label, Sprite icon)
    {
        var rt = go.GetComponent<RectTransform>();
        var size = rt.sizeDelta;

        // Wave E glossy shells already include bevel/rim — skip stacked gold/white rims.
        if (IsChromeShell(gradient))
        {
            var ambientShadow = MakeChild(go.transform, "AmbientShadow");
            Center(ambientShadow, new Vector2(0, -10), size * 1.04f);
            AddImage(ambientShadow, _pill128, new Color(0, 0, 0, 0.22f), Image.Type.Sliced).raycastTarget = false;
            ambientShadow.transform.SetAsFirstSibling();

            var body = MakeChild(go.transform, "Body");
            Stretch(body);
            // Simple keeps painted bevel/gloss; Sliced was crushing enamel on short CTAs.
            var bodyImg = AddImage(body, gradient, TextWhite, Image.Type.Simple);
            bodyImg.raycastTarget = true;
            bodyImg.pixelsPerUnitMultiplier = 1f;

            var lblGO = MakeChild(go.transform, "Label");
            Stretch(lblGO);
            if (icon != null)
                lblGO.GetComponent<RectTransform>().offsetMin = new Vector2(size.x * 0.12f, 0);
            var tmp = AddTMP(lblGO, label, size.y > 100 ? 44 : 30, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
            tmp.characterSpacing = 3;
            tmp.enableWordWrapping = false;
            // Gold / light enamel shells need dark ink; primary/danger stay white with a soft outline.
            bool darkInk = gradient == _btnGold || gradient == _btnWarning
                || (gradient != null && gradient.name.IndexOf("gold", System.StringComparison.OrdinalIgnoreCase) >= 0);
            if (darkInk)
                tmp.color = Hex("#141A29");
            else
            {
                tmp.outlineWidth = 0.22f;
                tmp.outlineColor = new Color(0f, 0f, 0f, 0.55f);
            }

            if (icon != null)
            {
                // Keep icons inside the shell (x≈48), not hanging past the left bevel.
                float iconSize = Mathf.Min(52f, size.y * 0.42f);
                var iconGO = MakeChild(go.transform, "Icon");
                var iconRT = iconGO.GetComponent<RectTransform>();
                iconRT.anchorMin = iconRT.anchorMax = new Vector2(0, 0.5f);
                iconRT.pivot = new Vector2(0.5f, 0.5f);
                iconRT.anchoredPosition = new Vector2(Mathf.Max(40f, size.x * 0.08f), 0);
                iconRT.sizeDelta = new Vector2(iconSize, iconSize);
                AddImage(iconGO, _circle128, Hex("#0F1421"), Image.Type.Simple).raycastTarget = false;
                var iconSprite = MakeChild(iconGO.transform, "Sprite");
                Stretch(iconSprite);
                var iconImg = AddImage(iconSprite, icon, TextWhite);
                iconImg.preserveAspect = true; iconImg.raycastTarget = false;
            }

            var btn = go.AddComponent<Button>();
            btn.targetGraphic = bodyImg;
            var cb = btn.colors;
            cb.normalColor = Color.white;
            cb.highlightedColor = new Color(1, 1, 1, 0.92f);
            cb.pressedColor = new Color(0.85f, 0.85f, 0.85f);
            btn.colors = cb;
            AddButtonAnimator(go);
            return;
        }

        // Ambient shadow (looser, fainter)
        var ambientShadow2 = MakeChild(go.transform, "AmbientShadow");
        Center(ambientShadow2, new Vector2(0, -14), size * 1.06f);
        AddImage(ambientShadow2, _pill128, new Color(0, 0, 0, 0.18f), Image.Type.Sliced).raycastTarget = false;
        ambientShadow2.transform.SetAsFirstSibling();

        // Tight shadow
        var shadow = MakeChild(go.transform, "Shadow");
        Center(shadow, new Vector2(0, -6), size);
        AddImage(shadow, _pill128, new Color(0, 0, 0, 0.35f), Image.Type.Sliced).raycastTarget = false;
        shadow.transform.SetSiblingIndex(1);

        // Gold micro-rim (Pack C language) behind white stroke
        var goldRim = MakeChild(go.transform, "GoldRim");
        Center(goldRim, Vector2.zero, size + new Vector2(7, 7));
        AddImage(goldRim, _pill128, new Color(1f, 0.85f, 0.2f, 0.55f), Image.Type.Sliced).raycastTarget = false;

        // Solid border — slightly larger solid shape behind Body so only a thin rim shows
        var border = MakeChild(go.transform, "Border");
        Center(border, Vector2.zero, size + new Vector2(4, 4));
        AddImage(border, _pill128, new Color(1, 1, 1, 0.34f), Image.Type.Sliced).raycastTarget = false;

        // Body with mask
        var body2 = MakeChild(go.transform, "Body");
        Stretch(body2);
        var bodyImg2 = AddImage(body2, _pill128, TextWhite, Image.Type.Sliced);
        bodyImg2.raycastTarget = true;
        body2.AddComponent<Mask>().showMaskGraphic = true;

        // Fill
        var fill = MakeChild(body2.transform, "Fill");
        Stretch(fill);
        AddImage(fill, gradient, TextWhite).raycastTarget = false;

        // Highlight (CL: white @ ~40% top third)
        var hl = MakeChild(body2.transform, "Highlight");
        var hlRT = hl.GetComponent<RectTransform>();
        hlRT.anchorMin = new Vector2(0, 0.68f); hlRT.anchorMax = Vector2.one;
        hlRT.offsetMin = hlRT.offsetMax = Vector2.zero;
        AddImage(hl, null, new Color(1, 1, 1, 0.42f)).raycastTarget = false;

        // Label
        var lblGO2 = MakeChild(go.transform, "Label");
        Stretch(lblGO2);
        if (icon != null)
            lblGO2.GetComponent<RectTransform>().offsetMin = new Vector2(size.x * 0.12f, 0);
        var tmp2 = AddTMP(lblGO2, label, size.y > 100 ? 44 : 30, _fontExtraBold, TextWhite, TextAlignmentOptions.Center);
        tmp2.characterSpacing = 3;
        tmp2.enableWordWrapping = false;

        // Icon — medallion break-the-frame (parented outside mask)
        if (icon != null)
        {
            var iconGO = MakeChild(go.transform, "Icon");
            var iconRT = iconGO.GetComponent<RectTransform>();
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0, 0.5f);
            iconRT.pivot = new Vector2(0.5f, 0.5f);
            iconRT.anchoredPosition = new Vector2(14, 0);
            iconRT.sizeDelta = new Vector2(78, 78);
            AddImage(iconGO, _circle128, Hex("#0F1421"), Image.Type.Simple).raycastTarget = false;
            var iconSprite = MakeChild(iconGO.transform, "Sprite");
            Stretch(iconSprite);
            var iconImg = AddImage(iconSprite, icon, TextWhite);
            iconImg.preserveAspect = true; iconImg.raycastTarget = false;
        }

        // Button component
        var btn2 = go.AddComponent<Button>();
        btn2.targetGraphic = bodyImg2;
        var cb2 = btn2.colors;
        cb2.normalColor = Color.white;
        cb2.highlightedColor = new Color(1, 1, 1, 0.85f);
        cb2.pressedColor = new Color(0.82f, 0.82f, 0.82f);
        btn2.colors = cb2;

        AddButtonAnimator(go);
    }

    /// <summary>Boxy rounded-rect section banner (NOT a slanted ribbon), with an optional
    /// rounded "tab" pill inset on the right edge for a timer/callout.</summary>
    static void BuildSectionBanner(Transform parent, string name, Vector2 pos, Vector2 size, string title, string tabText = null, Sprite icon = null)
    {
        var go = MakeChild(parent, name);
        Center(go, pos, size);
        // Slate banner — avoids bright blue clash with gold CTAs
        AddImage(go, _rounded24, Hex("#243056"), Image.Type.Sliced).raycastTarget = false;
        var border = MakeChild(go.transform, "Border");
        Stretch(border);
        AddImage(border, _rounded24, new Color(1, 1, 1, 0.18f), Image.Type.Sliced).raycastTarget = false;

        float titleLeftPad = 16f;
        // Section glyph inset on the left edge (spec 03: sound/globe header tiles)
        if (icon != null)
        {
            float iconSz = Mathf.Min(28f, size.y * 0.55f);
            var iconGO = MakeChild(go.transform, "Icon");
            var iconRT = iconGO.GetComponent<RectTransform>();
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0, 0.5f);
            iconRT.pivot = new Vector2(0, 0.5f);
            iconRT.anchoredPosition = new Vector2(18, 0);
            iconRT.sizeDelta = new Vector2(iconSz, iconSz);
            var iconImg = AddImage(iconGO, icon, TextWhite, Image.Type.Simple);
            iconImg.preserveAspect = true;
            iconImg.raycastTarget = false;
            titleLeftPad = 18f + iconSz + 10f;
        }

        var titleGO = MakeChild(go.transform, "Title");
        var titleRT = titleGO.GetComponent<RectTransform>();
        titleRT.anchorMin = Vector2.zero;
        titleRT.anchorMax = Vector2.one;
        titleRT.offsetMin = new Vector2(titleLeftPad, 0);
        titleRT.offsetMax = new Vector2(string.IsNullOrEmpty(tabText) ? -16f : -110f, 0);
        var titleTMP = AddTMP(titleGO, title, 20, _fontExtraBold, TextWhite, TextAlignmentOptions.Left);
        titleTMP.characterSpacing = 2;
        titleTMP.enableWordWrapping = false;
        titleTMP.overflowMode = TextOverflowModes.Ellipsis;

        if (!string.IsNullOrEmpty(tabText))
        {
            var tabGO = MakeChild(go.transform, "Tab");
            var tabRT = tabGO.GetComponent<RectTransform>();
            tabRT.anchorMin = tabRT.anchorMax = new Vector2(1, 0.5f);
            tabRT.pivot = new Vector2(1, 0.5f);
            tabRT.anchoredPosition = new Vector2(-10, 0);
            tabRT.sizeDelta = new Vector2(90, size.y * 0.65f);
            AddImage(tabGO, _pill128, new Color(0, 0, 0, 0.35f), Image.Type.Sliced).raycastTarget = false;
            var tabLabelGO = MakeChild(tabGO.transform, "Label");
            Stretch(tabLabelGO);
            AddTMP(tabLabelGO, tabText, 15, _fontBold, Gold, TextAlignmentOptions.Center);
        }
    }

    static void BuildInlineOutlineButton(GameObject go, string label, Sprite icon = null)
    {
        var rt = go.GetComponent<RectTransform>();
        var size = rt.sizeDelta;

        // Outer
        var outerImg = AddImage(go, _pill128, new Color(1, 1, 1, 0.55f), Image.Type.Sliced);
        outerImg.raycastTarget = true;

        // Inner
        var inner = MakeChild(go.transform, "Inner");
        StretchWithPadding(inner, 3);
        AddImage(inner, _pill128, Hex("#0A0E1C"), Image.Type.Sliced).raycastTarget = false;

        // Label
        var lblGO = MakeChild(go.transform, "Label");
        Stretch(lblGO);
        if (icon != null)
            lblGO.GetComponent<RectTransform>().offsetMin = new Vector2(size.x * 0.1f, 0);
        AddTMP(lblGO, label, 32, _fontBold, new Color(1, 1, 1, 0.7f), TextAlignmentOptions.Center).characterSpacing = 3;

        // Leading icon (e.g. gear on Pause → SETTINGS, home on results → MAIN MENU)
        if (icon != null)
        {
            var iconGO = MakeChild(go.transform, "Icon");
            var iconRT = iconGO.GetComponent<RectTransform>();
            iconRT.anchorMin = iconRT.anchorMax = new Vector2(0, 0.5f);
            iconRT.pivot = new Vector2(0.5f, 0.5f);
            iconRT.anchoredPosition = new Vector2(size.y * 0.55f, 0);
            iconRT.sizeDelta = new Vector2(size.y * 0.46f, size.y * 0.46f);
            var iconImg = AddImage(iconGO, icon, new Color(1, 1, 1, 0.8f));
            iconImg.preserveAspect = true;
            iconImg.raycastTarget = false;
        }

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = outerImg;
        AddButtonAnimator(go);
    }

    static void BuildInlineIconButton(GameObject go, Sprite icon)
    {
        var bgImg = AddImage(go, _circle128, Hex("#1F2438", 0.85f), Image.Type.Simple);
        bgImg.raycastTarget = true;

        // Shadow
        var shadow = MakeChild(go.transform, "Shadow");
        Center(shadow, new Vector2(0, -4), new Vector2(96, 96));
        AddImage(shadow, _circle128, new Color(0, 0, 0, 0.3f), Image.Type.Simple).raycastTarget = false;
        shadow.transform.SetAsFirstSibling();

        var iconGO = MakeChild(go.transform, "Icon");
        Center(iconGO, Vector2.zero, new Vector2(52, 52));
        var iconImg = AddImage(iconGO, icon, TextWhite);
        iconImg.preserveAspect = true; iconImg.raycastTarget = false;

        var btn = go.AddComponent<Button>();
        btn.targetGraphic = bgImg;
        AddButtonAnimator(go);
    }

    static void BuildVSCircle(Transform parent, Vector2 pos)
    {
        var vs = MakeChild(parent, "VsCircle");
        Center(vs, pos, new Vector2(120, 120));
        AddImage(vs, _circle128, Hex("#0F1421"), Image.Type.Simple).raycastTarget = false;

        var border = MakeChild(vs.transform, "Border");
        StretchWithPadding(border, 4);
        AddImage(border, _circle128, new Color(Gold.r, Gold.g, Gold.b, 0.75f), Image.Type.Simple).raycastTarget = false;

        var vsTxt = MakeChild(vs.transform, "Text");
        Stretch(vsTxt);
        var vsTMP = AddTMP(vsTxt, "VS", 44, _fontBlack, Gold, TextAlignmentOptions.Center);
        vsTMP.enableWordWrapping = false;
        vsTMP.alignment = TextAlignmentOptions.Center;
    }

    // ══════════════════════════════════════════════════════════════
    //  UTILITY HELPERS
    // ══════════════════════════════════════════════════════════════

    static GameObject MakeChild(Transform parent, string name)
    {
        var go = new GameObject(name);
        if (parent != null) go.transform.SetParent(parent, false);
        go.AddComponent<RectTransform>();
        return go;
    }

    static void Stretch(GameObject go)
    {
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
        rt.pivot = new Vector2(0.5f, 0.5f);
        rt.offsetMin = rt.offsetMax = Vector2.zero;
    }

    static void StretchWithPadding(GameObject go, float pad)
    {
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
        rt.pivot = new Vector2(0.5f, 0.5f);
        rt.offsetMin = new Vector2(pad, pad); rt.offsetMax = new Vector2(-pad, -pad);
    }

    static void Center(GameObject go, Vector2 pos, Vector2 size)
    {
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
        rt.pivot = new Vector2(0.5f, 0.5f);
        rt.anchoredPosition = pos;
        rt.sizeDelta = size;
    }

    static void SetAnchored(GameObject go, Vector2 anchorMin, Vector2 anchorMax,
        Vector2 pivot, Vector2 pos, Vector2 size)
    {
        var rt = go.GetComponent<RectTransform>();
        rt.anchorMin = anchorMin; rt.anchorMax = anchorMax;
        rt.pivot = pivot;
        rt.anchoredPosition = pos;
        rt.sizeDelta = size;
    }

    static Image AddImage(GameObject go, Sprite sprite, Color color,
        Image.Type type = Image.Type.Simple, bool raycast = false)
    {
        var img = go.GetComponent<Image>() ?? go.AddComponent<Image>();
        img.sprite = sprite; img.color = color; img.type = type;
        img.raycastTarget = raycast;
        return img;
    }

    static TextMeshProUGUI AddTMP(GameObject go, string text, float size,
        TMP_FontAsset font, Color color, TextAlignmentOptions align)
    {
        var tmp = go.GetComponent<TextMeshProUGUI>() ?? go.AddComponent<TextMeshProUGUI>();
        tmp.text = text; tmp.fontSize = size; tmp.color = color;
        tmp.alignment = align; tmp.raycastTarget = false;
        tmp.enableWordWrapping = false;
        if (font != null) { tmp.font = font; tmp.fontStyle = FontStyles.Normal; }
        if (size >= 48f)
            ApplyTitleUnderlay(tmp);
        return tmp;
    }

    /// <summary>TMP underlay approximating CL titleShadow / shadowSoft.</summary>
    static void ApplyTitleUnderlay(TextMeshProUGUI tmp)
    {
        if (tmp == null || tmp.font == null) return;
        Material mat = Object.Instantiate(tmp.fontSharedMaterial);
        mat.EnableKeyword("UNDERLAY_ON");
        mat.SetColor(ShaderUtilities.ID_UnderlayColor, new Color(0f, 0f, 0f, 0.55f));
        mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetX, 0f);
        mat.SetFloat(ShaderUtilities.ID_UnderlayOffsetY, -0.7f);
        mat.SetFloat(ShaderUtilities.ID_UnderlayDilate, 0f);
        mat.SetFloat(ShaderUtilities.ID_UnderlaySoftness, 0.85f);
        tmp.fontMaterial = mat;
    }

    static void AddButtonAnimator(GameObject go)
    {
        if (go.GetComponent<ButtonAnimator>() == null)
            go.AddComponent<ButtonAnimator>();
    }

    /// <summary>Empty slot for runtime ProfileBadge (Character Select / Lobby — top-right).</summary>
    static void AddProfileBadgeTopRight(Transform parent)
    {
        var slot = MakeChild(parent, "ProfileBadgeSlot");
        SetAnchored(slot, new Vector2(1, 1), new Vector2(1, 1),
            new Vector2(1, 1), Vector2.zero, Vector2.zero);
    }

    static Color Hex(string html, float alpha = 1f)
    {
        ColorUtility.TryParseHtmlString(html, out Color c);
        c.a = alpha;
        return c;
    }
}
#endif
