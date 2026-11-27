using UnityEngine;
using UnityEngine.EventSystems;

/// <summary>
/// Ensures a single EventSystem exists. MainMenu was baked without one, so overlay
/// canvases (Daily Rewards, Settings, etc.) spawned at runtime had nothing to
/// deliver pointer clicks — buttons looked fine but did nothing.
/// </summary>
public static class UIEventSystem
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        Ensure();
    }

    public static void Ensure()
    {
        if (EventSystem.current != null) return;
        if (Object.FindObjectOfType<EventSystem>() != null) return;

        var go = new GameObject("EventSystem");
        go.AddComponent<EventSystem>();
        go.AddComponent<StandaloneInputModule>();
    }
}
