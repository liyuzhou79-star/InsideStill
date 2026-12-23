using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace LaowuTrial
{
    // v2.17 REAL stair to B2 (no fade, no teleport).
    // Root cause of the old fake: B2 was built offset at world
    // x+115, ~180m from the B1 stair arch, so the only way
    // "down" was a fade teleport and the white stair model sat
    // clipped into the corridor west wall as decoration.
    // Now, at InitB2 (runtime, scene untouched):
    //  * The whole B2 area is translated under the B1 entrance
    //    corridor and raised 1.0m: B2 floor y=-3.2 (was -4.2),
    //    ceiling underside clamped to -0.4 so it never pokes
    //    through the B1 floor (underside -0.2).
    //  * A slot is cut in the corridor floor along the west
    //    wall (merged floor mesh triangles removed + source
    //    floor colliders replaced by slab-minus-slot boxes).
    //    East 1.3m of the corridor stays a through-route,
    //    guarded by a railing along the slot edge.
    //  * 18 stone steps descend south inside the slot:
    //    total drop 3.2m, riser 3.2/18 = 0.1778m, tread 0.28m,
    //    run 5.04m, width 1.4m, every step a solid box with
    //    its own collider, textured with the existing CC0
    //    medieval-blocks stone material already in the scene.
    //    cc.stepOffset 0.25 > riser, slope 32.5deg < limit.
    //  * Bottom landing (y=-3.2) turns west through a 1.4m wide,
    //    2.3m high doorway cut into the B2 hall east wall.
    //    Headroom: flight open to the corridor ceiling, landing
    //    open to the slot, passage/door 2.3m.
    //  * playerFloor is derived from height (y < -1.6 = B2),
    //    so map/radio/ghost logic follows the physical walk.
    // B2 still holds 1 of the 8 books and the crowbar
    // (Poly Haven crowbar_01 CC0). Exit door boards unchanged.
    public partial class Game
    {
        int playerFloor = 1, ghostFloor = 1;
        bool hasCrowbar, crowbarTaken, b2PaperTaken, stairBusy; // stairBusy: always false now, kept for Corridor crosshair check
        int boardsLeft = 2;
        GameObject b2Entrance, b2Exit, b2Paper, crowbarGo;
        CrateState crowbarCrate;
        List<GameObject> crowbarSpots; // v3.18
        GameObject[] exitBoards;
        float ghostFloorTimer = 45f, pryCooldownUntil, ghostFollowAt = -1f;
        int ghostFollowWaits; // v3.11
        readonly List<float[]> b2ZoneRects = new List<float[]>();
        readonly List<bool> b2ZoneIsRoom = new List<bool>();
        bool[] b2Visited;
        bool b2MapBuilt;

        // --- v2.17 stair / relocated-B2 geometry (world coords) ---
        const float B2FloorY = -3.2f;
        float b2DeltaX, b2DeltaZ;          // B2 translation applied at Init
        Vector3 stairTopPos;               // B1 floor, north of the slot
        Vector3 stairBottomPos;            // B2 landing, west-turn point
        Vector3 b2HallCentre;
        Vector3[] stairWaypoints;          // top -> landing -> hall (ghost)
        Vector3[] B2PatrolPts;
        bool IsInB2(Vector3 p) => p.y < -1.6f;

        Material stoneMat, b2FloorMat;
        readonly Dictionary<string, Material> tiledMats =
            new Dictionary<string, Material>();

        Material TiledMat(Material baseMat, float sx, float sy)
        {
            if (baseMat == null) return null;
            string key = baseMat.name + "_" + Mathf.Round(sx * 2f)
                + "_" + Mathf.Round(sy * 2f);
            if (tiledMats.TryGetValue(key, out var m)) return m;
            m = new Material(baseMat);
            m.SetTextureScale("_BaseMap", new Vector2(sx, sy));
            m.SetTextureScale("_BumpMap", new Vector2(sx, sy));
            tiledMats[key] = m;
            return m;
        }

        GameObject StairBox(string name, Vector3 centre, Vector3 size,
            Material mat, Transform parent)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.position = centre;
            go.transform.localScale = size;
            var mr = go.GetComponent<MeshRenderer>();
            if (mat != null) mr.sharedMaterial = mat;
            mr.shadowCastingMode =
                UnityEngine.Rendering.ShadowCastingMode.Off;
            return go; // primitive BoxCollider stays: real collider
        }

        void InitB2()
        {
            b2Entrance = GameObject.Find("B2Entrance");
            b2Exit = GameObject.Find("B2Exit");
            b2Paper = GameObject.Find("B2Paper");
            exitBoards = new[]
            {
                GameObject.Find("ExitBoard0"),
                GameObject.Find("ExitBoard1"),
            };
            if (b2Entrance == null)
            {
                Debug.LogError("[LaowuTrial] v2.17 B2Entrance missing");
                return;
            }
            float ex = b2Entrance.transform.position.x;
            float ez = b2Entrance.transform.position.z;

            // Slot / flight geometry (see header). Descends south.
            float slotX1 = ex - 1.35f, slotX2 = ex + 0.05f; // width 1.4
            float slotCx = (slotX1 + slotX2) / 2f;          // ex-0.65
            float topZ = ez + 1.4f;                          // north edge
            const int steps = 18;
            const float tread = 0.28f;
            float riser = 3.2f / steps;                      // 0.1778
            float botZ = topZ - steps * tread;               // ez-3.64
            float doorZ = botZ - 0.6f;                       // landing centre
            float landZ1 = doorZ - 0.7f, landZ2 = botZ; // flush step18 face
            float hallEastX = ex - 3.05f;                    // B2 hall east wall
            // B2 translation: hall east wall (was x=155) -> hallEastX,
            // hall centre z (was 4) -> doorZ, floor -4.2 -> -3.2.
            b2DeltaX = hallEastX - 155f;
            b2DeltaZ = doorZ - 4f;
            var delta = new Vector3(b2DeltaX, 1.0f, b2DeltaZ);
            stairTopPos = new Vector3(slotCx, 0.02f, topZ + 0.8f);
            stairBottomPos = new Vector3(slotCx, B2FloorY + 0.02f, doorZ);
            b2HallCentre = new Vector3(150f + b2DeltaX,
                B2FloorY + 0.02f, 4f + b2DeltaZ);

            // Materials from existing scene surfaces (CC0 stone /
            // concrete already used by B2 walls and floors).
            foreach (var go in allObjects)
            {
                if (stoneMat == null && go.name == "B2Wall")
                {
                    var r = go.GetComponent<Renderer>();
                    if (r != null) stoneMat = r.sharedMaterial;
                }
                if (b2FloorMat == null && go.name == "B2Floor")
                {
                    var r = go.GetComponent<Renderer>();
                    if (r != null) b2FloorMat = r.sharedMaterial;
                }
            }

            // --- Relocate every B2-area root (was x>130) ---
            // Crate_B2 body parts are static-batched (Crate_ prefix
            // in OptimizeSceneGeometry): moving the root would move
            // its collider but not the batched visual. Clone it
            // (clone is not in the static batch), hide the original,
            // rewire the crate state. Lid/latch already live under
            // the separate Crate_B2LidPivot, which moves by delta.
            var crateOld = GameObject.Find("Crate_B2");
            GameObject crateClone = null;
            if (crateOld != null)
            {
                crateClone = Instantiate(crateOld);
                crateClone.name = "Crate_B2";
                crateClone.transform.SetParent(crateOld.transform.parent, false);
                crateClone.transform.position = crateOld.transform.position;
                crateClone.transform.rotation = crateOld.transform.rotation;
                crateClone.transform.localScale = crateOld.transform.localScale;
                crateOld.name = "Crate_B2_OldStatic";
                crateOld.SetActive(false);
                foreach (var c in crates)
                    if (c.name == "Crate_B2")
                    {
                        c.root = crateClone.transform;
                        c.col = crateClone.GetComponent<Collider>();
                        // v2.99 pivot is a crate child now; rewire
                        // to the clone's pivot, not the hidden old.
                        foreach (var tr in crateClone.GetComponentsInChildren<Transform>(true))
                            if (tr.name.Contains("LidPivot")) c.pivot = tr;
                        c.axis = crateClone.transform.TransformDirection(Vector3.right);
                    }
            }
            int moved = 0;
            foreach (var go in allObjects)
            {
                if (go == null || go == crateOld) continue;
                var par = go.transform.parent;
                bool isRoot = par == null || par.name == "World";
                if (!isRoot) continue;
                if (go.transform.position.x <= 130f) continue;
                go.transform.position += delta;
                moved++;
            }
            if (crateClone != null) crateClone.transform.position += delta;
            if (books != null && books.Length > 7 && books[7] != null
                && books[7].transform.position.x > 130f)
                books[7].transform.position += delta;
            // TrashCan_B2 home was captured by InitNoise pre-move.
            foreach (var t in trashCans)
                if (t.homePos.x > 130f) t.homePos += delta;

            // Clamp B2 ceilings/walls below the B1 floor underside.
            foreach (var go in allObjects)
            {
                if (go == null) continue;
                if (go.name == "B2Ceil")
                {
                    var p = go.transform.position; p.y = -0.3f;
                    go.transform.position = p; // underside -0.4, top -0.2
                }
                else if (go.name == "B2Wall" || go.name == "B2Lintel")
                {
                    float top = go.transform.position.y
                        + go.transform.localScale.y / 2f;
                    if (top > -0.2f)
                    {
                        float bottom = go.transform.position.y
                            - go.transform.localScale.y / 2f;
                        float h = -0.2f - bottom;
                        var s = go.transform.localScale; s.y = h;
                        go.transform.localScale = s;
                        var p = go.transform.position;
                        p.y = bottom + h / 2f;
                        go.transform.position = p;
                    }
                }
            }
            // Old decorative stair models + arch: gone (they were
            // the white stair clipped into the wall).
            foreach (var n in new[] { "B2Stairs", "B2StairsUp",
                "B2ArchL", "B2ArchR", "B2ArchTop" })
            {
                var go = GameObject.Find(n);
                if (go != null) go.SetActive(false);
            }
            if (b2Exit != null) b2Exit.transform.position = stairBottomPos;

            var root = new GameObject("B2Stairwell").transform;
            var world = GameObject.Find("World");
            if (world != null) root.SetParent(world.transform, false);
            var stepMat = TiledMat(stoneMat, 1.2f, 0.6f);
            var wallMatLong = TiledMat(stoneMat, 3f, 2f);
            var floorMatT = TiledMat(b2FloorMat, 1.5f, 1.5f);

            // --- Cut the floor slot (visual mesh + colliders) ---
            CutFloorSlot(slotX1, slotX2, landZ1, topZ, floorMatT, root);

            // --- 18 solid steps, each with its own collider ---
            for (int i = 1; i <= steps; i++)
            {
                float topY = -i * riser;
                float cz = topZ - (i - 0.5f) * tread;
                float h = topY - (B2FloorY - 0.2f); // solid to below floor
                StairBox("B2Step_" + i,
                    new Vector3(slotCx, topY - h / 2f, cz),
                    new Vector3(1.4f, h, tread), stepMat, root);
            }
            // Landing + west passage floor (top flush -3.2).
            StairBox("B2Landing",
                new Vector3((hallEastX + slotX2) / 2f, B2FloorY - 0.1f,
                    (landZ1 + landZ2) / 2f),
                new Vector3(slotX2 - hallEastX, 0.2f, landZ2 - landZ1),
                floorMatT, root);
            // Passage ceiling: underside -0.9 => 2.3m headroom.
            StairBox("B2PassageCeil",
                new Vector3((hallEastX + slotX1) / 2f, -0.8f, doorZ),
                new Vector3(slotX1 - hallEastX, 0.2f, 1.4f),
                wallMatLong, root);
            // Stairwell enclosure below B1 floor level, inner faces
            // flush with the slot edges (no clipping, no void).
            // West wall along the flight (gap at landing = passage).
            StairBox("B2StairWestWall",
                new Vector3(slotX1 - 0.1f, -1.7f,
                    (doorZ + 0.7f + topZ) / 2f),
                new Vector3(0.2f, 3.4f, topZ - doorZ - 0.7f),
                wallMatLong, root);
            // East wall under the east channel, whole slot length.
            StairBox("B2StairEastWall",
                new Vector3(slotX2 + 0.1f, -1.7f, (landZ1 + topZ) / 2f),
                new Vector3(0.2f, 3.4f, topZ - landZ1), wallMatLong, root);
            // South wall of landing/passage.
            StairBox("B2StairSouthWall",
                new Vector3((hallEastX + slotX2) / 2f, -1.7f, landZ1 - 0.1f),
                new Vector3(slotX2 - hallEastX + 0.2f, 3.4f, 0.2f),
                wallMatLong, root);
            // North wall of the west passage (above the door lintel
            // line the passage ceiling already closes the top).
            StairBox("B2PassageNorthWall",
                new Vector3((hallEastX + slotX1) / 2f, -2.05f, doorZ + 0.8f),
                new Vector3(slotX1 - hallEastX, 2.3f, 0.2f),
                wallMatLong, root);

            // --- Doorway in the B2 hall east wall ---
            // Original WallV(155, 0.5, 7.5): centre was (155,-2.5,4).
            foreach (var go in allObjects)
            {
                if (go == null || go.name != "B2Wall") continue;
                var p = go.transform.position;
                if (Mathf.Abs(p.x - hallEastX) < 0.05f
                    && Mathf.Abs(p.z - doorZ) < 0.05f
                    && go.transform.localScale.z > 6f)
                    go.SetActive(false); // replaced below
            }
            float hallZ1 = doorZ - 3.5f, hallZ2 = doorZ + 3.5f;
            // Two jamb segments + lintel; door 1.4 wide, 2.3 high.
            StairBox("B2HallDoorWallS",
                new Vector3(hallEastX, -1.7f, (hallZ1 + doorZ - 0.7f) / 2f),
                new Vector3(0.2f, 3.0f, (doorZ - 0.7f) - hallZ1),
                wallMatLong, root);
            StairBox("B2HallDoorWallN",
                new Vector3(hallEastX, -1.7f, (doorZ + 0.7f + hallZ2) / 2f),
                new Vector3(0.2f, 3.0f, hallZ2 - (doorZ + 0.7f)),
                wallMatLong, root);
            StairBox("B2HallDoorLintel",
                new Vector3(hallEastX, -0.55f, doorZ),
                new Vector3(0.2f, 0.7f, 1.4f), wallMatLong, root);

            // --- Railing along the slot east edge (floor level) ---
            // Inner face flush with slot edge; east channel keeps
            // ~1.19m clear. North end open = stair entry.
            float railX = slotX2 + 0.03f;
            StairBox("B2RailTop",
                new Vector3(railX, 0.92f, (landZ1 + topZ) / 2f),
                new Vector3(0.06f, 0.07f, topZ - landZ1), stepMat, root);
            StairBox("B2RailMid",
                new Vector3(railX, 0.5f, (landZ1 + topZ) / 2f),
                new Vector3(0.05f, 0.05f, topZ - landZ1), stepMat, root);
            for (float z = landZ1 + 0.1f; z <= topZ - 0.05f; z += 0.95f)
                StairBox("B2RailPost",
                    new Vector3(railX, 0.46f, z),
                    new Vector3(0.06f, 0.92f, 0.06f), stepMat, root);

            // B2 blood trail decals were merged into a B1-wide mesh
            // at the old offset; rebuild the 6 north-room splats
            // with the same material at the relocated spot.
            Material bloodMat = null;
            foreach (var go in allObjects)
                if (go != null && go.name.Contains("Blood_splat_3"))
                {
                    var r = go.GetComponent<Renderer>();
                    if (r != null) bloodMat = r.sharedMaterial;
                }
            if (bloodMat != null)
                for (int i = 0; i < 6; i++)
                {
                    var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                    q.name = "B2BloodTrail";
                    q.transform.SetParent(root, false);
                    q.transform.position = new Vector3(
                        150f + b2DeltaX, B2FloorY + 0.012f,
                        21.5f + i * 0.8f + b2DeltaZ);
                    q.transform.rotation =
                        Quaternion.Euler(90f, 0f, i * 23f);
                    q.transform.localScale = new Vector3(0.7f, 1.0f, 1f);
                    q.GetComponent<MeshRenderer>().sharedMaterial = bloodMat;
                    Destroy(q.GetComponent<Collider>());
                }

            // Patrol points / waypoints in relocated coords.
            B2PatrolPts = new[]
            {
                new Vector3(150f + b2DeltaX, B2FloorY + 0.02f, 4f + b2DeltaZ),
                new Vector3(142.8f + b2DeltaX, B2FloorY + 0.02f, 16f + b2DeltaZ),
                new Vector3(156.2f + b2DeltaX, B2FloorY + 0.02f, 16f + b2DeltaZ),
                new Vector3(150f + b2DeltaX, B2FloorY + 0.02f, 24f + b2DeltaZ),
            };
            stairWaypoints = new[]
            {
                stairTopPos,
                new Vector3(slotCx, -6 * riser + 0.02f, topZ - 6 * tread),
                new Vector3(slotCx, -12 * riser + 0.02f, topZ - 12 * tread),
                stairBottomPos,
                b2HallCentre,
            };
            if (cc != null)
            {
                if (cc.stepOffset < 0.22f) cc.stepOffset = 0.25f;
                if (cc.slopeLimit < 40f) cc.slopeLimit = 45f;
            }

            // Crowbar: random among crate / leaning-wall spots.
            crowbarSpots = new List<GameObject>(); // v3.18
            foreach (var go in allObjects)
                if (go.name.StartsWith("CrowbarSpot_")) crowbarSpots.Add(go);
            RepickCrowbar(); // v3.18 preset rotation
            // B2 map zones in map-space (see UpdateB2 transform).
            void Z(float x1, float y1, float x2, float y2, bool room)
            {
                b2ZoneRects.Add(new[] { x1, y1, x2, y2 });
                b2ZoneIsRoom.Add(room);
            }
            Z(30, 28, 40, 35, true);          // landing hall
            Z(33.65f, 15, 36.35f, 28, false); // corridor
            Z(22, 16, 33.65f, 23, true);      // wine cellar
            Z(36.35f, 16, 46, 23, true);      // storage
            Z(30, 8, 40, 15, true);           // north room
            b2Visited = new bool[b2ZoneRects.Count];
            if (b2Visited.Length > 0) b2Visited[0] = true; // v2.47
            b2MapBuilt = true;

            // Ground every B2 prop flush by renderer bounds
            // (bags were stacked +0.2 in the air; see Corridor.cs).
            Physics.SyncTransforms();
            int grounded = 0;
            foreach (var go in allObjects)
            {
                if (go == null) continue;
                string n = go.name;
                if (n.StartsWith("B2Bag_") || n.StartsWith("B2Barrel")
                    || n == "B2Table" || n == "B2Shelf"
                    || n == "TrashCan_B2" || n == "B2Paper"
                    || n == "CrowbarSpot_Wine"
                    || n == "CrowbarSpot_Storage")
                    if (GroundProp(go, n.StartsWith("B2Bag_"))) grounded++;
            }
            Debug.Log("[LaowuTrial] v2.17 real stair: 18 steps riser="
                + riser.ToString("F4") + " tread=0.28 run=5.04 width=1.4"
                + " drop=3.2 slotX=[" + slotX1 + "," + slotX2 + "]"
                + " topZ=" + topZ + " landing=" + stairBottomPos
                + " B2 moved=" + moved + " delta=" + delta
                + " grounded=" + grounded
                + " crowbarSpots=" + crowbarSpots.Count);
        }

        // Cut the stair slot out of the B1 corridor floor: merged
        // floor/blood mesh triangles intersecting the slot are
        // removed (cloned mesh, scene asset untouched) and every
        // source Floor collider touching the slot is replaced by
        // boxes covering slab-minus-slot, top flush at y=0.
        void CutFloorSlot(float sx1, float sx2, float sz1, float sz2,
            Material floorMat, Transform parent)
        {
            int slabs = 0, pieces = 0;
            foreach (var go in allObjects)
            {
                if (go == null || go.name != "Floor") continue;
                var col = go.GetComponent<BoxCollider>();
                if (col == null || !col.enabled) continue;
                var b = col.bounds;
                if (Mathf.Abs(b.max.y) > 0.05f) continue;
                float ox = Mathf.Min(b.max.x, sx2) - Mathf.Max(b.min.x, sx1);
                float oz = Mathf.Min(b.max.z, sz2) - Mathf.Max(b.min.z, sz1);
                if (ox <= 0.01f || oz <= 0.01f) continue;
                col.enabled = false;
                slabs++;
                // Rect subtraction: west / east strips full depth,
                // middle strip south / north of the slot.
                void Piece(float x1, float x2, float z1, float z2)
                {
                    if (x2 - x1 < 0.02f || z2 - z1 < 0.02f) return;
                    StairBox("B2SlotFloor",
                        new Vector3((x1 + x2) / 2f, -0.1f, (z1 + z2) / 2f),
                        new Vector3(x2 - x1, 0.2f, z2 - z1),
                        floorMat, parent);
                    pieces++;
                }
                Piece(b.min.x, Mathf.Min(b.max.x, sx1), b.min.z, b.max.z);
                Piece(Mathf.Max(b.min.x, sx2), b.max.x, b.min.z, b.max.z);
                float mx1 = Mathf.Max(b.min.x, sx1), mx2 = Mathf.Min(b.max.x, sx2);
                Piece(mx1, mx2, b.min.z, Mathf.Min(b.max.z, sz1));
                Piece(mx1, mx2, Mathf.Max(b.min.z, sz2), b.max.z);
            }
            int trisCut = 0;
            foreach (var go in allObjects)
            {
                if (go == null || !go.name.StartsWith("Merged")) continue;
                if (!go.name.Contains("_Floor_")
                    && !go.name.Contains("Blood")) continue;
                var mf = go.GetComponent<MeshFilter>();
                if (mf == null || mf.sharedMesh == null) continue;
                var mesh = mf.sharedMesh;
                var mb = mesh.bounds; // merged roots sit at origin
                if (mb.max.x < sx1 || mb.min.x > sx2
                    || mb.max.z < sz1 || mb.min.z > sz2) continue;
                var verts = mesh.vertices;
                var keep = new List<int>();
                for (int s = 0; s < mesh.subMeshCount; s++)
                {
                    var tris = mesh.GetTriangles(s);
                    for (int i = 0; i + 2 < tris.Length; i += 3)
                    {
                        Vector3 a = verts[tris[i]], c = verts[tris[i + 1]],
                            d = verts[tris[i + 2]];
                        float tx1 = Mathf.Min(a.x, Mathf.Min(c.x, d.x));
                        float tx2 = Mathf.Max(a.x, Mathf.Max(c.x, d.x));
                        float tz1 = Mathf.Min(a.z, Mathf.Min(c.z, d.z));
                        float tz2 = Mathf.Max(a.z, Mathf.Max(c.z, d.z));
                        float ty1 = Mathf.Min(a.y, Mathf.Min(c.y, d.y));
                        float ty2 = Mathf.Max(a.y, Mathf.Max(c.y, d.y));
                        bool inSlot = tx2 > sx1 + 0.02f && tx1 < sx2 - 0.02f
                            && tz2 > sz1 + 0.02f && tz1 < sz2 - 0.02f
                            && ty2 > -0.25f && ty1 < 0.05f;
                        if (inSlot) { trisCut++; continue; }
                        keep.Add(tris[i]); keep.Add(tris[i + 1]);
                        keep.Add(tris[i + 2]);
                    }
                }
                if (trisCut == 0) continue;
                var clone = Instantiate(mesh);
                clone.SetTriangles(keep, 0);
                clone.RecalculateBounds();
                mf.sharedMesh = clone;
            }
            Debug.Log("[LaowuTrial] v2.17 floor slot cut slabs=" + slabs
                + " replacementPieces=" + pieces + " trisCut=" + trisCut);
        }

        void SetB2PathTo(Vector3 target)
        {
            gTargetPos = target;
            gPath = new List<Vector3>();
            // Route via corridor spine (was x=150, now relocated).
            // Side rooms only open at the z=16 door; hall/north are
            // spine-width rooms. Landing start (east of hall) first
            // swings south of the hall table.
            float spineX = 150f + b2DeltaX;
            float doorZ = 16f + b2DeltaZ;
            Vector3 g = ghostT.position;
            bool startSide = Mathf.Abs(g.x - spineX) > 1.6f
                && g.z > 12f + b2DeltaZ && g.z < 20f + b2DeltaZ;
            bool targetSide = Mathf.Abs(target.x - spineX) > 1.6f
                && target.z > 12f + b2DeltaZ && target.z < 20f + b2DeltaZ;
            if (g.x > spineX + 3f && g.z < 7.5f + b2DeltaZ)
                gPath.Add(new Vector3(spineX + 2.2f, B2FloorY + 0.02f,
                    1.6f + b2DeltaZ)); // south of hall table
            float sz1 = startSide ? doorZ
                : Mathf.Clamp(g.z, 4f + b2DeltaZ, 24f + b2DeltaZ);
            float sz2 = targetSide ? doorZ
                : Mathf.Clamp(target.z, 4f + b2DeltaZ, 24f + b2DeltaZ);
            Vector3 spine1 = new Vector3(spineX, B2FloorY + 0.02f, sz1);
            Vector3 spine2 = new Vector3(spineX, B2FloorY + 0.02f, sz2);
            if (Vector3.Distance(g, spine1) > 0.6f) gPath.Add(spine1);
            if (Vector3.Distance(spine1, spine2) > 0.6f) gPath.Add(spine2);
            gPath.Add(target);
            gPathIdx = 0;
            gStuckPos = ghostT.position;
            gStuckCheckAt = Time.time + 1.2f;
        }

        bool CrowbarAvailable()
        {
            return !crowbarTaken && crowbarGo != null
                && (crowbarCrate == null || crowbarCrate.opened);
        }

        void TakeCrowbar()
        {
            if (crowbarTaken || cc == null) return; // v2.63 no repeat
            crowbarTaken = true; hasCrowbar = true;
            if (crowbarGo != null) crowbarGo.SetActive(false);
            GhostNoise(cc.transform.position, 6f);
            PlayPositional(pickupClip,
                cc.transform.position + Vector3.up * 0.3f,
                0.35f, 1f, 8f, 0.7f, false);
            ShowHint("它似乎可以撬开某处", 3f);
            SaveProgress();
            Debug.Log("[LaowuTrial] v2.15 crowbar taken");
        }

        void UpdateB2()
        {
            // v2.78: map open = world frozen; no radio trigger /
            // B2 paper pickup / floor switch while reading it.
            if (state != State.Playing || cc == null || mapOpen) return;
            Vector3 p = cc.transform.position;
            UpdateRadioEnter(p);
            if (crowbarGo != null && !crowbarTaken)
            {
                bool showCrowbar = crowbarCrate == null
                    || crowbarCrate.opened;
                if (crowbarGo.activeSelf != showCrowbar) // v2.47 no per-frame SetActive
                    crowbarGo.SetActive(showCrowbar);
            }
            // Floor follows the physical walk down/up the stair.
            int floorNow = IsInB2(p) ? 2 : 1;
            if (floorNow != playerFloor)
            {
                playerFloor = floorNow;
                PlayPositional(creakClip,
                    (stairTopPos + stairBottomPos) / 2f,
                    0.35f, 1.5f, 12f, 0.7f);
                // If she was chasing/investigating, she follows via
                // the stairs after a delay (head start).
                if (ghostFloor != playerFloor
                    && (gState == GhostState.Chase
                        || gState == GhostState.Investigate))
                    ghostFollowAt = Time.time + 5f;
                if (Ghost2On && ghost2Snap.ghostFloor != playerFloor
                    && (ghost2Snap.gState == GhostState.Chase
                        || ghost2Snap.gState == GhostState.Investigate))
                    ghost2Snap.ghostFollowAt = Time.time + 5f; // v2.18
                Debug.Log("[LaowuTrial] v2.17 player floor=" + playerFloor
                    + " at " + p);
            }
            // B2 paper on the landing table.
            if (!b2PaperTaken && b2Paper != null && playerFloor == 2
                && !captureBusy && !faintBusy && !doorOpening // v2.88
                && Vector3.Distance(p, b2Paper.transform.position) < 1.5f
                && HasLineOfSight(b2Paper.transform.position,
                    b2Paper.transform)) // v2.73 not through wall/table
            {
                b2PaperTaken = true;
                b2Paper.SetActive(false);
                hasMap = true;
                SaveProgress();
                if (mapBtn != null) mapBtn.SetActive(true);
                PlayPositional(pickupClip,
                    cc.transform.position + Vector3.up * 0.3f,
                    0.35f, 1f, 8f, 0.7f, false);
                ShowHint("拿起了负二楼的纸", 3f);
                Debug.Log("[LaowuTrial] v2.17 B2 paper taken, map redrawn");
            }
            // B2 explored zones (map-space via relocation delta).
            if (playerFloor == 2 && b2MapBuilt)
            {
                float mx = p.x - b2DeltaX - 115f;
                float my = 35.5f - (p.z - b2DeltaZ);
                bool changed = false;
                int b2Zones = b2Visited == null || b2ZoneRects == null ? 0
                    : System.Math.Min(b2ZoneRects.Count, b2Visited.Length); // v2.63
                for (int i = 0; i < b2Zones; i++)
                {
                    if (b2Visited[i]) continue;
                    var z = b2ZoneRects[i];
                    if (z == null || z.Length < 4) continue; // v2.63
                    if (mx >= z[0] - 0.25f && mx <= z[2] + 0.25f
                        && my >= z[1] - 0.25f && my <= z[3] + 0.25f)
                    { b2Visited[i] = true; changed = true; }
                }
                if (changed) // v2.88 B2 explored sheet must persist like B1
                {
                    if (handMap != null) handMap.SetVerticesDirty();
                    if (runActive) SaveProgress();
                }
            }
            UpdateGhostFloor(p); // v2.18 per ghost
            if (Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); UpdateGhostFloor(p); SwapGhosts(); }
        }

        void UpdateGhostFloor(Vector3 p)
        {
            if (captureBusy || faintBusy || doorOpening) return; // v2.83
            if (ghostFollowAt > 0f && Time.time >= ghostFollowAt)
            {
                // v3.11 wait until she actually reaches her own
                // stair mouth (max ~6s of waits, anti-stuck).
                Vector3 ownMouth = ghostFloor == 2
                    ? stairBottomPos : stairTopPos;
                if (ghostT != null && ghostFloor != playerFloor
                    && Vector3.Distance(ghostT.position, ownMouth) > 2.5f
                    && ghostFollowWaits < 12)
                {
                    ghostFollowWaits++;
                    ghostFollowAt = Time.time + 0.5f;
                    return;
                }
                ghostFollowWaits = 0;
                ghostFollowAt = -1f;
                // v2.83: only a live chase/investigate follows -
                // if she gave up meanwhile she must not teleport
                // to the player's floor knowing the exact spot.
                if (ghostFloor != playerFloor && ghostT != null
                    && (gState == GhostState.Chase
                        || gState == GhostState.Investigate))
                {
                    // She comes down/up the stair: appear at the
                    // stair entry of the player's floor (landing /
                    // top), then path normally on that floor.
                    ghostFloor = playerFloor;
                    if (ghostCc != null) ghostCc.enabled = false; // v2.63
                    ghostT.position = playerFloor == 2
                        ? stairBottomPos : stairTopPos;
                    if (ghostCc != null) ghostCc.enabled = true;
                    // v2.93 lure: path to the can (lastKnown),
                    // chase-follow: path to the player.
                    Vector3 dest2 = gState == GhostState.Investigate
                        && gHasLastKnown ? gLastKnown : p;
                    if (playerFloor == 2) SetB2PathTo(dest2);
                    else SetPathTo(dest2);
                    if (gState == GhostState.Chase)
                        gState = GhostState.Investigate;
                    if (!gLureChase) { gLastKnown = p; gHasLastKnown = true; }
                    Debug.Log("[LaowuTrial] v2.17 ghost followed via stair to floor="
                        + playerFloor);
                }
            }
            // Ghost floor patrol: random floor, change only unseen
            // and not chasing/investigating the player's floor.
            ghostFloorTimer -= Time.deltaTime;
            if (ghostFloorTimer <= 0f)
            {
                ghostFloorTimer = Random.Range(35f, 70f);
                // v2.93: patrol NEVER goes down to B2 on its own
                // (only a B2 trash can / chase brings her down).
                // The timer only sends a B2-patrolling ghost back.
                if (ghostFloor == 2 && gState == GhostState.Patrol
                    && ghostT != null
                    && Vector3.Distance(ghostT.position, p) > 18f)
                {
                    int nextFloor = 1;
                    Vector3 dest = nextFloor == 2
                        ? b2HallCentre
                        : (currentMap == 1 ? M(29f, 24f) : M(36f, 20f));
                    // v2.83: never vanish/pop in inside the
                    // player's view - unseen + far landing only,
                    // else retry in 5s.
                    bool seen = false;
                    if (camT != null && playerFloor == ghostFloor)
                    {
                        Vector3 toG = ghostT.position - camT.position;
                        toG.y = 0f;
                        Vector3 fwd = camT.forward; fwd.y = 0f;
                        seen = toG.sqrMagnitude > 0.01f
                            && fwd.sqrMagnitude > 0.01f
                            && Vector3.Dot(fwd.normalized, toG.normalized) > 0.1f
                            && !SightBlocked(camT.position,
                                ghostT.position + Vector3.up * 1.2f);
                    }
                    if (seen || (playerFloor == nextFloor
                        && Vector3.Distance(dest, p) <= 12f))
                    { ghostFloorTimer = 5f; return; }
                    ghostFloor = nextFloor;
                    if (ghostCc != null) ghostCc.enabled = false; // v2.63
                    ghostT.position = dest;
                    if (ghostCc != null) ghostCc.enabled = true;
                    gState = GhostState.Patrol;
                    if (ghostFloor == 2)
                        SetB2PathTo(PickB2PatrolPoint()); // v2.18
                    else PickPatrolTarget();
                    Debug.Log("[LaowuTrial] v2.17 ghost patrol floor="
                        + ghostFloor);
                }
            }
        }

        void RepickCrowbar() // v3.18 follows preset like cross
        {
            if (crowbarSpots == null || crowbarSpots.Count == 0) return;
            if (hasCrowbar) return;
            crowbarCrate = null;
            int pick = PresetPick(crowbarSpots.Count, 5);
            for (int i = 0; i < crowbarSpots.Count; i++)
            {
                if (crowbarSpots[i] == null) continue;
                if (i == pick) crowbarGo = crowbarSpots[i];
                else crowbarSpots[i].SetActive(false);
            }
            if (crowbarGo == null) return;
            if (crowbarGo.name.Contains("Crate"))
                foreach (var c in crates)
                    if (c.name == "Crate_B2") crowbarCrate = c;
            crowbarGo.SetActive(!crowbarTaken
                && (crowbarCrate == null || crowbarCrate.opened));
        }

        // Pry one exit board with the crowbar.
        bool TryPryBoard()
        {
            if (boardsLeft <= 0 || cc == null) return false; // v2.63
            if (Time.time < pryCooldownUntil) return true;
            pryCooldownUntil = Time.time + 1.4f;
            if (!hasCrowbar) { ShowHint("钉死了"); return true; }
            boardsLeft--;
            // v2.39: save/board array mismatch must not crash prying.
            var board = exitBoards != null && boardsLeft < exitBoards.Length
                ? exitBoards[boardsLeft] : null;
            if (board != null) StartCoroutine(BoardFall(board));
            PlayPositional(creakClip, cc.transform.position,
                0.8f, 2f, 20f, 0.6f);
            GhostNoise(cc.transform.position, 14f);
            SaveProgress();
            Debug.Log("[LaowuTrial] v2.15 board pried left=" + boardsLeft);
            return true;
        }

        IEnumerator BoardFall(GameObject board)
        {
            if (board == null) yield break; // v2.63
            Vector3 start = board.transform.position;
            Quaternion rot0 = board.transform.rotation;
            float t = 0f;
            while (t < 1f)
            {
                if (board == null) yield break; // v2.63
                t += Time.deltaTime / 0.7f;
                float k = Mathf.Clamp01(t);
                board.transform.position = start
                    + new Vector3(0f, -1.1f * k * k, 0.35f * k);
                board.transform.rotation = rot0
                    * Quaternion.Euler(70f * k, 0f, 12f * k);
                yield return null;
            }
            if (board != null) board.SetActive(false); // v2.63
        }

        // Map auto-switch by floor (called from RefreshMap).
        void ApplyFloorMap()
        {
            if (handMap == null || !b2MapBuilt) return;
            if (playerFloor == 2 && (b2PaperTaken || modOn))
            {
                handMap.rects = b2ZoneRects;
                handMap.isRoom = b2ZoneIsRoom;
                handMap.visited = b2Visited;
                handMap.centerMx = 34f; handMap.centerMy = 21.5f;
                handMap.scale = 852f / 38f;
            }
            else
            {
                handMap.rects = zoneRects;
                handMap.isRoom = zoneIsRoom;
                handMap.visited = visited;
                handMap.centerMx = 35f; handMap.centerMy = 35f;
                handMap.scale = 852f / 70f;
            }
            handMap.SetVerticesDirty();
        }
    }
}
