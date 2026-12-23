using UnityEngine;
using UnityEngine.SceneManagement;

namespace LaowuTrial
{
    // v1.9 second map "深窖" (Deep Cellar) playable: layout data
    // from the v1.8 plane draft (mirrors hidden/map2-v18.json,
    // audited by hidden/draw-map2-v18.py); ProjectSetup builds
    // scene Main2 from exactly this data, same coordinate system
    // as map 1 (x=mx-36, z=35.5-my), so every system (ghost,
    // presets, triggers, hiding, plane map, save, stats) is the
    // same code taking per-map data. No new assets, no creaky
    // floor. Map 1 behaviour and save keys are unchanged; map 2
    // save/stats keys carry a laowu2_ prefix.
    //
    // Layout rules (audited): interconnected asymmetric irregular
    // corridor network (west spine with a jog, north corridor with
    // a dropped east arm, centre ring, south-east ring); ordinary
    // rooms max 2 openings, locked rooms 1, hall 2 doors + exit = 3;
    // 4 locked rooms, 4 one-shot triggers, 1 dead-end arm, ghost
    // spawns at doors. Room indices mirror map 1 semantics
    // (0/3/10/16 locked with a book each, 8/13 crate rooms) so the
    // 6 book/key presets carry over unchanged.
    public partial class Game
    {
        // ---------- map select (persisted) ----------
        int selectedMap; // menu choice: 0 = 地窖, 1 = 深窖
        UnityEngine.UI.Button[] mapBtns = new UnityEngine.UI.Button[2];
        // Scene build index IS the map being played (Main=0, Main2=1).
        int currentMapCache = -1; // v2.41 scene index never changes in-run
        int currentMap => currentMapCache >= 0 ? currentMapCache
            : (currentMapCache = Mathf.Clamp(
                SceneManager.GetActiveScene().buildIndex, 0, 1));
        static string MapName(int m) => m == 1 ? "深窖" : "地窖";
        // Per-map persistence: map 1 keeps the original keys (old
        // saves/records untouched), map 2 gets laowu2_* keys.
        static string MapKey(string key, int map) => // v2.71 null key
            string.IsNullOrEmpty(key) ? "laowu_unknown"
            : map == 1 ? key.Replace("laowu_", "laowu2_") : key;
        string SelKey(string key) => MapKey(key, selectedMap);
        string RunKey(string key) => MapKey(key, currentMap);
        int TriggerTotal => currentMap == 1 ? 4 : 5;

        void LoadMapSelect()
        {
            selectedMap = Mathf.Clamp(PlayerPrefs.GetInt("laowu_map", 0), 0, 1);
        }

        void SelectMap(int m)
        {
            selectedMap = Mathf.Clamp(m, 0, 1);
            PlayerPrefs.SetInt("laowu_map", selectedMap);
            PlayerPrefs.Save();
            RefreshSaveInfo(); // continue/save note follow the choice
            RefreshMenuLabels();
        }

