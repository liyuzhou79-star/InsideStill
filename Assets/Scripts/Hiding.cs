using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace LaowuTrial
{
    // v0.9 hiding in gothic cabinets / capture / lives, plus the
    // difficulty parameter table (1.0 adds the menu that picks a
    // preset; this version defaults to Normal, preset can be preset
    // via PlayerPrefs "laowu_difficulty" 0..3). No new assets: the
    // cabinets are the Poly Haven CC0 GothicCabinet_01 already in
    // the cellar, sounds reuse the existing creak/scream/breathing.
    public partial class Game
    {
        // ---------- difficulty hooks ----------
        // v1.6 fairness audit: every preset is monotone, chase stays
        // at least 0.35 m/s slower than the player sprint (4.7),
        // cabinet-check speed stays below chase speed, and the
        // effective sight range is hard-capped in Ghost.cs.
        // hidden/sim-ghost-v16.py parses this table and asserts it.
        struct Difficulty
        {
            public string name;
            public int lives;
            public float patrolSpeed, investigateSpeed, chaseSpeed, searchSpeed, checkSpeed;
            public float sightRange, alertMul, hearMul;
            public float graceSeconds, searchSeconds;
            public float cabinetCheckChance, cabinetMemorySeconds;
            // v1.6: reaction beat, chase stamina budget (seconds of
            // unseen chase), search node budget, FOV half-angle cos.
            public float reactionSeconds, chaseStaminaSeconds, fovCos;
            // v2.17 lose-sight pursuit window (seconds she keeps
            // tracking the predicted last-known before searching).
            // reactionSeconds is kept in the table for the audit
            // sim but NO longer pauses her (user order).
            public float loseSightSeconds;
            public int searchNodeBudget;
        }

        static readonly Difficulty[] DifficultyPresets =
        {
            new Difficulty { name = "简单", lives = 5, patrolSpeed = 1.10f, investigateSpeed = 1.80f,
                chaseSpeed = 3.65f, searchSpeed = 1.60f, checkSpeed = 2.40f, sightRange = 18f,
                alertMul = 0.70f, hearMul = 0.75f, graceSeconds = 9f, searchSeconds = 9f,
                cabinetCheckChance = 0.30f, cabinetMemorySeconds = 80f,
                reactionSeconds = 0.50f, chaseStaminaSeconds = 14f, fovCos = 0.78f, loseSightSeconds = 6.5f,
                searchNodeBudget = 3 },
            new Difficulty { name = "普通", lives = 3, patrolSpeed = 1.30f, investigateSpeed = 2.10f,
                chaseSpeed = 4.25f, searchSpeed = 1.85f, checkSpeed = 2.85f, sightRange = 20f,
                alertMul = 0.95f, hearMul = 0.95f, graceSeconds = 6f, searchSeconds = 12f,
                cabinetCheckChance = 0.50f, cabinetMemorySeconds = 110f,
                reactionSeconds = 0.40f, chaseStaminaSeconds = 18f, fovCos = 0.72f, loseSightSeconds = 6.5f,
                searchNodeBudget = 4 },
            new Difficulty { name = "困难", lives = 2, patrolSpeed = 1.45f, investigateSpeed = 2.35f,
                chaseSpeed = 4.55f, searchSpeed = 2.00f, checkSpeed = 3.20f, sightRange = 22f,
                alertMul = 1.20f, hearMul = 1.10f, graceSeconds = 4f, searchSeconds = 15f,
                cabinetCheckChance = 0.70f, cabinetMemorySeconds = 160f,
                reactionSeconds = 0.32f, chaseStaminaSeconds = 22f, fovCos = 0.66f, loseSightSeconds = 7.0f,
                searchNodeBudget = 5 },
            new Difficulty { name = "极难", lives = 1, patrolSpeed = 1.60f, investigateSpeed = 2.55f,
                chaseSpeed = 4.85f, searchSpeed = 2.15f, checkSpeed = 3.50f, sightRange = 24f,
                alertMul = 1.45f, hearMul = 1.25f, graceSeconds = 2.5f, searchSeconds = 18f,
                cabinetCheckChance = 0.85f, cabinetMemorySeconds = 220f,
                reactionSeconds = 0.25f, chaseStaminaSeconds = 26f, fovCos = 0.60f, loseSightSeconds = 7.5f,
                searchNodeBudget = 6 },
        };
        Difficulty Diff = DifficultyPresets[1];

        void LoadDifficulty()
        {
            int idx = Mathf.Clamp(PlayerPrefs.GetInt("laowu_difficulty", 1), 0, DifficultyPresets.Length - 1);
            Diff = DifficultyPresets[idx];
            lives = Diff.lives;
            Debug.Log("[LaowuTrial] v0.9 difficulty=" + Diff.name + " lives=" + lives);
        }

        // ---------- hiding spots (gothic cabinets) ----------
        class HideSpot
        {
            public string name;
            public Transform root;
            public List<Openable> doors = new List<Openable>();
            public Vector3 centre, front, inside, exit, checkStand;
            public int useCount;
            public float lastUsedAt = -9999f, lastGap = 9999f;
            public bool witnessed;     // she saw the player enter this time
            public bool breathSurvived; // v2.7 held breath through her listen
            public bool checkRolled, checkWill; // repeat-use memory roll, once per hide
        }
        List<HideSpot> hideSpots = new List<HideSpot>();
        HideSpot currentSpot;
        int hidePhase; // 0 none, 1 entering, 2 hidden, 3 exiting
        bool flashWasOn;
        float hideYaw;
        // v2.7 breath-hold: while she presses against the cabinet
        // door listening, hold the button to stay silent. Meter
        // drains while holding; letting go is audible to her.
        GameObject breathBtnGo, breathMeterGo;
        UnityEngine.UI.Image breathMeterImg;
        UnityEngine.UI.Text breathLabel;
        bool breathHeld, breathFailed;
        float breathMeter = 1f, breathHeard;
        int lives = 3;
        bool captureBusy;
        Text caughtTitle, caughtSub;
        GameObject caughtBtn, caughtMenuBtn;
        // Hall spawn: map 1 (36,8.5) facing the north exit;
        // map 2 south hall (21,60.5) facing north into the cellar
        // (exit is in the south wall behind). Yaw 0 = north both.
        Vector3 HallSpawn => currentMap == 1
            ? M(21f, 60.5f) + Vector3.up * 0.05f
            : new Vector3(0f, 0.05f, 27f);

        void InitHiding()
        {
            LoadDifficulty();
            foreach (var rootGo in allObjects) // v1.4 reuse Awake scan
            {
                if (!rootGo.name.StartsWith("Cabinet_")) continue;
                var spot = new HideSpot { name = rootGo.name, root = rootGo.transform };
                foreach (var tr in rootGo.GetComponentsInChildren<Transform>(true))
                {
                    if (!tr.name.Contains("_door")) continue;
                    var o = new Openable { root = rootGo.transform, part = tr, isDrawer = false,
                        closedRot = tr.localRotation, closedPos = tr.localPosition };
                    o.openRot = o.closedRot * Quaternion.Euler(0, tr.localPosition.x > 0 ? 100f : -100f, 0);
                    o.openPos = o.closedPos;
                    spot.doors.Add(o);
                }
                // World bounds centre + model front (+z local, doors side).
                Bounds b = new Bounds(rootGo.transform.position, Vector3.zero);
                bool first = true;
                foreach (var r in rootGo.GetComponentsInChildren<Renderer>(true))
                {
                    if (first) { b = r.bounds; first = false; }
                    else b.Encapsulate(r.bounds);
                }
                spot.centre = new Vector3(b.center.x, 0f, b.center.z);
                Vector3 f = rootGo.transform.TransformDirection(Vector3.forward);
                f.y = 0f;
                spot.front = f.sqrMagnitude > 0.01f ? f.normalized : Vector3.forward;
                spot.inside = spot.centre - spot.front * 0.10f;
                spot.exit = spot.centre + spot.front * 1.05f;
                spot.checkStand = spot.centre + spot.front * 1.30f;
                hideSpots.Add(spot);
            }
            BuildBreathUI(); // v2.7
            Debug.Log("[LaowuTrial] v0.9 hide cabinets=" + hideSpots.Count);
            foreach (var s in hideSpots)
                Debug.Log("[LaowuTrial] v0.9 hide spot " + s.name + " centre=" + s.centre + " front=" + s.front);
        }

        void UpdateCount()
        {
            if (countText != null)
                countText.text = "书 " + booksGot + "/8 · 钥匙 " + keysHeld + " · 命 " + lives;
        }

        // Nearest gothic cabinet the player stands in front of.
        int NearestHideSpot(Vector3 p)
        {
            int best = -1; float bd = 1.9f;
            for (int i = 0; i < hideSpots.Count; i++)
            {
                var s = hideSpots[i];
                Vector3 face = s.centre + s.front * 0.49f + Vector3.up * 1.1f;
                if (Vector3.Dot(p - s.centre, s.front) < 0.15f) continue; // must be in front
                float d = Vector3.Distance(p, face);
                if (d < bd && HasLineOfSight(face, s.root)) { bd = d; best = i; }
            }
            return best;
        }

        void SetCabinetDoors(HideSpot spot, float open01)
        {
            foreach (var o in spot.doors)
                o.part.localRotation = Quaternion.Slerp(o.closedRot, o.openRot,
                    Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(open01)));
        }

        // v2.7 crack the doors to a fraction (she is listening).
        IEnumerator AnimateCabinetDoorsTo(HideSpot spot, float target01, float dur)
        {
            float t = 0f;
            while (t < 1f)
            {
                t += Time.deltaTime / dur;
                SetCabinetDoors(spot, Mathf.Lerp(0f, target01,
                    Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t))));
                yield return null;
            }
            SetCabinetDoors(spot, target01);
        }

        IEnumerator AnimateCabinetDoors(HideSpot spot, bool open, float dur)
        {
            float t = 0f;
            while (t < 1f)
            {
                if (captureBusy && !open) yield break;
                t += Time.deltaTime / dur;
                SetCabinetDoors(spot, open ? t : 1f - t);
                yield return null;
            }
            SetCabinetDoors(spot, open ? 1f : 0f);
            foreach (var o in spot.doors) o.opened = open;
        }

        // Did she see the player slip into this cabinet? Sight line to
        // the cabinet front (the cabinet's own collider never blocks),
        // FOV + range as normal vision; in a chase, close + roughly
        // facing the cabinet also counts. Flashlight state from just
        // before it auto-extinguished decides how obvious you were.
        bool GhostSeesHideEntry(HideSpot spot)
        {
            if (ghostT == null) return false;
            bool grace = playStartTime >= 0f && Time.time - playStartTime < Diff.graceSeconds;
            Vector3 eye = ghostT.position + Vector3.up * 1.55f;
            Vector3 target = spot.centre + spot.front * 0.5f + Vector3.up * 1.25f;
            Vector3 to = target - eye; to.y = 0f;
            float dist = to.magnitude;
            if (grace && dist >= 2.5f) return false;
            float range = Mathf.Min(SightHardCap, Diff.sightRange * (flashWasOn ? FlashSightMul : DarkSightMul)); // v1.6
            if (dist > range) return false;
            float facing = dist > 0.01f ? Vector3.Dot(ghostT.forward, to / dist) : 1f;
            if (dist > PointBlankRange && facing < Diff.fovCos
                && !(gState == GhostState.Chase && dist < 6f && facing > 0f)) return false;
            return !SightBlocked(eye, target, spot.root);
        }

        // v2.17 witnessed, wider net: cabinet-front sight line OR
        // she is locked on in a chase and currently/recently sees
        // you slip in. Either way she knows, opens it, catches you.
        bool GhostSawHideEntryNow(HideSpot spot)
        {
            if (ModGhostIgnore) return false;
            if (GhostSeesHideEntry(spot)) return true;
            if (gState != GhostState.Chase || ghostT == null) return false;
            if (gSeesCache) return true;
            float d = Vector3.Distance(ghostT.position,
                cc.transform.position);
            return Time.time - gLastSeenAt < 0.7f && d < 11f
                && !SightBlocked(ghostT.position + Vector3.up * 1.74f,
                    cc.transform.position + Vector3.up * 1.25f, spot.root);
        }

        // Repeat-use memory: second hide in the same cabinet within
        // the memory window (or third time ever) is risky.
        bool RepeatRisk(HideSpot spot)
        {
            return spot.useCount >= 2
                && (spot.useCount >= 3 || spot.lastGap < Diff.cabinetMemorySeconds);
        }

        // She is searching / investigating / passing near: does she
        // remember this cabinet? Witnessed entry always checks;
        // repeat use rolls once per hide.
        bool MaybeCheckCabinet(Vector3 triggerPos, float radius)
        {
            if (hidePhase != 2 || currentSpot == null) return false;
            var spot = currentSpot;
            if (spot.breathSurvived) return false; // v2.7 she already listened, doubted, left
            if (spot.witnessed) { StartCabinetCheck(spot); return true; }
            if (!RepeatRisk(spot)) return false;
            if (Vector3.Distance(spot.centre, triggerPos) > radius) return false;
            if (!spot.checkRolled)
            {
                spot.checkRolled = true;
                float chance = Mathf.Min(0.92f,
                    Diff.cabinetCheckChance + 0.15f * (spot.useCount - 2));
                spot.checkWill = Random.value < chance;
                Debug.Log("[LaowuTrial] v0.9 cabinet memory " + spot.name
                    + " uses=" + spot.useCount + " chance=" + chance + " check=" + spot.checkWill);
            }
            if (spot.checkWill) { StartCabinetCheck(spot); return true; }
            return false;
        }

        void EnterCabinet(HideSpot spot)
        {
            if (hidePhase != 0 || captureBusy || state != State.Playing) return;
            StartCoroutine(EnterCabinetRoutine(spot));
        }

        IEnumerator EnterCabinetRoutine(HideSpot spot)
        {
            hidePhase = 1;
            currentSpot = spot;
            spot.lastGap = Time.time - spot.lastUsedAt;
            spot.lastUsedAt = Time.time;
            spot.useCount++;
            spot.checkRolled = false; spot.checkWill = false;
            spot.breathSurvived = false; // v2.7
            breathMeter = 1f; breathHeard = 0f; breathFailed = false; breathHeld = false;
            flashWasOn = flash.enabled;
            flash.enabled = false; // auto off the moment you hide
            crouch = false;
            moveVec = Vector2.zero;
            joyBase.SetActive(false); joyKnob.SetActive(false);
            bool lockedOn = AnyGhostChase() || MaxGhostAlert() >= 0.85f; // v2.18
            GhostNoise(spot.exit, 5.5f); // v1.6 hide creak // creak: she may come look
            bool saw1 = GhostSawHideEntryNow(spot); // v2.17
            bool saw2 = false;
            if (Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); saw2 = GhostSawHideEntryNow(spot); SwapGhosts(); }
            spot.witnessed = saw1 || saw2; // v2.18 either twin saw
            // v2.17 chased/locked-on into a cabinet: dread prompt
            // via the existing hint system.
            if ((lockedOn || spot.witnessed) && !ModGhostIgnore)
                ShowHint("啊，她...看到我了...", 3.5f);
            if (saw1) StartCabinetCheck(spot);
            if (saw2 && Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); StartCabinetCheck(spot); SwapGhosts(); }
            PlayPositional(creakClip, spot.centre + Vector3.up * 1.1f,
                0.50f, 1.5f, 18f, 0.95f, false);
            hideYaw = Mathf.Atan2(spot.front.x, spot.front.z) * Mathf.Rad2Deg;
            Vector3 from = cc.transform.position;
            Vector3 to = spot.inside + Vector3.up * 0.05f;
            float fromYaw = yaw, fromPitch = pitch;
            cc.enabled = false;
            float t = 0f;
            while (t < 1f)
            {
                if (captureBusy) yield break;
                t += Time.deltaTime / 0.75f;
                float k = Mathf.Clamp01(t);
                SetCabinetDoors(spot, Mathf.Clamp01(k / 0.55f)); // doors first
                float moveK = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((k - 0.3f) / 0.7f));
                cc.transform.position = Vector3.Lerp(from, to, moveK);
                yaw = Mathf.LerpAngle(fromYaw, hideYaw, moveK);
                pitch = Mathf.Lerp(fromPitch, 0f, moveK);
                if (!spot.witnessed)
                {
                    bool m1 = GhostSawHideEntryNow(spot);
                    bool m2 = false;
                    if (Ghost2On && activeGhostIdx == 0)
                    { SwapGhosts(); m2 = GhostSawHideEntryNow(spot); SwapGhosts(); }
                    if (m1 || m2)
                    {
                        spot.witnessed = true; // v2.17 seen mid-entry
                        ShowHint("啊，她...看到我了...", 3.5f);
                        if (m1) StartCabinetCheck(spot);
                        if (m2 && Ghost2On && activeGhostIdx == 0)
                        { SwapGhosts(); StartCabinetCheck(spot); SwapGhosts(); }
                    }
                }
                yield return null;
            }
            foreach (var o in spot.doors) o.opened = true;
            yield return AnimateCabinetDoors(spot, false, 0.45f);
            if (captureBusy) yield break;
            hidePhase = 2;
            runHides++; AddLifetime("laowu_stat_hides"); // v1.7
            Debug.Log("[LaowuTrial] v0.9 hidden in " + spot.name
                + " uses=" + spot.useCount + " witnessed=" + spot.witnessed);
        }

        void ExitCabinet()
        {
            if (hidePhase != 2 || captureBusy) return;
            StartCoroutine(ExitCabinetRoutine());
        }

        IEnumerator ExitCabinetRoutine()
        {
            var spot = currentSpot;
            hidePhase = 3;
            PlayPositional(creakClip, spot.centre + Vector3.up * 1.1f,
                0.50f, 1.5f, 18f, 1.05f, false);
            GhostNoise(spot.exit, 5.5f); // v1.6 hide creak
            yield return AnimateCabinetDoors(spot, true, 0.4f);
            Vector3 from = cc.transform.position;
            Vector3 to = spot.exit + Vector3.up * 0.05f;
            float t = 0f;
            while (t < 1f)
            {
                if (captureBusy) yield break;
                t += Time.deltaTime / 0.5f;
                cc.transform.position = Vector3.Lerp(from, to,
                    Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                yield return null;
            }
            yield return AnimateCabinetDoors(spot, false, 0.4f);
            if (captureBusy) yield break;
            cc.enabled = true;
            flash.enabled = hasFlashlight && flashWasOn; // v2.18.1
            currentSpot = null;
            hidePhase = 0;
        }

        // ---------- v2.7 breath-hold ----------
        void BuildBreathUI()
        {
            if (hudPanel == null) return;
            breathBtnGo = MakeButton(hudPanel.transform, "按住屏息",
                new Vector2(0.5f, 0f), new Vector2(0, 330),
                new Vector2(460, 140), () => { }, 46, true).gameObject;
            breathBtnGo.GetComponent<UnityEngine.UI.Image>().color =
                new Color(0.30f, 0.05f, 0.05f, 0.80f);
            breathLabel = breathBtnGo.GetComponentInChildren<UnityEngine.UI.Text>();
            AddHold(breathBtnGo.GetComponent<UnityEngine.UI.Button>(),
                v => breathHeld = v);
            breathMeterGo = new GameObject("BreathMeter",
                typeof(RectTransform), typeof(UnityEngine.UI.Image));
            breathMeterGo.transform.SetParent(hudPanel.transform, false);
            var mrt = breathMeterGo.GetComponent<RectTransform>();
            mrt.anchorMin = mrt.anchorMax = new Vector2(0.5f, 0f);
            mrt.anchoredPosition = new Vector2(0, 425);
            mrt.sizeDelta = new Vector2(460, 22);
            breathMeterGo.GetComponent<UnityEngine.UI.Image>().color =
                new Color(1f, 1f, 1f, 0.18f);
            breathMeterGo.GetComponent<UnityEngine.UI.Image>().raycastTarget = false;
            var fill = new GameObject("Fill",
                typeof(RectTransform), typeof(UnityEngine.UI.Image));
            fill.transform.SetParent(breathMeterGo.transform, false);
            var frt = fill.GetComponent<RectTransform>();
            frt.anchorMin = new Vector2(0f, 0.5f);
            frt.anchorMax = new Vector2(0f, 0.5f);
            frt.pivot = new Vector2(0f, 0.5f);
            frt.anchoredPosition = Vector2.zero;
            frt.sizeDelta = new Vector2(460, 22);
            breathMeterImg = fill.GetComponent<UnityEngine.UI.Image>();
            breathMeterImg.color = new Color(0.75f, 0.72f, 0.65f, 0.95f);
            breathMeterImg.raycastTarget = false;
            breathBtnGo.SetActive(false);
            breathMeterGo.SetActive(false);
        }

        bool BreathListenActive =>
            hidePhase == 2 && currentSpot != null
            && ((gState == GhostState.CheckCabinet && gCheckStage == 1
                && !gCheckWitnessed && gCheckSpot == currentSpot)
            || (Ghost2On && ghost2Snap.gState == GhostState.CheckCabinet
                && ghost2Snap.gCheckStage == 1 && !ghost2Snap.gCheckWitnessed
                && ghost2Snap.gCheckSpot == currentSpot)); // v2.18 either twin

        // Holding drains the meter; an empty meter gasps. Not
        // holding is audible: ~1.2s cumulative and she knows.
        // Survive her whole listen and she doubts and leaves.
        // v2.17 that fair escape is repeat-use checks ONLY: if
        // she saw you enter she opens the cabinet and catches
        // you, breath held or not.
        void UpdateBreathHold()
        {
            bool active = BreathListenActive;
            if (breathBtnGo != null)
            {
                breathBtnGo.SetActive(active);
                breathMeterGo.SetActive(active);
            }
            if (!active)
            {
                breathHeld = false;
                if (hidePhase == 2)
                    breathMeter = Mathf.Min(1f, breathMeter + Time.deltaTime * 0.25f);
                return;
            }
            if (breathHeld)
            {
                breathMeter -= Time.deltaTime * 0.20f; // ~5s of breath
                if (breathMeter <= 0f && !breathFailed)
                {
                    breathMeter = 0f;
                    breathFailed = true; // gasp
                    PlayBreathing();
                    Debug.Log("[LaowuTrial] v2.7 breath failed: gasp");
                }
            }
            else
            {
                breathMeter = Mathf.Min(1f, breathMeter + Time.deltaTime * 0.25f);
                breathHeard += Time.deltaTime;
                if (breathHeard > 1.2f && !breathFailed)
                {
                    breathFailed = true; // she heard you breathing
                    Debug.Log("[LaowuTrial] v2.7 breath failed: heard");
                }
            }
            if (breathMeterImg != null)
            {
                var frt = breathMeterImg.GetComponent<RectTransform>();
                frt.sizeDelta = new Vector2(460f * Mathf.Clamp01(breathMeter), 22f);
                breathMeterImg.color = breathMeter < 0.25f
                    ? new Color(0.80f, 0.20f, 0.16f, 0.95f)
                    : new Color(0.75f, 0.72f, 0.65f, 0.95f);
            }
            if (breathLabel != null)
                breathLabel.text = breathHeld ? "屏息中…" : "按住屏息";
        }

        void HideBreathUI()
        {
            breathHeld = false;
            if (breathBtnGo != null) breathBtnGo.SetActive(false);
            if (breathMeterGo != null) breathMeterGo.SetActive(false);
        }

        // ---------- capture / lives / respawn ----------
        void OnPlayerCaught(bool draggedFromCabinet)
        {
            if (ModInvincible || ModGhostIgnore) return; // v2.11
            if (captureBusy || doorOpening || state != State.Playing) return; // v2.0 exit演出
            captureBusy = true;
            if (ghost2Snap != null && ghost2Snap.ghostT != null)
                ghost2Snap.ghostT.gameObject.SetActive(false); // v2.18 other twin out of the shot
            HideBreathUI(); // v2.7
            runCaught++; AddLifetime("laowu_stat_caught"); // v1.7
            if (hasCross) // v2.13 cross save: no life lost
            {
                hasCross = false; veinsLife = true; SaveProgress(); // v2.16 audit
                if (ghostT != null)
                    PlayPositional(screamClip, ghostT.position + Vector3.up * 1.5f,
                        0.90f, 2f, 24f);
                DuckFor(3.5f, 0.10f);
                StartCoroutine(CaughtAudioRoutine());
                Debug.Log("[LaowuTrial] v2.13 cross save livesLeft=" + lives);
                StartCoroutine(CrossFaintRoutine(draggedFromCabinet));
                return;
            }
            veinsLife = false; // truly killed: veins end
            lives = Mathf.Max(0, lives - 1);
            UpdateCount();
            if (lives > 0) SaveProgress(); else ClearSave(); // v1.0
            if (ghostT != null)
                PlayPositional(screamClip, ghostT.position + Vector3.up * 1.5f,
                    0.90f, 2f, 24f); // v2.4 her distorted non-human scream
            DuckFor(3.5f, 0.10f);
            StartCoroutine(CaughtAudioRoutine()); // v2.4 his despair scream
            Debug.Log("[LaowuTrial] v0.9 caught dragged=" + draggedFromCabinet + " livesLeft=" + lives);
            StartCoroutine(CaptureRoutine(draggedFromCabinet));
        }

        // v2.4: 0.45s after her scream, the (male) player's
        // despair scream close to the ear. The two CC0 male
        // screams strictly alternate every capture, across runs
        // (counter persisted), then panicked breathing follows.
        IEnumerator CaughtAudioRoutine()
        {
            yield return new WaitForSecondsRealtime(0.45f);
            int idx = PlayerPrefs.GetInt("laowu_caught_scream_idx", 0);
            PlayerPrefs.SetInt("laowu_caught_scream_idx", idx + 1);
            PlayerPrefs.Save();
            var clip = playerScreams != null && playerScreams.Length > 0
                ? playerScreams[idx % playerScreams.Length] : null;
            if (clip != null)
            {
                PlaySfx(clip, 0.95f);
                Debug.Log("[LaowuTrial] v2.4 player scream #" + (idx % 2 + 1));
                yield return new WaitForSecondsRealtime(clip.length * 0.85f);
            }
            PlayBreathing();
        }

        // v2.17 death sequence (non-cross only; the cross faint
        // in Cross.cs is untouched): her face fills the screen
        // while the lights flicker, gradient fade to black, then
        // the death menu fades in over her still-twitching head.
        void PlaceGhostCloseUp(float dist)
        {
            if (ghostT == null || camT == null) return;
            Vector3 fwd = camT.forward; fwd.y = 0f;
            if (fwd.sqrMagnitude < 0.01f) fwd = cc.transform.forward;
            fwd.Normalize();
            Vector3 gp = camT.position + fwd * dist;
            gp.y = cc.transform.position.y; // feet on your floor (B2 too)
            ghostT.position = gp;
            gYaw = Mathf.Atan2(-fwd.x, -fwd.z) * Mathf.Rad2Deg;
            ghostT.rotation = Quaternion.Euler(0f, gYaw, 0f);
        }

        IEnumerator DeathCloseUpRoutine()
        {
            gDeathTwitch = true; // high-frequency head twitch
            gSpeed = 0f;
            if (ghostCc != null) ghostCc.enabled = false;
            bool flashWas = flash.enabled;
            float flashInt = flash.intensity;
            Color ambWas = RenderSettings.ambientLight;
            flash.enabled = true; // her face lit, sputtering
            float flickAt = 0f, flickK = 1f;
            // Phase 1: face close-up, lights flicker (~1.7s).
            float t = 0f;
            while (t < 1f)
            {
                float udt = Time.unscaledDeltaTime;
                t += udt / 1.7f;
                float dist = Mathf.Lerp(0.85f, 0.52f,
                    Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                PlaceGhostCloseUp(dist);
                pitch = Mathf.Lerp(pitch, -10f, udt * 4f);
                if (Time.time >= flickAt)
                {
                    flickAt = Time.time + Random.Range(0.04f, 0.10f);
                    flickK = Random.value < 0.35f
                        ? Random.Range(0.02f, 0.25f)
                        : Random.Range(0.55f, 1.15f);
                }
                flash.intensity = setFlashIntensity * flickK;
                RenderSettings.ambientLight =
                    ambWas * Mathf.Lerp(0.25f, 1f, flickK);
                if (hangLights != null)
                    for (int i = 0; i < hangLights.Length; i++)
                        if (hangLights[i] != null)
                            hangLights[i].intensity = hangBase[i] * flickK;
                UpdateGhostBody(udt);
                yield return null;
            }
            // Phase 2: gradient fade to black over her face.
            if (blackFade != null)
            {
                blackFade.SetActive(true);
                var img = blackFade.GetComponent<Image>();
                float ft = 0f;
                while (ft < 1f)
                {
                    float udt = Time.unscaledDeltaTime;
                    ft += udt / 1.3f;
                    float a = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(ft));
                    img.color = new Color(0.02f, 0f, 0f, a);
                    PlaceGhostCloseUp(0.52f);
                    if (Time.time >= flickAt)
                    {
                        flickAt = Time.time + Random.Range(0.04f, 0.10f);
                        flickK = Random.value < 0.5f
                            ? Random.Range(0.02f, 0.3f)
                            : Random.Range(0.5f, 1f);
                        flash.intensity =
                            setFlashIntensity * flickK * (1f - a);
                        RenderSettings.ambientLight =
                            ambWas * Mathf.Lerp(0.25f, 1f, flickK) * (1f - a);
                    }
                    UpdateGhostBody(udt);
                    yield return null;
                }
            }
            // Restore every light exactly; fade layer stays black
            // until the death menu reveal below.
            flash.enabled = flashWas;
            flash.intensity = flashInt;
            RenderSettings.ambientLight = ambWas;
            if (hangLights != null)
                for (int i = 0; i < hangLights.Length; i++)
                    if (hangLights[i] != null)
                        hangLights[i].intensity = hangBase[i];
        }

        // Gradient reveal of the death menu; she stays behind it
        // at ~1m, head twitching at high frequency.
        IEnumerator DeathMenuRevealRoutine()
        {
            if (caughtPanel != null) // let her show through the panel
                caughtPanel.GetComponent<Image>().color =
                    new Color(0.05f, 0f, 0f, 0.70f);
            PlaceGhostCloseUp(1.05f);
            if (blackFade == null) yield break;
            var img = blackFade.GetComponent<Image>();
            float ft = 0f;
            while (ft < 1f)
            {
                float udt = Time.unscaledDeltaTime;
                ft += udt / 0.9f;
                float a = 1f - Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(ft));
                img.color = new Color(0.02f, 0f, 0f, a);
                PlaceGhostCloseUp(1.05f);
                UpdateGhostBody(udt);
                yield return null;
            }
            blackFade.SetActive(false);
        }

        // Keeps her twitching behind the death menu until the
        // state leaves Caught/GameOver (respawn / replay / menu).
        IEnumerator DeathMenuTwitchRoutine()
        {
            while (state == State.Caught || state == State.GameOver)
            {
                PlaceGhostCloseUp(1.05f);
                UpdateGhostBody(Time.unscaledDeltaTime);
                yield return null;
            }
        }

        IEnumerator CaptureRoutine(bool dragged)
        {
            if (dragged && currentSpot != null)
            {
                // Cabinet doors were already opened by her
                // (BeginCabinetOpenCatch); she hauls you out.
                var spot = currentSpot;
                SetCabinetDoors(spot, 1f);
                Vector3 from = cc.transform.position;
                Vector3 to = spot.exit + Vector3.up * 0.05f;
                float t = 0f;
                while (t < 1f)
                {
                    t += Time.deltaTime / 0.6f;
                    cc.transform.position = Vector3.Lerp(from, to,
                        Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                    yield return null;
                }
                currentSpot = null;
                hidePhase = 0;
                cc.enabled = true;
            }
            // v2.17 face close-up + flicker + gradient fade.
            // (Scream already fired in OnPlayerCaught.)
            yield return DeathCloseUpRoutine();
            caughtTitle.text = "你死亡了";
            if (lives > 0)
            {
                caughtSub.text = "她抓到你了 · 还剩 " + lives + " 条命";
                caughtStats.text = "旧书 " + booksGot + "/8 · 用时 " + FormatTime(runTime);
                caughtBtn.SetActive(false);
                if (caughtMenuBtn != null) caughtMenuBtn.SetActive(false);
                SetState(State.Caught);
                yield return DeathMenuRevealRoutine();
                float wait = 0f;
                while (wait < 2.6f) // twitching behind the menu
                {
                    wait += Time.unscaledDeltaTime;
                    PlaceGhostCloseUp(1.05f);
                    UpdateGhostBody(Time.unscaledDeltaTime);
                    yield return null;
                }
                RespawnInHall();
            }
            else
            {
                caughtSub.text = "游戏结束 · " + Diff.name + "难度";
                FinalizeRun(false); // v1.7 fills caughtStats + records
                caughtBtn.SetActive(true);
                if (caughtMenuBtn != null) caughtMenuBtn.SetActive(true);
                SetState(State.GameOver);
                yield return DeathMenuRevealRoutine();
                StartCoroutine(DeathMenuTwitchRoutine());
            }
            captureBusy = false;
        }

        // Wake in the hall: books / keys / unlocked doors / opened
        // crates and cabinets / fired triggers all stay as they are.
        // She goes back to a spawn point and patrols again.
        void RespawnInHall()
        {
            gDeathTwitch = false; // v2.17
            if (caughtPanel != null)
                caughtPanel.GetComponent<Image>().color =
                    new Color(0.05f, 0f, 0f, 0.88f);
            if (blackFade != null) blackFade.SetActive(false);
            foreach (var s in hideSpots)
            {
                SetCabinetDoors(s, 0f);
                foreach (var o in s.doors) o.opened = false;
                s.witnessed = false;
            }
            currentSpot = null;
            hidePhase = 0;
            HideBreathUI(); // v2.7
            breathMeter = 1f; breathHeard = 0f; breathFailed = false;
            playerFloor = 1; ghostFloor = 1; // v2.16 audit: hall is B1
            RestoreFlashlight217(); // v2.17 death -> handheld normal
            cc.enabled = false;
            cc.transform.position = HallSpawn;
            yaw = 0f; pitch = 0f; // face north (map1 exit / map2 cellar)
            crouch = false;
            moveVec = Vector2.zero; moveFinger = -1; lookFinger = -1;
            joyBase.SetActive(false); joyKnob.SetActive(false);
            cc.enabled = true;
            flash.enabled = true; // v2.18.1 death/respawn: handheld normal (RestoreFlashlight217)
            ResetGhostToSpawn();
            playStartTime = Time.time; // grace again
            SetState(State.Playing);
        }
    }
}
