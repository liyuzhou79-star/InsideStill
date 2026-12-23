using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v1.3 map item / plane map / random item presets.
    // No new assets: the map item reuses the CC0 Death Book model on
    // the hall table (placed by ProjectSetup); the plane map is UI
    // rectangles drawn from the approved v4 layout data (same rooms /
    // corridor polylines as hidden/map07-v4.json). No creaky floor.
    public partial class Game
    {
        // ---------- v4 layout data (map coords: x east, y south) ----------
        class MapRoom { public string name; public float x1, y1, x2, y2; public bool locked; }
        static readonly MapRoom[] MapRooms =
        {
            new MapRoom { name="Locked1", x1=4f, y1=4f, x2=12f, y2=10f, locked=true },
            new MapRoom { name="NorthWest", x1=16f, y1=3f, x2=23f, y2=9f, locked=false },
            new MapRoom { name="NorthEast", x1=47f, y1=4f, x2=54f, y2=10f, locked=false },
            new MapRoom { name="Locked2", x1=57f, y1=7f, x2=65f, y2=14f, locked=true },
            new MapRoom { name="WestUpper", x1=8f, y1=17f, x2=15f, y2=23f, locked=false },
            new MapRoom { name="InnerWest", x1=24f, y1=17f, x2=30f, y2=24f, locked=false },
            new MapRoom { name="InnerEast", x1=43f, y1=18f, x2=50f, y2=25f, locked=false },
            new MapRoom { name="EastUpper", x1=58f, y1=22f, x2=65f, y2=28f, locked=false },
            new MapRoom { name="WestMid", x1=4f, y1=31f, x2=11f, y2=38f, locked=false },
            new MapRoom { name="MidWest", x1=19f, y1=33f, x2=26f, y2=39f, locked=false },
            new MapRoom { name="Locked3", x1=6f, y1=47f, x2=14f, y2=54f, locked=true },
            new MapRoom { name="SouthWest", x1=22f, y1=46f, x2=29f, y2=53f, locked=false },
            new MapRoom { name="MidEast", x1=38f, y1=40f, x2=46f, y2=47f, locked=false },
            new MapRoom { name="EastMid", x1=55f, y1=38f, x2=63f, y2=45f, locked=false },
            new MapRoom { name="SouthMid", x1=30f, y1=58f, x2=38f, y2=65f, locked=false },
            new MapRoom { name="SouthEast", x1=48f, y1=56f, x2=56f, y2=63f, locked=false },
            new MapRoom { name="Locked4", x1=59f, y1=57f, x2=67f, y2=64f, locked=true },
        };
        // Exit hall (spawn), exit door in its north wall at (36, 4).
        static readonly float[] HallRect = { 31f, 4f, 41f, 12f };
        static readonly Vector2[][] MapSegments =
        {
            new[] { new Vector2(31f, 8f), new Vector2(25f, 8f), new Vector2(25f, 14f), new Vector2(19f, 14f), new Vector2(19f, 9f) },
            new[] { new Vector2(16f, 6f), new Vector2(14f, 6f), new Vector2(14f, 8f), new Vector2(12f, 8f) },
            new[] { new Vector2(19f, 14f), new Vector2(12f, 14f), new Vector2(12f, 17f) },
            new[] { new Vector2(15f, 21f), new Vector2(24f, 21f) },
            new[] { new Vector2(30f, 20f), new Vector2(36f, 20f), new Vector2(36f, 12f) },
            new[] { new Vector2(17f, 21f), new Vector2(17f, 36f), new Vector2(19f, 36f) },
            new[] { new Vector2(11f, 34f), new Vector2(17f, 34f) },
            new[] { new Vector2(8f, 38f), new Vector2(8f, 44f), new Vector2(18f, 44f), new Vector2(18f, 52f), new Vector2(14f, 52f) },
            new[] { new Vector2(18f, 48f), new Vector2(22f, 48f) },
            new[] { new Vector2(8f, 44f), new Vector2(3f, 44f), new Vector2(3f, 62f), new Vector2(12f, 62f), new Vector2(12f, 67f), new Vector2(57.5f, 67f), new Vector2(57.5f, 60f), new Vector2(59f, 60f) },
            new[] { new Vector2(29f, 50f), new Vector2(34f, 50f), new Vector2(34f, 58f) },
            new[] { new Vector2(23f, 39f), new Vector2(23f, 43f), new Vector2(38f, 43f) },
            new[] { new Vector2(36f, 20f), new Vector2(36f, 36f), new Vector2(30f, 36f), new Vector2(30f, 43f) },
            new[] { new Vector2(36f, 31f), new Vector2(44f, 31f), new Vector2(44f, 36f) },
            new[] { new Vector2(36f, 27f), new Vector2(54f, 27f), new Vector2(54f, 22f), new Vector2(50f, 22f) },
            new[] { new Vector2(54f, 26f), new Vector2(58f, 26f) },
            new[] { new Vector2(41f, 8f), new Vector2(44f, 8f), new Vector2(44f, 14f), new Vector2(51f, 14f), new Vector2(51f, 10f) },
            new[] { new Vector2(54f, 7f), new Vector2(55.5f, 7f), new Vector2(55.5f, 11f), new Vector2(57f, 11f) },
            new[] { new Vector2(44f, 14f), new Vector2(40f, 14f), new Vector2(40f, 21f), new Vector2(43f, 21f) },
            new[] { new Vector2(61f, 22f), new Vector2(61f, 16f), new Vector2(55.5f, 16f), new Vector2(55.5f, 11f) },
            new[] { new Vector2(54f, 27f), new Vector2(54f, 34f), new Vector2(59f, 34f), new Vector2(59f, 38f) },
            new[] { new Vector2(55f, 41f), new Vector2(50f, 41f), new Vector2(50f, 52f), new Vector2(52f, 52f), new Vector2(52f, 56f) },
            new[] { new Vector2(42f, 47f), new Vector2(42f, 52f), new Vector2(44f, 52f), new Vector2(44f, 63f), new Vector2(38f, 63f) },
            new[] { new Vector2(44f, 59f), new Vector2(48f, 59f) },
        };
        const float MapCorridorHalf = 1.35f; // constant width 2.7

        // ---------- random presets (6 fixed sets) ----------
        // BookRooms[p][bookIdx] = room index, KeyRooms[p][keyIdx] = room.
        // Every set: 4 keys in OPEN rooms, books 4 locked + 4 open,
        // one book per locked room -> no softlock (corridor network is
        // fully open, locked rooms are single-door dead ends, 4 keys
        // for 4 locks). Preset 0 = the v1.2 layout exactly, so a v1.2
        // save (no preset field) continues where it left off.
        // Room idx: 0 Locked1 1 NorthWest 2 NorthEast 3 Locked2
        // 4 WestUpper 5 InnerWest 6 InnerEast 7 EastUpper 8 WestMid(crate)
        // 9 MidWest 10 Locked3 11 SouthWest 12 MidEast 13 EastMid(crate)
        // 14 SouthMid 15 SouthEast 16 Locked4
        static readonly int[][] PresetBookRooms =
        {
            new[] { 0, 1, 3, 6, 8, 10, 13, 16 },   // 0: v1.2 original
            new[] { 0, 5, 3, 7, 11, 10, 15, 16 },  // 1: books InnerWest/EastUpper/SouthWest/SouthEast
            new[] { 0, 2, 3, 4, 12, 10, 14, 16 },  // 2: books NorthEast/WestUpper/MidEast/SouthMid
            new[] { 0, 8, 3, 9, 13, 10, 11, 16 },  // 3: books WestMid(crate)/MidWest/EastMid(crate)/SouthWest
            new[] { 0, 1, 3, 7, 12, 10, 15, 16 },  // 4: books NorthWest/EastUpper/MidEast/SouthEast
            new[] { 0, 2, 3, 5, 8, 10, 14, 16 },  // 5: books NorthEast/InnerWest/WestMid(crate)/SouthMid
        };
        static readonly int[][] PresetKeyRooms =
        {
            new[] { 2, 4, 9, 12 },    // 0: NorthEast/WestUpper/MidWest/MidEast (v1.2)
            new[] { 1, 8, 9, 13 },    // 1: NorthWest/WestMid(crate)/MidWest/EastMid(crate)
            new[] { 6, 7, 8, 15 },    // 2: InnerEast/EastUpper/WestMid(crate)/SouthEast
            new[] { 1, 5, 12, 14 },   // 3: NorthWest/InnerWest/MidEast/SouthMid
            new[] { 4, 6, 13, 11 },   // 4: WestUpper/InnerEast/EastMid(crate)/SouthWest
            new[] { 7, 9, 13, 15 },   // 5: EastUpper/MidWest/EastMid(crate)/SouthEast
        };
        int presetIndex;
        int PresetPick(int count,int salt)=>count<=0?0:((presetIndex*7+salt)%count+count)%count; // v2.21
        // Item hidden inside a crate until it opens: crate name ->
        // (kind, idx). WestMid/EastMid anchors are the crate spots.
        readonly Dictionary<string, (string kind, int idx)> crateItems =
            new Dictionary<string, (string, int)>();

        // Move books/keys to this preset's room anchors (ItemSpot_<room>
        // placed by ProjectSetup: wall spot clear of doors/furniture,
        // crate centre for WestMid/EastMid). All items become visible
        // except a crate-hidden one; the caller re-hides collected
        // items (continue) or none (new game).
        void ApplyPreset(int p)
        {
            presetIndex = Mathf.Clamp(p, 0, PresetBookRooms.Length - 1);
            crateItems.Clear();
            // v2.70 short/null item arrays must not kill new-game setup
            for (int i = 0; i < 8 && books != null && i < books.Length
                && i < PresetBookRooms[presetIndex].Length; i++)
                PlacePresetItem(books[i], "book", i, PresetBookRooms[presetIndex][i]);
            for (int i = 0; i < 4 && keys != null && i < keys.Length
                && i < PresetKeyRooms[presetIndex].Length; i++)
                PlacePresetItem(keys[i], "key", i, PresetKeyRooms[presetIndex][i]);
            var b2Anchor = GameObject.Find("ItemSpot_B2"); // v2.15 1 book in B2
            if (b2Anchor != null && books != null && books.Length > 7
                && books[7] != null) // v2.70
            {
                books[7].transform.position = b2Anchor.transform.position;
                books[7].transform.rotation = Quaternion.Euler(-66f, 20f, 8f);
                books[7].SetActive(true);
            }
            RepickCross(); // v2.96 cross follows preset
            RepickCrowbar(); // v3.18 crowbar follows preset
            Debug.Log("[LaowuTrial] v1.3 preset=" + presetIndex
                + " bookRooms=" + string.Join(",", PresetBookRooms[presetIndex])
                + " keyRooms=" + string.Join(",", PresetKeyRooms[presetIndex]));
        }

        // Semantic room names by index, shared by both maps (scene
        // anchors/doors/crates carry these names on either map).
        static readonly string[] RoomNames =
        {
            "Locked1", "NorthWest", "NorthEast", "Locked2", "WestUpper",
            "InnerWest", "InnerEast", "EastUpper", "WestMid", "MidWest",
            "Locked3", "SouthWest", "MidEast", "EastMid", "SouthMid",
            "SouthEast", "Locked4",
        };

        void PlacePresetItem(GameObject item, string kind, int idx, int roomIdx)
        {
            if (item == null) return;
            if (roomIdx < 0 || roomIdx >= RoomNames.Length) // v2.70
            { item.SetActive(true); return; }
            var anchor = GameObject.Find("ItemSpot_" + RoomNames[roomIdx]);
            if (anchor == null)
            {
                Debug.LogError("[LaowuTrial] v1.3 missing anchor ItemSpot_" + RoomNames[roomIdx]);
                item.SetActive(true);
                return;
            }
            bool inCrate = roomIdx == 8 || roomIdx == 13; // WestMid / EastMid
            Vector3 a = anchor.transform.position;
            if (float.IsNaN(a.x) || float.IsNaN(a.y) || float.IsNaN(a.z)) // v2.70
            { item.SetActive(true); return; }
            float rotY = anchor.transform.eulerAngles.y;
            if (inCrate)
            {
                crateItems[roomIdx == 8 ? "Crate_Book5" : "Crate_Book7"] = (kind, idx);
                item.transform.position = a + new Vector3(0f, kind == "book" ? 0.24f : 0.30f, 0f);
                item.transform.rotation = kind == "book"
                    ? Quaternion.Euler(-90f, 0f, 15f) : Quaternion.Euler(0f, 35f, 0f);
                item.SetActive(false); // revealed by OpenCrate
            }
            else if (kind == "book")
            {
                item.transform.position = a + new Vector3(0f, 0.21f, 0f);
                item.transform.rotation = Quaternion.Euler(-66f,
                    rotY + ((idx * 7) % 17) - 8f, 8f); // leaning, slight disorder
                item.SetActive(true);
            }
            else
            {
                Vector3 inward = Quaternion.Euler(0f, rotY, 0f) * Vector3.forward;
                item.transform.position = a + inward * 0.33f + new Vector3(0f, 0.14f, 0f);
                item.transform.rotation = Quaternion.Euler(0f, rotY + 35f, 0f);
                item.SetActive(true);
            }
            foreach (var col in item.GetComponentsInChildren<Collider>(true))
                if (col != null) col.enabled = true; // v2.70
        }

        // ---------- v2.1 hand-drawn map on a picked-up sheet ----------
        // Old flat-colour map discarded. Parchment (CC0, Luke.RUSTLTD
        // opengameart.org/node/8797) + blood splat (already credited)
        // + ink lines only where the player has actually walked:
        // unvisited areas do not exist on the paper at all.
        GameObject mapItem, mapBtn, mapPanel, mapMarker, exitMarkObj;
        RectTransform mapMarkerRt; // v2.40
        Text exitLabelObj;
        Text[] lockLabels = new Text[4];
        string[] lockRooms = new string[4];
        int[] lockZoneIdx = new int[4];
        int hallZoneIdx = -1;
        HandMapGraphic handMap;
        bool hasMap, mapOpen;

        // Visited zones: hall + 17 rooms + corridor chunks (~2.7m
        // each, so a corridor is drawn piece by piece as walked).
        // Saved as a 0/1 string; a length mismatch (pre-2.1 save)
        // keeps only the hall and the sheet is redrawn from there.
        readonly List<float[]> zoneRects = new List<float[]>(); // x1,y1,x2,y2
        readonly List<bool> zoneIsRoom = new List<bool>();
        bool[] visited;

        void BuildMap(Transform root)
        {
            if (root == null || hudPanel == null) return; // v2.70
            mapItem = GameObject.Find("MapItem");
            var mapBtnComp = MakeButton(hudPanel.transform, "地图", // v2.70
                new Vector2(1f, 1f), new Vector2(-95f, -118f),
                new Vector2(150f, 80f), ToggleMap, 36);
            mapBtn = mapBtnComp != null ? mapBtnComp.gameObject : null;
            if (mapBtn != null) mapBtn.SetActive(false);

            mapPanel = MakePanel(root, new Color(0f, 0f, 0f, 0.82f));
            if (mapPanel == null) return; // v2.70
            var p = mapPanel.transform;
            var title = MakeText(p, "手绘地图", 52, new Vector2(0.5f, 1f),
                new Vector2(0f, -56f), new Vector2(700f, 72f));
            if (title != null) title.color = new Color(0.85f, 0.76f, 0.58f); // v2.70
            MakeButton(p, "关闭", new Vector2(1f, 1f), new Vector2(-120f, -60f),
                new Vector2(200f, 84f), CloseMap, 38);

            const float board = 852f;
            float sc = board / 70f;
            var boardGo = new GameObject("MapBoard", typeof(RectTransform), typeof(Image));
            boardGo.transform.SetParent(p, false);
            var brt = boardGo.GetComponent<RectTransform>();
            brt.anchorMin = brt.anchorMax = new Vector2(0.5f, 0.5f);
            brt.anchoredPosition = new Vector2(0f, -26f);
            brt.sizeDelta = new Vector2(board + 28f, board + 28f);
            var boardImg = boardGo.GetComponent<Image>();
            var parch = Resources.Load<Texture2D>("Map/parchment");
            if (parch != null && parch.width > 0 && parch.height > 0) // v2.70
                boardImg.sprite = Sprite.Create(parch,
                    new Rect(0, 0, parch.width, parch.height), new Vector2(0.5f, 0.5f));
            boardImg.color = parch != null && parch.width > 0 ? Color.white // v2.70
                : new Color(0.76f, 0.66f, 0.47f, 1f);
            boardImg.raycastTarget = false;
            var b = boardGo.transform;

            Vector2 ToBoard(float mx, float my) =>
                new Vector2((mx - 35f) * sc, -(my - 35f) * sc);
            void ZoneRect(float x1, float y1, float x2, float y2, bool isRoom)
            {
                zoneRects.Add(new[] { Mathf.Min(x1, x2), Mathf.Min(y1, y2),
                                      Mathf.Max(x1, x2), Mathf.Max(y1, y2) });
                zoneIsRoom.Add(isRoom);
            }

            var segs = currentMap == 1 ? Map2Segments : MapSegments;
            var hall = currentMap == 1 ? Map2Hall : HallRect;
            var exitPt = currentMap == 1 ? Map2Exit : new Vector2(36f, 4f);
            // Corridors in ~2.7m chunks: drawn piece by piece.
            foreach (var seg in segs)
            {
                for (int i = 0; i + 1 < seg.Length; i++)
                {
                    Vector2 a = seg[i], c = seg[i + 1];
                    float len = Vector2.Distance(a, c);
                    int chunks = Mathf.Max(1, Mathf.CeilToInt(len / 2.7f));
                    for (int k = 0; k < chunks; k++)
                    {
                        Vector2 s0 = Vector2.Lerp(a, c, (float)k / chunks);
                        Vector2 s1 = Vector2.Lerp(a, c, (float)(k + 1) / chunks);
                        if (Mathf.Abs(a.x - c.x) < 0.01f)
                            ZoneRect(a.x - MapCorridorHalf, Mathf.Min(s0.y, s1.y),
                                     a.x + MapCorridorHalf, Mathf.Max(s0.y, s1.y), false);
                        else
                            ZoneRect(Mathf.Min(s0.x, s1.x), a.y - MapCorridorHalf,
                                     Mathf.Max(s0.x, s1.x), a.y + MapCorridorHalf, false);
                    }
                }
                foreach (var pt in seg)
                    ZoneRect(pt.x - MapCorridorHalf, pt.y - MapCorridorHalf,
                             pt.x + MapCorridorHalf, pt.y + MapCorridorHalf, false);
            }
            hallZoneIdx = zoneRects.Count;
            ZoneRect(hall[0], hall[1], hall[2], hall[3], true);
            if (currentMap == 1)
                foreach (var r in Map2Rooms) ZoneRect(r.x1, r.y1, r.x2, r.y2, true);
            else
                foreach (var r in MapRooms) ZoneRect(r.x1, r.y1, r.x2, r.y2, true);
            visited = new bool[zoneRects.Count];
            ResetVisited();

            // Ink layer: one Graphic, wobbly hand lines, visited only.
            var inkGo = new GameObject("HandInk", typeof(RectTransform), typeof(HandMapGraphic));
            inkGo.transform.SetParent(b, false);
            var irt = inkGo.GetComponent<RectTransform>();
            irt.anchorMin = irt.anchorMax = new Vector2(0.5f, 0.5f);
            irt.sizeDelta = new Vector2(board + 28f, board + 28f);
            handMap = inkGo.GetComponent<HandMapGraphic>();
            handMap.rects = zoneRects; handMap.isRoom = zoneIsRoom;
            handMap.visited = visited; handMap.scale = sc;
            handMap.raycastTarget = false;

            // Blood on the sheet, corners/edges, under the marks.
            var bloodTex = Resources.Load<Texture2D>("Map/blood");
            if (bloodTex != null)
            {
                var bloodSprite = Sprite.Create(bloodTex,
                    new Rect(0, 0, bloodTex.width, bloodTex.height), new Vector2(0.5f, 0.5f));
                var spots = new[]
                {
                    new Vector3(-330f, 330f, 18f), new Vector3(350f, -300f, 140f),
                    new Vector3(-370f, -350f, 265f), new Vector3(385f, 360f, 75f),
                };
                foreach (var s in spots)
                {
                    var go = new GameObject("MapBlood", typeof(RectTransform), typeof(Image));
                    go.transform.SetParent(b, false);
                    var rt = go.GetComponent<RectTransform>();
                    rt.anchorMin = rt.anchorMax = new Vector2(0.5f, 0.5f);
                    rt.anchoredPosition = new Vector2(s.x, s.y);
                    rt.sizeDelta = new Vector2(230f, 175f);
                    rt.rotation = Quaternion.Euler(0f, 0f, s.z);
                    var img = go.GetComponent<Image>();
                    img.sprite = bloodSprite;
                    img.color = new Color(1f, 1f, 1f, 0.5f);
                    img.raycastTarget = false;
                }
            }

            // Exit mark: ink-red, only once the hall is on the sheet
            // (it is from spawn).
            exitMarkObj = new GameObject("ExitMark", typeof(RectTransform), typeof(Image));
            exitMarkObj.transform.SetParent(b, false);
            var ert = exitMarkObj.GetComponent<RectTransform>();
            ert.anchorMin = ert.anchorMax = new Vector2(0.5f, 0.5f);
            ert.anchoredPosition = ToBoard(exitPt.x, exitPt.y);
            ert.sizeDelta = new Vector2(1.5f * sc, 0.5f * sc);
            ert.rotation = Quaternion.Euler(0f, 0f, -2f);
            exitMarkObj.GetComponent<Image>().color = new Color(0.45f, 0.08f, 0.05f, 0.9f);
            exitMarkObj.GetComponent<Image>().raycastTarget = false;
            exitLabelObj = MakeText(b, "出口", 30, new Vector2(0.5f, 0.5f),
                ToBoard(exitPt.x, exitPt.y)
                    + new Vector2(0f, currentMap == 1 ? -34f : 34f),
                new Vector2(120f, 42f));
            exitLabelObj.color = new Color(0.45f, 0.08f, 0.05f);

            // Locked-room marks appear only after that room is walked.
            int li = 0;
            for (int ri = 0; ri < RoomNames.Length; ri++)
            {
                float cx, cy; bool locked;
                if (currentMap == 1)
                { var r = Map2Rooms[ri]; cx = (r.x1 + r.x2) / 2f; cy = (r.y1 + r.y2) / 2f; locked = r.locked; }
                else
                { var r = MapRooms[ri]; cx = (r.x1 + r.x2) / 2f; cy = (r.y1 + r.y2) / 2f; locked = r.locked; }
                if (!locked) continue;
                lockRooms[li] = RoomNames[ri];
                lockZoneIdx[li] = hallZoneIdx + 1 + ri;
                var t = MakeText(b, "锁", 34, new Vector2(0.5f, 0.5f),
                    ToBoard(cx, cy), new Vector2(70f, 48f));
                t.color = new Color(0.45f, 0.08f, 0.05f);
                t.transform.rotation = Quaternion.Euler(0f, 0f, li % 2 == 0 ? -4f : 3f);
                lockLabels[li++] = t;
            }

            // Player: ink dot + facing stroke.
            mapMarker = new GameObject("PlayerMark", typeof(RectTransform));
            mapMarker.transform.SetParent(b, false);
            var mrt = mapMarker.GetComponent<RectTransform>();
            mrt.anchorMin = mrt.anchorMax = new Vector2(0.5f, 0.5f);
            mrt.sizeDelta = new Vector2(40f, 40f);
            var nose = new GameObject("Nose", typeof(RectTransform), typeof(Image));
            nose.transform.SetParent(mapMarker.transform, false);
            var nrt = nose.GetComponent<RectTransform>();
            nrt.anchorMin = nrt.anchorMax = new Vector2(0.5f, 0.5f);
            nrt.anchoredPosition = new Vector2(0f, 16f);
            nrt.sizeDelta = new Vector2(5f, 20f);
            nose.GetComponent<Image>().color = new Color(0.16f, 0.09f, 0.04f);
            nose.GetComponent<Image>().raycastTarget = false;
            var dot = new GameObject("Dot", typeof(RectTransform), typeof(Image));
            dot.transform.SetParent(mapMarker.transform, false);
            var drt = dot.GetComponent<RectTransform>();
            drt.anchorMin = drt.anchorMax = new Vector2(0.5f, 0.5f);
            drt.sizeDelta = new Vector2(15f, 15f);
            dot.GetComponent<Image>().color = new Color(0.16f, 0.09f, 0.04f);
            dot.GetComponent<Image>().raycastTarget = false;

            mapPanel.SetActive(false);
            Debug.Log("[LaowuTrial] v2.1 hand map zones=" + zoneRects.Count
                + " parchment=" + (parch != null) + " blood=" + (bloodTex != null)
                + " mapItem=" + (mapItem != null));
        }

        void ResetVisited()
        {
            if (visited == null) return;
            for (int i = 0; i < visited.Length; i++) visited[i] = false;
            if (hallZoneIdx >= 0 && hallZoneIdx < visited.Length)
                visited[hallZoneIdx] = true; // spawn hall is drawn
            if (handMap != null) handMap.SetVerticesDirty();
        }

        string VisitedToString()
        {
            if (visited == null) return "";
            var chars = new char[visited.Length];
            for (int i = 0; i < visited.Length; i++) chars[i] = visited[i] ? '1' : '0';
            return new string(chars);
        }

        void LoadVisited(string s)
        {
            ResetVisited();
            if (visited == null || string.IsNullOrEmpty(s)) return;
            // v2.53: zone count changed / damaged save: keep the
            // common prefix instead of discarding the whole sheet.
            int n = Mathf.Min(s.Length, visited.Length);
            for (int i = 0; i < n; i++)
                if (s[i] == '1') visited[i] = true;
            if (handMap != null) handMap.SetVerticesDirty();
        }

        // Mark zones the player stands in; save when a new one is drawn.
        void UpdateVisited(Vector3 p)
        {
            if (playerFloor != 1) return; // v3.14 B2 has own visited
            if (visited == null || zoneRects == null) return; // v2.64
            if (captureBusy || faintBusy || doorOpening) return; // v2.88 dragged != explored
            if (float.IsNaN(p.x) || float.IsNaN(p.z)) return;
            float mx = p.x + 36f, my = 35.5f - p.z;
            bool changed = false;
            int zn = Mathf.Min(zoneRects.Count, visited.Length); // v2.40
            for (int i = 0; i < zn; i++)
            {
                if (visited[i]) continue;
                var z = zoneRects[i];
                if (z == null || z.Length < 4) continue; // v2.64
                if (mx >= z[0] - 0.25f && mx <= z[2] + 0.25f
                    && my >= z[1] - 0.25f && my <= z[3] + 0.25f)
                { visited[i] = true; changed = true; }
            }
            if (changed)
            {
                if (handMap != null) handMap.SetVerticesDirty();
                if (runActive) SaveProgress();
            }
        }

        void RefreshMap()
        {
            ApplyFloorMap(); // v2.15 floor auto-switch
            if (handMap != null) handMap.SetVerticesDirty();
            bool onB2 = playerFloor == 2 && (b2PaperTaken || modOn); // v2.16 audit
            bool hallDrawn = !onB2 && (modOn || (hallZoneIdx >= 0 && visited != null
                && hallZoneIdx < visited.Length && visited[hallZoneIdx]));
            if (exitMarkObj != null) exitMarkObj.SetActive(hallDrawn);
            if (exitLabelObj != null) exitLabelObj.gameObject.SetActive(hallDrawn);
            int lockN = lockLabels == null ? 0 : lockLabels.Length; // v2.53
            for (int i = 0; i < lockN; i++)
            {
                if (lockLabels[i] == null) continue;
                int zi = lockZoneIdx != null && i < lockZoneIdx.Length
                    ? lockZoneIdx[i] : -1;
                bool drawn = !onB2 && (modOn || (visited != null && zi >= 0
                    && zi < visited.Length && visited[zi])); // v2.53 negative idx
                lockLabels[i].gameObject.SetActive(drawn);
                bool unlocked = false;
                if (doors != null)
                    foreach (var d in doors)
                        if (lockRooms != null && i < lockRooms.Length && d.name == "DoorLocked_" + lockRooms[i] + "_0" && d.unlocked) // v2.53
                            unlocked = true;
                lockLabels[i].color = unlocked
                    ? new Color(0.20f, 0.38f, 0.16f) : new Color(0.45f, 0.08f, 0.05f);
            }
            UpdateMapMarker();
        }

        void UpdateMapMarker()
        {
            if (mapMarker == null || cc == null) return;
            Vector3 p = cc.transform.position;
            bool onB2 = playerFloor == 2 && (b2PaperTaken || modOn); // v2.16 audit
            float mx = onB2 ? p.x - b2DeltaX - 115f : p.x + 36f;
            float my = onB2 ? 35.5f - (p.z - b2DeltaZ) : 35.5f - p.z;
            float sc = onB2 ? 852f / 38f : 852f / 70f;
            float cx = onB2 ? 34f : 35f, cy = onB2 ? 21.5f : 35f;
            if (float.IsNaN(p.x) || float.IsNaN(p.z)
                || float.IsNaN(yaw)) return; // v2.64
            if (mapMarkerRt == null) // v2.40 cache
                mapMarkerRt = mapMarker.GetComponent<RectTransform>();
            var rt = mapMarkerRt;
            if (rt == null) return; // v2.64
            rt.anchoredPosition = new Vector2((mx - cx) * sc, -(my - cy) * sc);
            rt.rotation = Quaternion.Euler(0f, 0f, -yaw);
        }

        void ToggleMap()
        {
            if (mapOpen) CloseMap();
            else OpenMap();
        }

        void OpenMap()
        {
            if ((!hasMap && !modOn) || state != State.Playing || mapOpen) return;
            // v2.80: no freezing capture/faint/exit演出 (or the
            // breath-listen) by opening the map over it.
            if (captureBusy || faintBusy || doorOpening
                || hidePhase != 0) return;
            if (mapPanel == null) return; // v2.53
            mapOpen = true;
            moveVec = Vector2.zero;
            moveFinger = -1; lookFinger = -1;
            if (joyBase != null) joyBase.SetActive(false);
            if (joyKnob != null) joyKnob.SetActive(false);
            if (takeBtn != null) takeBtn.SetActive(false);
            RefreshMap();
            mapPanel.SetActive(true);
            mapPanel.transform.SetAsLastSibling();
            if (fpsText != null) fpsText.transform.SetAsLastSibling();
            Time.timeScale = 0f; // she does not move while you read the map
        }

        void CloseMap()
        {
            if (!mapOpen) return;
            mapOpen = false;
            if (mapPanel != null) mapPanel.SetActive(false); // v2.53
            if (state != State.Paused) Time.timeScale = 1f; // v2.53 never leave frozen
        }
    }

    // Ink layer of the hand-drawn map: faint wash + wobbly double-
    // stroked outlines, visited zones only. Deterministic jitter so
    // the drawing does not crawl between openings.
    public class HandMapGraphic : Graphic
    {
        public List<float[]> rects;
        public List<bool> isRoom;
        public bool[] visited;
        public bool showAll; // v2.11 Mod full reveal, visited untouched
        public float scale = 852f / 70f;
        public float centerMx = 35f, centerMy = 35f; // v2.16 audit B2 sheet

        static float Jitter(int seed)
        {
            float s = Mathf.Sin(seed * 127.1f) * 43758.5453f;
            return (s - Mathf.Floor(s) - 0.5f) * 2f; // -1..1
        }

        Vector2 Pt(float mx, float my) =>
            new Vector2((mx - centerMx) * scale, -(my - centerMy) * scale);

        void Quad(VertexHelper vh, Vector2 a, Vector2 b, Vector2 c, Vector2 d, Color col)
        {
            int i = vh.currentVertCount;
            vh.AddVert(a, col, Vector2.zero);
            vh.AddVert(b, col, Vector2.zero);
            vh.AddVert(c, col, Vector2.zero);
            vh.AddVert(d, col, Vector2.zero);
            vh.AddTriangle(i, i + 1, i + 2);
            vh.AddTriangle(i, i + 2, i + 3);
        }

        // One hand stroke from a to b (board px): subdivided, jittered
        // sideways, width breathing along its length.
        void Stroke(VertexHelper vh, Vector2 a, Vector2 b, int seed, Color col, float w)
        {
            float len = Vector2.Distance(a, b);
            int steps = Mathf.Max(2, Mathf.CeilToInt(len / 26f));
            Vector2 dir = (b - a).normalized;
            Vector2 nrm = new Vector2(-dir.y, dir.x);
            Vector2 prev = a;
            for (int k = 1; k <= steps; k++)
            {
                float t = (float)k / steps;
                Vector2 pt = Vector2.Lerp(a, b, t);
                if (k < steps) pt += nrm * Jitter(seed * 31 + k) * 2.6f;
                float hw = w * (0.75f + 0.45f * Mathf.Abs(Jitter(seed * 57 + k))) * 0.5f;
                Quad(vh, prev - nrm * hw, prev + nrm * hw, pt + nrm * hw, pt - nrm * hw, col);
                prev = pt;
            }
        }

        void Edge(VertexHelper vh, Vector2 a, Vector2 b, int seed)
        {
            var ink = new Color(0.20f, 0.11f, 0.05f, 0.92f);
            Stroke(vh, a, b, seed, ink, 3.4f);
            // second, lighter pass slightly off: hand went over it again
            Vector2 off = new Vector2(Jitter(seed * 7) * 2.2f, Jitter(seed * 13) * 2.2f);
            Stroke(vh, a + off, b + off, seed + 999,
                new Color(0.20f, 0.11f, 0.05f, 0.35f), 2.0f);
        }

        protected override void OnPopulateMesh(VertexHelper vh)
        {
            vh.Clear();
            if (rects == null || visited == null) return;
            for (int i = 0; i < rects.Count; i++)
            {
                if (!showAll && (i >= visited.Length || !visited[i])) continue;
                var z = rects[i];
                if (z == null || z.Length < 4 || float.IsNaN(z[0] + z[1] + z[2] + z[3])) continue; // v2.53
                bool room = isRoom != null && i < isRoom.Count && isRoom[i];
                // faint ink wash inside what has been walked
                var wash = room ? new Color(0.35f, 0.22f, 0.10f, 0.16f)
                                : new Color(0.35f, 0.22f, 0.10f, 0.11f);
                Quad(vh, Pt(z[0], z[3]), Pt(z[2], z[3]), Pt(z[2], z[1]), Pt(z[0], z[1]), wash);
                float w = z[2] - z[0], h = z[3] - z[1];
                if (room)
                {
                    Edge(vh, Pt(z[0], z[1]), Pt(z[2], z[1]), i * 4 + 1);
                    Edge(vh, Pt(z[2], z[1]), Pt(z[2], z[3]), i * 4 + 2);
                    Edge(vh, Pt(z[2], z[3]), Pt(z[0], z[3]), i * 4 + 3);
                    Edge(vh, Pt(z[0], z[3]), Pt(z[0], z[1]), i * 4 + 4);
                }
                else if (h > w + 0.01f) // vertical corridor: two long sides
                {
                    Edge(vh, Pt(z[0], z[1]), Pt(z[0], z[3]), i * 4 + 1);
                    Edge(vh, Pt(z[2], z[1]), Pt(z[2], z[3]), i * 4 + 2);
                }
                else if (w > h + 0.01f) // horizontal corridor
                {
                    Edge(vh, Pt(z[0], z[1]), Pt(z[2], z[1]), i * 4 + 1);
                    Edge(vh, Pt(z[0], z[3]), Pt(z[2], z[3]), i * 4 + 3);
                }
                // bend squares: wash only, no cross lines
            }
        }
    }
}
