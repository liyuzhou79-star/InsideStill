using System.Collections.Generic;
using UnityEngine;

namespace LaowuTrial
{
    // v0.8 ONE ghost. Mint "Ghost Woman in White Dress" CC0 static model;
    // all behaviour here. She walks the corridor/room graph (map v4
    // nodes), hears noise, sees with FOV + alert build-up, chases fair
    // (capped 4.90; extreme can catch a straight sprint), searches
    // last-known within a budget, gives up to patrol. Never teleports
    // (v1.6 stuck recovery walks out), feet on floor, pushes unlocked
    // doors, cannot enter a still-locked room.
    // v1.6 fairness: normalized alert rate + peripheral falloff,
    // hearing certainty (no pinpoint through walls, no wallhack
    // tracking), chase stamina + exhausted give-up + re-chase
    // cooldown, search time/node budget, anti-camp at the exit hall,
    // 3-level stuck recovery. Numbers audited by
    // hidden/sim-ghost-v16.py against the difficulty table.
    public partial class Game
    {
        enum GhostState { Patrol, Investigate, Chase, Search, Look, CheckCabinet }
        GhostState gState = GhostState.Patrol;
        GhostState gAfterLook = GhostState.Patrol;
        Transform ghostT, ghostModel;
        CharacterController ghostCc;
        float playStartTime = -1f;
        float gYaw, gSpeed, gVy, gAlert, gReactUntil, gLookUntil, gLookBaseYaw, gLookStart; // v2.97
        float gRepathAt, gNoiseAt, gBreathAt, gStuckCheckAt, gDoorWaitUntil, gNoDirectUntil;
        Vector3 gLastKnown, gTargetPos, gStuckPos;
        bool gHasLastKnown;
        List<Vector3> gPath = new List<Vector3>();
        int gPathIdx;
        List<Vector3> gSearchQueue = new List<Vector3>();
        float gSearchDeadline;
        float gBobPhase;
        // v2.2 body: taller, smooth vertex-weight deformation of
        // the static CC0 mesh (skirt/hair/arms/head), head twitch.
        const float GhostHeight = 2.05f; // v2.18.1 taller, both twins equal
        // v3.40 FACING ERADICATION: model front already faces
        // root +Z (deform assumes it: hair at -z, reach +z).
        // The old 180 "correction" WAS the backwards walk:
        // device 3.39 menu root faced camera, visual showed
        // her back. Single constant, every writer uses it.
        const float GhostModelYaw = 0f;
        Mesh gGhostMesh; Transform gMeshT;
        Vector3[] gBaseVerts, gGhostSpace;
        List<Vector3> gDeformVerts;
        Vector3 gBasisR, gBasisU, gBasisF, gModelBasePos;
        float gDeformAt, gReach, gTwitchAt, gTwitchStart = -10f;
        // v2.11 memory chase + head lock + adaptive chase speed
        float gLastSeenAt = -99f, gHeadLockYaw, gHeadLockNod;
        Vector3 gPlayerVel, gPrevSeenPos; float gPrevSeenAt = -99f;
        float gChaseSpeedSmooth, gChaseVarSeed;
        float gTwitchDir = 1f, gTwitchAmp = 0.6f;
        // v2.2 doors she closes behind her + small-area search.
        List<int> gDoorsToClose = new List<int>();
        float gDoorCloseCheckAt;
        Vector3 gSearchAnchor; bool gSearchFinalLook;
        int gLastPatrolQuadrant = -1;
        // v1.4 vision tick: raycast at 10Hz (20Hz chase/close), alert
        // integrates over the real tick interval; cached between ticks.
        float gVisionAt, gVisionLast, gSeeDistCache = 999f, gFacingCache;
        bool gSeesCache;
        HideSpot gCheckSpot; int gCheckStage; float gCheckUntil, gCheckTimeout;
        // v2.17: witnessed cabinet entry = she opens it and
        // catches you (no breath-hold escape); death close-up
        // drives high-frequency head twitch; lose-sight pursuit
        // sweep points around the predicted last-known.
        bool gCheckWitnessed, gDeathTwitch, gLureChase; // v2.93
        Vector3 gLureTarget; float gLureUntil; bool gHasLure; // v3.38
        float gCabinetPromptAt = -99f, gPursuitAt;
        int gPursuitStep;
        // v1.6 fairness state
        float gStamina = 18f, gExhaustCooldownUntil, gSearchHardDeadline;
        int gSearchNodesLeft, gSearchExtendCount;
        float gHallDwell, gAreaDwell, gHallIgnoreUntil;
        Vector3 gAreaAnchor;
        float gFaintNoiseAt, gFaintNoiseScore;
        int gStuckLevel; float gStuckProgress, gRecoverUntil, gRecoverSpeed;
        Vector3 gRecoverWish, gPrevWaypoint;
        float gLastWpDist = 999f;
        int gBlacklistNode = -1; float gBlacklistUntil;
        // v1.6 fairness constants (sim script parses these)
        const float SightHardCap = 26f; // v2.11 far sight
        const float FlashSightMul = 1.20f, DarkSightMul = 0.75f, CrouchSightMul = 0.55f;
        const float PointBlankRange = 1.4f;
        const float AlertRateNear = 1.55f, AlertFalloff = 1.35f, AlertRateCap = 1.25f; // v2.11 gentler far falloff
        const float WallHearMul = 0.62f, WallHearFloor = 0.25f;
        const float CatchRange = 0.90f;
        const float HallCampRadius = 6.5f, HallPatrolExclude = 7.5f, HallDwellLimit = 7f;

        // ---- graph (map v4 coords; unity x=mx-36, z=35.5-my) ----
        List<Vector3> gNodes = new List<Vector3>();
        float[] pathDist; int[] pathPrev; bool[] pathDone; // v2.56 FindPath scratch
        List<List<(int to, int door)>> gEdges = new List<List<(int, int)>>();
        Dictionary<string, int> gNodeByKey = new Dictionary<string, int>();
        // door map coords -> index into doors[] (filled in InitGhost)
        List<(Vector3 pos, int idx)> gDoorNodes = new List<(Vector3, int)>();

        static Vector3 M(float mx, float my) => new Vector3(mx - 36f, 0f, 35.5f - my);
        // Exit hall centre per map (anti-camp reference): map 1
        // north hall (36,8), map 2 south hall (21,60).
        Vector3 HallCentre() => currentMap == 1 ? M(21f, 60f) : M(36f, 8f);

        // v2.2 spawn safe zone: the spawn hall plus the corridor
        // segments right outside its doors. She roams the whole
        // map but never enters here (patrol/search/chase alike);
        // the rest of the map stays reachable around it.
        static bool InRect(float mx, float my, float x1, float y1, float x2, float y2)
            => mx >= x1 && mx <= x2 && my >= y1 && my <= y2;
        bool InSpawnZone(Vector3 pos)
        {
            float mx = pos.x + 36f, my = 35.5f - pos.z;
            if (currentMap == 1)
                return InRect(mx, my, 16f, 56f, 26f, 64f)      // hall
                    || InRect(mx, my, 12.6f, 58.6f, 16f, 61.4f) // west corridor
                    || InRect(mx, my, 26f, 58.6f, 34.4f, 61.4f); // east corridor
            return InRect(mx, my, 31f, 4f, 41f, 12f)           // hall
                || InRect(mx, my, 24.4f, 6.6f, 31f, 9.4f)      // west corridor
                || InRect(mx, my, 41f, 6.6f, 44.6f, 9.4f)      // east corridor
                || InRect(mx, my, 34.6f, 12f, 37.4f, 18.6f);   // south corridor
        }

        int NodeAt(float mx, float my)
        {
            string key = mx.ToString("0.0") + "," + my.ToString("0.0");
            if (gNodeByKey.TryGetValue(key, out int i)) return i;
            i = gNodes.Count;
            gNodes.Add(M(mx, my));
            gEdges.Add(new List<(int, int)>());
            gNodeByKey[key] = i;
            return i;
        }

        void Edge(int a, int b, int door = -1)
        {
            gEdges[a].Add((b, door));
            gEdges[b].Add((a, door));
        }

        void BuildGhostGraph()
        {
            // v1.9: corridor polylines per map (map 2 = Map2Segments).
            string[] lines = currentMap == 1 ? new[]
            {
                "16,60 14,60 14,44 16.5,44 16.5,38 14,38 14,6 11,6",
                "14,20 11,20",
                "14,35 12,35",
                "14,47 12,47",
                "14,51 20,51",
                "14,13 34,13",
                "18,13 18,10",
                "22,13 22,17",
                "34,13 34,9",
                "23,6 30,6",
                "34,13 42,13 42,15 59,15 59,10",
                "56,15 56,18",
                "25,20 34,20",
                "29,20 29,28",
                "42,20 48,20 48,30.5",
                "8,23 8,28 38,28 38,30.5 56,30.5 56,25",
                "23,28 23,33",
                "23,40 23,43 38,43",
                "26,47 26,43",
                "46,42 50,42",
                "56,40 50,40 50,52",
                "38,56 38,52 54,52 54,54",
                "44,52 44,62",
                "26,60 34,60",
                "59,58 61,58",
            } : new[]
            {
                "31,8 25,8 25,14 19,14 19,9",
                "16,6 14,6 14,8 12,8",
                "19,14 12,14 12,17",
                "15,21 24,21",
                "30,20 36,20 36,12",
                "17,21 17,36 19,36",
                "11,34 17,34",
                "8,38 8,44 18,44 18,52 14,52",
                "18,48 22,48",
                "8,44 3,44 3,62 12,62 12,67 57.5,67 57.5,60 59,60",
                "29,50 34,50 34,58",
                "23,39 23,43 38,43",
                "36,20 36,36 30,36 30,43",
                "36,31 44,31 44,36",
                "36,27 54,27 54,22 50,22",
                "54,26 58,26",
                "41,8 44,8 44,14 51,14 51,10",
                "54,7 55.5,7 55.5,11 57,11",
                "44,14 40,14 40,21 43,21",
                "61,22 61,16 55.5,16 55.5,11",
                "54,27 54,34 59,34 59,38",
                "55,41 50,41 50,52 52,52 52,56",
                "42,47 42,52 44,52 44,63 38,63",
                "44,59 48,59",
            };
            var legs = new List<(int a, int b)>();
            foreach (var line in lines)
            {
                int prev = -1;
                foreach (var tok in line.Split(' '))
                {
                    var xy = tok.Split(',');
                    int n = NodeAt(float.Parse(xy[0]), float.Parse(xy[1]));
                    if (prev >= 0 && prev != n) { Edge(prev, n); legs.Add((prev, n)); }
                    prev = n;
                }
            }
            // name, centre, locked, doors (same order as ProjectSetup;
            // semantic names shared by both maps, centres/doors per map)
            var rooms = currentMap == 1
                ? new (string name, float cx, float cy, bool locked, float[][] doors)[]
            {
                ("Locked1", 7, 6, true, new[]{ new[]{11f,6f} }),
                ("NorthWest", 19.5f, 7, false, new[]{ new[]{18f,10f}, new[]{23f,6f} }),
                ("NorthEast", 34, 6, false, new[]{ new[]{30f,6f}, new[]{34f,9f} }),
                ("Locked2", 59, 6.5f, true, new[]{ new[]{59f,10f} }),
                ("WestUpper", 7.5f, 19.5f, false, new[]{ new[]{11f,20f}, new[]{8f,23f} }),
                ("InnerWest", 21.5f, 20.5f, false, new[]{ new[]{22f,17f}, new[]{25f,20f} }),
                ("InnerEast", 38, 19.5f, false, new[]{ new[]{34f,20f}, new[]{42f,20f} }),
                ("EastUpper", 56, 21.5f, false, new[]{ new[]{56f,18f}, new[]{56f,25f} }),
                ("WestMid", 8.5f, 34.5f, false, new[]{ new[]{12f,35f} }),
                ("MidWest", 23.5f, 36.5f, false, new[]{ new[]{23f,33f}, new[]{23f,40f} }),
                ("Locked3", 8, 47.5f, true, new[]{ new[]{12f,47f} }),
                ("SouthWest", 24, 50.5f, false, new[]{ new[]{20f,51f}, new[]{26f,47f} }),
                ("MidEast", 42, 41.5f, false, new[]{ new[]{38f,43f}, new[]{46f,42f} }),
                ("EastMid", 60, 39.5f, false, new[]{ new[]{56f,40f} }),
                ("SouthMid", 38, 59.5f, false, new[]{ new[]{34f,60f}, new[]{38f,56f} }),
                ("SouthEast", 55.5f, 57.5f, false, new[]{ new[]{54f,54f}, new[]{59f,58f} }),
                ("Locked4", 64.5f, 58.5f, true, new[]{ new[]{61f,58f} }),
            }
                : new (string name, float cx, float cy, bool locked, float[][] doors)[]
            {
                ("Locked1", 8, 7, true, new[]{ new[]{12f,8f} }),
                ("NorthWest", 19.5f, 6, false, new[]{ new[]{16f,6f}, new[]{19f,9f} }),
                ("NorthEast", 50.5f, 7, false, new[]{ new[]{51f,10f}, new[]{54f,7f} }),
                ("Locked2", 61, 10.5f, true, new[]{ new[]{57f,11f} }),
                ("WestUpper", 11.5f, 20, false, new[]{ new[]{12f,17f}, new[]{15f,21f} }),
                ("InnerWest", 27, 20.5f, false, new[]{ new[]{24f,21f}, new[]{30f,20f} }),
                ("InnerEast", 46.5f, 21.5f, false, new[]{ new[]{43f,21f}, new[]{50f,22f} }),
                ("EastUpper", 61.5f, 25, false, new[]{ new[]{58f,26f}, new[]{61f,22f} }),
                ("WestMid", 7.5f, 34.5f, false, new[]{ new[]{11f,34f}, new[]{8f,38f} }),
                ("MidWest", 22.5f, 36, false, new[]{ new[]{19f,36f}, new[]{23f,39f} }),
                ("Locked3", 10, 50.5f, true, new[]{ new[]{14f,52f} }),
                ("SouthWest", 25.5f, 49.5f, false, new[]{ new[]{22f,48f}, new[]{29f,50f} }),
                ("MidEast", 42, 43.5f, false, new[]{ new[]{38f,43f}, new[]{42f,47f} }),
                ("EastMid", 59, 41.5f, false, new[]{ new[]{59f,38f}, new[]{55f,41f} }),
                ("SouthMid", 34, 61.5f, false, new[]{ new[]{34f,58f}, new[]{38f,63f} }),
                ("SouthEast", 52, 59.5f, false, new[]{ new[]{48f,59f}, new[]{52f,56f} }),
                ("Locked4", 63, 60.5f, true, new[]{ new[]{59f,60f} }),
            };
            foreach (var r in rooms)
            {
                int centre = NodeAt(r.cx, r.cy);
                for (int d = 0; d < r.doors.Length; d++)
                {
                    int dn = NodeAt(r.doors[d][0], r.doors[d][1]);
                    string doorName = (r.locked ? "DoorLocked_" : "Door_") + r.name + "_" + d;
                    int doorIdx = -1;
                    for (int i = 0; i < doors.Length; i++)
                        if (doors[i].name == doorName) doorIdx = i;
                    Edge(centre, dn, doorIdx);
                    if (doorIdx >= 0) gDoorNodes.Add((M(r.doors[d][0], r.doors[d][1]), doorIdx));
                }
            }
            // Junctions where a node lies in the middle of another
            // corridor leg (e.g. (36,27) on the x=36 spine): connect
            // it, or she could never turn there.
            foreach (var leg in legs)
            {
                Vector3 a = gNodes[leg.a], b = gNodes[leg.b];
                for (int i = 0; i < gNodes.Count; i++)
                {
                    if (i == leg.a || i == leg.b) continue;
                    Vector3 q = gNodes[i];
                    bool onX = Mathf.Abs(a.x - b.x) < 0.01f && Mathf.Abs(q.x - a.x) < 0.01f
                        && q.z > Mathf.Min(a.z, b.z) + 0.01f && q.z < Mathf.Max(a.z, b.z) - 0.01f;
                    bool onZ = Mathf.Abs(a.z - b.z) < 0.01f && Mathf.Abs(q.z - a.z) < 0.01f
                        && q.x > Mathf.Min(a.x, b.x) + 0.01f && q.x < Mathf.Max(a.x, b.x) - 0.01f;
                    if (onX || onZ) { Edge(leg.a, i); Edge(i, leg.b); }
                }
            }
            if (currentMap == 1)
            {
                int hall2 = NodeAt(21, 60);
                Edge(hall2, NodeAt(16, 60));
                Edge(hall2, NodeAt(26, 60));
            }
            else
            {
                int hall = NodeAt(36, 8);
                Edge(hall, NodeAt(31, 8));
                Edge(hall, NodeAt(41, 8));
                Edge(hall, NodeAt(36, 12));
            }
            Debug.Log("[LaowuTrial] v1.9 ghost graph map=" + currentMap
                + " nodes=" + gNodes.Count);
        }

