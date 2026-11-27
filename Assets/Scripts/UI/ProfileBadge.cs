using UnityEngine;
using UnityEngine.UI;
using TMPro;
using StickArcher.Progression;

namespace StickArcher.UI
{
    /// <summary>
    /// Top-corner profile header: level + gems + coins.
    /// Main menu parks this top-right (with FREE COINS under it); other meta screens may
    /// keep a top-left or top-right slot via ProfileBadgeSlot anchors.
    /// </summary>
    public class ProfileBadge : MonoBehaviour
    {
        TextMeshProUGUI _levelText;
        TextMeshProUGUI _coinsText;
        TextMeshProUGUI _gemsText;
        RectTransform _xpFill;
        // Wide enough for LV + gems + coins inside the capsule. The pad must clear the
        // rounded cap, which the shell draws at half the pill height (44px at 88 tall).
        const float BadgeWidth = 600f;
        const float BadgeHeight = 88f;
        const float ContentPadX = 56f;
        const float MedallionSize = 32f;
        const float LevelGap = 14f;
        // Value column sized for ~4 digits at 26pt; anything wider just leaves the numbers
        // stranded from the pill's right edge.
        const float CurrencyColumnWidth = 64f;
        const float CurrencyIconGap = 10f;
        const float CurrencyBlockWidth = MedallionSize + CurrencyIconGap + CurrencyColumnWidth;
        const float CurrencyGap = 26f;
        const float CornerInset = 40f;

        float _xpBarWidth = 140f;
        bool _forceTopRight;

        static readonly Color PillBg = new Color(0.08f, 0.10f, 0.18f, 0.96f);

        /// <summary>Anchor the badge pill to the top-right (main menu). Safe to call after Start.</summary>
        public void PlaceTopRight()
        {
            _forceTopRight = true;
            var rootRT = transform as RectTransform;
            if (rootRT != null)
            {
                rootRT.anchorMin = rootRT.anchorMax = new Vector2(1f, 1f);
                rootRT.pivot = new Vector2(1f, 1f);
                rootRT.anchoredPosition = Vector2.zero;
                rootRT.sizeDelta = Vector2.zero;
            }

            var pill = transform.Find("ProfilePill");
            if (pill != null)
                ApplyCornerToPill(pill.GetComponent<RectTransform>(), topRight: true);
            ReflowRow();   // ApplyCornerToPill resets the width to the fixed default
        }

        /// <summary>Gap between the LV, gems and coins groups — one value, used for both gaps.</summary>
        const float ItemGap = 36f;

        /// <summary>
        /// Content-sized row: [★ LV n] gap [gem n] gap [coin n], with the pill wrapping it.
        ///
        /// The fixed layout (600px pill, coins and gems pinned right in 64px value columns)
        /// left ~150px of empty pill between "LV 3" and the gem, but only ~26px + the unused
        /// tail of the gem column between the gem and the coin — the gaps read as random.
        /// Sizing each group to its text keeps both gaps equal at any balance.
        /// </summary>
        void ReflowRow()
        {
            var pill = transform.Find("ProfilePill") as RectTransform;
            if (pill == null) return;

            bool hasLevelIcon = pill.Find("LevelIcon") != null;
            float levelW = TextWidth(_levelText);
            float levelBlock = (hasLevelIcon ? MedallionSize + LevelGap : 0f) + levelW;

            var gemsBlockT = pill.Find("GemsBlock");
            var coinsBlockT = pill.Find("CoinsBlock");
            float gemsW = TextWidth(_gemsText);
            float coinsW = TextWidth(_coinsText);
            float gemsBlock = gemsBlockT != null ? MedallionSize + CurrencyIconGap + gemsW : 0f;
            float coinsBlock = coinsBlockT != null ? MedallionSize + CurrencyIconGap + coinsW : 0f;

            int groups = 1 + (gemsBlock > 0f ? 1 : 0) + (coinsBlock > 0f ? 1 : 0);
            float width = ContentPadX * 2f + levelBlock + gemsBlock + coinsBlock + ItemGap * (groups - 1);
            pill.sizeDelta = new Vector2(width, BadgeHeight);

            if (_levelText != null)
                _levelText.rectTransform.sizeDelta = new Vector2(levelW + 2f, 40f);

            SizeCurrencyBlock(coinsBlockT, _coinsText, coinsW, -ContentPadX);
            SizeCurrencyBlock(gemsBlockT, _gemsText, gemsW, -(ContentPadX + coinsBlock + ItemGap));
        }

