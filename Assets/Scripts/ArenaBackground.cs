using UnityEngine;

/// <summary>
/// Arena backdrop: one painted full-bleed plate, named by <see cref="plate"/>.
/// No Kenney layered silhouettes — if no plate loads at all, only the camera clear color shows.
/// </summary>
public class ArenaBackground : MonoBehaviour
{
    [Header("World Dimensions")]
    public float worldWidth  = 32f;
    public float worldHeight = 14f;

    /// <summary>
    /// Full <c>Resources</c> path of the backdrop. Defaults to the main-menu plate so the arena
    /// and the menu share one backdrop — see Documentation/DECISIONS.md for why this is one
    /// fixed plate and not a random roll.
    /// </summary>
    [Header("Arena Plate")]
    public string plate = "UI/Backgrounds/menu_bg";

    /// <summary>Tried in order only when <see cref="plate"/> is missing from Resources.</summary>
    static readonly string[] FallbackPlates =
    {
        "Backgrounds/arena_bg_forest",
        "Backgrounds/arena_bg_canyon",
        "Backgrounds/arena_bg_fortress",
        "Backgrounds/arena_bg_duel",
    };

    static readonly Color EmptyClear = new Color(0.05f, 0.08f, 0.16f);

    void Start()
    {
        if (!TryBuildPaintedPlate())
            ApplyEmptyClear();
    }

    bool TryBuildPaintedPlate()
    {
        var sprite = LoadSprite(plate);
        if (sprite == null)
        {
            foreach (string path in FallbackPlates)
            {
                sprite = LoadSprite(path);
                if (sprite != null) break;
            }
        }
        if (sprite == null) return false;

        ApplyEmptyClear();

        var go = MakeSprite("BG_ArenaPlate", sprite, -100);
        if (go == null) return false;
        var sr = go.GetComponent<SpriteRenderer>();
        sr.color = Color.white;
        float targetW = worldWidth * 1.35f;
        float targetH = worldHeight * 1.15f;
        ScaleToFill(go, targetW, targetH);
        go.transform.position = new Vector3(0f, 0.5f, 0f);
        return true;
    }

    void ApplyEmptyClear()
    {
        var cam = Camera.main;
        if (cam == null) return;
        cam.backgroundColor = EmptyClear;
        cam.clearFlags = CameraClearFlags.SolidColor;
    }

    GameObject MakeSprite(string name, Sprite sprite, int sortOrder)
    {
        if (sprite == null) return null;
        var go = new GameObject(name);
        go.transform.SetParent(transform);
        var sr = go.AddComponent<SpriteRenderer>();
        sr.sprite = sprite;
        sr.sortingOrder = sortOrder;
        return go;
    }

    void ScaleToFill(GameObject go, float width, float height)
    {
        var sr = go.GetComponent<SpriteRenderer>();
        if (sr == null || sr.sprite == null) return;
        float sw = sr.sprite.bounds.size.x;
        float sh = sr.sprite.bounds.size.y;
        go.transform.localScale = new Vector3(width / sw, height / sh, 1f);
    }

    static Sprite LoadSprite(string resourcePath)
    {
        var s = Resources.Load<Sprite>(resourcePath);
        if (s != null) return s;
        var all = Resources.LoadAll<Sprite>(resourcePath);
        if (all != null && all.Length > 0) return all[0];
        return null;
    }
}
