using UnityEngine;

/// <summary>
/// Per-match opponent identity for the unified Play funnel.
/// Human matches store Photon nickname (or "Opponent"); bot fallback stores a
/// roster entry so HUD / lobby / results can disguise Practice AI as a person.
/// </summary>
public static class MatchSession
{
    public static bool HasOpponent { get; private set; }
    public static bool IsBotFallback { get; private set; }
    public static string OpponentDisplayName { get; private set; } = "Opponent";
    public static Sprite OpponentAvatar { get; private set; }
    public static int OpponentCharacterIndex { get; private set; }

    public static void BeginHuman(string opponentName, Sprite avatar = null)
    {
        HasOpponent = true;
        IsBotFallback = false;
        OpponentDisplayName = string.IsNullOrWhiteSpace(opponentName) ? "Opponent" : opponentName.Trim();
        OpponentAvatar = avatar != null ? avatar : UIArtProvider.AvatarP2;
        OpponentCharacterIndex = -1;
    }

    public static void BeginBot(BotOpponentRoster.BotOpponent bot)
    {
        HasOpponent = true;
        IsBotFallback = true;
        OpponentDisplayName = bot.DisplayName;
        OpponentAvatar = bot.Avatar != null ? bot.Avatar : UIArtProvider.AvatarP2;
        OpponentCharacterIndex = bot.CharacterIndex;
    }

    public static void Clear()
    {
        HasOpponent = false;
        IsBotFallback = false;
        OpponentDisplayName = "Opponent";
        OpponentAvatar = null;
        OpponentCharacterIndex = -1;
    }

    /// <summary>Analytics / logging label for the current match.</summary>
    public static string OpponentTypeLabel
    {
        get
        {
            if (IsBotFallback) return "bot_fallback";
            if (HasOpponent) return "human";
            return GameMode.IsPractice ? "practice" : "human";
        }
    }
}
