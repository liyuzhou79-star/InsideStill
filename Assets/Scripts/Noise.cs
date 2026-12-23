using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace LaowuTrial
{
    // v2.14 noise lures: metal trash cans + radio.
    // Trash can: Poly Haven metal_trash_can (CC0); knock sounds
    // TRP 717566 (CC0) cropped to 6, cycled 1-6. Player knocks
    // it over, she never does; she heads to the sound from
    // anywhere at normal speed. Resets upright after 1 minute
    // only while the player is away.
    // Radio: Poly Haven boombox (CC0) on the SouthMid table;
    // player opening that room's door lights the dial and plays
    // a ~15s muffled 1938 War of the Worlds news clip (public
    // domain, archive.org), once per run. Ghost opening the
    // door never triggers it.
    public partial class Game
    {
        class TrashState
        {
            public Transform root;
            public Vector3 homePos;
            public Quaternion homeRot;
            public bool down, animating;
            public float downAt, awaySince = -1f;
        }
        readonly List<TrashState> trashCans = new List<TrashState>();
        AudioClip[] trashClips;
        int trashClipIdx;
        GameObject radioGo;
        Light radioGlow;
        bool radioDone;
        float radioHeartUntil = -1f;
        Vector3 radioPos;

        // v2.94: seat can bounds.min exactly on its floor
        // (B1 y=0, B2 y=-3.2 after relocation delta applied in
        // InitB2 home fix) and inset collider so the player
        // body can get within knock range of every can.
        void GroundTrashCan(GameObject go)
        {
            var rends = go.GetComponentsInChildren<Renderer>(true);
            if (rends.Length == 0) return;
            Bounds b = rends[0].bounds;
            foreach (var r in rends) if (r != null) b.Encapsulate(r.bounds);
            float floorY = go.transform.position.x > 130f ? -4.2f : 0f;
            float dy = floorY - b.min.y;
            if (Mathf.Abs(dy) > 0.002f && Mathf.Abs(dy) < 1.5f)
                go.transform.position += new Vector3(0f, dy, 0f);
            foreach (var col in go.GetComponentsInChildren<Collider>(true))
                if (col is BoxCollider bc)
                    bc.size = new Vector3(bc.size.x * 0.72f,
                        bc.size.y, bc.size.z * 0.72f);
            Debug.Log("[LaowuTrial] v2.94 trash grounded " + go.name
                + " dy=" + dy.ToString("F3"));
        }
        bool noiseInited; // v2.61
        void InitNoise()
        {
            if (noiseInited) return; // v2.61 no duplicate cans/glow
            noiseInited = true;
            if (allObjects == null) allObjects = System.Array.Empty<GameObject>();
            foreach (var go in allObjects)
            {
                if (go == null) continue; // v2.61
                if (go.name.StartsWith("TrashCan_"))
                {
                    GroundTrashCan(go); // v2.94 flush floor, no float
                    trashCans.Add(new TrashState
                    {
                        root = go.transform,
                        homePos = go.transform.position,
                        homeRot = go.transform.rotation,
                    });
                }
                if (go.name == "RadioBoombox")
                {
                    radioGo = go;
                    radioPos = go.transform.position;
                    var glow = new GameObject("RadioGlow");
                    glow.transform.SetParent(go.transform, false);
                    glow.transform.localPosition = new Vector3(0f, 0.25f, 0f);
                    radioGlow = glow.AddComponent<Light>();
                    radioGlow.type = LightType.Point;
                    radioGlow.color = new Color(1f, 0.75f, 0.4f);
                    radioGlow.range = 3.2f;
                    radioGlow.intensity = 0f;
                    radioGlow.shadows = LightShadows.None;
                }
            }
            trashClips = new AudioClip[6];
            for (int i = 0; i < 6; i++)
                trashClips[i] = Resources.Load<AudioClip>("Audio/trash" + (i + 1));
            Debug.Log("[LaowuTrial] v2.14 trashCans=" + trashCans.Count
                + " radio=" + (radioGo != null));
        }

        // v2.93 trash: she hears it anywhere on the map (no
        // distance/wall/grace gate) and comes at CHASE speed -
        // she knows you are at that can. Radio keeps normal
        // investigate speed. Cross-floor: she comes via the
        // stair after a short delay, target stays the can.
        void GhostLure(Vector3 pos, bool chaseSpeed = false)
        {
            GhostLureOne(pos, chaseSpeed);
            if (Ghost2On && activeGhostIdx == 0)
            { SwapGhosts(); GhostLureOne(pos, chaseSpeed); SwapGhosts(); }
        }

        void GhostLureOne(Vector3 pos, bool chaseSpeed)
        {
            // v3.38 hearing chain root fix: trash/radio lure is
            // NEVER gated by Mod ghost-ignore (ignore = she will
            // not catch/chase you, she still hears and comes to
            // look), no opening-grace gate for radio, and a
            // cabinet check is cancelled for both. Device: she
            // heard neither while Mod antenna testing.
            if (ghostT == null || state != State.Playing) return;
            if (captureBusy || faintBusy || doorOpening) return; // v2.96
            if (gState == GhostState.Chase && !ModGhostIgnore) return;
            CancelCabinetCheck(); // v3.07 close crack too
            gLureTarget = pos; gHasLure = true;
            gLureUntil = Time.time + 60f; // v3.38 repath window
            gLastKnown = pos; gHasLastKnown = true;
            gAlert = Mathf.Max(gAlert, chaseSpeed ? 0.95f : 0.8f);
            gLureChase = chaseSpeed;
            gState = GhostState.Investigate;
            if (IsInB2(pos) != (ghostFloor == 2))
            {
                // Other floor: head for her stair mouth now, the
                // follow timer brings her through to the can.
                ghostFollowAt = Time.time + 3.5f;
                SetPathTo(ghostFloor == 2 ? stairBottomPos : stairTopPos); // v2.96 own stair mouth, was reversed=teleport+never arrive
            }
            else SetPathTo(pos);
            Debug.Log("[LaowuTrial] v2.93 lure chase=" + chaseSpeed
                + " at " + pos);
        }

        void GhostBreathTwice()
        {
            StartCoroutine(BreathTwiceRoutine());
        }
        IEnumerator BreathTwiceRoutine()
        {
            if (ghostT != null)
                PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
            if (Ghost2On && ghost2Snap.ghostT != null) // v2.48
                PlayGhostBreath(ghost2Snap.ghostT.position + Vector3.up * 1.65f);
            yield return new WaitForSeconds(2.6f);
            if (ghostT != null && state == State.Playing)
                PlayGhostBreath(ghostT.position + Vector3.up * 1.65f);
        }

        void UpdateNoise()
        {
            // v2.78: map open = world frozen; no trash knock /
            // reset ticking while reading the map.
            if (state != State.Playing || cc == null || mapOpen) return;
            if (captureBusy || faintBusy || doorOpening) return; // v2.84
            Vector3 p = cc.transform.position;
            foreach (var t in trashCans)
            {
                if (t.root == null) continue; // v2.39
                if (!t.down && !t.animating && hidePhase == 0)
                {
                    // v2.94 ROOT CAUSE: 3D distance included the
                    // ~1.6m player-centre height vs can root y=0,
                    // so d<1.02 was unreachable = never knocked.
                    // Horizontal distance only.
                    float dx = p.x - t.root.position.x;
                    float dz = p.z - t.root.position.z;
                    float d = Mathf.Sqrt(dx * dx + dz * dz);
                    if (d < 1.15f
                        && Mathf.Abs(p.y - t.root.position.y) < 1.2f
                        && !WallBetween(p + Vector3.up * 0.8f,
                            t.root.position + Vector3.up * 0.4f))
                        StartCoroutine(KnockTrash(t, p)); // v2.96 no through-wall knock
                }
                else if (t.down && !t.animating)
                {
                    // Reset after 1 minute away; returning cancels
                    // the timer, leaving restarts the full minute.
                    float d = Vector3.Distance(p, t.homePos);
                    if (d < 6f) t.awaySince = -1f;
                    else
                    {
                        if (t.awaySince < 0f) t.awaySince = Time.time;
                        else if (Time.time - t.awaySince >= 60f)
                        {
                            t.root.position = t.homePos;
                            t.root.rotation = t.homeRot;
                            t.down = false; t.awaySince = -1f;
                            Debug.Log("[LaowuTrial] v2.14 trash reset");
                        }
                    }
                }
            }
        }

        IEnumerator KnockTrash(TrashState t, Vector3 playerPos)
        {
            if (t == null || t.root == null || t.down || t.animating)
                yield break; // v2.48 one knock per upright can
            t.animating = true; t.down = true; t.downAt = Time.time;
            Vector3 away = t.root.position - playerPos;
            away.y = 0f;
            if (away.sqrMagnitude < 0.001f) away = Vector3.forward;
            away.Normalize();
            Vector3 axis = Vector3.Cross(Vector3.up, away);
            Vector3 startPos = t.root.position;
            Quaternion startRot = t.root.rotation;
            float rollDist = Random.Range(0.55f, 0.95f);
            // v2.16 audit: do not roll through walls/furniture
            if (Physics.Raycast(startPos + Vector3.up * 0.35f, away,
                    out var rollHit, rollDist + 0.35f)
                && rollHit.collider != cc)
                rollDist = Mathf.Max(0.12f, rollHit.distance - 0.35f);
            // Sound + prompt + lure at the knock moment.
            var clip = trashClips != null && trashClips.Length > 0
                ? trashClips[(trashClipIdx & 0x7fffffff) % trashClips.Length] : null; // v2.61 wrap-safe
            trashClipIdx = (trashClipIdx + 1) % 6000; // v2.61
            PlayPositional(clip, startPos + Vector3.up * 0.4f,
                0.95f, 3f, 30f);
            ShowHint("她好像...发现了啊！", 3f);
            GhostLure(startPos, true); // v2.93 chase speed
            GhostBreathTwice();
            Debug.Log("[LaowuTrial] v2.14 trash knocked clip="
                + (trashClipIdx % 6 + 1));
            float dur = 0.85f, e = 0f;
            while (e < dur)
            {
                if (t.root == null) { t.animating = false; yield break; } // v2.61
                e += Time.deltaTime;
                float k = Mathf.Clamp01(e / dur);
                float ease = 1f - Mathf.Pow(1f - k, 3f); // decel
                float ang = ease * 88f;
                t.root.rotation = Quaternion.AngleAxis(ang, axis) * startRot;
                Vector3 pos = startPos + away * (rollDist * ease);
                // Keep the can resting on the floor: lift by the
                // tip arc, settle at lying height, never sink.
                pos.y = startPos.y + Mathf.Sin(ease * Mathf.PI) * 0.10f
                    + ease * 0.20f; // v2.16 audit: lying radius, no sink
                t.root.position = pos;
                yield return null;
            }
            t.animating = false;
        }

        // v2.16 audit: entering SouthMid also triggers (she may
        // have opened the door first); ghost opening never does.
        void UpdateRadioEnter(Vector3 p)
        {
            if (radioDone || radioGo == null || playerFloor != 1) return;
            if (captureBusy || faintBusy || doorOpening) return; // v2.88
            if (float.IsNaN(p.x) || float.IsNaN(p.z)) return; // v2.61
            if (Vector3.Distance(p, radioPos) < 3.2f
                && !SightBlocked(p + Vector3.up * 1.4f,
                    radioPos + Vector3.up * 0.2f,
                    radioGo.transform)) // v2.96 not through wall
            {
                radioDone = true;
                SaveProgress();
                StartCoroutine(RadioRoutine());
            }
        }
        // Player opened a room door: radio room check.
        void OnPlayerOpenedDoor(Vector3 doorPos, string doorName = null)
        {
            if (radioDone || radioGo == null) return;
            // v2.84: only SouthMid's own door - a neighbouring
            // room's door within 9m through the wall used to
            // burn the once-per-run radio.
            if (doorName == null || !doorName.Contains("SouthMid")) return;
            if (float.IsNaN(doorPos.x) || float.IsNaN(doorPos.z)) return; // v2.61
            if (Vector3.Distance(doorPos, radioPos) > 9f) return;
            radioDone = true;
            SaveProgress(); // v2.16 audit: once per run survives continue
            StartCoroutine(RadioRoutine());
        }

        bool radioBusy; // v2.48
        IEnumerator RadioRoutine()
        {
            if (radioBusy) yield break; // v2.48 once per run, one routine
            radioBusy = true;
            ShowHint("该死的！为什么这东西会这样", 3.5f);
            radioHeartUntil = Time.time + 18f;
            GhostLure(radioPos);
            GhostBreathTwice();
            var clip = Resources.Load<AudioClip>("Audio/radio-news");
            if (clip != null)
                PlayPositional(clip, radioPos + Vector3.up * 0.2f,
                    0.9f, 2.5f, 26f);
            Debug.Log("[LaowuTrial] v2.14 radio triggered");
            float e = 0f;
            while (e < 15f)
            {
                e += Time.deltaTime;
                if (radioGlow != null)
                    radioGlow.intensity = 2.2f
                        + Mathf.PerlinNoise(Time.time * 7f, 0f) * 1.4f;
                yield return null;
            }
            // v2.61: glow destroyed mid-routine still frees busy
            // (radioBusy reset below runs either way).
            if (radioGlow != null) radioGlow.intensity = 0f;
            radioBusy = false; // v2.48
            // She keeps heading here at normal speed after it stops.
            GhostLure(radioPos);
        }
    }
}
