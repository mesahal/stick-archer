using UnityEngine;

/// <summary>
/// Lazy-loads design-system sprites from Resources/UI/ at runtime.
/// Assets are in Assets/Resources/UI/{Shapes,Gradients,Icons}/ so they're
/// available in Android builds without Addressables.
/// </summary>
public static class UIArtProvider
{
    // ── Shapes ──────────────────────────────────────────────
    public static Sprite Rounded16 => Get(ref _rounded16, "UI/Shapes/rounded_16");
    public static Sprite Rounded24 => Get(ref _rounded24, "UI/Shapes/rounded_24");
    public static Sprite Rounded32 => Get(ref _rounded32, "UI/Shapes/rounded_32");
    public static Sprite Pill128   => Get(ref _pill128,   "UI/Shapes/pill_128");
    public static Sprite PillBar   => Get(ref _pillBar,   "UI/Shapes/pill_bar");
    public static Sprite Circle128 => Get(ref _circle128, "UI/Shapes/circle_128");

    // ── Backgrounds & chrome (generated Wave / Pack C only — no flat gradient fallbacks) ──
    public static Sprite BgSkyMenu  => MenuBg; // old bg_sky_menu deleted
    public static Sprite MenuBg     => Get(ref _menuBg,     "UI/Backgrounds/menu_bg");
    public static Sprite BgVictory  => Get(ref _bgVictory,  "UI/Backgrounds/bg_victory");
    public static Sprite BgDefeat   => Get(ref _bgDefeat,   "UI/Backgrounds/bg_defeat");
    public static Sprite LogoEmblem => Get(ref _logoEmblem, "UI/logo_emblem");
    public static Sprite PanelModalShell => Get(ref _panelModalShell, "UI/Chrome/panel_shell_modal");
    public static Sprite PanelCardShell  => Get(ref _panelCardShell,  "UI/Chrome/panel_shell_card");
    public static Sprite PanelBg    => PanelModalShell;
    public static Sprite PanelDark  => PanelModalShell;
    public static Sprite BtnPrimary => Get(ref _btnPrimary, "UI/Chrome/btn_shell_primary");
    public static Sprite BtnSuccess => Get(ref _btnSuccess, "UI/Chrome/btn_shell_success");
    // Hue-shifted btn_shell_success (emerald → lime, same 9-slice) for casual-style CTAs.
    public static Sprite BtnLime    => Get(ref _btnLime,    "UI/Chrome/btn_shell_lime");
    public static Sprite BtnGold    => Get(ref _btnGold,    "UI/Chrome/btn_shell_gold");
    public static Sprite BtnDanger  => Get(ref _btnDanger,  "UI/Chrome/btn_shell_danger");
    public static Sprite BtnWarning => Get(ref _btnWarning, "UI/Chrome/btn_shell_warning");
    public static Sprite HpFull     => Get(ref _hpFull,     "UI/Gradients/hp_full");
    public static Sprite HpLow      => Get(ref _hpLow,      "UI/Gradients/hp_low");
    public static Sprite ChargeMeter=> Get(ref _chargeMeter,"UI/Chrome/hud_shell_charge");
    public static Sprite TitleGold  => null; // superseded by logo emblem + TMP gold
    public static Sprite HudPillShell => Get(ref _hudPillShell, "UI/Chrome/hud_shell_pill");
    public static Sprite HudPlayerShell => Get(ref _hudPlayerShell, "UI/Chrome/hud_shell_player");
    public static Sprite HudScoreShell  => Get(ref _hudScoreShell,  "UI/Chrome/hud_shell_score");
    public static Sprite HudRoundShell  => Get(ref _hudRoundShell,  "UI/Chrome/hud_shell_round");
    public static Sprite HudWindShell   => Get(ref _hudWindShell,   "UI/Chrome/hud_shell_wind");
    public static Sprite HudProfileShell=> Get(ref _hudProfileShell,"UI/Chrome/hud_shell_profile");
    public static Sprite PanelRewardShell => Get(ref _panelRewardShell, "UI/Chrome/panel_shell_reward");
    public static Sprite AvatarP1   => Get(ref _avatarP1,   "UI/Icons/avatar_p1");
    public static Sprite AvatarP2   => Get(ref _avatarP2,   "UI/Icons/avatar_p2");
    public static Sprite IconHitMarker => Get(ref _iconHitMarker, "UI/Icons/hit_marker");