        static float TextWidth(TextMeshProUGUI tmp)
        {
            if (tmp == null || string.IsNullOrEmpty(tmp.text)) return 0f;
            return Mathf.Ceil(tmp.GetPreferredValues(tmp.text).x);
        }

        static void SizeCurrencyBlock(Transform block, TextMeshProUGUI value, float valueW, float anchoredX)
        {
            if (block == null) return;
            var blockRT = block as RectTransform;
            if (blockRT != null)
            {
                blockRT.anchoredPosition = new Vector2(anchoredX, 0f);
                blockRT.sizeDelta = new Vector2(MedallionSize + CurrencyIconGap + valueW, 48f);
            }

            var col = (block.Find("CoinsColumn") ?? block.Find("GemsColumn")) as RectTransform;
            if (col != null)
            {
                col.sizeDelta = new Vector2(valueW, 48f);
                var le = col.GetComponent<LayoutElement>();
                if (le != null) le.preferredWidth = valueW;
            }
            if (value != null)
                value.rectTransform.sizeDelta = new Vector2(valueW + 2f, 36f);
        }

        bool PreferTopRight()
        {
            if (_forceTopRight) return true;
            var self = transform as RectTransform;
            if (self != null && self.anchorMin.x >= 0.99f && self.anchorMax.x >= 0.99f)
                return true;
            var parent = transform.parent as RectTransform;
            return parent != null && parent.anchorMin.x >= 0.99f && parent.anchorMax.x >= 0.99f;
        }

        static void ApplyCornerToPill(RectTransform pillRT, bool topRight)
        {
            if (pillRT == null) return;
            if (topRight)
            {
                pillRT.anchorMin = pillRT.anchorMax = new Vector2(1f, 1f);
                pillRT.pivot = new Vector2(1f, 1f);
                pillRT.anchoredPosition = new Vector2(-CornerInset, -CornerInset);
            }
            else
            {
                pillRT.anchorMin = pillRT.anchorMax = new Vector2(0f, 1f);
                pillRT.pivot = new Vector2(0f, 1f);
                pillRT.anchoredPosition = new Vector2(CornerInset, -CornerInset);
            }
            pillRT.sizeDelta = new Vector2(BadgeWidth, BadgeHeight);
        }

        void Start()
        {
            if (!TryWireExisting())
                Build();
            else
                EnsureGemsBlockIfMissing();

            EnsureLevelIconIfMissing();

            var pill = transform.Find("ProfilePill");
            if (pill != null)
            {
                // Size first: the capsule shell's slice borders are derived from the pill's
                // final height, so the rect has to be settled before the chrome goes on.
                NormalizeLayout(pill);
                ApplyProfilePillChrome(pill);
            }

            Refresh(ProfileManager.Instance?.Profile);
            if (ProfileManager.Instance != null)
                ProfileManager.Instance.OnProfileChanged += Refresh;
            else
                StartCoroutine(RefreshWhenReady());
        }

        System.Collections.IEnumerator RefreshWhenReady()
        {
            for (int i = 0; i < 30; i++)
            {
                yield return null;
                if (ProfileManager.Instance == null) continue;
                ProfileManager.Instance.OnProfileChanged -= Refresh;
                ProfileManager.Instance.OnProfileChanged += Refresh;
                Refresh(ProfileManager.Instance.Profile);
                yield break;
            }
        }

        static void ApplyProfilePillChrome(Transform pill)
        {
            if (pill == null) return;
            var img = pill.GetComponent<Image>();
            if (img == null) return;

            // NEVER use hud_shell_profile here — it's a 1920×1080 plate with a near-square
            // capsule. Sliced/Simple both leave LV/coins floating outside the visible navy.
            // hud_shell_pill is a real wide capsule with 9-slice borders.
            Sprite shell = UIArtProvider.HudPillShell;
            if (shell != null)
            {
                UIArtProvider.ApplyCapsuleShell(img, shell, BadgeHeight);
            }
            else
            {
                UIArtProvider.ApplySliced(img, UIArtProvider.Rounded32);
                img.color = PillBg;
                img.preserveAspect = false;
            }

            string[] hide = { "Border", "Highlight", "GoldRim", "AmbientShadow", "Shadow" };
            for (int i = 0; i < pill.childCount; i++)
            {
                var c = pill.GetChild(i);
                for (int k = 0; k < hide.Length; k++)
                {
                    if (c.name == hide[k])
                        c.gameObject.SetActive(false);
                }
            }
        }

