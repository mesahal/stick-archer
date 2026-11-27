using UnityEngine;

/// <summary>
/// Builds arena colliders only (spawn platforms, centre pillar, props).
/// Visual sprites are intentionally omitted until new platform/prop art is provided
/// under Assets/Art/Platforms/ (and synced to Resources). Old Kenney / white-square
/// fills were removed in the 2026-07-28 graphics cutover.
/// </summary>
public class ArenaGenerator : MonoBehaviour
{
    [Header("Arena Type")]
    public bool generateOnStart = false;
    public int arenaType = 0;

    [Header("Layout")]
    public float groundY = -4.5f;

    /// <summary>Last-generated centre pillar top Y.</summary>
    public float LastCenterY { get; private set; }

    static int SafeGroundLayer
    {
        get { int l = LayerMask.NameToLayer("Ground"); return l >= 0 ? l : 0; }
    }

    void Start()
    {
        if (generateOnStart) GenerateArena(arenaType);
    }

    public void GenerateArena(int type)
    {
        GenerateArena(type, Random.Range(int.MinValue, int.MaxValue));
    }

    /// <summary>Deterministic generation — both clients seeded the same get identical layouts.</summary>
    public void GenerateArena(int type, int seed)
    {
        Random.State prev = Random.state;
        Random.InitState(seed);
        try
        {
            BuildRandomized();
            SpawnProps();
        }
        finally
        {
            Random.state = prev;
        }
    }

    void BuildRandomized()
    {
        MakeGround();

        float p1Y = Random.Range(-2.8f, 1.4f);
        float p2Y = Random.Range(-2.8f, 1.4f);
        if (Mathf.Abs(p1Y - p2Y) > 3.0f)
            p2Y = p1Y + Mathf.Sign(p2Y - p1Y) * 3.0f;

        MakePlatform(-5.5f, p1Y, 3.5f, "Player1Spawn");
        MakePlatform( 5.5f, p2Y, 3.5f, "Player2Spawn");

        // Pillar top sits around the bow line — often just below it, sometimes just above.
        // It used to reach up to 1.8 above, which was survivable when the pillar was a thin
        // pole; now that the blocker is a proper wide tower, that much cover deadlocked
        // rounds outright (observed: neither archer could land a hit for minutes).
        float bowLine   = Mathf.Max(p1Y, p2Y) + 0.7f;
        float pillarTop = bowLine + Random.Range(-0.9f, 0.8f);
        pillarTop = Mathf.Clamp(pillarTop, groundY + 1.4f, 2.4f);
        float pillarWidth = Random.Range(0.7f, 1.1f);
        MakeCenterPillar(0f, pillarTop, pillarWidth);
    }

    void MakeGround()
    {
        // Collider only — no ground art. arena_bg_* already paints the arena floor, and
        // ground_strip is a 4.82-aspect band hung from groundY, so CoverWidth left ~100px of
        // flat brown across the bottom of the screen that belonged to no background.
        var go = new GameObject("Ground");
        go.transform.position = new Vector3(0f, groundY - 0.5f, 0f);
        try { go.tag = "Arena"; } catch { }
        go.layer = SafeGroundLayer;
        var col = go.AddComponent<BoxCollider2D>();
        col.size = new Vector2(40f, 1f);
    }

    void MakeCenterPillar(float centerX, float topY, float fallbackWidth)
    {
        float bottomY = groundY;
        float height  = Mathf.Max(0.6f, topY - bottomY);
        float centerY = bottomY + height * 0.5f;
        LastCenterY = topY;

        // Derive the blocker's width from the painted column's own proportions rather than
        // stretching the art onto an arbitrary width. The pillar is a chunky stone tower,
        // so a taller pillar is correspondingly wider — squashing it to ~1 unit is what made
        // it read as a black pole.
        //
        // Capped, though: at full height the natural width is ~3 units, and a blocker that
        // wide plus tall makes rounds unwinnable — both archers just plink off it. The cap
        // costs some horizontal squash on the tallest pillars only.
        const float MaxPillarWidth = 1.8f;
        float aspect = SpriteAspect("Platforms/platform_pillar");
        float width = aspect > 0f
            ? Mathf.Min(height * aspect, MaxPillarWidth)
            : fallbackWidth;

        var parent = new GameObject("Platform_Center");
        parent.transform.position = new Vector3(centerX, centerY, 0f);
        try { parent.tag = "Arena"; } catch { }
        parent.layer = SafeGroundLayer;

        var col = parent.AddComponent<BoxCollider2D>();
        col.size = new Vector2(width, height);
        TryAttachPlatformSprite(parent, "Platforms/platform_pillar", width, height);
    }

