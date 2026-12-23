using System.Collections;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace LaowuTrial
{
    public partial class Game : MonoBehaviour
    {
        enum State { Menu, Playing, Paused, Won, Caught, GameOver }
        State state = State.Menu;

        CharacterController cc;
        Transform camT;
        Light flash;
        GameObject doorPivot;
        GameObject[] keys;
        // v0.4 openable crates: lid hinge pivot + state per crate
        class CrateState { public string name; public Transform root, pivot; public Vector3 axis; public bool opened, opening; public Collider col; }
        System.Collections.Generic.List<CrateState> crates = new System.Collections.Generic.List<CrateState>();
        // v0.5 openable cabinet doors / drawers (model's own nodes)
        class Openable { public Transform root, part; public Renderer rend; public bool isDrawer, opened, moving; // v2.42 rend cached
            public Quaternion closedRot, openRot; public Vector3 closedPos, openPos; public GameObject item; }
        System.Collections.Generic.List<Openable> openables = new System.Collections.Generic.List<Openable>();
        GameObject[] books;
        // name, pivot, locked?, opened?, moving?, unlocked? (repeat open/close)
        (string name, Transform pivot, bool locked, bool opened, bool moving, bool unlocked)[] doors;
        AudioSource bgmSrc, ambSrc, sfxSrc;
        AudioClip[] steps;
        AudioClip pickupClip, doorClip, creakClip;
        // v0.4.1 scare triggers: each fires once per run at a place.
        AudioClip screamClip, stingerClip, babyCryClip, breathingClip;
        AudioClip[] playerScreams; // v2.4 two male despair screams, alternating
        AudioClip ghostDryClip, ghostEchoClip;
        AudioSource breathSrc;
        bool screamDone, stingerDone, babyCryDone, babyCry2Done, ghostDone;

        float yaw, pitch, vy;
        bool crouch, doorOpening;
        int keysHeld;
        int booksGot;
        float stepDist;
        int stepIdx;
        float bobPhase, bobAmp, camBaseH = 1.62f;
        // v1.4 FPS: true average over a 0.5s unscaled window (old
        // per-frame EMA converged faster at higher fps and froze in
        // pause). Shared ray buffer: no RaycastAll allocations.
        int fpsFrames; float fpsWindow, interactTimer;
        GameObject[] allObjects;
        readonly RaycastHit[] rayBuf = new RaycastHit[64];
        float[] wallHitBuf; // v2.41 hearing scratch (Ghost.cs)

        // touch
        int moveFinger = -1, lookFinger = -1;
        Vector2 moveOrigin, moveVec, lookSmooth;
        Vector2 mouseLast; bool mouseLook;

        GameObject menuPanel, winPanel, caughtPanel, hudPanel, takeBtn, joyBase, joyKnob;
        RectTransform joyBaseRt, joyKnobRt; // v2.50 cache
        // v2.17 held crowbar + table flashlight
        GameObject dropBtn, heldCrowbar, tableFlashGo; Light tableFlash; bool hasFlashlight; Vector3 tableFlashPos; AudioClip metalClip;
        Text fpsText, hintText, countText, takeLabel;
        float hintUntil;

        void Awake()
        {
            Application.targetFrameRate = 60;
            QualitySettings.vSyncCount = 0;
            // v0.2 P0: touches must NOT emulate a mouse. With simulation on, the
            // desktop mouse-look below also ran on phones: mousePosition jumps
            // between fingers, so joystick movement fed yaw (screen turned /
            // tilted with the stick) and move+look together twitched/jumped.
            Input.simulateMouseWithTouches = false;
            Input.multiTouchEnabled = true;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            // v2.58: a missing scene node must never kill Awake
            // before BuildUI (scene renders, no menu/HUD = dead).
            var player = GameObject.Find("Player");
            cc = player != null
                ? player.GetComponent<CharacterController>() : null;
            if (cc == null) Debug.LogError("[LaowuTrial] v2.58 Player/cc missing");
            camT = Camera.main != null ? Camera.main.transform : null;
            if (camT == null) Debug.LogError("[LaowuTrial] v2.58 Camera.main missing");
            var flashGo = GameObject.Find("Flashlight");
            flash = flashGo != null ? flashGo.GetComponent<Light>() : null;
            if (flash == null) Debug.LogError("[LaowuTrial] v2.58 Flashlight missing");
            // v0.7 complete cellar: 8 books, 4 keys, 30 room doors
            // (4 locked), discovered by name prefix from the scene.
            books = new GameObject[8];
            for (int i = 0; i < 8; i++) books[i] = GameObject.Find("Book" + (i + 1));
            keys = new GameObject[4];
            for (int i = 0; i < 4; i++) keys[i] = GameObject.Find("Key" + (i + 1));
            doorPivot = GameObject.Find("DoorPivot");
            allObjects = FindObjectsByType<GameObject>(FindObjectsSortMode.None)
                ?? System.Array.Empty<GameObject>(); // v2.58
            var doorList = new System.Collections.Generic.List<(string, Transform, bool, bool, bool, bool)>();
            foreach (var go in allObjects)
            {
                if (go == null) continue; // v2.58
                if (go.name.StartsWith("DoorLocked_"))
                    doorList.Add((go.name, go.transform, true, false, false, false));
                else if (go.name.StartsWith("Door_"))
                    doorList.Add((go.name, go.transform, false, false, false, true));
            }
            doors = doorList.ToArray();
            Debug.Log("[LaowuTrial] v1.3 doors=" + doors.Length);

            // Crates: build a hinge pivot at the lid's back top edge.
            // Model local: long axis x, latch/front +z, hinge z=-0.196,
            // lid top y~0.32 (raw units, crate root is uniformly scaled).
            foreach (var crateGo in allObjects) // v1.4 one scene scan, reused
            {
                if (crateGo == null) continue; // v2.58
                if (!crateGo.name.StartsWith("Crate_")) continue;
                string crateName = crateGo.name;
                Transform lid = null, latch = null;
                foreach (var tr in crateGo.GetComponentsInChildren<Transform>(true))
                {
                    if (tr.name.Contains("lid")) lid = tr;
                    if (tr.name.Contains("latch")) latch = tr;
                }
                if (lid == null) continue;
                var pivot = new GameObject(crateName + "LidPivot");
                pivot.transform.position = crateGo.transform.TransformPoint(new Vector3(0, 0.32f, -0.196f));
                // v2.99 parent to crate so grounding/B2 relocation
                // moves lid with body (was orphaned, lid floated).
                pivot.transform.SetParent(crateGo.transform, true);
                lid.SetParent(pivot.transform, true);
                if (latch != null) latch.SetParent(pivot.transform, true);
                crates.Add(new CrateState {
                    name = crateName, root = crateGo.transform, pivot = pivot.transform,
                    axis = crateGo.transform.TransformDirection(Vector3.right),
                    col = crateGo.GetComponent<Collider>() });
            }
            // Cabinets/drawers: every door/drawer node is its own
            // openable. Doors rotate on the model's hinge node, drawers
            // slide out along local +z. No colliders on parts: opening
            // never blocks the player.
            foreach (var rootGo in allObjects)
            {
                if (rootGo == null) continue; // v2.58
                if (!rootGo.name.StartsWith("Drawer_")
                    && !rootGo.name.StartsWith("Painted_")) continue;
                string rootName = rootGo.name;
                foreach (var tr in rootGo.GetComponentsInChildren<Transform>(true))
                {
                    bool isDrawer = tr.name.Contains("_drawer");
                    if (!isDrawer && !tr.name.Contains("_door")) continue;
                    var o = new Openable { root = rootGo.transform, part = tr, rend = tr.GetComponent<Renderer>(), isDrawer = isDrawer,
                        closedRot = tr.localRotation, closedPos = tr.localPosition };
                    // Right-hinge doors swing +100, left-hinge -100 (outward).
                    o.openRot = o.closedRot * Quaternion.Euler(0, tr.localPosition.x > 0 ? 100f : -100f, 0);
                    o.openPos = o.closedPos + new Vector3(0, 0, 0.30f);
                    // Inside prop (some compartments empty): editor
                    // names it Inside_<part> under the cabinet root.
                    foreach (var ch in rootGo.GetComponentsInChildren<Transform>(true))
                        if (ch.name == "Inside_" + tr.name) o.item = ch.gameObject;
                    if (o.item != null)
                    {
                        o.item.SetActive(false);
                        if (isDrawer) o.item.transform.SetParent(tr, true); // rides the drawer
                    }
                    openables.Add(o);
                }
            }

            // v1.3 preset 0 (v1.2 layout) until a run starts/continues;
            // crate-hidden items stay hidden until the lid opens.
            ApplyPreset(0);

            bgmSrc = MakeSource(0.32f, true);
            ambSrc = MakeSource(0.10f, true);
            sfxSrc = MakeSource(0.6f, false);
            bgmSrc.clip = Resources.Load<AudioClip>("Audio/bgm");
            ambSrc.clip = Resources.Load<AudioClip>("Audio/ambient");
            steps = new[]
            {
                Resources.Load<AudioClip>("Audio/step1"),
                Resources.Load<AudioClip>("Audio/step2"),
                Resources.Load<AudioClip>("Audio/step3"),
            };
            pickupClip = Resources.Load<AudioClip>("Audio/pickup");
            doorClip = Resources.Load<AudioClip>("Audio/door-open");
            creakClip = Resources.Load<AudioClip>("Audio/door-creak");
            screamClip = Resources.Load<AudioClip>("Audio/ghost-scream"); // v2.4 distorted, non-human
            playerScreams = new[]
            {
                Resources.Load<AudioClip>("Audio/player-scream1"),
                Resources.Load<AudioClip>("Audio/player-scream2"),
            };
            stingerClip = Resources.Load<AudioClip>("Audio/stinger");
            babyCryClip = Resources.Load<AudioClip>("Audio/babycry");
            breathingClip = Resources.Load<AudioClip>("Audio/breathing");
            ghostDryClip = Resources.Load<AudioClip>("Audio/ghostbreath");
            ghostEchoClip = Resources.Load<AudioClip>("Audio/ghostbreath-echo");
            breathSrc = MakeSource(0.75f, false); // close-ear, non-positional
            InitAudio(); // v1.1 layers/ducking/positional rules (Audio.cs)
            if (bgmSrc.clip) bgmSrc.Play();
            if (ambSrc.clip) ambSrc.Play();

            LoadSettings();          // v1.0 fps/sens/volume/flashlight + save info
            ApplySettings(false);
            InitEvents(); // v2.38 capture scene ambient before nightmare tint (BuildUI)
            BuildUI();
            InitHiding();
            UpdateCount();
            InitGhost();
            InitCross(); // v2.13 random crate
            InitNoise(); // v2.14 trash + radio
            InitB2(); // v2.15
            InitHeld217();
            ApplyMod(); // v2.11 outline/map reveal state
            InitMenuFlow();          // v1.0 menu first frame (or pending replay)
        }

        AudioSource MakeSource(float vol, bool loop)
        {
            // v2.0.1 hotfix: each source gets its OWN child object.
            // Unity allows only ONE AudioLowPassFilter per GameObject;
            // with every source on Bootstrap, InitAudio's 2nd filter
            // AddComponent returned null and Awake died on the NRE
            // before BuildUI - scene rendered, no menu/HUD, no move.
            var go = new GameObject("AudioSrc");
            go.transform.SetParent(transform, false);
            var s = go.AddComponent<AudioSource>();
            if (s == null) return null; // v2.71 callers already guard
            s.volume = float.IsNaN(vol) || float.IsInfinity(vol)
                ? 0.5f : Mathf.Clamp01(vol); // v2.58
            s.loop = loop; s.playOnAwake = false;
            return s;
        }

        // ---------- UI ----------
        Font F() => Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        // v2.3 horror display font for title/menu buttons:
        // Xiangcui Chaoxisong W40 (Miiiller, SIL OFL 1.1),
        // subset to menu/title glyphs. Falls back to built-in.
        Font horrorFont;
        Font HF()
        {
            if (horrorFont == null)
                horrorFont = Resources.Load<Font>("Fonts/horror");
            return horrorFont != null ? horrorFont : F();
        }

        Text MakeText(Transform parent, string txt, int size, Vector2 anchor, Vector2 pos, Vector2 sizeDelta, TextAnchor align = TextAnchor.MiddleCenter, bool horror = false)
        {
            // v2.71 NaN layout values poison RectTransform (invisible
            // text that can never come back); sanitize at the factory.
            if (float.IsNaN(anchor.x) || float.IsNaN(anchor.y)) anchor = new Vector2(0.5f, 0.5f);
            anchor.x = Mathf.Clamp01(anchor.x); anchor.y = Mathf.Clamp01(anchor.y);
            if (float.IsNaN(pos.x) || float.IsNaN(pos.y)) pos = Vector2.zero;
            if (float.IsNaN(sizeDelta.x) || float.IsNaN(sizeDelta.y)
                || sizeDelta.x < 0f || sizeDelta.y < 0f)
                sizeDelta = new Vector2(Mathf.Abs(sizeDelta.x), Mathf.Abs(sizeDelta.y));
            if (float.IsNaN(sizeDelta.x)) sizeDelta.x = 200f;
            if (float.IsNaN(sizeDelta.y)) sizeDelta.y = 60f;
            size = Mathf.Clamp(size, 8, 200);
            var go = new GameObject("Text", typeof(RectTransform), typeof(Text));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = rt.anchorMax = anchor; rt.anchoredPosition = pos; rt.sizeDelta = sizeDelta;
            var t = go.GetComponent<Text>();
            t.font = horror ? HF() : F(); t.text = txt ?? ""; t.fontSize = size; t.alignment = align; // v2.71
            t.color = new Color(0.92f, 0.90f, 0.85f);
            t.raycastTarget = false;
            return t;
        }

        Button MakeButton(Transform parent, string label, Vector2 anchor, Vector2 pos, Vector2 sizeDelta, UnityEngine.Events.UnityAction onClick, int fontSize = 34, bool horror = false)
        {
            var go = new GameObject("Btn_" + label, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = rt.anchorMax = anchor; rt.anchoredPosition = pos; rt.sizeDelta = sizeDelta;
            var btnImg = go.GetComponent<Image>(); // v2.71
            if (btnImg != null) btnImg.color = new Color(0f, 0f, 0f, 0.45f);
            var btn = go.GetComponent<Button>();
            if (btn != null && onClick != null) btn.onClick.AddListener(onClick); // v2.71 null listener throws
            MakeText(go.transform, label, fontSize, new Vector2(0.5f, 0.5f), Vector2.zero, sizeDelta, TextAnchor.MiddleCenter, horror);
            return btn;
        }

        GameObject MakePanel(Transform parent, Color color)
        {
            var go = new GameObject("Panel", typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = rt.offsetMax = Vector2.zero;
            var panelImg = go.GetComponent<Image>(); // v2.71
            if (panelImg != null)
                panelImg.color = float.IsNaN(color.a) ? Color.black : color;
            return go;
        }

        void BuildUI()
        {
            var canvasGo = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            var canvas = canvasGo.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = canvasGo.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.matchWidthOrHeight = 0.5f;
            if (FindFirstObjectByType<EventSystem>() == null)
                new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));

            var root = canvasGo.transform;
            fpsText = MakeText(root, "60 FPS", 26, new Vector2(0f, 1f), new Vector2(90, -34), new Vector2(170, 44), TextAnchor.MiddleLeft);
            hintText = MakeText(root, "", 34, new Vector2(0.5f, 0.72f), Vector2.zero, new Vector2(1400, 110));
            hintText.horizontalOverflow = HorizontalWrapMode.Wrap; // v2.55 long hints wrap
            hintText.verticalOverflow = VerticalWrapMode.Overflow;
            countText = MakeText(root, "书 0/8", 30, new Vector2(1f, 1f), new Vector2(-230, -34), new Vector2(420, 44), TextAnchor.MiddleRight);

            // HUD
            hudPanel = new GameObject("HUD", typeof(RectTransform));
            hudPanel.transform.SetParent(root, false);
            var hudRt = hudPanel.GetComponent<RectTransform>();
            hudRt.anchorMin = Vector2.zero; hudRt.anchorMax = Vector2.one;
            hudRt.offsetMin = hudRt.offsetMax = Vector2.zero;

            joyBase = new GameObject("JoyBase", typeof(RectTransform), typeof(Image));
            joyBase.transform.SetParent(hudPanel.transform, false);
            joyBase.GetComponent<Image>().color = new Color(1, 1, 1, 0.10f);
            joyBase.GetComponent<Image>().raycastTarget = false;
            joyBase.GetComponent<RectTransform>().sizeDelta = new Vector2(240, 240);
            joyKnob = new GameObject("JoyKnob", typeof(RectTransform), typeof(Image));
            joyKnob.transform.SetParent(hudPanel.transform, false);
            joyKnob.GetComponent<Image>().color = new Color(1, 1, 1, 0.22f);
            joyKnob.GetComponent<Image>().raycastTarget = false;
            joyKnob.GetComponent<RectTransform>().sizeDelta = new Vector2(105, 105);
            joyBase.SetActive(false); joyKnob.SetActive(false);

            MakeButton(hudPanel.transform, "蹲", new Vector2(0, 0), new Vector2(120, 330), new Vector2(140, 140),
                () => { if (hidePhase == 0 && !captureBusy && !faintBusy && !doorOpening) crouch = !crouch; }); // v2.86
            MakeButton(hudPanel.transform, "灯", new Vector2(1, 0), new Vector2(-130, 150), new Vector2(150, 150),
                () => { if (hidePhase == 0 && !captureBusy && !faintBusy && !doorOpening && hasFlashlight && flash != null) flash.enabled = !flash.enabled; }); // v2.86
            takeBtn = MakeButton(hudPanel.transform, "拿起", new Vector2(0.5f, 0), new Vector2(0, 200), new Vector2(420, 130), Interact, 42).gameObject;
            takeBtn.GetComponent<Image>().color = new Color(0f, 0f, 0f, 0.68f);
            takeLabel = takeBtn.GetComponentInChildren<Text>();
            takeBtn.SetActive(false);
            dropBtn = MakeButton(hudPanel.transform, "丢弃", new Vector2(0.5f, 0), new Vector2(0, 62), new Vector2(300, 92), DropCrowbar217, 38).gameObject;
            dropBtn.GetComponent<Image>().color = new Color(0f,0f,0f,0.68f);
            dropBtn.SetActive(false);
            // v1.0 pause (settings / save & menu / quit from inside a run)
            MakeButton(hudPanel.transform, "暂停", new Vector2(0.5f, 1f),
                new Vector2(0, -48), new Vector2(150, 76), OpenPause, 34);

            // Menu / settings / about (v1.0, Menu.cs)
            BuildMenu(root);
            BuildSettings(root);
            BuildAbout(root);
            BuildStatsPage(root); // v1.7 lifetime records (Stats.cs)

            // Win
            winPanel = MakePanel(root, new Color(0.02f, 0.03f, 0.02f, 0.82f));
            MakeText(winPanel.transform, "你逃出来了", 110, new Vector2(0.5f, 0.70f), Vector2.zero, new Vector2(1100, 160), TextAnchor.MiddleCenter, true);
            winStats = MakeText(winPanel.transform, "", 40, new Vector2(0.5f, 0.46f),
                Vector2.zero, new Vector2(1300, 190));
            winStats.lineSpacing = 1.35f;
            winStats.horizontalOverflow = HorizontalWrapMode.Wrap; // v2.55
            winStats.verticalOverflow = VerticalWrapMode.Overflow;
            MakeButton(winPanel.transform, "再来一局", new Vector2(0.5f, 0.26f), new Vector2(-270, 0), new Vector2(460, 120),
                ReplaySameDifficulty, 44);
            MakeButton(winPanel.transform, "返回主菜单", new Vector2(0.5f, 0.26f), new Vector2(270, 0), new Vector2(460, 120),
                () => SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex), 44);

            // Caught / game over (v0.9 lives): title + lives left,
            // restart button only when the last life is gone.
            caughtPanel = MakePanel(root, new Color(0.05f, 0.0f, 0.0f, 0.88f));
            caughtTitle = MakeText(caughtPanel.transform, "她抓到你了", 110, new Vector2(0.5f, 0.70f), Vector2.zero, new Vector2(1100, 160), TextAnchor.MiddleCenter, true);
            caughtSub = MakeText(caughtPanel.transform, "", 44, new Vector2(0.5f, 0.595f), Vector2.zero, new Vector2(900, 70));
            caughtStats = MakeText(caughtPanel.transform, "", 40, new Vector2(0.5f, 0.46f),
                Vector2.zero, new Vector2(1300, 190));
            caughtStats.lineSpacing = 1.35f;
            caughtStats.horizontalOverflow = HorizontalWrapMode.Wrap; // v2.55
            caughtStats.verticalOverflow = VerticalWrapMode.Overflow;
            caughtBtn = MakeButton(caughtPanel.transform, "再来一局", new Vector2(0.5f, 0.26f), new Vector2(-270, 0), new Vector2(460, 120),
                ReplaySameDifficulty, 44).gameObject;
            caughtMenuBtn = MakeButton(caughtPanel.transform, "返回主菜单", new Vector2(0.5f, 0.26f), new Vector2(270, 0), new Vector2(460, 120),
                () => SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex), 44).gameObject;
            BuildPause(root);
            BuildMap(root); // v1.3 plane map (Map.cs)
            BuildModUI(root); // v2.11 flow + Mod + antenna
            BuildCrosshair(root);
            BuildCrossUI(root); // v2.13 // v2.12 crosshair + hang lamps
            // FPS/hint/count ride above every panel (raycast off).
            fpsText.transform.SetAsLastSibling();
            hintText.transform.SetAsLastSibling();
            countText.transform.SetAsLastSibling();
        }

        void AddHold(Button btn, System.Action<bool> set)
        {
            var trigger = btn.gameObject.AddComponent<EventTrigger>();
            var down = new EventTrigger.Entry { eventID = EventTriggerType.PointerDown };
            down.callback.AddListener(_ => set(true));
            var up = new EventTrigger.Entry { eventID = EventTriggerType.PointerUp };
            up.callback.AddListener(_ => set(false));
            // v2.10 audit: sliding the finger off a hold button
            // must release it (stuck sprint / stuck breath-hold).
            var exit = new EventTrigger.Entry { eventID = EventTriggerType.PointerExit };
            exit.callback.AddListener(_ => set(false));
            trigger.triggers.Add(down); trigger.triggers.Add(up);
            trigger.triggers.Add(exit);
        }

        void SetState(State s)
        {
            state = s;
            // v2.10 audit: never carry a held button across states
            // (pause while holding, lift finger, resume = stuck).
            if (s != State.Playing) { breathHeld = false; }
            // v2.76: a finger lifted while paused/menu never gets
            // its Ended event (HandleTouch not running) - clear
            // touch roles or the joystick sticks on resume.
            if (s != State.Playing)
            {
                moveFinger = -1; lookFinger = -1;
                moveVec = Vector2.zero; lookSmooth = Vector2.zero;
                if (joyBase != null) joyBase.SetActive(false);
                if (joyKnob != null) joyKnob.SetActive(false);
            }
            if (s != State.Playing && mapOpen)
            { mapOpen = false; if (mapPanel != null) mapPanel.SetActive(false); }
            // v2.58: panels may not exist if BuildUI hiccuped;
            // state/timeScale must still land.
            if (menuPanel != null) menuPanel.SetActive(s == State.Menu);
            if (winPanel != null) winPanel.SetActive(s == State.Won);
            if (caughtPanel != null) caughtPanel.SetActive(s == State.Caught || s == State.GameOver);
            if (pausePanel != null) pausePanel.SetActive(s == State.Paused);
            Time.timeScale = s == State.Paused ? 0f : 1f;
            if (s == State.Playing && playStartTime < 0f) playStartTime = Time.time;
            if (hudPanel != null) hudPanel.SetActive(s == State.Playing);
            if (countText != null) countText.gameObject.SetActive(s == State.Playing || s == State.Paused);
        }

        void ShowHint(string txt, float seconds = 2.2f)
        {
            if (hintText == null) return; // v2.55
            hintText.text = txt ?? "";
            hintUntil = Time.time + Mathf.Clamp(
                float.IsNaN(seconds) ? 2.2f : seconds, 0.1f, 30f);
        }

        // Nearest interactable: book / key / door. One button, label follows.
        string nearKind; int nearIdx = -1;
        void RefreshInteract(Vector3 p)
        {
            nearKind = null; nearIdx = -1;
            if (takeBtn == null || takeLabel == null) return; // v2.59
            if (hidePhase == 2)
            {
                nearKind = "exitcabinet";
                takeBtn.SetActive(true);
                takeLabel.text = "出来";
                return;
            }
            if (hidePhase != 0) { takeBtn.SetActive(false); return; }
            // v0.4: pickup radius 2.3m let players loot through a closed
            // crate/wall. Items now need 1.6m AND clear line of sight from
            // the camera (any collider in between blocks the prompt).
            // v2.0 audit fix: ONE nearest-distance competition for
            // every prompt. The old code reset the door reach to
            // 2.0m after a pickup was found, so a farther door /
            // cabinet door stole the prompt from a nearer book.
            float best = 1.6f; // pickup reach; promptDist = chosen dist
            float promptDist = float.MaxValue;
            for (int i = 0; books != null && i < books.Length; i++) // v2.59
            {
                if (books[i] == null || !books[i].activeSelf) continue;
                float d = Vector3.Distance(p, books[i].transform.position);
                if (d < best && d < promptDist && HasLineOfSight(books[i].transform.position, books[i].transform)) { promptDist = d; nearKind = "book"; nearIdx = i; }
            }
            for (int i = 0; keys != null && i < keys.Length; i++) // v2.59
            {
                if (keys[i] == null || !keys[i].activeSelf) continue;
                float d = Vector3.Distance(p, keys[i].transform.position);
                if (d < best && d < promptDist && HasLineOfSight(keys[i].transform.position, keys[i].transform)) { promptDist = d; nearKind = "key"; nearIdx = i; }
            }
            if (mapItem != null && mapItem.activeSelf && !hasMap)
            {
                float d = Vector3.Distance(p, mapItem.transform.position);
                if (d < best && d < promptDist && HasLineOfSight(mapItem.transform.position, mapItem.transform))
                { promptDist = d; nearKind = "map"; nearIdx = 0; }
            }
            if (CrossAvailable() && crossGo != null) // v2.13
            {
                float d = Vector3.Distance(p, crossGo.transform.position);
                if (d < 1.8f && d < promptDist
                    && HasLineOfSight(crossGo.transform.position, crossGo.transform))
                { promptDist = d; nearKind = "cross"; nearIdx = 0; }
            }
            if (!hasFlashlight && tableFlashGo != null)
            {
                float d = Vector3.Distance(p, tableFlashPos);
                // v2.73: no grabbing the flashlight through a wall
                if (d < 2.0f && d < promptDist
                    && HasLineOfSight(tableFlashPos,
                        tableFlashGo.transform))
                { promptDist = d; nearKind = "flashlight"; nearIdx = 0; }
            }
            if (CrowbarAvailable() && crowbarGo != null) // v2.15
            {
                float d = Vector3.Distance(p, crowbarGo.transform.position);
                if (d < 1.9f && d < promptDist
                    && HasLineOfSight(crowbarGo.transform.position, crowbarGo.transform))
                { promptDist = d; nearKind = "crowbar"; nearIdx = 0; }
            }
            for (int ci = 0; ci < crates.Count; ci++) // v2.42 no IndexOf
            {
                var crate = crates[ci];
                if (crate == null || crate.root == null
                    || crate.opened || crate.opening) continue; // v2.59
                Vector3 cp = crate.root.position + Vector3.up * 0.4f;
                float d = Vector3.Distance(p, cp);
                // v0.4.1 ROOT CAUSE of "crate cannot open": cp is INSIDE
                // the crate collider, so the LOS ray always hit the
                // crate itself first and the prompt never appeared (only
                // opened crates were exempt). Ignore the target crate's
                // own collider; walls/other furniture still block.
                if (d < 2.2f && d < promptDist && HasLineOfSight(cp, crate.root))
                { promptDist = d; nearKind = "crate"; nearIdx = ci; }
            }
            // Gothic cabinet hiding: wins over cabinet/room doors,
            // never over a book/key/crate prompt.
            if (nearKind == null)
            {
                int hs = NearestHideSpot(p);
                if (hs >= 0) { nearKind = "hide"; nearIdx = hs; promptDist = 0f; }
            }
            // Drawer/painted doors: 2.0m reach, only when nearer
            // than the current prompt, never over crate/hide.
            if (nearKind != "crate" && nearKind != "hide")
            {
                for (int i = 0; i < openables.Count; i++)
                {
                    var o = openables[i];
                    if (o == null || o.moving || o.part == null) continue; // v2.59
                    Vector3 tp = o.rend != null ? o.rend.bounds.center
                        : o.part.position; // v2.42 cached
                    float d = Vector3.Distance(p, tp);
                    if (d < 2.0f && d < promptDist && HasLineOfSight(tp, o.root)) { promptDist = d; nearKind = "openable"; nearIdx = i; }
                }
            }
            // Room doors: 2.0m reach, same nearest rule (v2.0).
            if (nearKind != "crate" && nearKind != "hide")
            {
                for (int i = 0; doors != null && i < doors.Length; i++) // v2.59
                {
                    if (doors[i].moving || doors[i].pivot == null) continue; // v0.5 doors toggle open/close
                    Vector3 dp = doors[i].pivot.childCount > 0
                        ? doors[i].pivot.GetChild(0).position : doors[i].pivot.position;
                    float d = Vector3.Distance(p, dp);
                    // v2.73: no opening room doors through walls
                    if (d < 2.0f && d < promptDist
                        && HasLineOfSight(dp, doors[i].pivot))
                    { promptDist = d; nearKind = "door"; nearIdx = i; }
                }
            }
            if (takeBtn.activeSelf != (nearKind != null)) // v2.42
                takeBtn.SetActive(nearKind != null);
            string label = null;
            if (nearKind == "hide") label = "躲进柜子";
            else if (nearKind == "openable" && nearIdx >= 0
                && nearIdx < openables.Count)
                label = openables[nearIdx].isDrawer
                    ? (openables[nearIdx].opened ? "推回抽屉" : "拉开抽屉")
                    : (openables[nearIdx].opened ? "关上柜门" : "打开柜门");
            else if (nearKind == "crate") label = "打开箱子";
            else if (nearKind == "flashlight") label = "拿起手电筒";
            else if (nearKind == "crowbar") label = "拿起撬杠";
            else if (nearKind == "cross") label = "拿起十字架";
            else if (nearKind == "book") label = "拿起旧书";
            else if (nearKind == "key") label = "拿起钥匙";
            else if (nearKind == "map") label = "拿起那张纸";
            else if (nearKind == "door" && nearIdx >= 0
                && nearIdx < doors.Length)
                label = doors[nearIdx].locked && !doors[nearIdx].unlocked && keysHeld == 0
                    ? "锁住了" : doors[nearIdx].opened ? "关门" : "开门";
            if (label != null && takeLabel.text != label)
                takeLabel.text = label; // v2.42 no 15Hz text reset
        }

        bool HasLineOfSight(Vector3 target, Transform ignoreRoot = null)
        {
            if (camT == null) return true; // v2.59 no camera: don't block prompts
            Vector3 from = camT.position;
            Vector3 to = target + Vector3.up * 0.15f;
            // Blocked by any collider that is not the player itself and
            // not part of the target (the target point sits inside its
            // own collider, so it must never block itself).
            float losDist = Vector3.Distance(from, to); // v2.59
            if (losDist < 0.001f) return true;
            int hitCount = Physics.RaycastNonAlloc(from, (to - from) / losDist,
                rayBuf, losDist);
            for (int hi = 0; hi < hitCount; hi++)
            {
                var hit = rayBuf[hi];
                if (hit.collider == cc) continue;
                if (ignoreRoot != null && (hit.collider.transform == ignoreRoot
                    || hit.collider.transform.IsChildOf(ignoreRoot))) continue;
                bool openedCrate = false;
                foreach (var crate in crates)
                    if (crate.opened && hit.collider == crate.col) openedCrate = true;
                if (!openedCrate) return false;
            }
            return true;
        }

        void Interact()
        {
            interactTimer = 0f; // v1.4 prompt refreshes next frame
            if (cc == null) return; // v2.59
            // v2.80: no looting / cabinet entry mid-演出; the
            // prompt button could still be tapped during the
            // exit-door climb or a faint.
            if (state != State.Playing || mapOpen || doorOpening
                || captureBusy || faintBusy) return;
            RefreshInteract(cc.transform.position); // v3.32 no stale target
            if (nearKind == "hide" && nearIdx >= 0 && nearIdx < hideSpots.Count) EnterCabinet(hideSpots[nearIdx]); // v2.42
            else if (nearKind == "exitcabinet") ExitCabinet();
            else if (nearKind == "openable" && nearIdx >= 0 && nearIdx < openables.Count
                && !openables[nearIdx].moving) // v2.46
            {
                GhostNoise(cc.transform.position, 7f); // v1.6 crate/cabinet
                StartCoroutine(ToggleOpenable(openables[nearIdx]));
            }
            else if (nearKind == "crate" && nearIdx >= 0 && nearIdx < crates.Count
                && !crates[nearIdx].opened && !crates[nearIdx].opening) // v2.46
            {
                GhostNoise(cc.transform.position, 7f); // v1.6 crate/cabinet
                StartCoroutine(OpenCrate(crates[nearIdx]));
            }
            else if (nearKind == "flashlight") TakeFlashlight217();
            else if (nearKind == "crowbar") { TakeCrowbar(); ShowHeldCrowbar217(true); } // v2.15
            else if (nearKind == "cross") TakeCross(); // v2.13
            else if (nearKind == "book" && nearIdx >= 0 && nearIdx < books.Length
                && books[nearIdx] != null && books[nearIdx].activeSelf
                && !collectedBooks[nearIdx]) // v2.46 no double-count
            {
                var b = books[nearIdx];
                foreach (var col in b.GetComponentsInChildren<Collider>(true)) col.enabled = false;
                b.SetActive(false);
                GhostNoise(cc.transform.position, 6f); // v1.6 pickup
                booksGot++;
                AddLifetime("laowu_stat_books"); // v1.7
                collectedBooks[nearIdx] = true;
                UpdateCount();
                SaveProgress();
                PlayPositional(pickupClip, b.transform.position + Vector3.up * 0.3f,
                    0.35f, 1f, 8f, 1.0f, false);
                if (booksGot >= 8)
                {
                    // v2.6 exact prompt; she only roams more and
                    // moves a touch faster, she does not get fiercer.
                    ShowHint("她貌似觉察到了什么，我要快点离开这", 4.5f);
                    // v2.59: ghost2 may not be built yet; picking
                    // the nearer twin must not crash on book 8.
                    Transform nearGhost = ghostT;
                    if (Ghost2On && ghost2Snap != null
                        && ghost2Snap.ghostT != null
                        && (nearGhost == null
                            || Vector3.Distance(ghost2Snap.ghostT.position, cc.transform.position)
                               < Vector3.Distance(nearGhost.position, cc.transform.position)))
                        nearGhost = ghost2Snap.ghostT;
                    PlayGhostBreath((nearGhost != null
                        ? nearGhost.position : cc.transform.position)
                        + Vector3.up * 1.65f);
                    DuckFor(4f, 0.25f);
                }
            }
            else if (nearKind == "key" && nearIdx >= 0 && nearIdx < keys.Length
                && keys[nearIdx] != null && keys[nearIdx].activeSelf
                && !collectedKeys[nearIdx]) // v2.46 no double-count
            {
                GhostNoise(cc.transform.position, 6f); // v1.6 pickup
                collectedKeys[nearIdx] = true;
                keysHeld++;
                foreach (var col in keys[nearIdx].GetComponentsInChildren<Collider>(true)) col.enabled = false;
                keys[nearIdx].SetActive(false);
                UpdateCount();
                SaveProgress();
                PlayPositional(pickupClip, keys[nearIdx].transform.position + Vector3.up * 0.3f,
                    0.35f, 1f, 8f, 1.25f, false);
            }
            else if (nearKind == "map" && mapItem != null)
            {
                hasMap = true;
                foreach (var col in mapItem.GetComponentsInChildren<Collider>(true)) col.enabled = false;
                mapItem.SetActive(false);
                if (mapBtn != null) mapBtn.SetActive(true);
                GhostNoise(cc.transform.position, 4.5f); // v1.6 map pickup
                PlayPositional(pickupClip, mapItem.transform.position + Vector3.up * 0.3f,
                    0.35f, 1f, 8f, 0.9f, false);
                SaveProgress();
            }
            else if (nearKind == "door" && doors != null && nearIdx >= 0 && nearIdx < doors.Length
                && doors[nearIdx].pivot != null && !doors[nearIdx].moving) // v2.51 tuple: pivot is the null check
            {
                var d = doors[nearIdx];
                if (d.locked && !d.unlocked)
                {
                    if (keysHeld == 0) { ShowHint("锁住了"); return; }
                    keysHeld--; // one key per locked room (4 keys, 4 locks, no softlock)
                    doors[nearIdx].unlocked = true;
                    UpdateCount();
                    SaveProgress();
                }
                bool opening = !d.opened;
                GhostNoise(d.pivot.position, 8f); // v1.6 room door
                if (opening) OnPlayerOpenedDoor(d.pivot.position, d.name); // v2.84
                doors[nearIdx].opened = opening;
                doors[nearIdx].moving = true;
                StartCoroutine(SwingDoor(nearIdx, opening));
            }
            if (takeBtn != null) takeBtn.SetActive(false); // v2.59
        }

        IEnumerator OpenCrate(CrateState crate)
        {
            if (crate == null || crate.opened || crate.opening) yield break; // v2.46
            crate.opening = true;
            PlayPositional(creakClip, crate.root.position + Vector3.up * 0.4f,
                0.50f, 1.5f, 18f, 0.8f);
            // Reveal the preset item (book or key) as the lid lifts.
            if (crateItems.TryGetValue(crate.name, out var crateItem))
            {
                // v2.59: preset index bounds before any array hit
                bool isBook = crateItem.kind == "book";
                var arr = isBook ? books : keys;
                var gotArr = isBook ? collectedBooks : collectedKeys;
                if (arr != null && gotArr != null && crateItem.idx >= 0
                    && crateItem.idx < arr.Length
                    && crateItem.idx < gotArr.Length)
                {
                    var go = arr[crateItem.idx];
                    if (go != null && !gotArr[crateItem.idx]) go.SetActive(true);
                }
            }
            float t = 0;
            // v0.5 105deg: lid leans back past vertical so the mouth is
            // fully clear (80deg left the lid hanging over the opening,
            // blocking view/access). Crates sit 28cm hinge-to-wall;
            // lid back-lean is sin(15deg)*0.70m=0.18m, never hits wall.
            while (t < 1f)
            {
                if (crate.pivot == null) // v2.59 destroyed mid-open
                { crate.opening = false; yield break; }
                t += Time.deltaTime / 0.9f;
                float ang = -105f * Mathf.SmoothStep(0, 1, Mathf.Clamp01(t));
                crate.pivot.rotation = Quaternion.AngleAxis(ang, crate.axis);
                yield return null;
            }
            crate.opened = true; crate.opening = false;
            PlayPositional(doorClip, crate.root.position + Vector3.up * 0.4f,
                0.20f, 1.5f, 14f, 0.7f); // lid settles
            // Lower the crate collider to the box body so the player can
            // lean over the open crate; lid no longer blocks movement.
            var box = crate.col as BoxCollider;
            if (box != null)
            {
                var size = box.size; var center = box.center;
                center.y -= size.y * 0.22f; size.y *= 0.56f;
                box.size = size; box.center = center;
            }
        }

        IEnumerator ToggleOpenable(Openable o)
        {
            if (o == null || o.moving || o.part == null) yield break; // v2.46
            o.moving = true;
            bool opening = !o.opened;
            var partRend = o.rend; // v2.46 cached at build (v2.42)
            Vector3 partPos = partRend != null ? partRend.bounds.center : o.part.position;
            PlayPositional(creakClip, partPos, o.isDrawer ? 0.30f : 0.45f,
                1.5f, 18f, o.isDrawer ? 1.15f : (opening ? 0.95f : 1.05f));
            if (o.item != null) o.item.SetActive(opening); // inside: some empty, some item
            float t = 0;
            Quaternion fromR = o.part.localRotation;
            Vector3 fromP = o.part.localPosition;
            while (t < 1f)
            {
                if (o.part == null) { o.moving = false; yield break; } // v2.59
                t += Time.deltaTime / 0.7f;
                float k = Mathf.SmoothStep(0, 1, Mathf.Clamp01(t));
                if (o.isDrawer) o.part.localPosition = Vector3.Lerp(fromP, opening ? o.openPos : o.closedPos, k);
                else o.part.localRotation = Quaternion.Slerp(fromR, opening ? o.openRot : o.closedRot, k);
                yield return null;
            }
            o.opened = opening; o.moving = false;
        }

        // v0.5 repeat open/close: pivots start at identity (closed),
        // open is -100deg yaw. Animate to the absolute target each time.
        IEnumerator SwingDoor(int idx, bool opening)
        {
            if (doors == null || idx < 0 || idx >= doors.Length
                || doors[idx].pivot == null) yield break; // v2.51
            var pivot = doors[idx].pivot;
            Vector3 doorPos = pivot.childCount > 0
                ? pivot.GetChild(0).position : pivot.position;
            PlayPositional(creakClip, doorPos, opening ? 0.55f : 0.50f,
                1.5f, 18f, opening ? 0.95f : 1.05f);
            float t = 0;
            Quaternion from = pivot.rotation;
            Quaternion to = opening ? Quaternion.Euler(0, -100f, 0) : Quaternion.identity;
            while (t < 1f)
            {
                if (pivot == null) // v2.59 destroyed mid-swing
                { doors[idx].moving = false; yield break; }
                t += Time.deltaTime / 1.1f;
                pivot.rotation = Quaternion.Slerp(from, to, Mathf.SmoothStep(0, 1, Mathf.Clamp01(t)));
                yield return null;
            }
            if (pivot != null) pivot.rotation = to; // v2.59
            doors[idx].moving = false;
            Vector3 latchPos = pivot.childCount > 0
                ? pivot.GetChild(0).position : pivot.position;
            PlayPositional(doorClip, latchPos, 0.22f, 1.5f, 14f,
                opening ? 0.9f : 1.0f); // panel settles / latch
        }

        // Player panicked breathing when a scare fires: no text, close
        // to the ear, fearful but not rapid (clip slowed to ~8s).
        void PlayBreathing()
        {
            if (breathingClip == null || breathSrc == null) return; // v2.59
            breathSrc.Stop();
            breathSrc.clip = breathingClip;
            breathSrc.Play();
        }

        // v2.0: static trigger tables (was allocated every frame).
        // (flag, trigger map pt, source map pt, kind); map 2 dead-end
        // ghost-breath source pulled inside the corridor (was 0.5m
        // beyond the end wall).
        static readonly (int flag, float tx, float ty, float sx, float sy, string kind)[] TrigTable1 =
        {
            (0, 27f, 8f, 25f, 11f, "scream"),
            (1, 47f, 14f, 51f, 7f, "baby"),
            (2, 36f, 23f, 36f, 30f, "stinger"),
            (3, 44f, 55f, 52f, 59.5f, "ghost"),
            (4, 20f, 48f, 25.5f, 49.5f, "baby"),
        };
        static readonly (int flag, float tx, float ty, float sx, float sy, string kind)[] TrigTable2 =
        {
            (0, 48f, 15f, 57f, 15f, "scream"),
            (1, 16.5f, 41f, 8.5f, 34.5f, "baby"),
            (2, 48f, 24f, 48f, 29.5f, "stinger"),
            (3, 44f, 60f, 44f, 61.5f, "ghost"),
        };

        void Update()
        {
            // FPS: frames / unscaled window time (menu/pause/map too).
            // v2.96: a resume/hitch frame (>0.25s) restarts the
            // window instead of tanking the readout to single
            // digits while play is actually smooth.
            if (Time.unscaledDeltaTime > 0.25f)
            { fpsFrames = 0; fpsWindow = 0f; }
            fpsFrames++; fpsWindow += Time.unscaledDeltaTime;
            if (fpsWindow >= 0.5f)
            {
                if (fpsText != null) // v2.58
                    fpsText.text = Mathf.RoundToInt(fpsFrames / fpsWindow) + " FPS";
                fpsFrames = 0; fpsWindow = 0f;
            }
            if (hintText != null && hintText.text.Length > 0 && Time.time > hintUntil) hintText.text = "";
            // v1.7 run clock: only real play counts - not menu /
            // pause / map / capture or exit-door演出.
            if (state == State.Playing && !mapOpen && !captureBusy && !doorOpening && !faintBusy) // v3.33
            {
                runTime += Time.deltaTime;
                if (runActive && Time.time >= statsAutosaveAt)
                { statsAutosaveAt = Time.time + 30f; SaveProgress(); }
            }
            FlushSettingsSave(); // v2.43 debounced slider save
            UpdateAudio(); // v1.1 ducking/levels, also in menu/pause
            UpdateEvents(); // v1.2 phantom/random events + light restore
            if (state == State.Menu) UpdateMenuCamera(); // v2.3 3D menu
            HandleBackKey();
            UpdateModOverlay(); // v2.11 antenna/outline
            UpdateCorridorFx();
            UpdateCrossFx(); // v2.13
            UpdateNoise(); // v2.14
            UpdateB2(); // v2.15 // v2.12 crosshair + lamp flicker
            UpdateHeld217();
            if (state != State.Playing) return;
            if (Input.GetKeyDown(KeyCode.M) && (hasMap || modOn)) ToggleMap();
            if (mapOpen) { UpdateMapMarker(); return; } // time frozen, she waits

            HandleTouch();
            HandleKeyboardMouse();

            // v0.9 inside a cabinet: no movement, look only, yaw
            // clamped to facing out of the doors. She still updates
            // (patrol / check / drag-out all run while you hide).
            if (hidePhase != 0)
            {
                if (hidePhase == 2)
                {
                    float dy = Mathf.DeltaAngle(hideYaw, yaw);
                    yaw = hideYaw + Mathf.Clamp(dy, -55f, 55f);
                    pitch = Mathf.Clamp(pitch, -40f, 40f);
                }
                camT.localRotation = Quaternion.Euler(pitch, 0, 0);
                cc.transform.rotation = Quaternion.Euler(0, yaw, 0);
                camBaseH = Mathf.Lerp(camBaseH, hidePhase == 2 ? 1.38f : 1.62f, Time.deltaTime * 6f);
                var hlp = camT.localPosition;
                hlp.y = camBaseH; hlp.x = 0f;
                camT.localPosition = hlp;
                interactTimer -= Time.deltaTime;
                if (captureBusy || faintBusy) // v2.80
                { nearKind = null; if (takeBtn != null) takeBtn.SetActive(false); }
                else if (interactTimer <= 0f)
                { RefreshInteract(cc.transform.position); interactTimer = 1f / 15f; }
                UpdateBreathHold(); // v2.7
                UpdateGhosts(cc.transform.position, 0f, false); // v2.18
                return;
            }

            // look (roll always 0: strafe/bob never tilt the screen)
            camT.localRotation = Quaternion.Euler(pitch, 0, 0);
            cc.transform.rotation = Quaternion.Euler(0, yaw, 0);

            // move (v2.0: frozen during the exit-door演出 so the
            // win settle is the only ending; look still works)
            // v2.74: keyboard frozen exactly like the joystick
            // during exit演出 / faint / capture (WASD used to walk
            // straight through the doorOpening freeze).
            bool moveFrozen = doorOpening || faintBusy || captureBusy;
            Vector2 input = moveFrozen ? Vector2.zero : moveVec;
            if (!moveFrozen && Input.GetKey(KeyCode.W)) input.y += 1;
            if (!moveFrozen && Input.GetKey(KeyCode.S)) input.y -= 1;
            if (!moveFrozen && Input.GetKey(KeyCode.A)) input.x -= 1;
            if (!moveFrozen && Input.GetKey(KeyCode.D)) input.x += 1;
            input = Vector2.ClampMagnitude(input, 1f);
            // v2.11 joystick pushed fully forward = sprint.
            // v2.74: sprint is forward-only - Shift alone used to
            // sprint backwards/strafe at 4.7 with sprint noise.
            bool sprint = !crouch && !moveFrozen
                && (input.y >= 0.92f
                    || (Input.GetKey(KeyCode.LeftShift)
                        && input.y > 0.5f));
            float speed = crouch ? 1.3f : sprint ? 4.7f : 2.7f;
            Vector3 wish = (cc.transform.right * input.x + cc.transform.forward * input.y) * speed;
            vy = cc.isGrounded ? -1f
                : Mathf.Max(-14f, vy - 18f * Time.deltaTime); // v2.60 fall clamp
            wish.y = vy;
            Vector3 preMove = cc.transform.position; // v2.79
            cc.Move(wish * Time.deltaTime);
            Vector3 moved = cc.transform.position - preMove; // v2.79
            moved.y = 0f;
            // v2.17 void safety: never fall forever (B2 return bug)
            if (cc.transform.position.y < -6f)
            { cc.enabled = false; cc.transform.position = HallSpawn; cc.enabled = true; vy = 0f; }

            // v2.79: planar is the ACTUAL horizontal speed, not
            // the wish - pressing into a wall used to play sprint
            // footsteps and head-bob while standing still.
            float planar = Time.deltaTime > 0.0001f
                ? Mathf.Min(new Vector2(wish.x, wish.z).magnitude,
                    moved.magnitude / Time.deltaTime) : 0f;

            // Natural subtle head bob: gentle up-down + left-right sway as
            // feet alternate. Small amplitude, eases in/out with speed,
            // smaller when crouching, settles to centre when stopped.
            float bobTarget = (cc.isGrounded && planar > 0.3f)
                ? Mathf.Clamp01(planar / 2.7f) * (crouch ? 0.45f : 1f) : 0f;
            bobAmp = Mathf.Lerp(bobAmp, bobTarget, Time.deltaTime * 6f);
            if (bobAmp > 0.001f) bobPhase += Time.deltaTime * (4.6f + planar * 1.15f);
            float targetH = crouch ? 1.0f : 1.62f;
            if (!faintBusy) camBaseH = Mathf.Lerp(camBaseH, targetH, Time.deltaTime * 10f); // v2.16 audit
            var lp = camT.localPosition;
            lp.y = camBaseH + Mathf.Abs(Mathf.Sin(bobPhase)) * 0.028f * bobAmp;
            lp.x = Mathf.Sin(bobPhase) * 0.022f * bobAmp;
            camT.localPosition = lp;
            if (cc.isGrounded && planar > 0.3f)
            {
                stepDist += planar * Time.deltaTime;
                float stride = crouch ? 1.6f : sprint ? 2.7f : 2.0f;
                if (stepDist > stride)
                {
                    stepDist = 0;
                    PlayPlayerStep(crouch, sprint); // v1.1 vol/pan per gait
                }
            }

            Vector3 p = cc.transform.position;
            interactTimer -= Time.deltaTime; // v1.4 15Hz prompt scan
            if (faintBusy || captureBusy || doorOpening) { nearKind = null; if (takeBtn != null) takeBtn.SetActive(false); } // v2.80
            else if (interactTimer <= 0f) { RefreshInteract(p); interactTimer = 1f / 15f; }
            UpdateVisited(p); // v1.3 plane map lights where you have been
            // Scare triggers, once per run each, player breathing,
            // no text. Map 1 (v4): 5 triggers. Map 2 (v1.9): 4
            // triggers at the Map2Triggers data points - north
            // corridor scream / west-spine-jog baby cry / centre-
            // ring-east stinger / dead-end ghost breath; sources
            // sit further along the corridor or inside a room.
            // (flag, trigger map pt, source map pt, kind)
            var trigTable = currentMap == 1 ? TrigTable2 : TrigTable1;
            if (captureBusy || faintBusy || doorOpening) // v2.80
                trigTable = System.Array.Empty<(int,float,float,float,float,string)>();
            if (playerFloor == 2) trigTable = System.Array.Empty<(int,float,float,float,float,string)>();
            foreach (var tg in trigTable)
            {
                bool done = tg.flag == 0 ? screamDone
                    : tg.flag == 1 ? babyCryDone
                    : tg.flag == 2 ? stingerDone
                    : tg.flag == 3 ? ghostDone : babyCry2Done;
                if (done) continue;
                Vector3 tp = M(tg.tx, tg.ty); tp.y = p.y;
                if (Vector3.Distance(p, tp) >= 2.3f) continue;
                if (tg.flag == 0) screamDone = true;
                else if (tg.flag == 1) babyCryDone = true;
                else if (tg.flag == 2) stingerDone = true;
                else if (tg.flag == 3) ghostDone = true;
                else babyCry2Done = true;
                AddLifetime("laowu_stat_triggers");
                Vector3 src = M(tg.sx, tg.sy);
                if (tg.kind == "scream")
                {
                    PlayPositional(screamClip, src + Vector3.up * 1.6f, 0.75f, 3f, 30f); // v2.4 volume-limited clip
                    DuckFor(5f);
                }
                else if (tg.kind == "baby")
                {
                    PlayPositional(babyCryClip, src + Vector3.up * 1.2f, 1.0f, 4f, 34f);
                    DuckFor(7f);
                }
                else if (tg.kind == "stinger")
                {
                    PlayPositional(stingerClip, src + Vector3.up * 1.8f, 0.95f, 3.5f, 30f);
                    DuckFor(5f);
                }
                else // ghost breath (qubodup CC0, original + echo only)
                {
                    PlayGhostBreath(src + Vector3.up * 1.4f);
                    DuckFor(4f, 0.25f);
                }
                PlayBreathing();
                Debug.Log("[LaowuTrial] v1.9 trigger map=" + currentMap
                    + " kind=" + tg.kind + " at " + tp);
            }
            float doorDist = doorPivot != null // v2.60
                ? Vector3.Distance(p, doorPivot.transform.position + new Vector3(0.6f, 0, 0))
                : float.MaxValue;
            if (doorDist < 2.5f && !doorOpening && !captureBusy && !faintBusy) // v2.80
            {
                if (boardsLeft > 0) TryPryBoard(); // v2.15 nailed boards
                else if (booksGot >= 8) StartCoroutine(OpenDoor());
                else if (hintText.text.Length == 0) ShowHint("集齐 8 本书");
            }
            UpdateGhosts(p, planar, sprint); // v2.18
        }

        // v1.1 PlayPositional / PlayGhostBreath live in Audio.cs
        // (positional ranges + wall occlusion + echo rules).

        // v2.8 ending: the exit door opens, you climb the stairs
        // beyond it, the door slams shut behind you and the
        // cellar sounds stop. Stairs are runtime boxes in the
        // scene's own floor/wall materials (no new assets); the
        // bright opening at the top is a plain unlit plane.
        IEnumerator OpenDoor()
        {
            if (doorPivot == null || cc == null || camT == null)
                yield break; // v2.60 never wedge doorOpening
            doorOpening = true;
            Vector3 doorBase = doorPivot.transform.position + new Vector3(0.6f, 0f, 0f);
            Vector3 exitPos = doorBase + Vector3.up * 1.2f;
            Vector3 outward = currentMap == 1 ? Vector3.back : Vector3.forward;
            PlayPositional(creakClip, exitPos, 0.60f, 2f, 20f, 0.85f);
            PlayPositional(doorClip, exitPos, 0.50f, 2f, 20f, 0.85f);
            DuckFor(6f, 0.20f);
            BuildExitStairs(doorBase, outward);
            float t = 0;
            Quaternion from = doorPivot.transform.rotation;
            Quaternion to = from * Quaternion.Euler(0,
                currentMap == 1 ? 105f : -105f, 0);
            while (t < 1f)
            {
                if (doorPivot == null) { doorOpening = false; yield break; } // v2.60
                t += Time.deltaTime / 1.4f;
                doorPivot.transform.rotation = Quaternion.Slerp(from, to, Mathf.SmoothStep(0, 1, t));
                yield return null;
            }
            Vector3 startPos = cc.transform.position;
            Vector3 doorStep = doorBase - outward * 0.4f + Vector3.up * 0.05f;
            float targetYaw = Mathf.Atan2(outward.x, outward.z) * Mathf.Rad2Deg;
            float startYaw = yaw;
            t = 0f;
            cc.enabled = false;
            while (t < 1f)
            {
                t += Time.deltaTime / 1.1f;
                float k = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t));
                cc.transform.position = Vector3.Lerp(startPos, doorStep, k);
                yaw = Mathf.LerpAngle(startYaw, targetYaw, k);
                pitch = Mathf.Lerp(pitch, -4f, k);
                cc.transform.rotation = Quaternion.Euler(0, yaw, 0);
                camT.localRotation = Quaternion.Euler(pitch, 0, 0);
                yield return null;
            }
            bool slammed = false;
            int lastStep = -1;
            t = 0f;
            Vector3 climbFrom = doorStep;
            Vector3 climbTo = doorBase + outward * 3.4f + Vector3.up * 1.85f;
            Color ambFrom = RenderSettings.ambientLight;
            while (t < 1f)
            {
                t += Time.deltaTime / 3.4f;
                float k = Mathf.Clamp01(t);
                float ease = k * k * (3f - 2f * k);
                Vector3 pos = Vector3.Lerp(climbFrom, climbTo, ease);
                int step = Mathf.FloorToInt(k * 10f);
                if (step != lastStep)
                {
                    lastStep = step;
                    PlayPlayerStep(false, false);
                }
                pos.y += Mathf.Abs(Mathf.Sin(k * Mathf.PI * 10f)) * 0.03f;
                cc.transform.position = pos;
                pitch = Mathf.Lerp(-4f, -12f, ease);
                camT.localRotation = Quaternion.Euler(pitch, 0, 0);
                RenderSettings.ambientLight = Color.Lerp(ambFrom,
                    new Color(0.45f, 0.40f, 0.34f), ease);
                RenderSettings.fogDensity = Mathf.Lerp(0.028f, 0.006f, ease);
                if (!slammed && k > 0.30f)
                {
                    slammed = true;
                    StartCoroutine(SlamExitDoor(from, exitPos));
                }
                yield return null;
            }
            yield return new WaitForSeconds(0.8f);
            FinalizeRun(true);
            ClearSave();
            SetState(State.Won);
        }

        IEnumerator SlamExitDoor(Quaternion closedRot, Vector3 exitPos)
        {
            if (doorPivot == null) yield break; // v2.60
            Quaternion openRot = doorPivot.transform.rotation;
            float t = 0f;
            while (t < 1f)
            {
                if (doorPivot == null) yield break; // v2.60
                t += Time.deltaTime / 0.45f;
                float k = Mathf.Clamp01(t);
                doorPivot.transform.rotation = Quaternion.Slerp(openRot,
                    closedRot, k * k);
                yield return null;
            }
            if (doorPivot != null) doorPivot.transform.rotation = closedRot; // v2.60
            PlayPositional(doorClip, exitPos, 0.85f, 1.5f, 20f, 0.62f);
            if (steps != null && steps.Length > 0)
                PlayPositional(steps[0], exitPos - Vector3.up, 0.5f, 1.5f, 18f, 0.5f);
            DuckFor(3f, 0.10f);
            Debug.Log("[LaowuTrial] v2.8 exit door slammed behind player");
        }

        void BuildExitStairs(Vector3 doorBase, Vector3 outward)
        {
            Material floorMat = null, wallMat = null;
            foreach (var go in allObjects)
            {
                if (go == null) continue;
                var r = go.GetComponent<Renderer>();
                if (r == null || r.sharedMaterial == null) continue;
                if (floorMat == null && go.name.StartsWith("Floor")) floorMat = r.sharedMaterial;
                if (wallMat == null && go.name.StartsWith("Wall")) wallMat = r.sharedMaterial;
                if (floorMat != null && wallMat != null) break;
            }
            var root = new GameObject("ExitStairs");
            Vector3 side = new Vector3(outward.z, 0f, -outward.x);
            for (int i = 0; i < 10; i++)
            {
                var step = GameObject.CreatePrimitive(PrimitiveType.Cube);
                step.name = "ExitStep" + i;
                step.transform.SetParent(root.transform, false);
                float h = 0.18f * (i + 1);
                step.transform.position = doorBase + outward * (0.35f + i * 0.34f)
                    + Vector3.up * (h * 0.5f - 0.02f);
                step.transform.localScale = new Vector3(
                    Mathf.Abs(side.x) > 0.5f ? 1.7f : 0.36f, h,
                    Mathf.Abs(side.z) > 0.5f ? 1.7f : 0.36f);
                var col = step.GetComponent<Collider>();
                if (col != null) Destroy(col);
                if (floorMat != null)
                    step.GetComponent<Renderer>().sharedMaterial = floorMat;
            }
            for (int sgn = -1; sgn <= 1; sgn += 2)
            {
                var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
                wall.name = "ExitStairWall";
                wall.transform.SetParent(root.transform, false);
                wall.transform.position = doorBase + outward * 1.9f
                    + side * (0.95f * sgn) + Vector3.up * 1.5f;
                wall.transform.localScale = new Vector3(
                    Mathf.Abs(side.x) > 0.5f ? 0.25f : 3.9f, 3.4f,
                    Mathf.Abs(side.z) > 0.5f ? 0.25f : 3.9f);
                var col = wall.GetComponent<Collider>();
                if (col != null) Destroy(col);
                if (wallMat != null)
                    wall.GetComponent<Renderer>().sharedMaterial = wallMat;
            }
            var glow = GameObject.CreatePrimitive(PrimitiveType.Cube);
            glow.name = "ExitGlow";
            glow.transform.SetParent(root.transform, false);
            glow.transform.position = doorBase + outward * 3.95f + Vector3.up * 2.2f;
            glow.transform.localScale = new Vector3(
                Mathf.Abs(side.x) > 0.5f ? 1.9f : 0.1f, 2.6f,
                Mathf.Abs(side.z) > 0.5f ? 1.9f : 0.1f);
            var gcol = glow.GetComponent<Collider>();
            if (gcol != null) Destroy(gcol);
            var glowShader = Shader.Find("Universal Render Pipeline/Unlit"); // v2.60
            if (glowShader != null)
            {
                var gmat = new Material(glowShader);
                gmat.SetColor("_BaseColor", new Color(1.0f, 0.93f, 0.80f));
                glow.GetComponent<Renderer>().sharedMaterial = gmat;
            }
        }

        void HandleKeyboardMouse()
        {
            if (Input.GetKeyDown(KeyCode.C) && hidePhase == 0 && !captureBusy && !faintBusy && !doorOpening) crouch = !crouch; // v2.86
            if (Input.GetKeyDown(KeyCode.F) && hidePhase == 0 && !captureBusy && !faintBusy && !doorOpening && hasFlashlight && flash != null) flash.enabled = !flash.enabled; // v2.86
            if (Input.GetKeyDown(KeyCode.E) && takeBtn != null && takeBtn.activeSelf) Interact(); // v2.60
            // Mouse look is desktop-only: never while any finger is down.
            if (Input.touchCount > 0) { mouseLook = false; return; }
            if (Input.GetMouseButtonDown(0) && Input.mousePosition.x > Screen.width * 0.4f
                && (EventSystem.current == null
                    || !EventSystem.current.IsPointerOverGameObject())) // v2.60
            { mouseLook = true; mouseLast = Input.mousePosition; }
            if (Input.GetMouseButtonUp(0)) mouseLook = false;
            if (mouseLook && Input.GetMouseButton(0))
            {
                Vector2 d = (Vector2)Input.mousePosition - mouseLast;
                mouseLast = Input.mousePosition;
                ApplyLookDelta(d, 0.18f);
            }
        }

        void HandleTouch()
        {
            for (int ti = 0; ti < Input.touchCount; ti++) // v3.25 no alloc
            {
                var touch = Input.GetTouch(ti);
                bool overUI = EventSystem.current != null
                    && EventSystem.current.IsPointerOverGameObject(touch.fingerId);
                switch (touch.phase)
                {
                    case TouchPhase.Began:
                        if (overUI) break;
                        // Strict split by side + fingerId: left = joystick
                        // (movement only), right = look drag only. A finger
                        // keeps its role until it lifts; roles never swap.
                        if (touch.position.x < Screen.width * 0.45f && moveFinger < 0)
                        {
                            moveFinger = touch.fingerId;
                            moveOrigin = touch.position;
                            moveVec = Vector2.zero;
                            ShowJoy(touch.position, touch.position);
                        }
                        else if (touch.position.x >= Screen.width * 0.45f && lookFinger < 0)
                        {
                            lookFinger = touch.fingerId;
                            lookSmooth = Vector2.zero;
                        }
                        break;
                    case TouchPhase.Moved:
                    case TouchPhase.Stationary:
                        if (touch.fingerId == moveFinger)
                        {
                            Vector2 d = touch.position - moveOrigin;
                            float radius = Mathf.Max(1f, Screen.height * 0.14f); // v2.60
                            Vector2 v = Vector2.ClampMagnitude(d / radius, 1f);
                            if (v.magnitude < 0.12f) v = Vector2.zero; // dead zone
                            moveVec = v;
                            ShowJoy(moveOrigin, moveOrigin + Vector2.ClampMagnitude(d, radius));
                        }
                        else if (touch.fingerId == lookFinger)
                        {
                            // deltaPosition is per-finger; position-minus-last
                            // jumped whenever fingers were added/removed.
                            ApplyLookDelta(touch.deltaPosition, 0.16f);
                        }
                        break;
                    case TouchPhase.Ended:
                    case TouchPhase.Canceled:
                        if (touch.fingerId == moveFinger)
                        {
                            moveFinger = -1; moveVec = Vector2.zero;
                            if (joyBase != null) joyBase.SetActive(false); // v2.60
                            if (joyKnob != null) joyKnob.SetActive(false);
                        }
                        if (touch.fingerId == lookFinger) { lookFinger = -1; lookSmooth = Vector2.zero; }
                        break;
                }
            }
        }

        // One place turns drag pixels into yaw/pitch. Per-frame delta is
        // clamped (a finger swap / OS hiccup can never snap the camera) and
        // lightly smoothed. Roll is never touched: strafe cannot tilt view.
        void ApplyLookDelta(Vector2 d, float sens)
        {
            // v2.60: one NaN delta/sens must not poison yaw/pitch
            // for the rest of the run.
            if (float.IsNaN(d.x) || float.IsNaN(d.y)
                || float.IsInfinity(d.x) || float.IsInfinity(d.y)) return;
            float safeSens = float.IsNaN(setSens) || float.IsInfinity(setSens)
                ? 1f : Mathf.Clamp(setSens, 0.5f, 2f);
            d = Vector2.ClampMagnitude(d, 70f);
            lookSmooth = Vector2.Lerp(lookSmooth, d, 0.55f);
            float eff = sens * safeSens; // v1.0 settings sensitivity
            yaw = Mathf.Repeat(yaw + lookSmooth.x * eff + 180f, 360f) - 180f;
            pitch = Mathf.Clamp(pitch - lookSmooth.y * eff, -75f, 75f);
            // v3.40 look-back: measure swipe speed (deg/s) so a
            // gentle swipe loses to her pull, a fast one escapes.
            if (lbActive)
                lbSwipe = Mathf.Max(lbSwipe, lookSmooth.magnitude
                    * eff / Mathf.Max(Time.deltaTime, 0.001f));
        }

        void ShowJoy(Vector2 basePos, Vector2 knobPos)
        {
            if (joyBase == null || joyKnob == null
                || Screen.width <= 0 || Screen.height <= 0) return; // v2.60
            // screen px -> canvas reference coords (1920x1080, match 0.5)
            float scale = Mathf.Min(Screen.width / 1920f, Screen.height / 1080f);
            // CanvasScaler matchWidthOrHeight=0.5 uses geometric-ish blend; approximate with height scale
            scale = Mathf.Pow(Screen.width / 1920f, 0.5f) * Mathf.Pow(Screen.height / 1080f, 0.5f);
            Vector2 center = new Vector2(Screen.width, Screen.height) * 0.5f;
            joyBase.SetActive(true); joyKnob.SetActive(true);
            if (joyBaseRt == null && joyBase != null)
                joyBaseRt = joyBase.GetComponent<RectTransform>();
            if (joyKnobRt == null && joyKnob != null)
                joyKnobRt = joyKnob.GetComponent<RectTransform>();
            if (joyBaseRt != null) joyBaseRt.anchoredPosition = (basePos - center) / scale; // v2.50
            if (joyKnobRt != null) joyKnobRt.anchoredPosition = (knobPos - center) / scale;
        }
        // ---- v2.17 held crowbar / table flashlight ----
        void InitHeld217()
        {
            metalClip = Resources.Load<AudioClip>("Audio/trash1"); // TRP CC0 metal
            var table = GameObject.Find("Furn_Hall_table");
            Vector3 tp = table != null ? table.transform.position : HallSpawn + Vector3.forward * 2f;
            float topY = 0.92f;
            if (table != null)
            {
                Bounds b = new Bounds(tp, Vector3.zero); bool first = true;
                foreach (var r in table.GetComponentsInChildren<Renderer>(true))
                { if (first) { b = r.bounds; first = false; } else b.Encapsulate(r.bounds); }
                topY = b.max.y + 0.06f; tp = new Vector3(b.center.x, topY, b.center.z);
            }
            tableFlashPos = tp;
            tableFlashGo = new GameObject("TableFlashlight");
            tableFlashGo.transform.position = tp;
            // v2.18.1: aim at the barrel on the left of the table,
            // not at the wall behind it.
            var barrel = GameObject.Find("Furn_Hall_barrel");
            Vector3 aim = barrel != null
                ? new Vector3(barrel.transform.position.x, 0.45f, barrel.transform.position.z)
                : tp + Vector3.left * 3f + Vector3.down * 0.4f;
            tableFlashGo.transform.LookAt(aim);
            tableFlash = tableFlashGo.AddComponent<Light>();
            tableFlash.type = LightType.Spot; // v2.72 settings values
            tableFlash.spotAngle = setFlashAngle;
            tableFlash.innerSpotAngle = setFlashAngle * 0.55f;
            tableFlash.range = setFlashRange;
            tableFlash.intensity = setFlashIntensity; tableFlash.color = new Color(1f, 0.93f, 0.82f);
            tableFlash.shadows = LightShadows.None;
            // small emissive lens disc so the source is visible on the table
            var lens = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            lens.name = "TableFlashLens"; Destroy(lens.GetComponent<Collider>());
            lens.transform.SetParent(tableFlashGo.transform, false);
            lens.transform.localPosition = new Vector3(0, 0, 0.10f);
            lens.transform.localRotation = Quaternion.Euler(90f, 0, 0);
            lens.transform.localScale = new Vector3(0.09f, 0.03f, 0.09f);
            var lm = new Material(Shader.Find("Universal Render Pipeline/Lit"));
            lm.color = new Color(1f, 0.95f, 0.8f); lm.SetColor("_EmissionColor", new Color(2f,1.8f,1.2f));
            lm.EnableKeyword("_EMISSION"); lens.GetComponent<Renderer>().material = lm;
            hasFlashlight = false;
            if (flash != null) flash.enabled = false; // v2.60 no handheld until pickup
        }
        // v2.18.1: fresh run - flashlight stays on the table,
        // player has NO handheld light until pickup. (Bug was
        // StartNewGameReal re-enabling flash from settings.)
        public void ResetTableFlashlight218()
        {
            hasFlashlight = false;
            if (tableFlashGo != null) tableFlashGo.SetActive(true);
            if (flash != null) flash.enabled = false; // v2.60
        }
        public void ApplyContinueFlashlight218(bool taken)
        {
            hasFlashlight = taken;
            ApplySettings(false); // v2.72 undo menu weak-light 16
            if (tableFlashGo != null) tableFlashGo.SetActive(!taken);
            if (flash != null) flash.enabled = taken && setFlashDefaultOn; // v2.60
        }
        void TakeFlashlight217()
        {
            if (hasFlashlight) return; // v2.47 no repeat pickup noise
            hasFlashlight = true;
            ApplySettings(false); // v2.72 settings intensity, not menu 16
            if (tableFlashGo != null) tableFlashGo.SetActive(false);
            if (flash != null) flash.enabled = true; // v2.60
            PlayPositional(pickupClip, tableFlashPos, 0.35f, 1f, 8f, 1.1f, false);
            ShowHint("拿起了手电筒", 2f);
            SaveProgress(); // v2.47 pickup must survive quit/continue
        }
        // death/respawn: back to normal handheld state
        public void RestoreFlashlight217()
        {
            // v2.47: death restores handheld only if already taken;
            // never taken = still on the table, no free handheld.
            ApplySettings(false); // v2.72 death flicker/menu light undone
            if (tableFlashGo != null) tableFlashGo.SetActive(!hasFlashlight);
            if (flash != null) flash.enabled = hasFlashlight; // v2.60
        }
        void ShowHeldCrowbar217(bool show)
        {
            if (show && heldCrowbar == null && crowbarGo != null && camT != null) // v2.60
            {
                heldCrowbar = Instantiate(crowbarGo);
                heldCrowbar.name = "HeldCrowbar";
                foreach (var c in heldCrowbar.GetComponentsInChildren<Collider>(true)) c.enabled = false;
                heldCrowbar.transform.SetParent(camT, false);
                heldCrowbar.transform.localPosition = new Vector3(0.34f, -0.34f, 0.62f);
                heldCrowbar.transform.localRotation = Quaternion.Euler(18f, -24f, 52f);
                heldCrowbar.transform.localScale = crowbarGo.transform.localScale * 0.55f;
            }
            if (heldCrowbar != null) heldCrowbar.SetActive(show);
            if (dropBtn != null) dropBtn.SetActive(show && state == State.Playing);
        }
        void DropCrowbar217()
        {
            if (!hasCrowbar || cc == null) return; // v2.60
            // v2.75: never drop from a cabinet / capture / menu
            if (state != State.Playing || hidePhase != 0
                || captureBusy || faintBusy || doorOpening) return;
            hasCrowbar = false; crowbarTaken = false;
            ShowHeldCrowbar217(false);
            // v2.75: clamp the drop in front of any wall - face-
            // to-wall drops used to put the crowbar inside/behind
            // the wall, unreachable (boards softlock).
            float dropDist = 0.8f;
            Vector3 rayFrom = cc.transform.position + Vector3.up * 0.5f;
            int hitCount = Physics.RaycastNonAlloc(rayFrom,
                cc.transform.forward, rayBuf, 0.95f);
            for (int hi = 0; hi < hitCount; hi++)
            {
                if (rayBuf[hi].collider == cc) continue;
                if (crowbarGo != null && rayBuf[hi].collider != null
                    && rayBuf[hi].collider.transform
                        .IsChildOf(crowbarGo.transform)) continue;
                dropDist = Mathf.Min(dropDist,
                    Mathf.Max(0.25f, rayBuf[hi].distance - 0.18f));
            }
            Vector3 dropPos = cc.transform.position
                + cc.transform.forward * dropDist;
            // v2.82: follow the player's floor - the old
            // Max(0.12, ...) sent a B2 drop back up to the B1
            // floor, unreachable (boards softlock).
            dropPos.y = cc.transform.position.y + 0.12f;
            if (crowbarGo != null)
            {
                crowbarGo.transform.position = dropPos;
                crowbarGo.transform.rotation = Quaternion.Euler(0f, yaw + 35f, 88f);
                crowbarGo.SetActive(true);
            }
            PlayPositional(metalClip, dropPos + Vector3.up * 0.2f, 0.9f, 2f, 26f, 1.15f, false);
            GhostNoise(dropPos, 30f); // attracts her
            ShowHint("她也许听到了", 2.6f);
            SaveProgress();
        }
        void UpdateHeld217()
        {
            bool showDrop = hasCrowbar && state == State.Playing && hidePhase == 0
                && !captureBusy && !faintBusy && !doorOpening && !mapOpen; // v2.82
            if (dropBtn != null && dropBtn.activeSelf != showDrop) // v2.50
                dropBtn.SetActive(showDrop);
            if (hasCrowbar && heldCrowbar == null) ShowHeldCrowbar217(true);
            // v2.75: held crowbar only in real play, not menu/
            // pause/cabinet camera
            bool showHeld = hasCrowbar && state == State.Playing
                && hidePhase == 0 && !captureBusy && !faintBusy // v2.82
                && !doorOpening && !mapOpen;
            if (heldCrowbar != null
                && heldCrowbar.activeSelf != showHeld)
                heldCrowbar.SetActive(showHeld);
        }

    }
}
