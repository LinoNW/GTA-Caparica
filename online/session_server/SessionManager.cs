namespace Caparica.Online.Backend;

public sealed record PlayerAccount(long AccountId, string Username, long BankBalance);

public sealed class MultiplayerSession
{
    public const int DefaultMaxPlayers = 32;

    public string SessionId { get; }
    public string Region { get; }
    public int MaxPlayers { get; }
    private readonly Dictionary<long, PlayerAccount> _players = new();

    public MultiplayerSession(string sessionId, string region, int maxPlayers = DefaultMaxPlayers)
    {
        SessionId = sessionId;
        Region = region;
        MaxPlayers = maxPlayers;
    }

    public int PlayerCount => _players.Count;

    public bool TryJoin(PlayerAccount player)
    {
        if (_players.Count >= MaxPlayers || _players.ContainsKey(player.AccountId))
        {
            return false;
        }
        _players[player.AccountId] = player;
        return true;
    }

    public bool Leave(long accountId) => _players.Remove(accountId);
}

public sealed class SessionManager
{
    private readonly Dictionary<string, MultiplayerSession> _sessions = new();

    public MultiplayerSession CreateSession(string region, int maxPlayers = MultiplayerSession.DefaultMaxPlayers)
    {
        var sessionId = $"caparica-{region.ToLowerInvariant()}-{Guid.NewGuid():N}"[..24];
        var session = new MultiplayerSession(sessionId, region, maxPlayers);
        _sessions[sessionId] = session;
        return session;
    }

    public MultiplayerSession? FindOpenSession(string region)
    {
        return _sessions.Values.FirstOrDefault(s =>
            string.Equals(s.Region, region, StringComparison.OrdinalIgnoreCase) &&
            s.PlayerCount < s.MaxPlayers);
    }

    public bool ValidateInventoryTransaction(PlayerAccount account, long cost)
    {
        return cost >= 0 && account.BankBalance >= cost;
    }
}