        void OnDestroy()
        {
            if (ProfileManager.Instance != null)
                ProfileManager.Instance.OnProfileChanged -= Refresh;
        }

        void Refresh(PlayerProfile p)
        {
            if (p == null) return;
            if (_levelText != null) _levelText.text = $"LV {p.level}";
            if (_coinsText != null) _coinsText.text = FormatCurrency(p.coins);
            if (_gemsText != null) _gemsText.text = FormatCurrency(p.gems);
            ReflowRow();
            if (_xpFill != null)
            {
                int needed = ProfileManager.Instance != null ? ProfileManager.Instance.XpForNextLevel() : 1;
                float frac = needed > 0 ? Mathf.Clamp01((float)p.xp / needed) : 0f;
                float w = _xpBarWidth * frac;
                _xpFill.SetSizeWithCurrentAnchors(RectTransform.Axis.Horizontal, Mathf.Max(w, 0f));
            }
        }

        /// <summary>
        /// Keeps balances inside the fixed-width currency column (sized for ~4 digits):
        /// exact below 10,000, then abbreviated ("12.3K", "1.2M"). Truncates rather than
        /// rounds so the badge never shows more than the player actually has.
        /// </summary>
        static string FormatCurrency(long value)
        {
            var inv = System.Globalization.CultureInfo.InvariantCulture;
            if (value < 10000) return value.ToString("N0", inv);
            if (value < 1000000) return Abbreviate(value, 1000, "K", inv);
            if (value < 1000000000) return Abbreviate(value, 1000000, "M", inv);
            return Abbreviate(value, 1000000000, "B", inv);
        }

        static string Abbreviate(long value, long unit, string suffix, System.IFormatProvider inv)
        {
            long whole = value / unit;
            // One decimal only while it fits ("12.3K"); "123K" and up drop it.
            if (whole >= 100) return whole.ToString(inv) + suffix;
            long tenth = value % unit * 10 / unit;
            return tenth == 0
                ? whole.ToString(inv) + suffix
                : whole.ToString(inv) + "." + tenth.ToString(inv) + suffix;
        }

        bool TryWireExisting()
        {
            var pill = transform.Find("ProfilePill");
            if (pill == null) return false;

            _levelText = pill.Find("Level")?.GetComponent<TextMeshProUGUI>();
            _coinsText = pill.Find("CoinsBlock/CoinsColumn/Coins")?.GetComponent<TextMeshProUGUI>();
            if (_coinsText == null)
                _coinsText = pill.Find("Coins")?.GetComponent<TextMeshProUGUI>();
            WireGemsText(pill);
            _xpFill = pill.Find("XpBarBG/XpFill")?.GetComponent<RectTransform>();
            var barRT = pill.Find("XpBarBG")?.GetComponent<RectTransform>();
            if (barRT != null) _xpBarWidth = barRT.sizeDelta.x;
            return _levelText != null && _coinsText != null;
        }

        void WireGemsText(Transform pill)
        {
            _gemsText = pill.Find("GemsBlock/GemsColumn/Gems")?.GetComponent<TextMeshProUGUI>();
            if (_gemsText == null)
                _gemsText = pill.Find("Gems")?.GetComponent<TextMeshProUGUI>();
        }

        void EnsureGemsBlockIfMissing()
        {
            var pill = transform.Find("ProfilePill");
            if (pill == null || pill.Find("GemsBlock") != null) return;

            BuildRuntimeCurrencyBlock(pill, "GemsBlock",
                -(ContentPadX + CurrencyBlockWidth + CurrencyGap),
                "Gems", "GEMS", UIArtProvider.IconGem, Color.white, UIDesignSystem.GemLight,
                out _gemsText);
            WireGemsText(pill);
        }

        void EnsureLevelIconIfMissing()
        {
            var pill = transform.Find("ProfilePill");
            if (pill == null || pill.Find("LevelIcon") != null) return;

            Sprite star = UIArtProvider.IconStar;
            if (star == null) return;

            var icon = AddImage(pill, "LevelIcon", Color.white);
            icon.sprite = star;
            icon.preserveAspect = true;
        }

