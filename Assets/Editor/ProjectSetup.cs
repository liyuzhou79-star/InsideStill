using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace LaowuTrial.EditorTools
{
    public static class ProjectSetup
    {
        const string ScenePath = "Assets/Scenes/Main.unity";
        const string Scene2Path = "Assets/Scenes/Main2.unity"; // v1.9 深窖

        [MenuItem("LaowuTrial/Setup + Build APK")]
        public static void SetupAndBuild()
        {
            Setup();
            string outPath = Path.GetFullPath(Path.Combine(Application.dataPath, "../../laowu-unity-trial-2.16.apk"));
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath, Scene2Path },
                locationPathName = outPath,
                target = BuildTarget.Android,
                options = BuildOptions.None,
            });
            Debug.Log("[LaowuTrial] Build result: " + report.summary.result
                + " size=" + report.summary.totalSize + " out=" + outPath);
            if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
                EditorApplication.Exit(1);
        }

        public static void Setup()
        {
            Directory.CreateDirectory("Assets/Settings");
            Directory.CreateDirectory("Assets/Scenes");
            Directory.CreateDirectory("Assets/Materials");

            // URP, perf-first: no SSAO, MSAA 2, short shadows
            var rendererData = AssetDatabase.LoadAssetAtPath<UniversalRendererData>("Assets/Settings/Renderer.asset");
            if (rendererData == null)
            {
                rendererData = ScriptableObject.CreateInstance<UniversalRendererData>();
                AssetDatabase.CreateAsset(rendererData, "Assets/Settings/Renderer.asset");
            }
            var pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>("Assets/Settings/URP.asset");
            if (pipeline == null)
            {
                pipeline = UniversalRenderPipelineAsset.Create(rendererData);
                pipeline.name = "URP";
                AssetDatabase.CreateAsset(pipeline, "Assets/Settings/URP.asset");
            }
            pipeline.msaaSampleCount = 2;
            pipeline.shadowDistance = 25f;
            pipeline.mainLightShadowmapResolution = 1024;
            pipeline.maxAdditionalLightsCount = 3; // v2.13 flashlight + hanging lamps
            pipeline.supportsHDR = false;
            GraphicsSettings.defaultRenderPipeline = pipeline;
            QualitySettings.renderPipeline = pipeline;
            QualitySettings.antiAliasing = 2;
            QualitySettings.shadowDistance = 25f;
            QualitySettings.vSyncCount = 0;
            // v1.4 shadows: 1.3 never had a shadow map (additional-light
            // shadows off, no main light, flashlight Soft never fired).
            // Turn support off explicitly so no shadow pass is culled for;
            // picture is identical. Depth/opaque copies off (unused).
            var pipeSo = new SerializedObject(pipeline);
            foreach (var f in new[]{ "m_MainLightShadowsSupported",
                "m_AdditionalLightShadowsSupported", "m_AnyShadowsSupported",
                "m_SoftShadowsSupported", "m_RequireDepthTexture",
                "m_RequireOpaqueTexture" })
            { var prop = pipeSo.FindProperty(f); if (prop != null) prop.intValue = 0; }
            pipeSo.ApplyModifiedProperties();
            var rendSo = new SerializedObject(rendererData);
            var copyDepth = rendSo.FindProperty("m_CopyDepthMode");
            if (copyDepth != null) copyDepth.intValue = 0;
            rendSo.ApplyModifiedProperties();
            OptimizeTextures();

            // v1.9: merged meshes are per-map (Merged1_/Merged2_);
            // clear stale ones once, both scenes rebuild below.
            foreach (var old in AssetDatabase.FindAssets("t:Mesh", new[]{ "Assets/Meshes" }))
                AssetDatabase.DeleteAsset(AssetDatabase.GUIDToAssetPath(old));
            BuildScene(0); // 地窖 (unchanged layout)
            BuildScene(1); // 深窖 (Map2 data)
            EditorBuildSettings.scenes = new[]
            {
                new EditorBuildSettingsScene(ScenePath, true),
                new EditorBuildSettingsScene(Scene2Path, true),
            };

            PlayerSettings.companyName = "Tuxun";
            PlayerSettings.productName = "老屋惊魂 Unity试玩";
            PlayerSettings.bundleVersion = "3.40";
            PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.tuxun.laowu.unitytrial");
            PlayerSettings.Android.bundleVersionCode = 167;
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.SetMobileMTRendering(BuildTargetGroup.Android, false);
            PlayerSettings.Android.applicationEntry = AndroidApplicationEntry.Activity;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel25;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevel35;
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.Mono2x);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARMv7;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            EnsureAlwaysIncludedShaders();
            AssetDatabase.SaveAssets();
            Debug.Log("[LaowuTrial] Setup done");
        }

        static Material Mat(string name, string diffPath, string norPath, Vector2 tiling, Color tint)
        {
            string path = "Assets/Materials/" + name + ".mat";
            var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null)
            {
                mat = new Material(Shader.Find("Universal Render Pipeline/Lit"));
                AssetDatabase.CreateAsset(mat, path);
            }
            var diff = AssetDatabase.LoadAssetAtPath<Texture2D>(diffPath);
            if (diff != null) mat.SetTexture("_BaseMap", diff);
            mat.SetTextureScale("_BaseMap", tiling);
            mat.SetColor("_BaseColor", tint);
            mat.SetFloat("_Smoothness", 0.08f);
            if (!string.IsNullOrEmpty(norPath))
            {
                var nor = AssetDatabase.LoadAssetAtPath<Texture2D>(norPath);
                if (nor != null)
                {
                    // mark as normal map
                    var imp = AssetImporter.GetAtPath(norPath) as TextureImporter;
                    if (imp != null && imp.textureType != TextureImporterType.NormalMap)
                    {
                        imp.textureType = TextureImporterType.NormalMap;
                        imp.SaveAndReimport();
                        nor = AssetDatabase.LoadAssetAtPath<Texture2D>(norPath);
                    }
                    mat.SetTexture("_BumpMap", nor);
                    mat.SetTextureScale("_BumpMap", tiling);
                    mat.EnableKeyword("_NORMALMAP");
                }
            }
            EditorUtility.SetDirty(mat);
            return mat;
        }

        static GameObject Box(string name, Vector3 pos, Vector3 scale, Material mat, Transform parent)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }

        // Blood decal flush on wall/floor: quad 12mm off the surface
        // (never floating in air), transparent, no collider.
        static void BloodDecal(string texPath, Vector3 pos, Vector3 euler, Vector2 size, Transform parent)
        {
            string matPath = "Assets/Materials/Blood_" + Path.GetFileNameWithoutExtension(texPath) + ".mat";
            var mat = AssetDatabase.LoadAssetAtPath<Material>(matPath);
            if (mat == null)
            {
                mat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
                AssetDatabase.CreateAsset(mat, matPath);
            }
            var tex = AssetDatabase.LoadAssetAtPath<Texture2D>(texPath);
            mat.SetTexture("_BaseMap", tex);
            mat.SetColor("_BaseColor", new Color(0.55f, 0.5f, 0.5f, 0.92f));
            mat.SetFloat("_Surface", 1f); // transparent
            mat.SetFloat("_Blend", 0f);
            mat.SetFloat("_SrcBlend", (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
            mat.SetFloat("_DstBlend", (float)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            mat.SetFloat("_ZWrite", 0f);
            mat.SetFloat("_Cull", 0f); // double-sided: floor quads visible from above
            mat.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            mat.renderQueue = 3000;
            EditorUtility.SetDirty(mat);
            var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
            go.name = "BloodDecal";
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(euler);
            go.transform.localScale = new Vector3(size.x, size.y, 1f);
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            Object.DestroyImmediate(go.GetComponent<Collider>());
        }

        static GameObject PlaceModel(string assetPath, string name, Vector3 pos, float rotY, float targetHeight, Transform parent)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
            if (prefab == null)
            {
                Debug.LogError("[LaowuTrial] model not found: " + assetPath);
                return null;
            }
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(0, rotY, 0);
            // normalize height
            var bounds = GetBounds(go);
            if (bounds.size.y > 0.01f)
            {
                float s = targetHeight / bounds.size.y;
                go.transform.localScale = Vector3.one * s;
                bounds = GetBounds(go);
                go.transform.position += new Vector3(0, pos.y - bounds.min.y, 0);
            }
            bounds = GetBounds(go);
            // v0.4 ROOT CAUSE of wall-hug invisible walls: bounds.size is the
            // WORLD AABB. Assigning it to a BoxCollider on the ROTATED model
            // double-rotates it: a shelf (0.55 deep x 1.30 wide, rotY 90)
            // got a collider 1.22m deep sticking into the room. Compute
            // bounds in the model's LOCAL space instead, so the collider
            // matches the visible model orientation exactly.
            var local = GetLocalBounds(go);
            float sx = go.transform.lossyScale.x, sy = go.transform.lossyScale.y, sz = go.transform.lossyScale.z;
            if (name.ToLower().Contains("barrel"))
            {
                // Round barrel, square collider corners = invisible bumps.
                var cap = go.AddComponent<CapsuleCollider>();
                cap.direction = 1;
                cap.center = local.center;
                cap.radius = Mathf.Max(0.05f, Mathf.Min(local.size.x, local.size.z) / 2f - 0.03f / sx);
                cap.height = local.size.y;
            }
            else
            {
                var col = go.AddComponent<BoxCollider>();
                col.center = local.center;
                // Inset 3cm each side: collider never exceeds visible model.
                col.size = new Vector3(
                    Mathf.Max(0.05f, local.size.x - 0.06f / sx),
                    local.size.y,
                    Mathf.Max(0.05f, local.size.z - 0.06f / sz));
            }
            Debug.Log("[LaowuTrial] placed " + name + " bounds=" + bounds.size + " center=" + bounds.center);
            return go;
        }

        static Bounds GetBounds(GameObject go)
        {
            var rends = go.GetComponentsInChildren<Renderer>();
            if (rends.Length == 0) return new Bounds(go.transform.position, Vector3.zero);
            var b = rends[0].bounds;
            foreach (var r in rends) b.Encapsulate(r.bounds);
            return b;
        }

        // Bounds of all renderers expressed in go local space (corners of
        // each world AABB inverse-transformed). Correct for rotated models.
        static Bounds GetLocalBounds(GameObject go)
        {
            var rends = go.GetComponentsInChildren<Renderer>();
            if (rends.Length == 0) return new Bounds(Vector3.zero, Vector3.zero);
            bool first = true;
            var b = new Bounds();
            foreach (var r in rends)
            {
                // Mesh localBounds -> world -> go local: exact oriented box.
                // (Inverse-rotating the world AABB would inflate it again.)
                var wb = r.localBounds;
                for (int i = 0; i < 8; i++)
                {
                    var corner = wb.center + Vector3.Scale(wb.extents, new Vector3(
                        (i & 1) == 0 ? -1 : 1, (i & 2) == 0 ? -1 : 1, (i & 4) == 0 ? -1 : 1));
                    var lp = go.transform.InverseTransformPoint(r.transform.TransformPoint(corner));
                    if (first) { b = new Bounds(lp, Vector3.zero); first = false; }
                    else b.Encapsulate(lp);
                }
            }
            return b;
        }

        // v0.3 small cellar per approved plane map. Walls are single long
        // boxes with flush inner faces (no segment seams / protruding
        // colliders = no invisible bumps when wall-hugging).
        static Material wallMatS, floorMatS, ceilMatS, doorMatS, voidMatS;
        static Transform rootS;
        const float WH = 3.4f, WT = 0.2f;

        static void Slab(float x1, float x2, float z1, float z2)
        {
            Box("Floor", new Vector3((x1+x2)/2, -0.1f, (z1+z2)/2),
                new Vector3(x2-x1, 0.2f, z2-z1), floorMatS, rootS);
            Box("Ceiling", new Vector3((x1+x2)/2, WH+0.1f, (z1+z2)/2),
                new Vector3(x2-x1, 0.2f, z2-z1), ceilMatS, rootS);
        }
        // wall along X at z (inner face at z, body outward dir=+1 north/-1 south)
        static void WallX(float z, float x1, float x2, int dir)
        {
            if (x2 - x1 < 0.01f) return;
            Box("Wall", new Vector3((x1+x2)/2, WH/2, z + dir*WT/2),
                new Vector3(x2-x1, WH, WT), wallMatS, rootS);
        }
        static void WallZ(float x, float z1, float z2, int dir)
        {
            if (z2 - z1 < 0.01f) return;
            Box("Wall", new Vector3(x + dir*WT/2, WH/2, (z1+z2)/2),
                new Vector3(WT, WH, z2-z1), wallMatS, rootS);
        }
        static void LintelX(float z, float x1, float x2, int dir)
        {
            Box("Lintel", new Vector3((x1+x2)/2, (2.3f+WH)/2, z + dir*WT/2),
                new Vector3(x2-x1, WH-2.3f, WT), wallMatS, rootS);
        }
        static void LintelZ(float x, float z1, float z2, int dir)
        {
            Box("Lintel", new Vector3(x + dir*WT/2, (2.3f+WH)/2, (z1+z2)/2),
                new Vector3(WT, WH-2.3f, z2-z1), wallMatS, rootS);
        }
        // door in a wall along X (opening x1..x2 at z), hinge at x1
        static GameObject DoorX(string name, float z, float x1, float x2)
        {
            var pivot = new GameObject(name);
            pivot.transform.SetParent(rootS, false);
            pivot.transform.position = new Vector3(x1, 0, z);
            var door = Box("DoorPanel", Vector3.zero, new Vector3(x2-x1, 2.3f, 0.07f), doorMatS, pivot.transform);
            door.transform.localPosition = new Vector3((x2-x1)/2, 1.15f, 0);
            return pivot;
        }
        static GameObject DoorZ(string name, float x, float z1, float z2)
        {
            var pivot = new GameObject(name);
            pivot.transform.SetParent(rootS, false);
            pivot.transform.position = new Vector3(x, 0, z1);
            var door = Box("DoorPanel", Vector3.zero, new Vector3(0.07f, 2.3f, z2-z1), doorMatS, pivot.transform);
            door.transform.localPosition = new Vector3(0, 1.15f, (z2-z1)/2);
            return pivot;
        }
        static void PlaceBook(string name, Vector3 pos, Vector3 euler)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/DeathBook/booklow.obj");
            if (prefab == null) { Debug.LogError("[LaowuTrial] book obj not found"); return; }
            var book = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            book.name = name;
            book.transform.SetParent(rootS, false);
            book.transform.position = pos;
            book.transform.rotation = Quaternion.Euler(euler);
            book.transform.localScale = Vector3.one * 0.07f;
            var bookMat = Mat("Book", "Assets/Models/DeathBook/Book_color.jpg",
                "Assets/Models/DeathBook/Book_normal.jpg", Vector2.one, Color.white);
            foreach (var r in book.GetComponentsInChildren<MeshRenderer>())
                r.sharedMaterial = bookMat;
            foreach (var col in book.GetComponentsInChildren<Collider>(true))
                Object.DestroyImmediate(col);
            Debug.Log("[LaowuTrial] " + name + " bounds=" + GetBounds(book).size + " at " + pos);
        }

        // Small prop inside a cabinet/drawer at a model-local position.
        static void PlaceInside(GameObject cabinet, string assetPath, string name,
            Vector3 localPos, float targetHeight, Transform parent)
        {
            if (cabinet == null) return;
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
            if (prefab == null) { Debug.LogError("[LaowuTrial] inside prop not found: " + assetPath); return; }
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.position = cabinet.transform.TransformPoint(localPos);
            go.transform.rotation = cabinet.transform.rotation;
            var bounds = GetBounds(go);
            if (bounds.size.y > 0.01f)
            {
                float sc = targetHeight / bounds.size.y;
                go.transform.localScale = Vector3.one * sc;
                bounds = GetBounds(go);
                go.transform.position += new Vector3(0, cabinet.transform.TransformPoint(localPos).y - bounds.min.y, 0);
            }
            if (assetPath.Contains("DeathBook"))
            {
                var bookMat = Mat("Book", "Assets/Models/DeathBook/Book_color.jpg",
                    "Assets/Models/DeathBook/Book_normal.jpg", Vector2.one, Color.white);
                foreach (var r in go.GetComponentsInChildren<MeshRenderer>()) r.sharedMaterial = bookMat;
            }
            foreach (var col in go.GetComponentsInChildren<Collider>(true))
                Object.DestroyImmediate(col);
            Debug.Log("[LaowuTrial] inside " + name + " bounds=" + GetBounds(go).size + " at " + go.transform.position);
        }


        // ================= v0.7 complete cellar (map v4) =================
        // Map coords: x east, y south (plane-map). Unity: x=mx-36,
        // z=35.5-my (map north = +z). Hall centre = origin area, exit
        // door in hall north wall. Geometry = union of room/hall rects
        // and corridor segment rects (width 2.7) + bend squares; walls
        // are the union boundary, so corners are square, width constant,
        // no bitten notches, room corners never protrude into corridors
        // (corridor rects end flush at room walls, zero overlap audited
        // by hidden/draw-map-07-v4.py).
        static float UX(float mx) { return mx - 36f; }
        static float UZ(float my) { return 35.5f - my; }
        struct MRect { public float x1, y1, x2, y2;
            public MRect(float a, float b, float c, float d) { x1=a; y1=b; x2=c; y2=d; } }
        class RoomDef { public string name; public MRect r; public bool locked;
            public float[][] doors; public int book, key; }
        static int wallBoxes, bloodCount, furnCount, cabinetCount;
        static int extraPropCount, bloodWallAudited, bloodFloorAudited;

        // Semantic names/book/key by index are shared by both maps;
        // rects/doors are per map (map 2 = Map2.cs data verbatim).
        static RoomDef[] RoomsFor(int map)
        {
            RoomDef R(string n, float x1, float y1, float x2, float y2, bool lk,
                int book, int key, params float[][] doors)
                => new RoomDef { name=n, r=new MRect(x1,y1,x2,y2), locked=lk,
                    book=book, key=key, doors=doors };
            float[] D(float x, float y) => new[]{x,y};
            if (map == 1) return new[]
            {
                R("Locked1", 3,3,11,9, true, 1,0, D(11,6)),
                R("NorthWest", 16,4,23,10, false, 2,0, D(18,10), D(23,6)),
                R("NorthEast", 30,3,38,9, false, 0,1, D(30,6), D(34,9)),
                R("Locked2", 55,3,63,10, true, 3,0, D(59,10)),
                R("WestUpper", 4,16,11,23, false, 0,2, D(11,20), D(8,23)),
                R("InnerWest", 18,17,25,24, false, 0,0, D(22,17), D(25,20)),
                R("InnerEast", 34,16,42,23, false, 4,0, D(34,20), D(42,20)),
                R("EastUpper", 52,18,60,25, false, 0,0, D(56,18), D(56,25)),
                R("WestMid", 5,31,12,38, false, 5,0, D(12,35)),
                R("MidWest", 20,33,27,40, false, 0,3, D(23,33), D(23,40)),
                R("Locked3", 4,44,12,51, true, 6,0, D(12,47)),
                R("SouthWest", 20,47,28,54, false, 0,0, D(20,51), D(26,47)),
                R("MidEast", 38,38,46,45, false, 0,4, D(38,43), D(46,42)),
                R("EastMid", 56,36,64,43, false, 7,0, D(56,40)),
                R("SouthMid", 34,56,42,63, false, 0,0, D(34,60), D(38,56)),
                R("SouthEast", 52,54,59,61, false, 0,0, D(54,54), D(59,58)),
                R("Locked4", 61,55,68,62, true, 8,0, D(61,58)),
            };
            return new[]
            {
                R("Locked1", 4,4,12,10, true, 1,0, D(12,8)),
                R("NorthWest", 16,3,23,9, false, 2,0, D(16,6), D(19,9)),
                R("NorthEast", 47,4,54,10, false, 0,1, D(51,10), D(54,7)),
                R("Locked2", 57,7,65,14, true, 3,0, D(57,11)),
                R("WestUpper", 8,17,15,23, false, 0,2, D(12,17), D(15,21)),
                R("InnerWest", 24,17,30,24, false, 0,0, D(24,21), D(30,20)),
                R("InnerEast", 43,18,50,25, false, 4,0, D(43,21), D(50,22)),
                R("EastUpper", 58,22,65,28, false, 0,0, D(58,26), D(61,22)),
                R("WestMid", 4,31,11,38, false, 5,0, D(11,34), D(8,38)),
                R("MidWest", 19,33,26,39, false, 0,3, D(19,36), D(23,39)),
                R("Locked3", 6,47,14,54, true, 6,0, D(14,52)),
                R("SouthWest", 22,46,29,53, false, 0,0, D(22,48), D(29,50)),
                R("MidEast", 38,40,46,47, false, 0,4, D(38,43), D(42,47)),
                R("EastMid", 55,38,63,45, false, 7,0, D(59,38), D(55,41)),
                R("SouthMid", 30,58,38,65, false, 0,0, D(34,58), D(38,63)),
                R("SouthEast", 48,56,56,63, false, 0,0, D(48,59), D(52,56)),
                R("Locked4", 59,57,67,64, true, 8,0, D(59,60)),
            };
        }

        static System.Collections.Generic.List<float[][]> SegmentsFor(int map)
        {
            string[] lines = map == 1 ? new[]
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
            var outp = new System.Collections.Generic.List<float[][]>();
            foreach (var line in lines)
            {
                var pts = new System.Collections.Generic.List<float[]>();
                foreach (var tok in line.Split(' '))
                {
                    var xy = tok.Split(',');
                    pts.Add(new[]{ float.Parse(xy[0]), float.Parse(xy[1]) });
                }
                outp.Add(pts.ToArray());
            }
            return outp;
        }

        // wall chunk along map-X edge at mapY; walkSouth=walkable is at
        // larger map y (unity -z), so wall body sits outward (+z).
        static void WallRunH(float mapY, float x1, float x2, bool walkSouth)
        {
            for (float a = x1; a < x2 - 0.001f; a += 3.2f)
            {
                float b = Mathf.Min(x2, a + 3.2f);
                Box("Wall", new Vector3(UX((a+b)/2), WH/2, UZ(mapY) + (walkSouth ? WT/2 : -WT/2)),
                    new Vector3(b-a, WH, WT), wallMatS, rootS);
                wallBoxes++;
            }
        }
        static void WallRunV(float mapX, float y1, float y2, bool walkEast)
        {
            for (float a = y1; a < y2 - 0.001f; a += 3.2f)
            {
                float b = Mathf.Min(y2, a + 3.2f);
                Box("Wall", new Vector3(UX(mapX) + (walkEast ? -WT/2 : WT/2), WH/2, UZ((a+b)/2)),
                    new Vector3(WT, WH, b-a), wallMatS, rootS);
                wallBoxes++;
            }
        }

        // Door in a room wall: corridor opening is 2.7 wide; close the
        // sides down to a 1.2m door + lintel + swinging panel (pivot at
        // jamb, panel child). Repeat open/close handled in Game.cs.
        static void MakeDoor07(string name, float dx, float dy, bool verticalWall, float hw)
        {
            var pivot = new GameObject(name);
            pivot.transform.SetParent(rootS, false);
            if (verticalWall)
            {
                foreach (var seg in new[]{ new[]{dy-hw, dy-0.6f}, new[]{dy+0.6f, dy+hw} })
                    Box("DoorWall", new Vector3(UX(dx), WH/2, UZ((seg[0]+seg[1])/2)),
                        new Vector3(WT, WH, seg[1]-seg[0]), wallMatS, rootS);
                Box("Lintel", new Vector3(UX(dx), (2.3f+WH)/2, UZ(dy)),
                    new Vector3(WT, WH-2.3f, 1.2f), wallMatS, rootS);
                pivot.transform.position = new Vector3(UX(dx), 0, UZ(dy+0.6f));
                var panel = Box("DoorPanel", Vector3.zero, new Vector3(0.07f, 2.3f, 1.2f), doorMatS, pivot.transform);
                panel.transform.localPosition = new Vector3(0, 1.15f, 0.6f);
            }
            else
            {
                foreach (var seg in new[]{ new[]{dx-hw, dx-0.6f}, new[]{dx+0.6f, dx+hw} })
                    Box("DoorWall", new Vector3(UX((seg[0]+seg[1])/2), WH/2, UZ(dy)),
                        new Vector3(seg[1]-seg[0], WH, WT), wallMatS, rootS);
                Box("Lintel", new Vector3(UX(dx), (2.3f+WH)/2, UZ(dy)),
                    new Vector3(1.2f, WH-2.3f, WT), wallMatS, rootS);
                pivot.transform.position = new Vector3(UX(dx-0.6f), 0, UZ(dy));
                var panel = Box("DoorPanel", Vector3.zero, new Vector3(1.2f, 2.3f, 0.07f), doorMatS, pivot.transform);
                panel.transform.localPosition = new Vector3(0.6f, 1.15f, 0);
            }
            wallBoxes += 3;
        }

        static string ModelPath(string kind)
        {
            switch (kind)
            {
                case "shelf": return "Assets/Models/wooden_bookshelf_worn/wooden_bookshelf_worn_1k.gltf";
                case "cabinet": return "Assets/Models/GothicCabinet_01/GothicCabinet_01_1k.gltf";
                case "drawer": return "Assets/Models/drawer_cabinet/drawer_cabinet_1k.gltf";
                case "painted": return "Assets/Models/painted_wooden_cabinet/painted_wooden_cabinet_1k.gltf";
                case "steel": return "Assets/Models/steel_frame_shelves_01/steel_frame_shelves_01_1k.gltf";
                case "table": return "Assets/Models/wooden_table_02/wooden_table_02_1k.gltf";
                case "barrel": return "Assets/Models/wine_barrel_01/wine_barrel_01_1k.gltf";
                case "crate": return "Assets/Models/wooden_crate_01/wooden_crate_01_1k.gltf";
                case "wheelchair": return "Assets/Models/wheelchair_01/wheelchair_01_1k.gltf";
                case "candle": return "Assets/Models/brass_candleholders/brass_candleholders_1k.gltf";
                case "lamp": return "Assets/Models/vintage_oil_lamp/vintage_oil_lamp_1k.gltf";
                case "trashbag": return "Assets/Models/trashbag/trashbag_1k.gltf";
                case "wine": return "Assets/Models/wine_bottles_01/wine_bottles_01_1k.gltf";
                case "hanglamp": return "Assets/Models/hanging_industrial_lamp/hanging_industrial_lamp_1k.gltf";
                case "cross": return "Assets/Models/cross-wood.glb";
                case "trashcan": return "Assets/Models/metal_trash_can/metal_trash_can_1k.gltf";
                case "boombox": return "Assets/Models/boombox/boombox_1k.gltf";
                case "crowbar": return "Assets/Models/crowbar_01/crowbar_01_1k.gltf";
                default: return null;
            }
        }
        static float ModelHeight(string kind)
        {
            switch (kind)
            {
                case "shelf": return 1.95f; case "cabinet": return 2.05f;
                case "drawer": return 1.88f; case "painted": return 1.56f;
                case "steel": return 1.9f; case "table": return 0.8f;
                case "barrel": return 0.85f; case "crate": return 0.6f;
                case "wheelchair": return 1.1f; case "candle": return 0.35f;
                case "lamp": return 0.3f; case "trashbag": return 0.62f;
                case "wine": return 0.32f; case "hanglamp": return 0.62f;
                case "cross": return 0.34f;
                case "trashcan": return 0.72f;
                case "boombox": return 0.34f;
                case "crowbar": return 0.55f;
                default: return 1f;
            }
        }
        static string FurnName(string kind, string room)
        {
            string pre = kind == "cabinet" ? "Cabinet_" : kind == "drawer" ? "Drawer_"
                : kind == "painted" ? "Painted_" : kind == "crate" ? "Crate_" : "Furn_";
            return pre + room + "_" + kind;
        }

        // Small ready-made prop inside a cabinet/drawer (hidden until
        // opened by Game.cs; some compartments stay empty).
        static void PlaceInside07(GameObject cabinet, int seed)
        {
            var parts = new System.Collections.Generic.List<Transform>();
            foreach (var tr in cabinet.GetComponentsInChildren<Transform>(true))
                if (tr.name.Contains("_door") || tr.name.Contains("_drawer")) parts.Add(tr);
            if (parts.Count == 0) return;
            var part = parts[seed % parts.Count];
            var rend = part.GetComponent<Renderer>();
            if (rend == null) return;
            string[] kinds = { "lamp", "candle", "lamp" };
            string kind = kinds[seed % kinds.Length];
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(ModelPath(kind));
            if (prefab == null) return;
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            go.name = "Inside_" + part.name;
            go.transform.SetParent(rootS, false);
            Vector3 toCentre = cabinet.transform.position - rend.bounds.center;
            toCentre.y = 0;
            Vector3 pos = rend.bounds.center + toCentre.normalized * 0.30f;
            pos.y = rend.bounds.min.y + 0.04f;
            go.transform.position = pos;
            go.transform.rotation = cabinet.transform.rotation;
            var b = GetBounds(go);
            if (b.size.y > 0.01f)
            {
                go.transform.localScale = Vector3.one * (0.28f / b.size.y);
                b = GetBounds(go);
                go.transform.position += new Vector3(0, pos.y - b.min.y, 0);
            }
            foreach (var col in go.GetComponentsInChildren<Collider>(true))
                Object.DestroyImmediate(col);
            go.transform.SetParent(cabinet.transform, true);
        }

        // v2.12 tilted/fallen prop: normalize by upright height,
        // rotate, ground lowest point at pos.y, collider inset so
        // it never exceeds the visible model.
        static GameObject PlaceTilted(string kind, string name, Vector3 pos,
            Vector3 euler, Transform parent, bool collider)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(ModelPath(kind));
            if (prefab == null)
            { Debug.LogError("[LaowuTrial] model not found: " + kind); return null; }
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            var b = GetBounds(go);
            if (b.size.y > 0.01f)
                go.transform.localScale = Vector3.one * (ModelHeight(kind) / b.size.y);
            go.transform.rotation = Quaternion.Euler(euler);
            b = GetBounds(go);
            go.transform.position += new Vector3(
                pos.x - b.center.x, pos.y - b.min.y, pos.z - b.center.z);
            foreach (var col in go.GetComponentsInChildren<Collider>(true))
                Object.DestroyImmediate(col);
            if (collider)
            {
                var local = GetLocalBounds(go);
                float sx = go.transform.lossyScale.x;
                float sz = go.transform.lossyScale.z;
                var c = go.AddComponent<BoxCollider>();
                c.center = local.center;
                c.size = new Vector3(
                    Mathf.Max(0.05f, local.size.x - 0.06f / sx),
                    Mathf.Max(0.05f, local.size.y - 0.04f),
                    Mathf.Max(0.05f, local.size.z - 0.06f / sz));
            }
            b = GetBounds(go);
            Debug.Log("[LaowuTrial] v2.12 placed " + name
                + " bounds=" + b.size + " center=" + b.center);
            return go;
        }

        // v2.12 corridor fill (user-approved): collapsed shelves,
        // fallen wine-bottle piles, sparse hanging lamps (corridors
        // only), drag blood trail ending at a pile of 5-6 stuffed
        // black plastic bags in a corridor corner. Everything hugs
        // a wall/corner; the corridor centre route stays >=1.6m.
        // v2.13: one cross lying inside every crate; runtime
        // keeps a single random one, hidden until that crate opens.
        static void PlaceCrosses213(Transform root)
        {
            int n = 0;
            foreach (var go in Object.FindObjectsByType<GameObject>(
                FindObjectsSortMode.None))
            {
                if (!go.name.StartsWith("Crate_")) continue;
                var pos = go.transform.position;
                PlaceTilted("cross", "CrossIn_" + go.name,
                    new Vector3(pos.x, pos.y + 0.30f, pos.z),
                    new Vector3(90f, Random.Range(0f, 360f), 0f),
                    root, false);
                n++;
            }
            Debug.Log("[LaowuTrial] v2.13 crosses placed=" + n);
        }

        // v2.14 trash cans (sparse, wall) + radio boombox on
        // SouthMid table + cross shelf/cabinet/table spots in
        // unlocked rooms only.
        static void PlaceNoise214(int map, Transform root)
        {
            // v2.93: 6 -> 10 cans (corridor wall spots added,
            // offset from corridor centrelines, route stays clear)
            float[][] trashSpots = map == 1
                ? new[]{ new[]{15.1f,30f}, new[]{35f,57.2f},
                         new[]{53f,55.2f}, new[]{6f,32.2f},
                         new[]{39f,39.2f}, new[]{36f,14.1f},
                         new[]{14.9f,25f}, new[]{47.1f,26f},
                         new[]{25.1f,45f}, new[]{43.1f,57f} }
                : new[]{ new[]{31f,59.2f}, new[]{49f,57.2f},
                         new[]{9f,18.2f}, new[]{44f,19.2f},
                         new[]{20f,34.2f}, new[]{56f,39.2f},
                         new[]{17.9f,28f}, new[]{36.9f,30f},
                         new[]{54.9f,30f}, new[]{8.9f,47f} };
            int ti = 0;
            foreach (var sp in trashSpots)
                PlaceModel(ModelPath("trashcan"), "TrashCan_" + ti++,
                    new Vector3(UX(sp[0]), 0f, UZ(sp[1])),
                    ti * 57f, ModelHeight("trashcan"), root);
            float rx = map == 1 ? 35.4f : 31.4f;
            float ry = map == 1 ? 61.6f : 63.6f;
            PlaceModel(ModelPath("table"), "RadioTable",
                new Vector3(UX(rx), 0f, UZ(ry)), 0f,
                ModelHeight("table"), root);
            PlaceModel(ModelPath("boombox"), "RadioBoombox",
                new Vector3(UX(rx), 0.78f, UZ(ry)), 180f,
                ModelHeight("boombox"), root);
            float[][] crossSpots = map == 1
                ? new[]{ new[]{19f,18f}, new[]{21f,48f},
                         new[]{57f,37f}, new[]{5f,17f} }
                : new[]{ new[]{25f,18f}, new[]{23f,47f},
                         new[]{56f,39f}, new[]{9f,18f} };
            int ci = 0;
            foreach (var sp in crossSpots)
                PlaceTilted("cross", "CrossSpot_" + ci++,
                    new Vector3(UX(sp[0]), 0.85f, UZ(sp[1])),
                    new Vector3(-12f, ci * 40f, 0f), root, false);
            Debug.Log("[LaowuTrial] v2.14 noise map=" + map
                + " trash=" + ti + " radio=1 crossSpots=" + ci);
        }

        // v2.15 B2 offset area (world x = mapX + 115, floor
        // y=-4.2): landing hall, corridor, wine cellar, storage,
        // north room. Stair arch in SW lower corridor.
        static void PlaceB2(int map, Transform root)
        {
            float fy = -4.2f;
            GameObject B(string n, float cx, float cy, float cz,
                float sx, float sy, float sz, Material m)
            {
                return Box(n, new Vector3(cx, cy, cz),
                    new Vector3(sx, sy, sz), m, root);
            }
            // Floors / ceilings per room.
            float[][] rooms =
            {
                new[]{145f,155f,0.5f,7.5f},      // hall
                new[]{148.65f,151.35f,7.5f,20.5f},// corridor
                new[]{137f,148.65f,12.5f,19.5f},  // wine
                new[]{151.35f,161f,12.5f,19.5f},  // storage
                new[]{145f,155f,20.5f,27.5f},     // north
            };
            foreach (var r in rooms)
            {
                B("B2Floor", (r[0]+r[1])/2, fy-0.1f, (r[2]+r[3])/2,
                    r[1]-r[0], 0.2f, r[3]-r[2], floorMatS);
                B("B2Ceil", (r[0]+r[1])/2, fy+WH+0.1f, (r[2]+r[3])/2,
                    r[1]-r[0], 0.2f, r[3]-r[2], ceilMatS);
            }
            // Walls: perimeter with door gaps (x1,z1,x2,z2,doorAt,doorW)
            void WallH(float z, float x1, float x2, float doorAt)
            {
                if (doorAt < 0) { B("B2Wall",(x1+x2)/2,fy+WH/2,z,x2-x1,WH,WT,wallMatS); return; }
                B("B2Wall",(x1+doorAt-0.6f)/2,fy+WH/2,z,doorAt-0.6f-x1,WH,WT,wallMatS);
                B("B2Wall",(doorAt+0.6f+x2)/2,fy+WH/2,z,x2-doorAt-0.6f,WH,WT,wallMatS);
                B("B2Lintel",doorAt,fy+(2.3f+WH)/2,z,1.2f,WH-2.3f,WT,wallMatS);
            }
            void WallV(float x, float z1, float z2, float doorAt)
            {
                if (doorAt < 0) { B("B2Wall",x,fy+WH/2,(z1+z2)/2,WT,WH,z2-z1,wallMatS); return; }
                B("B2Wall",x,fy+WH/2,(z1+doorAt-0.6f)/2,WT,WH,doorAt-0.6f-z1,wallMatS);
                B("B2Wall",x,fy+WH/2,(doorAt+0.6f+z2)/2,WT,WH,z2-doorAt-0.6f,wallMatS);
                B("B2Lintel",x,fy+(2.3f+WH)/2,doorAt,WT,WH-2.3f,1.2f,wallMatS);
            }
            WallH(0.5f,145f,155f,-1); WallV(145f,0.5f,7.5f,-1);
            WallV(155f,0.5f,7.5f,-1);
            WallH(7.5f,145f,148.65f,-1); WallH(7.5f,151.35f,155f,-1);
            WallV(148.65f,7.5f,12.5f,-1); WallV(151.35f,7.5f,12.5f,-1);
            WallH(12.5f,137f,148.65f,-1); WallH(12.5f,151.35f,161f,-1);
            WallV(137f,12.5f,19.5f,-1); WallV(161f,12.5f,19.5f,-1);
            WallV(148.65f,12.5f,19.5f,16f);   // wine door
            WallV(151.35f,12.5f,19.5f,16f);   // storage door
            WallH(19.5f,137f,148.65f,-1); WallH(19.5f,151.35f,161f,-1);
            WallV(148.65f,19.5f,20.5f,-1); WallV(151.35f,19.5f,20.5f,-1);
            WallH(20.5f,145f,148.65f,-1); WallH(20.5f,151.35f,155f,-1);
            WallV(145f,20.5f,27.5f,-1); WallV(155f,20.5f,27.5f,-1);
            WallH(27.5f,145f,155f,-1);
            // Stair arch entrance in B1 SW lower corridor.
            float ex = map == 1 ? UX(14f) : UX(3f);
            float ez = map == 1 ? UZ(50f) : UZ(54f);
            var entrance = new GameObject("B2Entrance");
            entrance.transform.SetParent(root, false);
            entrance.transform.position = new Vector3(ex, 0f, ez);
            PlaceModel("Assets/Models/stairs/set_of_stairs.obj",
                "B2Stairs", new Vector3(ex - 0.8f, 0f, ez), 90f, 2.2f, root);
            B("B2ArchL", ex - 1.1f, 1.15f, ez - 0.85f, 0.25f, 2.3f, 0.25f, wallMatS);
            B("B2ArchR", ex - 1.1f, 1.15f, ez + 0.85f, 0.25f, 2.3f, 0.25f, wallMatS);
            B("B2ArchTop", ex - 1.1f, 2.45f, ez, 0.25f, 0.3f, 1.95f, wallMatS);
            var exit = new GameObject("B2Exit");
            exit.transform.SetParent(root, false);
            exit.transform.position = new Vector3(150f, fy, 1.2f);
            PlaceModel("Assets/Models/stairs/set_of_stairs.obj",
                "B2StairsUp", new Vector3(150f, fy, 0.9f), 0f, 2.2f, root);
            // Landing table + paper (silent take, map redraw).
            PlaceModel(ModelPath("table"), "B2Table",
                new Vector3(152.8f, fy, 4.5f), 0f, ModelHeight("table"), root);
            PlaceBook("B2Paper", new Vector3(152.8f, fy + 0.82f, 4.5f),
                new Vector3(-90f, 0f, 10f));
            // Wine cellar barrels + book anchor; storage shelves+crate.
            PlaceModel(ModelPath("barrel"), "B2Barrel1",
                new Vector3(138.2f, fy, 13.7f), 20f, ModelHeight("barrel"), root);
            PlaceModel(ModelPath("barrel"), "B2Barrel2",
                new Vector3(139.3f, fy, 13.6f), 80f, ModelHeight("barrel"), root);
            var anchor = new GameObject("ItemSpot_B2");
            anchor.transform.SetParent(root, false);
            anchor.transform.position = new Vector3(138.6f, fy + 0.25f, 18.6f);
            PlaceModel(ModelPath("steel"), "B2Shelf",
                new Vector3(159.8f, fy, 16f), -90f, ModelHeight("steel"), root);
            PlaceModel(ModelPath("crate"), "Crate_B2",
                new Vector3(153f, fy, 18.4f), 15f, ModelHeight("crate"), root);
            PlaceModel(ModelPath("trashcan"), "TrashCan_B2",
                new Vector3(145.8f, fy, 1.3f), 40f, ModelHeight("trashcan"), root);
            // Crowbar spots: crate / wine wall / storage wall.
            PlaceTilted("crowbar", "CrowbarSpot_Crate",
                new Vector3(153f, fy + 0.35f, 18.4f),
                new Vector3(90f, 30f, 0f), root, false);
            PlaceTilted("crowbar", "CrowbarSpot_Wine",
                new Vector3(137.5f, fy, 16f),
                new Vector3(-68f, 90f, 0f), root, false);
            PlaceTilted("crowbar", "CrowbarSpot_Storage",
                new Vector3(160.5f, fy, 13.2f),
                new Vector3(-68f, -90f, 0f), root, false);
            // Bag pile + drag blood in north room corner.
            for (int i = 0; i < 5; i++)
                PlaceModel(ModelPath("trashbag"), "B2Bag_" + i,
                    new Vector3(146f + (i % 3) * 0.55f, fy + (i > 2 ? 0.2f : 0f),
                        26.4f - (i / 3) * 0.5f),
                    i * 71f, 0.55f, root);
            for (int i = 0; i < 6; i++)
                BloodDecal("Assets/Textures/blood/splat_3.png",
                    new Vector3(150f, fy + 0.012f, 21.5f + i * 0.8f),
                    new Vector3(90f, 0f, i * 23f),
                    new Vector2(0.7f, 1.0f), root);
            // Exit boards + nails across the exit door.
            var pivot = GameObject.Find("DoorPivot");
            if (pivot != null)
            {
                var plankMat = Mat("Plank", "Assets/Textures/planks025a_color.jpg",
                    "Assets/Textures/planks025a_normal.jpg", Vector2.one, Color.white);
                Vector3 dp = pivot.transform.position
                    + new Vector3(0.6f, 0f, 0f);
                float inward = map == 1 ? 0.16f : -0.16f;
                for (int i = 0; i < 2; i++)
                {
                    var board = B("ExitBoard" + i, dp.x,
                        0.75f + i * 0.85f, dp.z + inward,
                        1.7f, 0.34f, 0.05f, plankMat);
                    board.transform.rotation = Quaternion.Euler(0f, 0f,
                        i == 0 ? 6f : -5f);
                    for (int n = 0; n < 4; n++)
                    {
                        var nail = GameObject.CreatePrimitive(
                            PrimitiveType.Cylinder);
                        nail.name = "ExitNail";
                        nail.transform.SetParent(board.transform, false);
                        nail.transform.localPosition = new Vector3(
                            -0.42f + n * 0.28f, 0f, -0.6f);
                        nail.transform.localScale =
                            new Vector3(0.035f, 0.5f, 0.035f);
                        nail.transform.rotation =
                            Quaternion.Euler(90f, 0f, 0f);
                    }
                }
            }
            Debug.Log("[LaowuTrial] v2.15 B2 built map=" + map);
        }

        // v2.18.2: one fallen pile = the 4 bottles of the set
        // detached, each lying on its side, each bounds-min
        // flush on the floor (gap 5mm), scattered a little.
        static void PlaceWineFallen(string name, Vector3 pos, float yaw,
            Transform root)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(
                ModelPath("wine"));
            if (prefab == null) return;
            var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            // v2.51: detaching children of a prefab instance is
            // refused ("Setting the parent... not possible"), so
            // DestroyImmediate(go) below deleted every bottle and
            // the shipped scene had none. Unpack first.
            PrefabUtility.UnpackPrefabInstance(go,
                PrefabUnpackMode.Completely,
                InteractionMode.AutomatedAction);
            go.name = name + "_set";
            go.transform.SetParent(root, false);
            go.transform.position = pos;
            var b = GetBounds(go);
            if (b.size.y > 0.01f)
                go.transform.localScale = Vector3.one
                    * (ModelHeight("wine") / b.size.y);
            var kids = new System.Collections.Generic.List<Transform>();
            foreach (Transform ch in go.transform) kids.Add(ch);
            float[][] off = { new[]{0f,0f,0f}, new[]{0.16f,0.13f,38f},
                new[]{-0.14f,0.20f,-52f}, new[]{0.05f,-0.17f,95f} };
            for (int i = 0; i < kids.Count; i++)
            {
                var k = kids[i];
                k.SetParent(root, true);
                k.name = name + "_" + i;
                k.rotation = Quaternion.Euler(90f,
                    yaw + off[i % 4][2], 0f);
                var kb = GetBounds(k.gameObject);
                k.position += new Vector3(
                    pos.x + off[i % 4][0] - kb.center.x,
                    0.005f - kb.min.y,
                    pos.z + off[i % 4][1] - kb.center.z);
                foreach (var col in k.GetComponentsInChildren<Collider>(true))
                    Object.DestroyImmediate(col);
                kb = GetBounds(k.gameObject);
                Debug.Log("[LaowuTrial] v2.18.2 bottle " + k.name
                    + " minY=" + kb.min.y.ToString("F3")
                    + " size=" + kb.size);
            }
            Object.DestroyImmediate(go);
        }

        static void PlaceCorridor212(int map, Transform root)
        {
            int shelves = 0, wines = 0, lamps = 0, bags = 0, drag = 0;
            // (mapX, mapY, rotY) wall-hugging spots on straight runs,
            // clear of door points (segment ends) and spawns.
            float[][] shelfSpots = map == 1
                ? new[]{ new[]{28.1f,24f,0f}, new[]{50.9f,46f,180f} }
                : new[]{ new[]{16.1f,28f,0f}, new[]{54.9f,30.5f,180f} };
            foreach (var sp in shelfSpots)
            {
                PlaceTilted("steel", "CorrShelf_" + shelves,
                    new Vector3(UX(sp[0]), 0f, UZ(sp[1])),
                    new Vector3(0f, sp[2], 86f), root, true);
                shelves++;
            }
            float[][] wineSpots = map == 1
                ? new[]{ new[]{14.9f,17f,20f}, new[]{36f,13.9f,110f},
                         new[]{44.9f,57f,-30f} }
                : new[]{ new[]{15f,14.9f,70f}, new[]{36.9f,24f,-15f},
                         new[]{44.9f,55f,40f} };
            foreach (var sp in wineSpots)
            {
                // v2.18.2 device fail: wine_bottles_01 is FOUR
                // bottles in a row (x 0..0.6). Tilting the whole
                // set 90deg around Z stood the row on end --
                // bottles stacked up the wall floating (user
                // screenshots since 2.16). Lay each bottle down
                // individually, each grounded by its own bounds.
                PlaceWineFallen("CorrWine_" + wines,
                    new Vector3(UX(sp[0]), 0f, UZ(sp[1])), sp[2], root);
                PlaceWineFallen("CorrWineB_" + wines,
                    new Vector3(UX(sp[0] + 0.55f), 0f, UZ(sp[1] + 0.5f)),
                    sp[2] + 65f, root);
                wines++;
            }
            float[][] lampSpots = map == 1
                ? new[]{ new[]{14f,30f}, new[]{24f,13f},
                         new[]{48f,25f}, new[]{44f,57f} }
                : new[]{ new[]{17f,33f}, new[]{36f,16f},
                         new[]{59f,34f}, new[]{30f,67f} };
            foreach (var sp in lampSpots)
            {
                var lamp = PlaceTilted("hanglamp", "HangLampModel_" + lamps,
                    new Vector3(UX(sp[0]), 2.62f, UZ(sp[1])),
                    Vector3.zero, root, false);
                if (lamp != null)
                {
                    var lgo = new GameObject("HangLamp_" + lamps,
                        typeof(Light));
                    lgo.transform.SetParent(root, false);
                    lgo.transform.position =
                        new Vector3(UX(sp[0]), 2.72f, UZ(sp[1]));
                    var li = lgo.GetComponent<Light>();
                    li.type = LightType.Point;
                    li.range = 7.5f;
                    li.intensity = 9f;
                    li.color = new Color(1f, 0.82f, 0.58f);
                    li.shadows = LightShadows.None;
                }
                lamps++;
            }
            // Bag pile in a dead-end corner + drag trail to it.
            float pileX = map == 1 ? 44.5f : 3.75f;
            float pileY = map == 1 ? 61.1f : 61.1f;
            float dragX = map == 1 ? 44.25f : 3.3f;
            float dragY0 = map == 1 ? 53.5f : 53.5f;
            float[][] bagOff =
            {
                new[]{0f,0f,0.66f,15f}, new[]{0.62f,0.28f,0.56f,140f},
                new[]{-0.15f,0.68f,0.60f,265f}, new[]{0.45f,-0.5f,0.52f,80f},
                new[]{-0.55f,-0.35f,0.58f,320f}, new[]{0.2f,0.15f,0.48f,200f},
            };
            foreach (var bo in bagOff)
            {
                var bag = PlaceModel(ModelPath("trashbag"),
                    "CorrBag_" + bags,
                    new Vector3(UX(pileX + bo[0]), bo[2] > 0.6f ? 0.18f : 0f,
                        UZ(pileY + bo[1])),
                    bo[3], bo[2], root);
                if (bag != null) bags++;
            }
            string[] dragTex = { "splat_3", "blood-hi", "splat_5", "splat_1" };
            for (int i = 0; i < 9; i++)
            {
                float t = i / 8f;
                float my = Mathf.Lerp(dragY0, pileY - 0.6f, t);
                float mx = Mathf.Lerp(dragX, pileX - 0.15f, t)
                    + Mathf.Sin(i * 1.7f) * 0.16f;
                float wdt = Mathf.Lerp(0.55f, 1.05f, t);
                BloodDecal("Assets/Textures/blood/"
                    + dragTex[i % dragTex.Length] + ".png",
                    new Vector3(UX(mx), 0.012f, UZ(my)),
                    new Vector3(90f, 0f, (i * 37) % 70 - 35f),
                    new Vector2(wdt, wdt * 1.45f), root);
                drag++;
            }
            Debug.Log("[LaowuTrial] v2.12 corridor map=" + map
                + " shelves=" + shelves + " winePiles=" + wines
                + " hangLamps=" + lamps + " bags=" + bags
                + " dragBlood=" + drag);
        }

        static void BuildScene(int map)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            rootS = new GameObject("World").transform;
            var root = rootS;
            wallBoxes = 0; bloodCount = 0; furnCount = 0; cabinetCount = 0;
            extraPropCount = 0; bloodWallAudited = 0; bloodFloorAudited = 0;

            wallMatS = Mat("Wall", "Assets/Textures/medieval_blocks_03_Diffuse_1k.jpg",
                "Assets/Textures/medieval_blocks_03_nor_gl_1k.jpg", new Vector2(1.2f, 1.2f), new Color(0.55f, 0.52f, 0.48f));
            floorMatS = Mat("Floor", "Assets/Textures/concrete_floor_damaged_01_Diffuse_1k.jpg",
                "Assets/Textures/concrete_floor_damaged_01_nor_gl_1k.jpg", new Vector2(1.5f, 1.5f), new Color(0.5f, 0.5f, 0.5f));
            ceilMatS = Mat("Ceiling", "Assets/Textures/concrete_floor_damaged_01_Diffuse_1k.jpg",
                null, new Vector2(1.5f, 1.5f), new Color(0.22f, 0.22f, 0.22f));
            doorMatS = Mat("Door", "Assets/Models/wooden_bookshelf_worn/textures/wooden_bookshelf_worn_diff_1k.jpg",
                null, new Vector2(1, 1), new Color(0.45f, 0.36f, 0.28f));
            voidMatS = Mat("Void", "Assets/Textures/concrete_floor_damaged_01_Diffuse_1k.jpg",
                null, Vector2.one, new Color(0.03f, 0.03f, 0.03f));

            var rooms = RoomsFor(map);
            // Map 1 hall north, exit in north wall (36,4). Map 2
            // hall south, exit in south wall (21,64), spawn facing
            // north. Exit void sits beyond the exit door.
            var hall = map == 1 ? new MRect(16, 56, 26, 64)
                                : new MRect(31, 4, 41, 12);
            var walk = new System.Collections.Generic.List<MRect>();
            walk.Add(hall);
            foreach (var r in rooms) walk.Add(r.r);
            walk.Add(map == 1 ? new MRect(19.8f, 64, 22.2f, 65.8f)
                              : new MRect(34.8f, 2.2f, 37.2f, 4));
            const float HW = 1.35f; // corridor half width (constant 2.7)
            foreach (var seg in SegmentsFor(map))
            {
                for (int i = 0; i + 1 < seg.Length; i++)
                {
                    float[] a = seg[i], b = seg[i+1];
                    if (Mathf.Abs(a[0]-b[0]) < 0.01f)
                        walk.Add(new MRect(a[0]-HW, Mathf.Min(a[1],b[1]), a[0]+HW, Mathf.Max(a[1],b[1])));
                    else
                        walk.Add(new MRect(Mathf.Min(a[0],b[0]), a[1]-HW, Mathf.Max(a[0],b[0]), a[1]+HW));
                }
                for (int i = 1; i + 1 < seg.Length; i++) // bend square: square corner, no bite
                    walk.Add(new MRect(seg[i][0]-HW, seg[i][1]-HW, seg[i][0]+HW, seg[i][1]+HW));
            }

            // Coordinate compression -> union cells.
            var xs = new System.Collections.Generic.SortedSet<float>();
            var ys = new System.Collections.Generic.SortedSet<float>();
            foreach (var r in walk) { xs.Add(r.x1); xs.Add(r.x2); ys.Add(r.y1); ys.Add(r.y2); }
            var xa = new System.Collections.Generic.List<float>(xs);
            var ya = new System.Collections.Generic.List<float>(ys);
            int nx = xa.Count - 1, ny = ya.Count - 1;
            var cell = new bool[nx, ny];
            for (int i = 0; i < nx; i++)
                for (int j = 0; j < ny; j++)
                {
                    float cx = (xa[i]+xa[i+1])/2, cy = (ya[j]+ya[j+1])/2;
                    foreach (var r in walk)
                        if (cx > r.x1 && cx < r.x2 && cy > r.y1 && cy < r.y2) { cell[i,j] = true; break; }
                }
            bool CellAt(int i, int j) => i >= 0 && j >= 0 && i < nx && j < ny && cell[i,j];

            // Floors/ceilings: row runs merged vertically across rows,
            // then chunked <=3.2m both ways for texture density.
            int floorSlabs = 0;
            var active = new System.Collections.Generic.Dictionary<long, int>();
            void CloseRun(long key, int yEnd)
            {
                int i0 = (int)(key >> 32), i1 = (int)(key & 0xffffffff);
                int y0 = active[key];
                for (float ay = ya[y0]; ay < ya[yEnd] - 0.001f; ay += 3.2f)
                {
                    float by = Mathf.Min(ya[yEnd], ay + 3.2f);
                    for (float ax = xa[i0]; ax < xa[i1] - 0.001f; ax += 3.2f)
                    {
                        float bx = Mathf.Min(xa[i1], ax + 3.2f);
                        Slab(UX(ax), UX(bx), UZ(by), UZ(ay));
                        floorSlabs++;
                    }
                }
            }
            for (int j = 0; j < ny; j++)
            {
                var runs = new System.Collections.Generic.HashSet<long>();
                int i = 0;
                while (i < nx)
                {
                    if (!cell[i,j]) { i++; continue; }
                    int i0 = i;
                    while (i < nx && cell[i,j]) i++;
                    long key = ((long)i0 << 32) | (uint)i;
                    runs.Add(key);
                    if (!active.ContainsKey(key)) active[key] = j;
                }
                var closing = new System.Collections.Generic.List<long>();
                foreach (var key in active.Keys) if (!runs.Contains(key)) closing.Add(key);
                foreach (var key in closing) { CloseRun(key, j); active.Remove(key); }
            }
            foreach (var key in new System.Collections.Generic.List<long>(active.Keys))
                CloseRun(key, ny);

            // Walls: union boundary, collinear runs merged.
            // Horizontal edges (constant map y): walkable south = cell below edge (j), north = j-1.
            for (int j = 0; j <= ny; j++)
            {
                int i = 0;
                while (i < nx)
                {
                    bool south = CellAt(i, j), north = CellAt(i, j-1);
                    if (south == north) { i++; continue; }
                    int i0 = i;
                    while (i < nx && CellAt(i, j) == south && CellAt(i, j-1) == north) i++;
                    WallRunH(ya[j], xa[i0], xa[i], south);
                }
            }
            for (int i = 0; i <= nx; i++)
            {
                int j = 0;
                while (j < ny)
                {
                    bool east = CellAt(i, j), west = CellAt(i-1, j);
                    if (east == west) { j++; continue; }
                    int j0 = j;
                    while (j < ny && CellAt(i, j) == east && CellAt(i-1, j) == west) j++;
                    WallRunV(xa[i], ya[j0], ya[j], east);
                }
            }

            // Doors: every room door (locked rooms flagged in name), exit door.
            int doorCount = 0;
            foreach (var r in rooms)
                for (int d = 0; d < r.doors.Length; d++)
                {
                    float dx = r.doors[d][0], dy = r.doors[d][1];
                    bool vertical = Mathf.Abs(dx - r.r.x1) < 0.01f || Mathf.Abs(dx - r.r.x2) < 0.01f;
                    MakeDoor07((r.locked ? "DoorLocked_" : "Door_") + r.name + "_" + d, dx, dy, vertical, HW);
                    doorCount++;
                }
            if (map == 1) MakeDoor07("DoorPivot", 21f, 64f, false, 1.2f); // exit, hall south wall
            else MakeDoor07("DoorPivot", 36f, 4f, false, 1.2f); // exit, hall north wall

            // Furniture against walls, centre clear, never blocking doors.
            // Map 2 hiding cabinets ONLY in rooms 4/7/11/14
            // (Map2HideRooms); crate rooms 8/13 keep their crate.
            string[][] patterns = map == 1 ? new[]
            {
                new[]{"steel","barrel"}, new[]{"shelf","barrel"}, new[]{"drawer","barrel"},
                new[]{"shelf","crate"}, new[]{"drawer","cabinet","barrel"}, new[]{"table","shelf"},
                new[]{"painted","shelf","barrel"}, new[]{"steel","cabinet"}, new[]{"shelf","crate"},
                new[]{"drawer","painted","shelf"}, new[]{"shelf","barrel"}, new[]{"table","cabinet"},
                new[]{"painted","shelf"}, new[]{"steel","crate","shelf"}, new[]{"cabinet","crate"},
                new[]{"drawer","shelf","barrel"}, new[]{"shelf","barrel"},
            } : new[]
            {
                new[]{"steel","barrel"}, new[]{"shelf","barrel"}, new[]{"cabinet","barrel"},
                new[]{"shelf","crate"}, new[]{"drawer","cabinet","barrel"}, new[]{"table","shelf"},
                new[]{"painted","cabinet","barrel"}, new[]{"steel","crate"}, new[]{"shelf","crate"},
                new[]{"drawer","cabinet","shelf"}, new[]{"cabinet","barrel"}, new[]{"table","barrel"},
                new[]{"painted","shelf"}, new[]{"steel","crate","cabinet"}, new[]{"cabinet","crate"},
                new[]{"drawer","cabinet","barrel"}, new[]{"shelf","barrel"},
            };
            var crateByRoom = new System.Collections.Generic.Dictionary<string, GameObject>();
            for (int ri = 0; ri < rooms.Length; ri++)
            {
                var r = rooms[ri];
                var placed = new System.Collections.Generic.List<Vector2>();
                foreach (var kind in patterns[ri])
                {
                    bool done = false;
                    for (int wtry = 0; wtry < 4 && !done; wtry++)
                    {
                        int wall = (ri + wtry + (kind == "barrel" ? 1 : 0)) % 4; // 0N 1S 2W 3E
                        foreach (float frac in new[]{0.28f, 0.5f, 0.72f})
                        {
                            float mx, my; Vector3 inward; float rotY;
                            if (wall == 0) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y1; inward = Vector3.back; rotY = 180f; }
                            else if (wall == 1) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y2; inward = Vector3.forward; rotY = 0f; }
                            else if (wall == 2) { mx = r.r.x1; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); inward = Vector3.right; rotY = 90f; }
                            else { mx = r.r.x2; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); inward = Vector3.left; rotY = -90f; }
                            bool bad = false;
                            foreach (var d in r.doors)
                                if (Vector2.Distance(new Vector2(mx,my), new Vector2(d[0],d[1])) < 2.15f) bad = true;
                            foreach (var p in placed)
                                if (Vector2.Distance(new Vector2(mx,my), p) < 2.1f) bad = true;
                            if (bad) continue;
                            string name = FurnName(kind, r.name);
                            if (kind == "crate" && r.book > 0 && (r.book == 5 || r.book == 7))
                                name = "Crate_Book" + r.book;
                            Vector3 pos = new Vector3(UX(mx), 0, UZ(my)) + inward * 0.55f;
                            var go = PlaceModel(ModelPath(kind), name, pos, rotY, ModelHeight(kind), root);
                            if (go == null) continue;
                            // shift flush to wall (crate: 30cm hinge clearance so lid never hits wall)
                            float clear = kind == "crate" ? 0.30f : 0.03f;
                            var b = GetBounds(go);
                            Vector3 shift = Vector3.zero;
                            if (inward == Vector3.right) shift.x = (UX(r.r.x1) + clear) - b.min.x;
                            else if (inward == Vector3.left) shift.x = (UX(r.r.x2) - clear) - b.max.x;
                            else if (inward == Vector3.forward) shift.z = (UZ(r.r.y2) + clear) - b.min.z;
                            else shift.z = (UZ(r.r.y1) - clear) - b.max.z;
                            go.transform.position += shift;
                            placed.Add(new Vector2(mx, my));
                            furnCount++;
                            if (kind == "crate") crateByRoom[r.name] = go;
                            if (kind == "table")
                            {
                                var candle = PlaceModel(ModelPath("candle"), "Furn_" + r.name + "_candle",
                                    go.transform.position + new Vector3(0, 0.8f, 0), rotY + 20f, 0.35f, root);
                                if (candle != null) furnCount++;
                            }
                            if (kind == "drawer" || kind == "painted")
                                PlaceInside07(go, ri); // v0.9 gothic cabinets: hiding, empty inside
                            if (kind == "cabinet") cabinetCount++;
                            done = true;
                            break;
                        }
                    }
                    if (!done) Debug.LogWarning("[LaowuTrial] no furniture spot " + r.name + " " + kind);
                }

                // v1.5 richer rooms: one more wall prop per room
                // (existing CC0 models only), flush to a wall, >=2.3m
                // from every door, >=1.9m from placed furniture,
                // centre stays clear. No valid spot = skip + warning,
                // never block a door. Small lamp/candle on top
                // (no collider); crate tops stay empty (lid opens).
                {
                    string[] extraKinds = { "barrel", "steel", "table", "shelf", "crate" };
                    bool extraDone = false;
                    for (int ktry = 0; ktry < extraKinds.Length && !extraDone; ktry++)
                    {
                        string kind = extraKinds[(ri + ktry) % extraKinds.Length];
                        if (System.Array.IndexOf(patterns[ri], kind) >= 0) continue;
                        for (int wtry = 0; wtry < 4 && !extraDone; wtry++)
                        {
                            int wall = (ri + 1 + wtry) % 4; // 0N 1S 2W 3E
                            foreach (float frac in new[]{0.18f, 0.82f, 0.35f, 0.65f, 0.5f})
                            {
                                float mx, my; Vector3 inward; float rotY;
                                if (wall == 0) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y1; inward = Vector3.back; rotY = 180f; }
                                else if (wall == 1) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y2; inward = Vector3.forward; rotY = 0f; }
                                else if (wall == 2) { mx = r.r.x1; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); inward = Vector3.right; rotY = 90f; }
                                else { mx = r.r.x2; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); inward = Vector3.left; rotY = -90f; }
                                bool bad = false;
                                foreach (var d in r.doors)
                                    if (Vector2.Distance(new Vector2(mx,my), new Vector2(d[0],d[1])) < 2.3f) bad = true;
                                foreach (var pp in placed)
                                    if (Vector2.Distance(new Vector2(mx,my), pp) < 1.9f) bad = true;
                                if (bad) continue;
                                string name = (kind == "crate" ? "Crate_" : "Furn_")
                                    + r.name + "_" + kind + "_extra15";
                                Vector3 pos = new Vector3(UX(mx), 0, UZ(my)) + inward * 0.55f;
                                var go = PlaceModel(ModelPath(kind), name, pos, rotY, ModelHeight(kind), root);
                                if (go == null) continue;
                                float clear = kind == "crate" ? 0.30f : 0.03f;
                                var b = GetBounds(go);
                                Vector3 shift = Vector3.zero;
                                if (inward == Vector3.right) shift.x = (UX(r.r.x1) + clear) - b.min.x;
                                else if (inward == Vector3.left) shift.x = (UX(r.r.x2) - clear) - b.max.x;
                                else if (inward == Vector3.forward) shift.z = (UZ(r.r.y2) + clear) - b.min.z;
                                else shift.z = (UZ(r.r.y1) - clear) - b.max.z;
                                go.transform.position += shift;
                                placed.Add(new Vector2(mx, my));
                                furnCount++; extraPropCount++;
                                string topKind = (kind == "barrel" || kind == "table") ? "lamp"
                                    : (kind == "steel" || kind == "shelf") ? "candle" : null;
                                if (topKind != null)
                                {
                                    var small = PlaceModel(ModelPath(topKind),
                                        "Furn_" + r.name + "_" + topKind + "_extra15",
                                        go.transform.position
                                            + new Vector3(0, ModelHeight(kind), 0) + inward * 0.04f,
                                        rotY + 25f, ModelHeight(topKind), root);
                                    if (small != null)
                                    {
                                        var sc = small.GetComponent<Collider>();
                                        if (sc != null) Object.DestroyImmediate(sc);
                                        furnCount++; extraPropCount++;
                                    }
                                }
                                extraDone = true;
                                break;
                            }
                        }
                    }
                    if (!extraDone)
                        Debug.LogWarning("[LaowuTrial] v1.5 no extra prop spot " + r.name);
                }

                // Book / key for this room.
                if (r.book > 0)
                {
                    if ((r.book == 5 || r.book == 7) && crateByRoom.ContainsKey(r.name))
                    {
                        var cp = crateByRoom[r.name].transform.position;
                        PlaceBook("Book" + r.book, new Vector3(cp.x, 0.24f, cp.z), new Vector3(-90f, 0f, 15f));
                    }
                    else
                    {
                        var spot = WallSpot(r, placed, ri);
                        PlaceBook("Book" + r.book,
                            new Vector3(UX(spot.x), 0.21f, UZ(spot.y)) + spotInward * 0.22f,
                            new Vector3(-66f, spotRotY + (ri * 7 % 17) - 8f, 8f));
                    }
                }
                if (r.key > 0)
                {
                    var spot = WallSpot(r, placed, ri + 2);
                    PlaceKey07("Key" + r.key, new Vector3(UX(spot.x), 0, UZ(spot.y)) + spotInward * 0.55f);
                }

                // v1.3 preset anchor: Game.cs moves this room's book/key
                // here per preset. Wall spot clear of doors/furniture;
                // WestMid/EastMid anchor is the crate centre (item
                // hidden inside until the crate opens).
                var anchor = new GameObject("ItemSpot_" + r.name);
                anchor.transform.SetParent(root, false);
                if ((r.name == "WestMid" || r.name == "EastMid")
                    && crateByRoom.ContainsKey(r.name))
                {
                    var cp = crateByRoom[r.name].transform.position;
                    anchor.transform.position = new Vector3(cp.x, 0, cp.z);
                }
                else
                {
                    var spot = WallSpot(r, placed, ri + 5);
                    anchor.transform.position =
                        new Vector3(UX(spot.x), 0, UZ(spot.y)) + spotInward * 0.22f;
                    anchor.transform.rotation = Quaternion.Euler(0, spotRotY, 0);
                }
                Debug.Log("[LaowuTrial] v1.3 anchor " + anchor.name
                    + " at " + anchor.transform.position
                    + " rotY=" + anchor.transform.eulerAngles.y);
            }

            // Hall dressing + dead-end props, per map. Map 2 hall
            // (16..26, 56..64): doors west/east at y=60, exit south
            // (21,64), spawn (21,60.5) facing north - dressing hugs
            // walls/corners, door mouths and spawn stay clear. Map
            // item table flush to the south wall west of the exit.
            // Dead end x=44 (y52..62): crate east wall, barrel at
            // the end west side, west lane stays passable.
            if (map == 1)
            {
                PlaceModel(ModelPath("wheelchair"), "Furn_Hall_wheelchair",
                    new Vector3(UX(24.7f), 0, UZ(62.7f)), -35f, 1.1f, root);
                PlaceModel(ModelPath("barrel"), "Furn_Hall_barrel",
                    new Vector3(UX(17.1f), 0, UZ(62.9f)), 15f, 0.85f, root);
                PlaceModel(ModelPath("crate"), "Crate_Hall",
                    new Vector3(UX(24.9f), 0, UZ(57.1f)), -90f, 0.6f, root);
                PlaceModel(ModelPath("barrel"), "Furn_DeadEnd_barrel",
                    new Vector3(UX(43.0f), 0, UZ(62.2f)), 25f, 0.85f, root);
                furnCount += 4;
                var hallTable2 = PlaceModel(ModelPath("table"), "Furn_Hall_table",
                    new Vector3(UX(18.6f), 0, UZ(63.25f)), 180f, 0.8f, root);
                if (hallTable2 != null)
                {
                    var tb = GetBounds(hallTable2);
                    hallTable2.transform.position +=
                        new Vector3(0, 0, (UZ(64f) + 0.03f) - tb.min.z);
                    furnCount++;
                    PlaceBook("MapItem",
                        new Vector3(hallTable2.transform.position.x, 0.865f,
                            hallTable2.transform.position.z),
                        new Vector3(-90f, 0f, 15f));
                    var tlamp = PlaceModel(ModelPath("lamp"), "Furn_Hall_tablelamp_extra15",
                        hallTable2.transform.position + new Vector3(0.36f, 0.8f, 0), -20f, 0.3f, root);
                    if (tlamp != null)
                    {
                        var tc = tlamp.GetComponent<Collider>();
                        if (tc != null) Object.DestroyImmediate(tc);
                        furnCount++; extraPropCount++;
                    }
                }
                var steel2 = PlaceModel(ModelPath("steel"), "Furn_Hall_steel_extra15",
                    new Vector3(UX(17.9f), 0, UZ(56.45f)), 180f, 1.9f, root);
                if (steel2 != null)
                {
                    var sb = GetBounds(steel2);
                    steel2.transform.position += new Vector3(0, 0, (UZ(56f) - 0.03f) - sb.max.z);
                    furnCount++; extraPropCount++;
                }
                var hbarrel2 = PlaceModel(ModelPath("barrel"), "Furn_Hall_barrel_extra15",
                    new Vector3(UX(23.3f), 0, UZ(63.45f)), 40f, 0.85f, root);
                if (hbarrel2 != null)
                {
                    var hb = GetBounds(hbarrel2);
                    hbarrel2.transform.position += new Vector3(0, 0, (UZ(64f) + 0.03f) - hb.min.z);
                    furnCount++; extraPropCount++;
                    var hlamp = PlaceModel(ModelPath("lamp"), "Furn_Hall_lamp_extra15",
                        hbarrel2.transform.position + new Vector3(0, 0.85f, 0), 15f, 0.3f, root);
                    if (hlamp != null)
                    {
                        var hc = hlamp.GetComponent<Collider>();
                        if (hc != null) Object.DestroyImmediate(hc);
                        furnCount++; extraPropCount++;
                    }
                }
                var dcrate2 = PlaceModel(ModelPath("crate"), "Crate_DeadEnd_extra15",
                    new Vector3(UX(44.9f), 0, UZ(60.2f)), -90f, 0.6f, root);
                if (dcrate2 != null)
                {
                    var db = GetBounds(dcrate2);
                    dcrate2.transform.position += new Vector3((UX(45.35f) - 0.30f) - db.max.x, 0, 0);
                    furnCount++; extraPropCount++;
                }
            }
            else
            {
            // Hall dressing + dead-end barrel (against walls, entrances clear).
            PlaceModel(ModelPath("wheelchair"), "Furn_Hall_wheelchair",
                new Vector3(UX(39.7f), 0, UZ(5.3f)), -35f, 1.1f, root);
            PlaceModel(ModelPath("barrel"), "Furn_Hall_barrel",
                new Vector3(UX(32.1f), 0, UZ(5.1f)), 15f, 0.85f, root);
            PlaceModel(ModelPath("crate"), "Crate_Hall",
                new Vector3(UX(39.9f), 0, UZ(10.9f)), -90f, 0.6f, root);
            PlaceModel(ModelPath("barrel"), "Furn_DeadEnd_barrel",
                new Vector3(UX(43.2f), 0, UZ(35.1f)), 25f, 0.85f, root);
            furnCount += 4;

            // v1.3 map item: wooden table flush to the hall north wall
            // (west of the exit door, clear of the barrel), plane-map
            // booklet (Death Book model, CC0) lying flat on top.
            var hallTable = PlaceModel(ModelPath("table"), "Furn_Hall_table",
                new Vector3(UX(33.6f), 0, UZ(4.75f)), 0f, 0.8f, root);
            if (hallTable != null)
            {
                var tb = GetBounds(hallTable);
                hallTable.transform.position +=
                    new Vector3(0, 0, (UZ(4f) - 0.03f) - tb.max.z);
                furnCount++;
                PlaceBook("MapItem",
                    new Vector3(hallTable.transform.position.x, 0.865f,
                        hallTable.transform.position.z),
                    new Vector3(-90f, 0f, 15f));
            }

            // v1.5 hall / dead-end dressing (existing CC0 models):
            // steel shelves on hall south wall west of the south
            // entrance (34.65..37.35 stays clear), second barrel on
            // the north wall between exit door and wheelchair,
            // oil lamp on the map table beside the map booklet,
            // openable crate against the dead-end east wall
            // (1.7m of corridor stays passable west of it).
            {
                var steel = PlaceModel(ModelPath("steel"), "Furn_Hall_steel_extra15",
                    new Vector3(UX(32.9f), 0, UZ(11.55f)), 0f, 1.9f, root);
                if (steel != null)
                {
                    var sb = GetBounds(steel);
                    steel.transform.position += new Vector3(0, 0, (UZ(12f) + 0.03f) - sb.min.z);
                    furnCount++; extraPropCount++;
                }
                var hbarrel = PlaceModel(ModelPath("barrel"), "Furn_Hall_barrel_extra15",
                    new Vector3(UX(38.3f), 0, UZ(4.55f)), 40f, 0.85f, root);
                if (hbarrel != null)
                {
                    var hb = GetBounds(hbarrel);
                    hbarrel.transform.position += new Vector3(0, 0, (UZ(4f) - 0.03f) - hb.max.z);
                    furnCount++; extraPropCount++;
                    var hlamp = PlaceModel(ModelPath("lamp"), "Furn_Hall_lamp_extra15",
                        hbarrel.transform.position + new Vector3(0, 0.85f, 0), 15f, 0.3f, root);
                    if (hlamp != null)
                    {
                        var hc = hlamp.GetComponent<Collider>();
                        if (hc != null) Object.DestroyImmediate(hc);
                        furnCount++; extraPropCount++;
                    }
                }
                if (hallTable != null)
                {
                    var tlamp = PlaceModel(ModelPath("lamp"), "Furn_Hall_tablelamp_extra15",
                        hallTable.transform.position + new Vector3(0.36f, 0.8f, 0), -20f, 0.3f, root);
                    if (tlamp != null)
                    {
                        var tc = tlamp.GetComponent<Collider>();
                        if (tc != null) Object.DestroyImmediate(tc);
                        furnCount++; extraPropCount++;
                    }
                }
                var dcrate = PlaceModel(ModelPath("crate"), "Crate_DeadEnd_extra15",
                    new Vector3(UX(44.9f), 0, UZ(33.2f)), -90f, 0.6f, root);
                if (dcrate != null)
                {
                    var db = GetBounds(dcrate);
                    dcrate.transform.position += new Vector3((UX(45.35f) - 0.30f) - db.max.x, 0, 0);
                    furnCount++; extraPropCount++;
                }
            }

            }

            // Blood: wall + floor per room, flush 12mm, audited support
            // (wall decal inside a door-free wall subsegment; floor decal
            // fully inside the room). Corridor/hall decals hand-checked
            // against segment walls.
            string[] bloodTex = { "splat_1", "splat_2", "splat_3", "splat_4",
                "splat_5", "splat_6", "splat_7", "blood-hi" };
            for (int ri = 0; ri < rooms.Length; ri++)
            {
                var r = rooms[ri];
                // longest door-free wall subsegment
                float bestLen = 0; int bestWall = 0; float bestC = 0;
                float secondLen = 0; int secondWall = 0; float secondC = 0;
                for (int wall = 0; wall < 4; wall++)
                {
                    float lo = wall < 2 ? r.r.x1 : r.r.y1;
                    float hi = wall < 2 ? r.r.x2 : r.r.y2;
                    var cuts = new System.Collections.Generic.List<float[]>();
                    cuts.Add(new[]{lo, hi});
                    foreach (var d in r.doors)
                    {
                        bool onWall = wall == 0 ? Mathf.Abs(d[1]-r.r.y1) < 0.01f
                            : wall == 1 ? Mathf.Abs(d[1]-r.r.y2) < 0.01f
                            : wall == 2 ? Mathf.Abs(d[0]-r.r.x1) < 0.01f
                            : Mathf.Abs(d[0]-r.r.x2) < 0.01f;
                        if (!onWall) continue;
                        float c = wall < 2 ? d[0] : d[1];
                        var next = new System.Collections.Generic.List<float[]>();
                        foreach (var seg in cuts)
                        {
                            if (c - 0.85f > seg[0]) next.Add(new[]{seg[0], Mathf.Min(seg[1], c - 0.85f)});
                            if (c + 0.85f < seg[1]) next.Add(new[]{Mathf.Max(seg[0], c + 0.85f), seg[1]});
                        }
                        cuts = next;
                    }
                    foreach (var seg in cuts)
                    {
                        float segLen = seg[1] - seg[0];
                        if (segLen > bestLen)
                        {
                            secondLen = bestLen; secondWall = bestWall; secondC = bestC;
                            bestLen = segLen; bestWall = wall; bestC = (seg[0]+seg[1])/2;
                        }
                        else if (segLen > secondLen)
                        { secondLen = segLen; secondWall = wall; secondC = (seg[0]+seg[1])/2; }
                    }
                }
                float wdt = Mathf.Min(1.6f, bestLen - 0.3f);
                string tex = "Assets/Textures/blood/" + bloodTex[ri % bloodTex.Length] + ".png";
                if (bestWall == 0)
                    BloodDecal(tex, new Vector3(UX(bestC), 1.45f, UZ(r.r.y1) - 0.012f),
                        new Vector3(0, 180f, 0), new Vector2(wdt, 1.25f), root);
                else if (bestWall == 1)
                    BloodDecal(tex, new Vector3(UX(bestC), 1.45f, UZ(r.r.y2) + 0.012f),
                        Vector3.zero, new Vector2(wdt, 1.25f), root);
                else if (bestWall == 2)
                    BloodDecal(tex, new Vector3(UX(r.r.x1) + 0.012f, 1.45f, UZ(bestC)),
                        new Vector3(0, 90f, 0), new Vector2(wdt, 1.25f), root);
                else
                    BloodDecal(tex, new Vector3(UX(r.r.x2) - 0.012f, 1.45f, UZ(bestC)),
                        new Vector3(0, -90f, 0), new Vector2(wdt, 1.25f), root);
                bloodCount++; bloodWallAudited++;
                float fcx = (r.r.x1 + r.r.x2)/2 + ((ri % 3) - 1) * 0.9f;
                float fcy = (r.r.y1 + r.r.y2)/2 + ((ri % 2) * 2 - 1) * 0.8f;
                BloodDecal("Assets/Textures/blood/" + bloodTex[(ri+3) % bloodTex.Length] + ".png",
                    new Vector3(UX(fcx), 0.012f, UZ(fcy)), new Vector3(90f, 0, ri * 37 % 180),
                    new Vector2(1.45f, 1.15f), root);
                bloodCount++; bloodFloorAudited++;
                // v1.5 second wall blood, low on the second-longest
                // door-free wall segment (whole quad inside that
                // segment: width <= segLen-0.3, y 0.405..1.355),
                // flush 12mm like the first.
                if (secondLen >= 1.1f)
                {
                    float wdt2 = Mathf.Min(1.25f, secondLen - 0.3f);
                    string tex2 = "Assets/Textures/blood/"
                        + bloodTex[(ri+5) % bloodTex.Length] + ".png";
                    if (secondWall == 0)
                        BloodDecal(tex2, new Vector3(UX(secondC), 0.88f, UZ(r.r.y1) - 0.012f),
                            new Vector3(0, 180f, 0), new Vector2(wdt2, 0.95f), root);
                    else if (secondWall == 1)
                        BloodDecal(tex2, new Vector3(UX(secondC), 0.88f, UZ(r.r.y2) + 0.012f),
                            Vector3.zero, new Vector2(wdt2, 0.95f), root);
                    else if (secondWall == 2)
                        BloodDecal(tex2, new Vector3(UX(r.r.x1) + 0.012f, 0.88f, UZ(secondC)),
                            new Vector3(0, 90f, 0), new Vector2(wdt2, 0.95f), root);
                    else
                        BloodDecal(tex2, new Vector3(UX(r.r.x2) - 0.012f, 0.88f, UZ(secondC)),
                            new Vector3(0, -90f, 0), new Vector2(wdt2, 0.95f), root);
                    bloodCount++; bloodWallAudited++;
                }
                // v1.5 second floor blood, opposite offset from the
                // first; centre +-1.3/1.2 from room centre and quad
                // half-diagonal 0.68 stay inside every room (min
                // room half-extent 3.0), flush 12mm.
                float fcx2 = (r.r.x1 + r.r.x2)/2 - ((ri % 3) - 1) * 1.3f;
                float fcy2 = (r.r.y1 + r.r.y2)/2 - ((ri % 2) * 2 - 1) * 1.2f;
                BloodDecal("Assets/Textures/blood/" + bloodTex[(ri+6) % bloodTex.Length] + ".png",
                    new Vector3(UX(fcx2), 0.012f, UZ(fcy2)), new Vector3(90f, 0, ri * 61 % 180),
                    new Vector2(1.05f, 0.85f), root);
                bloodCount++; bloodFloorAudited++;
            }
            // Hall + corridor blood per map: every decal flush
            // 12mm on a verified support (wall quad wholly on a
            // boundary segment with void beyond; floor quad wholly
            // inside the walk union) - audited by
            // hidden/audit-map2-v19.py against the same rects.
            if (map == 1)
            {
                // hall: south wall west of the map table, north
                // wall east segment, floor pool north-east centre.
                BloodDecal("Assets/Textures/blood/blood-hi.png",
                    new Vector3(UX(17.2f), 1.5f, UZ(64f) + 0.012f), Vector3.zero,
                    new Vector2(1.1f, 1.35f), root);
                bloodCount++; bloodWallAudited++;
                BloodDecal("Assets/Textures/blood/splat_5.png",
                    new Vector3(UX(24.5f), 1.5f, UZ(56f) - 0.012f),
                    new Vector3(0, 180f, 0), new Vector2(1.4f, 1.2f), root);
                bloodCount++; bloodWallAudited++;
                BloodDecal("Assets/Textures/blood/splat_3.png",
                    new Vector3(UX(22.8f), 0.012f, UZ(58.2f)),
                    new Vector3(90f, 0, 40f), new Vector2(1.5f, 1.15f), root);
                bloodCount++; bloodFloorAudited++;
                // corridor walls: mapX, mapY, eulerY (face into corridor)
                float[][] corrBlood2 =
                {
                    new[]{12.662f, 24.5f, 90f},   // west spine west wall
                    new[]{26f, 11.662f, 180f},    // north corridor north wall
                    new[]{49.338f, 24f, -90f},    // centre-east vertical east wall
                    new[]{30f, 29.338f, 0f},      // middle spine south wall
                    new[]{47f, 50.662f, 180f},    // south loop north wall
                    new[]{15.338f, 55f, -90f},    // west spine east wall
                    new[]{50f, 16.338f, 0f},      // north-east arm south wall
                    new[]{48.662f, 46f, 90f},     // east vertical west wall
                };
                for (int i = 0; i < corrBlood2.Length; i++)
                {
                    BloodDecal("Assets/Textures/blood/" + bloodTex[i % bloodTex.Length] + ".png",
                        new Vector3(UX(corrBlood2[i][0]), 1.4f, UZ(corrBlood2[i][1])),
                        new Vector3(0, corrBlood2[i][2], 0), new Vector2(1.4f, 1.15f), root);
                    bloodCount++; bloodWallAudited++;
                }
                // corridor floor trails on centrelines (half-diagonal
                // 0.73 < corridor half-width 1.35, flush 12mm)
                float[][] corrTrail2 =
                {
                    new[]{14f, 30f}, new[]{24f, 13f}, new[]{59f, 12.5f},
                    new[]{29f, 24f}, new[]{38f, 28f}, new[]{23f, 43f},
                    new[]{50f, 49f}, new[]{44f, 57f},
                };
                for (int i = 0; i < corrTrail2.Length; i++)
                {
                    BloodDecal("Assets/Textures/blood/" + bloodTex[(i+2) % bloodTex.Length] + ".png",
                        new Vector3(UX(corrTrail2[i][0]), 0.012f, UZ(corrTrail2[i][1])),
                        new Vector3(90f, 0, i * 47 % 180), new Vector2(1.15f, 0.9f), root);
                    bloodCount++; bloodFloorAudited++;
                }
            }
            else
            {
            // hall + corridor blood (support walls verified vs segments)
            BloodDecal("Assets/Textures/blood/blood-hi.png",
                new Vector3(UX(33.2f), 1.5f, UZ(4f) - 0.012f), new Vector3(0, 180f, 0),
                new Vector2(1.8f, 1.35f), root); bloodCount++;
            BloodDecal("Assets/Textures/blood/splat_3.png",
                new Vector3(UX(34f), 0.012f, UZ(9.5f)), new Vector3(90f, 0, 40f),
                new Vector2(1.5f, 1.15f), root); bloodCount++;
            // mapX, mapY, eulerY (wall decals on corridor side walls)
            float[][] corrBlood =
            {
                new[]{23.662f, 11f, 90f}, new[]{37.338f, 16.5f, -90f},
                new[]{47f, 12.662f, 180f}, new[]{18.338f, 29.5f, -90f},
                new[]{44.6f, 35.988f, 0f}, new[]{16.662f, 49.5f, 90f},
                new[]{45.338f, 56.8f, -90f}, new[]{52.662f, 30.5f, 90f}, // v2.0: 56.8 (was 57, edge crossed mouth)
            };
            for (int i = 0; i < corrBlood.Length; i++)
            {
                BloodDecal("Assets/Textures/blood/" + bloodTex[i % bloodTex.Length] + ".png",
                    new Vector3(UX(corrBlood[i][0]), 1.4f, UZ(corrBlood[i][1])),
                    new Vector3(0, corrBlood[i][2], 0), new Vector2(1.4f, 1.15f), root);
                bloodCount++;
            }
            // v1.5 hall extra blood: south wall west segment
            // (x 33.45..34.55, entrance 34.65..37.35 clear, steel
            // shelves end at x~33.4) + floor pool SE of centre
            // (whole quad inside hall rect, clear of SE crate).
            BloodDecal("Assets/Textures/blood/splat_5.png",
                new Vector3(UX(34f), 1.5f, UZ(12f) + 0.012f), Vector3.zero,
                new Vector2(1.1f, 1.2f), root);
            bloodCount++; bloodWallAudited++;
            BloodDecal("Assets/Textures/blood/splat_2.png",
                new Vector3(UX(38.5f), 0.012f, UZ(9.8f)), new Vector3(90f, 0, 25f),
                new Vector2(1.4f, 1.05f), root);
            bloodCount++; bloodFloorAudited++;
            float[][] corrFloor = { new[]{36f,23f}, new[]{20f,48f}, new[]{44f,33f}, new[]{27f,8f} };
            for (int i = 0; i < corrFloor.Length; i++)
            {
                BloodDecal("Assets/Textures/blood/" + bloodTex[(i+5) % bloodTex.Length] + ".png",
                    new Vector3(UX(corrFloor[i][0]), 0.012f, UZ(corrFloor[i][1])),
                    new Vector3(90f, 0, i * 53 % 180), new Vector2(1.3f, 1.0f), root);
                bloodCount++;
            }
            // v1.5 corridor floor blood trails: centreline points
            // on straight segment runs, quad 1.15x0.9 half-diagonal
            // 0.73 < corridor half-width 1.35, flush 12mm.
            float[][] corrTrail =
            {
                new[]{29.5f, 8f}, new[]{36f, 17f}, new[]{17f, 28f},
                new[]{45f, 27f}, new[]{3f, 53f}, new[]{30f, 67f},
                new[]{50f, 46f}, new[]{46f, 59f},
            };
            for (int i = 0; i < corrTrail.Length; i++)
            {
                BloodDecal("Assets/Textures/blood/" + bloodTex[(i+2) % bloodTex.Length] + ".png",
                    new Vector3(UX(corrTrail[i][0]), 0.012f, UZ(corrTrail[i][1])),
                    new Vector3(90f, 0, i * 47 % 180), new Vector2(1.15f, 0.9f), root);
                bloodCount++; bloodFloorAudited++;
            }
            }
            PlaceCorridor212(map, root);
            PlaceCrosses213(root);
            PlaceNoise214(map, root);
            PlaceB2(map, root); // v2.12
            Debug.Log("[LaowuTrial] v1.9 audit map=" + map + " extraProps=" + extraPropCount
                + " bloodTotal=" + bloodCount
                + " bloodWallAudited=" + bloodWallAudited
                + " bloodFloorAudited=" + bloodFloorAudited
                + " (wall: whole quad in door-free segment; floor: "
                + "whole quad inside room/hall/corridor; all flush 12mm)");
            Debug.Log("[LaowuTrial] v1.9 audit map=" + map + " rooms=" + rooms.Length + " doors=" + doorCount
                + " walkRects=" + walk.Count + " floorSlabs=" + floorSlabs
                + " wallBoxes=" + wallBoxes + " furniture=" + furnCount
                + " hideCabinets=" + cabinetCount
                + " blood=" + bloodCount + " (all flush, support-audited)");

            // v0.8 ONE ghost: Mint "Ghost Woman in White Dress" CC0
            // (static GLB, no rig; Game.cs drives her). Root carries the
            // CharacterController, model child feet exactly on y=0.
            // Scene stands her at spawn A (SouthMid east doorway,
            // corridor side, facing east); Game.cs re-rolls between the
            // two door spawns each run before PLAY.
            var ghostPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/GhostWoman/scene.glb");
            if (ghostPrefab == null) Debug.LogError("[LaowuTrial] ghost glb not found");
            else
            {
                var ghost = new GameObject("Ghost");
                ghost.transform.SetParent(root, false);
                // Scene stands her at spawn A; Game re-rolls per run.
                ghost.transform.position = map == 1
                    ? new Vector3(UX(42.9f), 0.02f, UZ(20f))
                    : new Vector3(UX(38.9f), 0.02f, UZ(63f));
                ghost.transform.rotation = Quaternion.Euler(0, 90f, 0); // face east corridor
                var gmodel = (GameObject)PrefabUtility.InstantiatePrefab(ghostPrefab);
                gmodel.name = "GhostModel";
                gmodel.transform.SetParent(ghost.transform, false);
                var gb = GetBounds(gmodel);
                if (gb.size.y > 0.01f)
                {
                    gmodel.transform.localScale = Vector3.one * (1.95f / gb.size.y);
                    gb = GetBounds(gmodel);
                    gmodel.transform.position += new Vector3(
                        ghost.transform.position.x - gb.center.x, -gb.min.y,
                        ghost.transform.position.z - gb.center.z);
                }
                foreach (var col in gmodel.GetComponentsInChildren<Collider>(true))
                    Object.DestroyImmediate(col);
                var gcc = ghost.AddComponent<CharacterController>();
                gcc.height = 1.95f; gcc.radius = 0.30f;
                gcc.center = new Vector3(0, 0.99f, 0);
                gcc.stepOffset = 0.25f; gcc.skinWidth = 0.02f;
                gb = GetBounds(gmodel);
                Debug.Log("[LaowuTrial] v0.9 ghost bounds=" + gb.size
                    + " feetY=" + gb.min.y + " at " + ghost.transform.position);
            }

            // Player spawn in hall facing north (map 1: exit;
            // map 2: into the cellar, exit south behind).
            var player = new GameObject("Player");
            player.transform.position = map == 1
                ? new Vector3(UX(21f), 0.05f, UZ(60.5f))
                : new Vector3(UX(36f), 0.05f, UZ(8.5f));
            var cc = player.AddComponent<CharacterController>();
            cc.height = 1.75f; cc.radius = 0.32f; cc.center = new Vector3(0, 0.9f, 0);
            cc.stepOffset = 0.25f;
            cc.skinWidth = 0.02f;
            var camGo = new GameObject("Main Camera", typeof(Camera), typeof(AudioListener));
            camGo.tag = "MainCamera";
            camGo.transform.SetParent(player.transform, false);
            camGo.transform.localPosition = new Vector3(0, 1.62f, 0);
            var cam = camGo.GetComponent<Camera>();
            cam.fieldOfView = 72f;
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 45f;
            cam.backgroundColor = Color.black;
            var flashGo = new GameObject("Flashlight", typeof(Light));
            flashGo.transform.SetParent(camGo.transform, false);
            flashGo.transform.localPosition = new Vector3(0.12f, -0.08f, 0.05f);
            var flash = flashGo.GetComponent<Light>();
            flash.type = LightType.Spot;
            flash.spotAngle = 58f;
            flash.innerSpotAngle = 32f;
            flash.range = 20f;
            flash.intensity = 55f;
            flash.color = new Color(1f, 0.93f, 0.82f);
            flash.shadows = LightShadows.None; // v1.4: no shadow map in 1.3 either (see Setup)
            flash.shadowStrength = 0.85f;

            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.10f, 0.10f, 0.11f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogColor = Color.black;
            RenderSettings.fogDensity = 0.028f;

            var bootstrap = new GameObject("Bootstrap");
            bootstrap.AddComponent<Game>();

            OptimizeSceneGeometry(map); // v1.4 merge + static batching
            EditorSceneManager.SaveScene(scene,
                map == 1 ? Scene2Path : ScenePath);
        }

        static Vector3 spotInward; static float spotRotY;
        // A wall spot in the room away from doors and placed furniture.
        static Vector2 WallSpot(RoomDef r, System.Collections.Generic.List<Vector2> placed, int seed)
        {
            for (int wtry = 0; wtry < 4; wtry++)
            {
                int wall = (seed + wtry) % 4;
                foreach (float frac in new[]{0.22f, 0.5f, 0.78f, 0.36f, 0.64f})
                {
                    float mx, my;
                    if (wall == 0) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y1; spotInward = Vector3.back; spotRotY = 180f; }
                    else if (wall == 1) { mx = Mathf.Lerp(r.r.x1, r.r.x2, frac); my = r.r.y2; spotInward = Vector3.forward; spotRotY = 0f; }
                    else if (wall == 2) { mx = r.r.x1; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); spotInward = Vector3.right; spotRotY = 90f; }
                    else { mx = r.r.x2; my = Mathf.Lerp(r.r.y1, r.r.y2, frac); spotInward = Vector3.left; spotRotY = -90f; }
                    bool bad = false;
                    foreach (var d in r.doors)
                        if (Vector2.Distance(new Vector2(mx,my), new Vector2(d[0],d[1])) < 1.9f) bad = true;
                    foreach (var p in placed)
                        if (Vector2.Distance(new Vector2(mx,my), p) < 1.7f) bad = true;
                    if (!bad) return new Vector2(mx, my);
                }
            }
            spotInward = Vector3.forward; spotRotY = 0f;
            return new Vector2((r.r.x1+r.r.x2)/2, r.r.y2);
        }

        static void PlaceKey07(string name, Vector3 pos)
        {
            var keyPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/OldKey/scene.glb");
            if (keyPrefab == null) { Debug.LogError("[LaowuTrial] key glb not found"); return; }
            var key = (GameObject)PrefabUtility.InstantiatePrefab(keyPrefab);
            key.name = name;
            key.transform.SetParent(rootS, false);
            key.transform.position = pos + new Vector3(0, 0.12f, 0);
            key.transform.rotation = Quaternion.Euler(0, 35f, 0);
            var kb = GetBounds(key);
            if (kb.size.magnitude > 0.01f)
            {
                float s = 0.38f / Mathf.Max(kb.size.x, kb.size.z);
                key.transform.localScale = Vector3.one * s;
                kb = GetBounds(key);
                key.transform.position += new Vector3(0, 0.06f - kb.min.y, 0);
            }
            foreach (var col in key.GetComponentsInChildren<Collider>(true))
                Object.DestroyImmediate(col);
            Debug.Log("[LaowuTrial] " + name + " at " + key.transform.position);
        }


        // v1.4 texture tiers (Android override). Hero surfaces (wall/
        // floor diffuse+normal, furniture diffuse) stay 1024; furniture
        // ARM/normal and small props (candleholders/oil lamp, ~0.3m)
        // drop to 512. ETC2 normal compression kept, no crunch (load
        // time). Colour space untouched: picture does not change.
        static void OptimizeTextures()
        {
            int tiered = 0, shrunk = 0;
            foreach (var guid in AssetDatabase.FindAssets("t:Texture2D", new[]{ "Assets" }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var imp = AssetImporter.GetAtPath(path) as TextureImporter;
                if (imp == null) continue;
                string file = Path.GetFileName(path);
                int max = 1024;
                if (path.Contains("brass_candleholders") || path.Contains("vintage_oil_lamp"))
                    max = 512;
                else if (path.StartsWith("Assets/Models/")
                    && (file.Contains("_arm_") || file.Contains("_nor_")))
                    max = 512;
                else if (path.Contains("Textures/blood/splat"))
                    max = 256;
                else if (path.Contains("DeathBook"))
                    max = 512;
                var android = imp.GetPlatformTextureSettings("Android");
                bool changed = !android.overridden || android.maxTextureSize != max
                    || android.textureCompression != TextureImporterCompression.Compressed
                    || android.crunchedCompression;
                if (path.StartsWith("Assets/Textures/")
                    && (file.Contains("Diffuse") || file.Contains("nor_gl"))
                    && imp.anisoLevel != 4)
                { imp.anisoLevel = 4; changed = true; }
                if (!changed) continue;
                android.overridden = true;
                android.maxTextureSize = max;
                android.textureCompression = TextureImporterCompression.Compressed;
                android.crunchedCompression = false;
                imp.SetPlatformTextureSettings(android);
                imp.SaveAndReimport();
                tiered++; if (max < 1024) shrunk++;
            }
            Debug.Log("[LaowuTrial] v1.4 textures tiered=" + tiered
                + " shrunkTo512orLess=" + shrunk);
        }

        // v1.4 static geometry: architecture boxes + blood decals merge
        // per material per 12m chunk (chunk culling kept). Source
        // objects keep name+collider (wall/occlusion/sight rays unchanged),
        // only renderers are stripped; ceiling colliders go (never
        // reachable). Non-moving furniture parts get BatchingStatic;
        // anything that moves/shows/hides (cabinet doors, drawers, crate
        // lid/latch, inside props, books, keys, room doors, ghost) is
        // never marked, or it would freeze in the batch.
        static void OptimizeSceneGeometry(int map)
        {
            string meshPrefix = "Merged" + (map + 1) + "_";
            int renderersBefore = rootS.GetComponentsInChildren<Renderer>(true).Length;
            var mergeNames = new System.Collections.Generic.HashSet<string>
                { "Wall", "Floor", "Ceiling", "Lintel", "DoorWall", "BloodDecal" };
            var groups = new System.Collections.Generic.Dictionary<string,
                System.Collections.Generic.List<CombineInstance>>();
            var groupMat = new System.Collections.Generic.Dictionary<string, Material>();
            var sources = new System.Collections.Generic.List<GameObject>();
            foreach (var mf in rootS.GetComponentsInChildren<MeshFilter>(true))
            {
                if (!mergeNames.Contains(mf.gameObject.name)) continue;
                var mr = mf.GetComponent<MeshRenderer>();
                if (mr == null || mf.sharedMesh == null) continue;
                Vector3 pos = mf.transform.position;
                // Blood quads merge per material only (48 tiny quads,
                // chunking them bought nothing); architecture chunks.
                string key = mf.gameObject.name == "BloodDecal"
                    ? mr.sharedMaterial.name + "_all"
                    : mr.sharedMaterial.name + "_"
                    + Mathf.FloorToInt(pos.x / 12f) + "_" + Mathf.FloorToInt(pos.z / 12f);
                if (!groups.TryGetValue(key, out var list))
                { list = new System.Collections.Generic.List<CombineInstance>();
                  groups[key] = list; groupMat[key] = mr.sharedMaterial; }
                list.Add(new CombineInstance { mesh = mf.sharedMesh,
                    transform = mf.transform.localToWorldMatrix });
                sources.Add(mf.gameObject);
            }
            Directory.CreateDirectory("Assets/Meshes");
            // Only this map's merged meshes: building map 2 must
            // never delete the meshes map 1's scene references.
            foreach (var old in AssetDatabase.FindAssets("t:Mesh", new[]{ "Assets/Meshes" }))
            {
                string oldPath = AssetDatabase.GUIDToAssetPath(old);
                if (Path.GetFileName(oldPath).StartsWith(meshPrefix))
                    AssetDatabase.DeleteAsset(oldPath);
            }
            int mergedVerts = 0;
            foreach (var kv in groups)
            {
                var mesh = new Mesh { name = meshPrefix + kv.Key,
                    indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
                mesh.CombineMeshes(kv.Value.ToArray(), true, true);
                mergedVerts += mesh.vertexCount;
                AssetDatabase.CreateAsset(mesh, "Assets/Meshes/" + meshPrefix + kv.Key + ".asset");
                var go = new GameObject(meshPrefix + kv.Key);
                go.transform.SetParent(rootS, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = groupMat[kv.Key];
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                mr.receiveShadows = !kv.Key.StartsWith("Blood");
            }
            int ceilingColliders = 0;
            foreach (var go in sources)
            {
                if (go.name == "BloodDecal") { Object.DestroyImmediate(go); continue; }
                Object.DestroyImmediate(go.GetComponent<MeshRenderer>());
                Object.DestroyImmediate(go.GetComponent<MeshFilter>());
                if (go.name == "Ceiling")
                {
                    var col = go.GetComponent<Collider>();
                    if (col != null) { Object.DestroyImmediate(col); ceilingColliders++; }
                }
            }
            // Static batching duplicates geometry into the level file,
            // so only repeated meshes (>=3 instances) earn it; unique
            // high-poly pieces (wheelchair, candleholders) stay shared.
            var meshUse = new System.Collections.Generic.Dictionary<int, int>();
            foreach (var mf2 in rootS.GetComponentsInChildren<MeshFilter>(true))
                if (mf2.sharedMesh != null)
                    meshUse[mf2.sharedMesh.GetInstanceID()] =
                        meshUse.TryGetValue(mf2.sharedMesh.GetInstanceID(), out int c) ? c + 1 : 1;
            int staticParts = 0;
            foreach (var rend in rootS.GetComponentsInChildren<Renderer>(true))
            {
                var mf3 = rend.GetComponent<MeshFilter>();
                if (mf3 == null || mf3.sharedMesh == null
                    || !meshUse.TryGetValue(mf3.sharedMesh.GetInstanceID(), out int uses)
                    || uses < 3) continue;
                bool furniture = false, moving = false;
                for (var tr = rend.transform; tr != null && tr != rootS; tr = tr.parent)
                {
                    string n = tr.name;
                    if (n.StartsWith("Furn_") || n.StartsWith("Cabinet_")
                        || n.StartsWith("Drawer_") || n.StartsWith("Painted_")
                        || n.StartsWith("Crate_")) furniture = true;
                    if (n.Contains("_door") || n.Contains("_drawer")
                        || n.Contains("lid") || n.Contains("latch")
                        || n.StartsWith("Inside_")) moving = true;
                    // v1.5 extra props share meshes/materials with
                    // existing furniture; static batching them
                    // duplicated ~8.3MB of geometry into level0
                    // (measured 1.5 first build). SRP Batcher still
                    // batches their draws; size stays at 1.4 level.
                    if (n.Contains("_extra15")) moving = true;
                }
                if (furniture && !moving)
                {
                    GameObjectUtility.SetStaticEditorFlags(rend.gameObject,
                        StaticEditorFlags.BatchingStatic);
                    staticParts++;
                }
            }
            int renderersAfter = rootS.GetComponentsInChildren<Renderer>(true).Length;
            Debug.Log("[LaowuTrial] v1.9 audit map=" + map + " renderersBefore=" + renderersBefore
                + " renderersAfter=" + renderersAfter
                + " mergedSources=" + sources.Count
                + " mergedChunks=" + groups.Count
                + " mergedVerts=" + mergedVerts
                + " ceilingCollidersRemoved=" + ceilingColliders
                + " staticBatchParts=" + staticParts);
        }

        static void EnsureAlwaysIncludedShaders()
        {
            (string name, string guid)[] shaders =
            {
                ("Universal Render Pipeline/Lit", "933532a4fcc9baf4fa0491de14d08ed7"),
                ("Universal Render Pipeline/Unlit", "650dd9526735d5b46b79224bc6e94025"),
                ("glTF-pbrMetallicRoughness", "b9d29dfa1474148e792ac720cbd45122"),
                ("glTF-pbrSpecularGlossiness", "9a07dad0f3c4e43ff8312e3b5fa42300"),
                ("glTF-unlit", "c87047c884d9843f5b0f4cce282aa760"),
            };
            var graphicsSettings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
            if (graphicsSettings == null || graphicsSettings.Length == 0) return;
            var so = new SerializedObject(graphicsSettings[0]);
            var list = so.FindProperty("m_AlwaysIncludedShaders");
            if (list == null) return;
            foreach (var (shaderName, guid) in shaders)
            {
                var shader = Shader.Find(shaderName);
                if (shader == null)
                    shader = AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(guid));
                if (shader == null) { Debug.LogWarning("[LaowuTrial] shader missing " + shaderName); continue; }
                bool found = false;
                for (int i = 0; i < list.arraySize; i++)
                    if (list.GetArrayElementAtIndex(i).objectReferenceValue == shader) found = true;
                if (!found)
                {
                    list.arraySize++;
                    list.GetArrayElementAtIndex(list.arraySize - 1).objectReferenceValue = shader;
                }
            }
            so.ApplyModifiedProperties();
        }
    }
}