    /// <summary>Width / height of a platform sprite, or 0 when the art is missing.</summary>
    static float SpriteAspect(string resourcePath)
    {
        var sprite = LoadPlatformSprite(resourcePath);
        if (sprite == null) return 0f;
        Vector2 size = sprite.bounds.size;
        return size.y > 0.001f ? size.x / size.y : 0f;
    }

    void MakePlatform(float centerX, float topSurfaceY, float widthUnits, string spawnTag)
    {
        const float thickness = 0.6f;

        var parent = new GameObject(spawnTag != null ? $"Platform_{spawnTag}" : "Platform_Center");
        parent.transform.position = new Vector3(centerX, topSurfaceY, 0);
        try { parent.tag = "Arena"; } catch { }
        parent.layer = SafeGroundLayer;

        float bodyCenterY = -thickness * 0.5f;
        var col2d = parent.AddComponent<BoxCollider2D>();
        col2d.size   = new Vector2(widthUnits, thickness);
        col2d.offset = new Vector2(0f, bodyCenterY);

        TryAttachPlatformSprite(parent, "Platforms/platform_top", widthUnits, thickness,
            new Vector3(0f, bodyCenterY, 0f));

        if (spawnTag != null)
        {
            var existing = GameObject.Find(spawnTag);
            var sp = existing != null ? existing : new GameObject(spawnTag);
            sp.transform.position = new Vector3(centerX, topSurfaceY, 0f);
        }
    }

    void SpawnProps()
    {
        float top = groundY;
        MakeCrate(new Vector3(-3.0f, top + 0.3f, 0f), 0.6f, 1f);
        MakeCrate(new Vector3( 3.0f, top + 0.3f, 0f), 0.6f, 1f);
    }

    void MakeCrate(Vector3 pos, float size, float mass)
    {
        var go = new GameObject("Crate");
        go.transform.position = pos;
        try { go.tag = "Arena"; } catch { }
        go.layer = SafeGroundLayer;
        // Keep root at unit scale so the visual sprite fits the collider exactly.
        go.transform.localScale = Vector3.one;

        var col = go.AddComponent<BoxCollider2D>();
        col.size = new Vector2(size, size);

        var rb = go.AddComponent<Rigidbody2D>();
        rb.mass = mass;
        rb.gravityScale = 1f;
        rb.collisionDetectionMode = CollisionDetectionMode2D.Continuous;
        rb.interpolation = RigidbodyInterpolation2D.Interpolate;

        TryAttachPlatformSprite(go, "Platforms/crate", size, size);
    }

    static Sprite LoadPlatformSprite(string resourcePath)
    {
        var sprite = Resources.Load<Sprite>(resourcePath);
        if (sprite != null) return sprite;
        var all = Resources.LoadAll<Sprite>(resourcePath);
        return all != null && all.Length > 0 ? all[0] : null;
    }

    /// <summary>How a platform sprite is fitted to its collider box.</summary>
    enum SpriteFit
    {
        /// <summary>Fill the box exactly. Only correct when the art is authored at the box aspect.</summary>
        Stretch,
        /// <summary>Uniform scale to the box width, hung from the box's top edge. Extra height
        /// falls away below the surface — used for the ground, whose collider is a thin
        /// 40×1 strip but whose art is a chunky ledge.</summary>
        CoverWidth,
    }

    /// <summary>
    /// Optional visual on a child so collider/localScale on the root stay correct.
    /// Missing art = empty (collider-only).
    /// </summary>
    static void TryAttachPlatformSprite(GameObject go, string resourcePath, float worldW, float worldH,
        Vector3 localPos = default, SpriteFit fit = SpriteFit.Stretch)
    {
        var sprite = LoadPlatformSprite(resourcePath);
        if (sprite == null) return;

        float sw = sprite.bounds.size.x;
        float sh = sprite.bounds.size.y;
        if (sw <= 0.001f || sh <= 0.001f) return;

        var visual = new GameObject("Visual");
        visual.transform.SetParent(go.transform, false);
        var sr = visual.AddComponent<SpriteRenderer>();
        sr.sprite = sprite;
        sr.color = Color.white;
        sr.sortingOrder = 3;

        Vector3 pos = localPos;
        if (fit == SpriteFit.CoverWidth)
        {
            float s = worldW / sw;
            visual.transform.localScale = new Vector3(s, s, 1f);
            // Align the art's top edge with the top of the collider box so the painted
            // surface is exactly the surface players stand on.
            pos.y = localPos.y + worldH * 0.5f - sh * s * 0.5f;
        }
        else
        {
            visual.transform.localScale = new Vector3(worldW / sw, worldH / sh, 1f);
        }

        visual.transform.localPosition = pos;
    }
}