        void NormalizeLayout(Transform pill)
        {
            RectTransform pillRT = pill.GetComponent<RectTransform>();
            if (pillRT != null)
                ApplyCornerToPill(pillRT, PreferTopRight());

            // Hide XP track — it was reading as a stray yellow dash under LV and fought the shell.
            var xp = pill.Find("XpBarBG");
            if (xp != null) xp.gameObject.SetActive(false);

            // Single centered row: [★] [LV] …… [gem 0] [coin 0] — clear gaps, all inside pad.
            var levelIcon = pill.Find("LevelIcon");
            if (levelIcon != null)
            {
                var irt = levelIcon.GetComponent<RectTransform>();
                irt.anchorMin = irt.anchorMax = new Vector2(0f, 0.5f);
                irt.pivot = new Vector2(0f, 0.5f);
                irt.anchoredPosition = new Vector2(ContentPadX, 0f);
                irt.sizeDelta = new Vector2(MedallionSize, MedallionSize);
                levelIcon.SetAsFirstSibling();
            }

            if (_levelText != null)
            {
                RectTransform levelRT = _levelText.rectTransform;
                levelRT.anchorMin = levelRT.anchorMax = new Vector2(0f, 0.5f);
                levelRT.pivot = new Vector2(0f, 0.5f);
                float lx = ContentPadX + (levelIcon != null ? MedallionSize + LevelGap : 0f);
                levelRT.anchoredPosition = new Vector2(lx, 0f);
                levelRT.sizeDelta = new Vector2(110f, 40f);
                _levelText.alignment = TextAlignmentOptions.MidlineLeft;
                _levelText.fontSize = 28f;
                _levelText.characterSpacing = 1f;
                _levelText.color = UIDesignSystem.Gold;
                _levelText.enableWordWrapping = false;
                _levelText.overflowMode = TextOverflowModes.Overflow;
                _levelText.margin = Vector4.zero;
            }

            LayoutCurrencyBlock(pill.Find("CoinsBlock"), -ContentPadX);
            LayoutCurrencyBlock(pill.Find("GemsBlock"),
                -(ContentPadX + CurrencyBlockWidth + CurrencyGap));

            ApplyHeroIcon(pill.Find("CoinsBlock/CoinIcon") ?? pill.Find("CoinIcon"),
                UIArtProvider.IconCoin);
            ApplyHeroIcon(pill.Find("GemsBlock/GemIcon") ?? pill.Find("GemIcon"),
                UIArtProvider.IconGem);

            NormalizeCurrencyColumn(pill.Find("CoinsBlock/CoinsColumn"), _coinsText, "CoinsLabel");
            NormalizeCurrencyColumn(pill.Find("GemsBlock/GemsColumn"), _gemsText, "GemsLabel");
        }

        void LayoutCurrencyBlock(Transform block, float anchoredX)
        {
            if (block == null) return;
            RectTransform blockRT = block.GetComponent<RectTransform>();
            if (blockRT != null)
            {
                blockRT.anchorMin = blockRT.anchorMax = new Vector2(1f, 0.5f);
                blockRT.pivot = new Vector2(1f, 0.5f);
                blockRT.anchoredPosition = new Vector2(anchoredX, 0f);
                blockRT.sizeDelta = new Vector2(CurrencyBlockWidth, 48f);
            }

            var row = block.GetComponent<HorizontalLayoutGroup>();
            if (row != null)
            {
                row.childAlignment = TextAnchor.MiddleLeft;
                row.spacing = CurrencyIconGap;
                row.padding = new RectOffset(0, 0, 0, 0);
                row.childControlWidth = false;
                row.childControlHeight = false;
                row.childForceExpandWidth = false;
                row.childForceExpandHeight = false;
                row.reverseArrangement = false;
            }

            var icon = block.Find("CoinIcon") ?? block.Find("GemIcon");
            var col = block.Find("CoinsColumn") ?? block.Find("GemsColumn");
            if (icon != null) icon.SetSiblingIndex(0);
            if (col != null) col.SetSiblingIndex(1);
        }