        // ---------- 深窖 layout data (map coords: x east, y south) ----------
        class Map2Room
        {
            public string name; public float x1, y1, x2, y2;
            public bool locked; public Vector2[] doors;
        }
        static readonly Map2Room[] Map2Rooms =
        {
            new Map2Room { name="锁房1", x1=3, y1=3, x2=11, y2=9, locked=true,
                doors=new[]{ new Vector2(11,6) } },
            new Map2Room { name="北西房", x1=16, y1=4, x2=23, y2=10,
                doors=new[]{ new Vector2(18,10), new Vector2(23,6) } },
            new Map2Room { name="北中房", x1=30, y1=3, x2=38, y2=9,
                doors=new[]{ new Vector2(30,6), new Vector2(34,9) } },
            new Map2Room { name="锁房2", x1=55, y1=3, x2=63, y2=10, locked=true,
                doors=new[]{ new Vector2(59,10) } },
            new Map2Room { name="西上房", x1=4, y1=16, x2=11, y2=23,
                doors=new[]{ new Vector2(11,20), new Vector2(8,23) } },
            new Map2Room { name="内西房", x1=18, y1=17, x2=25, y2=24,
                doors=new[]{ new Vector2(22,17), new Vector2(25,20) } },
            new Map2Room { name="中北房", x1=34, y1=16, x2=42, y2=23,
                doors=new[]{ new Vector2(34,20), new Vector2(42,20) } },
            new Map2Room { name="东上房", x1=52, y1=18, x2=60, y2=25,
                doors=new[]{ new Vector2(56,18), new Vector2(56,25) } },
            new Map2Room { name="西中房", x1=5, y1=31, x2=12, y2=38,
                doors=new[]{ new Vector2(12,35) } },
            new Map2Room { name="中西房", x1=20, y1=33, x2=27, y2=40,
                doors=new[]{ new Vector2(23,33), new Vector2(23,40) } },
            new Map2Room { name="锁房3", x1=4, y1=44, x2=12, y2=51, locked=true,
                doors=new[]{ new Vector2(12,47) } },
            new Map2Room { name="南西内房", x1=20, y1=47, x2=28, y2=54,
                doors=new[]{ new Vector2(20,51), new Vector2(26,47) } },
            new Map2Room { name="中东房", x1=38, y1=38, x2=46, y2=45,
                doors=new[]{ new Vector2(38,43), new Vector2(46,42) } },
            new Map2Room { name="东中房", x1=56, y1=36, x2=64, y2=43,
                doors=new[]{ new Vector2(56,40) } },
            new Map2Room { name="南中房", x1=34, y1=56, x2=42, y2=63,
                doors=new[]{ new Vector2(34,60), new Vector2(38,56) } },
            new Map2Room { name="南东房", x1=52, y1=54, x2=59, y2=61,
                doors=new[]{ new Vector2(54,54), new Vector2(59,58) } },
            new Map2Room { name="锁房4", x1=61, y1=55, x2=68, y2=62, locked=true,
                doors=new[]{ new Vector2(61,58) } },
        };
        // Hall (spawn) in the south, exit door in its south wall.
        static readonly float[] Map2Hall = { 16f, 56f, 26f, 64f };
        static readonly Vector2[] Map2HallDoors =
            { new Vector2(16, 60), new Vector2(26, 60) };
        static readonly Vector2 Map2Exit = new Vector2(21, 64);
        static readonly Vector2[][] Map2Segments =
        {
            new[] { new Vector2(16,60), new Vector2(14,60), new Vector2(14,44),
                    new Vector2(16.5f,44), new Vector2(16.5f,38), new Vector2(14,38),
                    new Vector2(14,6), new Vector2(11,6) },          // west spine -> locked1
            new[] { new Vector2(14,20), new Vector2(11,20) },
            new[] { new Vector2(14,35), new Vector2(12,35) },
            new[] { new Vector2(14,47), new Vector2(12,47) },
            new[] { new Vector2(14,51), new Vector2(20,51) },
            new[] { new Vector2(14,13), new Vector2(34,13) },        // north corridor
            new[] { new Vector2(18,13), new Vector2(18,10) },
            new[] { new Vector2(22,13), new Vector2(22,17) },
            new[] { new Vector2(34,13), new Vector2(34,9) },
            new[] { new Vector2(23,6), new Vector2(30,6) },
            new[] { new Vector2(34,13), new Vector2(42,13), new Vector2(42,15),
                    new Vector2(59,15), new Vector2(59,10) },         // north-east arm -> locked2
            new[] { new Vector2(56,15), new Vector2(56,18) },
            new[] { new Vector2(25,20), new Vector2(34,20) },
            new[] { new Vector2(29,20), new Vector2(29,28) },
            new[] { new Vector2(42,20), new Vector2(48,20), new Vector2(48,30.5f) },
            new[] { new Vector2(8,23), new Vector2(8,28), new Vector2(38,28),
                    new Vector2(38,30.5f), new Vector2(56,30.5f), new Vector2(56,25) }, // middle spine
            new[] { new Vector2(23,28), new Vector2(23,33) },
            new[] { new Vector2(23,40), new Vector2(23,43), new Vector2(38,43) },
            new[] { new Vector2(26,47), new Vector2(26,43) },
            new[] { new Vector2(46,42), new Vector2(50,42) },
            new[] { new Vector2(56,40), new Vector2(50,40), new Vector2(50,52) },
            new[] { new Vector2(38,56), new Vector2(38,52), new Vector2(54,52),
                    new Vector2(54,54) },                             // south loop
            new[] { new Vector2(44,52), new Vector2(44,62) },        // dead end
            new[] { new Vector2(26,60), new Vector2(34,60) },
            new[] { new Vector2(59,58), new Vector2(61,58) },
        };
        // 4 one-shot triggers: scream / baby cry / stinger / ghost breath.
        static readonly Vector2[] Map2Triggers =
            { new Vector2(48,15), new Vector2(16.5f,41),
              new Vector2(48,24), new Vector2(44,60) };
        // Ghost spawns, all at doors (A/B primary, third alternate).
        static readonly Vector2[] Map2GhostSpawns =
            { new Vector2(42,20), new Vector2(56,25), new Vector2(23,33) };
        // Wardrobe (hiding) rooms: west-upper/east-upper/sw-inner/south-mid.
        static readonly int[] Map2HideRooms = { 4, 7, 11, 14 };

    }
}
