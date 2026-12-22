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
        Text doubleFearLabel;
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
            doubleFear = PlayerPrefs.GetInt("laowu_double_fear", 0) != 0; // v2.18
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
                bool on = ModValue(i);
                // Sub on but master off = armed, not live: dim it
                // so the pause page never lies about the effect.
                bool live = i == 0 ? on : on && modOn;
                string txt = ModNames[i] + "：" + (on ? "开" : "关");
                Color c = live ? new Color(0.55f, 0.95f, 0.55f)
                    : on ? new Color(0.85f, 0.75f, 0.45f)
                    : new Color(0.92f, 0.90f, 0.85f);
                if (modFlowLabels[i] != null)
                { modFlowLabels[i].text = txt; modFlowLabels[i].color = c; }
                if (modPauseLabels[i] != null)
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
            if (ModGhostIgnore && ghostT != null && gNodes.Count > 0)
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
            gAlert = 0f; gCheckSpot = null; gCheckWitnessed = false;
            if (currentSpot != null) currentSpot.witnessed = false;
            HideBreathUI();
            PickPatrolTarget(10f);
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
            rend.receiveShadows = false;
            go.SetActive(false);
            return go;
        }

        void EnsureOutline()
        {
            // v2.18 both twins get an outline.
            if (outlineGo == null && ghostModel != null && gGhostMesh != null)
                outlineGo = MakeOutline(ghostT, gGhostMesh,
                    ghostModel.GetComponentInChildren<Renderer>(true));
            if (outline2Go == null && ghost2Snap != null
                && ghost2Snap.ghostModel != null && ghost2Snap.gGhostMesh != null)
                outline2Go = MakeOutline(ghost2Snap.ghostT,
                    ghost2Snap.gGhostMesh,
                    ghost2Snap.ghostModel.GetComponentInChildren<Renderer>(true));
            if (true) return;
        }
        void EnsureOutlineOld()
        {
            if (outlineGo != null || ghostModel == null || gGhostMesh == null)
                return;
            outlineGo = new GameObject("GhostOutline",
                typeof(MeshFilter), typeof(MeshRenderer));
            outlineGo.transform.SetParent(ghostT, false);
            outlineGo.GetComponent<MeshFilter>().sharedMesh = gGhostMesh;
            var src = ghostModel.GetComponentInChildren<Renderer>(true);
            if (src == null || src.sharedMaterial == null)
            { Destroy(outlineGo); outlineGo = null; return; }
            var mat = new Material(src.sharedMaterial);
            mat.SetFloat("_Surface", 1f);
            mat.SetFloat("_Blend", 0f);
            mat.SetFloat("_ZWrite", 0f);
            mat.SetFloat("_Cull", 1f); // front faces culled: rim only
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
            var rend = outlineGo.GetComponent<MeshRenderer>();
            rend.sharedMaterial = mat;
            rend.shadowCastingMode =
                UnityEngine.Rendering.ShadowCastingMode.Off;
            rend.receiveShadows = false;
            outlineGo.SetActive(false);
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
            Vector3 sp = cam.WorldToScreenPoint(head);
            float w = Screen.width, h = Screen.height;
            if (sp.z < 0f) { sp.x = w - sp.x; sp.y = -sp.y; }
            sp.x = Mathf.Clamp(sp.x, 24f, w - 24f);
            sp.y = Mathf.Clamp(sp.y, 24f, h - 24f);
            float scale = Mathf.Pow(w / 1920f, 0.5f)
                * Mathf.Pow(h / 1080f, 0.5f);
            Vector2 headLocal = new Vector2(
                (sp.x - w * 0.5f) / scale, (sp.y - h * 0.5f) / scale);
            Vector2 topLocal = new Vector2(0f, h * 0.5f / scale);
            dot.GetComponent<RectTransform>().anchoredPosition = headLocal;
            Vector2 delta = topLocal - headLocal;
            var lineRt = line.GetComponent<RectTransform>();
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
            bool show = modOn && modAntenna
                && (state == State.Playing || state == State.Paused)
                && !mapOpen && ghostT != null && antennaRoot != null;
            if (antennaRoot != null) antennaRoot.SetActive(show);
            if (antennaLine2 != null)
                antennaLine2.SetActive(show && Ghost2On);
            if (antennaDot2 != null)
                antennaDot2.SetActive(show && Ghost2On);
            if (!show) return;
            var cam = Camera.main;
            if (cam == null) return;
            DrawAntenna(antennaLine, antennaDot, cam,
                ghostT.position + Vector3.up * (GhostHeight * 0.94f));
            if (Ghost2On && antennaLine2 != null)
                DrawAntenna(antennaLine2, antennaDot2, cam,
                    ghost2Snap.ghostT.position
                        + Vector3.up * (GhostHeight * 0.94f));
            if (true) return;
            Vector3 head = ghostT.position + Vector3.up * (GhostHeight * 0.94f);
            Vector3 sp = cam.WorldToScreenPoint(head);
            float w = Screen.width, h = Screen.height;
            if (sp.z < 0f) { sp.x = w - sp.x; sp.y = -sp.y; }
            sp.x = Mathf.Clamp(sp.x, 24f, w - 24f);
            sp.y = Mathf.Clamp(sp.y, 24f, h - 24f);
            float scale = Mathf.Pow(w / 1920f, 0.5f)
                * Mathf.Pow(h / 1080f, 0.5f);
            Vector2 headLocal = new Vector2(
                (sp.x - w * 0.5f) / scale, (sp.y - h * 0.5f) / scale);
            Vector2 topLocal = new Vector2(0f, h * 0.5f / scale);
            var dotRt = antennaDot.GetComponent<RectTransform>();
            dotRt.anchoredPosition = headLocal;
            Vector2 delta = topLocal - headLocal;
            var lineRt = antennaLine.GetComponent<RectTransform>();
            lineRt.anchoredPosition = headLocal;
            lineRt.sizeDelta = new Vector2(3f, delta.magnitude);
            lineRt.rotation = Quaternion.Euler(0f, 0f,
                -Mathf.Atan2(delta.x, delta.y) * Mathf.Rad2Deg);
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
            selectedDifficulty = idx;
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
                Vector2.zero, new Vector2(420, 96),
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
                Vector2.zero, new Vector2(420, 96),
                () => { flowDiffPanel.SetActive(false);
                        flowMapPanel.SetActive(true);
                        flowMapPanel.transform.SetAsLastSibling(); }, 40);
            // Step 3: Mod.
            flowModPanel = FlowPanel(root, "Mod");
            var xp = flowModPanel.transform;
            for (int i = 0; i < 5; i++)
            {
                int idx = i;
                var btn = MakeButton(xp, ModNames[i],
                    new Vector2(0.5f, 0.76f - i * 0.105f),
                    Vector2.zero, new Vector2(560, 92),
                    () => ToggleMod(idx), 42);
                modFlowLabels[i] = btn.GetComponentInChildren<Text>();
            }
            // v2.18 double fear: independent of Mod master.
            var dfBtn = MakeButton(xp, "双重恐惧",
                new Vector2(0.5f, 0.76f - 5 * 0.105f),
                Vector2.zero, new Vector2(560, 92),
                ToggleDoubleFear, 42);
            doubleFearLabel = dfBtn.GetComponentInChildren<Text>();
            var start = MakeButton(xp, "开始游戏", new Vector2(0.5f, 0.11f),
                new Vector2(240, 0), new Vector2(440, 104), FlowStart, 46, true);
            start.GetComponent<Image>().color =
                new Color(0.35f, 0.07f, 0.07f, 0.85f);
            MakeButton(xp, "返回", new Vector2(0.5f, 0.11f),
                new Vector2(-240, 0), new Vector2(360, 104),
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
            antennaRoot.SetActive(false);
            RefreshModLabels();
        }
    }
}