        void NormalizeCurrencyColumn(Transform col, TextMeshProUGUI valueText, string labelChild)
        {
            const float colW = CurrencyColumnWidth;
            RectTransform colRT = col != null ? col.GetComponent<RectTransform>() : null;
            if (colRT != null)
            {
                colRT.sizeDelta = new Vector2(colW, 48f);
                var colLE = col.GetComponent<LayoutElement>() ?? col.gameObject.AddComponent<LayoutElement>();
                colLE.preferredWidth = colW;
                colLE.preferredHeight = 48f;
            }

            var vcol = col != null ? col.GetComponent<VerticalLayoutGroup>() : null;
            if (vcol != null)
            {
                vcol.childAlignment = TextAnchor.MiddleLeft;
                vcol.spacing = 0f;
                vcol.childControlWidth = false;
                vcol.childControlHeight = false;
                vcol.childForceExpandWidth = false;
                vcol.childForceExpandHeight = false;
            }

            if (valueText != null)
            {
                RectTransform coinsRT = valueText.rectTransform;
                coinsRT.sizeDelta = new Vector2(colW, 36f);
                valueText.alignment = TextAlignmentOptions.MidlineLeft;
                valueText.fontSize = 26f;
                valueText.color = Color.white;
                valueText.enableWordWrapping = false;
                valueText.overflowMode = TextOverflowModes.Overflow;
                valueText.margin = Vector4.zero;
            }

            Transform labelTransform = col != null ? col.Find(labelChild) : null;
            if (labelTransform != null)
                labelTransform.gameObject.SetActive(false);
        }

        static void ApplyHeroIcon(Transform icon, Sprite sprite)
        {
            if (icon == null) return;
            RectTransform rt = icon.GetComponent<RectTransform>();
            if (rt != null)
                rt.sizeDelta = new Vector2(MedallionSize, MedallionSize);

            var le = icon.GetComponent<LayoutElement>() ?? icon.gameObject.AddComponent<LayoutElement>();
            le.preferredWidth = MedallionSize;
            le.preferredHeight = MedallionSize;

            var img = icon.GetComponent<Image>();
            if (img == null) return;
            img.color = Color.white;
            img.preserveAspect = true;
            img.type = Image.Type.Simple;
            if (sprite != null)
                img.sprite = sprite;
        }

        void Build()
        {
            bool topRight = PreferTopRight();
            var rootRT = transform as RectTransform;
            if (rootRT != null)
            {
                float ax = topRight ? 1f : 0f;
                rootRT.anchorMin = rootRT.anchorMax = new Vector2(ax, 1f);
                rootRT.pivot = new Vector2(ax, 1f);
                rootRT.anchoredPosition = Vector2.zero;
                rootRT.sizeDelta = Vector2.zero;
            }

            var pill = AddImage(transform, "ProfilePill", PillBg);
            ApplySprite(pill, UIArtProvider.HudPillShell ?? UIArtProvider.Rounded32, Image.Type.Sliced);
            pill.preserveAspect = false;
            ApplyCornerToPill(pill.rectTransform, topRight);

            _levelText = AddTextFromTopLeft(pill.transform, "Level", ContentPadX, 22f, new Vector2(120f, 44f), new Vector2(0f, 0.5f));
            _levelText.alignment = TextAlignmentOptions.Left;
            _levelText.fontSize = 28f; // same as the wire-existing path (UI_AUDIT PB-2)
            UIFontProvider.Apply(_levelText, UIFontProvider.ExtraBold);
            _levelText.characterSpacing = 1f;
            _levelText.color = UIDesignSystem.Gold;

            BuildRuntimeCurrencyBlock(pill.transform, "GemsBlock",
                -(ContentPadX + CurrencyBlockWidth + CurrencyGap),
                "Gems", "GEMS", UIArtProvider.IconGem, Color.white, UIDesignSystem.GemLight,
                out _gemsText);

            BuildRuntimeCurrencyBlock(pill.transform, "CoinsBlock",
                -ContentPadX,
                "Coins", "COINS", UIArtProvider.IconCoin, Color.white, Color.white,
                out _coinsText);
        }