        bool DoorBlockedForGhost(int doorIdx)
        {
            if (doors == null || doorIdx < 0 || doorIdx >= doors.Length
                || doors[doorIdx].pivot == null) return false; // v2.51
            var d = doors[doorIdx];
            return d.locked && !d.unlocked; // she cannot enter locked rooms
        }

        int NearestNode(Vector3 p)
        {
            if (gNodes == null || gNodes.Count == 0) return -1; // v2.45
            int best = 0; float bd = float.MaxValue;
            for (int i = 0; i < gNodes.Count; i++)
            {
                float d = (p - gNodes[i]).sqrMagnitude; // v2.56 no sqrt
                if (d < bd) { bd = d; best = i; }
            }
            return best;
        }

        // Dijkstra over the graph; locked-door edges are impassable.
        // Returns waypoint list ending at exact target when the final
        // leg has no wall in between, else at the nearest reachable
        // node to the target.
        List<Vector3> FindPath(Vector3 from, Vector3 target)
        {
            int start = NearestNode(from);
            int goal = NearestNode(target);
            if (start < 0 || goal < 0) // v2.45 empty graph: no path, no crash
                return new List<Vector3>();
            // v2.56 reused scratch: patrol sampling runs FindPath
            // 28x per pick, arrays must not churn GC each time.
            if (pathDist == null || pathDist.Length < gNodes.Count)
            {
                pathDist = new float[gNodes.Count];
                pathPrev = new int[gNodes.Count];
                pathDone = new bool[gNodes.Count];
            }
            var dist = pathDist; var prev = pathPrev; var done = pathDone;
            System.Array.Clear(done, 0, gNodes.Count);
            for (int i = 0; i < gNodes.Count; i++) { dist[i] = float.MaxValue; prev[i] = -1; } // v2.56 scratch may be longer
            dist[start] = 0f;
            for (int iter = 0; iter < gNodes.Count; iter++)
            {
                int u = -1; float bd = float.MaxValue;
                for (int i = 0; i < gNodes.Count; i++)
                    if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
                if (u < 0) break;
                done[u] = true;
                if (u == goal) break; // v2.56 popped goal: dist final
                if (u >= gEdges.Count || gEdges[u] == null) continue; // v2.45
                foreach (var e in gEdges[u])
                {
                    if (e.to < 0 || e.to >= gNodes.Count) continue; // v2.45
                    if (DoorBlockedForGhost(e.door)) continue;
                    // v2.2 never path into the spawn safe zone
                    // (leaving it is allowed if she somehow is in).
                    if (e.to != start && InSpawnZone(gNodes[e.to])) continue;
                    float nd = dist[u] + Vector3.Distance(gNodes[u], gNodes[e.to]);
                    // v1.6 stuck recovery: a blacklisted waypoint is
                    // expensive, not impassable, so she routes around
                    // the spot she wedged on instead of retrying it.
                    if (e.to == gBlacklistNode && Time.time < gBlacklistUntil) nd += 8f;
                    if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; }
                }
            }
            int end = goal;
            if (dist[end] >= float.MaxValue)
            {
                // Target unreachable (e.g. inside a locked room): go to
                // the reachable node closest to it and search there.
                float bd = float.MaxValue;
                for (int i = 0; i < gNodes.Count; i++)
                    if (dist[i] < float.MaxValue)
                    {
                        float d = Vector3.Distance(gNodes[i], target);
                        if (d < bd) { bd = d; end = i; }
                    }
            }
            var rev = new List<Vector3>();
            for (int u = end; u >= 0; u = prev[u])
            {
                rev.Add(gNodes[u]);
                if (u == start) break;
            }
            rev.Reverse();
            // Final leg to the exact spot only with no wall between.
            if (end == goal && !WallBetween(gNodes[end] + Vector3.up * 1.2f, target + Vector3.up * 1.2f))
                rev.Add(new Vector3(target.x, 0f, target.z));
            // Drop waypoints already behind/at her feet.
            while (rev.Count > 1 && Vector3.Distance(from, rev[0]) < 0.5f) rev.RemoveAt(0);
            return rev;
        }

        // v3.12 wall-collider cache: name read once per collider
        readonly System.Collections.Generic.Dictionary<int, bool>
            wallColCache = new System.Collections.Generic.Dictionary<int, bool>();
        bool IsWallCollider(Collider c)
        {
            if (c == null) return false;
            int id = c.GetInstanceID();
            bool v;
            if (wallColCache.TryGetValue(id, out v)) return v;
            string n = c.gameObject.name;
            v = n.StartsWith("Wall") || n.StartsWith("Door")
                || n.StartsWith("Lintel") || n.StartsWith("B2Wall")
                || n.StartsWith("B2Lintel");
            if (wallColCache.Count < 4096) wallColCache[id] = v;
            return v;
        }

        bool WallBetween(Vector3 a, Vector3 b)
        {
            float len = Vector3.Distance(a, b); // v2.41 no negative range
            if (len <= 0.2f) return false;
            int hitCount = Physics.RaycastNonAlloc(a, (b - a).normalized,
                rayBuf, len - 0.15f);
            for (int hi = 0; hi < hitCount; hi++)
            {
                if (IsWallCollider(rayBuf[hi].collider)) return true; // v3.12
            }
            return false;
        }

        // v1.6: count walls between two points for hearing muffle.
        // Hits closer than 0.4m along the ray count as one wall
        // (segmented wall boxes overlap at corners).
        int WallCountBetween(Vector3 a, Vector3 b)
        {
            float len = Vector3.Distance(a, b);
            if (len <= 0.2f) return 0; // v2.41
            int hitCount = Physics.RaycastNonAlloc(a, (b - a).normalized,
                rayBuf, len - 0.15f);
            // v2.41: reuse a static scratch buffer, no List per call
            // (hearing checks run on noise events for both twins).
            if (wallHitBuf == null || wallHitBuf.Length < rayBuf.Length)
                wallHitBuf = new float[rayBuf.Length];
            int hn = 0;
            for (int hi = 0; hi < hitCount; hi++)
            {
                if (IsWallCollider(rayBuf[hi].collider)) // v3.12
                    wallHitBuf[hn++] = rayBuf[hi].distance;
            }
            System.Array.Sort(wallHitBuf, 0, hn);
            int walls = 0; float last = -10f;
            for (int i = 0; i < hn; i++)
                if (wallHitBuf[i] - last > 0.4f) { walls++; last = wallHitBuf[i]; }
            return walls;
        }

        readonly System.Collections.Generic.Dictionary<int, bool>
            pickupColCache = new System.Collections.Generic.Dictionary<int, bool>();
        bool IsPickupCollider(Collider c) // v3.13
        {
            if (c == null) return false;
            int id = c.GetInstanceID(); bool v;
            if (pickupColCache.TryGetValue(id, out v)) return v;
            string n = c.gameObject.name;
            v = n.StartsWith("Book") || n.StartsWith("Key");
            if (pickupColCache.Count < 1024) pickupColCache[id] = v;
            return v;
        }

        bool SightBlocked(Vector3 a, Vector3 b, Transform ignoreRoot = null)
        {
            float len = Vector3.Distance(a, b); // v2.41
            if (len <= 0.15f) return false;
            int hitCount = Physics.RaycastNonAlloc(a, (b - a).normalized,
                rayBuf, len - 0.1f);
            for (int hi = 0; hi < hitCount; hi++)
            {
                var hit = rayBuf[hi];
                if (hit.collider == cc || hit.collider == ghostCc) continue;
                if (ghost2Snap != null && hit.collider == ghost2Snap.ghostCc) continue; // v2.18
                if (ignoreRoot != null && (hit.collider.transform == ignoreRoot
                    || hit.collider.transform.IsChildOf(ignoreRoot))) continue;
                if (IsPickupCollider(hit.collider)) continue; // v3.13
                return true;
            }
            return false;
        }

        // v2.18.2: pristine model state captured BEFORE first
        // InitGhostBody mutates it. The double-fear clone was
        // Instantiate()d from the already-rotated/scaled ghost
        // whose deform mesh bounds are inflated 1.8x, so the
        // clone's InitGhostBody measured the inflated bounds
        // and shrank her to ~2.05/1.8=1.14m (one tall, one
        // short, height never reached) -- device fail 2.18.1.
        Vector3 ghostPristineScale, ghostPristinePos;
        Quaternion ghostPristineRot;
        // v2.19: mesh-child pristine transform. The clone
        // inherited ghost 1's (possibly mutated) mesh node;
        // one twin still walked backwards on device while
        // sizes matched. Both twins now reset model AND mesh
        // child to the same pristine transform, then the same
        // 180 front correction, in InitGhostBody itself.
        Vector3 ghostPristineMeshScale, ghostPristineMeshPos;
        Quaternion ghostPristineMeshRot;
        Mesh ghostPristineMesh;
        void InitGhost()
        {
            var go = GameObject.Find("Ghost");
            if (go == null) { Debug.LogError("[LaowuTrial] v0.9 ghost missing"); return; }
            ghostT = go.transform;
            ghostCc = go.GetComponent<CharacterController>();
            ghostModel = ghostT.Find("GhostModel");
            if (ghostModel != null)
            {
                ghostPristineScale = ghostModel.localScale;
                ghostPristinePos = ghostModel.localPosition;
                ghostPristineRot = ghostModel.localRotation;
                var pmf = ghostModel.GetComponentInChildren<MeshFilter>(true);
                if (pmf != null)
                {
                    ghostPristineMesh = pmf.sharedMesh;
                    ghostPristineMeshScale = pmf.transform.localScale;
                    ghostPristineMeshPos = pmf.transform.localPosition;
                    ghostPristineMeshRot = pmf.transform.localRotation;
                }
            }
            InitGhostBody();
            BuildGhostGraph();
            gStamina = Diff.chaseStaminaSeconds;
            gAreaAnchor = ghostT.position;
            ghostFloor = 1; // v2.16 audit
            PlaceGhostAtSpawn();
            gBreathAt = Time.time + 4f;
            PickPatrolTarget();
            EnsureSecondGhost(); // v2.18 clone, hidden unless on
        }

