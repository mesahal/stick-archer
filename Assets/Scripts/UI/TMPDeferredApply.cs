using System;
using System.Collections;
using System.Collections.Generic;
using TMPro;
using UnityEngine;

/// <summary>
/// Carries deferred TMP material work until the label's GameObject is actually enabled.
/// Scheduled by <see cref="TMPSafe"/>; self-destructs once every pending action has run.
/// </summary>
[DisallowMultipleComponent]
public class TMPDeferredApply : MonoBehaviour
{
    TMP_Text _text;
    readonly List<Action<TMP_Text>> _pending = new List<Action<TMP_Text>>();

    internal static void Schedule(TMP_Text text, Action<TMP_Text> apply)
    {
        var holder = text.GetComponent<TMPDeferredApply>();
        if (holder == null) holder = text.gameObject.AddComponent<TMPDeferredApply>();
        holder._text = text;
        holder._pending.Add(apply);
    }

    void OnEnable() => StartCoroutine(FlushNextFrame());

    // One frame of slack so TMP's own Awake/OnEnable has finished wiring the canvas renderer
    // and default material before we ask it to instance one. Frame-based, so it still ticks
    // while the pause menu holds Time.timeScale at 0.
    IEnumerator FlushNextFrame()
    {
        yield return null;

        if (_text == null || _text.fontSharedMaterial == null)
        {
            // No font asset ever arrived — drop the work rather than throw again.
            _pending.Clear();
            Destroy(this);
            yield break;
        }

        Flush();
        Destroy(this);
    }

    void Flush()
    {
        for (int i = 0; i < _pending.Count; i++)
        {
            try { _pending[i]?.Invoke(_text); }
            catch (Exception e)
            {
                Debug.LogWarning($"[TMPSafe] Deferred text styling failed on '{name}': {e.Message}");
            }
        }
        _pending.Clear();
    }
}
