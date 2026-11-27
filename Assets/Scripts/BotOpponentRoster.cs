using UnityEngine;

/// <summary>
/// Small local roster of fake opponents for bot-fallback matchmaking.
/// Presented like real players (name + avatar); AI difficulty stays Normal.
/// </summary>
public static class BotOpponentRoster
{
    public struct BotOpponent
    {
        public string DisplayName;
        public Sprite Avatar;
        public int CharacterIndex; // 0 Adventurer, 1 Soldier
    }

    static readonly string[] Names =
    {
        "Fatima Ahmed",
        "Kai Nakamura",
        "Sofia Reyes",
        "Marcus Cole",
        "Aisha Khan",
        "Leo Petrov",
        "Nora Blake",
        "Diego Santos",
        "Yuki Tanaka",
        "Amara Okonkwo",
    };

    static int _lastIndex = -1;

    public static BotOpponent PickRandom()
    {
        int index = Random.Range(0, Names.Length);
        if (Names.Length > 1 && index == _lastIndex)
            index = (index + 1) % Names.Length;
        _lastIndex = index;

        // Alternate avatars / character art so the settle feels varied.
        bool useP1 = (index % 2) == 0;
        return new BotOpponent
        {
            DisplayName = Names[index],
            Avatar = useP1 ? UIArtProvider.AvatarP1 : UIArtProvider.AvatarP2,
            CharacterIndex = useP1 ? 0 : 1,
        };
    }

    /// <summary>Sprites used while the matchmaking reel is shuffling.</summary>
    public static Sprite[] ShuffleAvatars()
    {
        var a = UIArtProvider.AvatarP1;
        var b = UIArtProvider.AvatarP2;
        if (a == null && b == null) return System.Array.Empty<Sprite>();
        if (a == null) return new[] { b };
        if (b == null) return new[] { a };
        return new[] { a, b };
    }
}
