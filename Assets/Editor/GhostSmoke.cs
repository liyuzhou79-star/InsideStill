using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace LaowuTrial.EditorTools
{
    // PlayMode smoke. Entering play reloads the domain, so the
    // "smoke running" flag lives in SessionState and the tick
    // is re-subscribed from the static constructor.
    [InitializeOnLoad]
    public static class GhostSmoke
    {
        static double playAt = -1;
        static GhostSmoke()
        {
            if (SessionState.GetBool("laowu_smoke", false))
                EditorApplication.update += Tick;
        }
        public static void Run()
        {
            SessionState.SetBool("laowu_smoke", true);
            EditorSceneManager.OpenScene("Assets/Scenes/Main.unity");
            EditorApplication.update += Tick;
            EditorApplication.isPlaying = true;
        }
        static void Tick()
        {
            if (!EditorApplication.isPlaying) return;
            if (playAt < 0) { playAt = EditorApplication.timeSinceStartup; return; }
            if (EditorApplication.timeSinceStartup - playAt < 5.0) return;
            EditorApplication.update -= Tick;
            SessionState.SetBool("laowu_smoke", false);
            var ghost = GameObject.Find("Ghost");
            var canvas = GameObject.Find("Canvas");
            var start = GameObject.Find("Btn_开始游戏");
            bool ok = ghost != null && canvas != null && start != null
                && start.activeInHierarchy;
            if (ghost != null)
            {
                var rends = ghost.GetComponentsInChildren<Renderer>(true);
                Bounds b = rends[0].bounds;
                for (int i = 1; i < rends.Length; i++) b.Encapsulate(rends[i].bounds);
                Debug.Log("[LaowuTrial] smoke ghost bounds=" + b.size
                    + " feetY=" + b.min.y + " pos=" + ghost.transform.position);
            }
            // v2.18 double fear: turn it on, reset both, tick both.
            bool doubleOk = false;
            try
            {
                var game = Object.FindFirstObjectByType<LaowuTrial.Game>();
                var flags = System.Reflection.BindingFlags.NonPublic
                    | System.Reflection.BindingFlags.Instance;
                game.GetType().GetMethod("SetRunDoubleFear", flags)
                    .Invoke(game, new object[] { true });
                game.GetType().GetMethod("ResetGhostToSpawn", flags)
                    .Invoke(game, null);
                var cc = GameObject.Find("Player");
                Vector3 pp = cc != null ? cc.transform.position
                    : Vector3.zero;
                for (int i = 0; i < 3; i++)
                    game.GetType().GetMethod("UpdateGhosts", flags)
                        .Invoke(game, new object[] { pp, 0f, false });
                GameObject ghost2 = null;
                foreach (var go in Resources.FindObjectsOfTypeAll<GameObject>())
                    if (go.name == "Ghost2" && go.scene.IsValid()) ghost2 = go;
                doubleOk = ghost2 != null && ghost2.activeInHierarchy
                    && ghost != null
                    && Vector3.Distance(ghost.transform.position,
                        ghost2.transform.position) > 5f;
                Debug.Log("[LaowuTrial] smoke doubleFear ghost2="
                    + (ghost2 != null)
                    + " active=" + (ghost2 != null && ghost2.activeInHierarchy)
                    + " pos2=" + (ghost2 != null
                        ? ghost2.transform.position.ToString() : "-")
                    + " dist=" + (ghost2 != null && ghost != null
                        ? Vector3.Distance(ghost.transform.position,
                            ghost2.transform.position).ToString("0.0") : "-")
                    + " OK=" + doubleOk);
            }
            catch (System.Exception e)
            {
                Debug.Log("[LaowuTrial] smoke doubleFear EX " + e);
            }
            // v2.18.2 proof: both ghosts side by side, measured
            // vertex heights + facing dot + screenshot; bottle
            // pile gaps + screenshot.
            bool proofOk = false;
            try
            {
                GameObject g2 = null;
                foreach (var go in Resources.FindObjectsOfTypeAll<GameObject>())
                    if (go.name == "Ghost2" && go.scene.IsValid()) g2 = go;
                Vector3 anchor = ghost.transform.position;
                foreach (var g in new[]{ghost, g2})
                {
                    var gcc = g.GetComponent<CharacterController>();
                    if (gcc != null) gcc.enabled = false;
                }
                ghost.transform.position = anchor + new Vector3(-0.75f, 0.02f, 0f);
                ghost.transform.rotation = Quaternion.identity;
                g2.transform.position = anchor + new Vector3(0.75f, 0.02f, 0f);
                g2.transform.rotation = Quaternion.identity;
                Physics.SyncTransforms();
                float[] heights = new float[2]; float[] dots = new float[2];
                var both = new[]{ghost, g2};
                for (int i = 0; i < 2; i++)
                {
                    var mf = both[i].GetComponentInChildren<MeshFilter>(true);
                    var verts = mf.sharedMesh.vertices;
                    float mn = 999f, mx = -999f;
                    foreach (var v in verts)
                    {
                        float y = mf.transform.TransformPoint(v).y;
                        mn = Mathf.Min(mn, y); mx = Mathf.Max(mx, y);
                    }
                    heights[i] = mx - mn;
                    var model = both[i].transform.Find("GhostModel");
                    // v3.40 device-proven: visual front = model local +Z
                    Vector3 front = model.TransformDirection(Vector3.forward);
                    front.y = 0f; front.Normalize();
                    dots[i] = Vector3.Dot(both[i].transform.forward, front);
                    Debug.Log("[LaowuTrial] v2.18.2 proof ghost" + (i+1)
                        + " vertexHeight=" + heights[i].ToString("F3")
                        + " feetY=" + mn.ToString("F3")
                        + " facingDot=" + dots[i].ToString("F3"));
                }
                // bottle gaps: every CorrWine* minY vs floor 0
                int bottles = 0; float maxGap = 0f;
                Vector3 bottleCentre = Vector3.zero;
                foreach (var go in Resources.FindObjectsOfTypeAll<GameObject>())
                {
                    if (!go.scene.IsValid() || !go.name.StartsWith("CorrWine")) continue;
                    var rends = go.GetComponentsInChildren<Renderer>(true);
                    if (rends.Length == 0) continue;
                    Bounds bb = rends[0].bounds;
                    foreach (var r in rends) bb.Encapsulate(r.bounds);
                    bottles++;
                    maxGap = Mathf.Max(maxGap, Mathf.Abs(bb.min.y - 0.005f));
                    if (go.name == "CorrWine_0_0") bottleCentre = bb.center;
                    Debug.Log("[LaowuTrial] v2.18.2 proof bottle " + go.name
                        + " minY=" + bb.min.y.ToString("F3"));
                }
                Debug.Log("[LaowuTrial] v2.18.2 proof bottles=" + bottles
                    + " maxGapFromFloor=" + maxGap.ToString("F3"));
                // screenshots via RT camera + proof light
                var camGo = new GameObject("ProofCam", typeof(Camera));
                var cam = camGo.GetComponent<Camera>();
                cam.fieldOfView = 55f;
                var lightGo = new GameObject("ProofLight", typeof(Light));
                var li = lightGo.GetComponent<Light>();
                li.type = LightType.Point; li.intensity = 60f; li.range = 20f;
                string dir = Application.dataPath + "/../hidden/";
                System.Action<string, Vector3, Vector3> shot =
                    (file, camPos, look) =>
                {
                    camGo.transform.position = camPos;
                    camGo.transform.LookAt(look);
                    lightGo.transform.position = camPos + Vector3.up * 0.5f;
                    var rt = new RenderTexture(900, 1100, 24);
                    cam.targetTexture = rt;
                    cam.Render();
                    RenderTexture.active = rt;
                    var tex = new Texture2D(900, 1100, TextureFormat.RGB24, false);
                    tex.ReadPixels(new Rect(0, 0, 900, 1100), 0, 0);
                    tex.Apply();
                    System.IO.File.WriteAllBytes(dir + file, tex.EncodeToPNG());
                    cam.targetTexture = null; RenderTexture.active = null;
                    Object.DestroyImmediate(rt); Object.DestroyImmediate(tex);
                    Debug.Log("[LaowuTrial] v2.18.2 proof shot " + file);
                };
                shot("proof-2182-ghosts.png",
                    anchor + new Vector3(0f, 1.55f, 4.3f),
                    anchor + new Vector3(0f, 1.0f, 0f));
                if (bottleCentre != Vector3.zero)
                    shot("proof-2182-bottles.png",
                        bottleCentre + new Vector3(0.9f, 0.55f, 0.9f),
                        bottleCentre + new Vector3(0f, -0.03f, 0f));
                proofOk = Mathf.Abs(heights[0] - 2.05f) < 0.02f
                    && Mathf.Abs(heights[1] - 2.05f) < 0.02f
                    && dots[0] > 0.9f && dots[1] > 0.9f
                    && bottles >= 20 && maxGap < 0.03f;
                Debug.Log("[LaowuTrial] v2.18.2 proof OK=" + proofOk);
            }
            catch (System.Exception e)
            {
                Debug.Log("[LaowuTrial] v2.18.2 proof EX " + e);
            }
            ok = ok && doubleOk && proofOk;
            Debug.Log("[LaowuTrial] smoke canvas=" + (canvas != null)
                + " startBtn=" + (start != null && start.activeInHierarchy)
                + " PASS=" + ok);
            EditorApplication.isPlaying = false;
            EditorApplication.Exit(ok ? 0 : 1);
        }
    }
}
