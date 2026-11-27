using UnityEngine;
using UnityEngine.UI;
using TMPro;

// Attach to a UI Image — fills up as the player charges the shot
// Set Image Type = Filled, Fill Method = Horizontal in Inspector
public class ChargeMeterUI : MonoBehaviour
{
    public Image fillImage;
    public TextMeshProUGUI releaseToFireLabel;
    public TextMeshProUGUI maxChargeLabel;
    public RectTransform tipMarker;

    // Color transitions: green → yellow → red as charge increases
    public Gradient chargeGradient;

    // Well geometry used to park the tip marker (set by GameUISetup polish, or defaults).
    public float wellWidth = 528f;
    public float wellY = -6f;
    public float wellHeight = 28f;

    void Awake()
    {
        if (fillImage == null)
            fillImage = GetComponent<Image>();

        EnsureDefaultGradient();
        SetCharge(0f);
    }

    void EnsureDefaultGradient()
    {
        if (chargeGradient == null || chargeGradient.colorKeys.Length == 0)
        {
            chargeGradient = new Gradient();
            chargeGradient.SetKeys(
                new GradientColorKey[] {
                    new GradientColorKey(UIDesignSystem.Success, 0.00f),
                    new GradientColorKey(UIDesignSystem.Gold,    0.50f),
                    new GradientColorKey(UIDesignSystem.Danger,  1.00f),
                },
                new GradientAlphaKey[] {
                    new GradientAlphaKey(1f, 0f),
                    new GradientAlphaKey(1f, 1f),
                });
        }
    }

    public void SetCharge(float ratio)
    {
        if (fillImage == null) return;
        EnsureDefaultGradient();

        ratio = Mathf.Clamp01(ratio);
        fillImage.fillAmount = ratio;
        fillImage.color = chargeGradient.Evaluate(ratio);

        if (releaseToFireLabel != null)
            releaseToFireLabel.gameObject.SetActive(ratio >= 0.5f && ratio < 1f);

        if (maxChargeLabel != null)
        {
            bool isMax = ratio >= 0.995f;
            maxChargeLabel.gameObject.SetActive(isMax);
            if (isMax)
            {
                float pulse = 0.65f + Mathf.PingPong(Time.unscaledTime * 3f, 0.35f);
                Color max = UIDesignSystem.Danger;
                maxChargeLabel.color = new Color(max.r, max.g, max.b, pulse);
            }
        }

        UpdateTipMarker(ratio);
    }

    void UpdateTipMarker(float ratio)
    {
        if (tipMarker == null) return;

        bool show = ratio > 0.02f;
        if (tipMarker.gameObject.activeSelf != show)
            tipMarker.gameObject.SetActive(show);

        if (!show) return;

        float x = -wellWidth * 0.5f + wellWidth * ratio;
        float y = wellY + wellHeight * 0.5f + 2f;
        tipMarker.anchoredPosition = new Vector2(x, y);
    }
}
