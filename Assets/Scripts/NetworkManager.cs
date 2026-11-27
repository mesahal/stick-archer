using UnityEngine;
using System.Collections;
using Photon.Pun;
using Photon.Realtime;
using UnityEngine.SceneManagement;
using StickArcher.Analytics;

public class NetworkManager : MonoBehaviourPunCallbacks
{
    public static NetworkManager Instance;

    [Header("Spawn Points (auto-found if null)")]
    public Transform player1SpawnPoint;
    public Transform player2SpawnPoint;

    [Header("Bot Fallback")]
    [Tooltip("If no human opponent joins within this many seconds, start a disguised bot match.")]
    public float botFallbackSeconds = 10f;

    [Tooltip("Brief pause after settling the matchmaking UI before loading the arena.")]
    public float matchedPresentationSeconds = 1f;

    bool _matchStarted;
    bool _searchCancelled;
    Coroutine _botFallbackCo;
    Coroutine _startMatchCo;
    bool _hasSpawnedLocal;
    bool suppressDisconnectError;

    void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }
        Instance = this;
        DontDestroyOnLoad(gameObject);
        SceneManager.sceneLoaded += OnSceneLoaded;
    }

    void OnDestroy()
    {
        SceneManager.sceneLoaded -= OnSceneLoaded;
    }

    void OnSceneLoaded(UnityEngine.SceneManagement.Scene scene, LoadSceneMode mode)
    {
        if (scene.name == "GameArena")
            RefreshSpawnPoints();
    }

    void RefreshSpawnPoints()
    {
        var p1 = GameObject.Find("Player1Spawn");
        var p2 = GameObject.Find("Player2Spawn");
        if (p1 != null) player1SpawnPoint = p1.transform;
        if (p2 != null) player2SpawnPoint = p2.transform;
    }

    public void ConnectAndPlay()
    {
        _hasSpawnedLocal = false;
        suppressDisconnectError = false;
        _searchCancelled = false;
        _matchStarted = false;
        MatchSession.Clear();

        if (_botFallbackCo != null) StopCoroutine(_botFallbackCo);
        if (_startMatchCo != null) { StopCoroutine(_startMatchCo); _startMatchCo = null; }
        _botFallbackCo = StartCoroutine(BotFallbackTimer());

        PhotonNetwork.AutomaticallySyncScene = true;
        PhotonNetwork.GameVersion = "1.0";
        Analytics.Log(GameEvents.MenuPlayOnline);
        MatchmakingScreen.Begin();
        MatchmakingScreen.Show("Finding opponent...");

        if (PhotonNetwork.InRoom)
        {
            if (PhotonNetwork.CurrentRoom.PlayerCount == 2)
                BeginHumanMatch();
            return;
        }

        if (PhotonNetwork.IsConnectedAndReady)
        {
            PhotonNetwork.JoinRandomRoom();
            return;
        }

        if (PhotonNetwork.IsConnected)
            return;

        PhotonNetwork.ConnectUsingSettings();
    }

    /// <summary>Leave the queue without starting a match. Safe while already on MainMenu.</summary>
    public void CancelMatchmaking()
    {
        if (_matchStarted) return;

        _searchCancelled = true;
        suppressDisconnectError = true;
        if (_botFallbackCo != null) { StopCoroutine(_botFallbackCo); _botFallbackCo = null; }
        if (_startMatchCo != null) { StopCoroutine(_startMatchCo); _startMatchCo = null; }

        MatchSession.Clear();
        PhotonNetwork.AutomaticallySyncScene = false;

        if (PhotonNetwork.InRoom)
            PhotonNetwork.LeaveRoom();
        else if (PhotonNetwork.IsConnected)
            PhotonNetwork.Disconnect();
    }

    public override void OnConnectedToMaster()
    {
        if (_searchCancelled || _matchStarted) return;
        MatchmakingScreen.Show("Finding opponent...");
        PhotonNetwork.JoinRandomRoom();
    }

    public override void OnJoinRandomFailed(short returnCode, string message)
    {
        if (_searchCancelled || _matchStarted) return;
        MatchmakingScreen.Show("Finding opponent...");
        RoomOptions options = new RoomOptions { MaxPlayers = 2, IsOpen = true, IsVisible = true };
        PhotonNetwork.CreateRoom(null, options);
    }

    public override void OnJoinedRoom()
    {
        if (_searchCancelled || _matchStarted) return;
        MatchmakingScreen.Show("Finding opponent...");

        if (PhotonNetwork.CurrentRoom.PlayerCount == 2)
            BeginHumanMatch();
    }

    public override void OnPlayerEnteredRoom(Player newPlayer)
    {
        if (_searchCancelled || _matchStarted) return;
        if (PhotonNetwork.CurrentRoom.PlayerCount == 2)
            BeginHumanMatch();
    }

    IEnumerator BotFallbackTimer()
    {
        yield return new WaitForSecondsRealtime(botFallbackSeconds);
        if (!_matchStarted && !_searchCancelled)
            StartBotMatch();
    }

    /// <summary>Disconnect Photon and start a local AI match presented as a human opponent.</summary>
    public void StartBotMatch()
    {
        if (_matchStarted || _searchCancelled) return;
        _matchStarted = true;
        if (_botFallbackCo != null) { StopCoroutine(_botFallbackCo); _botFallbackCo = null; }

        var bot = BotOpponentRoster.PickRandom();
        MatchSession.BeginBot(bot);
        if (_startMatchCo != null) StopCoroutine(_startMatchCo);
        _startMatchCo = StartCoroutine(StartBotMatchAfterPresentation());
    }

    IEnumerator StartBotMatchAfterPresentation()
    {
        MatchmakingScreen.Settle(MatchSession.OpponentDisplayName, MatchSession.OpponentAvatar);
        yield return new WaitForSecondsRealtime(matchedPresentationSeconds);

        suppressDisconnectError = true;
        PhotonNetwork.AutomaticallySyncScene = false;
        if (PhotonNetwork.IsConnected) PhotonNetwork.Disconnect();

        GameMode.Current = GameMode.Mode.Practice;
        GameMode.Difficulty = GameMode.AIDifficulty.Normal;
        SceneManager.LoadScene("GameArena");
    }

    void BeginHumanMatch()
    {
        if (_matchStarted || _searchCancelled) return;
        _matchStarted = true;
        if (_botFallbackCo != null) { StopCoroutine(_botFallbackCo); _botFallbackCo = null; }

        string opponentName = ResolveHumanOpponentName();
        MatchSession.BeginHuman(opponentName, UIArtProvider.AvatarP2);
        if (_startMatchCo != null) StopCoroutine(_startMatchCo);
        _startMatchCo = StartCoroutine(StartHumanMatchAfterPresentation());
    }

    IEnumerator StartHumanMatchAfterPresentation()
    {
        MatchmakingScreen.Settle(MatchSession.OpponentDisplayName, MatchSession.OpponentAvatar);
        yield return new WaitForSecondsRealtime(matchedPresentationSeconds);

        if (!PhotonNetwork.IsMasterClient) yield break;

        int type = Random.Range(0, 3);
        int seed = Random.Range(int.MinValue, int.MaxValue);
        var props = new ExitGames.Client.Photon.Hashtable
        {
            { "_at", type },
            { "_as", seed }
        };
        PhotonNetwork.CurrentRoom.SetCustomProperties(props);
        PhotonNetwork.LoadLevel("GameArena");
    }

    static string ResolveHumanOpponentName()
    {
        if (!PhotonNetwork.InRoom) return "Opponent";
        foreach (var p in PhotonNetwork.PlayerList)
        {
            if (p == null || p.IsLocal) continue;
            if (!string.IsNullOrWhiteSpace(p.NickName))
                return p.NickName;
        }
        return "Opponent";
    }

    public int GetPlayerSlot(int actorNumber)
    {
        Player[] players = PhotonNetwork.PlayerList;
        if (players == null || players.Length == 0)
            return actorNumber == 2 ? 2 : 1;

        int firstActor = int.MaxValue;
        int secondActor = int.MaxValue;
        foreach (Player player in players)
        {
            if (player == null) continue;
            int actor = player.ActorNumber;
            if (actor < firstActor)
            {
                secondActor = firstActor;
                firstActor = actor;
            }
            else if (actor < secondActor)
            {
                secondActor = actor;
            }
        }

        return actorNumber == secondActor ? 2 : 1;
    }

    public void SpawnLocalPlayer()
    {
        if (_hasSpawnedLocal) return;
        _hasSpawnedLocal = true;

        if (player1SpawnPoint == null || player2SpawnPoint == null)
            RefreshSpawnPoints();

        int actor = PhotonNetwork.LocalPlayer.ActorNumber;
        int playerSlot = GetPlayerSlot(actor);
        int selectedCharacter = CharacterSelectUI.SelectedCharacter;
        Vector3 spawnPos = playerSlot == 1
            ? (player1SpawnPoint != null ? player1SpawnPoint.position : new Vector3(-3.5f, 1f, 0))
            : (player2SpawnPoint != null ? player2SpawnPoint.position : new Vector3( 3.5f, 1f, 0));

        GameObject archerObj = PhotonNetwork.Instantiate("Archer", spawnPos, Quaternion.identity,
            0, new object[] { playerSlot, selectedCharacter });

        archerObj.transform.position = SpawnAlignment.AlignFeetTo(archerObj, spawnPos);

        Archer archer = archerObj.GetComponent<Archer>();
        archer.spawnPosition = spawnPos;
        archer.selectedCharacterIndex = selectedCharacter;
    }

    public override void OnLeftRoom()
    {
        _hasSpawnedLocal = false;
    }

    public override void OnPlayerLeftRoom(Player otherPlayer)
    {
        UIManager.Instance?.ShowOpponentLeft();
    }

    public override void OnDisconnected(DisconnectCause cause)
    {
        if (suppressDisconnectError)
        {
            suppressDisconnectError = false;
            return;
        }

        if (_searchCancelled) return;

        // Connection failed before a match → disguised bot so Play always leads somewhere.
        if (!_matchStarted)
        {
            StartBotMatch();
            return;
        }

        ErrorModalUI.EnsureInstance()?.ShowConnectionError(cause.ToString());
    }

    public void ReturnToMenu()
    {
        suppressDisconnectError = true;
        _hasSpawnedLocal = false;
        _searchCancelled = true;
        if (_botFallbackCo != null) { StopCoroutine(_botFallbackCo); _botFallbackCo = null; }
        if (_startMatchCo != null) { StopCoroutine(_startMatchCo); _startMatchCo = null; }
        MatchSession.Clear();

        if (PhotonNetwork.InRoom)
            PhotonNetwork.LeaveRoom();
        else if (PhotonNetwork.IsConnected)
            PhotonNetwork.Disconnect();

        SceneManager.LoadScene("MainMenu");
    }
}
