using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v2.11 Mod (user order): invincible / ghost ignores /
    // antenna lock / outline. Mod on also reveals the whole
    // hand-drawn map by default - no prompt, no separate
    // toggle; turning Mod off restores the explored sheet
    // exactly (visited[] is never written by Mod).
    public partial class Game
    {
        bool modOn, modInvincible, modGhostIgnore, modAntenna, modOutline;
        bool ModGhostIgnore => modOn && modGhostIgnore;
        bool ModInvincible => modOn && modInvincible;

        GameObject flowMapPanel, flowDiffPanel, flowModPanel;
        GameObject antennaRoot, antennaLine, antennaDot, outlineGo;
        GameObject antennaLine2, antennaDot2, outline2Go; // v2.18
        RectTransform antLineRt, antDotRt, antLine2Rt, antDot2Rt; // v2.40 cache
        Camera mainCamCache;
        Text doubleFearLabel; bool nightmare; Text nightmareLabel; // v2.30
        Text[] modFlowLabels = new Text[5];
        Text[] modPauseLabels = new Text[5];
        static readonly string[] ModNames =
            { "Mod", "无敌", "鬼无视", "锁定天线", "轮廓描边" };

        void LoadMod()
        {
            modOn = PlayerPrefs.GetInt("laowu_mod_on", 0) != 0;
            modInvincible = PlayerPrefs.GetInt("laowu_mod_invincible", 0) != 0;
            modGhostIgnore = PlayerPrefs.GetInt("laowu_mod_ignore", 0) != 0;
            modAntenna = PlayerPrefs.GetInt("laowu_mod_antenna", 0) != 0;
            modOutline = PlayerPrefs.GetInt("laowu_mod_outline", 0) != 0;
            doubleFear = PlayerPrefs.GetInt("laowu_double_fear", 0) != 0; nightmare = PlayerPrefs.GetInt("laowu_nightmare",0)!=0; lookBack = PlayerPrefs.GetInt("laowu_lookback",0)!=0;
        }

        void SaveMod()
        {
            PlayerPrefs.SetInt("laowu_mod_on", modOn ? 1 : 0);
            PlayerPrefs.SetInt("laowu_mod_invincible", modInvincible ? 1 : 0);
            PlayerPrefs.SetInt("laowu_mod_ignore", modGhostIgnore ? 1 : 0);
            PlayerPrefs.SetInt("laowu_mod_antenna", modAntenna ? 1 : 0);
            PlayerPrefs.SetInt("laowu_mod_outline", modOutline ? 1 : 0);
            PlayerPrefs.Save();
        }

        bool ModValue(int i) => i == 0 ? modOn : i == 1 ? modInvincible
            : i == 2 ? modGhostIgnore : i == 3 ? modAntenna : modOutline;

        void ToggleMod(int i)
        {
            if (i < 0 || i > 4) return; // v2.64 out-of-range used to flip outline
            if (i == 0) modOn = !modOn;
            else if (i == 1) modInvincible = !modInvincible;
            else if (i == 2) modGhostIgnore = !modGhostIgnore;
            else if (i == 3) modAntenna = !modAntenna;
            else modOutline = !modOutline;
            // v2.17 pause Mod "wouldn't toggle": sub-toggles used
            // to flip their label while the master stayed off, so
            // nothing actually happened in game. Turning any sub
            // ON now turns the master ON with it - one tap, live.
            // Master OFF still kills every effect, subs remembered.
            if (i > 0 && ModValue(i)) modOn = true;
            SaveMod();
            // Labels FIRST: even if an apply step hiccups, the
            // button the player just tapped visibly flips.
            RefreshModLabels();
            ApplyMod();
            RefreshModLabels();
            Debug.Log("[LaowuTrial] v2.17 toggle mod idx=" + i
                + " state=" + state + " on=" + modOn);
        }

        void RefreshModLabels()
        {
            for (int i = 0; i < 5; i++)
            {
                bool on = ModValue(i); // v2.64 label arrays guarded below
                // Sub on but master off = armed, not live: dim it
                // so the pause page never lies about the effect.
                bool live = i == 0 ? on : on && modOn;
                string txt = ModNames[i] + "：" + (on ? "开" : "关");
                Color c = live ? new Color(0.55f, 0.95f, 0.55f)
                    : on ? new Color(0.85f, 0.75f, 0.45f)
                    : new Color(0.92f, 0.90f, 0.85f);
                if (modFlowLabels != null && i < modFlowLabels.Length
                    && modFlowLabels[i] != null) // v2.64
                { modFlowLabels[i].text = txt; modFlowLabels[i].color = c; }
                if (modPauseLabels != null && i < modPauseLabels.Length
                    && modPauseLabels[i] != null)
                { modPauseLabels[i].text = txt; modPauseLabels[i].color = c; }
            }
            if (doubleFearLabel != null) // v2.18
            {
                doubleFearLabel.text = "双重恐惧：" + (doubleFear ? "开" : "关");
                doubleFearLabel.color = doubleFear
                    ? new Color(0.95f, 0.45f, 0.40f)
                    : new Color(0.92f, 0.90f, 0.85f);
            }
        }

        void ApplyMod()
        {
            // Whole map while Mod is on; explored progress untouched.
            if (handMap != null)
            {
                handMap.showAll = modOn;
                handMap.SetVerticesDirty();
            }
            if (mapBtn != null) mapBtn.SetActive(hasMap || modOn);
            if (mapOpen) RefreshMap();
            // She drops you the moment ghost-ignore switches on,
            // whatever she was doing (chase / cabinet / search).
            if (ModGhostIgnore && ghostT != null && gNodes != null && gNodes.Count > 0) // v2.49
            {
                DropGhostAggro();
                if (Ghost2On && activeGhostIdx == 0)
                { SwapGhosts(); DropGhostAggro(); SwapGhosts(); } // v2.18
            }
            EnsureOutline();
            if (outlineGo != null)
                outlineGo.SetActive(modOn && modOutline); // live, pause included
            if (outline2Go != null)
                outline2Go.SetActive(modOn && modOutline && Ghost2On); // v2.18
            // Antenna live in pause too: toggling it on the pause
            // page shows the line immediately, not after resume.
            if (antennaRoot != null)
                antennaRoot.SetActive(modOn && modAntenna
                    && (state == State.Playing || state == State.Paused)
                    && !mapOpen);
            Debug.Log("[LaowuTrial] v2.11 mod on=" + modOn
                + " invincible=" + modInvincible + " ignore=" + modGhostIgnore
                + " antenna=" + modAntenna + " outline=" + modOutline);
        }

        void DropGhostAggro()
        {
            if (gState != GhostState.Chase
                && gState != GhostState.CheckCabinet
                && gState != GhostState.Search
                && gState != GhostState.Investigate) return;
            gAlert = 0f; CancelCabinetCheck(); // v3.07
            if (currentSpot != null) currentSpot.witnessed = false;
            HideBreathUI();
            PickPatrolTarget(10f);
        }

        void ToggleNightmare(){ nightmare=!nightmare; PlayerPrefs.SetInt("laowu_nightmare",nightmare?1:0); PlayerPrefs.Save(); RefreshModLabels(); ApplyNightmare(); SpawnNightmareBlood(); } // v2.57 blood follows toggle
        // v2.38: single ambient truth - light events and the
        // nightmare toggle must restore the same base.
        Color AmbientNow() => nightmare
            ? new Color(0.055f, 0.03f, 0.035f) : ambientBase;
        bool bloodSpawned; bool bloodNightmare;
        GameObject bloodRoot; Material[] bloodMats; Mesh[] bloodMeshes; // v3.19
        // v2.93 blood: 23 ready-made textures mixed (Kenney
        // Splat CC0 x12, Liquid Splatter CC0, TobiasM CC0,
        // Alexander123 CC0, johndh CC-BY x7, ExileGL CC0),
        // tiled flush onto the real wall/floor boxes in ~2.6m
        // tiles, merged per texture. Nightmare: walls 3 layers
        // + floors 2 = almost everything covered. Normal: ~1/5
        // of tiles, 1 layer. No floating quads in mid-air.
        void SpawnNightmareBlood()
        {
            if (allObjects == null || allObjects.Length == 0) return;
            if (bloodSpawned && bloodNightmare == nightmare) return;
            if (bloodRoot != null) Destroy(bloodRoot);
            if (bloodMats != null)
                foreach (var m in bloodMats) if (m != null) Destroy(m);
            if (bloodMeshes != null) // v3.19 no mesh leak
                foreach (var mm in bloodMeshes) if (mm != null) Destroy(mm);
            bloodRoot = null; bloodMats = null; bloodMeshes = null;
            bloodSpawned = false;
            // v3.37 runtime URP Lit transparent variant is stripped
            // from the build: tiles rendered as opaque blue-grey
            // slabs (device screenshot). Sprites/Default always
            // alpha-blends; dark tint keeps it dried-blood, not
            // bright self-lit.
            var sh = Shader.Find("Sprites/Default");
            if (sh == null) return;
            var texs = new System.Collections.Generic.List<Texture2D>();
            var tints = new System.Collections.Generic.List<Color>();
            var rng = new System.Random(nightmare ? 666 : 42);
            // v2.94: b00-b07 ambientCG Leaking CC0 real scans
            // dyed dark dried blood + feathered alpha edges;
            // b15-b22 johndh/ExileGL. Kenney cartoon splats out.
            int[] bloodIdx = {0,1,2,3,4,5,6,7,15,16,17,18,19,20,21,22};
            foreach (int i in bloodIdx)
            {
                var t = Resources.Load<Texture2D>(
                    "Blood/b" + i.ToString("00"));
                if (t == null) continue;
                t.wrapMode = TextureWrapMode.Clamp; // no repeat cut
                texs.Add(t);
                float v = 0.75f + 0.35f * (float)rng.NextDouble();
                tints.Add(new Color(v * 0.42f, v * 0.10f, v * 0.10f,
                    nightmare ? 0.96f : 0.90f)); // v3.37 dark dried blood
            }
            if (texs.Count == 0) return;
            bloodSpawned = true; bloodNightmare = nightmare;
            bloodRoot = new GameObject("BloodRoot");
            var mats = new Material[texs.Count]; bloodMats = mats;
            bloodMeshes = new Mesh[texs.Count]; // v3.19
            var verts = new System.Collections.Generic.List<Vector3>[texs.Count];
            var uvs = new System.Collections.Generic.List<Vector2>[texs.Count];
            var norms = new System.Collections.Generic.List<Vector3>[texs.Count];
            var tris = new System.Collections.Generic.List<int>[texs.Count];
            for (int i = 0; i < texs.Count; i++)
            {
                mats[i] = new Material(sh);
                mats[i].mainTexture = texs[i];
                mats[i].color = tints[i];
                if (mats[i].HasProperty("_BaseMap"))
                    mats[i].SetTexture("_BaseMap", texs[i]);
                if (mats[i].HasProperty("_BaseColor"))
                    mats[i].SetColor("_BaseColor", tints[i]);
                if (mats[i].HasProperty("_Surface"))
                    mats[i].SetFloat("_Surface", 1f); // transparent
                if (mats[i].HasProperty("_Blend"))
                    mats[i].SetFloat("_Blend", 0f);
                if (mats[i].HasProperty("_ZWrite"))
                    mats[i].SetFloat("_ZWrite", 0f);
                if (mats[i].HasProperty("_Smoothness"))
                    mats[i].SetFloat("_Smoothness", 0.38f); // wet sheen
                if (mats[i].HasProperty("_Metallic"))
                    mats[i].SetFloat("_Metallic", 0f);
                mats[i].renderQueue = 3000;
                mats[i].EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                verts[i] = new System.Collections.Generic.List<Vector3>();
                uvs[i] = new System.Collections.Generic.List<Vector2>();
                norms[i] = new System.Collections.Generic.List<Vector3>();
                tris[i] = new System.Collections.Generic.List<int>();
            }
            int tiles = 0;
            // v3.40 NO SQUARE GRID: splats scatter over the whole
            // face - random centre/size/aspect/360 rotation,
            // overlapping across old cell boundaries. Each quad
            // is clipped to the face rectangle (UV interpolated)
            // so nothing ever protrudes past the wall/floor.
            void Splat(Vector3 c, Vector3 right, Vector3 up,
                float halfW, float halfH, float off)
            {
                int ti = rng.Next(texs.Count);
                float ou = rng.Next(2) == 0 ? 1f : 0f;
                float ov = rng.Next(2) == 0 ? 1f : 0f;
                float su = ou > 0.5f ? -1f : 1f;
                float sv = ov > 0.5f ? -1f : 1f;
                float w = nightmare
                    ? 1.3f + 2.3f * (float)rng.NextDouble()
                    : 0.9f + 1.3f * (float)rng.NextDouble();
                float h = w * (0.6f + 0.8f * (float)rng.NextDouble());
                float cu = ((float)rng.NextDouble() * 2f - 1f) * halfW;
                float cv = ((float)rng.NextDouble() * 2f - 1f) * halfH;
                float rot = (float)rng.NextDouble() * Mathf.PI * 2f;
                float cr = Mathf.Cos(rot), sr = Mathf.Sin(rot);
                var pts = new System.Collections.Generic.List<Vector3>();
                var puv = new System.Collections.Generic.List<Vector2>();
                float[] cx = { -0.5f, 0.5f, 0.5f, -0.5f };
                float[] cy = { -0.5f, -0.5f, 0.5f, 0.5f };
                for (int k = 0; k < 4; k++)
                {
                    float lx = cx[k] * w, ly = cy[k] * h;
                    pts.Add(new Vector3(
                        lx * cr - ly * sr + cu,
                        lx * sr + ly * cr + cv, 0f));
                    puv.Add(new Vector2(ou + su * (cx[k] + 0.5f),
                        ov + sv * (cy[k] + 0.5f)));
                }
                for (int plane = 0; plane < 4 && pts.Count > 0; plane++)
                {
                    int axis = plane / 2;
                    float sign = plane % 2 == 0 ? 1f : -1f;
                    float lim = axis == 0 ? halfW : halfH;
                    var np = new System.Collections.Generic.List<Vector3>();
                    var nu = new System.Collections.Generic.List<Vector2>();
                    for (int i = 0; i < pts.Count; i++)
                    {
                        int j = (i + pts.Count - 1) % pts.Count;
                        Vector3 cur = pts[i], prv = pts[j];
                        float vc = sign * (axis == 0 ? cur.x : cur.y);
                        float vp = sign * (axis == 0 ? prv.x : prv.y);
                        bool inc = vc >= -lim, inp = vp >= -lim;
                        if (inc != inp)
                        {
                            float t = (-lim - vp) / (vc - vp);
                            np.Add(Vector3.Lerp(prv, cur, t));
                            nu.Add(Vector2.Lerp(puv[j], puv[i], t));
                        }
                        if (inc) { np.Add(cur); nu.Add(puv[i]); }
                    }
                    pts = np; puv = nu;
                }
                if (pts.Count < 3) return;
                Vector3 nrm = Vector3.Cross(right, up).normalized;
                int baseIdx = verts[ti].Count;
                for (int i = 0; i < pts.Count; i++)
                {
                    verts[ti].Add(c + right * pts[i].x
                        + up * pts[i].y + nrm * off);
                    uvs[ti].Add(puv[i]);
                    norms[ti].Add(nrm);
                }
                for (int i = 1; i + 1 < pts.Count; i++)
                {
                    tris[ti].Add(baseIdx);
                    tris[ti].Add(baseIdx + i + 1);
                    tris[ti].Add(baseIdx + i);
                }
                tiles++;
            }
            void Scatter(Vector3 c, Vector3 right, Vector3 up,
                float halfW, float halfH, bool wallFace)
            {
                float area = 4f * halfW * halfH;
                float density = nightmare
                    ? (wallFace ? 0.55f : 0.45f) : 0.06f;
                float want = area * density;
                int count = (int)want
                    + (rng.NextDouble() < want - (int)want ? 1 : 0);
                if (nightmare) count = Mathf.Max(2, count);
                for (int i = 0; i < count; i++)
                    Splat(c, right, up, halfW, halfH,
                        0.008f + 0.012f * (float)rng.NextDouble());
            }
            foreach (var go in allObjects)
            {
                if (go == null) continue;
                string n = go.name;
                bool isWall = n == "Wall" || n == "DoorWall"
                    || n == "Lintel" || n == "B2Wall" || n == "B2Lintel";
                bool isFloor = n == "Floor" || n == "B2Floor";
                if (!isWall && !isFloor) continue;
                Vector3 c = go.transform.position;
                Vector3 sc = go.transform.lossyScale;
                if (sc.x < 0.05f || sc.z < 0.05f) continue;
                if (isFloor)
                {
                    // right=forward, up=right: normal +Y (v3.39)
                    Scatter(new Vector3(c.x, c.y + sc.y * 0.5f, c.z),
                        Vector3.forward, Vector3.right,
                        sc.z * 0.5f, sc.x * 0.5f, false);
                }
                else
                {
                    bool alongX = sc.x >= sc.z;
                    float len = alongX ? sc.x : sc.z;
                    float thick = alongX ? sc.z : sc.x;
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float face = side * thick * 0.5f;
                        Vector3 tc = alongX
                            ? new Vector3(c.x, c.y, c.z + face)
                            : new Vector3(c.x + face, c.y, c.z);
                        Vector3 right = alongX
                            ? Vector3.right * side
                            : Vector3.forward * -side;
                        Scatter(tc, right, Vector3.up,
                            len * 0.5f, sc.y * 0.5f, true);
                    }
                }
            }
            for (int i = 0; i < texs.Count; i++)
            {
                if (verts[i].Count == 0) continue;
                var mesh = new Mesh(); bloodMeshes[i] = mesh; // v3.19
                mesh.indexFormat =
                    UnityEngine.Rendering.IndexFormat.UInt32;
                mesh.SetVertices(verts[i]);
                mesh.SetUVs(0, uvs[i]);
                mesh.SetNormals(norms[i]);
                mesh.SetTriangles(tris[i], 0);
                mesh.RecalculateBounds();
                var go = new GameObject("BloodMerged" + i,
                    typeof(MeshFilter), typeof(MeshRenderer));
                go.transform.SetParent(bloodRoot.transform, false);
                go.GetComponent<MeshFilter>().sharedMesh = mesh;
                var rend = go.GetComponent<MeshRenderer>();
                rend.sharedMaterial = mats[i];
                rend.shadowCastingMode =
                    UnityEngine.Rendering.ShadowCastingMode.Off;
                rend.receiveShadows = true; // v2.94 lit
            }
            Debug.Log("[LaowuTrial] v3.40 blood scatter nightmare=" + nightmare
                + " textures=" + texs.Count + " tiles=" + tiles);
        }
        void ApplyNightmare()
        {
            RenderSettings.ambientLight = AmbientNow();
            if (nightmareLabel != null)
            {
                nightmareLabel.text = "噩梦模式：" + (nightmare ? "开" : "关");
                nightmareLabel.color = nightmare
                    ? new Color(0.95f, 0.45f, 0.40f)
                    : new Color(0.92f, 0.90f, 0.85f);
            }
        }
        void ToggleDoubleFear()
        {
            doubleFear = !doubleFear;
            PlayerPrefs.SetInt("laowu_double_fear", doubleFear ? 1 : 0);
            PlayerPrefs.Save();
            RefreshModLabels();
            Debug.Log("[LaowuTrial] v2.18 toggle doubleFear=" + doubleFear); MenuDualGhost(doubleFear); // v2.25
        }

        GameObject MakeOutline(Transform parent, Mesh mesh, Renderer src)
        {
            if (parent == null || mesh == null) return null; // v2.64
            var go = new GameObject("GhostOutline",
                typeof(MeshFilter), typeof(MeshRenderer));
            go.transform.SetParent(parent, false);
            go.GetComponent<MeshFilter>().sharedMesh = mesh;
            if (src == null || src.sharedMaterial == null)
            { Destroy(go); return null; }
            var mat = new Material(src.sharedMaterial);
            mat.SetFloat("_Surface", 1f);
            mat.SetFloat("_Blend", 0f);
            mat.SetFloat("_ZWrite", 0f);
            mat.SetFloat("_Cull", 1f);
            if (mat.HasProperty("_ZTest")) mat.SetFloat("_ZTest", 8f);
            if (mat.HasProperty("_Smoothness"))
                mat.SetFloat("_Smoothness", 0f);
            mat.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            mat.renderQueue =
                (int)UnityEngine.Rendering.RenderQueue.Transparent + 2;
            if (mat.HasProperty("_BaseColor"))
                mat.SetColor("_BaseColor", new Color(0.85f, 0.08f, 0.05f, 0.38f));
            if (mat.HasProperty("_Color"))
                mat.SetColor("_Color", new Color(0.85f, 0.08f, 0.05f, 0.38f));
            var rend = go.GetComponent<MeshRenderer>();
            rend.sharedMaterial = mat;
            rend.shadowCastingMode =
                UnityEngine.Rendering.ShadowCastingMode.Off;
            rend.receiveShadows = true; // v2.94 lit
            go.SetActive(false);
            return go;
        }

        void EnsureOutline()
        {
            // v2.18 both twins get an outline.
            if (outlineGo == null && ghostT != null && ghostModel != null && gGhostMesh != null) // v2.49
                outlineGo = MakeOutline(ghostT, gGhostMesh,
                    ghostModel.GetComponentInChildren<Renderer>(true));
            if (outline2Go == null && ghost2Snap != null && ghost2Snap.ghostT != null) // v3.27 adopt clone
            {
                var clonedOl = ghost2Snap.ghostT.Find("GhostOutline");
                if (clonedOl != null) outline2Go = clonedOl.gameObject;
            }
            if (outline2Go == null && ghost2Snap != null && ghost2Snap.ghostT != null
                && ghost2Snap.ghostModel != null && ghost2Snap.gGhostMesh != null) // v2.49
                outline2Go = MakeOutline(ghost2Snap.ghostT,
                    ghost2Snap.gGhostMesh,
                    ghost2Snap.ghostModel.GetComponentInChildren<Renderer>(true));
        }

        void SyncOutline(GameObject go, Transform model)
        {
            if (go == null || !go.activeSelf || model == null) return;
            go.transform.localPosition = model.localPosition;
            go.transform.localRotation = model.localRotation;
            go.transform.localScale = model.localScale * 1.05f;
        }

        void DrawAntenna(GameObject line, GameObject dot, Camera cam,
            Vector3 head)
        {
            if (cam == null || line == null || dot == null) return; // v2.49
            if (float.IsNaN(head.x) || float.IsNaN(head.y)
                || float.IsNaN(head.z)) return; // v2.64
            Vector3 sp = cam.WorldToScreenPoint(head);
            if (float.IsNaN(sp.x) || float.IsNaN(sp.y)) return; // v2.64
            float w = Screen.width, h = Screen.height;
            if (w <= 0f || h <= 0f) return; // v2.49
            if (sp.z < 0f) { sp.x = w - sp.x; sp.y = -sp.y; }
            sp.x = Mathf.Clamp(sp.x, 24f, w - 24f);
            sp.y = Mathf.Clamp(sp.y, 24f, h - 24f);
            float scale = Mathf.Pow(w / 1920f, 0.5f)
                * Mathf.Pow(h / 1080f, 0.5f);
            Vector2 headLocal = new Vector2(
                (sp.x - w * 0.5f) / scale, (sp.y - h * 0.5f) / scale);
            Vector2 topLocal = new Vector2(0f, h * 0.5f / scale);
            var dotRt = line == antennaLine ? antDotRt : antDot2Rt;
            var lineRt = line == antennaLine ? antLineRt : antLine2Rt;
            if (dotRt == null || lineRt == null) return; // v2.40
            dotRt.anchoredPosition = headLocal;
            Vector2 delta = topLocal - headLocal;
            lineRt.anchoredPosition = headLocal;
            lineRt.sizeDelta = new Vector2(3f, delta.magnitude);
            lineRt.rotation = Quaternion.Euler(0f, 0f,
                -Mathf.Atan2(delta.x, delta.y) * Mathf.Rad2Deg);
        }

        // Antenna: thin red line from top-centre of the screen
        // to a red dot on her head, always shown while enabled,
        // whatever the view does (behind = clamped to the edge).
        void UpdateModOverlay()
        {
            SyncOutline(outlineGo, ghostModel); // v2.18
            if (Ghost2On) SyncOutline(outline2Go, ghost2Snap.ghostModel);
            // v2.90 no Mod overlays over capture/faint/exit演出
            bool cutsceneBusy = captureBusy || faintBusy || doorOpening;
            bool show = modOn && modAntenna && !cutsceneBusy
                && (state == State.Playing || state == State.Paused)
                && !mapOpen && ghostT != null && antennaRoot != null;
            bool showOutline = modOn && modOutline && !cutsceneBusy
                && (state == State.Playing || state == State.Paused); // v3.36
            if (outlineGo != null && outlineGo.activeSelf != showOutline)
                outlineGo.SetActive(showOutline);
            bool showOutline2 = showOutline && Ghost2On;
            if (outline2Go != null && outline2Go.activeSelf != showOutline2)
                outline2Go.SetActive(showOutline2);
            // v2.49: SetActive only on change (was every frame x3)
            if (antennaRoot != null && antennaRoot.activeSelf != show)
                antennaRoot.SetActive(show);
            bool show2 = show && Ghost2On;
            if (antennaLine2 != null && antennaLine2.activeSelf != show2)
                antennaLine2.SetActive(show2);
            if (antennaDot2 != null && antennaDot2.activeSelf != show2)
                antennaDot2.SetActive(show2);
            if (!show) return;
            if (mainCamCache == null) mainCamCache = Camera.main; // v2.40
            var cam = mainCamCache;
            if (cam == null) return;
            DrawAntenna(antennaLine, antennaDot, cam,
                ghostT.position + Vector3.up * (GhostHeight * 0.94f));
            if (Ghost2On && antennaLine2 != null && ghost2Snap.ghostT != null)
                DrawAntenna(antennaLine2, antennaDot2, cam,
                    ghost2Snap.ghostT.position
                        + Vector3.up * (GhostHeight * 0.94f));
        }

        // ---------- new-game flow: map -> difficulty -> Mod ----------
        void OpenNewGameFlow()
        {
            if (menuTransition) return;
            flowDiffPanel.SetActive(false);
            flowModPanel.SetActive(false);
            menuPanel.SetActive(false); // v2.25 buttons swap in place
            flowMapPanel.SetActive(true);
            flowMapPanel.transform.SetAsLastSibling();
        }

        void FlowPickMap(int m)
        {
            SelectMap(m);
            flowMapPanel.SetActive(false);
            flowDiffPanel.SetActive(true);
            flowDiffPanel.transform.SetAsLastSibling();
        }

        void FlowPickDifficulty(int idx)
        {
            selectedDifficulty = Mathf.Clamp(idx, 0,
                DifficultyPresets.Length - 1); // v2.49
            flowDiffPanel.SetActive(false);
            RefreshModLabels();
            flowModPanel.SetActive(true);
            flowModPanel.transform.SetAsLastSibling();
        }

        void FlowStart()
        {
            flowModPanel.SetActive(false);
            StartNewGame();
        }

        GameObject FlowPanel(Transform root, string title)
        {
            var panel = MakePanel(root, new Color(0.01f, 0.01f, 0.02f, 0f)); // v2.25 no popup
            MakeText(panel.transform, title, 72, new Vector2(0.5f, 0.84f),
                Vector2.zero, new Vector2(1000, 110),
                TextAnchor.MiddleCenter, true);
            panel.SetActive(false);
            return panel;
        }

        void BuildModUI(Transform root)
        {
            // Step 1: map, names only.
            flowMapPanel = FlowPanel(root, "选地图");
            var mp = flowMapPanel.transform;
            MakeButton(mp, "地窖", new Vector2(0.5f, 0.58f),
                Vector2.zero, new Vector2(560, 120),
                () => FlowPickMap(0), 52, true);
            MakeButton(mp, "深窖", new Vector2(0.5f, 0.42f),
                Vector2.zero, new Vector2(560, 120),
                () => FlowPickMap(1), 52, true);
            MakeButton(mp, "返回", new Vector2(0f, 1f),
                new Vector2(230, -68), new Vector2(420, 96), // v3.22 on-screen
                () => { flowMapPanel.SetActive(false); menuPanel.SetActive(true); }, 40);
            // Step 2: difficulty, names only.
            flowDiffPanel = FlowPanel(root, "选难度");
            var dp = flowDiffPanel.transform;
            for (int i = 0; i < 4; i++)
            {
                int idx = i;
                MakeButton(dp, DifficultyPresets[i].name,
                    new Vector2(0.5f, 0.66f - i * 0.145f),
                    Vector2.zero, new Vector2(560, 112),
                    () => FlowPickDifficulty(idx), 48, true);
            }
            MakeButton(dp, "返回", new Vector2(0f, 1f),
                new Vector2(230, -68), new Vector2(420, 96), // v3.22
                () => { flowDiffPanel.SetActive(false);
                        flowMapPanel.SetActive(true);
                        flowMapPanel.transform.SetAsLastSibling(); }, 40);
            // Step 3: Mod. v2.93 two columns (user order): left
            // Mod toggles, right mode adjusts; nothing overlaps.
            flowModPanel = FlowPanel(root, "Mod");
            var xp = flowModPanel.transform;
            for (int i = 0; i < 5; i++)
            {
                int idx = i;
                var btn = MakeButton(xp, ModNames[i],
                    new Vector2(0.27f, 0.72f - i * 0.115f),
                    Vector2.zero, new Vector2(520, 92),
                    () => ToggleMod(idx), 42);
                modFlowLabels[i] = btn.GetComponentInChildren<Text>();
            }
            var dfBtn = MakeButton(xp, "双重恐惧",
                new Vector2(0.73f, 0.72f),
                Vector2.zero, new Vector2(520, 92),
                ToggleDoubleFear, 42);
            doubleFearLabel = dfBtn.GetComponentInChildren<Text>();
            var nmBtn = MakeButton(xp, "噩梦模式",
                new Vector2(0.73f, 0.72f - 0.115f),
                Vector2.zero, new Vector2(520, 92),
                ToggleNightmare, 42);
            nightmareLabel = nmBtn.GetComponentInChildren<Text>();
            var lbBtn = MakeButton(xp, "回头模式",
                new Vector2(0.73f, 0.72f - 0.23f),
                Vector2.zero, new Vector2(520, 92),
                ToggleLookBack, 42);
            lookBackLabel = lbBtn.GetComponentInChildren<Text>();
            RefreshLookBackLabel();
            ApplyNightmare();
            var start = MakeButton(xp, "开始游戏", new Vector2(0.73f, 0.11f),
                Vector2.zero, new Vector2(520, 104), FlowStart, 46, true);
            start.GetComponent<Image>().color =
                new Color(0.35f, 0.07f, 0.07f, 0.85f);
            MakeButton(xp, "返回", new Vector2(0.27f, 0.11f),
                Vector2.zero, new Vector2(520, 104),
                () => { flowModPanel.SetActive(false);
                        flowDiffPanel.SetActive(true);
                        flowDiffPanel.transform.SetAsLastSibling(); }, 40);
            // Pause-page Mod toggles (left column, live apply).
            // v2.17: raised to the top of the pause panel with
            // explicit raycast/interactable so nothing built later
            // (map/flow/antenna/crosshair layers) can eat the tap,
            // and every toggle applies in-game immediately.
            if (pausePanel != null)
            {
                var pp = pausePanel.transform;
                var modTitle = MakeText(pp, "Mod", 40,
                    new Vector2(0.14f, 0.80f),
                    Vector2.zero, new Vector2(360, 60));
                modTitle.transform.SetAsLastSibling();
                for (int i = 0; i < 5; i++)
                {
                    int idx = i;
                    var btn = MakeButton(pp, ModNames[i],
                        new Vector2(0.14f, 0.70f - i * 0.105f),
                        Vector2.zero, new Vector2(400, 84),
                        () => ToggleMod(idx), 36);
                    btn.interactable = true;
                    btn.GetComponent<Image>().raycastTarget = true;
                    btn.transform.SetAsLastSibling();
                    modPauseLabels[i] = btn.GetComponentInChildren<Text>();
                }
                var modNote = MakeText(pp, "点子项自动开总开关",
                    26, new Vector2(0.14f, 0.20f),
                    Vector2.zero, new Vector2(400, 50));
                modNote.color = new Color(0.75f, 0.72f, 0.66f);
                modNote.transform.SetAsLastSibling();
            }
            // Antenna overlay (topmost, never blocks touches).
            antennaRoot = new GameObject("Antenna", typeof(RectTransform));
            antennaRoot.transform.SetParent(root, false);
            var art = antennaRoot.GetComponent<RectTransform>();
            art.anchorMin = Vector2.zero; art.anchorMax = Vector2.one;
            art.offsetMin = art.offsetMax = Vector2.zero;
            antennaLine = new GameObject("AntennaLine",
                typeof(RectTransform), typeof(Image));
            antennaLine.transform.SetParent(antennaRoot.transform, false);
            var lrt = antennaLine.GetComponent<RectTransform>();
            lrt.anchorMin = lrt.anchorMax = new Vector2(0.5f, 0.5f);
            lrt.pivot = new Vector2(0.5f, 0f);
            var lineImg = antennaLine.GetComponent<Image>();
            lineImg.color = new Color(0.90f, 0.08f, 0.06f, 0.95f);
            lineImg.raycastTarget = false;
            antennaDot = new GameObject("AntennaDot",
                typeof(RectTransform), typeof(Image));
            antennaDot.transform.SetParent(antennaRoot.transform, false);
            var drt = antennaDot.GetComponent<RectTransform>();
            drt.anchorMin = drt.anchorMax = new Vector2(0.5f, 0.5f);
            drt.sizeDelta = new Vector2(16f, 16f);
            var dotImg = antennaDot.GetComponent<Image>();
            dotImg.color = new Color(0.90f, 0.08f, 0.06f, 1f);
            dotImg.raycastTarget = false;
            // v2.18 second antenna for the twin.
            antennaLine2 = Instantiate(antennaLine, antennaRoot.transform);
            antennaLine2.name = "AntennaLine2";
            antennaDot2 = Instantiate(antennaDot, antennaRoot.transform);
            antennaDot2.name = "AntennaDot2";
            antLineRt = antennaLine.GetComponent<RectTransform>(); // v2.40
            antDotRt = antennaDot.GetComponent<RectTransform>();
            antLine2Rt = antennaLine2.GetComponent<RectTransform>();
            antDot2Rt = antennaDot2.GetComponent<RectTransform>();
            antennaRoot.SetActive(false);
            RefreshModLabels();
        }
    }
}
