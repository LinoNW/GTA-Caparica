using System.Text.Json;

namespace Caparica.MapEditor;

public sealed record SpawnPoint(string Id, string Category, float X, float Y, float Z, float Heading);

public sealed record MapZone(string Name, string District, IReadOnlyList<SpawnPoint> Spawns);

public static class Program
{
    public static int Main(string[] args)
    {
        var zones = new List<MapZone>
        {
            new(
                "Alcantara_Ponte25Abril",
                "Lisboa",
                new[]
                {
                    new SpawnPoint("sp_bridge_north", "vehicle", -120.0f, 1.0f, 40.0f, 180.0f),
                }
            ),
            new(
                "Almada_IC20",
                "Almada",
                new[]
                {
                    new SpawnPoint("sp_tolls_south", "police_patrol", 350.0f, 1.0f, -420.0f, 210.0f),
                }
            ),
            new(
                "Costa_da_Caparica",
                "Caparica",
                new[]
                {
                    new SpawnPoint("sp_monte_caparica", "player", 820.0f, 2.0f, -980.0f, 90.0f),
                }
            ),
        };

        var valid = ValidateZones(zones);
        Console.WriteLine($"[CaparicaMapEditor] Zonas carregadas: {zones.Count} | Valido: {valid}");

        if (args.Contains("--export-json"))
        {
            var json = JsonSerializer.Serialize(zones, new JsonSerializerOptions { WriteIndented = true });
            Console.WriteLine(json);
        }

        return valid ? 0 : 1;
    }

    public static bool ValidateZones(IEnumerable<MapZone> zones)
    {
        var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var zone in zones)
        {
            if (string.IsNullOrWhiteSpace(zone.Name) || zone.Spawns.Count == 0)
            {
                return false;
            }
            foreach (var spawn in zone.Spawns)
            {
                if (string.IsNullOrWhiteSpace(spawn.Id) || !seenIds.Add(spawn.Id))
                {
                    return false;
                }
            }
        }
        return true;
    }
}
