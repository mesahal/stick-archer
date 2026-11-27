using UnityEngine;
using UnityEngine.EventSystems;

/// <summary>
/// Bottom-left round HUD button: press and hold to draw the bow, release to fire.
/// Holding anywhere on the arena still works — this is a visible thumb target for the same
/// gesture, not a replacement input scheme. Forwards to <see cref="TouchControls"/> so hold
/// state has one owner and the local archer is resolved in one place for online vs practice.
/// </summary>
public class HudFireButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler
{
    TouchControls controls;

    public void OnPointerDown(PointerEventData eventData) => SetHold(true);

    public void OnPointerUp(PointerEventData eventData) => SetHold(false);

    /// <summary>Drop the draw if the button is hidden mid-hold (round end, pause, results).</summary>
    void OnDisable()
    {
        if (controls != null)
            controls.SetHoldFromButton(false);
    }

    void SetHold(bool hold)
    {
        if (controls == null)
            controls = FindObjectOfType<TouchControls>();
        if (controls != null)
            controls.SetHoldFromButton(hold);
    }
}