    // ── Icons ────────────────────────────────────────────────
    public static Sprite IconCoin   => Get(ref _iconCoin,   "UI/Icons/coin");
    public static Sprite IconXp     => Get(ref _iconXp,     "UI/Icons/xp");
    public static Sprite IconTrophy => Get(ref _iconTrophy, "UI/Icons/trophy");
    public static Sprite IconStar   => Get(ref _iconStar,   "UI/Icons/star");
    public static Sprite IconHeart  => Get(ref _iconHeart,  "UI/Icons/heart");
    public static Sprite IconTarget => Get(ref _iconTarget, "UI/Icons/target");
    public static Sprite IconBow    => Get(ref _iconBow,    "UI/Icons/bow");
    public static Sprite IconGear   => Get(ref _iconGear,   "UI/Icons/gear");
    public static Sprite IconGlobe  => Get(ref _iconGlobe,  "UI/Icons/globe");
    public static Sprite IconRobot  => Get(ref _iconRobot,  "UI/Icons/robot");
    public static Sprite IconPause  => Get(ref _iconPause,  "UI/Icons/pause");
    public static Sprite IconPlay   => Get(ref _iconPlay,   "UI/Icons/play");
    public static Sprite IconBack   => Get(ref _iconBack,   "UI/Icons/back");
    public static Sprite IconCheck  => Get(ref _iconCheck,  "UI/Icons/check");
    public static Sprite IconHome   => Get(ref _iconHome,   "UI/Icons/home");
    public static Sprite IconRetry  => Get(ref _iconRetry,  "UI/Icons/retry");
    public static Sprite IconSound  => Get(ref _iconSound,  "UI/Icons/sound");
    public static Sprite IconClose  => Get(ref _iconClose,  "UI/Icons/close");
    public static Sprite IconWarning=> Get(ref _iconWarning,"UI/Icons/warning");
    public static Sprite IconSpinner=> Get(ref _iconSpinner,"UI/Icons/spinner");
    public static Sprite IconGem    => Get(ref _iconGem,    "UI/Icons/gem");
    public static Sprite IconLock   => Get(ref _iconLock,   "UI/Icons/lock");
    public static Sprite IconExit   => Get(ref _iconExit,   "UI/Icons/exit");
    public static Sprite IconWindArrow => Get(ref _iconWindArrow, "UI/Icons/wind_arrow");
    public static Sprite IconSparkle=> Get(ref _iconSparkle,"UI/Icons/sparkle");
    public static Sprite IconChestHourly => Get(ref _iconChestHourly, "UI/Icons/chest_hourly");
    public static Sprite IconChestMega   => Get(ref _iconChestMega,   "UI/Icons/chest_mega");

    // ── Backing fields ───────────────────────────────────────
    static Sprite _rounded16, _rounded24, _rounded32, _pill128, _pillBar, _circle128;
    static Sprite _menuBg, _bgVictory, _bgDefeat, _logoEmblem, _btnPrimary, _btnSuccess, _btnLime, _btnGold;
    static Sprite _btnDanger, _btnWarning, _hpFull, _hpLow, _chargeMeter;
    static Sprite _hudPillShell, _panelModalShell, _panelCardShell;
    static Sprite _hudPlayerShell, _hudScoreShell, _hudRoundShell, _hudWindShell, _hudProfileShell;
    static Sprite _panelRewardShell, _avatarP1, _avatarP2, _iconHitMarker;
    static Sprite _iconCoin, _iconXp, _iconTrophy, _iconStar, _iconHeart, _iconTarget, _iconBow;
    static Sprite _iconGear, _iconGlobe, _iconRobot, _iconPause, _iconPlay, _iconBack;
    static Sprite _iconCheck, _iconHome, _iconRetry, _iconSound, _iconClose, _iconWarning, _iconSpinner;
    static Sprite _iconGem, _iconLock, _iconExit, _iconWindArrow, _iconSparkle;
    static Sprite _iconChestHourly, _iconChestMega;

    static Sprite Get(ref Sprite field, string path)
    {
        if (field == null)
        {
            field = Resources.Load<Sprite>(path);
            // Some Unity imports expose the sprite only via LoadAll (single-mode sheets).
            if (field == null)
            {
                var all = Resources.LoadAll<Sprite>(path);
                if (all != null && all.Length > 0)
                    field = all[0];
            }
        }
        return field;
    }

    /// <summary>
    /// Applies a sliced 9-patch shape sprite to an existing Image, preserving its color.
    /// No-ops gracefully if the sprite hasn't loaded.
    /// </summary>
    public static void ApplySliced(UnityEngine.UI.Image img, Sprite shape)
    {
        if (img == null || shape == null) return;
        img.sprite = shape;
        img.type = UnityEngine.UI.Image.Type.Sliced;
        img.pixelsPerUnitMultiplier = 1f;
    }

    /// <summary>
    /// Applies a stadium/capsule shell (hud_shell_pill and friends), whose rounded caps are
    /// half its source height.
    ///
    /// A fixed pixelsPerUnitMultiplier cannot work for these: the caps are sliced at their
    /// source pixel size, so on a pill far shorter than the source the two caps eat the whole
    /// width and the middle collapses — the art renders as a gold spear with tapering tips
    /// instead of a capsule. Scaling the multiplier by the height ratio keeps the caps
    /// perfectly circular at any pill size.
    /// </summary>
    public static void ApplyCapsuleShell(UnityEngine.UI.Image img, Sprite shell, float targetHeight = 0f)
    {
        if (img == null || shell == null) return;

        img.sprite = shell;
        img.type = UnityEngine.UI.Image.Type.Sliced;
        img.preserveAspect = false;
        img.color = Color.white;

        float h = targetHeight > 1f ? targetHeight : img.rectTransform.rect.height;
        float src = shell.rect.height;
        img.pixelsPerUnitMultiplier = (h > 1f && src > 1f) ? Mathf.Max(src / h, 0.01f) : 1f;
    }

    /// <summary>
    /// Adds a Simple gradient Image as a child of <paramref name="parent"/>, stretched to fill.
    /// Returns the created Image, or null if the sprite hasn't loaded.
    /// </summary>
    public static UnityEngine.UI.Image AddGradientOverlay(Transform parent, Sprite gradient, string name = "Gradient")
    {
        if (parent == null || gradient == null) return null;
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        var img = go.AddComponent<UnityEngine.UI.Image>();
        img.sprite = gradient;
        img.type = UnityEngine.UI.Image.Type.Simple;
        img.color = Color.white;
        img.raycastTarget = false;
        var rt = img.rectTransform;
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = rt.offsetMax = Vector2.zero;
        return img;
    }
}
