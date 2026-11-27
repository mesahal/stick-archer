using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// Cycles an Image's sprite while searching for an opponent (word-guess style reel).
/// </summary>
public class MatchmakingAvatarShuffle : MonoBehaviour
{
    public Image target;
    public float intervalSeconds = 0.1f;

    Sprite[] _sprites;
    int _index;
    float _elapsed;
    bool _running;

    public void Begin(Sprite[] sprites)
    {
        _sprites = sprites;
        _index = 0;
        _elapsed = 0f;
        _running = _sprites != null && _sprites.Length > 0 && target != null;
        if (_running)
            target.sprite = _sprites[0];
    }

    public void Settle(Sprite sprite)
    {
        _running = false;
        if (target == null) return;
        if (sprite != null)
        {
            target.sprite = sprite;
            target.color = Color.white;
        }
    }

    public void Stop()
    {
        _running = false;
    }

    void Update()
    {
        if (!_running || _sprites == null || _sprites.Length == 0 || target == null) return;

        _elapsed += Time.unscaledDeltaTime;
        if (_elapsed < intervalSeconds) return;
        _elapsed = 0f;
        _index = (_index + 1) % _sprites.Length;
        target.sprite = _sprites[_index];
        target.color = Color.white;
    }
}