        void BuildRuntimeCurrencyBlock(Transform pill, string blockName, float anchoredX,
            string valueName, string label, Sprite iconSprite, Color iconColor, Color valueColor,
            out TextMeshProUGUI valueText)
        {
            const float colW = CurrencyColumnWidth;
            var block = new GameObject(blockName);
            block.transform.SetParent(pill, false);
            var blockRT = block.AddComponent<RectTransform>();
            blockRT.anchorMin = blockRT.anchorMax = new Vector2(1f, 0.5f);
            blockRT.pivot = new Vector2(1f, 0.5f);
            blockRT.anchoredPosition = new Vector2(anchoredX, 0f);
            blockRT.sizeDelta = new Vector2(CurrencyBlockWidth, 48f);

            var row = block.AddComponent<HorizontalLayoutGroup>();
            row.childAlignment = TextAnchor.MiddleLeft;
            row.spacing = CurrencyIconGap;
            row.childControlWidth = false;
            row.childControlHeight = false;
            row.childForceExpandWidth = false;
            row.childForceExpandHeight = false;

            string iconName = valueName == "Coins" ? "CoinIcon" : valueName == "Gems" ? "GemIcon" : valueName + "Icon";
            var icon = AddImage(block.transform, iconName, iconColor);
            ApplySprite(icon, iconSprite != null ? iconSprite : UIArtProvider.Circle128, Image.Type.Simple);
            icon.preserveAspect = true;
            var iconRT = icon.rectTransform;
            iconRT.sizeDelta = new Vector2(MedallionSize, MedallionSize);
            var iconLE = icon.gameObject.AddComponent<LayoutElement>();
            iconLE.preferredWidth = MedallionSize;
            iconLE.preferredHeight = MedallionSize;

            var colGo = new GameObject(valueName + "Column");
            colGo.transform.SetParent(block.transform, false);
            var colRT = colGo.AddComponent<RectTransform>();
            colRT.sizeDelta = new Vector2(colW, 48f);
            var colLE = colGo.AddComponent<LayoutElement>();
            colLE.preferredWidth = colW;
            colLE.preferredHeight = 48f;
            var vcol = colGo.AddComponent<VerticalLayoutGroup>();
            vcol.childAlignment = TextAnchor.MiddleLeft;
            vcol.spacing = 0f;
            vcol.childControlWidth = false;
            vcol.childControlHeight = false;
            vcol.childForceExpandWidth = false;
            vcol.childForceExpandHeight = false;

            valueText = AddLayoutText(colGo.transform, valueName, colW, 36f);
            valueText.alignment = TextAlignmentOptions.Left;
            valueText.fontSize = 26f;
            UIFontProvider.Apply(valueText, UIFontProvider.ExtraBold);
            valueText.color = valueColor;
            valueText.enableWordWrapping = false;
            valueText.overflowMode = TextOverflowModes.Overflow;

            var labelTmp = AddLayoutText(colGo.transform, valueName + "Label", colW, 18f);
            labelTmp.text = label;
            labelTmp.gameObject.SetActive(false);
        }

        static void ApplySprite(Image img, Sprite sprite, Image.Type type)
        {
            if (sprite == null) return;
            img.sprite = sprite;
            img.type = type;
        }

        static Image AddImage(Transform parent, string name, Color color)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.color = color;
            img.raycastTarget = false;
            return img;
        }

        static TextMeshProUGUI AddLayoutText(Transform parent, string name, float width, float height)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.sizeDelta = new Vector2(width, height);
            var le = go.AddComponent<LayoutElement>();
            le.preferredWidth = width;
            le.preferredHeight = height;
            var t = go.AddComponent<TextMeshProUGUI>();
            t.raycastTarget = false;
            return t;
        }

        static TextMeshProUGUI AddTextFromTopLeft(Transform parent, string name,
            float xFromLeft, float yFromTop, Vector2 size, Vector2 pivot)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = rt.anchorMax = new Vector2(0f, 1f);
            rt.pivot = pivot;
            rt.anchoredPosition = new Vector2(xFromLeft, -yFromTop);
            rt.sizeDelta = size;
            var t = go.AddComponent<TextMeshProUGUI>();
            t.raycastTarget = false;
            return t;
        }

        static void SetFromTopLeft(RectTransform rt, float xFromLeft, float yFromTop, Vector2 size)
        {
            rt.anchorMin = rt.anchorMax = new Vector2(0f, 1f);
            rt.pivot = new Vector2(0f, 1f);
            rt.anchoredPosition = new Vector2(xFromLeft, -yFromTop);
            rt.sizeDelta = size;
        }

        static void SetFromTopLeftCentered(RectTransform rt, float xCenter, float yCenter, Vector2 size)
        {
            rt.anchorMin = rt.anchorMax = new Vector2(0f, 1f);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.anchoredPosition = new Vector2(xCenter, -yCenter);
            rt.sizeDelta = size;
        }

        static void Stretch(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }
    }
}