        // v2.2/v2.18.1: scale her to GhostHeight (2.05m) (feet stay on the floor) and
        // prepare smooth deformation weights. The CC0 model is a
        // single static mesh with no rig, so skirt/hair/arms/head
        // motion is per-vertex displacement with continuous
        // weights (by height and lateral offset) -- no tearing.
        Bounds GhostVertexBounds()
        {
            var mf = ghostModel.GetComponentInChildren<MeshFilter>(true);
            if (mf == null || mf.sharedMesh == null)
                return new Bounds(ghostT.position, Vector3.zero);
            var verts = mf.sharedMesh.vertices;
            if (verts == null || verts.Length == 0) // v3.35
                return new Bounds(ghostT.position, Vector3.zero);
            var t = mf.transform;
            var b = new Bounds(t.TransformPoint(verts[0]), Vector3.zero);
            for (int i = 1; i < verts.Length; i++)
                b.Encapsulate(t.TransformPoint(verts[i]));
            return b;
        }
        void InitGhostBody()
        {
            if (ghostModel == null) return;
            // v3.40: NO model flip. Front = root +Z; gYaw/AI,
            // head-lock, reach, hair, outline all one frame.
            // Clone (double fear) goes through here too.
            var umf = ghostModel.GetComponentInChildren<MeshFilter>(true);
            if (umf != null && ghostPristineMesh != null)
            {
                umf.transform.localScale = ghostPristineMeshScale;
                umf.transform.localPosition = ghostPristineMeshPos;
                umf.transform.localRotation = ghostPristineMeshRot;
                umf.sharedMesh = ghostPristineMesh;
            }
            ghostModel.localRotation = Quaternion.Euler(0f, GhostModelYaw, 0f);
            // v2.18.2: measure REAL vertices, never renderer
            // bounds -- the deform mesh bounds are inflated
            // 1.8x for culling, and measuring those shrank the
            // clone. Vertex bounds are true for both twins.
            Bounds b = GhostVertexBounds();
            if (b.size.y > 0.01f)
            {
                ghostModel.localScale *= GhostHeight / b.size.y;
                Physics.SyncTransforms();
                b = GhostVertexBounds();
                ghostModel.position += new Vector3(
                    ghostT.position.x - b.center.x,
                    ghostT.position.y - b.min.y,
                    ghostT.position.z - b.center.z);
                Physics.SyncTransforms();
                b = GhostVertexBounds();
                Debug.Log("[LaowuTrial] v2.18.2 ghostInit name="
                    + ghostT.name + " vertexHeight="
                    + b.size.y.ToString("F3") + " feetY="
                    + b.min.y.ToString("F3") + " rootY="
                    + ghostT.position.y.ToString("F3"));
            }
            if (ghostCc != null)
            {
                ghostCc.height = GhostHeight;
                ghostCc.center = new Vector3(0f, GhostHeight * 0.51f, 0f);
            }
            // v2.11 matte: no specular glare under the flashlight.
            foreach (var rend in ghostModel.GetComponentsInChildren<Renderer>(true))
            {
                var cloned = new Material[rend.sharedMaterials.Length];
                for (int i = 0; i < cloned.Length; i++)
                {
                    cloned[i] = new Material(rend.sharedMaterials[i]);
                    var m = cloned[i];
                    if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", 0f);
                    if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", 0f);
                    if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0f);
                    if (m.HasProperty("_SpecularHighlights"))
                        m.SetFloat("_SpecularHighlights", 0f);
                    if (m.HasProperty("_EnvironmentReflections"))
                        m.SetFloat("_EnvironmentReflections", 0f);
                    m.DisableKeyword("_SPECULARHIGHLIGHTS_ON");
                    m.EnableKeyword("_SPECULARHIGHLIGHTS_OFF");
                    m.DisableKeyword("_ENVIRONMENTREFLECTIONS_ON");
                    m.EnableKeyword("_ENVIRONMENTREFLECTIONS_OFF");
                }
                rend.materials = cloned;
            }
            gModelBasePos = ghostModel.localPosition;
            var mf = ghostModel.GetComponentInChildren<MeshFilter>(true);
            if (mf == null || mf.sharedMesh == null) return;
            gMeshT = mf.transform;
            gGhostMesh = Instantiate(mf.sharedMesh);
            gGhostMesh.MarkDynamic();
            // Generous bounds: twitch/reach never culls her.
            var gb = gGhostMesh.bounds;
            gGhostMesh.bounds = new Bounds(gb.center, gb.size * 1.8f);
            mf.sharedMesh = gGhostMesh;
            gBaseVerts = gGhostMesh.vertices;
            gDeformVerts = new List<Vector3>(gBaseVerts);
            gGhostSpace = new Vector3[gBaseVerts.Length];
            for (int i = 0; i < gBaseVerts.Length; i++)
                gGhostSpace[i] = ghostT.InverseTransformPoint(
                    gMeshT.TransformPoint(gBaseVerts[i]));
            gBasisR = gMeshT.InverseTransformVector(ghostT.right);
            gBasisU = gMeshT.InverseTransformVector(ghostT.up);
            gBasisF = gMeshT.InverseTransformVector(ghostT.forward);
            gTwitchAt = Time.time + Random.Range(1.5f, 4f); // v2.11
            Debug.Log("[LaowuTrial] v2.2 ghost height=" + GhostHeight
                + " deformVerts=" + gBaseVerts.Length);
        }

        static float Smooth01(float x)
        { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }

        // v2.2 living body: skirt sway + hem flare, hair lagging
        // sway, alternating arm swing, chase reach, body bob/lean,
        // constant head tilt plus occasional exaggerated twitch
        // (snap tilt+yaw, hold, spring back with overshoot).
        void UpdateGhostBody(float dt)
        {
            if (ghostModel == null) return;
            float moveAmp = Mathf.Clamp01(gSpeed / 1.6f);
            gBobPhase += dt * (2.0f + gSpeed * 1.9f);
            gReach = Mathf.MoveTowards(gReach,
                gState == GhostState.Chase ? 1f : 0f, dt * 2.2f);
            // Whole-body bob / lean / roll (feet stay planted:
            // bob is centimetres, skirt hem covers the contact).
            float bob = Mathf.Sin(gBobPhase * 2f) * 0.022f * moveAmp
                + Mathf.Sin(Time.time * 1.1f) * 0.006f;
            ghostModel.localPosition = gModelBasePos + Vector3.up * bob;
            ghostModel.localRotation = Quaternion.Euler(
                1.5f + gReach * 6f + Mathf.Sin(gBobPhase) * 1.2f * moveAmp,
                GhostModelYaw, // v3.40 front=root forward, every frame
                Mathf.Sin(gBobPhase) * 2.6f * moveAmp);
            if (gGhostMesh == null || Time.time < gDeformAt) return;
            // v2.9 audit perf: skip 14.7k-vertex deform when far
            // in play (menu close-up always deforms).
            // v2.17 death close-up / death menu always deforms.
            if (state != State.Menu && state != State.Playing && !gDeathTwitch)
            { gDeformAt = Time.time + 0.5f; return; } // v2.10 behind a panel
            if (state == State.Playing && cc != null && !gDeathTwitch
                && Vector3.Distance(ghostT.position, cc.transform.position) > 24f)
            { gDeformAt = Time.time + 0.5f; return; }
            // v3.01 distance tier + twin stagger (half period)
            float deformHz = gDeathTwitch ? 60f // v3.02 menu back to 30
                : cc != null && Vector3.Distance(ghostT.position,
                    cc.transform.position) > 12f ? 15f : 30f;
            if (gDeathTwitch) deformHz = 60f;
            gDeformAt = Time.time + 1f / deformHz
                + (ghostT.GetInstanceID() & 1) * 0.5f / deformHz;
            // Head twitch schedule + envelope.
            if (Time.time >= gTwitchAt)
            {
                gTwitchStart = Time.time;
                gTwitchDir = Random.value < 0.5f ? -1f : 1f;
                // v2.17 death: bigger snaps, several per second,
                // for as long as the death menu is open.
                gTwitchAmp = gDeathTwitch
                    ? Random.Range(0.75f, 1.0f)
                    : Random.Range(0.55f, 0.75f); // 32-43 deg
                gTwitchAt = Time.time + (gDeathTwitch
                    ? Random.Range(0.16f, 0.34f)
                    : Random.Range(2.2f, 5f)); // v2.11 more frequent
            }
            float twEnv = 0f;
            float twT = (Time.time - gTwitchStart)
                / (gDeathTwitch ? 0.30f : 0.42f);
            if (twT >= 0f && twT < 1f)
                twEnv = twT < 0.22f ? Smooth01(twT / 0.22f)
                    : twT < 0.45f ? 1f
                    : 1f - Smooth01((twT - 0.45f) / 0.55f)
                        + Mathf.Sin((twT - 0.45f) / 0.55f * Mathf.PI) * -0.12f;
            // v2.11 chase head-lock: yaw/nod track the player
            // until the chase ends; twitch shrinks so the lock
            // is never broken, it only shudders inside it.
            float twScale = gDeathTwitch ? 1f
                : gState == GhostState.Chase ? 0.35f : 1f;
            float tilt = 0.16f + Mathf.Sin(Time.time * 0.6f) * 0.05f
                + gTwitchDir * gTwitchAmp * twEnv * twScale;
            float yawTw = gHeadLockYaw + gTwitchDir * 0.38f * twEnv * twScale;
            float nod = 0.10f + gReach * 0.18f + gHeadLockNod
                + 0.30f * twEnv * twScale;
            float phase = gBobPhase;
            for (int i = 0; i < gBaseVerts.Length; i++)
            {
                Vector3 p = gGhostSpace[i];
                float h = Mathf.Clamp01(p.y / GhostHeight);
                Vector3 disp = Vector3.zero;
                // Skirt: lower = more sway, hem flares with steps.
                float skirtW = Smooth01((0.48f - h) / 0.48f);
                if (skirtW > 0.001f)
                {
                    disp.x += Mathf.Sin(phase - h * 5f) * 0.05f
                        * skirtW * (0.25f + moveAmp);
                    disp.z += (Mathf.Cos(phase * 0.5f - h * 3f) * 0.03f
                        - 0.025f) * skirtW * moveAmp;
                    float flare = Mathf.Sin(phase + 1.2f) * 0.07f
                        * skirtW * moveAmp;
                    disp.x += p.x * flare;
                    disp.z += p.z * flare;
                }
                // Hair: upper body, back/sides, lagging the steps
                // and the head twitch.
                float hairW = Smooth01((h - 0.56f) / 0.26f)
                    * Mathf.Clamp01(0.35f - p.z * 2.5f + Mathf.Abs(p.x) * 1.8f);
                if (hairW > 0.001f)
                {
                    disp.x += Mathf.Sin(phase - 1.5f - h * 3f) * 0.035f
                        * hairW * (0.35f + moveAmp)
                        - gTwitchDir * twEnv * 0.06f * hairW;
                    disp.z += Mathf.Cos(phase - 1.2f) * 0.022f
                        * hairW * moveAmp;
                }
                // Arms: lateral band, alternating swing; on chase
                // both reach forward toward the player.
                float armBand = Mathf.Sin(Mathf.Clamp01((h - 0.30f) / 0.48f) * Mathf.PI);
                float armW = armBand * Smooth01((Mathf.Abs(p.x) - 0.13f) / 0.16f);
                if (armW > 0.001f)
                {
                    float side = p.x >= 0f ? 1f : -1f;
                    disp.z += Mathf.Sin(phase + (side > 0f ? 0f : Mathf.PI))
                        * 0.075f * armW * moveAmp * (1f - gReach);
                    disp.z += 0.36f * gReach * armW * (1.15f - h);
                    disp.x -= side * 0.05f * gReach * armW;
                    disp.y += 0.10f * gReach * armW;
                }
                // Head: rotate around the neck with a smooth
                // weight so only head/hair distort, never tear.
                float headW = Smooth01((h - 0.79f) / 0.15f);
                if (headW > 0.001f)
                {
                    Vector3 neck = new Vector3(0f, GhostHeight * 0.83f, 0f);
                    Vector3 q = p + disp - neck;
                    float ct = Mathf.Cos(tilt * headW), st = Mathf.Sin(tilt * headW);
                    q = new Vector3(q.x * ct - q.y * st, q.x * st + q.y * ct, q.z);
                    float cy = Mathf.Cos(yawTw * headW), sy = Mathf.Sin(yawTw * headW);
                    q = new Vector3(q.x * cy + q.z * sy, q.y, -q.x * sy + q.z * cy);
                    float cn = Mathf.Cos(nod * headW), sn = Mathf.Sin(nod * headW);
                    q = new Vector3(q.x, q.y * cn - q.z * sn, q.y * sn + q.z * cn);
                    disp = neck + q - p;
                }
                gDeformVerts[i] = gBaseVerts[i]
                    + gBasisR * disp.x + gBasisU * disp.y + gBasisF * disp.z;
            }
            gGhostMesh.SetVertices(gDeformVerts);
        }

        // Door spawns, one ghost: random per placement, always on
        // the corridor side of a doorway facing along the corridor.
        // Map 1 A: SouthMid east door (38,63) face east;
        //       B: MidWest south door (23,39) face south.
        // Map 2 A: InnerEast east door (42,20) face east;
        //       B: EastUpper south door (56,25) face south;
        //       C (alternate, rarer): MidWest north door (23,33)
        //       face north.
        void PlaceGhostAtSpawn()
        {
            Vector3 pos; string label;
            if (currentMap == 1)
            {
                float roll = Random.value;
                if (roll < 0.4f) { pos = M(42.9f, 20f); gYaw = 90f; label = "Map2InnerEastEastDoor"; }
                else if (roll < 0.8f) { pos = M(56f, 25.9f); gYaw = 180f; label = "Map2EastUpperSouthDoor"; }
                else { pos = M(23f, 32.1f); gYaw = 0f; label = "Map2MidWestNorthDoor"; }
            }
            else
            {
                bool spawnA = Random.value < 0.5f;
                pos = spawnA ? M(38.9f, 63f) : M(23f, 39.9f);
                gYaw = spawnA ? 90f : 180f;
                label = spawnA ? "SouthMidEastDoor" : "MidWestSouthDoor";
            }
            ghostCc.enabled = false;
            ghostT.position = pos + Vector3.up * 0.02f;
            ghostT.rotation = Quaternion.Euler(0, gYaw, 0);
            ghostCc.enabled = true;
            Debug.Log("[LaowuTrial] v1.9 ghost spawn=" + label
                + " at " + ghostT.position);
        }

        // v0.9 after a capture: back to a spawn point, alert wiped,
        // patrol from scratch. Progress in the cellar is untouched.
        void ResetGhostToSpawn()
        {
            ResetOneGhostToSpawn();
            if (Ghost2On)
            {
                SwapGhosts();
                ResetOneGhostToSpawn();
                for (int i = 0; i < 8 && ghost2Snap.ghostT != null
                    && Vector3.Distance(ghostT.position,
                        ghost2Snap.ghostT.position) < 14f; i++)
                    PlaceGhostAtSpawn(); // v2.18 separate doorways
                SwapGhosts();
                ghostT.gameObject.SetActive(true);
                ghost2Snap.ghostT.gameObject.SetActive(true);
            }
            if (activeGhostIdx == 1) SwapGhosts(); // ghost 1 back in fields
        }

        void ResetOneGhostToSpawn()
        {
            if (ghostT == null) return;
            PlaceGhostAtSpawn();
            gAlert = 0f; gSpeed = 0f; gHasLastKnown = false;
            gHeadLockYaw = 0f; gHeadLockNod = 0f; gLastSeenAt = -99f; gPlayerVel = Vector3.zero; // v2.11
            gSearchQueue.Clear(); gCheckSpot = null; gReactUntil = 0f;
            if (gDoorsToClose != null) gDoorsToClose.Clear(); // v3.20
            ghostFollowWaits = 0; // v3.20
            gCheckWitnessed = false; gDeathTwitch = false; // v2.17
            ghostFloor = 1; ghostFollowAt = -1f; // v2.18
            gStamina = Diff.chaseStaminaSeconds; gExhaustCooldownUntil = 0f;
            gHallDwell = 0f; gAreaDwell = 0f; gStuckLevel = 0;
            gRecoverUntil = 0f; gBlacklistNode = -1;
            gBreathAt = Time.time + 4f;
            PickPatrolTarget();
        }

        // v0.9 go open that cabinet: witnessed entry or repeat-use
        // memory. Drags the player out if still inside on arrival.
        void StartCabinetCheck(HideSpot spot)
        {
            if (ghostT == null || ModGhostIgnore) return; // v2.11
            if (gState == GhostState.CheckCabinet && gCheckSpot == spot) return;
            if (Ghost2On && ghost2Snap.gState == GhostState.CheckCabinet
                && ghost2Snap.gCheckSpot == spot) return; // v2.18 she is on it
            gCheckSpot = spot;
            gCheckWitnessed = spot.witnessed; // v2.17 no escape if seen
            if (gCheckWitnessed)
                ShowHint("啊，她...看到我了...", 3.5f);
            gCheckStage = 0;
            gCheckTimeout = Time.time + 16f;
            gState = GhostState.CheckCabinet;
            gAlert = Mathf.Max(gAlert, 0.85f);
            gLastKnown = spot.exit; gHasLastKnown = true;
            SetPathTo(spot.checkStand);
            Debug.Log("[LaowuTrial] v0.9 ghost checking cabinet " + spot.name
                + " witnessed=" + spot.witnessed + " uses=" + spot.useCount);
        }

        // v2.17 open-first-then-catch: doors swing fully open
        // (0.55s) before the grab lands - witnessed entry and
        // heard-breathing both go through here, never an instant
        // drag through closed doors.
        void BeginCabinetOpenCatch()
        {
            if (gCheckSpot == null) return;
            gCheckStage = 3;
            gCheckUntil = Time.time + 0.65f;
            HideBreathUI();
            PlayPositional(creakClip,
                gCheckSpot.centre + Vector3.up * 1.2f, 0.65f,
                1.5f, 18f, 0.90f);
            StartCoroutine(AnimateCabinetDoors(gCheckSpot, true, 0.55f));
            Debug.Log("[LaowuTrial] v2.17 ghost opening cabinet "
                + gCheckSpot.name + " witnessed=" + gCheckWitnessed);
        }

        void SetPathTo(Vector3 target)
        {
            if (ghostT == null) return; // v2.45 twin not built yet
            // v2.16 audit: never path through the void between
            // floors. B2 is offset x+115, y=-4.2.
            bool targetB2 = IsInB2(target); // v2.17 B2 under entrance
            if (targetB2 && ghostFloor == 2) { SetB2PathTo(target); return; }
            if (targetB2 != (ghostFloor == 2))
            {
                // v3.10 no instant teleport: head to own stair
                // mouth, follow timer (UpdateGhostFloor) does
                // the stair crossing after its delay.
                if (ghostFollowAt <= 0f)
                    ghostFollowAt = Time.time + 3.5f;
                gLastKnown = target; gHasLastKnown = true;
                Vector3 mouth = ghostFloor == 2
                    ? stairBottomPos : stairTopPos;
                if (ghostFloor == 2) { SetB2PathTo(mouth); return; }
                target = mouth;
            }
            gTargetPos = target;
            gPath = FindPath(ghostT.position, target);
            gPathIdx = 0;
            gStuckPos = ghostT.position;
            gStuckCheckAt = Time.time + 1.2f;
        }

        // v1.6 anti-camp: patrol never targets the exit hall, and a
        // give-up patrol leaves the last-known area entirely.
        void PickPatrolTarget(float minFromLastKnown = 0f, float minFromHall = 0f)
        {
            gLureChase = false; // v2.93
            if (ghostT == null) return; // v2.51 twin not built yet
            if (ghostFloor == 2)
            {
                // v2.93 she never patrols B2 on her own: after a
                // B2 lure/chase she heads back to B1 (only while
                // the player is not down here watching her).
                bool playerDownHere = playerFloor == 2 && cc != null
                    && Vector3.Distance(ghostT.position,
                        cc.transform.position) < 20f;
                // v2.97: never materialise at the B1 stair mouth
                // in front of a player standing right there.
                if (!playerDownHere && playerFloor == 1 && cc != null
                    && Vector3.Distance(stairTopPos,
                        cc.transform.position) < 12f)
                    playerDownHere = true; // stay in B2, retry later
                if (!playerDownHere)
                {
                    ghostFloor = 1;
                    if (ghostCc != null) ghostCc.enabled = false;
                    ghostT.position = stairTopPos;
                    if (ghostCc != null) ghostCc.enabled = true;
                    // fall through to B1 patrol pick below
                }
                else
                {
                    gState = GhostState.Patrol;
                    SetB2PathTo(PickB2PatrolPoint());
                    gLastWpDist = 999f;
                    ghostFloorTimer = 6f; // retry leaving soon
                    return;
                }
            }
            // v2.2 whole-map roam: sample candidates across the
            // map, prefer far ones in a different quadrant than
            // last time, never the spawn safe zone. (minFromHall
            // kept for callers; the hall itself is in the zone.)
            if (gNodes == null || gNodes.Count == 0)
            { gState = GhostState.Patrol; return; } // v2.51 empty graph
            Vector3 bestP = Vector3.zero; List<Vector3> bestPath = null;
            float bestScore = -1f; int bestQuad = -1;
            for (int tries = 0; tries < 28; tries++)
            {
                int n = Random.Range(0, gNodes.Count);
                Vector3 p = gNodes[n];
                if (InSpawnZone(p)) continue;
                if (minFromLastKnown > 0f && gHasLastKnown
                    && Vector3.Distance(p, gLastKnown) < minFromLastKnown) continue;
                float dist = Vector3.Distance(p, ghostT.position);
                if (dist < 7f) continue;
                var path = FindPath(ghostT.position, p);
                if (path.Count == 0) continue;
                if (Vector3.Distance(path[path.Count - 1], p) > 1.5f) continue;
                int quad = (p.x < 0f ? 0 : 1) + (p.z < 0f ? 0 : 2);
                float score = dist * 0.6f + Random.Range(0f, 10f)
                    + (quad != gLastPatrolQuadrant ? 18f : 0f);
                // v2.18 separate routes: avoid her twin's target /
                // position, but never ban a quadrant (whole map).
                if (Ghost2On && ghost2Snap.ghostT != null)
                {
                    if (Vector3.Distance(p, ghost2Snap.gTargetPos) < 11f)
                        score -= 26f;
                    if (Vector3.Distance(p, ghost2Snap.ghostT.position) < 9f)
                        score -= 18f;
                }
                // v2.6 all 8 books: she roams the player's half
                // more often (never the spawn zone, no fiercer
                // senses) - the walk back to the exit feels hunted.
                if (booksGot >= 8 && cc != null)
                {
                    float pd = Vector3.Distance(p, cc.transform.position);
                    if (pd < 20f) score += (20f - pd) * 1.1f;
                }
                if (score > bestScore)
                { bestScore = score; bestP = p; bestPath = path; bestQuad = quad; }
            }
            if (bestPath != null)
            {
                gLastPatrolQuadrant = bestQuad;
                gState = GhostState.Patrol;
                gTargetPos = bestP;
                gPath = bestPath; gPathIdx = 0;
                gStuckPos = ghostT.position;
                gStuckCheckAt = Time.time + 1.2f;
                gLastWpDist = 999f;
                return;
            }
            // v2.98 deterministic fallback: farthest reachable
            // node, never a fixed centre she may already stand on
            // (arrive -> Look -> resample-fail loop).
            Vector3 fbP = Vector3.zero; List<Vector3> fbPath = null;
            float fbD = -1f;
            foreach (var cand in gNodes)
            {
                if (InSpawnZone(cand)) continue;
                float dd = Vector3.Distance(cand, ghostT.position);
                if (dd <= fbD || dd < 7f) continue;
                var pp = FindPath(ghostT.position, cand);
                if (pp.Count == 0
                    || Vector3.Distance(pp[pp.Count - 1], cand) > 1.5f)
                    continue;
                fbD = dd; fbP = cand; fbPath = pp;
            }
            gState = GhostState.Patrol;
            if (fbPath != null)
            {
                gTargetPos = fbP; gPath = fbPath; gPathIdx = 0;
                gStuckPos = ghostT.position;
                gStuckCheckAt = Time.time + 1.2f; gLastWpDist = 999f;
            }
            else SetPathTo(currentMap == 1 ? M(29f, 24f) : M(36f, 20f));
        }

        // v1.6 give up cleanly: alert drops to a residue (not zero,
        // she is still wary), she leaves the area, stamina refills
        // on patrol. Used by search budget end + stuck abandon.
        void GiveUpAndLeave()
        {
            gAlert = Mathf.Min(gAlert, 0.25f);
            gSearchQueue.Clear();
            gCheckSpot = null;
            PickPatrolTarget(10f);
        }

        void StartLook(float seconds, GhostState after)
        {
            gState = GhostState.Look;
            gAfterLook = after;
            gLookUntil = Time.time + seconds;
            gLookBaseYaw = gYaw; gLookStart = Time.time; // v2.97
        }

        void StartChase(Vector3 playerPos)
        {
            gLureChase = false; // v2.93
            if (ghostT == null) return; // v2.51
            gCheckSpot = null; gCheckWitnessed = false;
            bool fresh = gState != GhostState.Chase;
            gState = GhostState.Chase;
            gAlert = 1f;
            gLastKnown = playerPos; gHasLastKnown = true;
            if (fresh)
            {
                gChaseVarSeed = Random.Range(0f, 100f); // v2.11 speed variation
                gChaseSpeedSmooth = Diff.chaseSpeed;
                // v2.17 user order: NO reaction pause on spotting.
                // She turns on you and moves at once (speed floor,
                // no stand-still beat of any length).
                gReactUntil = 0f;
                Vector3 toP = playerPos - ghostT.position; toP.y = 0f;
                if (toP.sqrMagnitude > 0.01f)
                    gYaw = Mathf.Atan2(toP.x, toP.z) * Mathf.Rad2Deg;
                gSpeed = Mathf.Max(gSpeed, Diff.chaseSpeed * 0.6f);
                // Stamina is NOT refilled by starting a chase; it only
                // refills on patrol/search, so repeated short chases
                // still wear her down.
                PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
                PlayBreathing();
            }
            SetPathTo(playerPos);
            gRepathAt = Time.time + 0.4f;
        }

        // v1.6: search has BOTH a time budget and a node budget.
        // Exhausted chase -> half budget. Queue only holds reachable
        // nodes, spaced apart, never a hall-camp spot (unless the
        // last-known itself is in the hall). Budget end = give up
        // and leave the area; noise extensions diminish (GhostNoise).
        void StartSearch(bool exhausted = false)
        {
            if (ghostT == null) return; // v2.51
            // v0.9: lost you near a cabinet you keep using (or were
            // seen entering)? She checks the cabinet before nodes.
            if (!exhausted && MaybeCheckCabinet(
                gHasLastKnown ? gLastKnown : ghostT.position, 10f)) return;
            gCheckSpot = null;
            float budget = Diff.searchSeconds * (exhausted ? 0.5f : 1f);
            gState = GhostState.Search;
            gSearchDeadline = Time.time + budget + 8f; // v2.2 linger
            gSearchHardDeadline = Time.time + budget + 14f; // noise cap
            gSearchNodesLeft = Mathf.Max(2,
                Diff.searchNodeBudget / (exhausted ? 2 : 1));
            gSearchExtendCount = 0;
            gSearchQueue.Clear();
            gSearchFinalLook = false;
            // v2.2 lost-player search stays in place: the spot
            // she lost you, then left and right within ~4.5m,
            // lingering with head-turn looks. No map-wide hunt.
            gSearchAnchor = gHasLastKnown ? gLastKnown : ghostT.position;
            if (InSpawnZone(gSearchAnchor)) gSearchAnchor = ghostT.position;
            {
                var queue = new List<Vector3>();
                if (!InSpawnZone(gSearchAnchor)) queue.Add(gSearchAnchor);
                Vector3 right = ghostT.right; right.y = 0f; right.Normalize();
                for (int sideI = 0; sideI < 2; sideI++) { float sideSign = sideI == 0 ? -1f : 1f; // v2.56
                {
                    Vector3 want = gSearchAnchor + right * sideSign * 3f;
                    Vector3 bestCand = Vector3.zero; float bestD = 999f;
                    foreach (var cand in gNodes)
                    {
                        if (InSpawnZone(cand)) continue;
                        if (IsInB2(cand) != (ghostFloor == 2)) continue; // v2.97 no cross-floor search nodes
                        if (Vector3.Distance(cand, gSearchAnchor) > 4.8f) continue;
                        float sideDot = Vector3.Dot(cand - gSearchAnchor, right);
                        if (sideSign < 0f ? sideDot > -0.8f : sideDot < 0.8f) continue;
                        float d = Vector3.Distance(cand, want);
                        if (d >= bestD) continue;
                        var probe = FindPath(ghostT.position, cand);
                        if (probe.Count == 0
                            || Vector3.Distance(probe[probe.Count - 1], cand) > 1.5f)
                            continue;
                        bestD = d; bestCand = cand;
                    }
                    if (bestD < 900f) queue.Add(bestCand);
                } }
                if (queue.Count > 0 && !InSpawnZone(gSearchAnchor))
                    queue.Add(gSearchAnchor); // come back, linger once more
                gSearchQueue = queue;
                gSearchNodesLeft = Mathf.Min(gSearchNodesLeft, queue.Count); // v3.34 difficulty budget
            }
            if (gSearchQueue.Count == 0) { GiveUpAndLeave(); return; }
            SetPathTo(gSearchQueue[0]);
            gSearchQueue.RemoveAt(0);
            gSearchNodesLeft--;
        }

        // Player made a noise. v1.6 hearing certainty: walls muffle
        // per wall, faint/far sounds only raise alert and turn her
        // head, and where she goes to look is offset by uncertainty
        // (snapped to a graph node) instead of pinpointing the
        // player through walls. Chase tracking through walls needs
        // a clear, close sound. Grace period covers hearing too.
        void GhostNoise(Vector3 pos, float radius)
        {
            GhostNoiseOne(pos, radius);
            if (Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); GhostNoiseOne(pos, radius); SwapGhosts(); }
        }

        void GhostNoiseOne(Vector3 pos, float radius)
        {
            if (ghostT == null || state != State.Playing || ModGhostIgnore) return; // v2.11
            float d = Vector3.Distance(ghostT.position, pos);
            int walls = WallCountBetween(ghostT.position + Vector3.up * 1.4f,
                pos + Vector3.up * 1.2f);
            // v2.89 the floor slab muffles too (was not counted:
            // B2 pickup noise read as a near B1 sound).
            bool crossFloorNoise = IsInB2(pos) != (ghostFloor == 2);
            if (crossFloorNoise) walls += 2;
            float muffle = Mathf.Max(WallHearFloor, Mathf.Pow(WallHearMul, walls));
            float effRadius = radius * Diff.hearMul * muffle;
            if (d > effRadius) return;
            float certainty = Mathf.Clamp01(1f - d / Mathf.Max(0.01f, effRadius));
            bool grace = playStartTime >= 0f
                && Time.time - playStartTime < Diff.graceSeconds;
            if (grace && d >= 2.5f) return; // v1.6 grace covers hearing
            // Anti-camp: just forced out of the hall, faint hall
            // noises do not immediately lure her back.
            if (Time.time < gHallIgnoreUntil
                && Vector3.Distance(pos, HallCentre()) < HallCampRadius
                && certainty < 0.65f
                && gState != GhostState.Chase) return;
            // Uncertain position: offset grows as certainty drops.
            float uncertainty = (1f - certainty) * 3.5f + walls * 1.2f;
            Vector3 approx = pos;
            if (uncertainty > 0.4f)
            {
                Vector2 off = Random.insideUnitCircle * uncertainty;
                // v2.16 audit: B2 noise stays in B2 (no B1 node snap)
                int approxNode = IsInB2(pos) ? -1
                    : NearestNode(pos + new Vector3(off.x, 0f, off.y));
                approx = approxNode >= 0 ? gNodes[approxNode] // v2.51 was gNodes[-1]
                    : pos + new Vector3(off.x, 0f, off.y);
                // v2.9 audit: never investigate into the spawn
                // safe zone (she would stall at its edge).
                if (pos.x <= 100f && InSpawnZone(approx))
                {
                    float bd = 999f;
                    foreach (var n in gNodes)
                    {
                        if (InSpawnZone(n)) continue;
                        float nd = Vector3.Distance(n, pos);
                        if (nd < bd) { bd = nd; approx = n; }
                    }
                }
            }
            if (gState == GhostState.Chase || gState == GhostState.CheckCabinet)
            {
                // No wallhack tracking: only a clear close sound
                // refreshes where she thinks you are.
                if (certainty >= 0.45f && !crossFloorNoise) // v2.89 no cross-slab pinpoint
                { gLastKnown = approx; gHasLastKnown = true; }
                return;
            }
            if (gState == GhostState.Search)
            {
                // Noise during search extends it with diminishing
                // returns under a hard cap: no infinite search.
                if (certainty >= 0.35f)
                {
                    float ext = 3f / (1 << Mathf.Min(3, gSearchExtendCount));
                    gSearchExtendCount++;
                    gSearchDeadline = Mathf.Min(gSearchHardDeadline,
                        gSearchDeadline + ext);
                    if (!crossFloorNoise) // v2.89
                    { gLastKnown = approx; gHasLastKnown = true; }
                    gAlert = Mathf.Max(gAlert, 0.45f + 0.3f * certainty);
                }
                return;
            }
            if (certainty < 0.25f)
            {
                // Faint: alert + head turn only, unless repeated
                // noises within 4s add up to something worth a look.
                if (Time.time - gFaintNoiseAt > 4f) gFaintNoiseScore = 0f;
                gFaintNoiseAt = Time.time;
                gFaintNoiseScore += certainty + 0.12f;
                gAlert = Mathf.Clamp01(gAlert + 0.10f + 0.15f * certainty);
                if (gFaintNoiseScore < 0.45f) return;
                gFaintNoiseScore = 0f;
            }
            gAlert = Mathf.Max(gAlert, 0.35f + 0.35f * certainty);
            gLureChase = false; // v2.96 plain noise != trash chase speed
            gState = GhostState.Investigate;
            // v2.89 cross-floor: check her own stair mouth, never
            // teleport through the slab to the exact spot (that
            // bypassed the v2.83 follow delay / unseen switch).
            Vector3 noiseTarget = crossFloorNoise
                ? (ghostFloor == 2 ? stairBottomPos : stairTopPos)
                : approx;
            gLastKnown = noiseTarget; gHasLastKnown = true;
            SetPathTo(noiseTarget);
        }

        // v1.6 effective sight range: flashlight/dark/crouch scale
        // it, hard cap 17m on every preset (was 23m on extreme).
        float EffectiveSightRange()
        {
            float range = Diff.sightRange;
            if (crouch) range *= CrouchSightMul;
            range *= flash != null && flash.enabled ? FlashSightMul : DarkSightMul; // v2.51
            return Mathf.Min(SightHardCap, range);
        }

        // v1.6 alert build-up rate (per second): normalized by the
        // effective range, peripheral vision is much weaker, and
        // non-point-blank detection always takes >= ~0.8s.
        float AlertRate(float seeDist, float facing)
        {
            float range = Mathf.Max(1f, EffectiveSightRange());
            // Exponential distance falloff: far sightings build
            // slowly (normal 12m flash ~3s), close ones fast.
            float rate = AlertRateNear * Mathf.Exp(-AlertFalloff
                * Mathf.Clamp01(seeDist / range)) * Diff.alertMul;
            float centre = Mathf.Clamp01((facing - Diff.fovCos)
                / Mathf.Max(0.01f, 1f - Diff.fovCos));
            rate *= 0.20f + 0.80f * centre; // peripheral falloff
            if (crouch) rate *= 0.55f;
            rate *= flash != null && flash.enabled ? FlashSightMul : DarkSightMul; // v2.51
            if (seeDist < PointBlankRange && facing > 0f) return 5f; // v2.97 behind her is not instant-full
            return Mathf.Min(AlertRateCap, rate);
        }

        bool CanSeePlayer(Vector3 p, out float dist, out float facing)
        {
            dist = 999f; facing = 0f;
            if (ghostT == null) return false; // v2.51
            Vector3 eye = ghostT.position + Vector3.up * 1.74f;
            Vector3 chest = p + Vector3.up * (crouch ? 0.75f : 1.25f);
            Vector3 to = chest - eye; to.y = 0;
            dist = to.magnitude;
            facing = dist > 0.01f
                ? Vector3.Dot(ghostT.forward, to / dist) : 1f;
            if (ModGhostIgnore) return false; // v2.11
            if (hidePhase == 2) return false; // v0.9 shut inside a cabinet
            float range = EffectiveSightRange();
            if (dist > range) return false;
            if (dist > PointBlankRange && facing < Diff.fovCos) return false;
            return !SightBlocked(eye, chest);
        }

        // v2.17 last-known + heading prediction for the whole
        // lose-sight window: extrapolation grows with time unseen
        // but decays (you may have turned), capped ~7m, shortened
        // step by step instead of dropped when a wall/spawn zone
        // cuts it, so she pursues as far along your heading as
        // the cellar allows.
        Vector3 predCache; float predCacheAt = -9f;
        int predCacheGhost; Vector3 predCacheKey; // v3.00
        Vector3 PredictedLastKnown()
        {
            if (!gHasLastKnown) return ghostT != null ? ghostT.position : gLastKnown; // v2.51
            int gid = ghostT != null ? ghostT.GetInstanceID() : 0;
            if (gid == predCacheGhost && predCacheKey == gLastKnown
                && Time.time - predCacheAt < 0.1f)
                return predCache; // v3.00 10Hz, was multi-raycast/frame
            float since = Mathf.Max(0f, Time.time - gLastSeenAt);
            float reach = 2.6f * (1f - Mathf.Exp(-since / 2.6f));
            Vector3 delta = gPlayerVel * reach; delta.y = 0f;
            if (delta.magnitude > 7f)
                delta = delta.normalized * 7f;
            for (float k = 1f; k > 0.05f; k -= 0.2f)
            {
                Vector3 pred = gLastKnown + delta * k;
                pred.y = gLastKnown.y;
                if (InSpawnZone(pred)) continue;
                if (WallBetween(gLastKnown + Vector3.up * 1.2f,
                        pred + Vector3.up * 1.2f)) continue;
                predCache = pred; predCacheAt = Time.time;
                predCacheGhost = gid; predCacheKey = gLastKnown;
                return pred;
            }
            predCache = gLastKnown; predCacheAt = Time.time;
            predCacheGhost = gid; predCacheKey = gLastKnown;
            return gLastKnown;
        }

        // v2.17 she reached the predicted spot but the lose-sight
        // window is still running: keep pursuing - sweep onward
        // along your last heading, fanning left/right, instead
        // of standing still or dropping into local search early.
        static readonly float[] PursuitFan =
            { 0f, 55f, -55f, 110f, -110f, 160f, -160f }; // v2.56
        void PursuitSweep(Vector3 pred, bool pathDone)
        {
            if (ghostT == null) return; // v2.51
            if (Time.time < gPursuitAt && !pathDone) return;
            gPursuitAt = Time.time + 1.1f;
            Vector3 dir = gPlayerVel; dir.y = 0f;
            if (dir.magnitude < 0.5f) dir = ghostT.forward;
            dir.Normalize();
            float[] fan = PursuitFan; // v2.56 static, no alloc per sweep
            float ang = fan[((gPursuitStep % fan.Length) + fan.Length) % fan.Length] * Mathf.Deg2Rad; // v2.51 wrap-safe
            gPursuitStep = (gPursuitStep + 1) % 100000;
            float ca = Mathf.Cos(ang), sa = Mathf.Sin(ang);
            Vector3 sweep = new Vector3(
                dir.x * ca + dir.z * sa, 0f, -dir.x * sa + dir.z * ca);
            for (float len = 2.8f; len > 0.6f; len -= 0.7f)
            {
                Vector3 pt = pred + sweep * len;
                pt.y = pred.y;
                if (InSpawnZone(pt)) continue;
                if (WallBetween(pred + Vector3.up * 1.2f,
                        pt + Vector3.up * 1.2f)) continue;
                SetPathTo(pt);
                return;
            }
            SetPathTo(pred);
        }

        // v2.11 adaptive chase speed: base per difficulty
        // (3.65/4.25/4.55/4.85), far >10m up to +0.30, close
        // <3m down to -0.15, +-0.06 slow variation, books>=8
        // x1.03, capped base+0.35 / floored base-0.20, smoothed.
        float ChaseSpeedNow(float dist, float dt)
        {
            float adapt = dist > 10f
                ? 0.30f * Smooth01((dist - 10f) / 6f)
                : dist < 3f ? -0.15f * Smooth01((3f - dist) / 2f) : 0f;
            float target = Diff.chaseSpeed + adapt
                + Mathf.Sin(Time.time * 0.7f + gChaseVarSeed) * 0.06f;
            if (booksGot >= 8) target *= 1.03f;
            target = Mathf.Clamp(target,
                Diff.chaseSpeed - 0.20f,
                Mathf.Min(Diff.chaseSpeed + 0.35f, 4.90f)); // v3.09 hard cap
            gChaseSpeedSmooth = gChaseSpeedSmooth <= 0f ? target
                : Mathf.MoveTowards(gChaseSpeedSmooth, target, dt * 0.8f);
            return gChaseSpeedSmooth;
        }

        void UpdateGhost(Vector3 p, float playerPlanar, bool playerSprint)
        {
            if (ghostT == null) return;
            float dt = Time.deltaTime;
            // v2.17 caught (death close-up) or cross-faint: her AI
            // is frozen - the capture routine owns her position;
            // only the living body (twitch) keeps running. Cross
            // flow untouched: she still leaves via ResetGhostToSpawn.
            // v2.85: exit演出 too - she used to chase up the
            // stairs / through the slammed door, breathing
            // behind it while the win settle played.
            if (captureBusy || doorOpening)
            {
                gSpeed = 0f;
                UpdateGhostBody(dt);
                return;
            }
            float distToPlayer = Vector3.Distance(ghostT.position, p);
            bool grace = playStartTime >= 0f && Time.time - playStartTime < Diff.graceSeconds;

            // v2.12 user correction: footsteps are NEVER heard by
            // her (walk/sprint/crouch alike); only knocking things
            // over and the existing door/pickup sounds alert her.

            // --- vision / alert (v1.4 ticked raycast, same rates) ---
            bool visionTick = Time.time >= gVisionAt;
            float visionDt = dt;
            if (visionTick)
            {
                float interval = (gState == GhostState.Chase
                    || distToPlayer < 6f) ? 0.05f : 0.1f;
                visionDt = gVisionLast > 0f
                    ? Mathf.Clamp(Time.time - gVisionLast, dt, 0.25f) : interval;
                gVisionLast = Time.time;
                gVisionAt = Time.time + interval;
                gSeesCache = CanSeePlayer(p, out gSeeDistCache, out gFacingCache);
            }
            bool sees = gSeesCache && hidePhase != 2;
            float seeDist = gSeeDistCache, facing = gFacingCache;
            if (visionTick && sees && (!grace || seeDist < 2.5f))
            {
                gAlert = Mathf.Clamp01(gAlert + AlertRate(seeDist, facing) * visionDt);
                // v1.6 exhausted cooldown: alert capped, no instant
                // re-chase unless she is right on top of you.
                if (Time.time < gExhaustCooldownUntil && seeDist >= 2.2f
                    && gState != GhostState.Chase)
                    gAlert = Mathf.Min(gAlert, 0.65f);
                gLastKnown = p; gHasLastKnown = true;
                // v2.11 remember when/where/how fast she last saw you
                if (gPrevSeenAt > 0f && Time.time - gPrevSeenAt > 0.01f)
                {
                    Vector3 vel = (p - gPrevSeenPos)
                        / (Time.time - gPrevSeenAt); vel.y = 0f;
                    if (vel.magnitude < 6f)
                        gPlayerVel = Vector3.Lerp(gPlayerVel, vel, 0.5f);
                }
                gPrevSeenPos = p; gPrevSeenAt = Time.time;
                gLastSeenAt = Time.time;
                if (gAlert >= 1f && gState != GhostState.Chase) StartChase(p);
                else if (gState == GhostState.Chase && Time.time >= gRepathAt)
                {
                    var sp = gStuckPos; float sc = gStuckCheckAt;
                    SetPathTo(p);
                    gStuckPos = sp; gStuckCheckAt = sc;
                    gRepathAt = Time.time + 0.4f;
                }
            }
            else if (visionTick)
            {
                gAlert = Mathf.Clamp01(gAlert - visionDt * (gState == GhostState.Chase ? 0.10f : 0.30f));
                if (gState == GhostState.Chase && Time.time >= gRepathAt
                    && Time.time >= gPursuitAt) // v2.17 not mid-sweep
                {
                    // v2.11 head for the predicted last-known point
                    // (where you were heading), not search in place.
                    var sp = gStuckPos; float sc = gStuckCheckAt;
                    SetPathTo(PredictedLastKnown());
                    gStuckPos = sp; gStuckCheckAt = sc;
                    gRepathAt = Time.time + 0.5f; // v2.17 tight tracking
                }
            }
            // Suspicious but not sure: turn toward the player.
            if (sees && gState != GhostState.Chase && gAlert > 0.35f)
            {
                Vector3 to = p - ghostT.position; to.y = 0;
                if (to.sqrMagnitude > 0.01f)
                    gYaw = Mathf.MoveTowardsAngle(gYaw,
                        Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg, 120f * dt);
            }

            // --- v1.6 chase stamina / exhausted give-up ---
            if (gState == GhostState.Chase)
            {
                gStamina -= dt * (sees ? 0.45f : 1.0f);
                // v2.17 exhaustion never cuts the lose-sight
                // pursuit window short.
                if (!sees && Time.time - gLastSeenAt < Diff.loseSightSeconds)
                    gStamina = Mathf.Max(gStamina, 0.5f);
                if (gStamina <= 0f)
                {
                    gStamina = 0f;
                    gExhaustCooldownUntil = Time.time + 8f;
                    gAlert = 0.55f;
                    PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
                    Debug.Log("[LaowuTrial] v1.6 ghost exhausted, giving up chase");
                    StartSearch(true); // half-budget search, then leaves
                }
            }
            else if (gState == GhostState.Patrol)
                gStamina = Mathf.Min(Diff.chaseStaminaSeconds, gStamina + 1.5f * dt);
            else if (gState == GhostState.Search || gState == GhostState.Investigate)
                gStamina = Mathf.Min(Diff.chaseStaminaSeconds, gStamina + 0.5f * dt);

            // --- anti-camp: patrol must keep roaming (v2.2
            // whole map); search/investigate may linger in place.
            if (gState == GhostState.Patrol)
            {
                if (Vector3.Distance(ghostT.position, gAreaAnchor) > 4f)
                { gAreaAnchor = ghostT.position; gAreaDwell = 0f; }
                else gAreaDwell += dt;
                if (gAreaDwell > 20f)
                {
                    gAreaDwell = 0f;
                    Debug.Log("[LaowuTrial] v2.2 anti-camp: leaving small area");
                    PickPatrolTarget(10f);
                }
            }
            else { gAreaDwell = 0f; gAreaAnchor = ghostT.position; }

            // --- proximity breath (echo = through wall, dry = close) ---
            if (Time.time >= gBreathAt)
            {
                if (distToPlayer < 16f)
                {
                    PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
                    // Closer = more frequent: proximity you can hear.
                    gBreathAt = Time.time + (distToPlayer < 6f
                        ? Random.Range(4.5f, 6.5f)
                        : distToPlayer < 11f ? Random.Range(6f, 8.5f)
                        : Random.Range(7f, 10f));
                }
                else gBreathAt = Time.time + 2f;
            }

            // --- caught (v0.9 lives: lose one, wake in the hall) ---
            // v1.6: full-collider occlusion, so furniture/cabinets
            // between her and the player block the grab too.
            if (!ModInvincible && !ModGhostIgnore && hidePhase != 2 && distToPlayer < CatchRange // v2.11
                && !InSpawnZone(p) // v2.2 spawn zone is safe
                && !SightBlocked(ghostT.position + Vector3.up * 1.2f, p + Vector3.up * 1.2f))
            {
                OnPlayerCaught(false);
                return;
            }

            // --- v0.9 repeat-use memory: passing a cabinet you keep
            // hiding in, she may stop and check it ---
            if (hidePhase == 2 && currentSpot != null
                && (gState == GhostState.Patrol || gState == GhostState.Search
                    || gState == GhostState.Investigate)
                && distToPlayer < 5.5f
                && !SightBlocked(ghostT.position + Vector3.up * 1.74f,
                    currentSpot.centre + currentSpot.front * 0.5f + Vector3.up * 1.25f,
                    currentSpot.root))
            {
                MaybeCheckCabinet(ghostT.position, 5.5f);
            }

            // v2.17 locked-on and you head for a cabinet: the
            // dread prompt fires before you even get in.
            if (gState == GhostState.Chase && sees && hidePhase == 0
                && !ModGhostIgnore && Time.time >= gCabinetPromptAt)
            {
                foreach (var spot in hideSpots)
                {
                    if (Vector3.Distance(p, spot.exit) > 2.6f) continue;
                    ShowHint("啊，她...看到我了...", 3.2f);
                    gCabinetPromptAt = Time.time + 7f;
                    break;
                }
            }

            // --- state movement targets ---
            float targetSpeed = 0f;
            bool arrived = gPathIdx >= gPath.Count;
            switch (gState)
            {
                case GhostState.Patrol:
                    targetSpeed = Diff.patrolSpeed * (booksGot >= 8 ? 1.08f : 1f); // v2.6 slightly faster
                    if (arrived) StartLook(booksGot >= 8 ? Random.Range(0.5f, 1.1f) : Random.Range(1.5f, 3f), GhostState.Patrol); // v2.6 roams more
                    break;
                case GhostState.Investigate:
                    // v2.93 trash lure: chase speed until she
                    // reaches the can, then look/search as usual.
                    targetSpeed = gLureChase
                        ? ChaseSpeedNow(distToPlayer, dt)
                        : Diff.investigateSpeed * (booksGot >= 8 ? 1.08f : 1f);
                    if (arrived && ghostFollowAt <= 0f)
                    {
                        // v3.38 path ended far from the noise
                        // (empty/blocked path): repath to the
                        // lure target instead of giving up into
                        // patrol - she must actually arrive.
                        Vector3 ld = gLureTarget - ghostT.position; ld.y = 0f;
                        if (gHasLure && Time.time < gLureUntil
                            && ld.magnitude > 2.5f
                            && IsInB2(gLureTarget) == (ghostFloor == 2))
                            SetPathTo(gLureTarget);
                        else if (!MaybeCheckCabinet(ghostT.position, 4.5f))
                        { gLureChase = false; gHasLure = false;
                          StartLook(2.5f, GhostState.Patrol); }
                    }
                    break;
                case GhostState.Chase:
                    targetSpeed = ChaseSpeedNow(distToPlayer, dt); // v2.11
                    // v1.6 tired: last quarter of stamina slows her
                    // to 78%, so a long chase visibly winds down.
                    float stam01 = gStamina / Mathf.Max(1f, Diff.chaseStaminaSeconds);
                    if (stam01 < 0.25f)
                        targetSpeed *= Mathf.Lerp(0.78f, 0.92f, stam01 / 0.25f);
                    // v2.17 lose-sight window (simple/normal 6.5s,
                    // hard 7.0s, extreme 7.5s): she keeps tracking
                    // and pursuing the predicted last-known at full
                    // chase speed the whole window - arriving early
                    // fans out along your heading (PursuitSweep),
                    // never stands still. Only when the window
                    // expires does local search/wander begin.
                    if (!sees)
                    {
                        float sinceSeen = Time.time - gLastSeenAt;
                        if (sinceSeen >= Diff.loseSightSeconds)
                            StartSearch();
                        else
                        {
                            Vector3 pred = PredictedLastKnown();
                            bool pathDone = gPathIdx >= gPath.Count;
                            bool atSpot = pathDone
                                || Vector3.Distance(
                                    ghostT.position, pred) < 0.85f;
                            if (atSpot) PursuitSweep(pred, pathDone);
                        }
                    }
                    break;
                case GhostState.Search:
                    targetSpeed = Diff.searchSpeed * (booksGot >= 8 ? 1.08f : 1f);
                    if (Time.time > gSearchDeadline) GiveUpAndLeave();
                    else if (arrived)
                    {
                        if (gSearchQueue.Count > 0 && gSearchNodesLeft > 0)
                        {
                            SetPathTo(gSearchQueue[0]);
                            gSearchQueue.RemoveAt(0);
                            gSearchNodesLeft--;
                            StartLook(2.2f, GhostState.Search); // v2.2 linger
                        }
                        else if (!gSearchFinalLook)
                        {
                            gSearchFinalLook = true;
                            StartLook(2.5f, GhostState.Search);
                        }
                        else GiveUpAndLeave();
                    }
                    break;
                case GhostState.CheckCabinet:
                    // v2.17 saw you get in: she comes at chase speed.
                    targetSpeed = gCheckWitnessed
                        ? Diff.chaseSpeed : Diff.checkSpeed;
                    if (gCheckSpot == null) { PickPatrolTarget(); break; }
                    if (gCheckStage == 0)
                    {
                        float standDist = Vector3.Distance(ghostT.position, gCheckSpot.checkStand);
                        bool canReach = standDist < 0.6f
                            || (arrived && standDist < 1.7f
                                && !SightBlocked(ghostT.position + Vector3.up * 1.74f,
                                    gCheckSpot.centre + Vector3.up * 1.25f, gCheckSpot.root));
                        if (canReach && gCheckWitnessed)
                        {
                            // v2.17 she SAW you enter: no listening,
                            // no breath-hold escape, even fully
                            // hidden. She opens the cabinet first,
                            // then catches you.
                            targetSpeed = 0f;
                            BeginCabinetOpenCatch();
                        }
                        else if (canReach)
                        {
                            // v2.7 she cracks the doors and presses
                            // in close, listening. Hold your breath.
                            gCheckStage = 1;
                            float listen = 3.0f + 2.0f * Diff.cabinetCheckChance;
                            gCheckUntil = Time.time + listen;
                            targetSpeed = 0f;
                            breathMeter = 1f; breathHeard = 0f;
                            breathFailed = false;
                            PlayPositional(creakClip,
                                gCheckSpot.centre + Vector3.up * 1.2f, 0.60f,
                                1.5f, 18f, 0.95f);
                            PlayGhostBreath(gCheckSpot.centre
                                + gCheckSpot.front * 0.8f + Vector3.up * 1.6f);
                            StartCoroutine(AnimateCabinetDoorsTo(gCheckSpot, 0.16f, 0.7f));
                            Debug.Log("[LaowuTrial] v2.7 ghost listening at cabinet listen="
                                + listen.ToString("0.0"));
                        }
                        else if (Time.time > gCheckTimeout)
                        {
                            // Cannot get to it (e.g. locked away): give up, search.
                            gCheckWitnessed = false;
                            gCheckSpot.witnessed = false;
                            gCheckSpot.checkRolled = true; gCheckSpot.checkWill = false;
                            gCheckSpot = null;
                            StartSearch();
                        }
                    }
                    else if (gCheckStage == 1)
                    {
                        targetSpeed = 0f;
                        Vector3 press = gCheckSpot.centre
                            + gCheckSpot.front * 0.98f + Vector3.up * 0.02f;
                        ghostT.position = Vector3.Lerp(ghostT.position, press,
                            Time.deltaTime * 1.6f);
                        bool inside = hidePhase == 2 && currentSpot == gCheckSpot;
                        if (inside && breathFailed)
                        {
                            BeginCabinetOpenCatch(); // v2.17 open, then grab
                            break;
                        }
                        if (Time.time >= gCheckUntil)
                        {
                            if (inside)
                            {
                                gCheckSpot.breathSurvived = true;
                                gCheckSpot.witnessed = false;
                                StartCoroutine(AnimateCabinetDoors(gCheckSpot, false, 0.5f));
                                HideBreathUI();
                                Debug.Log("[LaowuTrial] v2.7 breath held, she leaves");
                            }
                            else
                            {
                                StartCoroutine(AnimateCabinetDoors(gCheckSpot, true, 0.6f));
                            }
                            gCheckStage = 2;
                            gCheckUntil = Time.time + 1.6f;
                        }
                    }
                    else if (gCheckStage == 3)
                    {
                        // v2.17 doors opening; grab once they are open.
                        targetSpeed = 0f;
                        Vector3 press3 = gCheckSpot.centre
                            + gCheckSpot.front * 0.98f + Vector3.up * 0.02f;
                        ghostT.position = Vector3.Lerp(ghostT.position, press3,
                            Time.deltaTime * 1.6f);
                        if (Time.time >= gCheckUntil)
                        {
                            bool inside3 = currentSpot == gCheckSpot
                                && hidePhase >= 1 && hidePhase <= 3;
                            if (inside3)
                            {
                                OnPlayerCaught(true); // dragged out
                                if (captureBusy) return;
                                // Mod invincible/ignore ate the catch:
                                // she gives up instead of looping.
                                gCheckSpot.witnessed = false;
                                gCheckWitnessed = false;
                                gCheckSpot = null;
                                PickPatrolTarget(10f);
                            }
                            else
                            {
                                // You slipped out and ran while she
                                // opened it: chase if seen, else search.
                                gCheckSpot.witnessed = false;
                                gCheckWitnessed = false;
                                gCheckSpot = null;
                                if (gSeesCache && hidePhase == 0)
                                    StartChase(cc.transform.position);
                                else StartSearch();
                            }
                        }
                    }
                    else
                    {
                        targetSpeed = 0f;
                        if (Time.time >= gCheckUntil)
                        {
                            var spot = gCheckSpot;
                            StartCoroutine(AnimateCabinetDoors(spot, false, 0.5f));
                            spot.witnessed = false;
                            gCheckWitnessed = false;
                            gCheckSpot = null;
                            gLastKnown = spot.exit; gHasLastKnown = true;
                            StartSearch(); // empty: search around it
                        }
                    }
                    break;
                case GhostState.Look:
                    targetSpeed = 0f;
                    gYaw = gLookBaseYaw + Mathf.Sin((Time.time - gLookStart) * 1.6f) * 55f; // v2.97 no entry snap
                    if (Time.time >= gLookUntil)
                    {
                        if (gAfterLook == GhostState.Search) gState = GhostState.Search;
                        else PickPatrolTarget();
                    }
                    break;
            }

            // --- push unlocked doors open, close them behind
            // her (v2.2: as if nobody ever came through) ---
            bool doorWaiting = Time.time < gDoorWaitUntil;
            if (!arrived && gState != GhostState.Look)
            {
                foreach (var dn in gDoorNodes)
                {
                    if (doors == null || dn.idx < 0 || dn.idx >= doors.Length
                        || doors[dn.idx].pivot == null) continue; // v2.51
                    var d = doors[dn.idx];
                    if (d.locked && !d.unlocked) continue;
                    if ((ghostT.position - dn.pos).sqrMagnitude > 2.56f) continue; // v3.00
                    if (d.opened && !d.moving)
                    {
                        if (!gDoorsToClose.Contains(dn.idx))
                            gDoorsToClose.Add(dn.idx);
                        continue;
                    }
                    if (d.opened || d.moving) continue;
                    Vector3 toDoor = dn.pos - ghostT.position; toDoor.y = 0;
                    if (toDoor.sqrMagnitude > 0.01f
                        && Vector3.Dot(ghostT.forward, toDoor.normalized) < 0.2f) continue;
                    doors[dn.idx].opened = true;
                    doors[dn.idx].moving = true;
                    StartCoroutine(SwingDoor(dn.idx, true)); // creak included
                    if (!gDoorsToClose.Contains(dn.idx))
                        gDoorsToClose.Add(dn.idx);
                    gDoorWaitUntil = Time.time + 0.6f; // panel needs a beat
                    doorWaiting = true;
                }
            }
            if (Time.time >= gDoorCloseCheckAt)
            {
                gDoorCloseCheckAt = Time.time + 0.5f;
                for (int i = gDoorsToClose.Count - 1; i >= 0; i--)
                {
                    int idx = gDoorsToClose[i];
                    if (idx < 0 || idx >= doors.Length || !doors[idx].opened)
                    { gDoorsToClose.RemoveAt(i); continue; }
                    Vector3 dp = Vector3.zero; bool found = false;
                    foreach (var dn in gDoorNodes)
                        if (dn.idx == idx) { dp = dn.pos; found = true; break; }
                    if (!found) { gDoorsToClose.RemoveAt(i); continue; }
                    // Close only once she is well past and the
                    // player is not in the doorway.
                    if (!doors[idx].moving
                        && Vector3.Distance(ghostT.position, dp) > 2.7f
                        && Vector3.Distance(p, dp) > 3.2f)
                    {
                        doors[idx].opened = false;
                        doors[idx].moving = true;
                        StartCoroutine(SwingDoor(idx, false));
                        gDoorsToClose.RemoveAt(i);
                    }
                }
            }
            if (doorWaiting) targetSpeed = 0f;

            // --- steering along path ---
            Vector3 wish = Vector3.zero;
            if (!arrived && gState != GhostState.Look)
            {
                Vector3 wp = gPath[gPathIdx];
                Vector3 to = wp - ghostT.position; to.y = 0;
                float reach = gPathIdx == gPath.Count - 1 ? 0.35f : 0.5f;
                if (to.magnitude < reach) { gPrevWaypoint = wp; gPathIdx++; gLastWpDist = 999f; }
                else
                {
                    float wantYaw = Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg;
                    float turnRate = gState == GhostState.Chase ? 180f : 130f; // v1.6
                    gYaw = Mathf.MoveTowardsAngle(gYaw, wantYaw, turnRate * dt);
                    float angErr = Mathf.Abs(Mathf.DeltaAngle(gYaw, wantYaw));
                    if (angErr > 70f) targetSpeed *= 0.25f;
                    // v2.93 walk INTO the waypoint, not along the
                    // still-turning body facing - the old wish
                    // ground her into walls at every corner.
                    wish = to.normalized;
                    if (targetSpeed == 0f) wish = Vector3.zero;
                }
            }
            // Checking a cabinet: stand and face it while doors open.
            if (gState == GhostState.CheckCabinet && gCheckStage >= 1 && gCheckSpot != null)
            {
                Vector3 toCab = gCheckSpot.centre - ghostT.position; toCab.y = 0;
                if (toCab.sqrMagnitude > 0.01f)
                    gYaw = Mathf.MoveTowardsAngle(gYaw,
                        Mathf.Atan2(toCab.x, toCab.z) * Mathf.Rad2Deg, 160f * dt);
                wish = Vector3.zero;
            }
            // Chase with clear sight: steer straight at the player.
            if (gState == GhostState.Chase && sees && seeDist < 8f
                && !InSpawnZone(p) // v2.2 stop at the safe-zone edge
                && !doorWaiting // v2.17 no reaction pause
                && Time.time >= gNoDirectUntil)
            {
                Vector3 to = p - ghostT.position; to.y = 0;
                if (to.sqrMagnitude > 0.01f)
                {
                    float wantYaw = Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg;
                    gYaw = Mathf.MoveTowardsAngle(gYaw, wantYaw, 190f * dt); // v1.6
                    wish = ghostT.forward;
                    targetSpeed = ChaseSpeedNow(distToPlayer, dt); // v2.11
                    float s01 = gStamina / Mathf.Max(1f, Diff.chaseStaminaSeconds);
                    if (s01 < 0.25f) targetSpeed *= Mathf.Lerp(0.78f, 0.92f, s01 / 0.25f);
                }
            }

            // v1.6 stuck recovery movement: walk out (backtrack /
            // sidestep) under CharacterController, never teleport.
            if (Time.time < gRecoverUntil && !doorWaiting)
            {
                wish = gRecoverWish;
                targetSpeed = gRecoverSpeed;
                if (wish.sqrMagnitude > 0.01f)
                    gYaw = Mathf.MoveTowardsAngle(gYaw,
                        Mathf.Atan2(wish.x, wish.z) * Mathf.Rad2Deg, 200f * dt);
            }

            // v2.93 wall slide: probe ahead, deflect along the
            // wall face instead of pressing into it for seconds.
            if (wish.sqrMagnitude > 0.01f && targetSpeed > 0f
                && Physics.Raycast(ghostT.position + Vector3.up * 1.2f,
                    wish, out var wallHit, 0.8f)
                && wallHit.collider != null && !wallHit.collider.isTrigger)
            {
                string hn = wallHit.collider.gameObject.name;
                if (!hn.StartsWith("Door") && hn != "Player"
                    && !hn.StartsWith("Ghost"))
                {
                    Vector3 n = wallHit.normal; n.y = 0f;
                    if (n.sqrMagnitude > 0.01f)
                    {
                        n.Normalize();
                        Vector3 slide = wish - n * Vector3.Dot(wish, n);
                        if (slide.sqrMagnitude < 0.04f)
                            slide = Vector3.Cross(Vector3.up, n)
                                * (Vector3.Dot(Vector3.Cross(Vector3.up, n), wish) >= 0f ? 1f : -1f);
                        wish = slide.normalized;
                    }
                }
            }
            // v2.2 hard guard: never step into the spawn zone.
            if (!InSpawnZone(ghostT.position)
                && InSpawnZone(ghostT.position + wish * 0.9f))
            { wish = Vector3.zero; targetSpeed = 0f; }

            // Speed ramp: acceleration, not instant full speed.
            float accel = targetSpeed > gSpeed ? (gState == GhostState.Chase ? 1.35f : 2.2f) : 3.5f; // v1.6
            gSpeed = Mathf.MoveTowards(gSpeed, targetSpeed, accel * dt);
            ghostT.rotation = Quaternion.Euler(0, gYaw, 0);
            gVy = ghostCc.isGrounded ? -1f : gVy - 18f * dt;
            Vector3 move = wish * gSpeed;
            move.y = gVy;
            ghostCc.Move(move * dt);
            // Feet stay on the floor.
            var gp = ghostT.position;
            float floorY = ghostFloor == 2 ? -3.2f : 0f; // v2.16 audit
            if (gp.y < floorY) { gp.y = floorY; ghostT.position = gp; }

            // v2.11 head lock: while chasing, her head tracks
            // the player (last-known when unseen); released
            // smoothly when the chase ends.
            {
                float wantLock = 0f, wantNod = 0f;
                if (gState == GhostState.Chase)
                {
                    Vector3 lookAt = sees ? p : PredictedLastKnown();
                    Vector3 toL = lookAt - ghostT.position; toL.y = 0f;
                    if (toL.sqrMagnitude > 0.04f)
                    {
                        float bearing = Mathf.Atan2(toL.x, toL.z)
                            * Mathf.Rad2Deg;
                        wantLock = Mathf.Clamp(
                            Mathf.DeltaAngle(gYaw, bearing),
                            -65f, 65f) * Mathf.Deg2Rad;
                    }
                    wantNod = Mathf.Clamp(
                        (1.25f - GhostHeight * 0.88f)
                        / Mathf.Max(1.5f, distToPlayer), -0.12f, 0.18f);
                }
                float lockRate = gState == GhostState.Chase ? 7f : 2.5f;
                gHeadLockYaw = Mathf.MoveTowards(gHeadLockYaw,
                    wantLock, lockRate * dt);
                gHeadLockNod = Mathf.MoveTowards(gHeadLockNod,
                    wantNod, lockRate * dt);
            }
            UpdateGhostBody(dt); // v2.2 living body
            // --- v1.6 stuck recovery, 3 levels, never teleport ---
            // Stuck = barely moved AND no progress toward waypoint.
            // L1 repath (no waypoint skipping through corners),
            // L2 walk back to previous waypoint / nearest node,
            // L3 sidestep to the wall-free side + blacklist the
            // waypoint node 20s + abandon the current target.
            if (Time.time >= gStuckCheckAt)
            {
                float moved = Vector3.Distance(ghostT.position, gStuckPos);
                gStuckPos = ghostT.position;
                gStuckCheckAt = Time.time + 1.0f;
                float wpDist = gPathIdx < gPath.Count
                    ? Vector3.Distance(ghostT.position, gPath[gPathIdx]) : 0f;
                bool progress = moved >= 0.35f || wpDist < gLastWpDist - 0.25f;
                gLastWpDist = wpDist;
                if (progress)
                {
                    gStuckProgress += moved;
                    if (gStuckProgress > 1.5f) { gStuckLevel = 0; gStuckProgress = 0f; }
                }
                bool trying = targetSpeed > 0.5f && !doorWaiting
                    && gState != GhostState.Look
                    && Time.time >= gRecoverUntil;
                if (!progress && moved < 0.22f && trying)
                {
                    gStuckLevel++;
                    gStuckProgress = 0f;
                    Debug.Log("[LaowuTrial] v1.6 ghost stuck level=" + gStuckLevel
                        + " state=" + gState + " at " + ghostT.position);
                    if (gStuckLevel == 1)
                    {
                        gNoDirectUntil = Time.time + 1.5f;
                        if (gState == GhostState.Chase)
                            SetPathTo(sees ? p : PredictedLastKnown()); // v2.17
                        else if (gState == GhostState.CheckCabinet && gCheckSpot != null)
                            SetPathTo(gCheckSpot.checkStand);
                        else SetPathTo(gTargetPos);
                    }
                    else if (gStuckLevel == 2)
                    {
                        int backNode = NearestNode(ghostT.position); // v2.45
                        Vector3 back = gPrevWaypoint.sqrMagnitude > 0.01f
                            ? gPrevWaypoint
                            : backNode >= 0 ? gNodes[backNode]
                            : ghostT.position - ghostT.forward;
                        Vector3 toBack = back - ghostT.position; toBack.y = 0f;
                        if (toBack.magnitude < 0.4f)
                            toBack = -ghostT.forward;
                        gRecoverWish = toBack.normalized;
                        gRecoverSpeed = 1.6f;
                        gRecoverUntil = Time.time + 0.8f;
                        gNoDirectUntil = Time.time + 2f;
                    }
                    else
                    {
                        // Sidestep toward whichever side has no wall.
                        Vector3 side = ghostT.right;
                        bool rightBlocked = WallBetween(
                            ghostT.position + Vector3.up * 1.2f,
                            ghostT.position + side * 0.9f + Vector3.up * 1.2f);
                        bool leftBlocked = WallBetween(
                            ghostT.position + Vector3.up * 1.2f,
                            ghostT.position - side * 0.9f + Vector3.up * 1.2f);
                        gRecoverWish = rightBlocked && !leftBlocked ? -side : side;
                        gRecoverSpeed = 1.6f;
                        gRecoverUntil = Time.time + 0.7f;
                        if (gPathIdx < gPath.Count)
                        {
                            gBlacklistNode = NearestNode(gPath[gPathIdx]);
                            gBlacklistUntil = Time.time + 20f;
                        }
                        gStuckLevel = 0;
                        // Abandon the target she cannot reach.
                        if (gState == GhostState.Chase) StartSearch();
                        else if (gState == GhostState.CheckCabinet && gCheckSpot != null)
                        {
                            gCheckWitnessed = false;
                            gCheckSpot.witnessed = false;
                            gCheckSpot.checkRolled = true;
                            gCheckSpot.checkWill = false;
                            gCheckSpot = null;
                            StartSearch();
                        }
                        else if (gState == GhostState.Search
                            && gSearchQueue.Count > 0 && gSearchNodesLeft > 0)
                        {
                            SetPathTo(gSearchQueue[0]);
                            gSearchQueue.RemoveAt(0);
                            gSearchNodesLeft--;
                        }
                        else GiveUpAndLeave();
                    }
                    gStuckPos = ghostT.position;
                    gStuckCheckAt = Time.time + 1.0f;
                }
            }
            UpdateGhostAudio(); // v1.1 her footsteps, positional+occluded
        }
        // ---------- v2.18 double fear ----------
        // Minimal refactor: the whole ghost AI above stays as-is
        // (fields = the ghost currently being updated). The second
        // identical ghost lives in ghost2Snap; SwapGhosts exchanges
        // every per-ghost field, so both run the exact same code
        // with fully separate state. Outside the wrappers below,
        // fields = ghost 1 -- except during a capture by ghost 2,
        // where fields stay on the catcher so the death close-up /
        // cross-faint routines work unchanged on her.
        bool doubleFear;      // start-flow toggle (persisted)
        bool runDoubleFear;   // this run (saved with progress)
        int activeGhostIdx;   // 0 = fields hold ghost 1, 1 = ghost 2
        class GhostSnap
        {
            public Transform ghostT;
            public Transform ghostModel;
            public CharacterController ghostCc;
            public GhostState gState;
            public GhostState gAfterLook;
            public Mesh gGhostMesh;
            public Transform gMeshT;
            public Vector3[] gBaseVerts;
            public Vector3[] gGhostSpace;
            public List<Vector3> gDeformVerts;
            public List<Vector3> gPath;
            public List<Vector3> gSearchQueue;
            public List<int> gDoorsToClose;
            public HideSpot gCheckSpot;
            public float gYaw;
            public float gSpeed;
            public float gVy;
            public float gAlert;
            public float gReactUntil;
            public float gLookUntil;
            public float gLookBaseYaw;
            public float gLookStart; // v3.20
            public float gRepathAt;
            public float gNoiseAt;
            public float gBreathAt;
            public float gStuckCheckAt;
            public float gDoorWaitUntil;
            public float gNoDirectUntil;
            public float gSearchDeadline;
            public float gBobPhase;
            public float gDeformAt;
            public float gReach;
            public float gTwitchAt;
            public float gTwitchStart;
            public float gLastSeenAt;
            public float gHeadLockYaw;
            public float gHeadLockNod;
            public float gPrevSeenAt;
            public float gChaseSpeedSmooth;
            public float gChaseVarSeed;
            public float gTwitchDir;
            public float gTwitchAmp;
            public float gDoorCloseCheckAt;
            public float gVisionAt;
            public float gVisionLast;
            public float gSeeDistCache;
            public float gFacingCache;
            public float gCheckUntil;
            public float gCheckTimeout;
            public float gCabinetPromptAt;
            public float gPursuitAt;
            public float gStamina;
            public float gExhaustCooldownUntil;
            public float gSearchHardDeadline;
            public float gHallDwell;
            public float gAreaDwell;
            public float gHallIgnoreUntil;
            public float gFaintNoiseAt;
            public float gFaintNoiseScore;
            public float gStuckProgress;
            public float gRecoverUntil;
            public float gRecoverSpeed;
            public float gLastWpDist;
            public float gBlacklistUntil;
            public float ghostFloorTimer;
            public float ghostFollowAt;
            public int ghostFollowWaits; // v3.11
            public float gStepDist;
            public Vector3 gLastKnown;
            public Vector3 gTargetPos;
            public Vector3 gStuckPos;
            public Vector3 gBasisR;
            public Vector3 gBasisU;
            public Vector3 gBasisF;
            public Vector3 gModelBasePos;
            public Vector3 gPlayerVel;
            public Vector3 gPrevSeenPos;
            public Vector3 gSearchAnchor;
            public Vector3 gAreaAnchor;
            public Vector3 gRecoverWish;
            public Vector3 gPrevWaypoint;
            public Vector3 gPrevPos;
            public bool gHasLastKnown;
            public bool gSearchFinalLook;
            public bool gSeesCache;
            public bool gCheckWitnessed;
            public bool gDeathTwitch;
            public bool gLureChase; // v2.93
            public Vector3 gLureTarget; public float gLureUntil; public bool gHasLure; // v3.38
            public bool gPrevInit;
            public int gPathIdx;
            public int gLastPatrolQuadrant;
            public int gCheckStage;
            public int gPursuitStep;
            public int gSearchNodesLeft;
            public int gSearchExtendCount;
            public int gStuckLevel;
            public int gBlacklistNode;
            public int ghostFloor;
            public int gStepIdx;
        }
        GhostSnap ghost2Snap;
        bool Ghost2On => runDoubleFear && ghost2Snap != null
            && ghost2Snap.ghostT != null;
        void SaveGhostTo(GhostSnap s)
        {
            s.ghostT = ghostT;
            s.ghostModel = ghostModel;
            s.ghostCc = ghostCc;
            s.gState = gState;
            s.gAfterLook = gAfterLook;
            s.gGhostMesh = gGhostMesh;
            s.gMeshT = gMeshT;
            s.gBaseVerts = gBaseVerts;
            s.gGhostSpace = gGhostSpace;
            s.gDeformVerts = gDeformVerts;
            s.gPath = gPath;
            s.gSearchQueue = gSearchQueue;
            s.gDoorsToClose = gDoorsToClose;
            s.gCheckSpot = gCheckSpot;
            s.gYaw = gYaw;
            s.gSpeed = gSpeed;
            s.gVy = gVy;
            s.gAlert = gAlert;
            s.gReactUntil = gReactUntil;
            s.gLookUntil = gLookUntil;
            s.gLookBaseYaw = gLookBaseYaw;
            s.gLookStart = gLookStart; // v3.20
            s.gRepathAt = gRepathAt;
            s.gNoiseAt = gNoiseAt;
            s.gBreathAt = gBreathAt;
            s.gStuckCheckAt = gStuckCheckAt;
            s.gDoorWaitUntil = gDoorWaitUntil;
            s.gNoDirectUntil = gNoDirectUntil;
            s.gSearchDeadline = gSearchDeadline;
            s.gBobPhase = gBobPhase;
            s.gDeformAt = gDeformAt;
            s.gReach = gReach;
            s.gTwitchAt = gTwitchAt;
            s.gTwitchStart = gTwitchStart;
            s.gLastSeenAt = gLastSeenAt;
            s.gHeadLockYaw = gHeadLockYaw;
            s.gHeadLockNod = gHeadLockNod;
            s.gPrevSeenAt = gPrevSeenAt;
            s.gChaseSpeedSmooth = gChaseSpeedSmooth;
            s.gChaseVarSeed = gChaseVarSeed;
            s.gTwitchDir = gTwitchDir;
            s.gTwitchAmp = gTwitchAmp;
            s.gDoorCloseCheckAt = gDoorCloseCheckAt;
            s.gVisionAt = gVisionAt;
            s.gVisionLast = gVisionLast;
            s.gSeeDistCache = gSeeDistCache;
            s.gFacingCache = gFacingCache;
            s.gCheckUntil = gCheckUntil;
            s.gCheckTimeout = gCheckTimeout;
            s.gCabinetPromptAt = gCabinetPromptAt;
            s.gPursuitAt = gPursuitAt;
            s.gStamina = gStamina;
            s.gExhaustCooldownUntil = gExhaustCooldownUntil;
            s.gSearchHardDeadline = gSearchHardDeadline;
            s.gHallDwell = gHallDwell;
            s.gAreaDwell = gAreaDwell;
            s.gHallIgnoreUntil = gHallIgnoreUntil;
            s.gFaintNoiseAt = gFaintNoiseAt;
            s.gFaintNoiseScore = gFaintNoiseScore;
            s.gStuckProgress = gStuckProgress;
            s.gRecoverUntil = gRecoverUntil;
            s.gRecoverSpeed = gRecoverSpeed;
            s.gLastWpDist = gLastWpDist;
            s.gBlacklistUntil = gBlacklistUntil;
            s.ghostFloorTimer = ghostFloorTimer;
            s.ghostFollowAt = ghostFollowAt;
            s.ghostFollowWaits = ghostFollowWaits; // v3.11
            s.gStepDist = gStepDist;
            s.gLastKnown = gLastKnown;
            s.gTargetPos = gTargetPos;
            s.gStuckPos = gStuckPos;
            s.gBasisR = gBasisR;
            s.gBasisU = gBasisU;
            s.gBasisF = gBasisF;
            s.gModelBasePos = gModelBasePos;
            s.gPlayerVel = gPlayerVel;
            s.gPrevSeenPos = gPrevSeenPos;
            s.gSearchAnchor = gSearchAnchor;
            s.gAreaAnchor = gAreaAnchor;
            s.gRecoverWish = gRecoverWish;
            s.gPrevWaypoint = gPrevWaypoint;
            s.gPrevPos = gPrevPos;
            s.gHasLastKnown = gHasLastKnown;
            s.gSearchFinalLook = gSearchFinalLook;
            s.gSeesCache = gSeesCache;
            s.gCheckWitnessed = gCheckWitnessed;
            s.gDeathTwitch = gDeathTwitch;
            s.gLureChase = gLureChase;
            s.gLureTarget = gLureTarget; s.gLureUntil = gLureUntil; s.gHasLure = gHasLure;
            s.gPrevInit = gPrevInit;
            s.gPathIdx = gPathIdx;
            s.gLastPatrolQuadrant = gLastPatrolQuadrant;
            s.gCheckStage = gCheckStage;
            s.gPursuitStep = gPursuitStep;
            s.gSearchNodesLeft = gSearchNodesLeft;
            s.gSearchExtendCount = gSearchExtendCount;
            s.gStuckLevel = gStuckLevel;
            s.gBlacklistNode = gBlacklistNode;
            s.ghostFloor = ghostFloor;
            s.gStepIdx = gStepIdx;
        }
        void LoadGhostFrom(GhostSnap s)
        {
            ghostT = s.ghostT;
            ghostModel = s.ghostModel;
            ghostCc = s.ghostCc;
            gState = s.gState;
            gAfterLook = s.gAfterLook;
            gGhostMesh = s.gGhostMesh;
            gMeshT = s.gMeshT;
            gBaseVerts = s.gBaseVerts;
            gGhostSpace = s.gGhostSpace;
            gDeformVerts = s.gDeformVerts;
            gPath = s.gPath;
            gSearchQueue = s.gSearchQueue;
            gDoorsToClose = s.gDoorsToClose;
            gCheckSpot = s.gCheckSpot;
            gYaw = s.gYaw;
            gSpeed = s.gSpeed;
            gVy = s.gVy;
            gAlert = s.gAlert;
            gReactUntil = s.gReactUntil;
            gLookUntil = s.gLookUntil;
            gLookBaseYaw = s.gLookBaseYaw;
            gLookStart = s.gLookStart; // v3.20
            gRepathAt = s.gRepathAt;
            gNoiseAt = s.gNoiseAt;
            gBreathAt = s.gBreathAt;
            gStuckCheckAt = s.gStuckCheckAt;
            gDoorWaitUntil = s.gDoorWaitUntil;
            gNoDirectUntil = s.gNoDirectUntil;
            gSearchDeadline = s.gSearchDeadline;
            gBobPhase = s.gBobPhase;
            gDeformAt = s.gDeformAt;
            gReach = s.gReach;
            gTwitchAt = s.gTwitchAt;
            gTwitchStart = s.gTwitchStart;
            gLastSeenAt = s.gLastSeenAt;
            gHeadLockYaw = s.gHeadLockYaw;
            gHeadLockNod = s.gHeadLockNod;
            gPrevSeenAt = s.gPrevSeenAt;
            gChaseSpeedSmooth = s.gChaseSpeedSmooth;
            gChaseVarSeed = s.gChaseVarSeed;
            gTwitchDir = s.gTwitchDir;
            gTwitchAmp = s.gTwitchAmp;
            gDoorCloseCheckAt = s.gDoorCloseCheckAt;
            gVisionAt = s.gVisionAt;
            gVisionLast = s.gVisionLast;
            gSeeDistCache = s.gSeeDistCache;
            gFacingCache = s.gFacingCache;
            gCheckUntil = s.gCheckUntil;
            gCheckTimeout = s.gCheckTimeout;
            gCabinetPromptAt = s.gCabinetPromptAt;
            gPursuitAt = s.gPursuitAt;
            gStamina = s.gStamina;
            gExhaustCooldownUntil = s.gExhaustCooldownUntil;
            gSearchHardDeadline = s.gSearchHardDeadline;
            gHallDwell = s.gHallDwell;
            gAreaDwell = s.gAreaDwell;
            gHallIgnoreUntil = s.gHallIgnoreUntil;
            gFaintNoiseAt = s.gFaintNoiseAt;
            gFaintNoiseScore = s.gFaintNoiseScore;
            gStuckProgress = s.gStuckProgress;
            gRecoverUntil = s.gRecoverUntil;
            gRecoverSpeed = s.gRecoverSpeed;
            gLastWpDist = s.gLastWpDist;
            gBlacklistUntil = s.gBlacklistUntil;
            ghostFloorTimer = s.ghostFloorTimer;
            ghostFollowAt = s.ghostFollowAt;
            ghostFollowWaits = s.ghostFollowWaits; // v3.11
            gStepDist = s.gStepDist;
            gLastKnown = s.gLastKnown;
            gTargetPos = s.gTargetPos;
            gStuckPos = s.gStuckPos;
            gBasisR = s.gBasisR;
            gBasisU = s.gBasisU;
            gBasisF = s.gBasisF;
            gModelBasePos = s.gModelBasePos;
            gPlayerVel = s.gPlayerVel;
            gPrevSeenPos = s.gPrevSeenPos;
            gSearchAnchor = s.gSearchAnchor;
            gAreaAnchor = s.gAreaAnchor;
            gRecoverWish = s.gRecoverWish;
            gPrevWaypoint = s.gPrevWaypoint;
            gPrevPos = s.gPrevPos;
            gHasLastKnown = s.gHasLastKnown;
            gSearchFinalLook = s.gSearchFinalLook;
            gSeesCache = s.gSeesCache;
            gCheckWitnessed = s.gCheckWitnessed;
            gDeathTwitch = s.gDeathTwitch;
            gLureChase = s.gLureChase;
            gLureTarget = s.gLureTarget; gLureUntil = s.gLureUntil; gHasLure = s.gHasLure;
            gPrevInit = s.gPrevInit;
            gPathIdx = s.gPathIdx;
            gLastPatrolQuadrant = s.gLastPatrolQuadrant;
            gCheckStage = s.gCheckStage;
            gPursuitStep = s.gPursuitStep;
            gSearchNodesLeft = s.gSearchNodesLeft;
            gSearchExtendCount = s.gSearchExtendCount;
            gStuckLevel = s.gStuckLevel;
            gBlacklistNode = s.gBlacklistNode;
            ghostFloor = s.ghostFloor;
            gStepIdx = s.gStepIdx;
        }
        GhostSnap swapSnap; // v2.56 ping-pong, zero alloc per swap
        void SwapGhosts()
        {
            if (ghost2Snap == null) return;
            if (swapSnap == null) swapSnap = new GhostSnap();
            var cur = swapSnap;
            SaveGhostTo(cur);
            var old = ghost2Snap;
            LoadGhostFrom(old);
            ghost2Snap = cur;
            swapSnap = old;
            activeGhostIdx = 1 - activeGhostIdx;
        }
        bool AnyGhostChase() => gState == GhostState.Chase
            || (Ghost2On && ghost2Snap.gState == GhostState.Chase);
        float MaxGhostAlert() => Ghost2On
            ? Mathf.Max(gAlert, ghost2Snap.gAlert) : gAlert;
        float NearestGhostDist(Vector3 p)
        {
            float d = ghostT != null
                ? Vector3.Distance(ghostT.position, p) : 999f;
            if (Ghost2On && ghost2Snap.ghostT != null) // v2.51
                d = Mathf.Min(d,
                    Vector3.Distance(ghost2Snap.ghostT.position, p));
            return d;
        }
        bool AnyGhostNear(Vector3 p, float r) => NearestGhostDist(p) < r;
        // v2.18 B2 patrol point away from the twin (whole B2,
        // just not the same corner she is in).
        Vector3 PickB2PatrolPoint()
        {
            if (B2PatrolPts == null || B2PatrolPts.Length == 0)
                return ghostT != null ? ghostT.position : Vector3.zero; // v2.51
            Vector3 best = B2PatrolPts[Random.Range(0, B2PatrolPts.Length)];
            float bestScore = -1f;
            for (int i = 0; i < 10; i++)
            {
                Vector3 cand = B2PatrolPts[Random.Range(0, B2PatrolPts.Length)];
                float score = Random.Range(0f, 6f)
                    + Vector3.Distance(cand, ghostT.position) * 0.3f;
                if (Ghost2On && ghost2Snap.ghostFloor == 2
                    && ghost2Snap.ghostT != null) // v2.51
                {
                    score += Vector3.Distance(cand,
                        ghost2Snap.ghostT.position) * 1.2f;
                    if (Vector3.Distance(cand, ghost2Snap.gTargetPos) < 6f)
                        score -= 20f;
                }
                if (score > bestScore) { bestScore = score; best = cand; }
            }
            return best;
        }
        // Clone her whole object (same CC0 model), give the clone
        // its own deform mesh/materials via InitGhostBody, spawn
        // her at a different doorway, patrol the whole map.
        void EnsureSecondGhost()
        {
            // v2.57: a dead twin (destroyed clone) must not block
            // rebuilding forever; only rebuild while fields hold
            // ghost 1, never mid-capture swap.
            if (ghost2Snap != null && ghost2Snap.ghostT == null
                && activeGhostIdx == 0 && !captureBusy)
                ghost2Snap = null;
            if (ghost2Snap != null || ghostT == null) return;
            var clone = Instantiate(ghostT.gameObject);
            clone.name = "Ghost2";
            ghost2Snap = new GhostSnap();
            SwapGhosts(); // fields = blank, snap = ghost 1
            ghostT = clone.transform;
            ghostCc = clone.GetComponent<CharacterController>();
            ghostModel = ghostT.Find("GhostModel");
            gState = GhostState.Patrol; gAfterLook = GhostState.Patrol;
            gPath = new List<Vector3>();
            gSearchQueue = new List<Vector3>();
            gDoorsToClose = new List<int>();
            gStamina = Diff.chaseStaminaSeconds;
            gLastSeenAt = -99f; gPrevSeenAt = -99f;
            gTwitchStart = -10f; gTwitchDir = -1f; gTwitchAmp = 0.6f;
            gSeeDistCache = 999f; gLastWpDist = 999f;
            gBlacklistNode = -1; gCabinetPromptAt = -99f;
            ghostFloor = 1;
            ghostFloorTimer = 65f; // floor changes out of phase
            ghostFollowAt = -1f;
            gVisionAt = Time.time + 0.05f; // vision ticks out of phase
            // v2.18.2: clone inherited ghost 1's mutated model
            // (180 rotation, scaled, inflated-bounds deform
            // mesh). Reset to pristine so her InitGhostBody
            // runs the exact same path as ghost 1: same facing,
            // same 2.05m. No double transform either way.
            if (ghostModel != null && ghostPristineMesh != null)
            {
                ghostModel.localScale = ghostPristineScale;
                ghostModel.localPosition = ghostPristinePos;
                ghostModel.localRotation = ghostPristineRot;
                var cmf = ghostModel.GetComponentInChildren<MeshFilter>(true);
                if (cmf != null) cmf.sharedMesh = ghostPristineMesh;
                Physics.SyncTransforms();
            }
            InitGhostBody();
            if (ghostCc != null && ghost2Snap.ghostCc != null)
                Physics.IgnoreCollision(ghostCc, ghost2Snap.ghostCc);
            gAreaAnchor = ghostT.position;
            PlaceGhostAtSpawn();
            for (int i = 0; i < 8 && ghost2Snap.ghostT != null
                && Vector3.Distance(ghostT.position,
                    ghost2Snap.ghostT.position) < 14f; i++)
                PlaceGhostAtSpawn(); // separate doorways
            // Prefer a different quadrant than ghost 1's target:
            // separate routes, same whole map (no half split).
            Vector3 t1 = ghost2Snap.gTargetPos;
            gLastPatrolQuadrant = (t1.x < 0f ? 0 : 1) + (t1.z < 0f ? 0 : 2);
            gBreathAt = Time.time + 6f;
            PickPatrolTarget();
            SwapGhosts(); // back to ghost 1 in fields
            clone.SetActive(runDoubleFear);
            Debug.Log("[LaowuTrial] v2.18 ghost2 ready at "
                + clone.transform.position + " on=" + runDoubleFear);
        }
        void SetRunDoubleFear(bool on)
        {
            runDoubleFear = on;
            if (on) EnsureSecondGhost();
            if (ghost2Snap != null && ghost2Snap.ghostT != null)
                ghost2Snap.ghostT.gameObject.SetActive(on);
            Debug.Log("[LaowuTrial] v2.18 doubleFear=" + on);
        }
        // Both ghosts, same code path, one after the other.
        float dualRetryAt;
        void UpdateGhosts(Vector3 p, float planar, bool sprint)
        {
            if (runDoubleFear && !Ghost2On && !captureBusy
                && activeGhostIdx == 0 && Time.time >= dualRetryAt)
            { dualRetryAt = Time.time + 2f; EnsureSecondGhost(); } // v2.57
            if (lookBack) { UpdateLookBack(p); return; } // v2.95
            UpdateGhost(p, planar, sprint);
            if (!Ghost2On || captureBusy) return;
            SwapGhosts();
            UpdateGhost(p, planar, sprint);
            // Caught by ghost 2: stay swapped, fields = catcher,
            // death/cross routines own her; Reset restores ghost 1.
            if (!captureBusy) SwapGhosts();
            // v3.40 facing unify: whichever twin the fields
            // hold, BOTH models keep GhostModelYaw
            // every frame (pitch/roll from the body update).
            ForceGhostFacing(ghostModel); ghostT.rotation=Quaternion.Euler(0,gYaw,0); // v2.30 root sync
            if (Ghost2On) { ForceGhostFacing(ghost2Snap.ghostModel); ghost2Snap.ghostT.rotation=Quaternion.Euler(0,ghost2Snap.gYaw,0); }
        }
        static void ForceGhostFacing(Transform model)
        {
            if (model == null) return;
            Vector3 e = model.localRotation.eulerAngles;
            model.localRotation = Quaternion.Euler(e.x, GhostModelYaw, e.z);
        }
    }
}
